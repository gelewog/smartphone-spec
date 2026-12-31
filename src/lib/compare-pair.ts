import { formatStorage, statusLabel } from './utils';
import { deviceFullName, deviceModelName } from './device-name';
import { formatIdr, formatIdrRange, priceFreshness } from './price';

/**
 * Logika perbandingan dua perangkat — murni, tanpa Prisma maupun React.
 *
 * Dipisahkan dari halaman supaya bisa diuji, dan supaya halaman statis
 * `/banding/[pair]` serta sitemap memakai daftar pasangan yang SAMA. Kalau
 * sitemap dan `generateStaticParams` menghitung sendiri-sendiri, cepat atau
 * lambat keduanya akan berbeda dan sitemap mulai mengumumkan URL 404.
 */

/** Field yang dibutuhkan untuk menilai dua perangkat. */
export type PairDevice = {
  slug: string;
  model: string;
  canonicalName?: string | null;
  year: number;
  status: string;
  displaySize: number | null;
  displayType: string | null;
  displayResolution: string | null;
  displayRefreshRate: number | null;
  displayProtection: string | null;
  chipset: string | null;
  cpu: string | null;
  gpu: string | null;
  os: string | null;
  ram: number | null;
  storage: number | null;
  cardSlot: string | null;
  rearCamera: string | null;
  frontCamera: string | null;
  video: string | null;
  batteryCapacity: number | null;
  charging: string | null;
  wifi: string | null;
  bluetooth: string | null;
  usb: string | null;
  has5g: boolean;
  nfc: boolean;
  waterResistance: string | null;
  dimensions: string | null;
  weight: number | null;
  build: string | null;
  colors: string | null;
  /**
   * Harga Rupiah terendah (nullable = belum ada data). Dipakai untuk baris
   * harga di tabel perbandingan dan kalimat verdict harga.
   */
  priceIdr?: number | null;
  /** Batas atas rentang harga; `null` = harga tunggal. */
  priceMaxIdr?: number | null;
  /** Kapan harga terakhir diverifikasi — dipakai menandai harga basi. */
  priceUpdatedAt?: Date | string | null;
  /**
   * Jumlah kunjungan halaman detail (ROADMAP §6.1 kriteria #3).
   *
   * Opsional karena dua alasan: (a) data lama sebelum kolom `views` ada, dan
   * (b) `comparePair()` tidak membutuhkannya — hanya pemeringkat pasangan.
   * Absen diperlakukan sebagai 0, bukan `undefined` yang merusak aritmetika.
   */
  views?: number | null;
  brand: { name: string; slug: string };
};

export const PAIR_SEPARATOR = '-vs-';

/**
 * Slug kanonis: slug perangkat diurutkan menaik, sehingga
 * `a-vs-b` dan `b-vs-a` tidak pernah menjadi dua URL berbeda.
 */
export function canonicalPairSlug(slugA: string, slugB: string): string {
  const [first, second] = slugA < slugB ? [slugA, slugB] : [slugB, slugA];
  return `${first}${PAIR_SEPARATOR}${second}`;
}

/**
 * Semua kemungkinan pemisahan sebuah slug pasangan menjadi dua slug perangkat.
 *
 * Slug perangkat sendiri boleh mengandung tanda hubung (dan secara teori
 * mengandung `-vs-`), jadi kita tidak menebak satu posisi: setiap kemunculan
 * pemisah dicoba, lalu pemanggil memverifikasi ke database mana yang benar.
 */
export function parsePairCandidates(raw: string): { a: string; b: string }[] {
  const out: { a: string; b: string }[] = [];
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Persentase encoding rusak (`%zz`) tidak boleh menjatuhkan halaman.
    decoded = raw;
  }
  let idx = decoded.indexOf(PAIR_SEPARATOR);
  while (idx !== -1) {
    const a = decoded.slice(0, idx);
    const b = decoded.slice(idx + PAIR_SEPARATOR.length);
    if (a.length > 0 && b.length > 0) out.push({ a, b });
    idx = decoded.indexOf(PAIR_SEPARATOR, idx + 1);
  }
  return out;
}

/** Angka pertama pada sebuah string spec ("100W wired" → 100). */
function firstNumber(re: RegExp, value: string | null): number | null {
  if (!value) return null;
  const match = value.match(re);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

const nf = new Intl.NumberFormat('id-ID');

// ---------------------------------------------------------------------------
// Definisi field
// ---------------------------------------------------------------------------

export type PairGroupKey =
  | 'umum'
  | 'layar'
  | 'platform'
  | 'memori'
  | 'kamera'
  | 'baterai'
  | 'konektivitas'
  | 'bodi';

export const PAIR_GROUPS: { key: PairGroupKey; title: string }[] = [
  { key: 'umum', title: 'Umum' },
  { key: 'layar', title: 'Layar' },
  { key: 'platform', title: 'Platform' },
  { key: 'memori', title: 'Memori' },
  { key: 'kamera', title: 'Kamera' },
  { key: 'baterai', title: 'Baterai' },
  { key: 'konektivitas', title: 'Konektivitas' },
  { key: 'bodi', title: 'Bodi' },
];

type FieldKind = 'number' | 'text' | 'flag';

type FieldDef = {
  key: string;
  label: string;
  group: PairGroupKey;
  kind: FieldKind;
  /**
   * `true`  — nilai lebih besar lebih baik.
   * `false` — nilai lebih kecil lebih baik (mis. berat).
   * `null`  — tidak bisa dinilai objektif (mis. ukuran layar: preferensi).
   */
  higherIsBetter: boolean | null;
  /** Nilai mentah untuk perbandingan; null berarti data tidak ada. */
  raw: (d: PairDevice) => number | string | boolean | null;
  /** Nilai terformat untuk ditampilkan di tabel (boleh panjang). */
  display: (d: PairDevice) => string;
  /**
   * Format ringkas nilai numerik untuk kalimat verdict. Tanpa ini, verdict
   * memakai `display` apa adanya — dan kamera berubah menjadi
   * "(48 MP (wide) + 48 MP (ultrawide) + 12 MP (5x tele) vs 12 MP (wide))"
   * yang tidak terbaca sebagai kalimat.
   */
  formatNumber?: (n: number) => string;
};

/** Label yang tidak boleh dihuruf-kecilkan di tengah kalimat. */
const ACRONYM_LABELS = new Set(['RAM', 'NFC', '5G', 'GPU', 'CPU', 'OS', 'USB', 'Wi-Fi']);

/** "Tahun rilis" → "tahun rilis", tapi "RAM" tetap "RAM". */
function midSentence(label: string): string {
  return ACRONYM_LABELS.has(label) ? label : label.toLowerCase();
}

const FIELDS: FieldDef[] = [
  // --- Umum ---
  {
    key: 'year',
    label: 'Tahun rilis',
    group: 'umum',
    kind: 'number',
    higherIsBetter: true,
    raw: (d) => d.year,
    display: (d) => String(d.year),
  },
  {
    key: 'status',
    label: 'Status',
    group: 'umum',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.status,
    display: (d) => statusLabel(d.status),
  },
  {
    key: 'priceIdr',
    label: 'Harga',
    group: 'umum',
    kind: 'number',
    // Lebih murah lebih baik — ini satu-satunya field di mana "kecil" berarti
    // menang, dan justru itu yang dicari orang saat membandingkan dua ponsel.
    higherIsBetter: false,
    raw: (d) => d.priceIdr ?? null,
    display: (d) => {
      const text = formatIdrRange(d.priceIdr, d.priceMaxIdr);
      if (!text) return 'Harga belum tersedia';
      // Harga basi tetap ditampilkan, tapi tidak boleh terbaca sebagai harga
      // hari ini — sama seperti penandaan di kartu katalog.
      return priceFreshness(d.priceUpdatedAt).stale
        ? `${text} (perlu dicek)`
        : text;
    },
    formatNumber: (n) => formatIdr(n) ?? String(n),
  },

  // --- Layar ---
  {
    key: 'displaySize',
    label: 'Ukuran',
    group: 'layar',
    kind: 'number',
    // Layar lebih besar bukan otomatis lebih baik — preferensi, bukan kualitas.
    higherIsBetter: null,
    raw: (d) => d.displaySize,
    display: (d) => (d.displaySize != null ? `${d.displaySize}"` : '—'),
  },
  {
    key: 'displayType',
    label: 'Tipe',
    group: 'layar',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.displayType,
    display: (d) => d.displayType ?? '—',
  },
  {
    key: 'displayResolution',
    label: 'Resolusi',
    group: 'layar',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.displayResolution,
    display: (d) => d.displayResolution ?? '—',
  },
  {
    key: 'displayRefreshRate',
    label: 'Refresh rate',
    group: 'layar',
    kind: 'number',
    higherIsBetter: true,
    raw: (d) => d.displayRefreshRate,
    display: (d) => (d.displayRefreshRate != null ? `${d.displayRefreshRate} Hz` : '—'),
  },
  {
    key: 'displayProtection',
    label: 'Proteksi',
    group: 'layar',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.displayProtection,
    display: (d) => d.displayProtection ?? '—',
  },

  // --- Platform ---
  {
    key: 'chipset',
    label: 'Chipset',
    group: 'platform',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.chipset,
    display: (d) => d.chipset ?? '—',
  },
  {
    key: 'cpu',
    label: 'CPU',
    group: 'platform',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.cpu,
    display: (d) => d.cpu ?? '—',
  },
  {
    key: 'gpu',
    label: 'GPU',
    group: 'platform',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.gpu,
    display: (d) => d.gpu ?? '—',
  },
  {
    key: 'os',
    label: 'OS',
    group: 'platform',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.os,
    display: (d) => d.os ?? '—',
  },

  // --- Memori ---
  {
    key: 'ram',
    label: 'RAM',
    group: 'memori',
    kind: 'number',
    higherIsBetter: true,
    raw: (d) => d.ram,
    display: (d) => (d.ram != null ? `${d.ram} GB` : '—'),
  },
  {
    key: 'storage',
    label: 'Storage',
    group: 'memori',
    kind: 'number',
    higherIsBetter: true,
    raw: (d) => d.storage,
    display: (d) => (d.storage != null ? (formatStorage(d.storage) ?? `${d.storage} GB`) : '—'),
  },
  {
    key: 'cardSlot',
    label: 'Ekspansi',
    group: 'memori',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.cardSlot,
    display: (d) => d.cardSlot ?? '—',
  },

  // --- Kamera ---
  {
    key: 'rearCamera',
    label: 'Kamera utama',
    group: 'kamera',
    kind: 'number',
    higherIsBetter: true,
    raw: (d) => firstNumber(/(\d+(?:\.\d+)?)\s*MP/i, d.rearCamera),
    display: (d) => d.rearCamera ?? '—',
    formatNumber: (n) => `${n} MP`,
  },
  {
    key: 'frontCamera',
    label: 'Kamera depan',
    group: 'kamera',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.frontCamera,
    display: (d) => d.frontCamera ?? '—',
  },
  {
    key: 'video',
    label: 'Video',
    group: 'kamera',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.video,
    display: (d) => d.video ?? '—',
  },

  // --- Baterai ---
  {
    key: 'batteryCapacity',
    label: 'Kapasitas',
    group: 'baterai',
    kind: 'number',
    higherIsBetter: true,
    raw: (d) => d.batteryCapacity,
    display: (d) => (d.batteryCapacity != null ? `${nf.format(d.batteryCapacity)} mAh` : '—'),
  },
  {
    key: 'charging',
    label: 'Pengisian',
    group: 'baterai',
    kind: 'number',
    higherIsBetter: true,
    raw: (d) => firstNumber(/(\d+(?:\.\d+)?)\s*W\b/, d.charging),
    display: (d) => d.charging ?? '—',
    formatNumber: (n) => `${n} W`,
  },

  // --- Konektivitas ---
  {
    key: 'has5g',
    label: '5G',
    group: 'konektivitas',
    kind: 'flag',
    higherIsBetter: true,
    raw: (d) => d.has5g,
    display: (d) => (d.has5g ? 'Ya' : 'Tidak'),
  },
  {
    key: 'nfc',
    label: 'NFC',
    group: 'konektivitas',
    kind: 'flag',
    higherIsBetter: true,
    raw: (d) => d.nfc,
    display: (d) => (d.nfc ? 'Ya' : 'Tidak'),
  },
  {
    key: 'wifi',
    label: 'Wi-Fi',
    group: 'konektivitas',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.wifi,
    display: (d) => d.wifi ?? '—',
  },
  {
    key: 'bluetooth',
    label: 'Bluetooth',
    group: 'konektivitas',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.bluetooth,
    display: (d) => d.bluetooth ?? '—',
  },
  {
    key: 'usb',
    label: 'USB',
    group: 'konektivitas',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.usb,
    display: (d) => d.usb ?? '—',
  },
  {
    key: 'waterResistance',
    label: 'Ketahanan air',
    group: 'konektivitas',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.waterResistance,
    display: (d) => d.waterResistance ?? '—',
  },

  // --- Bodi ---
  {
    key: 'dimensions',
    label: 'Dimensi',
    group: 'bodi',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.dimensions,
    display: (d) => d.dimensions ?? '—',
  },
  {
    key: 'weight',
    label: 'Berat',
    group: 'bodi',
    kind: 'number',
    // Lebih ringan lebih baik.
    higherIsBetter: false,
    raw: (d) => d.weight,
    display: (d) => (d.weight != null ? `${d.weight} g` : '—'),
  },
  {
    key: 'build',
    label: 'Material',
    group: 'bodi',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.build,
    display: (d) => d.build ?? '—',
  },
  {
    key: 'colors',
    label: 'Warna',
    group: 'bodi',
    kind: 'text',
    higherIsBetter: null,
    raw: (d) => d.colors,
    display: (d) => d.colors ?? '—',
  },
];

// ---------------------------------------------------------------------------
// Hasil perbandingan
// ---------------------------------------------------------------------------

export type PairSide = 'a' | 'b';

/** Selisih pada satu field, untuk tabel dan hitungan. */
export type PairDiff = {
  key: string;
  label: string;
  group: PairGroupKey;
  kind: FieldKind;
  aLabel: string;
  bLabel: string;
  /** Nilai numerik mentah (hanya untuk field angka yang terisi). */
  aValue: number | null;
  bValue: number | null;
  /** true bila kedua sisi punya nilai dan nilainya berbeda. */
  different: boolean;
  /** Sisi yang lebih baik untuk field yang bisa dinilai. */
  better: PairSide | null;
};

/** Satu metrik yang bisa dinilai — dasar kalimat verdict. */
export type PairEdge = {
  key: string;
  label: string;
  kind: FieldKind;
  aLabel: string;
  bLabel: string;
  better: PairSide;
};

export type PairDiffGroup = { key: PairGroupKey; title: string; rows: PairDiff[] };

export type PairComparison = {
  a: PairDevice;
  b: PairDevice;
  slug: string;
  /** "Xiaomi 14 Ultra vs OnePlus 12" */
  title: string;
  /** Berapa field yang benar-benar berbeda (kedua sisi terisi). */
  diffCount: number;
  /** Berapa field yang dibandingkan dan terisi di kedua sisi. */
  comparedCount: number;
  /** Seluruh field, dikelompokkan — untuk tabel lengkap. */
  allGroups: PairDiffGroup[];
  /** Hanya field yang berbeda — untuk ringkasan "yang membedakan". */
  diffGroups: PairDiffGroup[];
  /** Metrik yang bisa dinilai objektif. */
  edges: PairEdge[];
  /** Kalimat ringkasan perbedaan per sisi. */
  verdicts: string[];
  /** Paragraf pembuka, selalu terisi. */
  summary: string;
};

function joinClauses(clauses: string[]): string {
  if (clauses.length === 0) return '';
  if (clauses.length === 1) return clauses[0];
  return `${clauses.slice(0, -1).join(', ')} dan ${clauses[clauses.length - 1]}`;
}

function displayName(d: PairDevice): string {
  return deviceFullName({
    brandName: d.brand.name,
    model: d.model,
    canonicalName: d.canonicalName,
  });
}

/** Nama pendek untuk kalimat kedua — merek sudah disebut di kalimat pertama. */
function shortName(d: PairDevice): string {
  return deviceModelName({
    brandName: d.brand.name,
    model: d.model,
    canonicalName: d.canonicalName,
  });
}

function computeDiff(field: FieldDef, a: PairDevice, b: PairDevice): PairDiff {
  const rawA = field.raw(a);
  const rawB = field.raw(b);
  const hasA = rawA !== null && rawA !== undefined && rawA !== '';
  const hasB = rawB !== null && rawB !== undefined && rawB !== '';
  const different = hasA && hasB && rawA !== rawB;

  let better: PairSide | null = null;
  if (different && field.higherIsBetter !== null) {
    if (field.kind === 'flag') {
      // Fitur yang ada selalu lebih baik daripada tidak ada.
      better = rawA === true ? 'a' : 'b';
    } else {
      const numA = Number(rawA);
      const numB = Number(rawB);
      if (Number.isFinite(numA) && Number.isFinite(numB)) {
        const aWins = field.higherIsBetter ? numA > numB : numA < numB;
        better = aWins ? 'a' : 'b';
      }
    }
  }

  return {
    key: field.key,
    label: field.label,
    group: field.group,
    kind: field.kind,
    aLabel: field.display(a),
    bLabel: field.display(b),
    aValue: field.kind === 'number' && typeof rawA === 'number' ? rawA : null,
    bValue: field.kind === 'number' && typeof rawB === 'number' ? rawB : null,
    different,
    better,
  };
}

/**
 * Bentuk perbandingan lengkap dua perangkat.
 *
 * `slug` selalu kanonis, sehingga pemanggil tidak perlu mengurutkan ulang.
 */
export function comparePair(a: PairDevice, b: PairDevice): PairComparison {
  const diffs = FIELDS.map((field) => computeDiff(field, a, b));

  /*
   * "Terisi di kedua sisi" diukur dari nilai MENTAH, bukan dari label tampil.
   * Alasannya: harga yang belum ada ditampilkan sebagai "Harga belum tersedia"
   * (bukan "—"), jadi menghitung dari label akan menganggap harga sudah
   * dibandingkan padahal tidak ada angkanya sama sekali — dan `comparedCount`
   * yang menggelembung membuat kalimat "N dari M spesifikasi" jadi salah.
   */
  const comparedCount = FIELDS.filter((field) => {
    const rawA = field.raw(a);
    const rawB = field.raw(b);
    const hasA = rawA !== null && rawA !== undefined && rawA !== '';
    const hasB = rawB !== null && rawB !== undefined && rawB !== '';
    return hasA && hasB;
  }).length;
  const diffCount = diffs.filter((d) => d.different).length;

  const groups: PairDiffGroup[] = PAIR_GROUPS.map((group) => ({
    key: group.key,
    title: group.title,
    rows: diffs.filter((d) => d.group === group.key),
  })).filter((group) => group.rows.length > 0);

  const diffGroups: PairDiffGroup[] = groups
    .map((group) => ({
      key: group.key,
      title: group.title,
      rows: group.rows.filter((row) => row.different),
    }))
    .filter((group) => group.rows.length > 0);

  const edges: PairEdge[] = diffs
    .filter((d) => d.better !== null)
    .map((d) => ({
      key: d.key,
      label: d.label,
      kind: d.kind,
      aLabel: d.aLabel,
      bLabel: d.bLabel,
      better: d.better as PairSide,
    }));

  // Nilai ringkas untuk kalimat — kamera memakai "200 MP", bukan daftar lensa.
  const edgeValue = (edge: PairEdge, side: PairSide): string => {
    const field = FIELDS.find((f) => f.key === edge.key);
    const diff = diffs.find((d) => d.key === edge.key);
    const value = side === 'a' ? diff?.aValue : diff?.bValue;
    if (field?.formatNumber && value != null) return field.formatNumber(value);
    return side === 'a' ? edge.aLabel : edge.bLabel;
  };

  // Kalimat verdict: sebutkan pemenang per sisi, dengan angka pembanding untuk
  // metrik numerik dan tanpa angka untuk fitur (5G/NFC).
  const describe = (edge: PairEdge, side: PairSide): string => {
    const lossSide: PairSide = side === 'a' ? 'b' : 'a';
    if (edge.kind === 'flag') return midSentence(edge.label);
    const mine = edgeValue(edge, side);
    const theirs = edgeValue(edge, lossSide);
    return `${midSentence(edge.label)} (${mine} vs ${theirs})`;
  };

  const aClauses = edges.filter((e) => e.better === 'a').map((e) => describe(e, 'a'));
  const bClauses = edges.filter((e) => e.better === 'b').map((e) => describe(e, 'b'));

  const verdicts: string[] = [];
  if (aClauses.length > 0) {
    verdicts.push(`${displayName(a)} unggul di ${joinClauses(aClauses)}.`);
  }
  if (bClauses.length > 0) {
    verdicts.push(`${displayName(b)} unggul di ${joinClauses(bClauses)}.`);
  }
  if (verdicts.length === 0) {
    verdicts.push(
      diffCount > 0
        ? `${displayName(a)} dan ${displayName(b)} berbeda di ${diffCount} spesifikasi, tetapi tidak ada bidang yang bisa dinilai lebih baik tanpa data pengujian.`
        : `${displayName(a)} dan ${displayName(b)} tidak memiliki perbedaan pada data yang tersedia.`,
    );
  }

  const sameCount = comparedCount - diffCount;
  const summaryParts = [
    `${displayName(a)} (${a.year}) dibandingkan langsung dengan ${displayName(b)} (${b.year}).`,
  ];
  if (comparedCount > 0) {
    summaryParts.push(
      `Dari ${comparedCount} spesifikasi yang terisi di kedua perangkat, ${diffCount} berbeda${sameCount > 0 ? ` dan ${sameCount} identik` : ''}.`,
    );
  }
  if (diffCount === 0) {
    summaryParts.push(
      'Semua field yang tersedia bernilai sama — kemungkinan besar keduanya adalah varian regional atau nama pasar berbeda untuk perangkat yang sama.',
    );
  }

  return {
    a,
    b,
    slug: canonicalPairSlug(a.slug, b.slug),
    title: `${displayName(a)} vs ${shortName(b)}`,
    diffCount,
    comparedCount,
    allGroups: groups,
    diffGroups,
    edges,
    verdicts,
    summary: summaryParts.join(' '),
  };
}

/**
 * Ambang indexability.
 *
 * Halaman perbandingan yang isinya nyaris identik adalah thin content. Data
 * nyata menunjukkan beberapa pasangan hanya beda satu angka (mis. varian
 * regional), jadi pasangan seperti itu tidak dibuatkan halaman statis.
 *
 * Pasangan satu merek lebih longgar karena niat pencariannya paling tinggi
 * ("redmi a7 vs redmi a7 pro"), sementara pasangan lintas merek butuh
 * perbedaan lebih banyak agar halamannya punya sesuatu untuk dikatakan.
 */
export const MIN_DIFF_SAME_BRAND = 4;
export const MIN_DIFF_CROSS_BRAND = 6;

/** Plafon jumlah halaman statis — lihat ROADMAP §6.1. */
export const MAX_STATIC_PAIRS = 400;

export function pairDiffThreshold(
  a: { brand: { slug: string } },
  b: { brand: { slug: string } },
): number {
  return a.brand.slug === b.brand.slug ? MIN_DIFF_SAME_BRAND : MIN_DIFF_CROSS_BRAND;
}

export function isIndexablePair(a: PairDevice, b: PairDevice): boolean {
  if (a.slug === b.slug) return false;
  // Visibilitas sudah difilter di query pemanggil — di sini hanya soal isi.
  return comparePair(a, b).diffCount >= pairDiffThreshold(a, b);
}

/**
 * Kalimat verdict harga untuk halaman perbandingan (dua perangkat).
 *
 * Dipindahkan ke sini (dari `app/(site)/banding/compare.ts`) supaya halaman
 * `/banding/[pair]` yang statis dan alat interaktif `/banding` memakai kalimat
 * yang SAMA PERSIS. Dua implementasi berarti dua ambang: cukup satu di antaranya
 * menganggap harga 0 sebagai "gratis", dan halaman statis mulai mengklaim
 * sesuatu yang tidak ditunjukkan alat interaktif.
 *
 * Aturannya ketat karena harga adalah satu-satunya field di mana "lebih kecil"
 * berarti menang, jadi kesalahan di sini langsung menyesatkan pembaca:
 *  - perangkat tanpa harga DIKELUARKAN dari perbandingan (bukan dianggap 0,
 *    yang akan membuatnya tampak paling murah)
 *  - hanya kalau minimal dua perangkat punya harga, dan yang termurah tunggal
 *  - selisih ditulis dalam Rupiah, bukan persen, supaya bisa dicek pembaca
 *
 * Mengembalikan `null` bila tidak ada kesimpulan yang jujur bisa dibuat —
 * pemanggil lalu tidak menampilkan kalimat apa pun.
 */
/**
 * Nilai harga bisa datang dalam tiga bentuk, tergantung pemanggil:
 * `number` (modul perbandingan yang sudah dinormalisasi), Prisma `Decimal`
 * (halaman `/banding` interaktif yang memakai baris database apa adanya), atau
 * `string` (hasil `JSON.parse`). Menerima ketiganya di sini lebih aman daripada
 * memaksa pemanggil mengonversi — konversi yang terlupa akan menghasilkan
 * perbandingan string (`"999999" < "2000000"` bernilai `false`) yang tampak
 * benar sampai ada yang memeriksa angkanya.
 */
type PriceLike =
  | number
  | string
  | { toNumber(): number }
  | null
  | undefined;

function priceNumber(value: PriceLike): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  const n = value.toNumber();
  return Number.isFinite(n) ? n : null;
}

export function priceComparisonVerdict(
  a: Pick<PairDevice, 'brand' | 'model' | 'canonicalName'> & { priceIdr?: PriceLike },
  b: Pick<PairDevice, 'brand' | 'model' | 'canonicalName'> & { priceIdr?: PriceLike },
): string | null {
  const priced = [a, b]
    .map((d) => ({ device: d, price: priceNumber(d.priceIdr) }))
    .filter((entry): entry is { device: typeof a; price: number } => entry.price != null && entry.price > 0);
  if (priced.length < 2) return null;

  const cheapest = priced.reduce((min, entry) => (entry.price < min.price ? entry : min));
  const cheapestPrice = cheapest.price;

  // Harga yang sama = tidak ada yang lebih murah; jangan mengarang pemenang.
  const tied = priced.filter((entry) => entry.price === cheapestPrice);
  if (tied.length > 1) {
    return `Kedua perangkat dijual dengan harga yang sama (${formatIdrRange(cheapestPrice)}).`;
  }

  const dearer = priced.find((entry) => entry !== cheapest)!;
  const diff = dearer.price - cheapestPrice;

  const nameOf = (d: typeof a) =>
    deviceFullName({
      brandName: d.brand.name,
      model: d.model,
      canonicalName: d.canonicalName,
    });

  return `${nameOf(cheapest.device)} lebih murah ${formatIdrRange(diff)} dibanding ${nameOf(dearer.device)}.`;
}

/**
 * Peringkat relevansi untuk internal link "bandingkan dengan".
 *
 * Memilih pasangan dengan `diffCount` TERBESAR akan memasangkan flagship
 * dengan HP murah — secara teknis "paling berbeda", tapi tidak berguna bagi
 * pembaca dan tidak relevan di mata mesin pencari. Yang dicari orang adalah
 * kompetitor sekelas: rilis berdekatan dan spesifikasi sebanding.
 *
 * Skor = jarak tahun (prioritas utama) + selisih dari titik "ideal" perbedaan.
 * Titik ideal dipakai, bukan diffCount maksimum, supaya yang terpilih adalah
 * perangkat yang benar-benar bersaing — bukan yang kebetulan jauh di atas/bawah.
 *
 * Tentang `views` (ROADMAP §6.1 kriteria #3): popularitas masuk sebagai
 * pecahan < 1, bukan sebagai suku terpisah. Efeknya penting:
 *
 *   - Dua pasangan dengan skor struktural sama (tahun sama, diffCount sama)
 *     akan diurutkan berdasarkan popularitas — inilah yang diminta kriteria #3.
 *   - Pasangan yang kalah satu tahun SELALU kalah, sepopuler apa pun ia.
 *     Bobot setara akan membuat "flagship 2024 vs HP murah 2019" yang kebetulan
 *     ramai menyalip pasangan seangkatan — persis kesalahan yang dihindari
 *     paragraf di atas.
 *
 * Pecahannya `pop/(pop+1)`, jadi ia asimtot ke 1 dan tidak pernah mencapai 1:
 * tidak ada jumlah views yang bisa menembus selisih satu poin struktural.
 */
const IDEAL_DIFF = 12;

/** Views sebagai pecahan [0, 1) — monoton naik, tak pernah menyentuh 1. */
function popularityFraction(views: number | null | undefined): number {
  const total = Math.max(0, views ?? 0);
  return total / (total + 1);
}

export function pairRelevance(candidate: { a: PairDevice; b: PairDevice; diffCount: number }): number {
  const yearGap = Math.abs(candidate.a.year - candidate.b.year);
  const structural = yearGap * 100 + Math.abs(candidate.diffCount - IDEAL_DIFF);
  // Jumlah views kedua perangkat: pasangan yang dua-duanya sering dibuka lebih
  // layak ditautkan daripada pasangan yang hanya satu sisinya populer.
  const popularity =
    popularityFraction(candidate.a.views) + popularityFraction(candidate.b.views);
  // Dikurangi karena skor lebih kecil = lebih relevan (dipakai sebagai kunci
  // urut menaik di `rankPairsForDevice` dan `selectPairCandidates`).
  return structural - popularity;
}

/**
 * Pasangan paling relevan untuk satu perangkat, terurut dari yang paling
 * sebanding. Dipakai halaman detail perangkat dan halaman perbandingan.
 */
export function rankPairsForDevice(
  candidates: PairCandidate[],
  deviceSlug: string,
  limit = 4,
): PairCandidate[] {
  return candidates
    .filter((c) => c.a.slug === deviceSlug || c.b.slug === deviceSlug)
    .sort((x, y) => {
      const rx = pairRelevance(x);
      const ry = pairRelevance(y);
      if (rx !== ry) return rx - ry;
      return x.slug < y.slug ? -1 : 1;
    })
    .slice(0, limit);
}

export type PairCandidate = { a: PairDevice; b: PairDevice; slug: string; diffCount: number };

/**
 * Daftar pasangan yang layak dijadikan halaman statis.
 *
 * Urutan deterministik (slug) supaya `generateStaticParams` dan `sitemap.ts`
 * menghasilkan daftar yang identik setiap kali dijalankan. Pasangan satu merek
 * didahulukan saat memotong ke `MAX_STATIC_PAIRS` karena itu yang paling
 * sering dicari.
 */
export function selectPairCandidates(devices: PairDevice[]): PairCandidate[] {
  const candidates: PairCandidate[] = [];

  for (let i = 0; i < devices.length; i += 1) {
    for (let j = i + 1; j < devices.length; j += 1) {
      const a = devices[i];
      const b = devices[j];
      if (a.slug === b.slug) continue;
      const comparison = comparePair(a, b);
      if (comparison.diffCount < pairDiffThreshold(a, b)) continue;
      candidates.push({
        a,
        b,
        slug: comparison.slug,
        diffCount: comparison.diffCount,
      });
    }
  }

  candidates.sort((x, y) => {
    const xSame = x.a.brand.slug === x.b.brand.slug ? 0 : 1;
    const ySame = y.a.brand.slug === y.b.brand.slug ? 0 : 1;
    if (xSame !== ySame) return xSame - ySame;
    if (x.diffCount !== y.diffCount) return y.diffCount - x.diffCount;
    return x.slug < y.slug ? -1 : 1;
  });

  return candidates.slice(0, MAX_STATIC_PAIRS);
}
