import { describe, it, expect } from 'vitest';
import {
  normalizeCategorySlug,
  resolveCategoryLabel,
  sortCategories,
  validateCategoryInput,
} from '@/lib/category';

/**
 * Test untuk `src/lib/category.ts`.
 *
 * Hanya fungsi MURNI yang diuji di sini — `listCategories`,
 * `listCategoriesWithCounts`, dan `listCategorySlugsWithArticles` menyentuh
 * Prisma sehingga butuh DB nyata (diverifikasi manual lewat psql, bukan unit
 * test). Yang diuji adalah aturan yang menentukan URL dan tampilan kategori:
 * bentuk slug, urutan, dan fallback label.
 */

describe('normalizeCategorySlug', () => {
  it('menurunkan slug URL-safe dari nama manusia', () => {
    expect(normalizeCategorySlug('Ulasan Gadget')).toBe('ulasan-gadget');
    expect(normalizeCategorySlug('  Tips & Trik  ')).toBe('tips-trik');
  });

  it('tidak menyisakan tanda hubung di ujung', () => {
    expect(normalizeCategorySlug('!!! Harga HP !!!')).toBe('harga-hp');
  });

  it('mengembalikan string kosong bila tidak ada huruf/angka', () => {
    expect(normalizeCategorySlug('???')).toBe('');
    expect(normalizeCategorySlug('')).toBe('');
  });
});

describe('sortCategories', () => {
  it('mengurutkan menaik berdasarkan order', () => {
    const rows = [
      { name: 'Ulasan', order: 40 },
      { name: 'Berita', order: 10 },
      { name: 'Panduan', order: 30 },
    ];
    expect(sortCategories(rows).map((r) => r.name)).toEqual(['Berita', 'Panduan', 'Ulasan']);
  });

  it('order sama dipecah dengan nama (locale id)', () => {
    const rows = [
      { name: 'Rumor', order: 0 },
      { name: 'Analisis', order: 0 },
    ];
    expect(sortCategories(rows).map((r) => r.name)).toEqual(['Analisis', 'Rumor']);
  });

  it('tidak mengubah array masukan', () => {
    const rows = [
      { name: 'B', order: 2 },
      { name: 'A', order: 1 },
    ];
    sortCategories(rows);
    expect(rows.map((r) => r.name)).toEqual(['B', 'A']);
  });
});

describe('validateCategoryInput', () => {
  it('menerima input minimal dan menurunkan slug dari nama', () => {
    const result = validateCategoryInput({ name: 'Harga' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('harusnya valid');
    expect(result.value).toMatchObject({ name: 'Harga', slug: 'harga', description: null, order: 0 });
  });

  it('menghormati slug manual (nama Indonesia, slug Inggris)', () => {
    // Kasus nyata: label "Berita" tapi URL /artikel/kategori/news harus tetap.
    const result = validateCategoryInput({ name: 'Berita', slug: 'news' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('harusnya valid');
    expect(result.value.slug).toBe('news');
  });

  it('menolak nama kosong', () => {
    const result = validateCategoryInput({ name: '   ' });
    expect(result.ok).toBe(false);
  });

  it('menolak nama terlalu panjang', () => {
    const result = validateCategoryInput({ name: 'x'.repeat(61) });
    expect(result.ok).toBe(false);
  });

  it('menolak slug yang tidak menghasilkan huruf/angka', () => {
    const result = validateCategoryInput({ name: '???', slug: '???' });
    expect(result.ok).toBe(false);
  });

  it('deskripsi kosong disimpan sebagai null, bukan string kosong', () => {
    const result = validateCategoryInput({ name: 'Tips', description: '   ' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('harusnya valid');
    expect(result.value.description).toBeNull();
  });

  it('menolak deskripsi melebihi batas', () => {
    const result = validateCategoryInput({ name: 'Tips', description: 'x'.repeat(241) });
    expect(result.ok).toBe(false);
  });

  it('order kosong jadi 0 dan nilai pecahan dipotong', () => {
    const kosong = validateCategoryInput({ name: 'Tips', order: null });
    expect(kosong.ok && kosong.value.order).toBe(0);

    const pecahan = validateCategoryInput({ name: 'Tips', order: 12.9 });
    expect(pecahan.ok && pecahan.value.order).toBe(12);
  });

  it('menolak order di luar rentang aman', () => {
    expect(validateCategoryInput({ name: 'Tips', order: 10000 }).ok).toBe(false);
    expect(validateCategoryInput({ name: 'Tips', order: -10000 }).ok).toBe(false);
  });

  it('memangkas spasi di nama dan slug', () => {
    const result = validateCategoryInput({ name: '  Tips  ', slug: '  tips-hp  ' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('harusnya valid');
    expect(result.value.name).toBe('Tips');
    expect(result.value.slug).toBe('tips-hp');
  });
});

describe('resolveCategoryLabel', () => {
  it('memakai nama dari DB bila ada', () => {
    expect(resolveCategoryLabel('news', { news: 'Kabar Terbaru' })).toBe('Kabar Terbaru');
  });

  it('jatuh ke label bawaan saat kategori sudah dihapus dari tabel', () => {
    // Penting: artikel lama tidak boleh menampilkan slug mentah hanya karena
    // baris kategorinya dibersihkan.
    expect(resolveCategoryLabel('review', {})).toBe('Ulasan');
  });

  it('mengembalikan slug apa adanya untuk kategori yang sama sekali tak dikenal', () => {
    expect(resolveCategoryLabel('opini', {})).toBe('opini');
  });
});
