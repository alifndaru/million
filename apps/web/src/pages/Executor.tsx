import { Link } from '@tanstack/react-router';
import type { PaperPositionRow } from '@million/shared';
import { useClosePosition, useResumeTrading, useShadowStats, useTrading } from '../api';
import { Addr } from '../components/Addr';
import { TokenName } from '../components/TokenName';
import { TradingTiles } from '../components/TradingTiles';
import { fmtAgo, truncAddr } from '../lib/format';
import { usePagination } from '../lib/usePagination';
import { useTableSort, type SortColumn } from '../lib/useTableSort';
import { SortHeader } from '../components/SortHeader';
import { Pagination } from '../components/Pagination';

const REASON_LABEL: Record<string, string> = { tp: 'ambil profit', sl: 'stop loss', timeout: 'timeout', manual: 'manual', dead: 'pool mati', mirror: 'ikut keluar', trail: 'trailing stop' };

export function Executor() {
  const { data } = useTrading();
  const close = useClosePosition();
  const resume = useResumeTrading();
  const s = data?.stats;
  const halt = data?.halt;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-6">
        <div className="flex-1 min-w-0 max-w-xl">
          <h1 className="text-xl font-bold text-bright tracking-wide">Trading</h1>
          <p className="text-sm text-dim mt-1">
            Setiap peluang menjadi posisi {s?.mode ?? 'paper'}: entry di harga pasar + slippage, keluar via TP / SL /
            timeout. Angka expectancy di bawah menentukan apakah live auto-trade boleh aktif.
          </p>
        </div>
        <span className="text-pulse font-bold tracking-widest text-xs font-mono shrink-0 mt-1">
          MODE {(s?.mode ?? 'paper').toUpperCase()}
        </span>
      </div>

      {halt?.halted && (
        <div className="panel p-4 border border-loss flex items-center justify-between gap-4">
          <div>
            <div className="text-loss font-bold tracking-widest text-xs font-mono">CIRCUIT BREAKER — TRADING BERHENTI</div>
            <p className="text-sm text-dim mt-1">
              {halt.reason}. Tidak ada posisi baru sampai dilanjutkan; posisi terbuka tetap punya exit.
            </p>
          </div>
          <button className="btn shrink-0" onClick={() => resume.mutate()} disabled={resume.isPending}>
            Lanjutkan trading
          </button>
        </div>
      )}

      {s && <TradingTiles stats={s} open={data?.open ?? []} />}

      {(data?.open.length ?? 0) === 0 && (data?.closed.length ?? 0) === 0 && (
        <div className="panel p-10 text-center">
          <div className="text-bright font-semibold text-lg">Belum ada posisi</div>
          <p className="text-sm text-dim mt-2 mb-5 max-w-md mx-auto">
            Posisi terbuka otomatis saat wallet yang di-subscribe masuk ke token yang lolos pengecekan.
            Makin banyak subscribe, makin banyak sinyal.
          </p>
          <span className="flex items-center justify-center gap-3">
            <Link to="/wallets" className="btn inline-block">Subscribe wallet</Link>
            <Link to="/opportunities" className="text-neon text-sm hover:underline">atur filter →</Link>
          </span>
        </div>
      )}

      <PositionsTable
        title={`Terbuka · ${data?.open.length ?? 0}`}
        rows={data?.open ?? []}
        empty="Belum ada posisi terbuka — otomatis terbuka saat ada peluang."
        onClose={(id) => close.mutate(id)}
        closing={close.isPending}
      />
      <ShadowPanel />

      <PositionsTable
        title={`Ditutup · ${data?.closed.length ?? 0}`}
        rows={data?.closed ?? []}
        empty="Belum ada posisi ditutup — expectancy muncul saat trade selesai."
      />

      <p className="text-xs text-dim">
        Ukuran posisi, TP/SL, slippage, maks. hold, dan batas diatur di halaman{' '}
        <Link to="/opportunities" className="text-neon hover:underline">Peluang</Link>. Eksekutor bisa diganti: trading live
        tinggal ganti provider, dengan syarat expectancy di atas sudah positif.
      </p>
    </div>
  );
}

const POSITION_COLUMNS = (open: boolean): SortColumn<PaperPositionRow>[] => [
  { key: 'token', get: (p) => p.symbol },
  { key: 'from', get: (p) => p.wallet },
  { key: 'size', get: (p) => p.sizeSol },
  { key: 'entry', get: (p) => p.entryPriceUsd },
  { key: 'now', get: (p) => (open ? (p.currentPriceUsd ?? null) : (p.exitPriceUsd ?? null)) },
  { key: 'pnl', get: (p) => (open ? (p.unrealizedPct ?? null) : (p.pnlPct ?? null)) },
  { key: 'when', get: (p) => new Date(open ? p.openedAt : (p.closedAt ?? p.openedAt)).getTime() },
  { key: 'reason', get: (p) => p.exitReason },
];

function PositionsTable({ title, rows, empty, onClose, closing }: {
  title: string;
  rows: PaperPositionRow[];
  empty: string;
  onClose?: (id: number) => void;
  closing?: boolean;
}) {
  const sort = useTableSort(rows, POSITION_COLUMNS(Boolean(onClose)), 'when');
  const pag = usePagination(sort.sorted, 15);
  return (
    <div className="panel">
      <div className="px-4 pt-4 pb-2 eyebrow">{title}</div>
      {rows.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-dim">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm font-mono">
            <thead>
              <tr className="text-dim text-xs">
                <SortHeader label="Token" colKey="token" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} />
                <SortHeader label="Dari" colKey="from" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} />
                <SortHeader label="Ukuran" colKey="size" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} right />
                <SortHeader label="Harga masuk $" colKey="entry" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} right />
                <SortHeader label={onClose ? 'Harga sekarang $' : 'Harga keluar $'} colKey="now" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} right />
                <SortHeader label="PnL" colKey="pnl" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} right />
                <SortHeader label={onClose ? 'Dibuka' : 'Ditutup'} colKey="when" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} />
                {onClose ? <th className="px-4 py-2 font-normal"></th> : <SortHeader label="Alasan" colKey="reason" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} />}
              </tr>
            </thead>
            <tbody>
              {pag.rows.map((p) => {
                const pct = onClose ? p.unrealizedPct : p.pnlPct;
                return (
                  <tr key={p.id} className="border-t border-line hover:bg-deck2">
                    <td className="px-4 py-2">
                      <span className="inline-flex items-center gap-2">
                        {p.symbol && <TokenName mint={p.mint} symbol={p.symbol} />}
                        <Addr address={p.mint} kind="token" />
                      </span>
                    </td>
                    <td className="px-4 py-2 text-xs">
                      {p.wallet ? (
                        <Link to="/wallets/$address" params={{ address: p.wallet }} className="text-neon hover:underline">{truncAddr(p.wallet)}</Link>
                      ) : <span className="text-dim">—</span>}
                    </td>
                    <td className="px-4 py-2 text-right text-dim">{p.sizeSol} ◎</td>
                    <td className="px-4 py-2 text-right text-dim">{p.entryPriceUsd.toPrecision(3)}</td>
                    <td className="px-4 py-2 text-right text-dim">
                      {onClose ? (p.currentPriceUsd != null ? p.currentPriceUsd.toPrecision(3) : '—') : (p.exitPriceUsd != null ? p.exitPriceUsd.toPrecision(3) : '—')}
                    </td>
                    <td className={`px-4 py-2 text-right font-bold ${pct == null ? 'text-dim' : pct >= 0 ? 'text-profit' : 'text-loss'}`}>
                      {pct != null ? `${pct > 0 ? '+' : ''}${pct}%` : '—'}
                      {p.pnlSol != null && <span className="block text-xs font-normal">{p.pnlSol > 0 ? '+' : ''}{p.pnlSol} ◎</span>}
                    </td>
                    <td className="px-4 py-2 text-dim text-xs" title={onClose ? p.openedAt : (p.closedAt ?? '')}>
                      {fmtAgo(onClose ? p.openedAt : p.closedAt)}
                    </td>
                    <td className="px-4 py-2 text-xs">
                      {onClose ? (
                        <button className="btn btn-danger py-1! px-2! text-[0.6rem]!" disabled={closing} onClick={() => onClose(p.id)}>tutup</button>
                      ) : (
                        <span className="text-dim">{REASON_LABEL[p.exitReason ?? ''] ?? p.exitReason}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pagination page={pag.page} pageCount={pag.pageCount} from={pag.from} to={pag.to} total={pag.total} onPage={pag.setPage} />
        </div>
      )}
    </div>
  );
}

function ShadowPanel() {
  const { data: stats = [] } = useShadowStats();
  if (stats.length === 0) return null;
  return (
    <div className="panel">
      <div className="px-4 pt-4 pb-2 eyebrow">Buku bayangan penjaga — apa yang terjadi pada trade yang dilewati</div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm font-mono">
          <thead>
            <tr className="text-left text-dim text-xs">
              <th className="px-4 py-2 font-normal">Penjaga</th>
              <th className="px-4 py-2 font-normal text-right">Dipantau</th>
              <th className="px-4 py-2 font-normal text-right">Selesai</th>
              <th className="px-4 py-2 font-normal text-right">Rata-rata trade yang dilewati</th>
              <th className="px-4 py-2 font-normal text-right">Rata-rata puncak</th>
              <th className="px-4 py-2 font-normal text-right">Dihindari ◎</th>
            </tr>
          </thead>
          <tbody>
            {stats.map((g) => (
              <tr key={g.reason} className="border-t border-line">
                <td className="px-4 py-2 text-bright">{g.reason}</td>
                <td className="px-4 py-2 text-right text-dim">{g.open}</td>
                <td className="px-4 py-2 text-right text-dim">{g.closed}</td>
                <td className={`px-4 py-2 text-right ${g.avgPnlPct == null ? 'text-dim' : g.avgPnlPct < 0 ? 'text-profit' : 'text-loss'}`}>
                  {g.avgPnlPct == null ? '—' : `${g.avgPnlPct > 0 ? '+' : ''}${g.avgPnlPct}%`}
                </td>
                <td className={`px-4 py-2 text-right ${(g.avgPeakPct ?? 0) > 0 ? 'text-loss' : 'text-dim'}`} title="Puncak terbaik dari trade yang dilewati: kira-kira yang bisa ditangkap trailing exit.">
                  {g.avgPeakPct == null ? '—' : `+${g.avgPeakPct}%`}
                </td>
                <td className={`px-4 py-2 text-right font-bold ${g.avoidedSol > 0 ? 'text-profit' : g.avoidedSol < 0 ? 'text-loss' : 'text-dim'}`}>
                  {g.avoidedSol > 0 ? '+' : ''}{g.avoidedSol}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-4 py-3 text-xs text-dim">
        Setiap sinyal yang dilewati tetapi seharusnya ter-trade menjadi posisi bayangan. Tanda 6 jam adalah buy-and-hold;
        "rata-rata puncak" adalah nilai tertinggi yang pernah dicapai, lebih dekat ke yang bisa ditangkap trailing exit —
        sinyal melewati setiap gerbang lain (termasuk gauntlet) sebelum posisi bayangan dicatat, jadi penjaga tidak dianggap
        berjasa atas sampah yang sebenarnya akan ditangkap gerbang lain. Penjaga yang trade-nya rata-rata rugi sudah bekerja;
        yang posisi bayangannya terus untung layak dilonggarkan.
      </p>
    </div>
  );
}
