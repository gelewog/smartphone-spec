import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

/**
 * Regresi label kategori di kartu artikel (bug nyata yang ditemukan saat E2E).
 *
 * `ArticleList` dulu memanggil `categoryLabel()` dari `src/lib/article.ts`.
 * Fungsi itu hanya mengenal konstanta bawaan `ARTICLE_CATEGORIES`, jadi
 * kategori yang dibuat admin lewat `/admin/kategori` dirender sebagai slug
 * mentah — kartu menampilkan `e2e-kategori-1798828958`, bukan nama yang
 * diketik admin. Halaman detail artikel (`/artikel/[slug]`) sudah benar karena
 * memakai `resolveCategoryLabel` dengan peta dari DB; hanya kartu daftar yang
 * tertinggal.
 *
 * Tes ini membaca sumber karena `ArticleList` adalah server component yang
 * mengambil data lewat Prisma — bukan fungsi murni. Yang dijaga bukan detail
 * implementasi, melainkan satu aturan: label publik WAJIB berasal dari peta
 * DB, bukan konstanta.
 */

const LIST_SRC = readFileSync(
  new URL('../src/app/(site)/artikel/ArticleList.tsx', import.meta.url),
  'utf8',
);
const INDEX_SRC = readFileSync(
  new URL('../src/app/(site)/artikel/page.tsx', import.meta.url),
  'utf8',
);
const KATEGORI_SRC = readFileSync(
  new URL('../src/app/(site)/artikel/kategori/[kategori]/page.tsx', import.meta.url),
  'utf8',
);

describe('ArticleList — label kategori', () => {
  it('memakai resolveCategoryLabel, bukan konstanta bawaan', () => {
    expect(LIST_SRC).toMatch(/resolveCategoryLabel/);
    // `categoryLabel` polos hanya aman kalau dipanggil dengan peta; impor
    // langsung dari '@/lib/article' berarti tidak ada peta sama sekali.
    expect(LIST_SRC).not.toMatch(/import\s*\{[^}]*\bcategoryLabel\b[^}]*\}\s*from\s*'@\/lib\/article'/);
  });

  it('menerima peta label dari pemanggil', () => {
    expect(LIST_SRC).toMatch(/labels\?:\s*Record<string,\s*string>/);
  });

  it('meneruskan labels ke semua pemanggil publik', () => {
    const calls = [
      ...(INDEX_SRC + KATEGORI_SRC).matchAll(/<ArticleList\b[^>]*>/g),
    ].map((match) => match[0]);
    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const call of calls) {
      expect(call).toMatch(/labels=\{labels\}/);
    }
  });
});

describe('Halaman artikel — kesegaran data', () => {
  /**
   * Ketiga halaman publik artikel harus dibaca per request.
   *
   * `/artikel` dulu memakai `revalidate = 3600` sehingga disajikan sebagai HTML
   * statis hasil build. Saat diukur, HTML itu masih memuat daftar lama
   * (artikel uji + chip kategori lama) meski DB sudah benar. Dua halaman lain
   * sudah `force-dynamic` lebih dulu; indeks ketinggalan.
   */
  const pages: Array<[string, string]> = [
    ['/artikel', INDEX_SRC],
    ['/artikel/kategori/[kategori]', KATEGORI_SRC],
  ];

  it.each(pages)('%s memakai force-dynamic', (_name, src) => {
    expect(src).toContain("export const dynamic = 'force-dynamic'");
    expect(src).not.toMatch(/export\s+const\s+revalidate\s*=/);
  });
});
