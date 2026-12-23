import type { Metadata } from 'next';
import Link from 'next/link';
import {
  SearchIcon,
  CatalogIcon,
  DisplayIcon,
  CompareIcon,
  HeartIcon,
  StorageIcon,
} from '@/components/icons';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Panduan',
  description:
    'Cara menggunakan SmartSpec: mencari perangkat, memfilter katalog, membandingkan spesifikasi, dan menyimpan favorit.',
  alternates: { canonical: '/panduan' },
};

const STEPS = [
  {
    title: '1. Cari perangkat',
    Icon: SearchIcon,
    body: 'Gunakan kolom pencarian di header (atau tekan tombol "/" di desktop) untuk mencari berdasarkan nama merek atau model. Hasil langsung tampil di katalog.',
  },
  {
    title: '2. Filter katalog',
    Icon: CatalogIcon,
    body: 'Di halaman Katalog, saring berdasarkan RAM, storage, ukuran layar, kapasitas baterai, status rilis, serta dukungan 5G dan NFC. Filter yang aktif tampil sebagai chip yang bisa dihapus satu per satu.',
  },
  {
    title: '3. Baca spesifikasi',
    Icon: DisplayIcon,
    body: 'Buka halaman perangkat untuk melihat spesifikasi lengkap dalam tujuh kategori: Layar, Platform, Memori, Kamera, Baterai, Konektivitas, dan Bodi — lengkap dengan galeri gambar.',
  },
  {
    title: '4. Bandingkan',
    Icon: CompareIcon,
    body: 'Dari halaman perangkat, tekan "Bandingkan perangkat ini" untuk memasukkannya ke alat perbandingan. Pilih hingga 3 perangkat; baris yang berbeda disorot otomatis. Hasil bisa diekspor ke JSON atau CSV.',
  },
  {
    title: '5. Simpan favorit',
    Icon: HeartIcon,
    body: 'Tekan tombol "Favorit" di halaman perangkat untuk menyimpannya. Daftar favorit tersimpan di perangkat Anda (localStorage) — tanpa akun — dan bisa dibuka kapan saja dari menu Favorit.',
  },
  {
    title: '6. Pakai datanya',
    Icon: StorageIcon,
    body: 'Butuh data mentah untuk riset atau integrasi? Semua perangkat tersedia sebagai JSON lewat API publik — lihat halaman Dokumentasi API.',
  },
];

export default function PanduanPage() {
  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.head}>
          <p className="eyebrow">Bantuan</p>
          <h1 className={styles.title}>Panduan penggunaan</h1>
          <p className={styles.lead}>
            Enam langkah dari pencarian sampai pemakaian data — SmartSpec
            dirancang supaya alurnya bisa dihafal dalam sekali pakai.
          </p>
        </header>

        <ol className={styles.steps}>
          {STEPS.map(({ title, body, Icon }) => (
            <li key={title} className={styles.step}>
              <h2 className={styles.stepTitle}>
                <Icon size={15} className={styles.stepIcon} />
                {title}
              </h2>
              <p className={styles.stepBody}>{body}</p>
            </li>
          ))}
        </ol>

        <div className={styles.note}>
          <p>
            Pertanyaan atau data yang kurang? Halaman{' '}
            <Link href="/tentang">Tentang</Link> menjelaskan sumber dan batasan
            data; untuk akses data terstruktur, cek{' '}
            <Link href="/dokumentasi">Dokumentasi API</Link>.
          </p>
        </div>

        <div className={styles.actions}>
          <Link href="/katalog" className={styles.primaryBtn}>
            Mulai dari katalog
          </Link>
          <Link href="/banding" className={styles.ghostBtn}>
            Langsung bandingkan
          </Link>
        </div>
      </div>
    </div>
  );
}
