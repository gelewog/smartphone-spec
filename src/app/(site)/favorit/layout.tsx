import type { Metadata } from 'next';

/**
 * `page.tsx` di folder ini adalah client component ('use client'), sehingga
 * tidak bisa mengekspor `metadata`. Metadata dideklarasikan di layout ini.
 *
 * Halaman favorit bersifat personal — daftar perangkat bergantung pada
 * localStorage tiap pengunjung, jadi tidak ada konten unik yang layak
 * diindeks. `noindex` mencegahnya muncul sebagai halaman kosong di SERP.
 */
export const metadata: Metadata = {
  title: 'Favorit',
  description:
    'Perangkat yang Anda simpan di SmartSpec. Daftar favorit tersimpan di perangkat ini, bukan di server.',
  robots: { index: false, follow: true },
};

export default function FavoritLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
