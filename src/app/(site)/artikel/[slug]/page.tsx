import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  buildArticleBreadcrumbJsonLd,
  buildArticleJsonLd,
  categoryLabel,
  findPublicArticle,
  formatArticleDate,
  listPublicArticleSlugs,
} from '@/lib/article';
import { absoluteUrl, SITE_URL } from '@/lib/site-url';
import { deviceFullName } from '@/lib/device-name';
import styles from '../page.module.css';

export const revalidate = 3600;

export async function generateStaticParams() {
  const slugs = await listPublicArticleSlugs();
  return slugs.map((slug) => ({ slug }));
}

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
 * `body` disimpan sebagai teks dengan pemisah baris kosong antar paragraf.
 * Sengaja TIDAK memakai `dangerouslySetInnerHTML`: artikel ditulis lewat
 * jalur editorial, tetapi menaruh HTML mentah dari DB ke halaman publik
 * adalah XSS yang menunggu waktu. Kalau nanti butuh format kaya (heading,
 * tautan internal), yang benar adalah parser Markdown terbatas di sini —
 * bukan membuka HTML mentah.
 */
function ArticleBody({ body }: { body: string }) {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <div className={styles.body_}>
      {paragraphs.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
    </div>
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
            {categoryLabel(article.category)}
          </Link>
        </nav>

        <article>
          <header className={styles.head}>
            <p className={styles.articleMeta}>
              <Link
                href={`/artikel/kategori/${article.category}`}
                className={styles.category}
              >
                {categoryLabel(article.category)}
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

          <ArticleBody body={article.body} />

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
              Kategori {categoryLabel(article.category)}
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
