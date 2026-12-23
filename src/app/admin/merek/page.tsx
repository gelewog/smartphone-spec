import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import AdminGate from '../AdminGate';
import styles from '../admin.module.css';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Merek' };

export default async function BrandsPage() {
  const brands = await prisma.brand.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { devices: true } } },
  });

  return (
    <AdminGate>
      <div className={styles.page}>
        <div className={styles.pageHead}>
          <div>
            <h1 className={styles.pageTitle}>Merek</h1>
            <p className={styles.pageSub}>
              {brands.length} merek terdaftar. Merek dibuat otomatis dari data
              perangkat.
            </p>
          </div>
          <div className={styles.pageActions}>
            <Link href="/admin/new" className={styles.btnPrimary}>
              + Tambah perangkat
            </Link>
          </div>
        </div>

        <div className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Daftar merek</h2>
            <span className={styles.panelCount}>{brands.length} merek</span>
          </div>
          {brands.length === 0 ? (
            <div className={styles.empty}>
              <h2 className={styles.emptyTitle}>Belum ada merek</h2>
              <p className={styles.emptyText}>
                Merek akan muncul otomatis setelah ada perangkat yang ditambahkan.
              </p>
            </div>
          ) : (
            <div className={styles.brandGrid}>
              {brands.map((b) => (
                <Link
                  key={b.id}
                  href={`/katalog?brand=${encodeURIComponent(b.name)}`}
                  className={styles.brandCard}
                >
                  <span className={styles.brandInitial} aria-hidden="true">
                    {b.name.charAt(0).toUpperCase()}
                  </span>
                  <span className={styles.brandMeta}>
                    <span className={styles.brandTitle}>{b.name}</span>
                    <span className={styles.brandCount}>
                      {b._count.devices} perangkat
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminGate>
  );
}
