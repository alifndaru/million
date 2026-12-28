#!/usr/bin/env node
// Self-check for the earlyScore weighting in DiscoveryService.earlyRanking().
// Rank 1 must outweigh rank 10, and being early on more tokens must add up.
//
//   node tools/check-early-ranking.mjs
import assert from 'node:assert/strict';

const score = (ranks) => ranks.reduce((s, r) => s + 1 / Math.max(1, r), 0);

assert.equal(score([1]), 1, 'first buyer scores 1.0');
assert.ok(score([1]) > score([10]), 'rank 1 beats rank 10');
assert.ok(score([1, 1]) > score([1]), 'early on two tokens beats one');
assert.ok(score([2, 2, 2]) > score([1]), 'three rank-2 buys beat one rank-1 buy');
assert.equal(score([0]), 1, 'rank 0 is clamped, never infinite');
console.log('early-ranking self-check ok');
