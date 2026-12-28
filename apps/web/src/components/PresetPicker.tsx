import { useState } from 'react';
import { STRATEGY_PRESETS, type OpportunityConfig, type StrategyPreset } from '@million/shared';
import { useCrawler, useSetCrawlerConfig } from '../api';
import { PRESET_INFO, EXIT_LABEL, SIGNAL_LABEL, SIZING_LABEL } from '../lib/presetInfo';

/** Settings a preset actually changes. Diff against the live config to show drift. */
function driftOf(p: StrategyPreset, config: OpportunityConfig): string[] {
  return Object.entries(p.opportunity)
    .filter(([k, v]) => config[k as keyof OpportunityConfig] !== v)
    .map(([k]) => k);
}

export function PresetPicker({ config, setConfig }: { config: OpportunityConfig; setConfig: (c: OpportunityConfig) => void }) {
  const { data: crawler } = useCrawler();
  const saveCrawler = useSetCrawlerConfig();
  const [open, setOpen] = useState<string | null>(null);
  const active = STRATEGY_PRESETS.find((p) => p.name === config.strategyPreset) ?? null;

  const apply = (p: StrategyPreset) => {
    setConfig({ ...config, ...p.opportunity, strategyPreset: p.name });
    if (crawler?.config) saveCrawler.mutate({ ...crawler.config, thresholds: { ...crawler.config.thresholds, ...p.thresholds } });
  };

  return (
    <div className="panel p-4 flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4 flex-wrap">
        <div>
          <div className="eyebrow">Preset strategi</div>
          <p className="text-xs text-dim mt-1">
            Satu klik mengisi semua aturan sekaligus. Setelahnya tiap angka tetap bisa diubah.
          </p>
        </div>
        {active ? (
          <span className="text-xs font-mono text-neon">
            Aktif: {active.label}
            {driftOf(active, config).length > 0 && <span className="text-warn"> · {driftOf(active, config).length} setelan sudah diubah manual</span>}
          </span>
        ) : (
          <span className="text-xs font-mono text-dim">Belum ada preset. Aturan kustom.</span>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {STRATEGY_PRESETS.map((p) => {
          const info = PRESET_INFO[p.name];
          const isActive = active?.name === p.name;
          const expanded = open === p.name;
          return (
            <div key={p.id} className={`border p-3 flex flex-col gap-2 ${isActive ? 'border-neon' : 'border-line'}`}>
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-bright">{p.label}</span>
                <span className={`text-[0.6rem] font-mono uppercase tracking-widest ${info.risk === 'tinggi' ? 'text-loss' : info.risk === 'sedang' ? 'text-warn' : 'text-profit'}`}>
                  risiko {info.risk}
                </span>
              </div>
              <p className="text-xs text-dim leading-snug">{p.tagline}</p>
              <p className="text-xs text-ink leading-snug">{info.cocokUntuk}</p>

              <button className="text-xs text-neon hover:underline text-left" onClick={() => setOpen(expanded ? null : p.name)}>
                {expanded ? 'Tutup detail ↑' : 'Lihat setelan ↓'}
              </button>

              {expanded && (
                <dl className="text-xs grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line pt-2">
                  <dt className="text-dim">Sinyal</dt>
                  <dd>{SIGNAL_LABEL[p.opportunity.tradeSignals ?? 'all']}</dd>
                  <dt className="text-dim">Beli minimum</dt>
                  <dd>{p.opportunity.minBuySol ?? '—'} ◎ (copy)</dd>
                  <dt className="text-dim">Ukuran</dt>
                  <dd>{SIZING_LABEL[p.opportunity.sizingMode ?? 'fixed']}</dd>
                  <dt className="text-dim">Exit</dt>
                  <dd>{EXIT_LABEL[p.opportunity.exitMode ?? 'trail']}</dd>
                  {p.opportunity.trailArmPct !== undefined && (
                    <>
                      <dt className="text-dim">Trailing aktif</dt>
                      <dd>+{p.opportunity.trailArmPct}% dari harga beli</dd>
                    </>
                  )}
                  {p.opportunity.trailStopPct !== undefined && (
                    <>
                      <dt className="text-dim">Jarak trailing</dt>
                      <dd>{p.opportunity.trailStopPct}% di bawah puncak</dd>
                    </>
                  )}
                  {p.opportunity.stopLossPct !== undefined && (
                    <>
                      <dt className="text-dim">Stop loss</dt>
                      <dd>−{p.opportunity.stopLossPct}%</dd>
                    </>
                  )}
                  {p.opportunity.maxHoldHours !== undefined && (
                    <>
                      <dt className="text-dim">Maks. hold</dt>
                      <dd>{p.opportunity.maxHoldHours} jam</dd>
                    </>
                  )}
                  {p.opportunity.consensusOwners !== undefined && p.opportunity.consensusOwners > 0 && (
                    <>
                      <dt className="text-dim">Konsensus</dt>
                      <dd>minimal {p.opportunity.consensusOwners} owner berbeda</dd>
                    </>
                  )}
                  {p.opportunity.minMedianHoldMinutes !== undefined && p.opportunity.minMedianHoldMinutes > 0 && (
                    <>
                      <dt className="text-dim">Median hold pemicu</dt>
                      <dd>minimal {p.opportunity.minMedianHoldMinutes} menit</dd>
                    </>
                  )}
                  {p.opportunity.maxPairAgeMinutes !== undefined && p.opportunity.maxPairAgeMinutes >= 0 && (
                    <>
                      <dt className="text-dim">Umur pool</dt>
                      <dd>maks. {p.opportunity.maxPairAgeMinutes} menit</dd>
                    </>
                  )}
                  <dt className="text-dim">Gauntlet</dt>
                  <dd>
                    likuiditas ≥ ${(p.thresholds.minLiquidityUsd ?? 0).toLocaleString('en-US')} · market cap ≥ ${(p.thresholds.minMarketCapUsd ?? 0).toLocaleString('en-US')} · umur token ≥ {p.thresholds.minTokenAgeMinutes ?? 0} menit
                  </dd>
                </dl>
              )}

              <button
                className={`btn mt-auto py-1.5! ${isActive ? 'bg-neon! text-void!' : ''}`}
                disabled={saveCrawler.isPending}
                onClick={() => {
                  if (window.confirm(`Terapkan "${p.label}"?\n\nMengganti ${Object.keys(p.opportunity).length} setelan trading dan threshold gauntlet.\nSetelan lain tidak berubah.\n\nPerubahan di tengah eksperimen memisahkan data: pertimbangkan reset book.`)) {
                    apply(p);
                  }
                }}
              >
                {isActive ? 'Aktif' : 'Terapkan'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
