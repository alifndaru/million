#!/usr/bin/env node
/**
 * Self-check for the oldest-page cursor math in DiscoveryService.early().
 *
 * ordered = signatures newest → oldest (index 0 = newest, len-1 = oldest).
 * Helius `before: X` returns the txs strictly OLDER than X, so the page for
 * cursor index c covers indices c+1 .. c+100. For oldest page p, c = len-(p+1)*100-1.
 * When that cursor would be negative, the newest remainder (indices 0..len-p*100-1)
 * is fetched and filtered to exactly those sigs.
 *
 *   node tools/check-early-pages.mjs
 */
import assert from "node:assert/strict";

/** Indices covered by reading `pages` oldest pages, mirroring discovery.service.ts early(). */
function coveredIndices(len, pages) {
  const covered = new Set();
  for (let p = 0; p < pages; p++) {
    const cursorIdx = len - (p + 1) * 100 - 1;
    if (cursorIdx >= 0) {
      for (let i = cursorIdx + 1; i <= cursorIdx + 100 && i < len; i++)
        covered.add(i);
    } else {
      const remaining = len - p * 100; // newest slice still unread: indices 0..remaining-1
      for (let i = 0; i < remaining; i++) covered.add(i);
      break;
    }
  }
  return covered;
}

const cases = [
  { len: 350, pages: 1, expect: 100, oldest: 250 }, // oldest 100: indices 250..349
  { len: 350, pages: 3, expect: 300, oldest: 50 },
  { len: 350, pages: 4, expect: 350, oldest: 0 }, // whole set, nothing counted twice
  { len: 120, pages: 3, expect: 120, oldest: 0 }, // short history: tail case only
];

for (const c of cases) {
  const covered = coveredIndices(c.len, c.pages);
  assert.equal(
    covered.size,
    c.expect,
    `len=${c.len} pages=${c.pages}: covered ${covered.size}, expected ${c.expect}`,
  );
  assert.ok(
    covered.has(c.oldest) || c.expect === 0,
    `len=${c.len} pages=${c.pages}: oldest index ${c.oldest} must be read`,
  );
  assert.ok(
    [...covered].every((i) => i >= 0 && i < c.len),
    "indices must be in range",
  );
}
console.log("early-pages self-check ok");
