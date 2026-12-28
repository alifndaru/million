import { useState } from 'react';
import { getRouteApi, Link } from '@tanstack/react-router';
import { useDiscovery, useEarlyBuyers, useEarlyRanking, useImportWallets, type DiscoveryParams } from '../api';
import { Addr } from '../components/Addr';
import { EyeIcon } from '../components/icons';
import { FlagChip } from '../components/FlagChip';
import { fmtAgo, fmtDateTime, fmtPct, fmtSol, truncAddr } from '../lib/format';
import { useTableSort, type SortColumn } from '../lib/useTableSort';
import { SortHeader } from '../components/SortHeader';
import { whaleScore as sharedWhaleScore, type WhaleCandidate } from '@million/shared';
import { usePagination } from '../lib/usePagination';
import { Pagination } from '../components/Pagination';
import { Info } from '../components/Info';

/** The whale-finding insight: size buys are mostly bots — quality of the buyer is the signal.
 * Bots are hard-penalized; otherwise win rate carries most weight, realized PnL the rest. */
function isBotCandidate(c: WhaleCandidate): boolean {
  return (c.flags ?? []).some((f) => f === 'BOT_INFRA' || f === 'HIGH_WINRATE_SUS');
}

/**
 * Candidates are ranked by conviction on THIS token, not by a score. A preview's
 * PnL comes from a truncated history scan, where sells with no recorded buy read
 * as pure profit — scoring on it ranked measurement error. Quality is settled
 * later, from round trips we watch end to end.
 */
function whaleScore(c: WhaleCandidate): number | null {
  if (!c.preview || isBotCandidate(c)) return null;
  return Math.round(c.boughtSol * 10) / 10;
}

const DISCOVER_COLUMNS: SortColumn<WhaleCandidate>[] = [
  { key: 'score', get: (c) => whaleScore(c) },
  { key: 'bought', get: (c) => c.boughtSol },
  { key: 'buys', get: (c) => c.buyTxs },
  { key: 'firstBuy', get: (c) => new Date(c.firstBuyAt).getTime() },
  { key: 'lastBuy', get: (c) => new Date(c.lastBuyAt).getTime() },
  { key: 'wr', get: (c) => c.preview?.winRate ?? null },
  { key: 'pnl', get: (c) => c.preview?.realizedPnlSol ?? null },
];

const SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function Discover() {
  const { mint: mintParam } = getRouteApi('/discover').useSearch();
  const initial = mintParam && SOL_ADDR.test(mintParam) ? mintParam : null;
  const [input, setInput] = useState(initial ?? '');
  const [minSol, setMinSol] = useState(5);
  const [mode, setMode] = useState<'recent' | 'deep'>('recent');
  const [sinceDays, setSinceDays] = useState(30);
  const [buckets, setBuckets] = useState(24);
  const [inputError, setInputError] = useState<string | null>(null);
  // scans fire only on explicit submit — arriving via a link prefills the mint
  // but never auto-scans. The last scan is remembered across navigation.
  const [params, setParamsRaw] = useState<DiscoveryParams | null>(() => {
    if (initial) return null; // an explicit link takes precedence over the remembered session
    try {
      const raw = sessionStorage.getItem('million.discover.last');
      return raw ? (JSON.parse(raw) as DiscoveryParams) : null;
    } catch {
      return null;
    }
  });
  const setParams = (p: DiscoveryParams | null) => {
    setParamsRaw(p);
    try {
      if (p) sessionStorage.setItem('million.discover.last', JSON.stringify(p));
    } catch { /* convenience only */ }
  };
  const { data: report, isFetching, error } = useDiscovery(params);
  const [earlyMint, setEarlyMint] = useState<string | null>(null);
  const [earlyMinSol, setEarlyMinSol] = useState(1);
  const [earlyPages, setEarlyPages] = useState(3);
  const early = useEarlyBuyers(earlyMint, earlyMinSol, earlyPages);
  const [rankingMinTokens, setRankingMinTokens] = useState(2);
  const ranking = useEarlyRanking(rankingMinTokens);
  const [showInfra, setShowInfra] = useState(false);
  const isFlagged = (c: WhaleCandidate) => (c.flags ?? []).some((f) => f === 'BOT_INFRA' || f === 'HIGH_WINRATE_SUS');
  const visible = (report?.candidates ?? []).filter((c) => showInfra || !isFlagged(c));
  const hiddenCount = (report?.candidates.length ?? 0) - visible.length;
  const sort = useTableSort(visible, DISCOVER_COLUMNS, 'score');
  const pag = usePagination(sort.sorted, 15);
  const importWallets = useImportWallets();
  const mint = params?.mint ?? null;

  const submit = () => {
    const candidate = input.trim();
    if (!SOL_ADDR.test(candidate)) {
      setInputError('Alamat token tidak valid.');
      return;
    }
    setInputError(null);
    setParams({ mint: candidate, minSol, mode, sinceDays, buckets });
  };

  const addToRoster = (addresses: string[]) => {
    if (!addresses.length) return;
    importWallets.mutate({ wallets: addresses, source: `discover:${mint ? truncAddr(mint) : 'manual'}` });
  };

  const clean = (report?.candidates ?? []).filter(
    (c) => !c.inRoster && c.preview && !(c.flags ?? []).some((f) => f === 'BOT_INFRA' || f === 'HIGH_WINRATE_SUS'),
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-bright tracking-wide">Cari Whale Baru</h1>
        <p className="text-sm text-dim mt-1">
          Paste alamat token — semua akun yang beli ≥ min SOL akan dianalisis cepat.
          Hanya transaksi terbaru: ini menemukan pembeli besar saat ini, bukan early winner. Besar ≠ pintar — baca statistiknya.
        </p>
      </div>

      <div className="panel p-4 flex flex-col gap-3">
        <div className="flex gap-3 flex-wrap">
          <input
            placeholder="alamat token"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            className="flex-1 min-w-64"
          />
          <label className="flex items-center gap-2 text-xs text-dim">
            min. beli (SOL)
            <input type="number" min={0} step={1} value={minSol} onChange={(e) => setMinSol(Number(e.target.value))} className="w-20 text-right" />
          </label>
          <span className="flex items-center gap-1">
            {(['recent', 'deep'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                title={m === 'deep' ? 'Time-sampled across the token\u2019s life — finds early buyers, costs more credits' : 'Last few hundred transactions only'}
                className={`px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-widest border cursor-pointer ${
                  mode === m ? 'border-neon text-neon' : 'border-line text-dim hover:text-ink'
                }`}
              >
                {m}
              </button>
            ))}
          </span>
          {mode === 'deep' && (
            <>
              <label className="flex items-center gap-2 text-xs text-dim">
                days
                <input type="number" min={1} max={365} value={sinceDays} onChange={(e) => setSinceDays(Number(e.target.value))} className="w-16 text-right" />
              </label>
              <label className="flex items-center gap-2 text-xs text-dim" title="Points sampled across the time window. More means better coverage, about 4 credits each.">
                buckets
                <input type="number" min={6} max={96} value={buckets} onChange={(e) => setBuckets(Number(e.target.value))} className="w-16 text-right" />
              </label>
            </>
          )}
          <button className="btn" disabled={!input.trim() || isFetching} onClick={submit}>
            {isFetching ? 'Mencari…' : 'Cari'}
          </button>
        </div>
        {inputError && <p className="text-xs text-loss">{inputError}</p>}
        {error && <p className="text-xs text-loss">{error.message}</p>}
        {importWallets.isSuccess && (
          <p className="text-xs text-profit">
            Berhasil tambah {importWallets.data.imported} wallet ke daftar
            {importWallets.data.skipped ? ` (${importWallets.data.skipped} sudah ada)` : ''}.
          </p>
        )}
      </div>

      <div className="panel p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="eyebrow">Pembeli paling awal</span>
          <label className="flex items-center gap-2 text-xs text-dim">
            min. beli (SOL)
            <input type="number" min={0} step={0.5} value={earlyMinSol} onChange={(e) => setEarlyMinSol(Number(e.target.value))} className="w-20 text-right" />
          </label>
          <label className="flex items-center gap-2 text-xs text-dim">
            halaman (100 tx)
            <input type="number" min={1} max={20} value={earlyPages} onChange={(e) => setEarlyPages(Number(e.target.value))} className="w-16 text-right" />
          </label>
          <button
            className="btn"
            disabled={!SOL_ADDR.test(input.trim()) || early.isFetching}
            title="Membaca tx paling awal token ini. Memakai kredit Helius."
            onClick={() => setEarlyMint(input.trim())}
          >
            {early.isFetching ? 'Membaca…' : 'Cari pembeli paling awal'}
          </button>
        </div>
        {early.error && <p className="text-xs text-loss">{early.error.message}</p>}
        {early.data && (
          <>
            {early.data.scannedSigs === 0 ? (
              <p className="text-xs text-warn">
                Tidak ada transaksi yang bisa dibaca untuk token ini. Periksa alamatnya, atau token ini belum punya riwayat di Helius.
              </p>
            ) : (
              <p className="text-xs text-dim">
                {early.data.reachedLaunch
                  ? `✓ Sampai ke launch · ${early.data.scannedTxs} tx dibaca`
                  : `⚠ Belum sampai launch — hanya ${early.data.scannedSigs} signature dipindai. Hasil bukan pembeli pertama sebenarnya.`}
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm font-mono">
                <thead>
                  <tr className="text-left text-dim text-xs">
                    <th className="px-2 py-2 font-normal">#</th>
                    <th className="px-2 py-2 font-normal">Beli pertama</th>
                    <th className="px-2 py-2 font-normal text-right">Beli</th>
                    <th className="px-2 py-2 font-normal text-right">Tx</th>
                    <th className="px-2 py-2 font-normal">Wallet</th>
                    <th className="px-2 py-2 font-normal"></th>
                  </tr>
                </thead>
                <tbody>
                  {early.data.candidates.map((c) => (
                    <tr key={c.address} className="border-t border-line hover:bg-deck2">
                      <td className="px-2 py-2 text-dim">{c.rank}</td>
                      <td className="px-2 py-2 whitespace-nowrap text-ink" title={c.firstBuyAt}>{fmtDateTime(c.firstBuyAt)} UTC</td>
                      <td className="px-2 py-2 text-right text-bright">{c.boughtSol.toLocaleString('en-US')} ◎</td>
                      <td className="px-2 py-2 text-right text-dim">{c.buyTxs}</td>
                      <td className="px-2 py-2"><Addr address={c.address} /></td>
                      <td className="px-2 py-2 text-right">
                        {c.inRoster ? (
                          <Link to="/wallets/$address" params={{ address: c.address }} className="text-xs text-dim hover:text-neon">sudah ada →</Link>
                        ) : (
                          <button className="btn py-1! px-2! text-[0.6rem]!" disabled={importWallets.isPending} onClick={() => addToRoster([c.address])}>add</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {report && !isFetching && (
        <>
          <div className="panel">
            <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-4">
              <span className="eyebrow">Pembeli besar · {visible.length}{hiddenCount > 0 ? ` (+${hiddenCount} infra disembunyikan)` : ''} di atas {report.minSol} SOL</span>
              <span className="flex items-center gap-1 mr-auto">
                <button
                  className={`px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-widest border cursor-pointer ${sort.sortKey === 'firstBuy' ? 'border-neon text-neon' : 'border-line text-dim hover:text-ink'}`}
                  onClick={() => sort.setSort('firstBuy', 'asc')}
                  title="Pembeli paling awal masuk token"
                >
                  Paling awal
                </button>
                <button
                  className={`px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-widest border cursor-pointer ${sort.sortKey === 'bought' ? 'border-neon text-neon' : 'border-line text-dim hover:text-ink'}`}
                  onClick={() => sort.setSort('bought', 'desc')}
                  title="Pembeli dengan total SOL terbesar"
                >
                  Paling besar
                </button>
                <label className="flex items-center gap-2 text-xs text-dim cursor-pointer ml-4">
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={showInfra}
                    onChange={(e) => setShowInfra(e.target.checked)}
                  />
                  tampilkan infra & bot
                </label>
              </span>
              {clean.length > 1 && (
                <button className="btn py-1! px-2! text-[0.6rem]!" disabled={importWallets.isPending} onClick={() => addToRoster(clean.map((c) => c.address))}>
                  tambah semua ({clean.length})
                </button>
              )}
            </div>
            {visible.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-dim">
                {report.candidates.length > 0
                  ? 'Hanya pembeli infra/bot yang ditemukan — centang "tampilkan infra & bot" untuk melihat.'
                  : 'Tidak ada pembeli di atas threshold — turunkan min SOL atau coba token yang lebih ramai.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm font-mono">
                  <thead>
                    <tr className="text-left text-dim text-xs">
                      <th className="pl-4 pr-0 py-2 w-8"></th>
                      <th className="px-4 py-2 font-normal">Wallet</th>
                      <SortHeader label="Skor" colKey="score" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} hint="Kualitas pembeli dari analisis cepat: win rate dan PnL. Bot diturunkan skornya." />
                      <SortHeader label="Beli" colKey="bought" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} right />
                      <SortHeader label="Tx" colKey="buys" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} />
                      <SortHeader label="Beli pertama" colKey="firstBuy" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} />
                      <SortHeader label="Beli terakhir" colKey="lastBuy" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} />
                      <SortHeader label="WR" colKey="wr" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} />
                      <SortHeader label="PnL" colKey="pnl" sortKey={sort.sortKey} dir={sort.dir} onToggle={sort.toggle} right />
                      <th className="px-4 py-2 font-normal">Tag</th>
                      <th className="px-4 py-2 font-normal"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pag.rows.map((c) => (
                      <tr key={c.address} className="border-t border-line hover:bg-deck2">
                        <td className="pl-4 pr-0 py-2">
                          <Link to="/wallets/$address" params={{ address: c.address }} title="Lihat detail wallet (otomatis dianalisis jika belum)" className="text-dim hover:text-neon inline-flex">
                            <EyeIcon />
                          </Link>
                        </td>
                        <td className="px-4 py-2"><Addr address={c.address} /></td>
                        <td className="px-4 py-2">
                          {(() => {
                            if (c.preview && isBotCandidate(c)) return <span className="text-dim" title="Ditandai bot — tidak di-skor">N/A</span>;
                            const score = whaleScore(c);
                            if (score === null) return <span className="text-dim">—</span>;
                            return <span className={`font-bold ${score >= 50 ? 'text-profit' : score >= 0 ? 'text-ink' : 'text-loss'}`}>{score}</span>;
                          })()}
                        </td>
                        <td className="px-4 py-2 text-right text-bright">{c.boughtSol.toLocaleString('en-US')} ◎</td>
                        <td className="px-4 py-2 text-dim">{c.buyTxs}</td>
                        <td className="px-4 py-2 text-dim whitespace-nowrap" title={c.firstBuyAt}>{fmtDateTime(c.firstBuyAt)}</td>
                        <td className="px-4 py-2 text-dim whitespace-nowrap" title={c.lastBuyAt}>{fmtDateTime(c.lastBuyAt)}</td>
                        <td className="px-4 py-2">{c.preview ? fmtPct(c.preview.winRate) : '—'}</td>
                        <td className={`px-4 py-2 text-right ${c.preview ? (c.preview.realizedPnlSol >= 0 ? 'text-profit' : 'text-loss') : 'text-dim'}`}>
                          {c.preview ? fmtSol(c.preview.realizedPnlSol) : '—'}
                        </td>
                        <td className="px-4 py-2">
                          <span className="flex gap-1 flex-wrap">{(c.flags ?? []).map((f) => <FlagChip key={f} flag={f} />)}</span>
                        </td>
                        <td className="px-4 py-2 text-right whitespace-nowrap">
                          {c.inRoster ? (
                            <Link to="/wallets/$address" params={{ address: c.address }} className="text-xs text-dim hover:text-neon">sudah ada →</Link>
                          ) : (
                            <button
                              className="btn py-1! px-2! text-[0.6rem]!"
                              disabled={importWallets.isPending}
                              onClick={() => {
                                const bad = (c.flags ?? []).filter((f) => f === 'BOT_INFRA' || f === 'HIGH_WINRATE_SUS');
                                if (bad.length && !window.confirm(`Wallet ini ditandai ${bad.join(' + ')} — kemungkinan bot atau akun palsu. Tetap tambahkan?`)) {
                                  return;
                                }
                                addToRoster([c.address]);
                              }}
                            >
                              add
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination page={pag.page} pageCount={pag.pageCount} from={pag.from} to={pag.to} total={pag.total} onPage={pag.setPage} />
              </div>
            )}
          </div>
          <p className="text-xs text-dim">
            <Link to="/tokens/$mint" params={{ mint: report.mint }} className="text-neon hover:underline">token detail →</Link>{' '}
            · {report.scannedTxs} tx token dipindai{report.truncated ? ' (terpotong — hanya yang terbaru)' : ''} · statistik
            heuristik (100 tx terakhir per wallet, 15 teratas yang belum dikenal) · "bersih" = sudah dianalisis, bukan infra, bukan bot.
          </p>
        </>
      )}

      <div className="panel">
        <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-4 flex-wrap">
          <span className="eyebrow">
            Wallet early & besar
            <Info text="Wallet yang sering masuk token paling awal, diurutkan dengan skor gabungan: seberapa awal dikali log(1 + rata-rata SOL). Skor ini asumsi, belum terbukti. Bandingkan dengan win rate dan hasil token sebelum dipakai." />
          </span>
          <label className="flex items-center gap-2 text-xs text-dim">
            minimal token yang sama
            <input type="number" min={1} max={20} value={rankingMinTokens} onChange={(e) => setRankingMinTokens(Math.max(1, Number(e.target.value)))} className="w-16 text-right" />
          </label>
        </div>
        {ranking.error && <p className="px-4 pb-4 text-xs text-loss">{ranking.error.message}</p>}
        {ranking.isLoading ? (
          <p className="px-4 pb-4 text-sm text-dim">Memuat…</p>
        ) : !ranking.data?.length ? (
          <p className="px-4 pb-4 text-sm text-dim">
            Belum ada wallet yang masuk lebih dari satu token paling awal. Jalankan "Cari pembeli paling awal" di atas untuk beberapa token dulu.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm font-mono">
              <thead>
                <tr className="text-left text-dim text-xs">
                  <th className="px-4 py-2 font-normal">Wallet</th>
                  <th className="px-4 py-2 font-normal text-right">Skor</th>
                  <th className="px-4 py-2 font-normal text-right">Token awal</th>
                  <th className="px-4 py-2 font-normal text-right">Masuk terbaik</th>
                  <th className="px-4 py-2 font-normal text-right">Rata-rata SOL</th>
                  <th className="px-4 py-2 font-normal text-right">Win rate</th>
                  <th className="px-4 py-2 font-normal">Tag</th>
                  <th className="px-4 py-2 font-normal"></th>
                </tr>
              </thead>
              <tbody>
                {ranking.data.map((r) => (
                  <tr key={r.address} className="border-t border-line hover:bg-deck2">
                    <td className="px-4 py-2"><Addr address={r.address} /></td>
                    <td className="px-4 py-2 text-right font-bold text-bright" title={`earlyScore ${r.earlyScore}`}>{r.combinedScore}</td>
                    <td className="px-4 py-2 text-right text-dim">{r.earlyTokens}</td>
                    <td className="px-4 py-2 text-right text-dim">#{r.bestRank}</td>
                    <td className="px-4 py-2 text-right text-bright">{r.avgSolPerEarlyBuy.toLocaleString('en-US')} ◎</td>
                    <td className="px-4 py-2 text-right">{r.observedWinRate === null ? <span className="text-dim">belum diukur</span> : fmtPct(r.observedWinRate)}</td>
                    <td className="px-4 py-2"><span className="flex gap-1 flex-wrap">{r.flags.map((f) => <FlagChip key={f} flag={f as import('@million/shared').WalletFlag} />)}</span></td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <Link to="/wallets/$address" params={{ address: r.address }} className="text-xs text-dim hover:text-neon">detail →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
