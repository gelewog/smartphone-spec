/**
 * Logika harga pasar — modul MURNI (tanpa Prisma, React, Next, atau jaringan).
 *
 * Kenapa dipisah: estimasi harga pasar dihitung dari listing marketplace yang
 * kualitasnya campur aduk (aksesori, model beda, harga aneh). Menaruh aturan
 * validasi + median + prioritas di satu tempat membuatnya bisa diuji tanpa
 * database, dan membuat "kenapa harga ini tampil" selalu bisa ditelusuri.
 *
 * Aturan prioritas (opsi 1): harga MANUAL admin selalu menang. Estimasi pasar
 * hanya dipakai bila harga manual tidak ada atau sudah basi. Estimasi adalah
 * MEDIAN dari beberapa listing — bukan penawaran satu penjual, jadi TIDAK
 * pernah dipakai untuk JSON-LD `Offer`.
 */

import { PRICE_STALE_DAYS, toNumberOrNull, type Numeric } from './price';

/** Batas wajar harga ponsel di Indonesia (Rupiah). */
const MIN_PRICE_IDR = 100_000;
const MAX_PRICE_IDR = 1_000_000_000;

/** Kata yang menandakan listing aksesori/part, bukan unit ponsel. */
const ACCESSORY_PATTERN =
  /\b(case|casing|cover|softcase|hardcase|soft case|hard case|tempered|tempered glass|anti gores|screen protector|charger|kabel|cable|adaptor|adapter|powerbank|power bank|earphone|headset|tpu|silicone|pouch|skin|sparepart|spare part|lcd|touchscreen|flex|mobo|motherboard|baterai|battery|dummy|replikasi|replika|clone|kw super|kw)\b/i;

export interface MarketListing {
  /** Judul listing apa adanya. */
  title: string;
  /** Harga dalam Rupiah penuh (bukan string berformat). */
  priceIdr: number;
  /** URL listing; harus http(s). */
  url: string;
  /** Nama marketplace/penjual, opsional. */
  source?: string | null;
}

export interface MarketEstimate {
  priceIdr: number;
  sampleCount: number;
}

/** Normalisasi nama model menjadi token alfanumerik lowercase. */
function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Apakah listing ini benar-benar menjual perangkat yang dimaksud?
 *
 * Syarat: URL http(s), harga dalam rentang wajar, judul memuat SEMUA token
 * nama model, dan judul tidak mengandung kata aksesori/part.
 */
export function isValidMarketListing(
  listing: MarketListing,
  deviceName: string,
): boolean {
  if (!listing || typeof listing.title !== 'string') return false;

  // URL harus http(s) — menolak javascript:, data:, dan path relatif.
  try {
    const u = new URL(listing.url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  } catch {
    return false;
  }

  const price = toNumberOrNull(listing.priceIdr);
  if (price === null || price < MIN_PRICE_IDR || price > MAX_PRICE_IDR) return false;

  if (ACCESSORY_PATTERN.test(listing.title)) return false;

  const need = tokens(deviceName);
  if (need.length === 0) return false;
  const have = new Set(tokens(listing.title));
  return need.every((t) => have.has(t));
}

/**
 * Median harga dari daftar angka. Nilai non-positif / non-finite dibuang.
 * Untuk jumlah genap, rata-rata dua nilai tengah.
 */
export function medianMarketPrice(prices: readonly number[]): number | null {
  const clean = prices
    .map((p) => toNumberOrNull(p))
    .filter((p): p is number => p !== null && p > 0)
    .sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  if (clean.length % 2 === 1) return Math.round(clean[mid]);
  return Math.round((clean[mid - 1] + clean[mid]) / 2);
}

/**
 * Ringkas listing mentah menjadi satu estimasi harga pasar.
 *
 * Hanya listing yang lolos `isValidMarketListing` yang dihitung, dan butuh
 * minimal `minSamples` listing supaya satu listing nyasar tidak menjadi
 * "harga pasar".
 */
export function buildMarketEstimate(
  listings: readonly MarketListing[],
  deviceName: string,
  minSamples = 3,
): MarketEstimate | null {
  const valid = listings.filter((l) => isValidMarketListing(l, deviceName));
  if (valid.length < minSamples) return null;
  const priceIdr = medianMarketPrice(valid.map((l) => l.priceIdr));
  if (priceIdr === null) return null;
  return { priceIdr, sampleCount: valid.length };
}

/** Input resolusi harga yang akan tampil di UI publik. */
export interface PublicPriceInput {
  priceIdr?: Numeric;
  priceMaxIdr?: Numeric;
  priceUpdatedAt?: Date | string | null;
  priceSource?: string | null;
  marketPriceIdr?: Numeric;
  marketPriceUpdatedAt?: Date | string | null;
}

export interface PublicPrice {
  amount: number;
  max: number | null;
  source: 'manual' | 'market';
  updatedAt: Date | string | null;
  /** `true` bila diambil dari estimasi median marketplace (bukan manual). */
  isEstimate: boolean;
}

function isFresh(at: Date | string | null | undefined, now: Date): boolean {
  if (!at) return false;
  const d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime())) return false;
  const days = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  return days < PRICE_STALE_DAYS;
}

/**
 * Tentukan harga yang ditampilkan untuk publik.
 *
 * Prioritas (opsi 1):
 *  1. Harga manual admin (`priceIdr`) — hanya bila > 0 dan belum basi.
 *  2. Estimasi pasar (`marketPriceIdr`) — hanya bila > 0 dan belum basi.
 *
 * Mengembalikan `null` bila keduanya tidak ada / basi, sehingga UI jujur
 * menampilkan "Harga belum tersedia".
 */
export function resolvePublicPrice(
  input: PublicPriceInput,
  now: Date = new Date(),
): PublicPrice | null {
  const manual = toNumberOrNull(input.priceIdr);
  if (manual !== null && manual > 0 && isFresh(input.priceUpdatedAt, now)) {
    const high = toNumberOrNull(input.priceMaxIdr);
    return {
      amount: Math.round(manual),
      max: high !== null && high > manual ? Math.round(high) : null,
      source: 'manual',
      updatedAt: input.priceUpdatedAt ?? null,
      isEstimate: false,
    };
  }

  const market = toNumberOrNull(input.marketPriceIdr);
  if (market !== null && market > 0 && isFresh(input.marketPriceUpdatedAt, now)) {
    return {
      amount: Math.round(market),
      max: null,
      source: 'market',
      updatedAt: input.marketPriceUpdatedAt ?? null,
      isEstimate: true,
    };
  }

  return null;
}
