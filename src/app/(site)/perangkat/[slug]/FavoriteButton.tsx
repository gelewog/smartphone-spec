'use client';

import { useEffect, useState } from 'react';
import {
  isFavorite,
  onFavoritesChange,
  toggleFavorite,
  FAVORITES_LIMIT,
} from '@/lib/favorites';
import { HeartIcon } from '@/components/icons';
import styles from './FavoriteButton.module.css';

/**
 * Tombol favorit di hero halaman detail perangkat.
 * State dibaca setelah mount (localStorage hanya tersedia di client).
 */
export default function FavoriteButton({ slug }: { slug: string }) {
  const [fav, setFav] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setFav(isFavorite(slug));
    setMounted(true);
    const off = onFavoritesChange((slugs) => setFav(slugs.includes(slug)));
    return off;
  }, [slug]);

  return (
    <button
      type="button"
      className={`${styles.btn} ${fav ? styles.active : ''}`}
      aria-pressed={fav}
      onClick={() => setFav(toggleFavorite(slug))}
      title={
        fav
          ? 'Hapus dari favorit'
          : `Tambahkan ke favorit (maks ${FAVORITES_LIMIT} perangkat)`
      }
    >
      <HeartIcon
        size={16}
        fill={fav ? 'currentColor' : 'none'}
      />
      {/* Teks tetap dirender supaya lebar tombol stabil (tidak lompat saat mount). */}
      <span aria-hidden={!mounted}>{mounted && fav ? 'Favorit ✓' : 'Favorit'}</span>
    </button>
  );
}
