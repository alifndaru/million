import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useCrawler, useSetCrawlerConfig } from '../api';
import { loadMinOpenSol, saveMinOpenSol } from '../lib/settings';
import { ThresholdFields } from '../components/ThresholdFields';

const PLANNED_CHECKS = [
  { name: 'History deployer', why: 'deteksi serial-rugger dari launch sebelumnya' },
  { name: 'Konsentrasi bundle/sniper', why: 'beli bundled block pertama = supply tim tersembunyi' },
  { name: 'Kurva pertumbuhan holder', why: 'akumulasi organik vs bot' },
  { name: 'Eksklusi LP vault di math holder', why: 'top-10% bersih tanpa pool' },
];


export function Screener() {
  const { data: crawler } = useCrawler();
  const save = useSetCrawlerConfig();
  const [minOpenSol, setMinOpenSol] = useState<number>(loadMinOpenSol);
  const config = crawler?.config;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-bright tracking-wide">Screener Token</h1>
        <p className="text-sm text-dim mt-1">
          Failsafe yang harus dilewati setiap entry — SATU set threshold, disimpan di server: cek manual, opportunities,
          crawler dan re-check semua baca nilai yang sama (juga bisa diedit di halaman <Link to="/crawler" className="text-neon hover:underline">Crawler</Link>).
        </p>
      </div>

      <div className="panel p-4 flex flex-col gap-4">
        <span className="eyebrow">Failsafe {save.isSuccess && <span className="text-profit normal-case tracking-normal">· tersimpan</span>}</span>
        {config ? (
          <ThresholdFields value={config.thresholds} onChange={(t) => save.mutate({ ...config, thresholds: t })} />
        ) : (
          <p className="text-sm text-dim">Memuat…</p>
        )}
      </div>

      <div className="panel p-4 flex flex-col gap-4">
        <span className="eyebrow">Analitik</span>
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>
            Min. ukuran posisi terbuka (SOL)
            <span className="block text-xs text-dim">entry di bawah ini adalah dust, bukan conviction — mempengaruhi jumlah posisi terbuka, filter, dan rekomendasi</span>
          </span>
          <input
            type="number"
            min={0}
            step={0.5}
            value={minOpenSol}
            onChange={(e) => {
              const n = Number(e.target.value);
              setMinOpenSol(n);
              saveMinOpenSol(n);
            }}
            className="w-40 text-right"
          />
        </label>
      </div>

      <div className="panel p-4">
        <span className="eyebrow">Cek yang sudah aktif</span>
        <p className="text-sm text-dim mt-2">
          Mint/freeze authority, ekstensi Token-2022, simulasi jual (biaya exit round-trip via Jupiter),
          likuiditas, market cap, umur pair, konsentrasi top-10 (minus LP), history deployer dan scan risiko RugCheck
          sudah berjalan di halaman <Link to="/token-check" className="text-neon hover:underline">cek token</Link>.
        </p>
      </div>

      <div className="panel p-4">
        <span className="eyebrow">Cek yang direncanakan — sistem custom</span>
        <ul className="mt-3 flex flex-col gap-2">
          {PLANNED_CHECKS.map((check) => (
            <li key={check.name} className="flex items-baseline gap-3 text-sm">
              <span className="text-dim font-mono text-xs">[ ]</span>
              <span className="text-ink">{check.name}</span>
              <span className="text-xs text-dim">— {check.why}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
