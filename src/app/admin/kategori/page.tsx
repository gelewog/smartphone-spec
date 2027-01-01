import AdminGate from '../AdminGate';
import { listCategoriesWithCounts } from '@/lib/category';
import styles from '../admin.module.css';
import CategoryManager, { type CategoryView } from './CategoryManager';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Kategori artikel' };

/**
 * Kode hasil redirect dari action → pesan banner.
 *
 * Dipisah dari action supaya teksnya bisa diuji/dibaca di satu tempat, dan
 * supaya `?ok=` yang tidak dikenal tidak menampilkan banner kosong.
 */
const MESSAGES: Record<string, { tone: 'ok' | 'err'; text: string }> = {
  created: { tone: 'ok', text: 'Kategori ditambahkan.' },
  saved: { tone: 'ok', text: 'Perubahan kategori disimpan.' },
  deleted: { tone: 'ok', text: 'Kategori dihapus.' },
  missing: { tone: 'err', text: 'Permintaan tidak lengkap — id kategori kosong.' },
  notfound: { tone: 'err', text: 'Kategori tidak ditemukan — mungkin sudah dihapus.' },
  inuse: {
    tone: 'err',
    text: 'Kategori masih dipakai artikel. Pindahkan artikelnya dulu sebelum menghapus.',
  },
};

export default async function KategoriPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string; n?: string }>;
}) {
  const sp = await searchParams;
  // `n` = jumlah artikel yang terkena dampak (dipakai pada `ok=migrated` dan
  // `err=inuse`). Hanya angka yang mau ditampilkan.
  const n = Number(sp.n);
  const affected = Number.isFinite(n) && n > 0 ? n : null;

  const rows = await listCategoriesWithCounts();

  const views: CategoryView[] = rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    order: row.order,
    articleCount: row.articleCount,
  }));

  const code = sp.err ?? sp.ok;
  const message = code ? MESSAGES[code] : undefined;

  let banner: { tone: 'ok' | 'err'; text: string } | null = null;
  if (message) {
    banner = { ...message };
    if (code === 'inuse' && affected) {
      banner.text = `Kategori masih dipakai ${affected} artikel. Pindahkan artikelnya dulu sebelum menghapus.`;
    }
    if (code === 'migrated') {
      banner = {
        tone: 'ok',
        text: affected
          ? `Slug kategori diganti dan ${affected} artikel ikut dipindahkan.`
          : 'Slug kategori diganti. Belum ada artikel yang memakai slug lama.',
      };
    }
  }

  const totalArticles = views.reduce((sum, row) => sum + row.articleCount, 0);

  return (
    <AdminGate>
      <div className={styles.page}>
        <div className={styles.pageHead}>
          <div>
            <h1 className={styles.pageTitle}>Kategori artikel</h1>
            <p className={styles.pageSub}>
              {views.length} kategori. Kategori menentukan filter di{' '}
              <code>/artikel</code> dan URL <code>/artikel/kategori/&lt;slug&gt;</code>.
            </p>
          </div>
        </div>

        {banner ? (
          <p
            className={styles.banner}
            role={banner.tone === 'err' ? 'alert' : 'status'}
            // Banner error memakai warna danger, bukan aksen, supaya admin
            // tidak menduga penghapusan berhasil saat ditolak.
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

        <CategoryManager rows={views} />

        <p className={styles.pageSub} style={{ fontSize: 13 }}>
          {totalArticles} artikel tercatat di semua kategori (termasuk draf).
        </p>
      </div>
    </AdminGate>
  );
}
