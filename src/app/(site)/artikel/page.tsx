import type { Metadata } from 'next';
import Link from 'next/link';
import { listPublicArticles, PUBLIC_ARTICLE_WHERE } from '@/lib/article';
import { listCategoriesWithCounts, listCategoryLabels } from '@/lib/category';
import { absoluteUrl } from '@/lib/site-url';
import ArticleList from './ArticleList';
import styles from './page.module.css';

/**
 * Halaman indeks dibaca per request, bukan ISR.
 *
 * Dengan `revalidate = 3600` halaman ini disimpan sebagai HTML statis hasil
 * build. `revalidatePath('/artikel')` dari server action memang memurnikannya,
 * tetapi hanya saat aksi itu dijalankan — artikel yang diterbitkan lewat jalur
 * lain (seed, impor, skrip) tetap tidak muncul sampai TTL habis, dan saat
 * diukur langsung entri statis itu masih menyajikan daftar lama. Halaman ini
 * hanya membaca satu query kecil, jadi membacanya per request jauh lebih murah
 * daripada menampilkan daftar yang salah.
 */
export const dynamic = 'force-dynamic';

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
  // Daftar kategori dibaca dari tabel `Category` (dikelola di /admin/kategori),
  // bukan konstanta bawaan — kategori yang ditambahkan admin langsung muncul
  // sebagai chip filter di sini. Hitungannya memakai `where` publik supaya draf
  // tidak ikut terhitung.
  const [articles, categories, labels] = await Promise.all([
    listPublicArticles({ take: 60 }),
    listCategoriesWithCounts(PUBLIC_ARTICLE_WHERE),
    listCategoryLabels(),
  ]);

  // Kategori tanpa artikel tidak ditampilkan: tautan ke halaman kosong
  // memperburuk kualitas indeks, dan pengunjung menganggapnya rusak.
  const availableCategories = categories.filter((entry) => entry.articleCount > 0);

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
            {availableCategories.map((entry) => (
              <Link
                key={entry.slug}
                href={`/artikel/kategori/${entry.slug}`}
                className={styles.chip}
              >
                {entry.name}
                <span className={styles.chipCount}>{entry.articleCount}</span>
              </Link>
            ))}
          </nav>
        ) : null}

        <ArticleList articles={articles} labels={labels} />
      </div>
    </div>
  );
}
