import { Injectable } from '@nestjs/common';
import { summarizeMetrics, type DiscoveryReport, type WhaleCandidate } from '@million/shared';
import { HeliusService, type HeliusTx } from '../analysis/helius.service';
import { DexScreenerService } from '../analysis/dexscreener.service';
import { SolPriceService, type SolPriceAt } from '../analysis/sol-price';
import { computeMetrics } from '../analysis/metrics';
import { PrismaService } from '../prisma.service';

const WSOL = 'So11111111111111111111111111111111111111112';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
const LAMPORTS = 1e9;
const MAX_CANDIDATES = 30;
const DEEP_MAX_CANDIDATES = 60;
const PREVIEW_CAP = 15;
const DEEP_PREVIEW_CAP = 25;
const PREVIEW_CONCURRENCY = 3;
// Venues and routers that appear on both sides of trades they never "own".
// Seeded with the obvious ones; extend from the sampler in tools/find-infra.mjs,
// which finds addresses that are top buyers across unrelated tokens.
const INFRA_ADDRESSES = new Set<string>([
  '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1', // Raydium AMM v4 authority
  'GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL', // Raydium CPMM authority
  '39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg', // pump.fun fee recipient
  'CebN5WGQ4jvEPvsVU4EoHEpgzq1VV7AbicfhtW4xC9iM', // Jupiter referral
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', // Jupiter v6
  'ARu4n5mFdZogZAravu7CcizaojWnS6oqka37gdLT5SZn', // sampler: top buyer on 4/6 unrelated tokens
]);

const DEFAULT_DEEP_BUCKETS = 24; // time checkpoints sampled across the token's life
const EARLY_MAX_CANDIDATES = 50;


/**
 * Early AND big. `earlyScore` (sum of 1/rank) says how early a wallet was;
 * log(1 + SOL) says how much it committed without letting one huge buy dominate.
 * Both weights are assumptions, not measurements: check them against TokenOutcome
 * before trusting the ranking.
 */
export function combinedEarlyScore(earlyScore: number, avgSolPerEarlyBuy: number): number {
  return Math.round(earlyScore * Math.log1p(Math.max(0, avgSolPerEarlyBuy)) * 100) / 100;
}

export interface EarlyRankingRow {
  address: string;
  label: string | null;
  earlyTokens: number;
  bestRank: number;
  earlyScore: number;
  avgSolPerEarlyBuy: number;
  combinedScore: number; // earlyScore × log(1 + avgSolPerEarlyBuy): the sort key
  observedWinRate: number | null;
  observedTrades: number;
  flags: string[];
}

export interface EarlyCandidate {
  rank: number;
  address: string;
  firstBuyAt: string;
  boughtSol: number;
  buyTxs: number;
  inRoster: boolean;
}

export interface EarlyReport {
  mint: string;
  minSol: number;
  pages: number;
  scannedSigs: number;
  scannedTxs: number;
  reachedLaunch: boolean;
  launchSeenAt: string | null;
  candidates: EarlyCandidate[];
  fetchedAt: string;
}

@Injectable()
export class DiscoveryService {
  constructor(
    private readonly helius: HeliusService,
    private readonly dexscreener: DexScreenerService,
    private readonly prisma: PrismaService,
    private readonly solPrices: SolPriceService,
  ) {}

  /** Pool accounts and their vaults for this mint, plus the routers everything trades through. */
  private async venueAddresses(mint: string): Promise<Set<string>> {
    const out = new Set<string>(INFRA_ADDRESSES);
    const pair = await this.dexscreener.fetchBestPair(mint).catch(() => null);
    for (const p of pair?.pairAddresses ?? []) {
      out.add(p);
      const vaults = await this.helius.getTokenAccountsByOwner(p, mint).catch(() => []);
      for (const v of vaults) out.add(v);
    }
    return out;
  }

  /**
   * Scan a token's recent transactions for size buyers: accounts that RECEIVED the
   * token and whose own balance PAID at least minSol (SOL or stable equivalent).
   * Attribution by balance change sidesteps router/aggregator noise. Recent-window
   * bias applies: this finds current buyers, not early winners.
   */
  async find(
    mint: string,
    minSol: number,
    pages: number,
    mode: 'recent' | 'deep' = 'recent',
    sinceDays = 30,
    buckets = DEFAULT_DEEP_BUCKETS,
  ): Promise<DiscoveryReport> {
    const solPrice = await this.solPrices.lookup(await this.dexscreener.fetchSolPriceUsd());
    const { txs, truncated } = mode === 'deep' ? await this.deepSample(mint, sinceDays, buckets) : await this.helius.fetchHistory(mint, pages);

    // The pool is on both sides of every swap, so it always looks like the
    // biggest buyer on the token — on Lyra it topped the list with "119 SOL
    // across 94 txs" and was simply the AMM. Exclude the venue from the traders.
    const venues = await this.venueAddresses(mint);

    const agg = new Map<string, { boughtSol: number; buyTxs: number; lastTs: number; firstTs: number }>();
    for (const tx of txs) {
      const spend = this.buyersOf(tx, mint, solPrice);
      for (const [buyer, spentSol] of spend) {
        if (spentSol < minSol || venues.has(buyer)) continue;
        const entry = agg.get(buyer) ?? { boughtSol: 0, buyTxs: 0, lastTs: 0, firstTs: Number.MAX_SAFE_INTEGER };
        entry.boughtSol += spentSol;
        entry.buyTxs++;
        entry.lastTs = Math.max(entry.lastTs, tx.timestamp);
        entry.firstTs = Math.min(entry.firstTs, tx.timestamp);
        agg.set(buyer, entry);
      }
    }

    const candidates: WhaleCandidate[] = [...agg.entries()]
      .sort((a, b) => b[1].boughtSol - a[1].boughtSol)
      .slice(0, mode === 'deep' ? DEEP_MAX_CANDIDATES : MAX_CANDIDATES)
      .map(([address, e]) => ({
        address,
        boughtSol: Math.round(e.boughtSol * 100) / 100,
        buyTxs: e.buyTxs,
        firstBuyAt: new Date(e.firstTs * 1000).toISOString(),
        lastBuyAt: new Date(e.lastTs * 1000).toISOString(),
        inRoster: false,
        preview: null,
        flags: null,
      }));

    const known = await this.prisma.wallet.findMany({
      where: { address: { in: candidates.map((c) => c.address) } },
      select: { address: true, metrics: true },
    });
    const knownMap = new Map(known.map((w) => [w.address, w.metrics]));
    for (const c of candidates) {
      c.inRoster = knownMap.has(c.address);
      const stored = knownMap.get(c.address);
      if (stored) {
        const m = JSON.parse(stored) as Parameters<typeof summarizeMetrics>[0];
        c.preview = summarizeMetrics(m);
        c.flags = m.flags;
      }
    }

    // quick analysis of the unknowns — is this buyer a trader worth tracking, or plumbing?
    // denser scans earn more previews — the whole point is judging more candidates
    const previewCap = mode === 'deep' ? Math.min(40, Math.max(DEEP_PREVIEW_CAP, buckets)) : PREVIEW_CAP;
    // 70% to the biggest buyers, 30% randomly sampled from the tail — size-top is
    // bot-heavy, and candidates never previewed can never be judged or absorbed
    const unknowns = candidates.filter((c) => !c.inRoster);
    const topShare = Math.ceil(previewCap * 0.7);
    const top = unknowns.slice(0, topShare);
    const tail = unknowns.slice(topShare);
    const sampled: typeof tail = [];
    while (sampled.length < previewCap - top.length && tail.length) {
      sampled.push(tail.splice(Math.floor(Math.random() * tail.length), 1)[0]);
    }
    const toPreview = [...top, ...sampled];
    for (let i = 0; i < toPreview.length; i += PREVIEW_CONCURRENCY) {
      await Promise.all(
        toPreview.slice(i, i + PREVIEW_CONCURRENCY).map(async (candidate) => {
          const history = await this.helius.fetchHistory(candidate.address, 1).catch(() => null);
          if (!history) return;
          const metrics = computeMetrics(candidate.address, history.txs, history.truncated, solPrice);
          candidate.preview = summarizeMetrics(metrics);
          candidate.flags = metrics.flags;
        }),
      );
    }

    const times = txs.map((t) => t.timestamp).filter(Boolean);
    return {
      mint,
      mode,
      scannedTxs: txs.length,
      truncated,
      minSol,
      spanFrom: times.length ? new Date(Math.min(...times) * 1000).toISOString() : null,
      spanTo: times.length ? new Date(Math.max(...times) * 1000).toISOString() : null,
      candidates,
      fetchedAt: new Date().toISOString(),
    };
  }

  /**
   * Deep sampling: walk the token's signature index back toward launch (or sinceDays),
   * drop evenly-spaced TIME checkpoints, and fetch one page of full txs at each.
   * Coverage across the token's life instead of the last few seconds of a hot chart.
   */
  private async deepSample(mint: string, sinceDays: number, buckets: number): Promise<{ txs: HeliusTx[]; truncated: boolean }> {
    const SLOT_SECONDS = 0.4;
    const nowMs = Date.now();
    let sinceMs = nowMs - sinceDays * 86_400_000;
    // young tokens: clamp the window to pair creation so buckets sample its actual
    // life densely instead of wasting most checkpoints on pre-launch emptiness
    const pair = await this.dexscreener.fetchBestPair(mint).catch(() => null);
    if (pair?.pairCreatedAt) {
      const created = new Date(pair.pairCreatedAt).getTime();
      if (created > sinceMs) sinceMs = created;
    }
    const currentSlot = await this.helius.getSlot().catch(() => null);
    if (!currentSlot) return this.helius.fetchHistory(mint, 5); // degraded fallback

    const seen = new Map<string, HeliusTx>();
    let missedBuckets = 0;

    for (let i = 0; i < buckets; i++) {
      const targetMs = sinceMs + ((nowMs - sinceMs) * i) / Math.max(buckets - 1, 1);
      if (nowMs - targetMs < 60_000) {
        // newest bucket: plain recent page needs no cursor
        const recent = await this.helius.fetchHistory(mint, 1).catch(() => null);
        for (const tx of recent?.txs ?? []) seen.set(tx.signature, tx);
        continue;
      }
      const slot = currentSlot - Math.floor((nowMs - targetMs) / 1000 / SLOT_SECONDS);
      const cursor = slot > 0 ? await this.helius.signatureAtSlot(slot) : null;
      let checkpoint: string | null = null;
      if (cursor) {
        const sigs = await this.helius.signaturesBefore(mint, cursor, 5);
        checkpoint = sigs[0]?.sig ?? null;
      }
      if (!checkpoint) {
        missedBuckets++;
        continue; // token may not exist yet at this time, or slot was unreadable
      }
      const page = await this.helius.fetchPageBefore(mint, checkpoint).catch(() => []);
      for (const tx of page) seen.set(tx.signature, tx);
    }

    return { txs: [...seen.values()], truncated: missedBuckets > buckets / 2 };
  }

  /**
   * Earliest buyers: walk the mint's signature index back toward launch, read the
   * oldest `pages` x 100 txs, and rank buyers by their first buy. `reachedLaunch`
   * is false when the walk hit its call cap, so a capped window is never mistaken
   * for the real first block.
   */
  async early(mint: string, minSol: number, pages: number, maxIndexCalls: number): Promise<EarlyReport> {
    const solPrice = await this.solPrices.lookup(await this.dexscreener.fetchSolPriceUsd());
    const ordered = await this.helius.signatureIndex(mint, 0, maxIndexCalls); // newest → oldest
    const reachedLaunch = ordered.length < maxIndexCalls * 1000;

    // ordered is newest → oldest, so the oldest page p (0 = oldest 100) is the
    // 100 sigs just older than the cursor at index len - (p+1)*100 - 1.
    const seen = new Map<string, HeliusTx>();
    for (let p = 0; p < pages; p++) {
      const cursorIdx = ordered.length - (p + 1) * 100 - 1;
      if (cursorIdx >= 0) {
        for (const tx of await this.helius.fetchPageBefore(mint, ordered[cursorIdx].sig)) seen.set(tx.signature, tx);
      } else {
        // fewer than 100 sigs left at the newest end: fetch the newest page and keep only
        // the sigs we have not read yet, so nothing is counted twice
        const remaining = new Set(ordered.slice(0, Math.max(0, ordered.length - p * 100)).map((s) => s.sig));
        if (remaining.size === 0) break;
        for (const tx of (await this.helius.fetchHistory(mint, 1)).txs) {
          if (remaining.has(tx.signature)) seen.set(tx.signature, tx);
        }
        break;
      }
    }
    const txs = [...seen.values()];

    const venues = await this.venueAddresses(mint);
    const agg = new Map<string, { boughtSol: number; buyTxs: number; firstTs: number }>();
    for (const tx of txs) {
      for (const [buyer, spentSol] of this.buyersOf(tx, mint, solPrice)) {
        if (spentSol < minSol || venues.has(buyer)) continue;
        const entry = agg.get(buyer) ?? { boughtSol: 0, buyTxs: 0, firstTs: Number.MAX_SAFE_INTEGER };
        entry.boughtSol += spentSol;
        entry.buyTxs++;
        entry.firstTs = Math.min(entry.firstTs, tx.timestamp);
        agg.set(buyer, entry);
      }
    }

    const ranked = [...agg.entries()].sort((a, b) => a[1].firstTs - b[1].firstTs).slice(0, EARLY_MAX_CANDIDATES);
    const known = await this.prisma.wallet.findMany({
      where: { address: { in: ranked.map(([address]) => address) } },
      select: { address: true },
    });
    const inRoster = new Set(known.map((w) => w.address));
    const times = txs.map((t) => t.timestamp).filter(Boolean);

    // Persist so "early on many tokens" survives restarts. Upsert keeps one row per buyer.
    const scannedAt = new Date();
    await this.prisma.$transaction(
      ranked.map(([address, e], i) =>
        this.prisma.earlyBuyer.upsert({
          where: { mint_wallet: { mint, wallet: address } },
          create: { mint, wallet: address, firstBuyAt: new Date(e.firstTs * 1000), boughtSol: e.boughtSol, buyTxs: e.buyTxs, rank: i + 1, reachedLaunch, scannedAt },
          update: { firstBuyAt: new Date(e.firstTs * 1000), boughtSol: e.boughtSol, buyTxs: e.buyTxs, rank: i + 1, reachedLaunch, scannedAt },
        }),
      ),
    );

    return {
      mint,
      minSol,
      pages,
      scannedSigs: ordered.length,
      scannedTxs: txs.length,
      reachedLaunch,
      launchSeenAt: times.length ? new Date(Math.min(...times) * 1000).toISOString() : null,
      candidates: ranked.map(([address, e], i) => ({
        rank: i + 1,
        address,
        firstBuyAt: new Date(e.firstTs * 1000).toISOString(),
        boughtSol: Math.round(e.boughtSol * 100) / 100,
        buyTxs: e.buyTxs,
        inRoster: inRoster.has(address),
      })),
      fetchedAt: new Date().toISOString(),
    };
  }

  /**
   * Wallets that keep showing up as early buyers. `earlyScore` rewards being early
   * (rank 1 counts more than rank 50), being early on more tokens, and buying big.
   * Win rate is shown alongside, not folded in: a wallet can be early and still lose.
   */
  async earlyRanking(minTokens: number, limit: number): Promise<EarlyRankingRow[]> {
    // Filter in the database: only wallets that reached minTokens come back, so the table
    // is never loaded whole. No `take` here: a cap before scoring would drop wallets by
    // address order, not by rank. Ranking is applied to the full qualifying set, then
    // sliced to `limit`. Memory grows with qualifying wallets, not with all rows.
    const qualifying = await this.prisma.earlyBuyer.groupBy({
      by: ['wallet'],
      _count: { _all: true },
      having: { wallet: { _count: { gte: minTokens } } },
    });
    if (!qualifying.length) return [];
    const rows = await this.prisma.earlyBuyer.findMany({
      where: { wallet: { in: qualifying.map((q) => q.wallet) } },
      select: { wallet: true, mint: true, rank: true, boughtSol: true },
    });
    const byWallet = new Map<string, { tokens: Set<string>; earlyScore: number; solSum: number; bestRank: number }>();
    for (const r of rows) {
      const e = byWallet.get(r.wallet) ?? { tokens: new Set<string>(), earlyScore: 0, solSum: 0, bestRank: Number.MAX_SAFE_INTEGER };
      e.tokens.add(r.mint);
      // 1 / rank: first buyer scores 1.0, 10th scores 0.1. Capped by the scan itself, so it is comparable across tokens.
      e.earlyScore += 1 / Math.max(1, r.rank);
      e.solSum += r.boughtSol;
      e.bestRank = Math.min(e.bestRank, r.rank);
      byWallet.set(r.wallet, e);
    }

    const candidates = [...byWallet.entries()].filter(([, e]) => e.tokens.size >= minTokens);
    const wallets = await this.prisma.wallet.findMany({
      where: { address: { in: candidates.map(([a]) => a) }, purgedAt: null },
      select: { address: true, label: true, metrics: true, observedWins: true, observedTrades: true },
    });
    const info = new Map(wallets.map((w) => [w.address, w]));

    return candidates
      .filter(([address]) => info.has(address)) // purged or never-imported wallets stay out
      .map(([address, e]) => {
        const w = info.get(address)!;
        const m = w.metrics ? (JSON.parse(w.metrics) as { flags?: string[] }) : null;
        return {
          address,
          label: w.label,
          earlyTokens: e.tokens.size,
          bestRank: e.bestRank,
          earlyScore: Math.round(e.earlyScore * 100) / 100,
          avgSolPerEarlyBuy: Math.round((e.solSum / e.tokens.size) * 100) / 100,
          combinedScore: combinedEarlyScore(e.earlyScore, e.solSum / e.tokens.size),
          observedWinRate: w.observedTrades ? Math.round((w.observedWins / w.observedTrades) * 100) / 100 : null,
          observedTrades: w.observedTrades,
          flags: m?.flags ?? [],
        };
      })
      .sort((a, b) => b.combinedScore - a.combinedScore)
      .slice(0, limit);
  }

  /** Per tx: accounts that received the mint -> how much of their own quote they paid. */
  private buyersOf(tx: HeliusTx, mint: string, solPrice: SolPriceAt): Map<string, number> {
    const receivers = new Set<string>();
    for (const t of tx.tokenTransfers ?? []) {
      if (t.mint === mint && t.toUserAccount) receivers.add(t.toUserAccount);
    }
    const spend = new Map<string, number>();
    for (const receiver of receivers) {
      let sol = 0;
      const ad = tx.accountData?.find((a) => a.account === receiver);
      if (ad && ad.nativeBalanceChange < 0) sol += -ad.nativeBalanceChange / LAMPORTS;
      for (const t of tx.tokenTransfers ?? []) {
        if (t.fromUserAccount !== receiver) continue;
        if (t.mint === WSOL) sol += t.tokenAmount;
        else if (t.mint === USDC || t.mint === USDT) sol += t.tokenAmount / solPrice(tx.timestamp);
      }
      if (sol > 0) spend.set(receiver, sol);
    }
    return spend;
  }
}
