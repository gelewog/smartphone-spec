import Link from 'next/link';
import styles from './page.module.css';

export const metadata = { title: 'Tentang' };

const FEATURES = [
  'Katalog dengan filter server-side: harga, RAM, storage, layar, baterai, 5G, NFC.',
  'Paginasi 12 perangkat per halaman dengan filter yang tetap terbawa.',
  'Halaman detail spesifikasi lengkap dalam 7 kategori.',
  'Perbandingan sisi-by-sisi hingga 3 perangkat, selisih disorot otomatis.',
  'Export hasil perbandingan ke JSON atau CSV.',
  'Admin CMS untuk mengelola perangkat dan gambar.',
  'Responsif dari 320px dan mengikuti WCAG 2.1 AA.',
  'Progressive Web App — katalog tetap terbaca saat offline.',
];

export default function TentangPage() {
  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.head}>
          <p className="eyebrow">Tentang</p>
          <h1 className={styles.title}>Spesifikasi yang bisa dibandingkan</h1>
          <p className={styles.lead}>
            SmartSpec adalah database spesifikasi smartphone yang mengutamakan
            kecepatan, data terstruktur, dan pengalaman mobile-first. Tanpa iklan
            berlebihan — data adalah protagonisnya.
          </p>
        </header>

        <div className={styles.body}>
          <p>
            Setiap perangkat dipecah ke dalam tujuh kategori: Layar (Display),
            Platform, Memori, Kamera, Baterai, Konektivitas (Comms), dan Bodi.
            Semua nilai tersimpan terstruktur, sehingga bisa difilter dan
            dibandingkan — bukan sekadar dibaca.
          </p>
          <p>
            Untuk memilih di antara beberapa kandidat, buka alat perbandingan:
            pilih hingga 3 perangkat, lihat baris yang berbeda disorot otomatis,
            lalu ekspor hasilnya ke JSON atau CSV untuk diolah lebih lanjut.
          </p>
        </div>

        <h2 className={styles.subTitle}>Fitur</h2>
        <ul className={styles.list}>
          {FEATURES.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>

        <div className={styles.actions}>
          <Link href="/katalog" className={styles.primaryBtn}>
            Jelajahi katalog
          </Link>
          <Link href="/banding" className={styles.ghostBtn}>
            Coba perbandingan
          </Link>
        </div>

        <div className={styles.note}>
          <p>
            Data seed bersifat demonstratif dan tidak dimaksudkan sebagai acuan
            harga resmi. Harga mengikuti rupiah pada saat data dimasukkan.
          </p>
        </div>
      </div>
    </div>
  );
}
