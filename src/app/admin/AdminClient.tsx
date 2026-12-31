'use client';
import Link from 'next/link';
import styles from './admin.module.css';
import DeviceList, { type DeviceRow } from './DeviceList';
import { logoutAction } from './actions';

export default function AdminClient({
  devices,
  brands,
  fxAsOf,
  fxStaleCount,
}: {
  devices: DeviceRow[];
  brands: { id: string; name: string }[];
  /** Tanggal kurs tertua yang dipakai, `YYYY-MM-DD`; `null` = belum ada kurs. */
  fxAsOf?: string | null;
  fxStaleCount?: number;
}) {
  void brands; // disimpan untuk pengembangan filter berikutnya
  const hasFx = Boolean(fxAsOf);
  return (
    <div className={styles.page}>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>Admin CMS</h1>
          <p className={styles.pageSub}>
            {devices.length} perangkat terdaftar.
            {' · '}
            {/* Kurs yang tidak ada/basi membuat hint konversi hilang; admin
                perlu tahu itu keadaan sistem, bukan bug di perangkatnya. */}
            <span className={hasFx ? undefined : styles.priceStale}>
              {hasFx
                ? `Kurs ${fxAsOf}${fxStaleCount ? ` (${fxStaleCount} basi)` : ''}`
                : 'Kurs belum tersedia — harga Rupiah diisi manual'}
            </span>
          </p>
        </div>
        <div className={styles.pageActions}>
          <Link href="/admin/new" className={styles.btnPrimary}>
            + Tambah perangkat
          </Link>
          <form action={logoutAction}>
            <button type="submit" className={styles.btnGhost}>
              Keluar
            </button>
          </form>
        </div>
      </div>

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>Daftar perangkat</h2>
          <span className={styles.panelCount}>{devices.length} item</span>
        </div>
        <DeviceList devices={devices} />
      </div>
    </div>
  );
}
