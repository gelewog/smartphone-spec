'use client';
import Link from 'next/link';
import styles from './admin.module.css';
import DeviceList, { type DeviceRow } from './DeviceList';
import { logoutAction } from './actions';

export default function AdminClient({
  devices,
  brands,
}: {
  devices: DeviceRow[];
  brands: { id: string; name: string }[];
}) {
  void brands; // disimpan untuk pengembangan filter berikutnya
  return (
    <div className={styles.page}>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>Admin CMS</h1>
          <p className={styles.pageSub}>
            {devices.length} perangkat terdaftar.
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
