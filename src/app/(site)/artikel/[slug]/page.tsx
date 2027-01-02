import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  buildArticleBreadcrumbJsonLd,
  buildArticleJsonLd,
  findPublicArticle,
  formatArticleDate,
} from '@/lib/article';
import { listCategoryLabels, resolveCategoryLabel } from '@/lib/category';
import { resolveArticleHtml } from '@/lib/article-content';
import { absoluteUrl, SITE_URL } from '@/lib/site-url';
import { deviceFullName } from '@/lib/device-name';
import styles from '../page.module.css';

/**
 * Halaman detail artikel dibaca langsung dari DB pada setiap permintaan.
 *
 * Kenapa TIDAK memakai ISR (`revalidate = 3600`) seperti halaman lain:
 * `notFound()` ikut tersimpan ke route cache, sehingga satu kunjungan ke
 * `/artikel/<slug>` milik draf menempelkan 404 ke path itu. `revalidatePath`
 * di server action TIDAK menghapus entri 404 tersebut — hasil probe:
 *
 *   draf di-fetch      -> (404, x-nextjs-cache: MISS)
 *   terbit lalu fetch  -> (404, x-nextjs-cache: HIT)   ← 404 nyangkut
 *   slug baru (tanpa 404 sebelumnya) -> 200
 *
 * Akibatnya artikel yang baru diterbitkan tampak gagal terbit selama TTL
 * habis. Katalog perangkat memakai pola yang sama (query DB per request)
 * demi alasan serupa: isi editorial berubah lebih cepat daripada TTL.
 *
 * `generateStaticParams` sengaja DIHAPUS: ia hanya berguna untuk halaman
 * prerender, dan justru membuat slug yang belum ada saat build ikut
 * menghasilkan 404 statis.
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await findPublicArticle(slug);

  // Draft/archived TIDAK di-noindex, tetapi 404. `noindex` hanya berguna untuk
  // halaman yang memang harus bisa diakses; membiarkan draft 200 + noindex
  // berarti URL-nya tetap bisa dibagikan dan dibaca siapa pun yang menebak slug.
  if (!article) return { title: 'Artikel tidak ditemukan' };

  const url = absoluteUrl(`/artikel/${article.slug}`);
  return {
    title: article.title,
    description: article.excerpt,
    alternates: { canonical: `/artikel/${article.slug}` },
    openGraph: {
      type: 'article',
      title: `${article.title} — SmartSpec`,
      description: article.excerpt,
      url,
      publishedTime: article.publishedAt?.toISOString(),
      modifiedTime: article.updatedAt.toISOString(),
      authors: [article.author],
      ...(article.coverUrl ? { images: [article.coverUrl] } : {}),
    },
  };
}

/**
 * Render isi artikel.
 *
 * `body` kini Markdown (ditulis lewat editor kaya di admin), jadi isi dirender
 * oleh `resolveArticleHtml` — parser dengan allowlist tag tertutup, plus cache
 * `bodyHtml`/`bodyHash` di DB. Memakai `dangerouslySetInnerHTML` di sini AMAN
 * karena satu-satunya sumber HTML adalah `markdownToHtml` milik kita sendiri
 * (bukan input pengguna), dan jalur cache memverifikasi ulang hasilnya lewat
 * `isSafeArticleHtml` sebelum dipercaya.
 *
 * Bila `body` ternyata masih teks polos gaya lama (tanpa sintaks Markdown),
 * parser tetap menghasilkan paragraf yang sama seperti sebelumnya — artikel
 * lama tidak berubah tampilannya.
 */
function ArticleBody({
  body,
  bodyHtml,
  bodyHash,
}: {
  body: string;
  bodyHtml?: string | null;
  bodyHash?: string | null;
}) {
  const { html } = resolveArticleHtml({ body, bodyHtml, bodyHash });
  if (html === '') return null;

  return (
    <div
      className={styles.body_}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export default async function ArtikelDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await findPublicArticle(slug);
  if (!article) notFound();

  // Label kategori dibaca dari tabel `Category` supaya nama yang diubah admin
  // ikut tampil di breadcrumb, badge, dan tautan kategori. Artikel lama yang
  // slugnya sudah tidak punya baris tetap dapat label fallback.
  const labels = await listCategoryLabels();
  const categoryName = resolveCategoryLabel(article.category, labels);

  const articleJsonLd = buildArticleJsonLd({
    slug: article.slug,
    title: article.title,
    excerpt: article.excerpt,
    author: article.author,
    publishedAt: article.publishedAt,
    updatedAt: article.updatedAt,
    coverUrl: article.coverUrl,
    siteUrl: SITE_URL,
    siteName: 'SmartSpec',
  });

  const breadcrumbJsonLd = buildArticleBreadcrumbJsonLd({
    title: article.title,
    slug: article.slug,
    siteUrl: SITE_URL,
  });

  return (
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link href="/artikel">Artikel</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/artikel/kategori/${article.category}`}>
            {categoryName}
          </Link>
        </nav>

        <article>
          <header className={styles.head}>
            <p className={styles.articleMeta}>
              <Link
                href={`/artikel/kategori/${article.category}`}
                className={styles.category}
              >
                {categoryName}
              </Link>
              <time dateTime={article.publishedAt?.toISOString()}>
                {formatArticleDate(article.publishedAt)}
              </time>
              <span>Oleh {article.author}</span>
            </p>
            <h1 className={styles.articleTitle}>{article.title}</h1>
            <p className={styles.lead}>{article.excerpt}</p>
          </header>

          {article.coverUrl ? (
            <figure className={styles.articleCover}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={article.coverUrl} alt="" width="800" height="450" />
            </figure>
          ) : null}

          <ArticleBody
            body={article.body}
            bodyHtml={article.bodyHtml}
            bodyHash={article.bodyHash}
          />

          {article.device ? (
            <aside className={styles.deviceAside}>
              <p className={styles.deviceAsideLabel}>Perangkat terkait</p>
              <Link href={`/perangkat/${article.device.slug}`}>
                {deviceFullName({
                  brandName: article.device.brand.name,
                  model: article.device.model,
                  canonicalName: article.device.canonicalName,
                })}
              </Link>
            </aside>
          ) : null}
        </article>

        <footer className={styles.articleFooter}>
          <p>
            Terakhir diperbarui {formatArticleDate(article.updatedAt)}. Data
            spesifikasi pada artikel ini merujuk ke halaman perangkat yang
            bersangkutan.
          </p>
          <div className={styles.actions}>
            <Link href="/artikel" className={styles.ghostBtn}>
              Semua artikel
            </Link>
            <Link href={`/artikel/kategori/${article.category}`} className={styles.ghostBtn}>
              Kategori {categoryName}
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
