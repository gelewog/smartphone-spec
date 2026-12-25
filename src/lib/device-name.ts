import { parseCanonical } from './canonical-name';

/**
 * Nama tampilan perangkat yang sudah dinormalisasi.
 *
 * Kolom `model` di dataset ini bukan nama produk pendek — isinya judul scrape
 * phonedb yang panjang, misalnya:
 *
 *   "Xiaomi Poco C85 5G Top Edition Dual SIM TD-LTE IN 128GB 2508CPC2BI (Xiaomi Tornado)"
 *
 * Kolom `canonicalName` sudah berisi bentuk ringkas ("Poco C85 5G"). Bila
 * kolom itu belum terisi (data lama / jalur impor yang tidak menulisnya),
 * fungsi ini menghitung ulang dari `model` memakai `parseCanonical()` supaya
 * UI tidak pernah menampilkan judul scrape mentah.
 */

/**
 * Kode wilayah yang lazim muncul di judul phonedb. Dipakai untuk membaca
 * VARIAN dari ekor judul — bukan untuk membuangnya (itu tugas `parseCanonical`).
 */
const VARIANT_REGIONS = new Set([
  'in', 'id', 'indonesia', 'eu', 'europe', 'eur', 'european',
  'global', 'intl', 'international', 'eu', 'us', 'usa',
  'cn', 'china', 'chinese', 'mea', 'apac', 'emea', 'latam',
  'india', 'japan', 'jp', 'korea', 'kr', 'uk', 'uae', 'sar',
  'turkey', 'tr', 'brazil', 'br', 'au', 'sea', 'eac',
]);

/** Ambil string varian pertama dari kolom JSON `variantNames`. */
function pickVariantSource(input: DeviceSkuInput): string | null {
  const v = input.variantNames;
  if (Array.isArray(v)) {
    const first = v.find((x): x is string => typeof x === 'string' && x.trim() !== '');
    if (first) return first.trim();
  }
  if (typeof v === 'string' && v.trim()) return v.trim();
  return input.model?.trim() || null;
}

/**
 * Label pembeda antar-SKU dalam satu nama kanonik.
 *
 * Kenapa perlu: satu nama kanonik seperti "Redmi A7 Pro 4G" memang menaungi
 * BEBERAPA baris di database — tiap negara rilis punya kode model pabrik
 * berbeda (25128RN17A untuk APAC, …RN17Y untuk EU, …RN17I untuk India,
 * …RN17L untuk LATAM) dan sebagian punya dua pilihan storage. Semuanya
 * `ROOT` (belum ditautkan lewat `variantOfId`), jadi tanpa label ini katalog
 * menampilkan 7 kartu yang tampak identik dan terbaca sebagai "data belum
 * di-merge".
 *
 * Yang dikembalikan HANYA pembeda yang benar-benar ada di data — misalnya
 * "APAC · 64 GB · 25128RN17A". Bila tidak ada satu pun pembeda, `null`
 * (kartu cukup menampilkan nama model saja).
 */
export function deviceSkuLabel(input: DeviceSkuInput): string | null {
  const src = pickVariantSource(input);
  if (!src) return null;

  const tokens = src
    .replace(/\([^)]*\)/g, ' ') // nama kode pabrik dalam kurung bukan pembeda SKU
    .split(/\s+/)
    .filter(Boolean);

  let region: string | null = null;
  let factoryCode: string | null = null;
  let storageFromText: number | null = null;

  for (const raw of tokens) {
    const clean = raw.replace(/[^A-Za-z0-9+-]/g, '');
    if (!clean) continue;
    const lower = clean.toLowerCase();

    if (VARIANT_REGIONS.has(lower)) {
      region = clean.toUpperCase();
      continue;
    }

    // "64GB" atau "8+256GB" (RAM+storage) — ambil storage-nya.
    const mb = /^(\d+)(?:\+(\d+))?gb$/i.exec(clean);
    if (mb) {
      storageFromText = Number(mb[2] ?? mb[1]);
      continue;
    }

    // Kode model pabrik: panjang, ada angka DAN huruf ("25128RN17A", "SM-S928B").
    if (
      clean.length >= 5 &&
      /^[A-Za-z0-9-]+$/.test(clean) &&
      /\d/.test(clean) &&
      /[A-Za-z]/.test(clean)
    ) {
      factoryCode = clean.toUpperCase();
    }
  }

  const storage = input.storage ?? storageFromText;

  const parts: string[] = [];
  if (region) parts.push(region);
  if (storage != null) parts.push(`${storage} GB`);
  if (factoryCode) parts.push(factoryCode);

  return parts.length > 0 ? parts.join(' · ') : null;
}

export interface DeviceNameInput {
  brandName: string;
  model: string;
  canonicalName: string | null | undefined;
}

/** Masukan untuk label SKU: cukup ekor judul + storage. */
export interface DeviceSkuInput {
  model: string;
  variantNames?: unknown;
  storage?: number | null;
}

/**
 * Nama model untuk ditampilkan di bawah merek (merek TIDAK disertakan).
 * Fallback: `parseCanonical()` bila `canonicalName` kosong.
 */
export function deviceModelName(input: DeviceNameInput): string {
  const canonical = input.canonicalName?.trim();
  if (canonical) return canonical;

  const { canonical: parsed } = parseCanonical(input.brandName, input.model);
  return parsed || input.model.trim();
}

/**
 * Nama lengkap "Brand Model" untuk metadata / JSON-LD / atribut alt.
 *
 * Tidak menggandakan merek bila model sudah diawali nama mereknya — misalnya
 * brand "OnePlus" dengan model "OnePlus 12" tetap menjadi "OnePlus 12",
 * bukan "OnePlus OnePlus 12".
 */
export function deviceFullName(input: DeviceNameInput): string {
  const model = deviceModelName(input);
  const brand = input.brandName.trim();
  if (!brand) return model;

  const lowerBrand = brand.toLowerCase();
  const lowerModel = model.toLowerCase();
  if (
    lowerModel === lowerBrand ||
    lowerModel.startsWith(`${lowerBrand} `)
  ) {
    return model;
  }
  return `${brand} ${model}`;
}