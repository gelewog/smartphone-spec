/**
 * Helper harga — modul MURNI (tanpa Prisma, React, atau Next).
 *
 * Kenapa dipisah: aturan "harga boleh diklaim" itu keputusan yang
 * menyentuh tiga tempat sekaligus (kartu katalog, halaman detail, JSON-LD
 * Product/Offer). Kalau aturannya ditulis ulang di tiap tempat, cepat atau
 * lambat salah satu akan mengeluarkan `offers` dengan harga 0 atau harga
 * yang sudah basi — pelanggaran structured data yang bisa memicu manual
 * action dari Google.
 *
 * Satu sumber kebenaran untuk:
 *  - format tampilan Rupiah (`Rp 2.299.000`, `Rp 2.299.000 – 2.699.000`)
 *  - kesegaran harga (`Diperbarui 3 hari lalu`, ambang 30 hari)
 *  - konversi harga referensi mata uang asing ke Rupiah (butuh kurs eksplisit)
 *  - ember (bucket) filter harga katalog
 *  - kelayakan `offers` di JSON-LD
 */

/** Nilai Decimal Prisma punya `.toNumber()`; angka biasa tidak. */
export type DecimalLike = { toNumber(): number };

export type Numeric = number | DecimalLike | string | null | undefined;

/**
 * Ambang basi harga, dalam hari.
 *
 * 30 hari dipilih dari ROADMAP §11 ("Data harga cepat basi"): cukup longgar
 * untuk ritme refresh bulanan, cukup ketat untuk tidak mengklaim harga yang
 * sudah tidak berlaku.
 */
export const PRICE_STALE_DAYS = 30;

/** Ubah Decimal Prisma / string / number menjadi number, atau null. */
export function toNumberOrNull(v: Numeric): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  const n = v.toNumber();
  return Number.isFinite(n) ? n : null;
}

/**
 * `2299000` → `"Rp 2.299.000"`.
 *
 * Pengelompokan ribuan ditulis manual (bukan `Intl`) supaya hasilnya identik
 * di server, browser, dan test — `Intl` dengan locale `id-ID` bisa menyisipkan
 * spasi tak-putus (U+00A0) yang membuat perbandingan string dan snapshot gagal
 * tanpa sebab yang jelas.
 */
export function formatIdr(amount: Numeric): string | null {
  const n = toNumberOrNull(amount);
  if (n === null || n <= 0) return null;
  const rounded = Math.round(n);
  const digits = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `Rp ${digits}`;
}

/** Angka tanpa awalan `Rp` — untuk input admin yang hanya mau digit. */
export function idrDigits(amount: Numeric): string {
  const n = toNumberOrNull(amount);
  if (n === null || n <= 0) return '';
  return String(Math.round(n));
}

/**
 * Rentang harga: `formatIdrRange(2299000, 2699000)` →
 * `"Rp 2.299.000 – Rp 2.699.000"`.
 *
 * Batas atas yang kosong, nol, atau tidak lebih besar dari batas bawah
 * diabaikan — rentang satu titik bukan rentang, dan menampilkan
 * "Rp 2.299.000 – Rp 2.299.000" hanya membuat kartu terlihat rusak.
 */
export function formatIdrRange(min: Numeric, max?: Numeric): string | null {
  const lo = toNumberOrNull(min);
  const hi = toNumberOrNull(max);
  const loText = formatIdr(lo);
  if (loText === null) return null;
  if (hi === null || lo === null || hi <= lo) return loText;
  const hiText = formatIdr(hi);
  return hiText === null ? loText : `${loText} – ${hiText}`;
}

export interface PriceFreshness {
  /** Umur harga dalam hari; `null` bila `priceUpdatedAt` tidak ada. */
  days: number | null;
  /** Kalimat siap tampil, mis. "Diperbarui 3 hari lalu". */
  label: string;
  /** `true` bila harga belum ada umurnya atau sudah lewat ambang basi. */
  stale: boolean;
}

/**
 * Seberapa segar sebuah harga.
 *
 * `now` bisa dioper supaya test tidak bergantung pada jam dinding.
 */
export function priceFreshness(
  updatedAt: Date | string | null | undefined,
  now: Date = new Date(),
): PriceFreshness {
  if (!updatedAt) {
    return { days: null, label: 'Harga belum diverifikasi', stale: true };
  }
  const then = updatedAt instanceof Date ? updatedAt : new Date(updatedAt);
  if (Number.isNaN(then.getTime())) {
    return { days: null, label: 'Harga belum diverifikasi', stale: true };
  }
  const days = Math.max(0, Math.floor((now.getTime() - then.getTime()) / 86_400_000));

  let label: string;
  if (days === 0) label = 'Diperbarui hari ini';
  else if (days === 1) label = 'Diperbarui kemarin';
  else if (days < PRICE_STALE_DAYS) label = `Diperbarui ${days} hari lalu`;
  else {
    const months = Math.max(1, Math.floor(days / 30));
    label = `Diperbarui ${months} bulan lalu`;
  }

  return { days, label, stale: days >= PRICE_STALE_DAYS };
}

/**
 * Konversi harga referensi (mata uang asing) ke Rupiah.
 *
 * `rates` adalah peta mata uang → nilai Rupiah per 1 unit, mis. `{ EUR: 17500 }`.
 * **Tanpa kurs, hasilnya `null`** — bukan tebakan. Ini alasan aturan itu ada:
 * menyalin "1949 GBP" ke kolom Rupiah menghasilkan harga yang salah ~300x dan
 * tidak terlihat salah di UI.
 *
 * Kurs tidak ditulis di sini: ia datang dari tabel `FxRate` (lihat `fx.ts`),
 * lewat `convertRefWithFx()`. Fungsi ini tetap murni supaya bisa diuji tanpa
 * database, dan supaya pemanggil wajib menyatakan kurs mana yang dipakai —
 * konversi yang tidak bisa ditelusuri asalnya sama berbahayanya dengan
 * konversi yang tidak ada.
 */
export function convertRef(
  amount: Numeric,
  currency: string | null | undefined,
  rates: Record<string, number> | null | undefined,
): number | null {
  const n = toNumberOrNull(amount);
  if (n === null || n <= 0) return null;
  const code = (currency ?? '').trim().toUpperCase();
  if (!code) return null;
  if (code === 'IDR') return Math.round(n);

  const rate = rates?.[code];
  if (rate === undefined || !Number.isFinite(rate) || rate <= 0) return null;
  return Math.round(n * rate);
}

/** `149 EUR` → `"149 EUR"`; `null` → `null`. Tanpa konversi, tanpa tebakan. */
export function formatRefPrice(
  amount: Numeric,
  currency: string | null | undefined,
): string | null {
  const n = toNumberOrNull(amount);
  if (n === null || n <= 0) return null;
  const code = (currency ?? '').trim().toUpperCase();
  if (!code) return null;
  // Desimal hanya muncul kalau memang ada (189.99 BRL), bukan 149.00 EUR.
  const num = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return `${num} ${code}`;
}

// ---------------------------------------------------------------------------
// Ember (bucket) harga untuk filter katalog
// ---------------------------------------------------------------------------

export type PriceBucketKey = 'lt2' | '2to4' | '4to7' | 'gt7';

export interface PriceBucket {
  key: PriceBucketKey;
  label: string;
  /** Batas bawah inklusif. */
  min: number | null;
  /** Batas atas eksklusif. */
  max: number | null;
}

export const PRICE_BUCKETS: readonly PriceBucket[] = [
  { key: 'lt2', label: '< Rp 2 jt', min: null, max: 2_000_000 },
  { key: '2to4', label: 'Rp 2–4 jt', min: 2_000_000, max: 4_000_000 },
  { key: '4to7', label: 'Rp 4–7 jt', min: 4_000_000, max: 7_000_000 },
  { key: 'gt7', label: '> Rp 7 jt', min: 7_000_000, max: null },
];

export function isPriceBucketKey(raw: string | null | undefined): raw is PriceBucketKey {
  return PRICE_BUCKETS.some((b) => b.key === raw);
}

export function priceBucketLabel(key: PriceBucketKey): string {
  return PRICE_BUCKETS.find((b) => b.key === key)?.label ?? key;
}

/**
 * Ember harga → potongan filter Prisma untuk `priceIdr`.
 *
 * Batas atas eksklusif (`lt`) supaya perangkat seharga tepat Rp 2.000.000
 * hanya masuk satu ember — bukan dua sekaligus, dan tidak ada yang hilang di
 * celah antara dua ember.
 */
export function priceBucketWhere(
  key: string | null | undefined,
): { gte?: number; lt?: number } | null {
  if (!isPriceBucketKey(key ?? null)) return null;
  const bucket = PRICE_BUCKETS.find((b) => b.key === key)!;
  const where: { gte?: number; lt?: number } = {};
  if (bucket.min !== null) where.gte = bucket.min;
  if (bucket.max !== null) where.lt = bucket.max;
  return where;
}

/** Ember yang memuat sebuah harga — dipakai untuk menandai pilihan aktif. */
export function priceBucketOf(priceIdr: Numeric): PriceBucketKey | null {
  const n = toNumberOrNull(priceIdr);
  if (n === null || n <= 0) return null;
  for (const bucket of PRICE_BUCKETS) {
    const aboveMin = bucket.min === null || n >= bucket.min;
    const belowMax = bucket.max === null || n < bucket.max;
    if (aboveMin && belowMax) return bucket.key;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Kelayakan `offers` untuk JSON-LD
// ---------------------------------------------------------------------------

/**
 * Harga yang boleh diumumkan ke mesin pencari.
 *
 * Aturannya sengaja ketat: `offers` hanya keluar kalau ada `priceIdr` > 0 DAN
 * `priceUpdatedAt` belum lewat `PRICE_STALE_DAYS`. Kalau tidak, halaman tetap
 * menampilkan "Harga belum tersedia" sebagai teks — jujur ke pembaca — tapi
 * tidak mengirim `Offer` ke Google. Harga kosong/0 di structured data adalah
 * pelanggaran yang bisa memicu manual action, dan harga basi adalah klaim
 * palsu.
 */
export function offerPrice(
  device: {
    priceIdr?: Numeric;
    priceMaxIdr?: Numeric;
    priceUpdatedAt?: Date | string | null;
  },
  now: Date = new Date(),
): { price: number; priceHigh: number | null } | null {
  const price = toNumberOrNull(device.priceIdr);
  if (price === null || price <= 0) return null;
  if (priceFreshness(device.priceUpdatedAt, now).stale) return null;

  const high = toNumberOrNull(device.priceMaxIdr);
  return {
    price: Math.round(price),
    priceHigh: high !== null && high > price ? Math.round(high) : null,
  };
}
