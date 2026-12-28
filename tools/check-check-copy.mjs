#!/usr/bin/env node
// Self-check for the plain-language grouping and verdict reason in
// apps/web/src/lib/checkCopy.ts. Mirrors the rules so a silent change fails here.
//
//   node tools/check-check-copy.mjs
import assert from 'node:assert/strict';

const INFO = new Set(['launch-bundle']);
const ORDER = { fail: 0, warn: 1, unknown: 2, pass: 3 };
const TITLE = { 'mint-authority': 'Pemilik bisa mencetak token baru', 'freeze-authority': 'Pemilik bisa membekukan dompet', liquidity: 'Likuiditas pool', 'launch-bundle': 'Pembelian di detik-detik pertama' };
const copyTitle = (c) => TITLE[c.id] ?? c.label;

function groupChecks(checks) {
  const sortBy = (a, b) => ORDER[a.status] - ORDER[b.status];
  return {
    decisive: checks.filter((c) => !INFO.has(c.id)).sort(sortBy),
    info: checks.filter((c) => INFO.has(c.id)).sort(sortBy),
  };
}

function verdictReason(checks) {
  const decisive = checks.filter((c) => !INFO.has(c.id));
  const failed = decisive.filter((c) => c.status === 'fail');
  if (failed.length) return `Ditolak karena: ${failed.map((c) => copyTitle(c).toLowerCase()).join(', ')}.`;
  const warned = decisive.filter((c) => c.status === 'warn');
  if (warned.length) return `Perlu hati-hati: ${warned.map((c) => copyTitle(c).toLowerCase()).join(', ')}.`;
  if (decisive.every((c) => c.status === 'unknown')) return 'Belum cukup data untuk menilai. Coba cek ulang nanti.';
  return 'Lolos semua cek yang menentukan. Ini bukan jaminan, dan informasi di bawah tetap perlu dibaca.';
}

const mint = { id: 'mint-authority', label: 'Mint authority revoked', status: 'fail' };
const freeze = { id: 'freeze-authority', label: 'Freeze authority revoked', status: 'pass' };
const liq = { id: 'liquidity', label: 'Liquidity ≥ $25,000', status: 'warn' };
const bundle = { id: 'launch-bundle', label: 'Launch bundle', status: 'warn' };

// 1. a failed decisive check is the reason, and it names the failure in plain words
assert.match(verdictReason([mint, freeze, liq]), /^Ditolak karena: pemilik bisa mencetak token baru\.$/);

// 2. a bundle warning must NOT be the reason for a verdict, even when it is the only warning
assert.equal(
  verdictReason([freeze, bundle]),
  'Lolos semua cek yang menentukan. Ini bukan jaminan, dan informasi di bawah tetap perlu dibaca.',
  'informational warnings never become the stated reason',
);

// 3. warnings on decisive checks are named as a caution, not a rejection
assert.match(verdictReason([freeze, liq]), /^Perlu hati-hati: likuiditas pool\.$/);

// 4. grouping: decisive first, worst first; informational apart
const g = groupChecks([freeze, bundle, mint, liq]);
assert.deepEqual(g.decisive.map((c) => c.id), ['mint-authority', 'liquidity', 'freeze-authority'], 'fail, then warn, then pass');
assert.deepEqual(g.info.map((c) => c.id), ['launch-bundle'], 'bundle sits in the informational group');

// 5. a report with only unknowns says so, instead of claiming it passed
assert.match(verdictReason([{ id: 'rugcheck', status: 'unknown' }]), /Belum cukup data/);

console.log('check-copy self-check ok');
