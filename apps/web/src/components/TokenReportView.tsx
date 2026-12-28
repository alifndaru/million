import type { CheckStatus, TokenCheck, TokenReport } from '@million/shared';
import { Addr } from './Addr';
import { fmtAgo } from '../lib/format';
import { copyFor, groupChecks, verdictReason } from '../lib/checkCopy';

export const STATUS_STYLE: Record<CheckStatus, { label: string; text: string; border: string }> = {
  pass: { label: 'LOLOS', text: 'text-profit', border: 'border-profit' },
  warn: { label: 'WASPADA', text: 'text-warn', border: 'border-warn' },
  fail: { label: 'GAGAL', text: 'text-loss', border: 'border-loss' },
  unknown: { label: '?', text: 'text-dim', border: 'border-line' },
};

const VERDICT_COPY: Record<CheckStatus, string> = {
  pass: 'Tidak ada red flag dari cek otomatis. Bukan jaminan — analisis bundler/sniper masih diperlukan.',
  warn: 'Bisa di-trade tapi ada catatan — baca semua peringatan sebelum masuk.',
  fail: 'Minimal satu cek kritis gagal. Tidak direkomendasikan.',
  unknown: 'Data tidak cukup — sumber tidak bisa diakses atau token terlalu tidak dikenal.',
};

const fmtUsd = (n: number | null) => (n === null ? '—' : `$${Math.round(n).toLocaleString('en-US')}`);

function CheckGroup({ title, hint, checks }: { title: string; hint: string; checks: TokenCheck[] }) {
  if (!checks.length) return null;
  return (
    <div className="panel mb-4">
      <div className="px-4 pt-4 pb-1 eyebrow">{title} · {checks.length}</div>
      <p className="px-4 pb-2 text-xs text-dim">{hint}</p>
      <ul>
        {checks.map((check) => {
          const copy = copyFor(check);
          return (
            <li key={check.id} className="border-t border-line px-4 py-3 flex gap-4 items-start" title={check.label}>
              <span className={`font-mono text-xs font-bold w-16 shrink-0 mt-0.5 ${STATUS_STYLE[check.status].text}`}>
                {STATUS_STYLE[check.status].label}
              </span>
              <span className="flex-1">
                <span className="text-sm text-ink">{copy.title}</span>
                {check.value && <span className="ml-2 font-mono text-xs text-bright">{check.value}</span>}
                <span className="block text-xs text-dim mt-0.5">{copy.why}</span>
                <span className="block text-[0.65rem] text-dim/70 mt-0.5 font-mono">{check.detail}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function TokenReportView({ report, headerExtra }: { report: TokenReport; headerExtra?: React.ReactNode }) {
  return (
    <>
      <div className={`panel p-4 border-l-4 ${STATUS_STYLE[report.verdict].border}`}>
        <div className="flex items-baseline justify-between gap-4 flex-wrap">
          <div>
            <span className={`font-mono text-2xl font-bold ${STATUS_STYLE[report.verdict].text}`}>
              {report.verdict.toUpperCase()}
            </span>
            <span className="ml-3 text-bright font-semibold">{report.symbol ?? '?'}</span>
            <span className="ml-2 text-sm text-dim">{report.name ?? ''}</span>
          </div>
          <span className="flex items-center gap-3">
            <Addr address={report.mint} kind="token" />
            {headerExtra}
          </span>
        </div>
        <p className="text-sm text-ink mt-2">{verdictReason(report.checks)}</p>
        <p className="text-xs text-dim mt-1">{VERDICT_COPY[report.verdict]}</p>
        <div className="flex flex-wrap gap-x-6 gap-y-1 mt-3 text-xs font-mono text-dim">
          <span>price {report.priceUsd !== null ? `$${report.priceUsd}` : '—'}</span>
          <span>liq {fmtUsd(report.liquidityUsd)}</span>
          <span>mcap {fmtUsd(report.marketCapUsd)}</span>
          <span title={report.pairCreatedAt ?? ''}>pair created {fmtAgo(report.pairCreatedAt)}</span>
          {report.dex && <span>{report.dex}</span>}
          {report.pairUrl && (
            <a href={report.pairUrl} target="_blank" rel="noopener noreferrer" className="text-neon hover:underline">
              chart ↗
            </a>
          )}
        </div>
      </div>

      <CheckGroup title="Menentukan hasil" hint="Cek ini bisa membuat token ditolak." checks={groupChecks(report.checks).decisive} />
      <CheckGroup title="Informasi saja" hint="Tidak mengubah hasil. Baca untuk memahami risikonya." checks={groupChecks(report.checks).info} />
    </>
  );
}
