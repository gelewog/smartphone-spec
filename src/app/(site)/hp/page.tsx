import type { Metadata } from 'next';
import Link from 'next/link';
import { getFacetCounts } from '@/lib/facet-data';
import { absoluteUrl } from '@/lib/site-url';
import styles from './page.module.css';

/**
 * Indeks panduan `/hp` (ROADMAP §6.2 + §6.3).
 *
 * Halaman ini bukan facet — ia hub yang menautkan kedelapan facet. Tanpa hub,
 * facet hanya bisa ditemukan lewat sitemap dan tautan "terkait" antar facet,
 * yang berarti kedalaman crawl 3 dari beranda dan tidak ada halaman yang
 * mengumpulkan otoritas untuk klaster ini.
 *
 * Jumlah per facet dihitung dari data nyata (`getFacetCounts`), bukan angka
 * yang ditulis tangan — angka tangan akan basi pada import berikutnya.
 */
export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Panduan HP — Pilih Berdasarkan Kebutuhan',
  description:
    'Panduan memilih HP berdasarkan kebutuhan: 5G, NFC, RAM 8 GB, storage 256 GB, baterai 6000 mAh, kamera terbaik, gaming, dan layar besar. Daftar perangkat dengan spesifikasi terverifikasi.',
  alternates: { canonical: absoluteUrl('/hp') },
  openGraph: {
    type: 'website',
    title: 'Panduan HP — SmartSpec',
    description:
      'Delapan panduan berbasis kebutuhan, masing-masing berisi daftar perangkat dengan spesifikasi terverifikasi.',
    url: absoluteUrl('/hp'),
  },
};

export default async function FacetIndexPage() {
  const counts = await getFacetCounts();
  const total = counts.reduce((sum, entry) => sum + entry.count, 0);

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Beranda', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Panduan HP', item: absoluteUrl('/hp') },
    ],
  };

  return (
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <ol>
            <li>
              <Link href="/">Beranda</Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">Panduan HP</li>
          </ol>
        </nav>

        <header className={styles.head}>
          <p className={styles.eyebrow}>Panduan berdasarkan kebutuhan</p>
          <h1 className={styles.title}>Panduan memilih HP</h1>
          <p className={styles.lede}>
            Kebanyakan orang tidak mencari &ldquo;HP tipe X&rdquo; — mereka
            mencari HP yang punya NFC, RAM cukup untuk gaming, atau baterai yang
            tahan seharian. Delapan panduan di bawah ini menyaring database
            berdasarkan kriteria yang bisa diperiksa, bukan berdasarkan label
            pemasaran.
          </p>
          <div className={styles.metaRow}>
            <span className={`${styles.pill} ${styles.pillStrong}`}>
              {counts.length} panduan
            </span>
            <span className={styles.pill}>
              {counts.reduce((max, e) => Math.max(max, e.count), 0)} perangkat
              terbanyak dalam satu panduan
            </span>
            <span className={styles.pill}>
              Setiap panduan punya kriteria &amp; FAQ
            </span>
          </div>
        </header>

        <div className={styles.prose}>
          <p>
            Setiap panduan dibangun dari predikat yang sama yang dipakai
            filternya — jadi kalimat &ldquo;RAM minimal 8 GB&rdquo; di halaman
            dan perangkat yang muncul di daftar tidak mungkin berbeda. Tidak ada
            perangkat yang dimasukkan manual untuk mengisi halaman; kalau
            kriterianya belum terpenuhi siapa pun, halamannya mengatakan itu
            apa adanya.
          </p>
          <p>
            Panduan disusun untuk kebutuhan yang paling sering menyeleksi
            pilihan secara nyata: konektivitas (5G, NFC), kapasitas (RAM,
            storage, baterai), dan penggunaan (kamera, gaming, ukuran layar).
            Panduan berbasis harga belum dibangun karena kolom harga belum
            terisi — halaman &ldquo;HP di bawah 3 juta&rdquo; tanpa data harga
            hanya bisa diisi tebakan.
          </p>
        </div>

        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>Semua panduan</h2>
          <p className={styles.sectionNote}>{total} entri lintas panduan</p>
        </div>

        <ul className={styles.indexGrid}>
          {counts.map(({ facet, count }) => (
            <li key={facet.slug}>
              <Link href={`/hp/${facet.slug}`} className={styles.indexCard}>
                <span className={styles.indexCardTitle}>{facet.heading}</span>
                <span className={styles.indexCardDesc}>{facet.description}</span>
                <span className={styles.indexCardCount}>
                  {count > 0
                    ? `${count} perangkat`
                    : 'Belum ada perangkat yang memenuhi kriteria'}
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <footer className={styles.footer}>
          <span>
            Data diperbarui otomatis dari database perangkat terverifikasi.
          </span>
          <Link href="/katalog" className={styles.footerLink}>
            Jelajahi seluruh katalog →
          </Link>
        </footer>
      </div>
    </div>
  );
}
