#!/usr/bin/env node
// Self-check for the bug behind "pembeli paling awal tidak muncul": a failed
// Helius call was swallowed, so "refused" looked identical to "no history".
// Mirrors signatureIndex's walk with a fake RPC, so no key or network is needed.
//
//   node tools/check-early-errors.mjs
import assert from 'node:assert/strict';

// the walk as it now behaves: errors propagate, only an empty page ends it
async function signatureIndex(rpc, maxCalls) {
  const all = [];
  let before;
  for (let i = 0; i < maxCalls; i++) {
    const page = await rpc(before ? { before } : {});
    if (!page?.length) break;
    for (const row of page) all.push(row.signature);
    before = page[page.length - 1].signature;
    if (page.length < 1000) break;
  }
  return all;
}

// 1. Helius refuses (quota, bad key): the error must reach the caller, not an empty list
const refused = async () => {
  throw new Error('Helius RPC getSignaturesForAddress responded 429');
};
await assert.rejects(() => signatureIndex(refused, 5), /responded 429/, 'a refused call must surface as an error');

// 2. a token with genuinely no history: empty result, no error
const empty = async () => [];
assert.deepEqual(await signatureIndex(empty, 5), [], 'no history is an empty result, not an error');

// 3. a short history: walks once and stops, returns everything it read
const short = async () => [{ signature: 'a' }, { signature: 'b' }];
assert.deepEqual(await signatureIndex(short, 5), ['a', 'b']);

// 4. a failure on the second page keeps no partial data silently: the error wins
let calls = 0;
const flakyLater = async () => {
  calls++;
  if (calls === 1) return Array.from({ length: 1000 }, (_, i) => ({ signature: 's' + i }));
  throw new Error('Helius RPC getSignaturesForAddress responded 503');
};
await assert.rejects(() => signatureIndex(flakyLater, 5), /503/, 'a later failure must not be hidden behind partial data');

console.log('early-errors self-check ok');
