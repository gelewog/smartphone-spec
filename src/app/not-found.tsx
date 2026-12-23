import Link from 'next/link';
import styles from './not-found.module.css';

export default function NotFound() {
  return (
    <div className={styles.wrap}>
      <h1 className={styles.code}>404</h1>
      <p className={styles.text}>Halaman tidak ditemukan.</p>
      <Link href="/" className={styles.link}>
        Kembali ke beranda
      </Link>
    </div>
  );
}