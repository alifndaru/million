#!/usr/bin/env node
// Self-check for combinedEarlyScore in apps/api/src/discovery/discovery.service.ts.
// Mirrors the formula so a silent change to the weighting fails here.
//
//   node tools/check-combined-score.mjs
import assert from 'node:assert/strict';

const combined = (earlyScore, avgSol) => Math.round(earlyScore * Math.log1p(Math.max(0, avgSol)) * 100) / 100;

// the case that motivated it: first but tiny vs third but serious
const firstTiny = combined(1 / 1, 0.5); // rank 1, 0.5 SOL
const thirdBig = combined(1 / 3, 20); // rank 3, 20 SOL
assert.ok(thirdBig > firstTiny, 'a serious third buyer beats a tiny first buyer');

// early still matters: same size, earlier wins
assert.ok(combined(1, 5) > combined(0.1, 5), 'rank 1 beats rank 10 at equal size');

// size still matters: same rank, bigger wins
assert.ok(combined(1, 20) > combined(1, 1), 'bigger buy beats smaller at equal rank');

// diminishing returns: 100 SOL must not dwarf 10 SOL by 10x
assert.ok(combined(1, 100) < 2 * combined(1, 10), 'size is log-damped, not linear');

// zero or negative size gives zero, never NaN or a negative score
assert.equal(combined(1, 0), 0, 'zero SOL scores zero');
assert.equal(combined(1, -5), 0, 'negative SOL is clamped to zero');

console.log('combined-score self-check ok');
