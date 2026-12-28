/**
 * Venues and routers that appear on both sides of trades they never "own".
 * One list for every consumer: discovery (size buyers) and launch bundling both
 * need it, and a second copy would drift.
 *
 * Seeded with the obvious ones; extend from the sampler in tools/find-infra.mjs,
 * which finds addresses that are top buyers across unrelated tokens.
 */
export const INFRA_ADDRESSES = new Set<string>([
  '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1', // Raydium AMM v4 authority
  'GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL', // Raydium CPMM authority
  '39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg', // pump.fun fee recipient
  'CebN5WGQ4jvEPvsVU4EoHEpgzq1VV7AbicfhtW4xC9iM', // Jupiter referral
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', // Jupiter v6
  'ARu4n5mFdZogZAravu7CcizaojWnS6oqka37gdLT5SZn', // sampler: top buyer on 4/6 unrelated tokens
]);
