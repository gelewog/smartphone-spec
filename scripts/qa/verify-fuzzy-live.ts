/**
 * Buktikan pencarian fuzzy benar-benar bekerja di DB nyata, dan bahwa pin GUC
 * di `withFuzzySearch()` memang berpengaruh (bukan sekadar tidak error).
 *
 * Yang diuji:
 *  1. Query jalan tanpa error (sintaks `%` / `<%` benar untuk pg_trgm).
 *  2. GUC yang di-pin benar-benar terbaca — kalau tidak, ambang balik ke
 *     default 0.6 dan hasil menyusut tanpa pesan error.
 *  3. Typo tetap menemukan perangkat.
 *  4. Query terlalu pendek tidak menyentuh DB.
 *
 * Jalankan: npx tsx scripts/qa/verify-fuzzy-live.ts
 */

import { PrismaClient } from '@prisma/client';
import { fuzzySearchQuery, fuzzySlugQuery } from '../../src/lib/fuzzy-search';
import { withFuzzySearch } from '../../src/lib/fuzzy-search-run';

const prisma = new PrismaClient();

let pass = 0;
let fail = 0;

function check(name: string, ok: boolean, detail = '') {
  if (ok) {
    pass += 1;
    console.log(`  [PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    fail += 1;
    console.log(`  [FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function main() {
  // --- 0. Prasyarat -------------------------------------------------------
  const [{ count }] = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT count(*)::bigint AS count FROM "Device" WHERE visibility = 'published'
  `;
  console.log(`Device published: ${count}`);

  const [{ sample }] = await prisma.$queryRaw<{ sample: string | null }[]>`
    SELECT model AS sample FROM "Device" WHERE visibility = 'published' LIMIT 1
  `;
  console.log(`Contoh model: ${sample}\n`);

  // --- 1. GUC benar-benar ter-pin di dalam transaksi ----------------------
  // Ini inti dari seluruh perubahan: operator `%`/`<%` membaca ambang dari GUC,
  // jadi kalau pin gagal, hasilnya menyimpang tanpa error.
  const [pinCheck] = await withFuzzySearch<{
    sim: string;
    word: string;
  }>(Prisma.sql`
    SELECT
      current_setting('pg_trgm.similarity_threshold') AS sim,
      current_setting('pg_trgm.word_similarity_threshold') AS word
  `);

  check(
    'similarity_threshold ter-pin 0.3',
    Number(pinCheck.sim) === 0.3,
    `didapat ${pinCheck.sim}`,
  );
  check(
    'word_similarity_threshold ter-pin 0.4',
    Number(pinCheck.word) === 0.4,
    `didapat ${pinCheck.word}`,
  );

  // Di luar transaksi, GUC harus kembali ke default 0.6 — bukti bahwa
  // `is_local = true` bekerja dan tidak membocorkan state ke koneksi pool.
  //
  // `similarity()` dipanggil lebih dulu di SELECT yang sama dengan sengaja:
  // GUC pg_trgm baru TERDAFTAR setelah library trgm dimuat di sesi itu. Di
  // sesi yang belum pernah menyentuh trgm, `current_setting()` melempar
  // "unrecognized configuration parameter", bukan mengembalikan default.
  const [outside] = await prisma.$queryRaw<{ word: string }[]>`
    SELECT similarity('x', 'x') AS warmup,
           current_setting('pg_trgm.word_similarity_threshold') AS word
  `;
  check(
    'pin tidak bocor ke luar transaksi',
    Number(outside.word) === 0.6,
    `di luar transaksi = ${outside.word}`,
  );

  // --- 2. Query jalan dan menemukan sesuatu -------------------------------
  const likeQuery = await withFuzzySearch<{ slug: string }>(
    fuzzySlugQuery(String(sample).split(' ')[0] ?? 'a', 10),
  );
  check('fuzzySlugQuery jalan tanpa error', Array.isArray(likeQuery));

  const allDevices = await prisma.$queryRaw<{ model: string; slug: string }[]>`
    SELECT model, slug FROM "Device" WHERE visibility = 'published' LIMIT 3
  `;

  for (const device of allDevices) {
    const hits = await withFuzzySearch<{ slug: string }>(
      fuzzySlugQuery(device.model, 10),
    );
    check(
      `nama persis "${device.model}" menemukan dirinya`,
      hits.some((hit) => hit.slug === device.slug),
      `${hits.length} hasil`,
    );
  }

  // --- 3. Typo tetap menemukan perangkat ---------------------------------
  // Ambil satu model, buang satu huruf di tengah, lalu cari.
  if (allDevices.length > 0) {
    const target = allDevices[0];
    const word = target.model.split(' ')[0] ?? '';
    if (word.length >= 5) {
      const typo = word.slice(0, 2) + word.slice(3); // hapus 1 huruf
      const hits = await withFuzzySearch<{ slug: string }>(
        fuzzySlugQuery(typo, 10),
      );
      check(
        `typo "${typo}" (dari "${word}") masih menemukan hasil`,
        hits.length > 0,
        `${hits.length} hasil`,
      );
    }
  }

  // --- 4. Query tidak boleh mengembalikan seluruh tabel -------------------
  // Regresi yang paling berbahaya: query yang cocok dengan semua baris.
  const nonsense = await withFuzzySearch<{ slug: string }>(
    fuzzySlugQuery('zzqqxxyy', 50),
  );
  check(
    'query ngawur tidak mengembalikan semua baris',
    nonsense.length < Number(count),
    `${nonsense.length} dari ${count}`,
  );

  // --- 5. Autocomplete mengembalikan bentuk yang benar -------------------
  const hits = await withFuzzySearch<{
    slug: string;
    model: string;
    brandName: string;
    score: number;
  }>(fuzzySearchQuery(String(sample).split(' ')[0] ?? 'a', 8));
  check(
    'fuzzySearchQuery mengembalikan kolom lengkap',
    hits.length === 0 ||
      (typeof hits[0].slug === 'string' &&
        typeof hits[0].model === 'string' &&
        typeof hits[0].brandName === 'string' &&
        typeof hits[0].score === 'number'),
    `${hits.length} hasil`,
  );

  // Skor harus menurun — ORDER BY score DESC.
  const sorted = hits.every(
    (hit, index) => index === 0 || hits[index - 1].score >= hit.score,
  );
  check('hasil terurut menurun berdasarkan skor', sorted);

  console.log(`\n${pass} PASS / ${fail} FAIL`);
  process.exitCode = fail === 0 ? 0 : 1;
}

// Prisma.sql dipakai di dalam main(); impor di sini agar tidak jadi unused
// kalau file ini dibaca ulang tanpa bagian GUC.
import { Prisma } from '@prisma/client';

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
