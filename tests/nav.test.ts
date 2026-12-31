import { describe, it, expect } from 'vitest';
import { NAV_ITEMS, isActive } from '@/lib/nav';

describe('NAV_ITEMS', () => {
  it('tidak memuat Panduan, Tentang, dan Dokumentasi (sudah pindah ke footer)', () => {
    const hrefs = NAV_ITEMS.map((item) => item.href);
    expect(hrefs).not.toContain('/panduan');
    expect(hrefs).not.toContain('/tentang');
    expect(hrefs).not.toContain('/dokumentasi');
  });

  it('memuat navigasi utama situs', () => {
    const hrefs = NAV_ITEMS.map((item) => item.href);
    expect(hrefs).toEqual(['/katalog', '/banding', '/artikel', '/merek', '/favorit']);
  });

  it('tidak ada href duplikat', () => {
    const hrefs = NAV_ITEMS.map((item) => item.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('semua item punya label dan icon key', () => {
    for (const item of NAV_ITEMS) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.icon.length).toBeGreaterThan(0);
    }
  });
});

describe('isActive', () => {
  it('menyala Katalog pada /katalog', () => {
    expect(isActive('/katalog', '/katalog')).toBe(true);
  });

  it('tidak menyala Katalog pada halaman lain', () => {
    expect(isActive('/tentang', '/katalog')).toBe(false);
    expect(isActive(null, '/katalog')).toBe(false);
  });

  it('menyala Katalog pada halaman detail /perangkat/*', () => {
    expect(isActive('/perangkat/apple-iphone-16-pro-max', '/katalog')).toBe(true);
  });

  it('menyala Artikel pada /artikel dan turunannya', () => {
    expect(isActive('/artikel', '/artikel')).toBe(true);
    expect(isActive('/artikel/kategori/news', '/artikel')).toBe(true);
    expect(isActive('/artikel/slug-artikel', '/artikel')).toBe(true);
  });

  it('tidak menyala Artikel pada halaman lain', () => {
    expect(isActive('/katalog', '/artikel')).toBe(false);
  });
});
