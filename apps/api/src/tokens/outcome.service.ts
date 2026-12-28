import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { GemToken } from '@million/shared';
import { PrismaService } from '../prisma.service';
import { DexScreenerService } from '../analysis/dexscreener.service';

const SWEEP_MS = 10 * 60_000;
const WINDOW_1H = 60 * 60_000;
const WINDOW_6H = 6 * 60 * 60_000;
const WINDOW_24H = 24 * 60 * 60_000;
const SWEEP_BATCH = 100;

export interface OutcomeSummary {
  resolved: number;
  note: string;
  groups: { verdict: string; tokens: number; hit2xWithin24h: number; hit2xRate: number; deadRate: number; medianReturn24hPct: number | null }[];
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
      select: { verdict: true, priceAtDetectUsd: true, maxPrice1hUsd: true, maxPrice6hUsd: true, maxPrice24hUsd: true, price24hUsd: true, dead: true },
    });
    const byVerdict = new Map<string, typeof rows>();
    for (const r of rows) {
      const list = byVerdict.get(r.verdict) ?? [];
      list.push(r);
      byVerdict.set(r.verdict, list);
    }
    const groups = [...byVerdict.entries()].map(([verdict, list]) => {
      const base = (r: (typeof rows)[number]) => r.priceAtDetectUsd ?? 0;
      const hit2x = (r: (typeof rows)[number]) => (r.maxPrice24hUsd ?? 0) >= 2 * base(r);
      const dead = list.filter((r) => r.dead).length;
      return {
        verdict,
        tokens: list.length,
        hit2xWithin24h: list.filter(hit2x).length,
        hit2xRate: Math.round((list.filter(hit2x).length / list.length) * 1000) / 10,
        deadRate: Math.round((dead / list.length) * 1000) / 10,
        medianReturn24hPct: median(list.map((r) => ((r.price24hUsd ?? 0) / base(r) - 1) * 100)),
      };
    });
    return {
      resolved: rows.length,
      note: 'Max = highest sampled price, so hit rates are lower bounds. Compare verdicts, not absolute rates.',
      groups: groups.sort((a, b) => a.verdict.localeCompare(b.verdict)),
    };
  }

  /** Fill in windowed maxes for every row whose 24h window has not closed yet. */
  async sweep(): Promise<number> {
    const open = await this.prisma.tokenOutcome.findMany({
      where: { resolvedAt: null, detectedAt: { lt: new Date() } },
      orderBy: { detectedAt: 'asc' },
      take: SWEEP_BATCH,
    });
    if (!open.length) return 0;

    const prices = await this.dexscreener.fetchPrices([...new Set(open.map((o) => o.mint))]);
    const now = Date.now();
    for (const row of open) {
      const age = now - row.detectedAt.getTime();
      const sample = prices.get(row.mint);
      // no quote = pool gone. Counted as zero, not skipped, or dead tokens vanish from the data.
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


      await this.prisma.tokenOutcome.update({ where: { id: row.id }, data: update });
    }
    this.log.log(`outcome sweep: ${open.length} token(s) updated`);
    return open.length;
  }
}
