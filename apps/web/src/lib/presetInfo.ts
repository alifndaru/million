// Penjelasan preset untuk pengguna. Kuncinya memakai StrategyPreset.name, yang
// tidak diterjemahkan karena dipakai sebagai kunci di config tersimpan.

export const PRESET_INFO: Record<string, { risk: 'rendah' | 'sedang' | 'tinggi'; cocokUntuk: string }> = {
  'Swing Copy': {
    risk: 'rendah',
    cocokUntuk: 'Kamu ingin trade lebih lambat dan menunggu whale yang sabar di pool yang sudah punya likuiditas.',
  },
  'Launch Surf': {
    risk: 'tinggi',
    cocokUntuk: 'Kamu menerima kerugian besar sesekali demi kemungkinan untung besar di token yang baru launch.',
  },
  'Measured Mirror': {
    risk: 'sedang',
    cocokUntuk: 'Kamu ingin exit yang sudah diuji pada sampel yang lebih besar, tanpa membiarkan kerugian melebar.',
  },
  'Gauntlet Only': {
    risk: 'tinggi',
    cocokUntuk: 'Dipakai sebagai pembanding: tanpa filter sinyal, supaya kamu tahu apakah filter lain benar-benar membantu.',
  },
  'Consensus Chorus': {
    risk: 'sedang',
    cocokUntuk: 'Kamu hanya ingin masuk saat beberapa trader berbeda membeli token yang sama.',
  },
};

export const SIGNAL_LABEL: Record<string, string> = {
  all: 'Semua jenis sinyal',
  copy: 'Copy: satu wallet membeli',
  consensus: 'Konsensus: beberapa owner membeli bersamaan',
  ladder: 'Ladder: satu wallet menambah beli berulang',
};

export const SIZING_LABEL: Record<string, string> = {
  fixed: 'Tetap, sama setiap trade',
  'whale-pct': 'Persentase dari beli whale',
  'whale-frac': 'Normalized: proporsi dari bankroll whale, diterapkan ke bankroll kita',
};

export const EXIT_LABEL: Record<string, string> = {
  trail: 'Trailing stop saja, plus hard stop',
  rules: 'Aturan kita: take profit dan stop loss',
  mirror: 'Ikut whale: jual saat whale jual',
  'mirror-trail': 'Ikut whale untuk yang rugi, trailing untuk yang untung',
  'consensus-trail': 'Jual saat beberapa owner jual, atau trailing terpicu',
};
