/**
 * Kanonisasi nama model — TANPA `server-only`, tanpa dependensi Node.
 *
 * Kenapa dipisah dari `phonedb-import.ts`: file itu mengimpor `server-only`,
 * yang hanya bisa di-resolve oleh bundler Next. Akibatnya `parseCanonical()`
 * tidak bisa dipakai dari script CLI (`tsx scripts/backfill-canonical.ts`
 * gagal dengan "Cannot find module 'server-only'") — dan itulah sebabnya
 * kolom `canonical_name` tidak pernah terisi untuk data lama.
 *
 * Fungsi di sini murni: string masuk, string keluar. Bisa diuji dan dipanggil
 * dari mana saja.
 *
 * BENTUK DATA YANG DIHADAPI
 * -------------------------
 * Kolom `model` di dataset ini bukan nama produk pendek. Isinya judul hasil
 * scrape phonedb, contoh nyata:
 *
 *   "Redmi A5 4G Premium Edition Dual SIM TD-LTE EU 128GB 25028RN03Y (Xiaomi Serenity)"
 *   "iPhone 16 Pro Max"
 *   "Galaxy S24 Ultra"
 *
 * Jadi yang harus dibuang bukan hanya "Edition" dan "128GB", tapi seluruh ekor
 * spesifikasi teknis: jumlah SIM, pita jaringan, kode wilayah, kode model
 * pabrik, dan nama kode dalam tanda kurung. Yang tersisa itulah nama yang
 * dicari orang.
 */

/**
 * Penanda awal ekor spesifikasi. Begitu salah satu frasa ini muncul, semua
 * yang mengikutinya BUKAN bagian nama produk.
 *
 * Diperiksa sebagai frasa, bukan per kata: "Dual SIM" aman dibuang, tapi kata
 * "dual" sendirian tidak boleh memotong apa pun.
 */
const SPEC_TAIL_MARKERS = [
  'dual sim',
  'single sim',
  'triple sim',
  'quad sim',
  'td-lte',
  'fdd-lte',
  'td-scdma',
  'lte',
  'nfc',
  'premium edition',
  'standard edition',
  'basic edition',
  'special edition',
  'limited edition',
  'edition',
];

/**
 * Kata yang HANYA boleh dibuang bila muncul SETELAH penanda ekor lain.
 *
 * `pro`, `max`, `ultra`, `mini`, `lite`, `plus` adalah bagian nama produk
 * nyata: "iPhone 16 Pro Max", "Galaxy S24 Ultra", "Redmi A7 Pro 5G". Sempat
 * ada di daftar kata edisi, dan akibatnya "iPhone 16 Pro Max" menjadi
 * "iPhone 16 Pro" — dua produk berbeda runtuh jadi satu nama.
 */
const AMBIGUOUS_PRODUCT_WORDS = new Set([
  'pro',
  'max',
  'ultra',
  'mini',
  'lite',
  'plus',
  'premium',
  'standard',
  'basic',
  'special',
  'limited',
]);

/** Kata wilayah/bahasa. Hanya dibuang di ekor nama yang sudah dipangkas. */
const REGION_WORDS = new Set([
  'in', 'id', 'indonesia', 'indonesian',
  'eu', 'europe', 'eur', 'european',
  'global', 'intl', 'international',
  'us', 'usa', 'american',
  'cn', 'china', 'chinese',
  'mea', 'latam', 'apac', 'emea',
]);

/** Ukuran storage/RAM: "128GB", "8+256GB", "6GB". */
const STORAGE_RE = /^\d+\+?\d*gb$/i;

/** Kode model pabrik: "25028RN03Y", "2602BRNA4I", "SM-S928B". */
const FACTORY_CODE_RE = /^[a-z0-9]{6,}$/i;

/** Buang nama kode dalam tanda kurung: "(Xiaomi Serenity)". */
function stripParenthetical(value: string): string {
  return value.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Pisahkan nama model menjadi canonical + daftar varian.
 *
 * Arah pemindaian: KIRI → KANAN, berhenti di penanda ekor pertama. Ini
 * penting untuk data nyata — memindai dari kanan pada judul panjang akan
 * berhenti di "TD-LTE" dan menyerah, sehingga canonical-nya nyaris sama
 * panjang dengan judul aslinya.
 */
export function parseCanonical(
  brandName: string,
  model: string,
): { canonical: string; variants: string[] } {
  const raw = model.trim();
  if (!raw) return { canonical: '', variants: [] };

  // 1. Buang nama kode dalam kurung — selalu bukan bagian nama produk.
  let base = stripParenthetical(raw);

  // 2. Buang prefix merek. "Galaxy" SENGAJA dipertahankan: itu bagian nama
  //    produk ("Galaxy A16", bukan "A16"), dan query "galaxy a16" harus cocok.
  const brandLower = brandName.toLowerCase().trim();
  if (brandLower && base.toLowerCase().startsWith(brandLower)) {
    const rest = base.slice(brandLower.length).trim();
    // Jangan sampai membuang seluruh nama (model yang isinya hanya merek).
    if (rest) base = rest;
  }

  const tokens = base.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { canonical: raw, variants: [] };

  // 3. Cari indeks token pertama yang menandai awal ekor spesifikasi.
  let cut = tokens.length;
  let sawTailMarker = false;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!token) continue;

    // Frasa dua kata ("dual sim", "premium edition").
    const next = tokens[i + 1]?.toLowerCase().replace(/[^a-z0-9-]/g, '') ?? '';
    const pair = `${token} ${next}`;
    if (SPEC_TAIL_MARKERS.includes(pair)) {
      cut = i;
      sawTailMarker = true;
      break;
    }

    if (SPEC_TAIL_MARKERS.includes(token)) {
      cut = i;
      sawTailMarker = true;
      break;
    }

    // Ukuran storage selalu menandai ekor.
    if (STORAGE_RE.test(token)) {
      cut = i;
      sawTailMarker = true;
      break;
    }

    // Kode pabrik: token panjang berisi angka DAN huruf, mis. "25028RN03Y".
    // Syarat "ada angka" penting agar "Ultra" atau "Serenity" tidak ikut.
    if (
      FACTORY_CODE_RE.test(token) &&
      /\d/.test(token) &&
      /[a-z]/i.test(token) &&
      token.length >= 8
    ) {
      cut = i;
      sawTailMarker = true;
      break;
    }
  }

  // 4. Rapikan ekor canonical: buang kata wilayah yang menggantung di ujung.
  //
  //    Dilakukan SELALU, bukan hanya saat ada penanda ekor: "Galaxy A16 5G EU"
  //    tidak punya penanda ekor apa pun, tapi "EU" tetap bukan bagian nama
  //    produk. Kata wilayah tidak pernah menjadi kata terakhir nama produk
  //    yang sah, jadi memangkasnya aman — dan `cut > 1` menjaga agar nama
  //    tidak pernah habis.
  while (cut > 1) {
    const last = tokens[cut - 1].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (REGION_WORDS.has(last)) {
      cut -= 1;
      continue;
    }
    break;
  }

  const canonicalTokens = tokens.slice(0, cut);
  const variantTokens = tokens.slice(cut);

  const canonical = canonicalTokens.join(' ').trim() || base.trim() || raw;
  const variants = variantTokens.length > 0 ? [variantTokens.join(' ')] : [];

  return { canonical, variants };
}

/** Apakah kata ini bagian nama produk yang tidak boleh dipotong sendiri. */
export function isAmbiguousProductWord(word: string): boolean {
  return AMBIGUOUS_PRODUCT_WORDS.has(word.toLowerCase());
}
