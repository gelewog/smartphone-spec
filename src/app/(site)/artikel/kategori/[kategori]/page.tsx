import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listPublicArticles } from '@/lib/article';
import {
  listCategoryLabels,
  listCategorySlugsWithArticles,
  resolveCategoryLabel,
} from '@/lib/category';
import { absoluteUrl } from '@/lib/site-url';
import ArticleList from '../../ArticleList';
import styles from '../../page.module.css';

export const dynamic = 'force-dynamic';

/**
 * Halaman kategori juga dibaca per request, bukan ISR.
 *
 * Alasannya sama dengan `/artikel/[slug]`: `notFound()` untuk slug kategori
 * yang belum dikenal ikut masuk route cache. Tanpa `force-dynamic`, membuat
 * kategori baru di `/admin/kategori` lalu langsung membukanya akan tetap 404
 * sampai TTL habis — kegagalan yang terlihat seperti tombol simpan tidak
 * bekerja, padahal barisnya sudah ada di DB.
 *
 * `generateStaticParams` ikut dihapus karena prerender hanya berguna untuk
 * halaman yang isinya tidak berubah; daftar kategori justru dikelola admin
 * saat runtime.
 */

/**
 * Slug kategori ini layak punya halaman?
 *
 * Sama dengan `generateStaticParams`: terdaftar di tabel `Category` ATAU
 * dipakai artikel publik. Slug lain → 404, bukan halaman kosong — halaman
 * kategori tanpa isi tidak layak diindeks.
 */
async function isKnownKategori(kategori: string): Promise<boolean> {
  const slugs = await listCategorySlugsWithArticles();
  return slugs.includes(kategori);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ kategori: string }>;
}): Promise<Metadata> {
  const { kategori } = await params;
  if (!(await isKnownKategori(kategori))) {
    return { title: 'Kategori tidak ditemukan' };
  }

  const labels = await listCategoryLabels();
  const label = resolveCategoryLabel(kategori, labels);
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
  if (!(await isKnownKategori(kategori))) notFound();

  const [articles, labels] = await Promise.all([
    listPublicArticles({ category: kategori, take: 60 }),
    listCategoryLabels(),
  ]);
  const label = resolveCategoryLabel(kategori, labels);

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

        <ArticleList articles={articles} labels={labels} />

        <div className={styles.actions}>
          <Link href="/artikel" className={styles.ghostBtn}>
            Semua artikel
          </Link>
        </div>
      </div>
    </div>
  );
}
