import type { TokenCheck } from '@million/shared';

/**
 * Plain-language copy for gauntlet rows. The stored check ids and labels are
 * untouched; this only changes what the deck shows, so saved reports still read.
 */

export interface CheckCopy {
  title: string; // what a person needs to understand
  why: string; // what it means for the trade, in one sentence
}

/** Keyed by TokenCheck.id. Unknown ids fall back to the stored label. */
export const CHECK_COPY: Record<string, CheckCopy> = {
  'mint-authority': {
    title: 'Pemilik bisa mencetak token baru',
    why: 'Kalau masih aktif, pemilik bisa menggandakan supply dan menurunkan harga kamu.',
  },
  'freeze-authority': {
    title: 'Pemilik bisa membekukan dompet',
    why: 'Kalau masih aktif, kamu bisa membeli tapi tidak bisa menjual (honeypot).',
  },
  'metadata-mutable': {
    title: 'Nama dan gambar bisa diubah',
    why: 'Umum di token baru. Tidak mengubah hasil, hanya perlu diwaspadai.',
  },
  'token-program': {
    title: 'Jenis token',
    why: 'Token-2022 bisa punya pajak transfer atau aturan khusus. Cek ekstensinya.',
  },
  liquidity: {
    title: 'Likuiditas pool',
    why: 'Pool tipis membuat harga mudah bergerak, dan kamu sulit keluar dengan harga wajar.',
  },
  'lp-lock': {
    title: 'Likuiditas terkunci',
    why: 'Kalau likuiditas tidak terkunci, pembuat token bisa menariknya dan pool kosong.',
  },
  'top10-holders': {
    title: 'Kepemilikan 10 holder teratas',
    why: 'Kalau terlalu besar, beberapa wallet bisa menjatuhkan harga kapan saja.',
  },
  rugcheck: {
    title: 'Pemeriksaan risiko eksternal (RugCheck)',
    why: 'Skor dari layanan luar. Bagus sebagai pembanding, bukan keputusan akhir.',
  },
  'deployer-history': {
    title: 'Riwayat pembuat token',
    why: 'Pembuat yang sering meluncurkan token gagal atau menipu punya pola yang bisa dikenali.',
  },
  'deployer-funding': {
    title: 'Sumber dana pembuat token',
    why: 'Kalau pembuat didanai dari wallet yang terkait banyak token gagal, itu tanda bahaya.',
  },
  'sell-simulation': {
    title: 'Bisa dijual kembali?',
    why: 'Simulasi jual. Kalau gagal, kemungkinan besar honeypot atau pajak jual sangat besar.',
  },
  'sell-sim-deep': {
    title: 'Bisa dijual kembali (cek on-chain)',
    why: 'Simulasi jual di blockchain. Mengonfirmasi hasil simulasi cepat.',
  },
  'launch-bundle': {
    title: 'Pembelian di detik-detik pertama',
    why: 'Banyak wallet beli bersamaan saat peluncuran bisa berarti tim menyiapkan supply. Ini hanya informasi, tidak mengubah hasil.',
  },
};

/**
 * Checks that do not decide the verdict. Must match INFORMATIONAL_CHECK_IDS in the API.
 * metadata-mutable is deliberately NOT here: the API keeps it in the verdict (it is always
 * pass, so it never changes the result), and the two lists must agree.
 */
export const INFORMATIONAL_IDS = new Set(['launch-bundle']);

const ORDER: Record<string, number> = { fail: 0, warn: 1, unknown: 2, pass: 3 };

export function copyFor(check: TokenCheck): CheckCopy {
  return CHECK_COPY[check.id] ?? { title: check.label, why: check.detail };
}

/** The one sentence a reader needs first: why the verdict is what it is. */
export function verdictReason(checks: TokenCheck[]): string {
  const decisive = checks.filter((c) => !INFORMATIONAL_IDS.has(c.id));
  const failed = decisive.filter((c) => c.status === 'fail');
  if (failed.length) return `Ditolak karena: ${failed.map((c) => copyFor(c).title.toLowerCase()).join(', ')}.`;
  const warned = decisive.filter((c) => c.status === 'warn');
  if (warned.length) return `Perlu hati-hati: ${warned.map((c) => copyFor(c).title.toLowerCase()).join(', ')}.`;
  if (decisive.every((c) => c.status === 'unknown')) return 'Belum cukup data untuk menilai. Coba cek ulang nanti.';
  return 'Lolos semua cek yang menentukan. Ini bukan jaminan, dan informasi di bawah tetap perlu dibaca.';
}

/** Decisive rows first (worst first), then informational rows. */
export function groupChecks(checks: TokenCheck[]): { decisive: TokenCheck[]; info: TokenCheck[] } {
  const sortBy = (a: TokenCheck, b: TokenCheck) => ORDER[a.status] - ORDER[b.status];
  return {
    decisive: checks.filter((c) => !INFORMATIONAL_IDS.has(c.id)).sort(sortBy),
    info: checks.filter((c) => INFORMATIONAL_IDS.has(c.id)).sort(sortBy),
  };
}
