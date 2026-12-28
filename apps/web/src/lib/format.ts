export function truncAddr(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

/** Signed SOL amount — sign is always explicit so profit/loss is never color-alone. */
export function fmtSol(n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })} SOL`;
}

export function fmtPct(n: number | null): string {
  return n === null ? '—' : `${Math.round(n * 100)}%`;
}

export function fmtHold(minutes: number | null): string {
  if (minutes === null) return '—';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / 1440)}d`;
}

export function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Tanggal + jam dalam UTC, mis. "25 Dec 14:30". UTC supaya konsisten dengan tool CLI. */
export function fmtDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const month = d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCDate()} ${month} ${hh}:${mm}`;
}

/** Relative time: "3m lalu", "2j lalu", "5h lalu". Falls back to '—' for null. */
export function fmtAgo(iso: string | null): string {
  if (!iso) return '—';
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'baru saja';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m lalu`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}j lalu`;
  if (seconds < 86400 * 30) return `${Math.floor(seconds / 86400)}h lalu`;
  return `${Math.floor(seconds / (86400 * 30))}bln lalu`;
}

/** Total realized PnL in SOL terms (usd legs converted at analysis-time price; falls back for old analyses). */
/**
 * Observed PnL: round trips we watched end to end. Replaces the historical
 * figure, which summed a truncated scan where sells with no recorded buy
 * counted as pure profit.
 */
export function observedPnlSol(w: { observed?: { realizedSol: number } } | null | undefined): number | null {
  return w?.observed ? w.observed.realizedSol : null;
}
