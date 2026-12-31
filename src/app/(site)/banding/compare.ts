import { statusLabel } from '@/lib/utils';
import { buildSpecCategories, type DeviceWithBrand } from '@/lib/specs';
import { deviceFullName } from '@/lib/device-name';
import { formatIdrRange, priceFreshness } from '@/lib/price';
import { priceComparisonVerdict } from '@/lib/compare-pair';

export type CompareDevice = DeviceWithBrand;
export type CompareRow = { label: string; key: string; values: string[] };

/**
 * `span` = jumlah kolom perangkat (1–3). Dipakai merender header kategori
 * sebagai satu sel yang membentang penuh, sehingga tidak pernah ada baris
 * dengan jumlah sel yang tidak konsisten (a11y: table structure).
 */
export type CompareCategory = {
  key: string;
  title: string;
  span: number;
  rows: CompareRow[];
};

/**
 * Kategori "Ringkasan" tidak ada di halaman detail (status & tahun rilis sudah
 * tampil di hero sana), tetapi justru itu dua alasan utama orang membuka
 * alat perbandingan — jadi ditaruh paling atas.
 */
function buildSummary(devices: CompareDevice[]): Omit<CompareCategory, 'span'> {
  const row = (label: string, get: (d: CompareDevice) => string): CompareRow => ({
    label,
    key: `Ringkasan:${label}`,
    values: devices.map(get),
  });

  return {
    key: 'Ringkasan',
    title: 'Ringkasan',
    rows: [
      row('Tahun rilis', (d) => String(d.year)),
      row('Status', (d) => statusLabel(d.status)),
      /*
       * Baris harga di Ringkasan — posisi yang paling dicari saat membandingkan
       * dua ponsel. Nilainya teks siap tampil (rentang + tanda basi), tetapi
       * `priceVerdict()` di bawah yang menentukan siapa yang lebih murah.
       *
       * Perangkat tanpa harga menulis "Harga belum tersedia" — TIDAK pernah
       * "Rp 0", karena 0 akan terbaca sebagai gratis dan memenangkan verdict.
       */
      row('Harga', (d) => {
        const text = formatIdrRange(d.priceIdr, d.priceMaxIdr);
        if (!text) return 'Harga belum tersedia';
        return priceFreshness(d.priceUpdatedAt).stale
          ? `${text} (perlu dicek)`
          : text;
      }),
    ],
  };
}

/**
 * Baris perbandingan dibangun dari `buildSpecCategories` yang sama dengan
 * halaman detail perangkat — satu sumber kebenaran, sehingga label, urutan,
 * dan format nilai (termasuk judul kategori berbahasa Indonesia) tidak
 * mungkin melenceng antara dua halaman.
 */
export function buildCompareCategories(devices: CompareDevice[]): CompareCategory[] {
  if (devices.length === 0) return [];

  const span = devices.length;
  const perDevice = devices.map(buildSpecCategories);
  const summary = buildSummary(devices);
  const [first, ...rest] = perDevice;

  // Label diambil dari perangkat pertama, nilai dicari per-label pada
  // perangkat lain. Lookup per-label (bukan per-indeks) membuat fungsi ini
  // tetap benar kalau urutan baris antar perangkat berbeda.
  const categories: CompareCategory[] = [
    { ...summary, span },
    ...first.map((category, ci) => ({
      key: category.key,
      title: category.title,
      span,
      rows: category.rows.map((specRow) => ({
        label: specRow.label,
        key: `${category.key}:${specRow.label}`,
        values: [specRow.value, ...rest.map((cats) => findValue(cats, category.key, specRow.label))],
      })),
    })),
  ];

  return categories;
}

function findValue(
  categories: ReturnType<typeof buildSpecCategories>,
  categoryKey: string,
  label: string,
): string {
  const category = categories.find((c) => c.key === categoryKey);
  const row = category?.rows.find((r) => r.label === label);
  return row?.value ?? '—';
}

/**
 * Satu sel dikatakan berbeda bila nilainya tidak dipakai perangkat lain.
 * Dipakai untuk highlight per sel sekaligus menandai baris.
 */
export function isDifferent(values: readonly string[]): boolean {
  return new Set(values).size > 1;
}

export function isCellUnique(values: readonly string[], index: number): boolean {
  if (!isDifferent(values)) return false;
  const value = values[index];
  return values.filter((v) => v === value).length === 1;
}

/**
 * Kalimat verdict berbasis harga untuk alat perbandingan.
 *
 * Implementasinya ada di `@/lib/compare-pair` (`priceComparisonVerdict`) karena
 * halaman statis `/banding/[pair]` juga membutuhkannya. Fungsi di sini hanya
 * menjembatani bentuk data: alat interaktif memegang `CompareDevice[]` (bisa
 * sampai tiga perangkat), sedangkan fungsi inti bekerja pada pasangan.
 *
 * Untuk tiga perangkat kita tetap membandingkan yang termurah dengan yang
 * termahal, karena itulah kesimpulan yang berguna; perangkat tanpa harga
 * dikeluarkan lebih dulu supaya tidak dianggap gratis.
 */
export function priceVerdict(devices: CompareDevice[]): string | null {
  const priced = devices.filter(
    (d) => d.priceIdr != null && Number(d.priceIdr) > 0,
  );
  if (priced.length < 2) return null;

  const sorted = [...priced].sort((a, b) => Number(a.priceIdr) - Number(b.priceIdr));
  const cheapest = sorted[0];
  const dearest = sorted[sorted.length - 1];

  // Semua harga sama → tidak ada pemenang, dan mengarang satu akan menyesatkan.
  if (Number(cheapest.priceIdr) === Number(dearest.priceIdr)) {
    return `${priced.length} perangkat dijual dengan harga yang sama (${formatIdrRange(Number(cheapest.priceIdr))}).`;
  }

  return priceComparisonVerdict(cheapest, dearest);
}

export function toCSV(devices: CompareDevice[], categories: CompareCategory[]): string {
  const header = [
    'Spesifikasi',
    ...devices.map((d) =>
      deviceFullName({
        brandName: d.brand.name,
        model: d.model,
        canonicalName: d.canonicalName,
      }),
    ),
  ];
  const lines = [header];
  for (const cat of categories) {
    // Baris header kategori disejajarkan dengan kolom perangkat agar tiap baris
    // CSV punya jumlah sel sama (penting untuk parser spreadsheet).
    lines.push([`[${cat.title}]`, ...devices.map(() => '')]);
    for (const row of cat.rows) {
      lines.push([row.label, ...row.values.map((v) => v || '—')]);
    }
  }
  return lines
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell ?? '');
          if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
          return text;
        })
        .join(','),
    )
    .join('\n');
}

export function toJSON(devices: CompareDevice[]) {
  return devices.map((d) => ({
    brand: d.brand.name,
    model: d.model,
    year: d.year,
    status: d.status,
    display: {
      size: d.displaySize,
      type: d.displayType,
      resolution: d.displayResolution,
      refreshRate: d.displayRefreshRate,
      protection: d.displayProtection,
    },
    platform: { chipset: d.chipset, cpu: d.cpu, gpu: d.gpu, os: d.os },
    memory: { ram: d.ram, storage: d.storage, cardSlot: d.cardSlot },
    camera: {
      rear: d.rearCamera,
      rearSpec: d.rearCameraSpec,
      front: d.frontCamera,
      video: d.video,
    },
    battery: { capacity: d.batteryCapacity, charging: d.charging },
    comms: {
      wifi: d.wifi,
      bluetooth: d.bluetooth,
      usb: d.usb,
      nfc: d.nfc,
      '5g': d.has5g,
      sim: d.sim,
      waterResistance: d.waterResistance,
    },
    body: { dimensions: d.dimensions, weight: d.weight, build: d.build, colors: d.colors },
  }));
}