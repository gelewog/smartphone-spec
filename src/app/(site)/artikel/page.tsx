import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ARTICLE_CATEGORIES,
  categoryLabel,
  countPublicArticles,
  listPublicArticles,
} from '@/lib/article';
import { absoluteUrl } from '@/lib/site-url';
import ArticleList from './ArticleList';
import styles from './page.module.css';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Artikel',
  description:
    'Berita, rumor, panduan, dan ulasan smartphone dari redaksi SmartSpec — ditulis berdasarkan data spesifikasi yang terverifikasi.',
  alternates: {
    canonical: '/artikel',
    types: { 'application/rss+xml': '/feed.xml' },
  },
  openGraph: {
    type: 'website',
    title: 'Artikel — SmartSpec',
    description:
      'Berita, rumor, panduan, dan ulasan smartphone dari redaksi SmartSpec.',
    url: absoluteUrl('/artikel'),
  },
};

export default async function ArtikelIndexPage() {
  const [articles, counts] = await Promise.all([
    listPublicArticles({ take: 60 }),
    Promise.all(ARTICLE_CATEGORIES.map(async (category) => ({
      category,
      count: await countPublicArticles(category),
    }))),
  ]);

  // Kategori tanpa artikel tidak ditampilkan: tautan ke halaman kosong
  // memperburuk kualitas indeks, dan pengunjung menganggapnya rusak.
  const availableCategories = counts.filter((entry) => entry.count > 0);

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.head}>
          <p className="eyebrow">Redaksi</p>
          <h1 className={styles.title}>Artikel</h1>
          <p className={styles.lead}>
            Berita, rumor, panduan, dan ulasan yang kami tulis sendiri — setiap
            klaim spesifikasi bisa ditelusuri ke halaman perangkatnya.
          </p>
        </header>

        {availableCategories.length > 0 ? (
          <nav className={styles.filters} aria-label="Kategori artikel">
            <Link href="/artikel" className={`${styles.chip} ${styles.chipActive}`}>
              Semua
            </Link>
            {availableCategories.map(({ category, count }) => (
              <Link
                key={category}
                href={`/artikel/kategori/${category}`}
                className={styles.chip}
              >
                {categoryLabel(category)}
                <span className={styles.chipCount}>{count}</span>
              </Link>
            ))}
          </nav>
        ) : null}

        <ArticleList articles={articles} />
      </div>
    </div>
  );
}
