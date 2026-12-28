/**
 * Launch bundling: wallets that bought in the first seconds of a token's life.
 * Teams often seed supply to several wallets in one transaction block, which is
 * hidden team supply. This is a heuristic, not proof.
 *
 * Block numbers are not in the enhanced tx data we read, only unix seconds, so
 * "same block" is approximated as "within BUNDLE_WINDOW_SEC of the first trade
 * we saw". That is coarser than a block, so it can flag organic early buys too.
 */
export const BUNDLE_WINDOW_SEC = 10;
export const BUNDLE_MIN_WALLETS = 3;
export const BUNDLE_SUPPLY_PCT_WARN = 10;

export interface LaunchBuy {
  wallet: string;
  timestamp: number; // unix seconds
  tokenAmount: number; // tokens received, in whole tokens
}

export interface BundleResult {
  firstTradeAt: number | null;
  bundleWallets: number;
  bundleSupplyPct: number | null;
  inspected: number;
}

/** Summarize early buys. `supply` is total token supply in whole tokens, or null if unknown. */
export function analyzeLaunch(buys: LaunchBuy[], supply: number | null): BundleResult {
  if (!buys.length) return { firstTradeAt: null, bundleWallets: 0, bundleSupplyPct: null, inspected: 0 };
  const firstTradeAt = Math.min(...buys.map((b) => b.timestamp));
  const bundled = buys.filter((b) => b.timestamp - firstTradeAt <= BUNDLE_WINDOW_SEC);
  const wallets = new Set(bundled.map((b) => b.wallet));
  const bundledTokens = bundled.reduce((s, b) => s + b.tokenAmount, 0);
  return {
    firstTradeAt,
    bundleWallets: wallets.size,
    bundleSupplyPct: supply && supply > 0 ? Math.round((bundledTokens / supply) * 1000) / 10 : null,
    inspected: buys.length,
  };
}

export function isBundled(r: BundleResult): boolean {
  return r.bundleWallets >= BUNDLE_MIN_WALLETS;
}
