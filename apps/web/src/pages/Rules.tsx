import { useEffect, useState } from 'react';
import { STRATEGY_PRESETS, type OpportunityConfig } from '@million/shared';
import { useCrawler, useOpportunityConfig, useSetCrawlerConfig, useSetOpportunityConfig, useTrading } from '../api';
import { Choice, Num, RuleField, RuleSection, Toggle } from '../components/RuleField';
import { ThresholdFields } from '../components/ThresholdFields';

/**
 * Every trading rule in one place, ordered the way a signal actually travels:
 * what fires it, what blocks it, how big, when we get out, what stops everything.
 */
export function Rules() {
  const { data: saved } = useOpportunityConfig();
  const save = useSetOpportunityConfig();
  const { data: crawler } = useCrawler();
  const saveCrawler = useSetCrawlerConfig();
  const { data: trading } = useTrading();
  const live = trading?.stats.mode === 'live';
  const [c, setC] = useState<OpportunityConfig | null>(null);

  useEffect(() => {
    if (saved && !c) setC(saved);
  }, [saved, c]);
  if (!c) return <p className="text-dim text-sm">Memuat…</p>;

  const dirty = saved && JSON.stringify(c) !== JSON.stringify(saved);
  const set = (patch: Partial<OpportunityConfig>) => setC({ ...c, ...patch });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-6 flex-wrap">
        <div className="max-w-2xl">
          <h1 className="text-xl font-bold text-bright tracking-wide">Aturan Trading</h1>
          <p className="text-sm text-dim mt-1">
            Urut sesuai alur sinyal: apa yang memicu, apa yang memblokir, berapa yang dipakai, kapan keluar, dan apa yang menghentikan semua.
            Perubahan hanya berlaku untuk sinyal baru — posisi yang sudah terbuka tetap pakai aturan lama.
          </p>
        </div>
        <span className="flex items-center gap-3">
          {dirty && <span className="text-xs text-warn font-mono">belum disimpan</span>}
          <button className="btn" disabled={!dirty || save.isPending} onClick={() => save.mutate(c)}>
            {save.isPending ? 'Menyimpan…' : 'Simpan aturan'}
          </button>
        </span>
      </div>

      <div className="panel p-4">
        <div className="eyebrow">
          Preset{c.strategyPreset && <span className="normal-case tracking-normal text-neon"> · berdasarkan {STRATEGY_PRESETS.find((p) => p.name === c.strategyPreset)?.label ?? c.strategyPreset}</span>}
        </div>
        <p className="text-xs text-dim mt-1 mb-3">Titik awal yang konsisten, bukan pengunci — semua pengaturan di bawah tetap bisa diedit setelah diterapkan.</p>
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {STRATEGY_PRESETS.map((p) => (
            <button
              key={p.id}
              className={`btn py-2! px-3! text-left h-full ${c.strategyPreset === p.name ? '' : 'opacity-60'}`}
              onClick={() => {
                if (!window.confirm(`Terapkan "${p.label}"?\n\n${p.tagline}\n\nMenimpa pengaturan dan threshold. Pertimbangkan reset book — perubahan aturan di tengah eksperimen memecah data.`)) return;
                setC({ ...c, ...p.opportunity, strategyPreset: p.name });
                if (crawler?.config) saveCrawler.mutate({ ...crawler.config, thresholds: { ...crawler.config.thresholds, ...p.thresholds } });
              }}
            >
              <span className="font-bold block">{p.label}</span>
              <span className="text-[0.7rem] leading-snug normal-case tracking-normal text-dim block mt-1">{p.tagline}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <RuleSection title="1 · Sinyal" subtitle="Apa yang mengubah pembelian whale menjadi trade kita.">
          <RuleField label="Jenis sinyal yang di-trade" hint="Sinyal mana yang membuka posisi. copy = beli dari 1 wallet · consensus = beberapa owner · ladder = pembelian berulang.">
            <Choice value={c.tradeSignals} options={['all', 'copy', 'consensus', 'ladder'] as const} onChange={(v) => set({ tradeSignals: v })} />
          </RuleField>
          <RuleField label="Min. ukuran beli (copy)" hint="Satu pembelian harus minimal sebesar ini. Hanya untuk sinyal copy.">
            <Num value={c.minBuySol} onChange={(v) => set({ minBuySol: v })} min={0} step={0.5} suffix="◎" />
          </RuleField>
          <RuleField
            label="Min. likuiditas pool"
            hint="Lewati token dengan pool lebih kecil dari ini. Pool tipis = harga mudah dimanipulasi. −1 = mati."
            off={c.minTradeLiquidityUsd < 0}
          >
            <Num value={c.minTradeLiquidityUsd} onChange={(v) => set({ minTradeLiquidityUsd: v })} min={-1} step={25000} suffix="$" width="w-28" />
          </RuleField>
          <RuleField label="Jumlah owner konsensus" hint="Berapa owner berbeda yang harus membeli token yang sama dalam 15 menit. Wallet yang terhubung dihitung sekali. 0 = mati." off={c.consensusOwners === 0}>
            <Num value={c.consensusOwners} onChange={(v) => set({ consensusOwners: v })} min={0} max={10} />
          </RuleField>
          <RuleField label="Konsensus butuh aliran bersih" hint="Wajib lebih banyak SOL dibeli daripada dijual, bukan sekadar lebih banyak pembeli.">
            <Toggle value={c.consensusNetFlow} onChange={(v) => set({ consensusNetFlow: v })} />
          </RuleField>
          <RuleField label="Ladder: jumlah beli / window / total" hint="Satu wallet membeli token yang sama sebanyak ini dalam window, totalnya minimal segini, tanpa jual. 0 beli = mati." off={c.ladderBuys === 0}>
            <Num value={c.ladderBuys} onChange={(v) => set({ ladderBuys: v })} min={0} max={50} width="w-12" />
            <Num value={c.ladderWindowMinutes} onChange={(v) => set({ ladderWindowMinutes: v })} min={1} max={120} width="w-12" suffix="m" />
            <Num value={c.ladderMinSol} onChange={(v) => set({ ladderMinSol: v })} min={0} step={0.5} width="w-14" suffix="◎" />
          </RuleField>
          <RuleField label="Ikuti rotasi" hint="Saat wallet yang di-subscribe mendanai alamat baru, tambahkan ke daftar (tanpa subscribe) supaya bisa dianalisis dulu.">
            <Toggle value={c.followRotations} onChange={(v) => set({ followRotations: v })} />
          </RuleField>
        </RuleSection>

        <RuleSection title="2 · Filter" subtitle="Apa yang menolak sinyal yang seharusnya tetap di-trade.">
          <RuleField label="Izinkan status WASPADA" hint="Tetap trade token yang hasil cek-nya WASPADA, bukan hanya LOLOS.">
            <Toggle value={c.allowWarn} onChange={(v) => set({ allowWarn: v })} />
          </RuleField>
          <RuleField label="Lewati pool yang lebih tua dari" hint="Lewati token yang pool-nya lebih tua dari ini. −1 = tanpa batas." off={c.maxPairAgeMinutes < 0}>
            <Num value={c.maxPairAgeMinutes} onChange={(v) => set({ maxPairAgeMinutes: v })} min={-1} step={5} suffix="min" />
          </RuleField>
          <RuleField label="Abaikan pemicu sniper" hint="Lewati sinyal dari wallet yang ditandai sniper: kamu masuk detik setelah mereka, terlalu telat untuk gaya mereka.">
            <Toggle value={c.ignoreSniperTriggers} onChange={(v) => set({ ignoreSniperTriggers: v })} />
          </RuleField>
          <RuleField label="Min. copyability pemicu" hint="Lewati wallet yang trade-nya, saat di-copy, mempertahankan edge di bawah persentase ini. Wallet yang belum diukur tetap lolos." off={c.minEdgeRetentionPct === 0}>
            <Num value={c.minEdgeRetentionPct} onChange={(v) => set({ minEdgeRetentionPct: v })} min={0} max={100} step={5} suffix="%" />
          </RuleField>
          <RuleField label="Min. median hold pemicu" hint="Lewati wallet yang median hold-nya lebih pendek dari ini: trader yang terlalu cepat tidak bisa di-copy tepat waktu. 0 = mati." off={c.minMedianHoldMinutes === 0}>
            <Num value={c.minMedianHoldMinutes} onChange={(v) => set({ minMedianHoldMinutes: v })} min={0} max={1440} step={5} suffix="min" />
          </RuleField>
          <RuleField label="Penjaga cycler" hint="Lewati pembelian jika wallet itu menjual token yang sama dalam menit ini: dia flipping, bukan masuk. 0 = mati." off={c.cyclerGuardMinutes === 0}>
            <Num value={c.cyclerGuardMinutes} onChange={(v) => set({ cyclerGuardMinutes: v })} min={0} max={120} suffix="min" />
          </RuleField>
        </RuleSection>

        <RuleSection title="3 · Ukuran" subtitle="Berapa yang masuk ke satu posisi, dan batas total untuk semua posisi.">
          <RuleField label="Mode ukuran" hint="tetap = ukuran sama setiap kali · % whale = sebagian dari beli mereka · normalized = porsi dari wallet mereka, diterapkan ke bankroll kamu (maks 25%).">
            <Choice value={c.sizingMode} options={['fixed', 'whale-pct', 'whale-frac'] as const} onChange={(v) => set({ sizingMode: v })} labels={{ 'whale-pct': '% dari whale', 'whale-frac': 'normalized' }} />
          </RuleField>
          <RuleField label="Maks. per posisi" hint="Posisi tunggal terbesar, apa pun kata mode ukuran.">
            <Num value={c.positionSol} onChange={(v) => set({ positionSol: v })} min={0} step={0.1} suffix="◎" />
          </RuleField>
          <RuleField
            label={live ? 'Bankroll (wallet trading)' : 'Bankroll kami'}
            hint={live
              ? "Live: saldo SOL wallet trading adalah bankroll, untuk ukuran normalized dan penghentian rugi mingguan."
              : 'Bankroll simulasi, untuk ukuran normalized dan penghentian rugi mingguan. Dalam mode live, saldo wallet trading yang dipakai.'}
            off={c.sizingMode !== 'whale-frac'}
          >
            {live ? (
              <span className="font-mono text-sm text-bright">{trading?.stats.walletBalanceSol != null ? `${trading.stats.walletBalanceSol.toFixed(3)} ◎` : 'saldo tidak tersedia'}</span>
            ) : (
              <Num value={c.bankrollSol} onChange={(v) => set({ bankrollSol: v })} min={0} suffix="◎" />
            )}
          </RuleField>
          <RuleField label="% dari entry whale" hint="Porsi dari beli whale untuk ukuran % dari whale, dibatasi oleh maks. per posisi." off={c.sizingMode !== 'whale-pct'}>
            <Num value={c.copyPct} onChange={(v) => set({ copyPct: v })} min={0.1} max={100} suffix="%" />
          </RuleField>
          <RuleField label="Batas total exposure" hint="SOL terbanyak di posisi terbuka sekaligus. Siapa cepat dia dapat: sinyal awal bisa menghabiskannya.">
            <Num value={c.maxTotalExposureSol} onChange={(v) => set({ maxTotalExposureSol: v })} min={0} step={0.5} suffix="◎" />
          </RuleField>
          <RuleField label="Maks. posisi terbuka" hint="Jumlah posisi terbanyak yang terbuka sekaligus.">
            <Num value={c.maxOpenPositions} onChange={(v) => set({ maxOpenPositions: v })} min={1} max={50} />
          </RuleField>
          <RuleField label="Asumsi slippage" hint="Biaya trading cadangan per sisi, hanya dipakai saat quote Jupiter live tidak tersedia.">
            <Num value={c.slippagePct} onChange={(v) => set({ slippagePct: v })} min={0} max={50} step={0.5} suffix="%" />
          </RuleField>
        </RuleSection>

        <RuleSection title="4 · Exit" subtitle="Kapan dan bagaimana posisi ditutup.">
          <RuleField label="Strategi exit" hint="trail = hanya harga: trailing stop dan hard stop · our rules = take profit dan stop loss · mirror = jual saat whale jual · mirror+trail = jual whale memotong yang rugi, trailing mengikuti yang untung · consensus+trail = jual saat beberapa owner jual, atau trailing terpicu.">
            <Choice value={c.exitMode} options={['trail', 'rules', 'mirror', 'mirror-trail', 'consensus-trail'] as const} onChange={(v) => set({ exitMode: v })} labels={{ rules: 'aturan kami', 'mirror-trail': 'mirror+trail', 'consensus-trail': 'consensus+trail' }} />
          </RuleField>
          <RuleField
            label="Owner yang jual untuk menutup posisi"
            off={c.exitMode !== 'consensus-trail'}
            hint="Hanya consensus+trail: jual saat sejumlah owner berbeda ini menjual token dalam window."
          >
            <Num value={c.consensusExitOwners} onChange={(v) => set({ consensusExitOwners: v })} min={1} max={10} step={1} />
          </RuleField>
          <RuleField off={c.exitMode !== 'consensus-trail'} label="Window distribusi" hint="Seberapa jauh ke belakang penjualan owner dihitung untuk exit ini.">
            <Num value={c.consensusExitWindowMinutes} onChange={(v) => set({ consensusExitWindowMinutes: v })} min={1} max={240} step={5} suffix="min" />
          </RuleField>
          <RuleField label="Trailing aktif di" hint="Seberapa tinggi posisi harus naik sebelum trailing stop mulai mengikutinya." off={c.exitMode === 'rules'}>
            <Num value={c.trailArmPct} onChange={(v) => set({ trailArmPct: v })} min={0} max={100} step={5} suffix="%" />
          </RuleField>
          <RuleField label="Trailing stop" hint="Jarak minimum trailing di bawah puncak. Token yang fluktuatif otomatis dapat trailing lebih lebar, sampai 35%." off={c.exitMode === 'rules'}>
            <Num value={c.trailStopPct} onChange={(v) => set({ trailStopPct: v })} min={1} max={50} suffix="%" />
          </RuleField>
          <RuleField label="Take profit" hint="Hanya dipakai mode exit aturan kami." off={c.exitMode !== 'rules'}>
            <Num value={c.takeProfitPct} onChange={(v) => set({ takeProfitPct: v })} min={1} step={10} suffix="%" />
          </RuleField>
          <RuleField label="Stop loss" hint="Selalu aktif di semua mode exit: jual jika posisi turun sejauh ini.">
            <Num value={c.stopLossPct} onChange={(v) => set({ stopLossPct: v })} min={1} max={100} suffix="%" />
          </RuleField>
          <RuleField label="Maks. hold" hint="Tetap jual setelah sejauh ini. Batas pendek memotong trade yang butuh berhari-hari.">
            <Num value={c.maxHoldHours} onChange={(v) => set({ maxHoldHours: v })} min={1} max={720} suffix="h" />
            <span className="text-[0.65rem] text-dim">= {Math.round((c.maxHoldHours / 24) * 10) / 10}d</span>
          </RuleField>
        </RuleSection>

        <RuleSection title="5 · Keamanan" subtitle="Rem tingkat buku. Simulasi atau live diatur oleh EXECUTOR di .env API, bukan di sini.">
          <RuleField label="Berhenti setelah rugi beruntun" hint="Berhenti membuka posisi setelah sejumlah rugi berturut-turut ini. Lanjutkan dari halaman Trading.">
            <Num value={c.maxConsecutiveLosses} onChange={(v) => set({ maxConsecutiveLosses: v })} min={1} max={50} />
          </RuleField>
          <RuleField label="Berhenti karena rugi mingguan" hint={live ? "Berhenti membuka posisi jika 7 hari terakhir rugi sebesar persentase ini dari saldo wallet trading." : 'Berhenti membuka posisi jika 7 hari terakhir rugi sebesar persentase ini dari bankroll.'}>
            <Num value={c.weeklyLossLimitPct} onChange={(v) => set({ weeklyLossLimitPct: v })} min={1} max={100} suffix="%" />
          </RuleField>
          <RuleField label="Min. dana untuk diikuti" hint="Transfer dana harus minimal sebesar ini agar dihitung sebagai alamat baru.">
            <Num value={c.minFundSol} onChange={(v) => set({ minFundSol: v })} min={0} step={0.5} suffix="◎" />
          </RuleField>
        </RuleSection>

        <div className="panel p-4 flex flex-col">
          <div className="eyebrow">6 · Failsafe</div>
          <p className="text-xs text-dim mt-1 mb-3">
            Pengecekan yang harus dilewati setiap token sebelum sinyal apa pun bisa men-trade-nya. Satu set tersimpan — crawler,
            cek manual, dan peluang semuanya membacanya, jadi mengubah di sini berpengaruh ke ketiganya.
          </p>
          {crawler?.config ? (
            <ThresholdFields value={crawler.config.thresholds} onChange={(t) => saveCrawler.mutate({ ...crawler.config, thresholds: t })} />
          ) : (
            <p className="text-sm text-dim">Memuat…</p>
          )}
          {saveCrawler.isSuccess && <span className="text-xs text-profit mt-2">tersimpan</span>}
        </div>
      </div>
    </div>
  );
}
