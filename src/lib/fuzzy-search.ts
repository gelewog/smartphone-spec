import { Prisma } from '@prisma/client';
import {
  brandMatchPredicate,
  deviceMatchPredicate,
  fuzzyScore,
} from '@/lib/fuzzy-search-sql';

export {
  FUZZY_GUC_PIN,
  SIMILARITY_THRESHOLD,
  WORD_SIMILARITY_THRESHOLD,
  type FuzzyHit,
} from '@/lib/fuzzy-search-sql';

/**
 * Pencarian fuzzy untuk autocomplete dan katalog (Fase 1 §5.4).
 *
 * Kenapa file ini ada, bukan langsung `contains` di route: pencarian lama gagal
 * total untuk typo yang paling wajar ("ipone 16" → nol hasil). Postgres sudah
 * punya `pg_trgm`, dan `similarity('ipone 16','iPhone 16') = 0.58`, jadi
 * trigramnya sudah tersedia — yang kurang hanya pemakaiannya.
 *
 * Dua lapis, sengaja:
 *  1. `ILIKE %token%` — cepat, tepat, untuk yang ejaannya benar.
 *  2. operator trigram (`%`, `<%`) — menangkap typo dan urutan kata yang beda.
 *
 * Hasilnya digabung dan diperingkat, bukan dipilih salah satu: substring saja
 * tidak tahan typo, similarity saja membuang hasil yang persis.
 */

/** Di bawah panjang ini, pencarian hanya menghasilkan noise. */
export const MIN_QUERY_LENGTH = 2;

/** Token lebih pendek dari ini menghasilkan trigram sampah. */
const MIN_TOKEN_LENGTH = 2;

/**
 * Pecah query menjadi token yang layak dicari.
 *
 * Per-kata, bukan utuh: "ipone 16" sebagai satu string punya trigram yang
 * didominasi "ipone", sedangkan sebagai dua token kata "16" tetap cocok persis
 * dan hanya "ipone" yang perlu ditoleransi.
 */
export function fuzzyTokens(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= MIN_TOKEN_LENGTH);
}

/**
 * LOLOSKAN wildcard LIKE.
 *
 * Tanpa ini, query `%` menjadi pola `%%%` yang cocok dengan SELURUH tabel —
 * pengguna mengetik satu karakter dan mendapat "semua smartphone yang ada".
 * Backslash di-escape lebih dulu supaya escape untuk `%`/`_` tidak ikut
 * ter-escape ulang.
 */
export function escapeLike(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_');
}

/** Bentuk `where` Prisma untuk pencarian substring (lapis 1). */
export interface FuzzyWhere {
  OR: Record<string, unknown>[];
}

/**
 * Bangun `where` Prisma untuk pencarian substring.
 *
 * Mengembalikan `null` bila query terlalu pendek — pemanggil tidak boleh
 * menyentuh database sama sekali dalam kasus itu.
 *
 * ATURAN YANG TIDAK BOLEH DILANGGAR: setiap cabang `OR` wajib memakai token
 * query. Cabang yang tidak memakainya bukan filter, melainkan tautologi — ia
 * cocok dengan semua baris dan membuat query apa pun mengembalikan hasil acak
 * yang tampak wajar. Ini pernah terjadi (`canonicalName: { not: null }`
 * disisipkan sebagai "fuzzy match"), dan tidak terlihat dari UI.
 */
export function buildFuzzyWhere(query: string): FuzzyWhere | null {
  const trimmed = query.trim();
  if (trimmed.length < MIN_QUERY_LENGTH) return null;

  const tokens = fuzzyTokens(trimmed);
  if (tokens.length === 0) return null;

  const OR: Record<string, unknown>[] = [];

  for (const token of tokens) {
    const like = escapeLike(token);
    OR.push(
      { model: { contains: like, mode: 'insensitive' } },
      { slug: { contains: like, mode: 'insensitive' } },
      // Varian regional menyimpan nama panjang di `model`; nama pendeknya
      // ada di sini, jadi tanpa cabang ini "redmi a5" tidak menemukan
      // "Xiaomi Redmi A5 4G Premium Edition IN".
      { canonicalName: { contains: like, mode: 'insensitive' } },
      { brand: { name: { contains: like, mode: 'insensitive' } } },
    );
  }

  return { OR };
}

/**
 * Query pencarian gabungan (substring + trigram) sebagai `Prisma.Sql`.
 *
 * Memakai tagged template `Prisma.sql`, jadi setiap nilai pengguna masuk
 * sebagai parameter terikat ($1, $2, ...) — tidak pernah dirangkai ke teks SQL.
 * Ini bukan gaya penulisan: `$queryRawUnsafe` dengan interpolasi string adalah
 * cara SQL injection masuk, dan satu-satunya alasan aman di sini adalah SQL-nya
 * konstanta. Dengan `Prisma.sql`, keamanannya tidak bergantung pada disiplin
 * orang berikutnya yang mengedit file ini.
 *
 * Peringkat: substring yang cocok persis tetap menang (skor trigram tinggi),
 * lalu tahun, lalu nama — supaya "xiaomi" menampilkan produk terbaru dulu.
 *
 * WAJIB dijalankan lewat `withFuzzySearch()` (lihat fuzzy-search-run.ts), bukan
 * `prisma.$queryRaw` langsung: operator `%` dan `<%` membaca ambangnya dari GUC
 * sesi, dan tanpa pin hasilnya diam-diam menyimpang.
 */
export function fuzzySearchQuery(query: string, limit: number): Prisma.Sql {
  const normalized = query.trim().toLowerCase();
  const pattern = likePattern(normalized);
  const score = fuzzyScore(normalized);
  const deviceMatch = deviceMatchPredicate(normalized, pattern);
  const brandMatch = brandMatchPredicate(normalized, pattern);

  // Dua cabang, satu per tabel (lihat kepala fuzzy-search-sql.ts): cabang yang
  // mencampur `d.*` dan `b.name` dalam satu `OR` tidak akan pernah memakai index.
  return Prisma.sql`
    WITH hit AS (
      SELECT d.id AS device_id
      FROM "Device" d JOIN "Brand" b ON b.id = d."brandId"
      WHERE d.visibility = 'published' AND ${deviceMatch}
      UNION
      SELECT d.id
      FROM "Brand" b JOIN "Device" d ON d."brandId" = b.id
      WHERE d.visibility = 'published' AND ${brandMatch}
    )
    SELECT
      d.slug,
      d.model,
      d.canonical_name AS "canonicalName",
      d."imageUrl",
      b.name AS "brandName",
      ${score} AS score
    FROM hit
    JOIN "Device" d ON d.id = hit.device_id
    JOIN "Brand" b ON b.id = d."brandId"
    ORDER BY score DESC, d.year DESC, d.model ASC
    LIMIT ${limit}
  `;
}

/** Pola LIKE untuk query, sudah di-escape. */
export function likePattern(query: string): string {
  return `%${escapeLike(query.trim().toLowerCase())}%`;
}

/**
 * Query yang mengembalikan SLUG device yang cocok (substring + trigram).
 *
 * Dipakai katalog, bukan autocomplete. Katalog butuh `where` Prisma biasa
 * supaya paginasi, hitung total, dan facet filter tetap jalan — sesuatu yang
 * tidak bisa dilakukan kalau seluruh query-nya raw SQL. Jadi di sini hanya
 * daftar slug yang diambil dari trigram, lalu Prisma yang menyusun sisanya.
 *
 * Konsekuensinya urutan relevansi tidak dipakai di katalog; itu disengaja —
 * katalog punya pilihan sort sendiri (terbaru, harga, dst) dan pilihan
 * pengguna harus menang.
 *
 * Sama seperti `fuzzySearchQuery`, ini wajib dijalankan lewat
 * `withFuzzySearch()`.
 */
export function fuzzySlugQuery(query: string, limit: number): Prisma.Sql {
  const normalized = query.trim().toLowerCase();
  const pattern = likePattern(normalized);
  const score = fuzzyScore(normalized);
  const deviceMatch = deviceMatchPredicate(normalized, pattern);
  const brandMatch = brandMatchPredicate(normalized, pattern);

  return Prisma.sql`
    WITH hit AS (
      SELECT d.id AS device_id
      FROM "Device" d JOIN "Brand" b ON b.id = d."brandId"
      WHERE d.visibility = 'published' AND ${deviceMatch}
      UNION
      SELECT d.id
      FROM "Brand" b JOIN "Device" d ON d."brandId" = b.id
      WHERE d.visibility = 'published' AND ${brandMatch}
    )
    SELECT d.slug
    FROM hit
    JOIN "Device" d ON d.id = hit.device_id
    JOIN "Brand" b ON b.id = d."brandId"
    ORDER BY ${score} DESC, d.year DESC, d.model ASC
    LIMIT ${limit}
  `;
}
