/**
 * Hapus artikel/kategori hasil uji QA.
 *
 * Yang dihapus HANYA baris dengan pola slug uji yang jelas — bukan "semua yang
 * terlihat seperti uji". Artikel editorial asli (kalau nanti ada) tidak boleh
 * ikut terhapus karena pola yang terlalu longgar.
 *
 * Pemakaian:
 *   node scripts/qa/cleanup-test-data.ts            # dry-run, hanya melaporkan
 *   node scripts/qa/cleanup-test-data.ts --apply    # benar-benar menghapus
 *
 * Catatan lingkungan: jalankan lewat `scripts/qa/npm.sh` supaya DATABASE_URL
 * warisan shell tidak menimpa .env proyek.
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const apply = process.argv.includes('--apply');

/** Awalan slug yang HANYA dibuat oleh skrip QA/e2e/probe. */
const TEST_PREFIXES = [
  'e2e-artikel',
  'e2e-berita',
  'e2e-kategori',
  'probe-',
  'probe-cycle',
  'probe-cache',
  'probe-nocache',
  'probe-cached404',
  'qa-verifikasi',
];

async function main() {
  const articles = await prisma.article.findMany({
    select: { id: true, slug: true, status: true, category: true },
    orderBy: { updatedAt: 'desc' },
  });

  const testArticles = articles.filter((row) =>
    TEST_PREFIXES.some((prefix) => row.slug.startsWith(prefix)),
  );

  const categories = await prisma.category.findMany({
    select: { slug: true, name: true },
  });
  const testCategories = categories.filter((row) =>
    TEST_PREFIXES.some((prefix) => row.slug.startsWith(prefix)),
  );

  console.log(`Total artikel di DB: ${articles.length}`);
  console.log(`Artikel uji yang akan dihapus: ${testArticles.length}`);
  for (const row of testArticles) {
    console.log(`  - ${row.slug}  [${row.status}, ${row.category}]`);
  }

  console.log(`\nTotal kategori di DB: ${categories.length}`);
  console.log(`Kategori uji yang akan dihapus: ${testCategories.length}`);
  for (const row of testCategories) {
    console.log(`  - ${row.slug}  (${row.name})`);
  }

  const kept = articles.filter((row) => !testArticles.includes(row));
  if (kept.length > 0) {
    console.log(`\nDIPERTAHANKAN (bukan data uji): ${kept.length}`);
    for (const row of kept) {
      console.log(`  * ${row.slug}  [${row.status}, ${row.category}]`);
    }
  }

  if (!apply) {
    console.log('\n(dry-run) tambahkan --apply untuk menghapus.');
    return;
  }

  if (testArticles.length > 0) {
    const result = await prisma.article.deleteMany({
      where: { id: { in: testArticles.map((row) => row.id) } },
    });
    console.log(`\nTerhapus: ${result.count} artikel uji.`);
  }
  if (testCategories.length > 0) {
    const result = await prisma.category.deleteMany({
      where: { slug: { in: testCategories.map((row) => row.slug) } },
    });
    console.log(`Terhapus: ${result.count} kategori uji.`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
