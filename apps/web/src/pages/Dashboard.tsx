import { Link } from '@tanstack/react-router';
import { useWallets } from '../api';
import { StatTile } from '../components/StatTile';
import { TradingTiles } from '../components/TradingTiles';
import { Addr } from '../components/Addr';
import { fmtAgo, fmtPct, fmtSol, observedPnlSol, truncAddr } from '../lib/format';
import { EyeIcon } from '../components/icons';
import { TokenLink } from '../components/TokenName';
import { Info } from '../components/Info';
import { FLAG_OPTIONS } from '../components/FlagChip';
import { applyFilters, useStoredFilters, type FilterField } from '../lib/useTableFilters';
import { useTrading } from '../api';
import { usePagination } from '../lib/usePagination';
import { loadMinOpenSol } from '../lib/settings';
import { FilterModal } from '../components/FilterModal';
import { Pagination } from '../components/Pagination';
import type { WalletRecord } from '@million/shared';
import { isQualifyingWallet, openPositions, WATCH_CRITERIA } from '@million/shared';

const WATCH_FILTERS: FilterField<WalletRecord>[] = [
  { key: 'excludeFlags', label: 'Sembunyikan tag', type: 'multi', options: FLAG_OPTIONS, get: (w) => w.metrics?.flags ?? [] },
  { key: 'minWinRate', label: 'Min. win rate', type: 'min', unit: '%', get: (w) => (w.metrics?.winRate == null ? null : w.metrics.winRate * 100) },
  { key: 'minPnl', label: 'Min. profit', type: 'min', unit: 'SOL', get: (w) => observedPnlSol(w) },
  { key: 'minOpen', label: 'Min. posisi aktif', type: 'min', unit: 'jumlah', get: (w) => openPositions(w.metrics?.tokens ?? [], loadMinOpenSol()).length },
  { key: 'maxInactiveDays', label: 'Maks. hari tidak aktif', type: 'max', unit: 'hari', get: (w) => (w.metrics?.lastSeen ? (Date.now() - new Date(w.metrics.lastSeen).getTime()) / 86_400_000 : null) },
];

export function Dashboard() {
  const { data: wallets = [], isLoading } = useWallets();
  const analyzed = wallets.filter((w) => w.metrics);
  const totalPnl = wallets.reduce((s, w) => s + (observedPnlSol(w) ?? 0), 0);
  const measured = wallets.filter((w) => (w.observed?.trades ?? 0) > 0).length;
  const winRates = analyzed.map((w) => w.metrics?.winRate).filter((r): r is number => r !== null && r !== undefined);
  const avgWinRate = winRates.length ? winRates.reduce((s, r) => s + r, 0) / winRates.length : null;
  const [filters, setFilters] = useStoredFilters('million.filters.watch');
  const watchAll = analyzed
    .filter((w) => w.metrics && isQualifyingWallet(w.metrics, w.observed) && openPositions(w.metrics.tokens, loadMinOpenSol()).length > 0)
    .sort((a, b) => (observedPnlSol(b) ?? 0) - (observedPnlSol(a) ?? 0));
  const top = applyFilters(watchAll, WATCH_FILTERS, filters);
  const pag = usePagination(top, 10);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-bright tracking-wide">Dashboard</h1>
        <p className="text-sm text-dim mt-1">Status keseluruhan. Data hanya dari wallet yang sudah dianalisis.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile label="Total Wallet" value={String(wallets.length)} sub="wallet yang di-track" />
        <StatTile label="Sudah Dianalisis" value={`${analyzed.length}/${wallets.length}`} sub="punya data on-chain" />
        <StatTile label="Rata-rata Win Rate" value={fmtPct(avgWinRate)} sub="dari wallet yang dianalisis" hint="Persentase trade yang profit" />
        <StatTile
          label="Total Profit/Loss"
          value={measured ? fmtSol(totalPnl) : '—'}
          sub={`dari ${measured} wallet dengan trade selesai`}
          tone={totalPnl > 0 ? 'profit' : totalPnl < 0 ? 'loss' : 'default'}
          hint="Keuntungan/kerugian dari trade yang sudah ditutup"
        />
      </div>

      <TradingPanel />

      {wallets.length === 0 && !isLoading ? (
        <div className="panel p-8 text-center">
          <div className="text-bright font-semibold">Belum ada wallet</div>
          <p className="text-sm text-dim mt-2 mb-4">Import wallet untuk mulai tracking.</p>
          <Link to="/wallets" className="btn inline-block">Import Wallet</Link>
        </div>
      ) : (
        <div className="panel">
          <div className="px-4 pt-4 pb-2 flex items-baseline justify-between">
            <span className="eyebrow">
              Wallet Rekomendasi
              <Info text={`Wallet dengan win rate di atas ${Math.round(WATCH_CRITERIA.minWinRate * 100)}%, minimal ${WATCH_CRITERIA.minClosedTokens} trade selesai, dan posisi terbuka ${loadMinOpenSol()}+ SOL. Urut berdasarkan profit.`} />
            </span>
            <span className="flex items-center gap-3">
              <FilterModal fields={WATCH_FILTERS} state={filters} onChange={setFilters} />
              <Link to="/wallets" className="text-xs text-neon hover:underline">full roster →</Link>
            </span>
          </div>
          {top.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-dim">Belum ada wallet yang memenuhi kriteria. Analisis lebih banyak wallet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm font-mono">
                <thead>
                  <tr className="text-left text-dim text-xs">
                    <th className="pl-4 pr-0 py-2 w-8"></th>
                    <th className="px-4 py-2 font-normal">Wallet</th>
                    <th className="px-4 py-2 font-normal" title="Win Rate: persentase trade yang profit">Win Rate</th>
                    <th className="px-4 py-2 font-normal text-right" title="Profit/Loss dari trade yang sudah ditutup">Profit/Loss</th>
                    <th className="px-4 py-2 font-normal" title="Jumlah posisi yang masih terbuka">Posisi</th>
                    <th className="px-4 py-2 font-normal">Terakhir Aktif</th>
                  </tr>
                </thead>
                <tbody>
                  {pag.rows.map((w) => (
                    <tr key={w.address} className="border-t border-line hover:bg-deck2">
                      <td className="pl-4 pr-0 py-2">
                        <Link to="/wallets/$address" params={{ address: w.address }} title="Open wallet detail" className="text-dim hover:text-neon inline-flex">
                          <EyeIcon />
                        </Link>
                      </td>
                      <td className="px-4 py-2">
                        <Link to="/wallets/$address" params={{ address: w.address }} className="text-neon hover:underline">
                          {w.label ?? truncAddr(w.address)}
                        </Link>
                      </td>
                      <td className="px-4 py-2">{fmtPct(w.observed?.winRate ?? null)}</td>
                      <td className={`px-4 py-2 text-right ${(observedPnlSol(w) ?? 0) >= 0 ? 'text-profit' : 'text-loss'}`}>
                        {w.observed?.trades ? fmtSol(observedPnlSol(w) ?? 0) : <span className="text-dim">belum ada data</span>}
                      </td>
                      <td className="px-4 py-2 text-warn">{openPositions(w.metrics?.tokens ?? [], loadMinOpenSol()).length}</td>
                      <td className="px-4 py-2 text-dim" title={w.metrics?.lastSeen ?? ''}>{fmtAgo(w.metrics?.lastSeen ?? null)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination page={pag.page} pageCount={pag.pageCount} from={pag.from} to={pag.to} total={pag.total} onPage={pag.setPage} />
            </div>
          )}
        </div>
      )}

      <div className="text-xs text-dim">
        Data wallet tersimpan lokal. Analisis membaca history on-chain publik via Helius — tidak ada transaksi yang ditandatangani.
      </div>
    </div>
  );
}

function TradingPanel() {
  const { data } = useTrading();
  const s = data?.stats;
  const open = data?.open ?? [];
  if (!s || (s.openCount === 0 && s.closedCount === 0)) return null; // nothing traded yet — don't render an empty scoreboard
  const unrealized = open.reduce((sum, p) => sum + (p.unrealizedPct != null ? (p.sizeSol * p.unrealizedPct) / 100 : 0), 0);
  const ur = Math.round(unrealized * 1000) / 1000;
  const top = [...open]
    .sort((a, b) => Math.abs((b.unrealizedPct ?? 0) * b.sizeSol) - Math.abs((a.unrealizedPct ?? 0) * a.sizeSol))
    .slice(0, 5);
  return (
    <div className="panel">
      <div className="px-4 pt-4 pb-2 flex items-baseline justify-between">
        <span className="eyebrow">
          Posisi Aktif
          {data?.halt?.halted && <span className="ml-2 text-loss font-bold">— BERHENTI: {data.halt.reason}</span>}
        </span>
        <Link to="/executor" className="text-xs text-neon hover:underline">lihat semua →</Link>
      </div>
      <div className="px-4 pb-4">
        <TradingTiles stats={s} open={open} />
      </div>
      {top.length > 0 && (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full text-sm font-mono">
            <tbody>
              {top.map((p) => (
                <tr key={p.id} className="border-t border-line first:border-t-0 hover:bg-deck2">
                  <td className="px-4 py-2">
                    <TokenLink mint={p.mint} symbol={p.symbol} />
                  </td>
                  <td className="px-4 py-2 text-dim text-right">{p.sizeSol.toFixed(2)} ◎</td>
                  <td className={`px-4 py-2 text-right ${(p.unrealizedPct ?? 0) >= 0 ? 'text-profit' : 'text-loss'}`}>
                    {p.unrealizedPct != null ? `${p.unrealizedPct > 0 ? '+' : ''}${Math.round(p.unrealizedPct)}%` : '—'}
                  </td>
                  <td className="px-4 py-2 text-dim text-right" title={p.openedAt}>{fmtAgo(p.openedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
