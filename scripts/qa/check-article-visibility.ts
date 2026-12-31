/**
 * Smoke test integrasi: helper artikel terhadap DB sungguhan.
 * Bukan bagian dari suite (butuh DATABASE_URL Postgres), dijalankan manual:
 *   npx tsx scripts/qa/check-article-visibility.ts
 *
 * Yang dibuktikan: draft & archived TIDAK muncul di daftar/slug/sitemap,
 * meskipun punya `publishedAt`. Ini satu-satunya cara memverifikasi
 * `PUBLIC_ARTICLE_WHERE` benar-benar diterjemahkan Prisma seperti yang
 * diasumsikan unit test.
 */
import { prisma } from '../../src/lib/prisma';
import {
  articleLastModified,
  countPublicArticles,
  findPublicArticle,
  listPublicArticleSlugs,
  listPublicArticles,
} from '../../src/lib/article';

const PREFIX = '__qa_visibility_';

async function main() {
  await prisma.article.deleteMany({ where: { slug: { startsWith: PREFIX } } });

  const publishedAt = new Date('2026-12-30T02:00:00Z');
  await prisma.article.createMany({
    data: [
      {
        slug: `${PREFIX}published`,
        title: 'QA Artikel Terbit',
        excerpt: 'Terbit.',
        body: 'Isi.',
        category: 'news',
        author: 'QA',
        status: 'published',
        publishedAt,
      },
      {
        slug: `${PREFIX}draft_with_date`,
        title: 'QA Draft Dengan Tanggal',
        excerpt: 'Draft.',
        body: 'Isi.',
        category: 'news',
        author: 'QA',
        status: 'draft',
        publishedAt,
      },
      {
        slug: `${PREFIX}draft_no_date`,
        title: 'QA Draft Tanpa Tanggal',
        excerpt: 'Draft.',
        body: 'Isi.',
        category: 'news',
        author: 'QA',
        status: 'draft',
      },
      {
        slug: `${PREFIX}archived`,
        title: 'QA Arsip',
        excerpt: 'Arsip.',
        body: 'Isi.',
        category: 'news',
        author: 'QA',
        status: 'archived',
        publishedAt,
      },
    ],
  });

  const failures: string[] = [];

  const cards = (await listPublicArticles()).filter((row) => row.slug.startsWith(PREFIX));
  if (cards.length !== 1) failures.push(`listPublicArticles: harap 1, dapat ${cards.length}`);
  if (cards[0]?.slug !== `${PREFIX}published`) {
    failures.push(`listPublicArticles: slug salah -> ${cards[0]?.slug}`);
  }
  if (cards[0] && 'status' in cards[0]) {
    failures.push('listPublicArticles: kolom status bocor ke hasil');
  }

  const slugs = (await listPublicArticleSlugs()).filter((slug) => slug.startsWith(PREFIX));
  if (slugs.length !== 1 || slugs[0] !== `${PREFIX}published`) {
    failures.push(`listPublicArticleSlugs bocor: ${JSON.stringify(slugs)}`);
  }

  const count = await countPublicArticles('news');
  const countAll = await prisma.article.count();
  if (count > countAll) failures.push(`countPublicArticles (${count}) > total (${countAll})`);

  const draft = await findPublicArticle(`${PREFIX}draft_with_date`);
  if (draft !== null) failures.push('findPublicArticle membocorkan draft bertanggal');

  const archived = await findPublicArticle(`${PREFIX}archived`);
  if (archived !== null) failures.push('findPublicArticle membocorkan arsip');

  const ok = await findPublicArticle(`${PREFIX}published`);
  if (!ok) failures.push('findPublicArticle tidak menemukan artikel terbit');

  const lastMod = await articleLastModified();
  if (!(lastMod instanceof Date)) failures.push('articleLastModified bukan Date');

  await prisma.article.deleteMany({ where: { slug: { startsWith: PREFIX } } });

  if (failures.length) {
    console.error('GAGAL');
    for (const line of failures) console.error(` - ${line}`);
    process.exit(1);
  }
  console.log('OK — draft & arsip tersaring, artikel terbit terlihat.');
}

main()
  .catch(async (error) => {
    console.error(error);
    await prisma.article.deleteMany({ where: { slug: { startsWith: PREFIX } } }).catch(() => {});
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
