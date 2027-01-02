import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { FUZZY_GUC_PIN, type FuzzyHit } from '@/lib/fuzzy-search-sql';

/**
 * Jalankan query fuzzy dengan ambang trigram yang sudah di-pin.
 *
 * KENAPA HARUS LEWAT SINI, BUKAN `prisma.$queryRaw` LANGSUNG
 * ---------------------------------------------------------
 * Predikat pencarian memakai operator `%` (similarity) dan `<%`
 * (word_similarity) supaya bisa memakai index GIN trigram. Operator itu
 * membaca ambangnya dari GUC sesi, BUKAN dari argumen query:
 *
 *     col %  q   →  similarity(col, q) >= pg_trgm.similarity_threshold
 *     q <% col   →  word_similarity(q, col) >= pg_trgm.word_similarity_threshold
 *
 * Default Postgres untuk `word_similarity_threshold` adalah 0.6, sedangkan
 * pencarian ini butuh 0.4. Tanpa pin, hasilnya tidak error — hanya diam-diam
 * kehilangan baris yang seharusnya muncul: `ipaq` menemukan 17 dari 22,
 * `mylo` menemukan 0 dari 6. Persis jenis bug yang tidak akan terlihat sampai
 * ada pengguna mengeluh "kok tidak ketemu".
 *
 * KENAPA TRANSAKSI
 * ----------------
 * `set_config(..., true)` (argumen ketiga `true` = `is_local`) hanya berlaku
 * sampai transaksi berakhir. Di luar transaksi ia berlaku untuk SATU perintah
 * itu saja lalu hilang, jadi pin-nya tidak berpengaruh apa-apa. `$transaction`
 * dengan array menjalankan semua perintah di satu transaksi yang sama, berurutan
 * — itulah yang membuat pin tetap hidup sampai query terakhir.
 *
 * Efek sampingnya: ambang ini tidak bocor ke koneksi lain di pool, karena
 * `is_local` otomatis dibatalkan saat commit.
 */
export async function withFuzzySearch<T>(
  query: Prisma.Sql,
): Promise<T[]> {
  const statements = [...FUZZY_GUC_PIN, query];
  const results = await prisma.$transaction(
    statements.map((statement) => prisma.$queryRaw<T>(statement)),
  );
  return results[results.length - 1] as T[];
}

/** Varian bertipe untuk autocomplete. */
export function findFuzzyDevices(
  query: Prisma.Sql,
): Promise<FuzzyHit[]> {
  return withFuzzySearch<FuzzyHit>(query);
}

/** Varian bertipe untuk katalog (hanya slug yang diambil). */
export function findFuzzySlugs(
  query: Prisma.Sql,
): Promise<{ slug: string }[]> {
  return withFuzzySearch<{ slug: string }>(query);
}
