/**
 * Potongan SQL bersama untuk pencarian fuzzy (autocomplete + katalog).
 *
 * Kenapa bentuknya begini — ini hasil pengukuran, bukan selera.
 *
 * Versi lama menaruh SATU rantai `OR` besar di `WHERE` yang mencampur kolom
 * `d.*` dan `b.name` sekaligus:
 *
 *     WHERE (d.model ILIKE $1 OR ... OR b.name ILIKE $1
 *            OR similarity(d.model, $2) > 0.3 OR ...)
 *
 * Itu tidak bisa memakai index apa pun, dan sebabnya bukan `ILIKE`:
 *
 *  1. `similarity(col, q) > x` dan `word_similarity(q, col) > x` adalah fungsi
 *     skalar — planner harus mengevaluasinya per baris, jadi tidak pernah
 *     indexable. Yang indexable adalah OPERATOR-nya: `col % q`
 *     (similarity >= pg_trgm.similarity_threshold) dan `q <% col`
 *     (word_similarity >= pg_trgm.word_similarity_threshold).
 *  2. `COALESCE(col, '') ILIKE ...` membungkus kolom dalam ekspresi, sehingga
 *     tidak cocok dengan index `gin (col gin_trgm_ops)`. `COALESCE` di sini
 *     juga tidak pernah perlu: `NULL ILIKE apa pun` bernilai NULL, dan NULL
 *     sudah diperlakukan sebagai "tidak cocok" oleh `WHERE`.
 *  3. Yang paling menentukan: `OR` yang menyebut kolom dari DUA tabel
 *     (`d.*` dan `b.name`) baru bisa dievaluasi SETELAH join. Planner
 *     menaruhnya di `Join Filter`, dan tidak ada index yang bisa menolong.
 *
 * Jadi predikat dipisah per tabel: satu cabang hanya menyebut kolom `Device`,
 * satu cabang hanya menyebut kolom `Brand`. Masing-masing jadi BitmapOr atas
 * index GIN trigram, lalu hasilnya disatukan `UNION`. Ini bukan penyederhanaan
 * kosmetik — pada 50.000 baris ia mengubah 1,7–4,7 detik (dua seq scan penuh)
 * menjadi 0,25–0,9 detik dengan index GIN benar-benar dipakai.
 */

import { Prisma } from '@prisma/client';

/**
 * Ambang yang dipakai pencarian. Diekspor karena juga dipakai `buildFuzzyWhere`
 * dan test; nilainya harus sama dengan yang di-pin ke GUC di bawah.
 */
export const SIMILARITY_THRESHOLD = 0.3;
export const WORD_SIMILARITY_THRESHOLD = 0.4;

/**
 * Pin ambang trigram untuk transaksi yang sedang berjalan.
 *
 * KONSEKUENSI YANG DISENGAJA dari pemakaian operator: ambang `%` dan `<%`
 * dibaca dari GUC sesi, BUKAN dari argumen query. Jadi tanpa pin, `%` memakai
 * default 0.3 (kebetulan sama dengan `SIMILARITY_THRESHOLD`, jadi tidak
 * terlihat salah) tetapi `<%` memakai default 0.6 — dan 0.6 membuang hasil
 * yang seharusnya muncul: `ipaq` hanya menemukan 17 dari 22 baris, `mylo`
 * menemukan 0 dari 6.
 *
 * `set_config(name, value, true)` dipakai, bukan `SET LOCAL`, karena `SET`
 * tidak menerima parameter terikat ($1) sehingga nilainya harus dirangkai ke
 * teks SQL. Argumen ketiga `true` = berlaku sampai transaksi selesai — sama
 * dengan `SET LOCAL`, tapi tetap parameterized.
 *
 * WAJIB dijalankan di transaksi yang SAMA dengan query-nya; lihat
 * `withFuzzySearch()` di fuzzy-search.ts. Kalau dijalankan di luar transaksi,
 * `set_config(..., true)` hanya berlaku untuk satu perintah itu saja dan
 * langsung hilang — pin-nya diam-diam tidak berpengaruh.
 */
export const FUZZY_GUC_PIN: Prisma.Sql[] = [
  Prisma.sql`SELECT set_config('pg_trgm.similarity_threshold', ${String(
    SIMILARITY_THRESHOLD,
  )}, true)`,
  Prisma.sql`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(
    WORD_SIMILARITY_THRESHOLD,
  )}, true)`,
];

/**
 * Predikat cabang `Device`. Hanya menyebut kolom milik `Device` (dan parameter)
 * — itu syarat supaya BitmapOr atas index GIN bisa dibentuk.
 */
export function deviceMatchPredicate(
  normalized: string,
  pattern: string,
): Prisma.Sql {
  return Prisma.sql`(
    d.model ILIKE ${pattern}
    OR d.slug ILIKE ${pattern}
    OR d.canonical_name ILIKE ${pattern}
    OR d.model % ${normalized}
    OR d.canonical_name % ${normalized}
    OR d.slug % ${normalized}
    OR ${normalized} <% d.model
    OR ${normalized} <% d.canonical_name
    OR ${normalized} <% d.slug
  )`;
}

/**
 * Predikat cabang `Brand`. `b.name` satu-satunya kolom Brand yang dicari;
 * memisahkannya dari cabang Device itulah yang membuat BitmapOr jalan.
 */
export function brandMatchPredicate(
  normalized: string,
  pattern: string,
): Prisma.Sql {
  return Prisma.sql`(
    b.name ILIKE ${pattern}
    OR b.name % ${normalized}
    OR ${normalized} <% b.name
  )`;
}

/**
 * Skor relevansi. Tetap memakai fungsi (bukan operator) karena di sini kita
 * memang butuh NILAI, bukan seleksi — dan dievaluasi setelah baris tersaring,
 * jadi bukan sumber kelambatan. `COALESCE` aman di sini karena hasilnya hanya
 * dipakai untuk mengurutkan, tidak untuk mencari.
 */
export function fuzzyScore(normalized: string): Prisma.Sql {
  return Prisma.sql`GREATEST(
    similarity(d.model, ${normalized}),
    similarity(COALESCE(d.canonical_name, ''), ${normalized}),
    similarity(b.name, ${normalized}),
    word_similarity(${normalized}, d.model),
    word_similarity(${normalized}, COALESCE(d.canonical_name, '')),
    word_similarity(${normalized}, b.name)
  )`;
}

/** Satu baris hasil pencarian. */
export interface FuzzyHit {
  slug: string;
  model: string;
  canonicalName: string | null;
  imageUrl: string | null;
  brandName: string;
  score: number;
}
