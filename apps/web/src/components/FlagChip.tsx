import type { WalletFlag } from '@million/shared';

const FLAG_INFO: Record<WalletFlag, { label: string; title: string; warn: boolean }> = {
  FRESH_WALLET: { label: 'baru', title: 'Aktif pertama kali < 7 hari lalu', warn: true },
  SNIPER_SPEED: { label: 'sniper', title: 'Median hold < 5 menit — tidak bisa di-copy manual', warn: true },
  HIGH_WINRATE_SUS: { label: 'sus winrate', title: '>90% win rate dari 20+ token — kemungkinan farming untuk copy-trader', warn: true },
  LOW_ACTIVITY: { label: 'data sedikit', title: '< 5 trade selesai — statistik belum bisa dipercaya', warn: false },
  DORMANT: { label: 'tidak aktif', title: 'Tidak ada swap 14 hari terakhir', warn: false },
  UNBACKED_HISTORY: { label: 'unbacked', title: 'Sebagian besar profit berasal dari jual token yang tidak terlihat dibelinya — history beli sebelum window analisis. PnL dan skor tidak bisa dipercaya.', warn: true },
  DISTRIBUTOR: { label: 'distributor', title: 'Jual jauh lebih banyak dari beli — holder awal yang keluar. PnL nyata tapi strategi tidak bisa di-copy.', warn: true },
  BOT_INFRA: { label: 'bot/infra', title: 'Infrastruktur otomatis (broker/volume/MEV), bukan trader — statistik tidak bermakna', warn: true },
};

/** All flags as selectable filter options, labels matching the chips. */
export const FLAG_OPTIONS = (Object.keys(FLAG_INFO) as WalletFlag[]).map((value) => ({
  value,
  label: FLAG_INFO[value].label,
}));

export function FlagChip({ flag, size = 'sm' }: { flag: WalletFlag; size?: 'sm' | 'md' }) {
  const info = FLAG_INFO[flag] ?? { label: flag.toLowerCase(), title: flag, warn: false };
  return (
    <span
      title={info.title}
      className={`inline-block font-semibold uppercase tracking-wider border ${
        size === 'md' ? 'px-2 py-1 text-[0.7rem]' : 'px-1.5 py-0.5 text-[0.6rem]'
      } ${info.warn ? 'border-warn text-warn' : 'border-line text-dim'}`}
    >
      {info.label}
    </span>
  );
}
