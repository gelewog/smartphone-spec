'use client';

import { useState } from 'react';
import styles from './DeviceGallery.module.css';

/**
 * Gallery perangkat: gambar utama besar + deretan thumbnail.
 *
 * Semua gambar berasal dari /uploads (hasil scraping yang disimpan lokal),
 * jadi tidak ada hotlink ke phonedb.net.
 */
export default function DeviceGallery({
  images,
  alt,
  fallbackLetter,
}: {
  images: string[];
  alt: string;
  fallbackLetter: string;
}) {
  const [active, setActive] = useState(0);

  if (images.length === 0) {
    return (
      <div className={styles.media} aria-hidden="true">
        <div className={styles.placeholder}>{fallbackLetter}</div>
      </div>
    );
  }

  const current = images[Math.min(active, images.length - 1)];

  return (
    <div className={styles.gallery}>
      <div className={styles.media}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={current} alt={alt} width={640} height={640} />
      </div>

      {images.length > 1 && (
        <ul className={styles.thumbs} aria-label={`Galeri ${alt}`}>
          {images.map((src, i) => (
            <li key={src}>
              <button
                type="button"
                className={`${styles.thumb} ${i === active ? styles.thumbActive : ''}`}
                onClick={() => setActive(i)}
                aria-label={`Gambar ${i + 1} dari ${images.length}`}
                aria-current={i === active}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" width={80} height={80} loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
