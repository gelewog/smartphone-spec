import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ARTICLE_CATEGORIES,
  categoryLabel,
  isArticleCategory,
  listPublicArticles,
} from '@/lib/article';
import { absoluteUrl } from '@/lib/site-url';
import ArticleList from '../../ArticleList';
import styles from '../../page.module.css';

export const revalidate = 3600;

/**
 * Hanya kategori yang dikenal yang dibangun. Kategori lain → 404, bukan
 * halaman kosong: halaman kategori tanpa isi tidak layak diindeks dan
 * mengundang crawl budget terbuang.
 */
export function generateStaticParams() {
  return ARTICLE_CATEGORIES.map((kategori) => ({ kategori }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ kategori: string }>;
}): Promise<Metadata> {
  const { kategori } = await params;
  if (!isArticleCategory(kategori)) return { title: 'Kategori tidak ditemukan' };

  const label = categoryLabel(kategori);
  return {
    title: `Artikel ${label}`,
    description: `Kumpulan artikel kategori ${label.toLowerCase()} dari redaksi SmartSpec.`,
    alternates: { canonical: `/artikel/kategori/${kategori}` },
    openGraph: {
      type: 'website',
      title: `Artikel ${label} — SmartSpec`,
      url: absoluteUrl(`/artikel/kategori/${kategori}`),
    },
  };
}

export default async function ArtikelKategoriPage({
  params,
}: {
  params: Promise<{ kategori: string }>;
}) {
  const { kategori } = await params;
  if (!isArticleCategory(kategori)) notFound();

  const articles = await listPublicArticles({ category: kategori, take: 60 });
  const label = categoryLabel(kategori);

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link href="/artikel">Artikel</Link>
          <span aria-hidden="true">/</span>
          <span>{label}</span>
        </nav>

        <header className={styles.head}>
          <p className="eyebrow">Kategori</p>
          <h1 className={styles.title}>{label}</h1>
          <p className={styles.lead}>
            {articles.length > 0
              ? `${articles.length} artikel dalam kategori ${label.toLowerCase()}.`
              : `Belum ada artikel dalam kategori ${label.toLowerCase()}.`}
          </p>
        </header>

        <ArticleList articles={articles} />

        <div className={styles.actions}>
          <Link href="/artikel" className={styles.ghostBtn}>
            Semua artikel
          </Link>
        </div>
      </div>
    </div>
  );
}
