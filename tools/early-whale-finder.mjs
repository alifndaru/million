#!/usr/bin/env node
/**
 * Early whale finder: who bought this token FIRST, and how big were they.
 *
 * Walks the token's signature index back toward launch, reads the oldest txs,
 * and ranks size buyers by their first buy time. Output shows when each wallet
 * entered (date + time) and how much SOL it put in.
 *
 *   node tools/early-whale-finder.mjs <mint-or-pool> [--min-sol 1] [--pages 3]
 *        [--max-index-calls 40] [--analyze 5] [--api http://localhost:3001/api]
 *
 * --pages       oldest pages of 100 txs to read (≈10 Helius credits each)
 * --analyze     analyze the top N earliest buyers and add them to the roster
 *               (unsubscribed). Each analysis costs credits; reused if <24h old.
 * --max-index-calls  caps the signature walk (1000 sigs per call). If the cap
 *               is hit, the report says the launch was NOT reached.
 *
 * Needs the API running (npm start).
 */
const args = process.argv.slice(2);
const FLAGS_WITH_VALUE = new Set([
  "--min-sol",
  "--pages",
  "--max-index-calls",
  "--analyze",
  "--api",
]);
const input = args.find(
  (a, i) => !a.startsWith("--") && !FLAGS_WITH_VALUE.has(args[i - 1]),
);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : dflt;
};
const MIN_SOL = Number(opt("min-sol", 1));
const PAGES = Number(opt("pages", 3));
const MAX_INDEX_CALLS = Number(opt("max-index-calls", 40));
const ANALYZE = Number(opt("analyze", 0));
const API = opt("api", "http://localhost:3001/api");

if (!input) {
  console.error(
    "usage: node tools/early-whale-finder.mjs <mint-or-pool> [--min-sol 1] [--pages 3] [--analyze 5]",
  );
  process.exit(1);
}

const getJson = async (url, init) => {
  const res = await fetch(url, init);
  if (!res.ok)
    throw new Error(
      `${init?.method ?? "GET"} ${url} → ${res.status} ${(await res.text()).slice(0, 200)}`,
    );
  return res.json();
};

const QUOTES = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);

/** Resolve a mint or pool address (any case) to the token mint with its real casing. */
async function resolveToken(raw) {
  const direct = await getJson(
    `https://api.dexscreener.com/latest/dex/tokens/${raw}`,
  ).catch(() => null);
  const pair = direct?.pairs?.find(
    (p) => p.chainId === "solana" && p.baseToken.address === raw,
  );
  if (pair) return { mint: raw, symbol: pair.baseToken.symbol };
  const search = await getJson(
    `https://api.dexscreener.com/latest/dex/search?q=${raw}`,
  ).catch(() => ({ pairs: [] }));
  const lower = raw.toLowerCase();
  for (const p of search.pairs ?? []) {
    if (p.chainId !== "solana") continue;
    const sides = [p.baseToken, p.quoteToken];
    const hit = sides.find((t) => t.address.toLowerCase() === lower);
    if (hit && !QUOTES.has(hit.address))
      return { mint: hit.address, symbol: hit.symbol };
    if (p.pairAddress.toLowerCase() === lower) {
      const token = sides.find((t) => !QUOTES.has(t.address)) ?? p.baseToken;
      return { mint: token.address, symbol: token.symbol };
    }
  }
  return null;
}

const fmtWhen = (iso) => {
  const d = new Date(iso);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
};

async function main() {
  const token = await resolveToken(input);
  if (!token) {
    console.error(
      `could not resolve "${input}" to a Solana token or pool on DexScreener`,
    );
    process.exit(1);
  }
  console.log(`token ${token.symbol} ${token.mint}`);
  console.log(
    `earliest buyers with ≥ ${MIN_SOL} ◎, from the oldest ${PAGES} page(s) of txs\n`,
  );

  const report = await getJson(
    `${API}/discovery/token/${token.mint}/early?minSol=${MIN_SOL}&pages=${PAGES}&maxIndexCalls=${MAX_INDEX_CALLS}`,
  );

  if (!report.reachedLaunch) {
    console.log(
      `⚠ launch NOT reached: signature walk capped at ${report.scannedSigs} sigs.`,
    );
    console.log(
      "  Results are the earliest buyers inside that window, not the true first buyers.",
    );
    console.log("  Raise --max-index-calls to walk further back.\n");
  } else {
    console.log(
      `✓ launch reached: ${report.scannedSigs} sigs indexed, ${report.scannedTxs} txs read.\n`,
    );
  }
  if (!report.candidates.length) {
    console.log("No buyers above the threshold in the scanned txs.");
    return;
  }

  console.log("  #  first buy (UTC)       SOL      txs  wallet");
  for (const c of report.candidates) {
    const tag = c.inRoster ? " (in roster)" : "";
    console.log(
      `${String(c.rank).padStart(3)}  ${fmtWhen(c.firstBuyAt).padEnd(20)}  ${c.boughtSol.toFixed(2).padStart(7)}  ${String(c.buyTxs).padStart(4)}  ${c.address}${tag}`,
    );
  }

  if (ANALYZE > 0) {
    const targets = report.candidates.slice(0, ANALYZE);
    const fresh = targets.filter((c) => !c.inRoster);
    if (fresh.length) {
      await getJson(`${API}/wallets/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallets: fresh.map((c) => ({
            address: c.address,
            label: `early ${token.symbol} #${c.rank}`.slice(0, 64),
          })),
          source: "early-whale-finder",
        }),
      });
    }
    console.log(
      `\nAnalyzing top ${targets.length} earliest buyers (Helius credits are spent here)…`,
    );
    for (const c of targets) {
      const res = await getJson(`${API}/wallets/${c.address}/analyze`, {
        method: "POST",
      }).catch((e) => ({ error: String(e.message ?? e) }));
      const m = res.metrics;
      if (!m) {
        console.log(
          `  ${c.address.slice(0, 6)}…  analysis failed: ${(res.error ?? "no metrics").slice(0, 80)}`,
        );
        continue;
      }
      const wr = m.winRate === null ? "—" : `${Math.round(m.winRate * 100)}%`;
      const flags = m.flags?.length ? ` · flags ${m.flags.join(", ")}` : "";
      console.log(
        `  #${c.rank}  ${c.address.slice(0, 6)}…  WR ${wr} over ${m.closedTokens} closed · median hold ${m.medianHoldMinutes ?? "—"}m${flags}`,
      );
    }
    console.log(
      "\nAll analyzed wallets are in your roster, unsubscribed. Subscribe from the wallet page in the deck.",
    );
  }
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
