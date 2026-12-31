'use client';

import { useState, type ReactNode } from 'react';
import styles from './VariantTabs.module.css';

export interface VariantTab {
  /** Slug varian (draft — tidak punya URL publik sendiri). */
  slug: string;
  /** Label tombol, mis. "APAC · 64 GB". */
  label: string;
  /** Kode model pabrik, mis. "25128RN17A" — ditampilkan kecil di tombol. */
  code?: string | null;
  /** Isi panel: spesifikasi varian ini, dirender server. */
  content: ReactNode;
}

/**
 * Pemilih varian (storage × wilayah) di halaman INDUK.
 *
 * Kenapa client component: semua varian `draft` → tidak punya URL publik, jadi
 * tidak bisa ditautkan lewat `<Link>`. Yang dipilih di sini hanya panel yang
 * ditampilkan; URL tetap satu (halaman induk), konten tidak terduplikasi di
 * indeks.
 *
 * `content` dikirim sebagai ReactNode hasil render server — jadi markup
 * spesifikasi tetap satu sumber (`buildSpecCategories`), bukan ditulis ulang
 * di sisi klien. Panel yang tidak aktif diberi atribut `hidden` (bukan
 * dilepas dari DOM) agar pembaca layar dan Ctrl+F tetap konsisten saat
 * berpindah varian.
 */
export default function VariantTabs({
  tabs,
  initialSlug,
}: {
  tabs: VariantTab[];
  /** Slug varian awal; default tab pertama. */
  initialSlug?: string;
}) {
  const [active, setActive] = useState(
    () => tabs.find((t) => t.slug === initialSlug)?.slug ?? tabs[0]?.slug ?? '',
  );

  if (tabs.length === 0) return null;

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <p className={styles.title}>Pilih varian</p>
        <p className={styles.hint}>
          {tabs.length} varian tersedia — spesifikasi di bawah mengikuti varian
          yang dipilih.
        </p>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Varian perangkat">
        {tabs.map((t) => {
          const isActive = t.slug === active;
          return (
            <button
              key={t.slug}
              type="button"
              role="tab"
              id={`varian-tab-${t.slug}`}
              aria-selected={isActive}
              aria-controls={`varian-panel-${t.slug}`}
              className={`${styles.tab} ${isActive ? styles.tabActive : ''}`}
              onClick={() => setActive(t.slug)}
            >
              <span className={styles.tabLabel}>{t.label}</span>
              {t.code ? <span className={styles.tabCode}>{t.code}</span> : null}
            </button>
          );
        })}
      </div>

      {tabs.map((t) => (
        <div
          key={t.slug}
          role="tabpanel"
          id={`varian-panel-${t.slug}`}
          aria-labelledby={`varian-tab-${t.slug}`}
          hidden={t.slug !== active}
          className={styles.panel}
        >
          {t.content}
        </div>
      ))}
    </div>
  );
}
