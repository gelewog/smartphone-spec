/**
 * Kurs mata uang → Rupiah: bagian MURNI (tanpa Prisma, tanpa `server-only`).
 *
 * Kenapa `server-only` tidak boleh di sini: script CLI `scripts/fetch_fx.ts`
 * dijalankan lewat `tsx` dan mengimpor modul ini untuk menormalkan jawaban
 * API. `server-only` tidak ada di node_modules saat runtime tsx, jadi impor
 * itu akan menggagalkan script — masalah yang sama yang dulu memaksa
 * `parseCanonical` dipindah keluar dari `phonedb-import.ts`.
 *
 * Pembacaan DB ada di `fx-db.ts`.
 *
 * Aturan yang dipertahankan dari `price.ts`:
 *  - Kurs TIDAK PERNAH dikarang. Tanpa baris `FxRate` yang umurnya wajar,
 *    `convertRefWithFx()` mengembalikan `null` dan UI menampilkan harga asli
 *    dalam mata uangnya (`formatRefPrice`). Konversi yang tidak bisa diaudit
 *    adalah bug yang tidak terlihat sebagai bug.
 *  - Kurs basi juga tidak dipakai. `FX_STALE_DAYS` membuat konversi dengan
 *    kurs berumur lebih dari ambang menjadi `null` — lebih baik tidak
 *    menampilkan angka Rupiah sama sekali daripada menampilkan angka dari
 *    kurs yang sudah bergerak 10%.
 */
import { convertRef, toNumberOrNull, type Numeric } from './price';

/**
 * Umur maksimum kurs yang masih boleh dipakai untuk konversi.
 *
 * Kurs valas bergerak, tapi tidak secepat harga ponsel. 7 hari dipilih supaya
 * kurs mingguan masih sah (fetcher berjalan harian) tetapi kurs bulan lalu
 * tidak diam-diam dipakai menghitung Rupiah.
 */
export const FX_STALE_DAYS = 7;

/**
 * Mata uang yang diambil fetcher.
 *
 * Daftarnya diturunkan dari `releasePriceCurrency` yang BENAR-BENAR ada di DB
 * (13 kode) ditambah mata uang pasar ponsel yang masuk akal muncul nanti.
 * `open.er-api.com` menyediakan semuanya dalam satu panggilan; `frankfurter`
 * tidak (TWD/PEN/SAR/RUB/CLP/VND tidak tersedia), jadi fetcher memakai
 * er-api dan daftar ini boleh lebih panjang tanpa biaya tambahan.
 */
export const FX_CURRENCIES = [
  'USD',
  'GBP',
  'EUR',
  'JPY',
  'INR',
  'CAD',
  'CNY',
  'TWD',
  'PEN',
  'SAR',
  'BRL',
  'RUB',
  'CLP',
  'KRW',
  'HKD',
  'SGD',
  'MYR',
  'THB',
  'PHP',
  'VND',
  'AUD',
] as const;

export interface FxContext {
  /** Peta `code → Rupiah per 1 unit`, hanya kurs yang masih segar. */
  rates: Record<string, number>;
  /** Kode kurs yang ada di DB tapi sudah lewat `FX_STALE_DAYS`. */
  stale: string[];
  /** Tanggal kurs tertua yang dipakai (ISO `YYYY-MM-DD`), `null` bila kosong. */
  asOf: string | null;
}

export const EMPTY_FX: FxContext = { rates: {}, stale: [], asOf: null };

/** Umur kurs dalam hari; kurs tanpa tanggal dianggap basi (nilai sangat besar). */
export function fxAgeDays(
  fetchedAt: Date | string | null | undefined,
  now: Date,
): number {
  if (!fetchedAt) return Number.POSITIVE_INFINITY;
  const then = fetchedAt instanceof Date ? fetchedAt : new Date(fetchedAt);
  const ms = then.getTime();
  if (Number.isNaN(ms)) return Number.POSITIVE_INFINITY;
  return Math.max(0, Math.floor((now.getTime() - ms) / 86_400_000));
}

/**
 * Konversi harga referensi memakai kurs yang tersedia.
 *
 * Pembungkus tipis di atas `convertRef()`: satu-satunya tambahan adalah
 * "kurs yang mana" — yang segar di DB, bukan yang dioper pemanggil. Kalau
 * kursnya tidak ada atau basi, hasilnya `null` (lihat komentar `convertRef`).
 */
export function convertRefWithFx(
  amount: Numeric,
  currency: string | null | undefined,
  fx: FxContext,
): number | null {
  return convertRef(amount, currency, fx.rates);
}

/**
 * Apakah harga referensi ini bisa dikonversi dengan kurs yang tersedia?
 *
 * Dipakai UI admin untuk membedakan tiga keadaan yang berbeda artinya:
 *  - `ok`      → ada kurs segar, tombol "pakai hasil konversi" masuk akal
 *  - `stale`   → kursnya ada tapi terlalu tua, admin harus input manual
 *  - `missing` → mata uangnya belum pernah diambil, input manual saja
 *  - `no-ref`  → perangkat ini memang tidak punya harga referensi
 *
 * Tanpa pembedaan ini, admin melihat satu tombol nonaktif dan tidak tahu
 * apakah harus menunggu fetcher atau mengisi sendiri.
 */
export type FxAvailability = 'ok' | 'stale' | 'missing' | 'no-ref';

export function fxAvailability(
  amount: Numeric,
  currency: string | null | undefined,
  fx: FxContext,
): FxAvailability {
  const n = toNumberOrNull(amount);
  const code = (currency ?? '').trim().toUpperCase();
  if (n === null || n <= 0 || !code) return 'no-ref';
  if (code === 'IDR') return 'ok';
  if (fx.rates[code] !== undefined) return 'ok';
  if (fx.stale.includes(code)) return 'stale';
  return 'missing';
}

// ---------------------------------------------------------------------------
// Normalisasi jawaban API kurs
// ---------------------------------------------------------------------------

export interface ParsedFx {
  /** `code → Rupiah per 1 unit`, hanya kode yang diminta dan valid. */
  rates: Record<string, number>;
  /** Waktu kurs diterbitkan sumber. */
  fetchedAt: Date;
  /** Kode yang diminta tapi tidak ada di jawaban API. */
  missing: string[];
}

/**
 * Ubah jawaban `https://open.er-api.com/v6/latest/IDR` menjadi
 * `code → Rupiah per 1 unit`.
 *
 * API itu mengembalikan `rates` dengan basis IDR — yaitu **IDR per 1 unit**
 * kebalikannya: `rates.USD = 0.0000542` berarti 1 IDR = 0.0000542 USD, jadi
 * 1 USD = 1 / 0.0000542 ≈ Rp 18.451. Membaca angka itu apa adanya sebagai
 * "Rupiah per USD" akan menghasilkan harga Rp 0,00005 — kesalahan yang persis
 * sama kelasnya dengan bug "harga tanpa mata uang" yang jadi alasan seluruh
 * modul harga ini ada.
 *
 * Karena itu fungsinya menerima `base` dan menolak memproses apa pun yang
 * basisnya bukan IDR: lebih baik gagal keras di sini daripada menulis kurs
 * terbalik ke database.
 */
export function parseErApiResponse(
  json: unknown,
  currencies: readonly string[],
  now: Date = new Date(),
): ParsedFx {
  const root = json as {
    result?: unknown;
    base_code?: unknown;
    rates?: unknown;
    time_last_update_unix?: unknown;
  };

  if (root?.result !== 'success') {
    throw new Error('API kurs tidak mengembalikan result=success');
  }
  if (root.base_code !== 'IDR') {
    throw new Error(
      `Basis kurs harus IDR, bukan ${String(root.base_code)} — arah konversi akan terbalik.`,
    );
  }
  const raw = root.rates;
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('API kurs tidak mengembalikan objek rates');
  }

  const table = raw as Record<string, unknown>;
  const rates: Record<string, number> = {};
  const missing: string[] = [];

  for (const code of currencies) {
    const perIdr = toNumberOrNull(table[code] as Numeric);
    if (perIdr === null || perIdr <= 0) {
      missing.push(code);
      continue;
    }
    // `perIdr` = nilai asing untuk 1 Rupiah → kebalikannya = Rupiah per 1 unit.
    const rateToIdr = 1 / perIdr;
    if (!Number.isFinite(rateToIdr) || rateToIdr <= 0) {
      missing.push(code);
      continue;
    }
    // Simpan 6 desimal: cukup presisi untuk JPY (≈ Rp 114) tanpa menyimpan
    // derau floating point ke kolom Decimal(18,6).
    rates[code] = Math.round(rateToIdr * 1_000_000) / 1_000_000;
  }

  const unix = toNumberOrNull(root.time_last_update_unix as Numeric);
  const fetchedAt =
    unix !== null && unix > 0 ? new Date(unix * 1000) : now;

  return { rates, fetchedAt, missing };
}
