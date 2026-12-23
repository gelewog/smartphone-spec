import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoIcon } from '@/components/icons';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Dokumentasi API',
  description:
    'API publik SmartSpec: ambil data perangkat smartphone dalam format JSON untuk integrasi dan riset.',
  alternates: { canonical: '/dokumentasi' },
};

const SNIPPET = `curl "https://<host-smartshop-anda>/api/devices?slugs=galaxy-s24,iphone-15"`;

const RESPONSE = `{
  "count": 2,
  "devices": [
    {
      "slug": "galaxy-s24",
      "brand": { "name": "Samsung", "slug": "samsung" },
      "model": "Galaxy S24",
      "year": 2024,
      "status": "released",
      "display": "6.2\"",
      "ram": "8 GB",
      "storage": "256 GB",
      "battery": "4000 mAh",
      "has5g": true,
      "nfc": true,
      "url": "/perangkat/galaxy-s24"
    }
  ]
}`;

const ENDPOINTS = [
  {
    method: 'GET',
    path: '/api/devices?slugs=<slug1,slug2,…>',
    desc: 'Ambil data perangkat berdasarkan slug. Maksimal 50 slug per permintaan, dipisah koma. Urutan tanggapan mengikuti urutan permintaan.',
  },
];

export default function DokumentasiPage() {
  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.head}>
          <p className="eyebrow">Pengembang</p>
          <h1 className={styles.title}>API publik</h1>
          <p className={styles.lead}>
            Data spesifikasi SmartSpec dapat diakses sebagai JSON — gratis,
            tanpa kunci API, untuk riset, integrasi, dan prototyping.
          </p>
        </header>

        <h2 className={styles.subTitle}>
          <InfoIcon size={14} className={styles.subTitleIcon} />
          Endpoint
        </h2>
        <ul className={styles.endpoints}>
          {ENDPOINTS.map((e) => (
            <li key={e.path} className={styles.endpoint}>
              <code className={styles.method}>{e.method}</code>
              <code className={styles.path}>{e.path}</code>
              <p>{e.desc}</p>
            </li>
          ))}
        </ul>

        <h2 className={styles.subTitle}>
          <InfoIcon size={14} className={styles.subTitleIcon} />
          Contoh permintaan
        </h2>
        <pre className={styles.code}>
          <code>{SNIPPET}</code>
        </pre>

        <h2 className={styles.subTitle}>
          <InfoIcon size={14} className={styles.subTitleIcon} />
          Bentuk tanggapan
        </h2>
        <pre className={styles.code}>
          <code>{RESPONSE}</code>
        </pre>

        <div className={styles.note}>
          <p>
            <strong>Catatan:</strong> API ini masih tahap awal (v1) — bentuk
            tanggapan dapat bertambah (field baru) tetapi field yang ada tidak
            akan dihapus tanpa pengumuman. Untuk kasus pemakaian berat, gunakan
            cache di sisi Anda; tanggapan di-cache 60 detik.
          </p>
        </div>

        <div className={styles.actions}>
          <Link href="/api/devices" className={styles.ghostBtn}>
            Lihat contoh respons langsung
          </Link>
          <Link href="/katalog" className={styles.primaryBtn}>
            Jelajahi katalog
          </Link>
        </div>
      </div>
    </div>
  );
}
