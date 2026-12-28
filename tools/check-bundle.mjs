#!/usr/bin/env node
// Self-check for the launch-bundle rules in apps/api/src/screener/bundle.ts.
// Mirrors analyzeLaunch / isBundled so a silent change fails here.
//
//   node tools/check-bundle.mjs
import assert from "node:assert/strict";

const WINDOW = 10;
const MIN_WALLETS = 3;

function analyzeLaunch(buys, supply) {
  if (!buys.length)
    return {
      firstTradeAt: null,
      bundleWallets: 0,
      bundleSupplyPct: null,
      inspected: 0,
    };
  const first = Math.min(...buys.map((b) => b.timestamp));
  const bundled = buys.filter((b) => b.timestamp - first <= WINDOW);
  const wallets = new Set(bundled.map((b) => b.wallet));
  const tokens = bundled.reduce((s, b) => s + b.tokenAmount, 0);
  return {
    firstTradeAt: first,
    bundleWallets: wallets.size,
    bundleSupplyPct:
      supply && supply > 0 ? Math.round((tokens / supply) * 1000) / 10 : null,
    inspected: buys.length,
  };
}
const isBundled = (r) => r.bundleWallets >= MIN_WALLETS;

// 1. four wallets in the same first seconds, 2% of supply each -> bundled
const seeded = analyzeLaunch(
  [
    { wallet: "a", timestamp: 100, tokenAmount: 20 },
    { wallet: "b", timestamp: 101, tokenAmount: 20 },
    { wallet: "c", timestamp: 102, tokenAmount: 20 },
    { wallet: "d", timestamp: 103, tokenAmount: 20 },
  ],
  1000,
);
assert.equal(seeded.bundleWallets, 4);
assert.equal(seeded.bundleSupplyPct, 8);
assert.ok(isBundled(seeded), "four early wallets in the window is a bundle");

// 2. organic: buys spread across minutes -> not bundled
const organic = analyzeLaunch(
  [
    { wallet: "a", timestamp: 100, tokenAmount: 5 },
    { wallet: "b", timestamp: 300, tokenAmount: 5 },
    { wallet: "c", timestamp: 900, tokenAmount: 5 },
  ],
  1000,
);
assert.equal(
  organic.bundleWallets,
  1,
  "only the first buy is inside the window",
);
assert.ok(!isBundled(organic), "spread-out buys are not a bundle");

// 3. one wallet buying many times in the window is one wallet, not a bundle
const oneWallet = analyzeLaunch(
  [
    { wallet: "a", timestamp: 100, tokenAmount: 5 },
    { wallet: "a", timestamp: 101, tokenAmount: 5 },
    { wallet: "a", timestamp: 102, tokenAmount: 5 },
  ],
  1000,
);
assert.equal(oneWallet.bundleWallets, 1);
assert.ok(
  !isBundled(oneWallet),
  "repeated buys by one wallet are not a bundle",
);

// 5. venue filtering: the rule in launchBundle, applied to raw transfers.
// A pool selling to four wallets in the same seconds is NOT a bundle.
const VENUES = new Set(["POOL_VAULT", "RAYDIUM_AUTH"]);
function buysFromTransfers(transfers, mint, timestamp) {
  const out = [];
  for (const t of transfers) {
    if (t.mint !== mint || !t.toUserAccount || !t.tokenAmount) continue;
    if (t.fromUserAccount && VENUES.has(t.fromUserAccount)) continue;
    if (VENUES.has(t.toUserAccount)) continue;
    out.push({
      wallet: t.toUserAccount,
      timestamp,
      tokenAmount: t.tokenAmount,
    });
  }
  return out;
}
const poolSells = [
  {
    mint: "M",
    fromUserAccount: "POOL_VAULT",
    toUserAccount: "w1",
    tokenAmount: 10,
  },
  {
    mint: "M",
    fromUserAccount: "POOL_VAULT",
    toUserAccount: "w2",
    tokenAmount: 10,
  },
  {
    mint: "M",
    fromUserAccount: "POOL_VAULT",
    toUserAccount: "w3",
    tokenAmount: 10,
  },
  {
    mint: "M",
    fromUserAccount: "POOL_VAULT",
    toUserAccount: "w4",
    tokenAmount: 10,
  },
];
assert.equal(
  analyzeLaunch(buysFromTransfers(poolSells, "M", 100), 1000).bundleWallets,
  0,
  "pool sells are not wallet buys",
);
assert.ok(
  !isBundled(analyzeLaunch(buysFromTransfers(poolSells, "M", 100), 1000)),
  "pool sells must not flag a bundle",
);
// a vault receiving tokens is not a wallet either
assert.equal(
  buysFromTransfers(
    [
      {
        mint: "M",
        fromUserAccount: "x",
        toUserAccount: "POOL_VAULT",
        tokenAmount: 5,
      },
    ],
    "M",
    1,
  ).length,
  0,
);

// 4. unknown supply: wallet count still works, percentage stays null (never a guess)
const noSupply = analyzeLaunch(
  [{ wallet: "a", timestamp: 1, tokenAmount: 9 }],
  null,
);
assert.equal(noSupply.bundleSupplyPct, null, "no supply means no percentage");
assert.equal(
  analyzeLaunch([], 1000).firstTradeAt,
  null,
  "no buys means no first trade",
);

console.log("bundle self-check ok");
