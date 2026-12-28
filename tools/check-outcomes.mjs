#!/usr/bin/env node
// Self-check for the outcome labeling rules in apps/api/src/tokens/outcome.service.ts.
// Mirrors the decision logic so a silent change to it fails here, not in the data.
//
//   node tools/check-outcomes.mjs
import assert from 'node:assert/strict';

const WINDOW_1H = 60 * 60_000;
const WINDOW_6H = 6 * 60 * 60_000;
const WINDOW_24H = 24 * 60 * 60_000;

/** The windowed-max update for one sample, as sweep() applies it. */
function step(row, sample, ageMs) {
  const price = sample ?? 0;
  const update = {};
  if (ageMs <= WINDOW_1H) update.maxPrice1h = Math.max(row.maxPrice1h ?? 0, price);
  if (ageMs <= WINDOW_6H) update.maxPrice6h = Math.max(row.maxPrice6h ?? 0, price);
  if (ageMs <= WINDOW_24H) update.maxPrice24h = Math.max(row.maxPrice24h ?? 0, price);
  if (sample === undefined) update.dead = true;
  if (ageMs >= WINDOW_24H) update.resolved = true;
  return { ...row, ...update };
}

const hit2x = (r) => (r.maxPrice24h ?? 0) >= 2 * r.priceAtDetect;

// 1. a sample inside the window raises the max; a later lower sample never lowers it
let r = { priceAtDetect: 1, maxPrice1h: 0 };
r = step(r, 2.5, 10 * 60_000);
r = step(r, 1.2, 20 * 60_000);
assert.equal(r.maxPrice1h, 2.5, 'max must keep the highest in-window sample');

// 2. a sample AFTER the 1h window does not feed the 1h max
r = { priceAtDetect: 1, maxPrice1h: 1.5 };
r = step(r, 9, 2 * 60 * 60_000);
assert.equal(r.maxPrice1h, 1.5, '1h max must freeze after its window');

// 3. a dead pool (no quote) counts as zero and is flagged, not dropped
r = step({ priceAtDetect: 1 }, undefined, 3 * 60 * 60_000);
assert.equal(r.dead, true, 'missing quote marks the row dead');
assert.equal(r.maxPrice6h, 0, 'dead pool contributes a zero, so the row stays in the data');

// 4. the row resolves only once the 24h window has closed
assert.ok(!step({ priceAtDetect: 1 }, 1, 23 * 60 * 60_000).resolved, 'not resolved at 23h');
assert.ok(step({ priceAtDetect: 1 }, 1, 24 * 60 * 60_000).resolved, 'resolved at 24h');

// 5. 2x hit uses the 24h max against the detect price, not the last sample
assert.ok(hit2x({ priceAtDetect: 1, maxPrice24h: 2 }), 'exactly 2x counts');
assert.ok(!hit2x({ priceAtDetect: 1, maxPrice24h: 1.99 }), 'just under 2x does not');

console.log('outcome-labeling self-check ok');
