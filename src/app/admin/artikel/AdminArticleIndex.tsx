import Link from 'next/link';
import styles from '../admin.module.css';
import ArticleList from './ArticleList';
import { countArticlesByStatus, loadArticleRows } from './data';

/**
 * Halaman indeks artikel di admin — dipakai `/admin/artikel` (semua kategori)
 * dan `/admin/berita` (hanya kategori `news`).
 *
 * Keduanya berbagi komponen ini supaya judul, banner pesan, dan filter tidak
 * bisa berbeda diam-diam antara dua halaman yang sebenarnya mengelola tabel
 * yang sama. Perbedaannya hanya parameter yang dikirim pemanggil halaman.
 */

export const ARTICLE_BANNERS: Record<string, { tone: 'ok' | 'err'; text: string }> = {
  created: { tone: 'ok', text: 'Artikel dibuat.' },
  saved: { tone: 'ok', text: 'Perubahan artikel disimpan.' },
  published: { tone: 'ok', text: 'Artikel diterbitkan.' },
  unpublished: { tone: 'ok', text: 'Artikel dikembalikan menjadi draf.' },
  deleted: { tone: 'ok', text: 'Artikel dihapus permanen.' },
  missing: { tone: 'err', text: 'Permintaan tidak lengkap — id artikel kosong.' },
  notfound: { tone: 'err', text: 'Artikel tidak ditemukan — mungkin sudah dihapus.' },
  badstatus: {
    tone: 'err',
    text: 'Perubahan status ditolak. Artikel terarsip harus diterbitkan lewat form edit.',
  },
};

export type AdminArticleIndexProps = {
  /** Kembali ke halaman ini setelah aksi (`/admin/artikel` atau `/admin/berita`). */
  returnTo: string;
  title: string;
  /** Slug kategori yang dibatasi (mis. `news` untuk `/admin/berita`). */
  category?: string;
  /** Kode `?ok=` / `?err=` dari action. */
  status?: { ok?: string; err?: string };
  /** Teks pengantar di bawah judul. */
  description?: string;
};

export default async function AdminArticleIndex({
  returnTo,
  title,
  category,
  status,
  description,
}: AdminArticleIndexProps) {
  const [rows, counts] = await Promise.all([
    loadArticleRows(category ? { category } : {}),
    countArticlesByStatus(),
  ]);

  const code = status?.err ?? status?.ok;
  const banner = code ? ARTICLE_BANNERS[code] : undefined;

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const draft = counts.draft ?? 0;
  const published = counts.published ?? 0;

  return (
    <div className={styles.page}>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>{title}</h1>
          <p className={styles.pageSub}>
            {description ??
              (category
                ? `${rows.length} artikel di kategori ini dari ${total} artikel. `
                : `${total} artikel — ${published} terbit, ${draft} draf. `)}
            <code>/artikel</code> hanya menampilkan artikel berstatus terbit yang
            punya tanggal terbit.
          </p>
        </div>
        <div className={styles.pageActions}>
          <Link
            href={
              `/admin/artikel/new?dari=${encodeURIComponent(returnTo)}` +
              (category ? `&kategori=${encodeURIComponent(category)}` : '')
            }
            className={styles.btnPrimary}
          >
            + Tulis artikel
          </Link>
        </div>
      </div>

      {banner ? (
        <p
          className={styles.banner}
          role={banner.tone === 'err' ? 'alert' : 'status'}
          style={
            banner.tone === 'err'
              ? {
                  borderColor: 'var(--danger)',
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                }
              : undefined
          }
        >
          {banner.text}
        </p>
      ) : null}

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>Daftar artikel</h2>
          <span className={styles.panelCount}>{rows.length} artikel</span>
        </div>
        <ArticleList rows={rows} returnTo={returnTo} newCategory={category} />
      </div>
    </div>
  );
}
