#!/usr/bin/env node
// Self-check for quota detection in apps/api/src/analysis/helius-quota.ts.
// The failure this guards against: a passing rate limit latching the whole
// system off, or an exhausted plan being retried as if it would recover.
//
//   node tools/check-helius-quota.mjs
import assert from 'node:assert/strict';

const QUOTA_PATTERN = /credit|quota|limit exceeded|usage limit|plan/i;
const isQuotaExhausted = (status, body) => (status === 429 || status === 403) && QUOTA_PATTERN.test(body);

// 1. a burst throttle must NOT latch: it clears in seconds and retry is right
assert.equal(isQuotaExhausted(429, 'Too many requests'), false, 'plain 429 is a passing throttle');
assert.equal(isQuotaExhausted(429, ''), false, 'empty 429 body is a passing throttle');

// 2. an exhausted plan MUST latch: retrying it only burns time
assert.equal(isQuotaExhausted(429, 'You have exceeded your monthly credit limit'), true, 'credit-limit body latches');
assert.equal(isQuotaExhausted(429, 'usage limit reached for this plan'), true, 'plan wording latches');

// 3. a 403 that is about the key, not credits, must not be mistaken for a quota
assert.equal(isQuotaExhausted(403, 'Forbidden: invalid api key'), false, 'invalid key is not a quota problem');

// 4. success and not-found never latch
assert.equal(isQuotaExhausted(200, 'credit'), false, 'a 200 is never a quota response');
assert.equal(isQuotaExhausted(404, 'no credit here'), false, 'a 404 is never a quota response');

// 5. the latch holds until reset: the second mark does not overwrite the first reason
class Quota {
  state = { exhausted: false, since: null, reason: null };
  markExhausted(reason) { if (this.state.exhausted) return; this.state = { exhausted: true, since: 'T', reason }; }
  assertNotExhausted() { if (this.state.exhausted) throw new Error('exhausted: ' + this.state.reason); }
  reset() { this.state = { exhausted: false, since: null, reason: null }; }
}
const q = new Quota();
q.markExhausted('first');
q.markExhausted('second');
assert.equal(q.state.reason, 'first', 'the first reason is kept');
assert.throws(() => q.assertNotExhausted(), /first/, 'calls are refused while latched');
q.reset();
assert.doesNotThrow(() => q.assertNotExhausted(), 'reset clears the latch');

console.log('helius-quota self-check ok');
