import { useEffect, useRef, useState } from 'react';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useCleanChurn, useAnalyzePendingJob, useAnalyzeWallet, useHealth, useImportWallets, usePurgeJunk, useRemoveWallet, useSetSubscribed, useStartAnalyzePending, useWallets } from '../api';
import { createPortal } from 'react-dom';
import { FlagChip, FLAG_OPTIONS } from '../components/FlagChip';
import { Addr } from '../components/Addr';
import { parseWalletsJson } from '../lib/parseWallets';
import { fmtAgo, fmtHold, fmtPct, fmtSol, observedPnlSol, truncAddr } from '../lib/format';
import { useTableSort, type SortColumn } from '../lib/useTableSort';
import { applyFilters, useStoredFilters, type FilterField } from '../lib/useTableFilters';
import { usePagination } from '../lib/usePagination';
import { loadMinOpenSol } from '../lib/settings';
import { FilterModal } from '../components/FilterModal';
import { Pagination } from '../components/Pagination';
import { SortHeader } from '../components/SortHeader';
import { EyeIcon } from '../components/icons';
import { isBotWallet, isJunkWallet, openPositions, whaleScore, type WalletRecord } from '@million/shared';

function openCount(w: WalletRecord): number | null {
  if (!w.metrics) return null;
  return openPositions(w.metrics.tokens, loadMinOpenSol()).length;
}

const ROSTER_FILTERS: FilterField<WalletRecord>[] = [
  { key: 'openOnly', label: 'hanya yang punya posisi aktif', type: 'toggle', get: (w) => (openCount(w) ?? 0) > 0 },
  { key: 'excludeFlags', label: 'Sembunyikan tag', type: 'multi', options: FLAG_OPTIONS, get: (w) => w.metrics?.flags ?? [] },
  { key: 'minWinRate', label: 'Min. win rate', type: 'min', unit: '%', get: (w) => (w.metrics?.winRate == null ? null : w.metrics.winRate * 100) },
  { key: 'minPnl', label: 'Min. profit', type: 'min', unit: 'SOL', get: (w) => observedPnlSol(w) },
  { key: 'minOpen', label: 'Min. posisi aktif', type: 'min', unit: 'jumlah', get: (w) => openCount(w) },
  { key: 'maxInactiveDays', label: 'Maks. hari tidak aktif', type: 'max', unit: 'hari', get: (w) => (w.metrics?.lastSeen ? (Date.now() - new Date(w.metrics.lastSeen).getTime()) / 86_400_000 : null) },
];

function rosterScore(w: WalletRecord): number | null {
  if (!w.metrics) return null;
  if (isBotWallet(w.metrics)) return null; // bots aren't scored — the flags say why
  return whaleScore(w.observed, false); // null until enough observed round trips
}

/** Grouped roster: an owner cluster collapses into one sortable row. */
export type RosterRow =
  | { kind: 'wallet'; w: WalletRecord }
  | { kind: 'owner'; ownerId: number; members: WalletRecord[] };

function groupAgg(members: WalletRecord[]) {
  let pnl = 0;
  let wins = 0;
  let closed = 0;
  const openMints = new Set<string>();
  let lastSeen = 0;
  let anyClean = false;
  for (const w of members) {
    const m = w.metrics;
    if (!m) continue;
    // owner totals aggregate OBSERVED trades — the same basis as the per-wallet
    // score, so a cluster can never look better than the sum of its evidence
    pnl += w.observed?.realizedSol ?? 0;
    if (!isBotWallet(m)) {
      anyClean = true;
      closed += w.observed?.trades ?? 0;
      wins += w.observed?.wins ?? 0;
    }
    for (const t of openPositions(m.tokens, loadMinOpenSol())) openMints.add(t.mint);
    if (m.lastSeen) lastSeen = Math.max(lastSeen, new Date(m.lastSeen).getTime());
  }
  const winRate = closed ? wins / closed : null;
  return {
    pnl,
    winRate,
    open: openMints.size,
    lastSeen: lastSeen || null,
    score: anyClean && closed >= 3 ? whaleScore({ realizedSol: pnl, trades: closed, wins, winRate }, false) : null,
  };
}

const rowGet = {
  label: (r: RosterRow) => (r.kind === 'wallet' ? r.w.label : (r.members.find((m) => m.label)?.label ?? null)),
  score: (r: RosterRow) => (r.kind === 'wallet' ? rosterScore(r.w) : groupAgg(r.members).score),
  winRate: (r: RosterRow) => (r.kind === 'wallet' ? (r.w.observed?.winRate ?? null) : groupAgg(r.members).winRate),
  pnl: (r: RosterRow) => (r.kind === 'wallet' ? observedPnlSol(r.w) : groupAgg(r.members).pnl),
  unrealized: (r: RosterRow) =>
    r.kind === 'wallet' ? (r.w.unrealizedSol ?? null) : r.members.reduce((sum, m) => sum + (m.unrealizedSol ?? 0), 0),
  hold: (r: RosterRow) => (r.kind === 'wallet' ? (r.w.metrics?.medianHoldMinutes ?? null) : null),
  open: (r: RosterRow) => (r.kind === 'wallet' ? openCount(r.w) : groupAgg(r.members).open),
  lastSeen: (r: RosterRow) =>
    r.kind === 'wallet' ? (r.w.metrics?.lastSeen ? new Date(r.w.metrics.lastSeen).getTime() : null) : groupAgg(r.members).lastSeen,
};

const ROW_COLUMNS: SortColumn<RosterRow>[] = Object.entries(rowGet).map(([key, get]) => ({ key, get }));

const ROSTER_COLUMNS: SortColumn<WalletRecord>[] = [
  { key: 'label', get: (w) => w.label },
  { key: 'score', get: (w) => rosterScore(w) },
  { key: 'winRate', get: (w) => w.observed?.winRate ?? null },
  { key: 'pnl', get: (w) => observedPnlSol(w) },
  { key: 'unrealized', get: (w) => w.unrealizedSol ?? null },
  { key: 'hold', get: (w) => w.metrics?.medianHoldMinutes ?? null },
  { key: 'open', get: (w) => openCount(w) },
  { key: 'lastSeen', get: (w) => (w.metrics?.lastSeen ? new Date(w.metrics.lastSeen).getTime() : null) },
];

export function Wallets() {
  const { data: wallets = [] } = useWallets();
  const health = useHealth();
  const importWallets = useImportWallets();
  const analyze = useAnalyzeWallet();
  const removeWallet = useRemoveWallet();
  const purgeJunk = usePurgeJunk();
  const cleanChurn = useCleanChurn();
  const pendingJob = useAnalyzePendingJob();
  const startPending = useStartAnalyzePending();
  const setSubscribed = useSetSubscribed();
  const [raw, setRaw] = useState('');
  const [source, setSource] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useStoredFilters('million.filters.roster');
  const [search, setSearch] = useState('');
  const [groupOwners, setGroupOwners] = useState(() => {
    try { return localStorage.getItem('million.groupOwners') !== 'off'; } catch { return true; }
  });
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeFlags, setPurgeFlags] = useState<Set<string>>(new Set(['BOT_INFRA']));
  const [purgePnlOn, setPurgePnlOn] = useState(false);
  const [purgePnlMax, setPurgePnlMax] = useState(0);
  const [purgeHoldOn, setPurgeHoldOn] = useState(false);
  const [purgeHoldMax, setPurgeHoldMax] = useState(5);
  const fileRef = useRef<HTMLInputElement>(null);
  const heliusOk = health.data?.heliusConfigured ?? false;

  const doImport = (text: string) => {
    setParseError(null);
    setImportResult(null);
    try {
      const parsed = parseWalletsJson(text);
      importWallets.mutate(
        { wallets: parsed, source: source || undefined },
        {
          onSuccess: (r) => {
            setImportResult(`Berhasil import ${r.imported} wallet baru${r.skipped ? `, ${r.skipped} sudah ada` : ''}.`);
            setRaw('');
          },
          onError: (e) => setParseError(e.message),
        },
      );
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Format tidak valid.');
    }
  };

  const runAnalysis = async (addresses: string[]) => {
    setAnalyzing(new Set(addresses));
    // sequential to stay inside Helius free-tier rate limits
    for (const address of addresses) {
      await analyze.mutateAsync(address).catch(() => {});
      setAnalyzing((prev) => {
        const next = new Set(prev);
        next.delete(address);
        return next;
      });
    }
  };

  const pending = wallets.filter((w) => !w.metrics && w.status !== 'analyzing');
  const junkCount = wallets.filter((w) => w.metrics && isJunkWallet(w.metrics)).length;
  const query = search.trim().toLowerCase();
  const searched = query
    ? wallets.filter(
        (w) =>
          w.address.toLowerCase().includes(query) ||
          w.label?.toLowerCase().includes(query) ||
          w.metrics?.flags.some((f) => {
            const label = FLAG_OPTIONS.find((o) => o.value === f)?.label ?? f;
            return f.toLowerCase().includes(query) || label.toLowerCase().includes(query);
          }),
      )
    : wallets;
  const filtered = applyFilters(searched, ROSTER_FILTERS, filters);
  const rows: RosterRow[] = (() => {
    if (!groupOwners) return filtered.map((w) => ({ kind: 'wallet' as const, w }));
    const byOwner = new Map<number, WalletRecord[]>();
    const singles: RosterRow[] = [];
    for (const w of filtered) {
      if (w.ownerId) {
        const list = byOwner.get(w.ownerId) ?? [];
        list.push(w);
        byOwner.set(w.ownerId, list);
      } else singles.push({ kind: 'wallet', w });
    }
    const groups: RosterRow[] = [];
    for (const [ownerId, members] of byOwner) {
      if (members.length > 1) groups.push({ kind: 'owner', ownerId, members });
      else singles.push({ kind: 'wallet', w: members[0] });
    }
    return [...groups, ...singles];
  })();
  const urlSearch = getRouteApi('/wallets').useSearch();
  const navigate = useNavigate();
  const { sorted, sortKey, dir, toggle } = useTableSort(
    rows,
    ROW_COLUMNS,
    urlSearch.sort ?? 'lastSeen',
    urlSearch.dir ?? 'desc',
  );
  useEffect(() => {
    void navigate({ to: '/wallets', search: { sort: sortKey ?? undefined, dir }, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortKey, dir]);
  const pag = usePagination(sorted, 25);

  const toggleGroup = (ownerId: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(ownerId)) next.delete(ownerId);
      else next.add(ownerId);
      return next;
    });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-bright tracking-wide">Daftar Wallet</h1>
        <p className="text-sm text-dim mt-1">Import wallet whale, lalu analisis history trading mereka.</p>
      </div>

      <div className="panel p-4 flex flex-col gap-3">
        <span className="eyebrow">Import Wallet</span>
        <textarea
          rows={3}
          placeholder='Paste alamat wallet di sini — bisa array, object, atau alamat langsung'
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="w-full resize-y"
        />
        <div className="flex flex-wrap items-center gap-3">
          <input
            placeholder="label sumber (contoh: grup-alpha-1)"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="w-56"
          />
          <button className="btn" disabled={!raw.trim() || importWallets.isPending} onClick={() => doImport(raw)}>
            {importWallets.isPending ? 'Mengimport…' : 'Import'}
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Unggah file .json</button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.txt"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) doImport(await file.text());
              e.target.value = '';
            }}
          />
        </div>
        {parseError && <p className="text-xs text-loss">{parseError}</p>}
        {importResult && <p className="text-xs text-profit">{importResult}</p>}
      </div>

      {!heliusOk && (
        <div className="panel p-3 text-xs text-warn border-warn!">
          Analisis butuh Helius API key. Tambahkan HELIUS_API_KEY ke apps/api/.env (gratis di dashboard.helius.dev) dan restart API.
        </div>
      )}

      <div className="panel">
        <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-4">
          <span className="eyebrow">Daftar Wallet · {sorted.length !== wallets.length ? `${sorted.length} / ${wallets.length}` : wallets.length}</span>
          <span className="mr-auto flex items-center gap-3">
            <FilterModal fields={ROSTER_FILTERS} state={filters} onChange={setFilters} />
            <button
              className="btn py-1! px-2! text-[0.6rem]!"
              disabled={cleanChurn.isPending}
              title={
                'Unsubscribe wallets whose style cannot produce a tail: snipers (<5 min, uncopyable at our latency), ' +
                'the 30 min–2 h dead zone (0.25% tail rate, negative median), and infra/distributor/unbacked wallets. ' +
                'Keeps 5–30 min and 2 h+ — both earn their place. Unsubscribes rather than purges, so they stay visible ' +
                'as known-bad and this is reversible.'
              }
              onClick={() => cleanChurn.mutate()}
            >
              {cleanChurn.isPending ? 'membersihkan…' : 'bersihkan sampah'}
            </button>
            {cleanChurn.data && (
              <span className="text-[0.6rem] text-dim" title={cleanChurn.data.byReason.map((r) => `${r.count} × ${r.reason}`).join('\n')}>
                −{cleanChurn.data.unsubscribed} · {cleanChurn.data.remainingSubscribed} streaming
              </span>
            )}
            <button
              className="btn btn-danger py-1! px-2! text-[0.6rem]!"
              title="Hapus wallet dengan tag ini dari daftar. Data tetap tersimpan."
              onClick={() => setPurgeOpen(true)}
            >
              hapus…
            </button>
            {purgeOpen &&
              createPortal(
                <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setPurgeOpen(false)}>
                  <div className="panel panel-raised w-96 max-w-full p-5 flex flex-col gap-4" role="dialog" aria-label="Purge wallets" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-between">
                      <span className="eyebrow">Hapus wallet berdasarkan tag</span>
                      <button type="button" className="text-dim hover:text-ink text-sm" onClick={() => setPurgeOpen(false)}>✕</button>
                    </div>
                    <p className="text-xs text-dim">
                      Soft-delete: disembunyikan, data tetap tersimpan agar crawler tidak menambahkan lagi.
                    </p>
                    {FLAG_OPTIONS.map((option) => {
                      const count = wallets.filter((w) => w.metrics?.flags.includes(option.value)).length;
                      return (
                        <label key={option.value} className={`flex items-center gap-3 text-sm ${count === 0 ? 'opacity-40' : 'cursor-pointer'}`}>
                          <input
                            type="checkbox"
                            className="checkbox"
                            disabled={count === 0}
                            checked={purgeFlags.has(option.value)}
                            onChange={(e) => {
                              const next = new Set(purgeFlags);
                              if (e.target.checked) next.add(option.value);
                              else next.delete(option.value);
                              setPurgeFlags(next);
                            }}
                          />
                          <span className="uppercase tracking-wider text-xs font-semibold">{option.label}</span>
                          <span className="text-xs text-dim ml-auto">{count} wallet{count === 1 ? '' : 's'}</span>
                        </label>
                      );
                    })}
                    <label className="flex items-center gap-3 text-sm cursor-pointer border-t border-line pt-3">
                      <input type="checkbox" className="checkbox" checked={purgePnlOn} onChange={(e) => setPurgePnlOn(e.target.checked)} />
                      <span>PnL realisasi di bawah</span>
                      <input
                        type="number"
                        step={1}
                        value={purgePnlMax}
                        onChange={(e) => setPurgePnlMax(Number(e.target.value))}
                        onClick={(e) => e.stopPropagation()}
                        className="w-20 text-right"
                      />
                      <span>◎</span>
                      <span className="text-xs text-dim ml-auto">
                        {wallets.filter((w) => w.metrics && (w.metrics.realizedPnlTotalSol ?? w.metrics.realizedPnlSol) < purgePnlMax).length}
                      </span>
                    </label>
                    <label className="flex items-center gap-3 text-sm cursor-pointer">
                      <input type="checkbox" className="checkbox" checked={purgeHoldOn} onChange={(e) => setPurgeHoldOn(e.target.checked)} />
                      <span>median hold di bawah</span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={purgeHoldMax}
                        onChange={(e) => setPurgeHoldMax(Number(e.target.value))}
                        onClick={(e) => e.stopPropagation()}
                        className="w-20 text-right"
                      />
                      <span>min</span>
                      <span className="text-xs text-dim ml-auto">
                        {wallets.filter((w) => w.metrics?.medianHoldMinutes !== null && w.metrics !== null && (w.metrics.medianHoldMinutes ?? 1e9) < purgeHoldMax).length}
                      </span>
                    </label>
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-xs text-dim">
                        {wallets.filter((w) => w.metrics && (w.metrics.flags.some((f) => purgeFlags.has(f)) || (purgePnlOn && (w.metrics.realizedPnlTotalSol ?? w.metrics.realizedPnlSol) < purgePnlMax) || (purgeHoldOn && w.metrics.medianHoldMinutes !== null && w.metrics.medianHoldMinutes < purgeHoldMax))).length} wallets match
                      </span>
                      <button
                        className="btn btn-danger"
                        disabled={(purgeFlags.size === 0 && !purgePnlOn && !purgeHoldOn) || purgeJunk.isPending}
                        onClick={() =>
                          purgeJunk.mutate(
                            { flags: [...purgeFlags], ...(purgePnlOn ? { maxPnlSol: purgePnlMax } : {}), ...(purgeHoldOn ? { maxMedianHoldMin: purgeHoldMax } : {}) },
                            { onSuccess: () => setPurgeOpen(false) },
                          )
                        }
                      >
                        {purgeJunk.isPending ? 'Menghapus…' : 'Hapus terpilih'}
                      </button>
                    </div>
                  </div>
                </div>,
                document.body,
              )}
            <input
              placeholder="cari alamat / label"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-56 py-1! text-xs"
            />
            <label className="flex items-center gap-2 text-xs text-dim cursor-pointer">
              <input
                type="checkbox"
                className="checkbox"
                checked={groupOwners}
                onChange={(e) => {
                  setGroupOwners(e.target.checked);
                  try { localStorage.setItem('million.groupOwners', e.target.checked ? 'on' : 'off'); } catch { /* ok */ }
                }}
              />
              grup pemilik sama
            </label>
          </span>
          {(pending.length > 0 || pendingJob.data?.running) && (
            <button
              className="btn"
              disabled={!heliusOk || pendingJob.data?.running || startPending.isPending}
              title="Berjalan di server — tetap lanjut meski halaman ditutup"
              onClick={() => startPending.mutate()}
            >
              {pendingJob.data?.running
                ? `Analyzing ${pendingJob.data.done}/${pendingJob.data.total}…`
                : `Analisis semua (${pending.length})`}
            </button>
          )}
        </div>
        {wallets.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-dim">Belum ada wallet — import wallet di atas untuk mulai.</p>
        ) : sorted.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-dim">Tidak ada wallet yang sesuai filter — coba longgarkan filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm font-mono">
              <thead>
                <tr className="text-left text-dim text-xs">
                  <th className="pl-4 pr-0 py-2 w-8"></th>
                  <th className="px-4 py-2 font-normal">Alamat</th>
                  <SortHeader label="Label" colKey="label" sortKey={sortKey} dir={dir} onToggle={toggle} />
                  <SortHeader label="Skor" colKey="score" sortKey={sortKey} dir={dir} onToggle={toggle} hint="Skor berdasarkan win rate dan profit. Kosong sampai minimal 3 trade selesai. Bot tidak di-skor." />
                  <SortHeader label="Win Rate" colKey="winRate" sortKey={sortKey} dir={dir} onToggle={toggle} hint="Persentase trade yang profit." />
                  <SortHeader label="Profit/Loss" colKey="pnl" sortKey={sortKey} dir={dir} onToggle={toggle} right hint="Keuntungan/kerugian dari trade yang sudah ditutup." />
                  <SortHeader label="Unrealized" colKey="unrealized" sortKey={sortKey} dir={dir} onToggle={toggle} right hint="Profit/loss dari posisi yang masih terbuka, update tiap 5 menit." />
                  <SortHeader label="Hold" colKey="hold" sortKey={sortKey} dir={dir} onToggle={toggle} />
                  <SortHeader label="Posisi" colKey="open" sortKey={sortKey} dir={dir} onToggle={toggle} hint="Jumlah posisi yang masih dipegang." />
                  <SortHeader label="Terakhir" colKey="lastSeen" sortKey={sortKey} dir={dir} onToggle={toggle} />
                  <th className="px-4 py-2 font-normal">Tag</th>
                  <th className="px-4 py-2 font-normal"></th>
                </tr>
              </thead>
              <tbody>
                {pag.rows.flatMap((row) => {
                  if (row.kind === 'owner') {
                    const agg = groupAgg(row.members);
                    const isOpen = expanded.has(row.ownerId);
                    const walletRows = isOpen ? row.members : [];
                    return [
                      <tr key={`owner-${row.ownerId}`} className="border-t border-line hover:bg-deck2 cursor-pointer" onClick={() => toggleGroup(row.ownerId)}>
                        <td className="pl-4 pr-0 py-2 text-neon">{isOpen ? '▾' : '▸'}</td>
                        <td className="px-4 py-2 text-bright font-semibold" colSpan={2}>
                          Pemilik · {row.members.length} wallet
                          {rowGet.label(row) && <span className="text-dim font-normal ml-2">({rowGet.label(row)})</span>}
                        </td>
                        <td className="px-4 py-2">
                          {agg.score === null ? <span className="text-dim">—</span> : (
                            <span className={`font-bold ${agg.score >= 50 ? 'text-profit' : agg.score >= 0 ? 'text-ink' : 'text-loss'}`}>{agg.score}</span>
                          )}
                        </td>
                        <td className="px-4 py-2">{fmtPct(agg.winRate)}</td>
                        <td className={`px-4 py-2 text-right ${agg.pnl >= 0 ? 'text-profit' : 'text-loss'}`}>{fmtSol(agg.pnl)}</td>
                        <td className="px-4 py-2 text-dim">—</td>
                        <td className="px-4 py-2 text-warn">{agg.open || <span className="text-dim">0</span>}</td>
                        <td className="px-4 py-2 text-dim whitespace-nowrap">{fmtAgo(agg.lastSeen ? new Date(agg.lastSeen).toISOString() : null)}</td>
                        <td className="px-4 py-2 text-xs text-dim" colSpan={2}>digabung · klik untuk {isOpen ? 'tutup' : 'buka'}</td>
                      </tr>,
                      ...walletRows.map((w) => renderWalletRow(w, true)),
                    ];
                  }
                  return [renderWalletRow(row.w, false)];
                })}
              </tbody>
            </table>
            <Pagination page={pag.page} pageCount={pag.pageCount} from={pag.from} to={pag.to} total={pag.total} onPage={pag.setPage} />
          </div>
        )}
      </div>

      <div className="text-xs text-dim">
        Mau tahu wallet mana yang bisa di-copy dengan delay kita? Lihat{' '}
        <Link to="/copyability" className="text-neon hover:underline">lab copyability</Link>{' '}
        untuk simulasi trade dengan delay 1 candle.
      </div>
    </div>
  );

  function renderWalletRow(w: WalletRecord, indent: boolean) {
    const busy = analyzing.has(w.address) || w.status === 'analyzing';
    return (
                    <tr key={w.address} className={`border-t border-line hover:bg-deck2 ${indent ? 'bg-void/40' : ''}`}>
                      <td className={`${indent ? 'pl-8' : 'pl-4'} pr-0 py-2`}>
                        <Link
                          to="/wallets/$address"
                          params={{ address: w.address }}
                          title="Lihat detail wallet"
                          className="text-dim hover:text-neon inline-flex"
                        >
                          <EyeIcon />
                        </Link>
                      </td>
                      <td className="px-4 py-2"><Addr address={w.address} /></td>
                      <td className="px-4 py-2 text-ink">{w.label ?? <span className="text-dim">—</span>}</td>
                      <td className="px-4 py-2">
                        {(() => {
                          if (w.metrics && isBotWallet(w.metrics)) return <span className="text-dim" title="Wallet bot tidak di-skor — lihat tag">N/A</span>;
                          const score = rosterScore(w);
                          if (score === null) return <span className="text-dim">—</span>;
                          return <span className={`font-bold ${score >= 50 ? 'text-profit' : score >= 0 ? 'text-ink' : 'text-loss'}`}>{score}</span>;
                        })()}
                      </td>
                      <td className="px-4 py-2">{fmtPct(w.observed?.winRate ?? null)}</td>
                      <td className={`px-4 py-2 text-right ${(observedPnlSol(w) ?? 0) >= 0 ? 'text-profit' : 'text-loss'}`}>
                        {w.observed?.trades ? fmtSol(observedPnlSol(w) ?? 0) : <span className="text-dim">belum ada</span>}
                      </td>
                      <td className={`px-4 py-2 text-right ${(w.unrealizedSol ?? 0) >= 0 ? 'text-profit' : 'text-loss'}`}>
                        {w.unrealizedSol == null ? <span className="text-dim">—</span> : fmtSol(w.unrealizedSol)}
                      </td>
                      <td className="px-4 py-2">{fmtHold(w.metrics?.medianHoldMinutes ?? null)}</td>
                      <td className="px-4 py-2">
                        {(() => {
                          const open = w.metrics ? openPositions(w.metrics.tokens, loadMinOpenSol()) : null;
                          if (!open) return <span className="text-dim">—</span>;
                          if (open.length === 0) return <span className="text-dim">0</span>;
                          const names = open.map((t) => t.symbol ?? truncAddr(t.mint)).join(', ');
                          return <span className="text-warn" title={names}>{open.length}</span>;
                        })()}
                      </td>
                      <td className="px-4 py-2 text-dim whitespace-nowrap" title={w.metrics?.lastSeen ?? ''}>
                        {fmtAgo(w.metrics?.lastSeen ?? null)}
                      </td>
                      <td className="px-4 py-2">
                        <span className="flex gap-1 flex-wrap">
                          {w.status === 'error' && <span title={w.error ?? ''} className="text-loss text-[0.6rem] uppercase">error</span>}
                          {(w.metrics?.flags ?? []).map((f) => <FlagChip key={f} flag={f} />)}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        {(w.metrics || w.subscribed) && (
                          <button
                            className={`btn mr-2 py-1! px-2! text-[0.6rem]! ${w.subscribed ? 'text-void! bg-neon!' : ''}`}
                            disabled={setSubscribed.isPending}
                            title={w.subscribed ? 'Sedang di-track — klik untuk berhenti' : 'Track wallet ini ke Live feed'}
                            onClick={() => setSubscribed.mutate({ address: w.address, subscribed: !w.subscribed })}
                          >
                            {w.subscribed ? 'sub ●' : 'sub'}
                          </button>
                        )}
                        {!w.metrics && (
                          <button
                            className="btn mr-2 py-1! px-2! text-[0.6rem]!"
                            disabled={!heliusOk || busy}
                            onClick={() => runAnalysis([w.address])}
                          >
                            {busy ? '…' : 'analyze'}
                          </button>
                        )}
                        <button
                          className="text-xs text-dim hover:text-loss"
                          title="Hapus dari daftar"
                          onClick={() => removeWallet.mutate(w.address)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
    );
  }
}
