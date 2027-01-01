/**
 * Cek ringkas isi DB produksi lokal (bukan bagian suite).
 *   npx tsx scripts/qa/db-summary.ts
 *
 * Gunanya: sebelum menandai task selesai, pastikan jumlah baris nyata sesuai
 * asumsi (mis. `Article` = 0 sebelum Task 11 diisi, `Device` = 60 hasil scrape).
 */
import { prisma } from '../../src/lib/prisma';

async function main() {
  const [devices, published, draft, archived, brands, articles, reviews, fx] =
    await Promise.all([
      prisma.device.count(),
      prisma.device.count({ where: { visibility: 'published' } }),
      prisma.device.count({ where: { visibility: 'draft' } }),
      prisma.device.count({ where: { visibility: 'archived' } }),
      prisma.brand.count(),
      prisma.article.count(),
      prisma.review.count(),
      prisma.fxRate.count(),
    ]);

  const publishedArticles = await prisma.article.count({
    where: { status: 'published', publishedAt: { not: null } },
  });

  console.log(`Device   : ${devices} (published ${published} / draft ${draft} / archived ${archived})`);
  console.log(`Brand    : ${brands}`);
  console.log(`Article  : ${articles} (publik ${publishedArticles})`);
  console.log(`Review   : ${reviews}`);
  console.log(`FxRate   : ${fx}`);
}

main().finally(() => prisma.$disconnect());
