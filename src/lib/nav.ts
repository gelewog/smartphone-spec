export type NavItem = {
  href: string;
  label: string;
  hint: string;
  icon: string; // kunci ke peta ikon di SiteHeader
};

export const NAV_ITEMS: NavItem[] = [
  { href: '/katalog', label: 'Katalog', hint: 'Semua perangkat', icon: 'catalog' },
  { href: '/banding', label: 'Bandingkan', hint: 'Hingga 3 perangkat', icon: 'compare' },
  { href: '/artikel', label: 'Artikel', hint: 'Berita, panduan, dan ulasan', icon: 'guide' },
  { href: '/merek', label: 'Merek', hint: 'Direktori merek', icon: 'brand' },
  { href: '/favorit', label: 'Favorit', hint: 'Tersimpan di perangkat ini', icon: 'heart' },
];

/** Menentukan apakah item nav dianggap aktif untuk pathname tertentu. */
export function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === '/') return pathname === '/';
  // Halaman detail perangkat (/perangkat/*) tetap menyalakan pil Katalog.
  if (href === '/katalog' && pathname.startsWith('/perangkat/')) return true;
  return pathname === href || pathname.startsWith(href + '/');
}
