'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  getFavorites,
  onFavoritesChange,
  removeFavorite,
} from '@/lib/favorites';
import { HeartIcon, CloseIcon } from '@/components/icons';
import { deviceFullName, deviceModelName } from '@/lib/device-name';
import styles from './page.module.css';

interface FavDevice {
  slug: string;
  brand: { name: string; slug: string };
  model: string;
  canonicalName?: string | null;
  displayModel?: string;
  year: number;
  status: string;
  imageUrl: string | null;
  display: string | null;
  ram: string | null;
  storage: string | null;
  battery: string | null;
  has5g: boolean;
  nfc: boolean;
  url: string;
}

const STATUS_LABEL: Record<string, string> = {
  released: 'Dirilis',
  upcoming: 'Akan datang',
  discontinued: 'Dihentikan',
};

export default function FavoritPage() {
  const [slugs, setSlugs] = useState<string[]>([]);
  const [devices, setDevices] = useState<FavDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    setSlugs(getFavorites());
    const off = onFavoritesChange((next) => setSlugs(next));
    return off;
  }, []);

  useEffect(() => {
    if (slugs.length === 0) {
      setDevices([]);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(false);
    fetch(`/api/devices?slugs=${encodeURIComponent(slugs.join(','))}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data: { devices: FavDevice[] }) => {
        if (alive) setDevices(data.devices);
      })
      .catch(() => {
        if (alive) setError(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [slugs]);

  const handleRemove = useCallback((slug: string) => {
    removeFavorite(slug);
  }, []);

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.head}>
          <p className="eyebrow">Favorit</p>
          <h1 className={styles.title}>
            <HeartIcon size={26} className={styles.titleIcon} />
            Perangkat favorit
          </h1>
          <p className={styles.lead}>
            Daftar tersimpan di perangkat Anda (localStorage) — tanpa akun, tanpa
            server. Maksimal 50 perangkat.
          </p>
        </header>

        {loading && slugs.length > 0 && (
          <p className={styles.status} role="status">
            Memuat favorit…
          </p>
        )}

        {!loading && error && (
          <p className={styles.status} role="alert">
            Gagal memuat data favorit. Coba muat ulang halaman.
          </p>
        )}

        {!loading && !error && slugs.length === 0 && (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>Belum ada favorit</p>
            <p className={styles.emptySub}>
              Tandai perangkat dari halaman detailnya dengan tombol{' '}
              <strong>Favorit</strong>, lalu daftar ini akan terisi otomatis.
            </p>
            <Link href="/katalog" className={styles.primaryBtn}>
              Jelajahi katalog
            </Link>
          </div>
        )}

        {!loading && !error && devices.length === 0 && slugs.length > 0 && (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>Favorit tidak ditemukan</p>
            <p className={styles.emptySub}>
              Perangkat yang Anda tandai mungkin sudah dihapus dari database.
              Daftar favorit telah dibersihkan.
            </p>
          </div>
        )}

        {devices.length > 0 && (
          <ul className={styles.grid}>
            {devices.map((d) => (
              <li key={d.slug} className={styles.card}>
                <Link href={d.url} className={styles.cardLink}>
                  <div className={styles.media}>
                    {d.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={d.imageUrl}
                        alt={deviceFullName({
                          brandName: d.brand.name,
                          model: d.model,
                          canonicalName: d.canonicalName,
                        })}
                        width={280}
                        height={210}
                        loading="lazy"
                      />
                    ) : (
                      <span className={styles.initial} aria-hidden="true">
                        {d.brand.name.charAt(0)}
                      </span>
                    )}
                    <span className={styles.chipStatus}>
                      {STATUS_LABEL[d.status] ?? d.status}
                    </span>
                  </div>
                  <div className={styles.cardBody}>
                    <span className={styles.cardBrand}>{d.brand.name}</span>
                    <h2 className={styles.cardModel}>
                      {d.displayModel ??
                        deviceModelName({
                          brandName: d.brand.name,
                          model: d.model,
                          canonicalName: d.canonicalName,
                        })}
                    </h2>
                    <ul className={styles.miniSpecs}>
                      <li>{d.display ?? '—'}</li>
                      <li>{d.ram ?? '—'}</li>
                      <li>{d.storage ?? '—'}</li>
                      <li>{d.battery ?? '—'}</li>
                    </ul>
                    <div className={styles.flags}>
                      {d.has5g && <span className={styles.flag}>5G</span>}
                      {d.nfc && <span className={styles.flag}>NFC</span>}
                      <span className={styles.year}>{d.year}</span>
                    </div>
                  </div>
                </Link>
                <button
                  type="button"
                  className={styles.removeBtn}
                  onClick={() => handleRemove(d.slug)}
                  aria-label={`Hapus ${deviceFullName({
                    brandName: d.brand.name,
                    model: d.model,
                    canonicalName: d.canonicalName,
                  })} dari favorit`}
                  title="Hapus dari favorit"
                >
                  <CloseIcon size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
