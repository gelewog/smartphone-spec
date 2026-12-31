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

/**
 * Kata intensitas yang HANYA bermakna bila menempel pada "Edition".
 *
 * "Top", "Premium", "Standard" bukan nama produk: tidak ada orang mencari
 * "Poco C71 4G Top". Tapi `SPEC_TAIL_MARKERS` memotong mulai kata "edition",
 * sehingga "Top" tertinggal di canonical dan menghasilkan "Poco C71 4G Top" —
 * setengah nama, setengah edisi.
 *
 * Sengaja TIDAK memuat pro/max/ultra/mini/lite/plus: "Redmi Note 13 Pro
 * Edition" adalah edisi dari "Redmi Note 13 Pro", jadi "Pro" harus bertahan.
 */
const EDITION_INTENSIFIERS = new Set([
  'top',
  'premium',
  'standard',
  'basic',
  'special',
  'limited',
  // Kata edisi yang muncul di data nyata tapi dulu lolos ke nama kanonik:
  // "Mi 15 5G Diamond Limited Edition" → "Mi 15 5G Diamond",
  // "Mi Mix Flip 2 5G Customized Edition" → "…5G Customized".
  // Keduanya bukan nama produk; tanpa ini satu model terpecah jadi beberapa
  // grup varian yang masing-masing jadi halaman publik sendiri.
  'diamond',
  'customized',
  'customised',
  'satellite',
  // "Dual Satellite Edition": setelah "Satellite" dibuang, "Dual" menggantung.
  'dual',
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

/**
 * Penanda varian operator/pasar yang menempel di EKOR nama dan bukan bagian
 * nama produk. Berbeda dari `REGION_WORDS` (kata wilayah seperti "EU", "IN"):
 * ini kode carrier. "Galaxy Z Fold7 5G UW" adalah varian US, bukan produk
 * berbeda dari "Galaxy Z Fold7 5G".
 */
const TRAILING_VARIANT_MARKERS = new Set(['uw']);

/** Ukuran storage/RAM: "128GB", "8+256GB", "6GB". */
const STORAGE_RE = /^\d+\+?\d*gb$/i;

/** Kode model pabrik: "25028RN03Y", "2602BRNA4I", "SM-S928B". */
const FACTORY_CODE_RE = /^[a-z0-9]{6,}$/i;

/**
 * Apakah isi tanda kurung adalah nama kode pabrik, bukan bagian nama produk.
 *
 * Kenapa tidak semua tanda kurung boleh dibuang: "Phone (2)" dan "Phone (2a)"
 * adalah dua produk Nothing yang BERBEDA, dan "iPhone SE (2022)" memakai tahun
 * sebagai pembeda generasi. Backfill sebelumnya membuang seluruh tanda kurung,
 * sehingga ketiganya runtuh menjadi "Phone" dan "iPhone SE" — tabrakan yang
 * tidak bisa dipulihkan lagi dari data setelah tersimpan.
 *
 * Nama kode pabrik di dataset ini selalu dua kata atau lebih
 * ("Xiaomi Serenity", "HTC Rosella", "HTC Blue Angel"). Tahun 4 digit dan
 * nomor versi pendek ("2", "2a") dipertahankan.
 */
function isCodeName(content: string): boolean {
  const t = content.trim();
  if (!t) return false;
  if (/^\d{4}$/.test(t)) return false;
  if (/^[a-z0-9+]{1,3}$/i.test(t)) return false;
  return t.split(/\s+/).length >= 2;
}

/** Buang HANYA nama kode dalam tanda kurung; pertahankan tahun/versi. */
function stripParenthetical(value: string): string {
  return value
    .replace(/\(([^)]*)\)/g, (whole, inner: string) =>
      isCodeName(inner) ? ' ' : whole,
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Apakah string ini punya kata yang bisa dicari orang (>= 2 huruf).
 *
 * "12", "P505", dan "e400" tidak punya. Canonical seperti itu tidak cocok
 * dengan query apa pun dan menghasilkan URL seperti /hp/12.
 */
function hasMeaningfulWord(value: string): boolean {
  return value.split(/\s+/).some((w) => /[a-z]{2,}/i.test(w));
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
    //
    // `hasMeaningfulWord` juga wajib: tanpa itu, "Asus P505" menjadi "P505"
    // dan "Toshiba e400" menjadi "e400" — nama yang tidak dicari siapa pun.
    if (rest && hasMeaningfulWord(rest)) base = rest;
  }

  // 2b. Buang kode pabrik yang menempel di DEPAN nama.
  //
  //     Data Samsung menyimpan kode SKU sebelum nama produk:
  //       "SM-F966B/DS Galaxy Z Fold7 5G Global …" → "Galaxy Z Fold7 5G"
  //       "SM-F966U Galaxy Z Fold7 5G UW …"        → "Galaxy Z Fold7 5G"
  //       "SM-F9660 Galaxy Z Fold7 5G …"           → "Galaxy Z Fold7 5G"
  //
  //     Tanpa ini ketiga SKU itu punya canonicalName berbeda, membentuk tiga
  //     grup varian terpisah, dan masing-masing menjadi halaman publik sendiri
  //     (tiga URL duplikat di mata mesin pencari). Kode pabrik tidak pernah
  //     dicari orang; yang dicari "Galaxy Z Fold7".
  base = stripLeadingFactoryCode(base);

  const tokens = base.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { canonical: raw, variants: [] };

  // 3. Datasheet gabungan: "iPAQ H3830 / H3835 / H3840 / H3850" adalah SATU
  //    halaman berisi beberapa model. Nama yang dicari orang adalah model
  //    pertama; sisanya varian, bukan bagian nama.
  //
  //    Tanpa pemotongan ini, canonical-nya menjadi rangkaian lima kata yang
  //    tidak pernah diketik siapa pun ke kolom pencarian.
  const slash = tokens.findIndex((t) => t === '/');
  let cut = slash > 0 ? slash : tokens.length;
  let sawTailMarker = slash > 0;

  // 4. Cari indeks token pertama yang menandai awal ekor spesifikasi.
  for (let i = 0; i < cut; i++) {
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

  // 3b. Tarik balik kata intensitas edisi yang menggantung tepat sebelum `cut`.
  //
  //     "Poco C71 4G Top Edition" dipotong mulai "Edition", menyisakan "Top" di
  //     ekor canonical. Padahal "Top" di sini hanya keterangan edisi, bukan nama
  //     produk — hasilnya "Poco C71 4G Top", setengah nama setengah edisi.
  //
  //     Dilakukan SEBELUM pemangkasan wilayah (langkah 4) agar urutan
  //     "… Top Edition IN" tetap terbaca utuh.
  while (cut > 1) {
    const prev = tokens[cut - 1].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (EDITION_INTENSIFIERS.has(prev) && sawTailMarker) {
      cut -= 1;
      continue;
    }
    break;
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
    if (REGION_WORDS.has(last) || TRAILING_VARIANT_MARKERS.has(last)) {
      cut -= 1;
      continue;
    }
    break;
  }

  const canonicalTokens = tokens.slice(0, cut);
  const variantTokens = tokens.slice(cut);

  let canonical = canonicalTokens.join(' ').trim() || base.trim() || raw;

  // 5. Jaring pengaman terakhir: canonical yang isinya hanya angka atau kode
  //    pendek tidak bisa dicari, dan menghasilkan URL seperti /hp/12.
  //
  //    Nyata di DB: brand "OnePlus" dengan model "12". Model tidak diawali
  //    merek, jadi tidak ada yang terbuang — hasilnya murni "12". Dalam kasus
  //    itu merek WAJIB dikembalikan: "OnePlus 12" dicari orang, "12" tidak.
  if (!hasMeaningfulWord(canonical)) {
    const withBrand = `${brandName.trim()} ${canonical}`.trim();
    if (withBrand) canonical = withBrand;
  }

  const variants = variantTokens.length > 0 ? [variantTokens.join(' ')] : [];

  return { canonical, variants };
}

/**
 * Buang kode pabrik yang menempel di AWAL nama model.
 *
 * Data Samsung menaruh kode SKU sebelum nama produk:
 *   "SM-F966B/DS Galaxy Z Fold7 5G …"  -> "Galaxy Z Fold7 5G"
 *   "SM-F966U Galaxy Z Fold7 5G UW …"  -> "Galaxy Z Fold7 5G"
 *   "SM-F9660 Galaxy Z Fold7 5G …"     -> "Galaxy Z Fold7 5G"
 *
 * Tanpa ini tiap SKU membentuk grup varian sendiri dan menjadi halaman
 * publik terpisah — tiga URL untuk satu produk. Kode pabrik tidak pernah
 * diketik orang ke kolom pencarian.
 *
 * Pengaman: hanya token PERTAMA, hanya bentuk `XXX-1234` (huruf, strip,
 * alfanumerik, garis miring opsional), dan hanya bila masih ada nama produk
 * sesudahnya yang punya kata bermakna. "Galaxy Z Fold7" tidak cocok pola,
 * jadi aman.
 */
function stripLeadingFactoryCode(value: string): string {
  const parts = value.split(/\s+/);
  const lead = parts[0];
  if (!lead || parts.length < 2) return value;
  const FACTORY_PREFIX = /^[A-Z]{1,3}-[A-Z0-9]+(\/[A-Z0-9]+)?$/i;
  if (!FACTORY_PREFIX.test(lead)) return value;
  const rest = parts.slice(1).join(' ').trim();
  return rest && hasMeaningfulWord(rest) ? rest : value;
}

/** Apakah kata ini bagian nama produk yang tidak boleh dipotong sendiri. */
export function isAmbiguousProductWord(word: string): boolean {
  return AMBIGUOUS_PRODUCT_WORDS.has(word.toLowerCase());
}
