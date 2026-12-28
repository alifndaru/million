import { Link } from '@tanstack/react-router';
import { useRecommendations, useRunRecommendations } from '../api';
import { Addr } from '../components/Addr';
import { EyeIcon } from '../components/icons';
import { fmtAgo, truncAddr } from '../lib/format';

const LATER_IDEAS = [
  { name: 'Skor copyability', why: 'replay setiap entry whale dengan +2 block latency — apakah edge bertahan?' },
  { name: 'Rantai funding wallet baru', why: 'whale yang dikenal mendanai wallet baru = aktor sama, alamat baru' },
  { name: 'Alert exit velocity', why: 'beberapa whale keluar dari token yang sama dalam hitungan menit' },
  { name: 'Graf overlap wallet', why: 'wallet yang berulang kali masuk token yang sama dalam window yang sama adalah satu entitas atau satu grup sinyal' },
  { name: 'Live feed', why: 'Webhook Helius pada wallet yang di-track bukan re-analysis on-demand' },
];

export function Recs() {
  const { data: recs, isLoading } = useRecommendations();
  const run = useRunRecommendations();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-6">
        <div className="flex-1 min-w-0 max-w-xl">
          <h1 className="text-xl font-bold text-bright tracking-wide">Rekomendasi</h1>
          <p className="text-sm text-dim mt-1">
            Konsensus dari whale-whale kamu, dihitung dari analisis yang di-cache — jalankan ulang setelah menganalisis wallet baru.
            Daftar wallet yang perlu diperhatikan ada di overview.
          </p>
        </div>
        <div className="text-right shrink-0 max-w-64">
          <button className="btn" disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending ? 'Menghitung…' : recs ? 'Jalankan ulang' : 'Jalankan'}
          </button>
          {recs && (
            <div className="text-xs text-dim mt-2" title={recs.generatedAt}>
              generated {fmtAgo(recs.generatedAt)} · {recs.qualifyingWallets}/{recs.totalAnalyzed} wallets qualify
              (WR &gt; {Math.round(recs.criteria.minWinRate * 100)}%, ≥ {recs.criteria.minClosedTokens} closed, entry ≥ {recs.criteria.minOpenSol} SOL)
            </div>
          )}
        </div>
      </div>
      {run.error && <p className="text-xs text-loss">{run.error.message}</p>}

      {!recs && !isLoading ? (
        <div className="panel p-8 text-center text-sm text-dim">
          Belum ada yang dihitung — tekan Jalankan setelah beberapa wallet dianalisis.
        </div>
      ) : recs ? (
        <>
          <div className="panel">
            <div className="px-4 pt-4 pb-2 eyebrow">Token konsensus · dimasuki oleh ≥ 2 wallet berkualitas baru-baru ini</div>
            {recs.consensusTokens.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-dim">
                No overlap right now — either conviction is scattered or the roster needs fresher analysis.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm font-mono">
                  <thead>
                    <tr className="text-left text-dim text-xs">
                      <th className="px-4 py-2 font-normal">Token</th>
                      <th className="px-4 py-2 font-normal">Dipegang oleh</th>
                      <th className="px-4 py-2 font-normal">Wallet</th>
                      <th className="px-4 py-2 font-normal"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {recs.consensusTokens.map((t) => (
                      <tr key={t.mint} className="border-t border-line hover:bg-deck2">
                        <td className="px-4 py-2">
                          <span className="inline-flex items-center gap-2">
                            <Link to="/tokens/$mint" params={{ mint: t.mint }} title="Open token detail" className="text-dim hover:text-neon inline-flex">
                              <EyeIcon />
                            </Link>
                            <Addr address={t.mint} kind="token" symbol={t.symbol} />
                          </span>
                        </td>
                        <td className="px-4 py-2 text-warn">{t.count}</td>
                        <td className="px-4 py-2 text-xs">
                          {t.holders.slice(0, 4).map((h, i) => (
                            <span key={h.address}>
                              {i > 0 && <span className="text-dim">, </span>}
                              <Link
                                to="/wallets/$address"
                                params={{ address: h.address }}
                                className="text-neon hover:underline"
                              >
                                {h.label ?? truncAddr(h.address)}
                              </Link>
                            </span>
                          ))}
                          {t.holders.length > 4 && <span className="text-dim"> +{t.holders.length - 4}</span>}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <Link to="/token-check" search={{ mint: t.mint }} className="text-xs text-neon hover:underline">
                            check →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </>
      ) : null}

      <div className="panel p-4">
        <span className="eyebrow">Kemungkinan nanti</span>
        <ul className="mt-3 flex flex-col gap-2">
          {LATER_IDEAS.map((idea) => (
            <li key={idea.name} className="flex items-baseline gap-3 text-sm">
              <span className="text-dim font-mono text-xs">[ ]</span>
              <span className="text-ink">{idea.name}</span>
              <span className="text-xs text-dim">— {idea.why}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
