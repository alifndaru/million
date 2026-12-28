import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { GemToken } from '@million/shared';
import { PrismaService } from '../prisma.service';
import { DexScreenerService } from '../analysis/dexscreener.service';

const SWEEP_MS = 10 * 60_000;
const WINDOW_1H = 60 * 60_000;
const WINDOW_6H = 6 * 60 * 60_000;
const WINDOW_24H = 24 * 60 * 60_000;
const SWEEP_BATCH = 100;
const MIN_GROUP_SAMPLE = 30;

export interface OutcomeSummary {
  resolved: number;
  note: string;
  groups: { verdict: string; launchBundled: boolean; tokens: number; smallSample: boolean; hit2xWithin24h: number; hit2xRate: number; deadRate: number; medianReturn24hPct: number | null }[];
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10) / 10;
}

/**
 * Labels every token the gauntlet judged, so filters can be tested against
 * outcomes instead of against a handful of memorable wins.
 *
 * Detection is recorded once per mint (first verdict wins, so a later re-check
 * cannot rewrite history). A sweep then samples the price and keeps the highest
 * sample in each window. Sampling is periodic, so these maxes are lower bounds
 * on the real peaks.
 */
@Injectable()
export class OutcomeService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(OutcomeService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly dexscreener: DexScreenerService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.sweep(), SWEEP_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Record every token in a gems run that does not have an outcome row yet. */
  async recordDetections(gems: GemToken[]): Promise<number> {
    if (!gems.length) return 0;
    const known = await this.prisma.tokenOutcome.findMany({
      where: { mint: { in: gems.map((g) => g.mint) } },
      select: { mint: true },
    });
    const knownSet = new Set(known.map((k) => k.mint));
    const fresh = gems.filter((g) => !knownSet.has(g.mint));
    if (!fresh.length) return 0;

    const prices = await this.dexscreener.fetchPrices(fresh.map((g) => g.mint));
    let recorded = 0;
    for (const g of fresh) {
      // create-or-ignore: two gems runs can race on the same mint, and the first verdict must stick
      const existing = await this.prisma.tokenOutcome.findUnique({ where: { mint: g.mint }, select: { id: true } });
      if (existing) continue;
      await this.prisma.tokenOutcome
        .create({
          data: {
            mint: g.mint,
            symbol: g.symbol,
            verdict: g.verdict,
            launchBundled: g.launchBundled,
            priceAtDetectUsd: prices.get(g.mint) ?? null,
            liquidityAtDetectUsd: g.liquidityUsd,
            marketCapAtDetectUsd: g.marketCapUsd,
          },
        })
        .then(() => recorded++)
        .catch(() => undefined); // lost a race to a parallel run: the row exists, which is the outcome we want
    }
    return recorded;
  }

  /**
   * Hit rates by verdict. "Hit" = the 1h max reached 2x of the detect price.
   * Only rows whose 24h window has closed count, so a token still in its window
   * cannot inflate or deflate the rate.
   */
  async summary(): Promise<OutcomeSummary> {
    const rows = await this.prisma.tokenOutcome.findMany({
      where: { resolvedAt: { not: null }, priceAtDetectUsd: { gt: 0 } },
      select: { verdict: true, launchBundled: true, priceAtDetectUsd: true, maxPrice1hUsd: true, maxPrice6hUsd: true, maxPrice24hUsd: true, price24hUsd: true, dead: true },
    });
    // group by verdict AND launch bundling, so bundled vs clean is read within the same verdict
    const byGroup = new Map<string, typeof rows>();
    for (const r of rows) {
      const key = `${r.verdict}|${r.launchBundled ? 'bundled' : 'clean'}`;
      const list = byGroup.get(key) ?? [];
      list.push(r);
      byGroup.set(key, list);
    }
    const groups = [...byGroup.entries()].map(([key, list]) => {
      const [verdict, bundling] = key.split('|');
      const base = (r: (typeof rows)[number]) => r.priceAtDetectUsd ?? 0;
      const hit2x = (r: (typeof rows)[number]) => (r.maxPrice24hUsd ?? 0) >= 2 * base(r);
      const dead = list.filter((r) => r.dead).length;
      return {
        verdict,
        launchBundled: bundling === 'bundled',
        tokens: list.length,
        // under 30 rows a single token moves the rate by several points; say so instead of implying a trend
        smallSample: list.length < MIN_GROUP_SAMPLE,
        hit2xWithin24h: list.filter(hit2x).length,
        hit2xRate: Math.round((list.filter(hit2x).length / list.length) * 1000) / 10,
        deadRate: Math.round((dead / list.length) * 1000) / 10,
        medianReturn24hPct: median(list.map((r) => ((r.price24hUsd ?? 0) / base(r) - 1) * 100)),
      };
    });
    return {
      resolved: rows.length,
      note: 'Max = highest sampled price, so hit rates are lower bounds. Compare verdicts, not absolute rates.',
      groups: groups.sort((a, b) => a.verdict.localeCompare(b.verdict) || Number(a.launchBundled) - Number(b.launchBundled)),
    };
  }

  /** Fill in windowed maxes for every row whose 24h window has not closed yet. */
  async sweep(): Promise<number> {
    // least-recently-swept first (nulls first): a row that keeps failing gets its turn
    // again only after the others, instead of blocking the front of the queue
    const open = await this.prisma.tokenOutcome.findMany({
      where: { resolvedAt: null, detectedAt: { lt: new Date() } },
      orderBy: [{ lastSweptAt: { sort: 'asc', nulls: 'first' } }, { detectedAt: 'asc' }],
      take: SWEEP_BATCH,
    });
    if (!open.length) return 0;

    const { prices, unasked } = await this.dexscreener.fetchPricesDetailed([...new Set(open.map((o) => o.mint))]);
    const now = Date.now();
    let updated = 0;
    for (const row of open) {
      // the request for this mint never succeeded: say nothing about the token this round
      // (not dead, not zero). Stamp it so it goes to the back of the queue.
      if (unasked.has(row.mint)) {
        await this.prisma.tokenOutcome.update({ where: { id: row.id }, data: { lastSweptAt: new Date() } });
        continue;
      }

      const age = now - row.detectedAt.getTime();
      const sample = prices.get(row.mint);
      // the request worked and returned no quote: the pool is gone. Counted as zero, not
      // skipped, or dead tokens vanish from the data.
      const price = sample ?? 0;
      const update: Record<string, unknown> = {};

      if (age <= WINDOW_1H) update.maxPrice1hUsd = Math.max(row.maxPrice1hUsd ?? 0, price);
      if (age <= WINDOW_6H) update.maxPrice6hUsd = Math.max(row.maxPrice6hUsd ?? 0, price);
      if (age <= WINDOW_24H) update.maxPrice24hUsd = Math.max(row.maxPrice24hUsd ?? 0, price);
      if (sample === undefined) update.dead = true;
      if (age >= WINDOW_24H) {
        update.price24hUsd = price;
        update.resolvedAt = new Date();
      }

      await this.prisma.tokenOutcome.update({ where: { id: row.id }, data: { ...update, lastSweptAt: new Date() } });
      updated++;
    }
    this.log.log(`outcome sweep: ${updated} of ${open.length} token(s) updated, ${unasked.size} mint(s) skipped after a failed request`);
    return updated;
  }
}
