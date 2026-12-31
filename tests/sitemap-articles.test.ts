import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Test WIRING sitemap artikel (ROADMAP §7.1).
 *
 * `tests/sitemap-xml.test.ts` hanya menguji builder XML-nya. Yang tidak pernah
 * diuji adalah HAL YANG LEBIH MUDAH SALAH: apakah `sitemap.xml` benar-benar
 * mendaftarkan anak ke-6, dan apakah `/artikel` benar-benar masuk sitemap
 * halaman. Kalau salah satu lupa didaftarkan, sitemap tetap valid dan build
 * tetap hijau — artikelnya saja yang tidak pernah ditemukan Google.
 */

const articleLastModified = vi.fn(async () => new Date('2026-12-30T02:00:00.000Z'));
const listPublicArticleSlugs = vi.fn(async () => ['slug-a', 'slug-b']);

vi.mock('@/lib/article', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/article')>();
  return {
    ...actual,
    articleLastModified: () => articleLastModified(),
    listPublicArticleSlugs: () => listPublicArticleSlugs(),
  };
});

vi.mock('@/lib/sitemap-data', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/sitemap-data')>();
  return {
    ...actual,
    lastDataUpdate: async () => new Date('2026-12-24T05:00:00.000Z'),
  };
});

beforeEach(() => {
  articleLastModified.mockClear();
  listPublicArticleSlugs.mockClear();
});

describe('/sitemap.xml — index', () => {
  it('mendaftarkan enam sitemap anak, termasuk artikel', async () => {
    const { GET } = await import('@/app/sitemap.xml/route');
    const xml = await (await GET()).text();

    const children = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(children).toHaveLength(6);
    expect(children.some((url) => url.endsWith('/sitemap-articles.xml'))).toBe(true);
  });

  it('anak artikel memakai lastmod dari Article.updatedAt, bukan tanggal Device', async () => {
    const { GET } = await import('@/app/sitemap.xml/route');
    const xml = await (await GET()).text();

    const block = xml.slice(xml.indexOf('/sitemap-articles.xml'));
    // `lastmod` artikel dicari dari artikel (30 Des), bukan dari data device (24 Des).
    expect(block).toContain('2026-12-30T02:00:00.000Z');
  });

  it('setiap anak muncul tepat sekali (tidak ada duplikat)', async () => {
    const { GET } = await import('@/app/sitemap.xml/route');
    const xml = await (await GET()).text();

    const children = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(new Set(children).size).toBe(children.length);
  });
});

describe('/sitemap-articles.xml', () => {
  it('memuat /artikel plus setiap slug publik', async () => {
    const { GET } = await import('@/app/sitemap-articles.xml/route');
    const xml = await (await GET()).text();

    expect(xml).toContain('<loc>http://localhost:3000/artikel</loc>');
    expect(xml).toContain('/artikel/slug-a</loc>');
    expect(xml).toContain('/artikel/slug-b</loc>');
  });

  it('memakai helper yang sama dengan generateStaticParams (satu sumber daftar)', async () => {
    const { GET } = await import('@/app/sitemap-articles.xml/route');
    await GET();
    // Kalau route ini menghitung daftar sendiri, helper tidak akan dipanggil
    // dan sitemap bisa mengumumkan draft / melewatkan artikel terbit.
    expect(listPublicArticleSlugs).toHaveBeenCalledTimes(1);
  });

  it('tanpa artikel, tetap menghasilkan urlset valid berisi /artikel saja', async () => {
    listPublicArticleSlugs.mockResolvedValueOnce([]);
    const { GET } = await import('@/app/sitemap-articles.xml/route');
    const xml = await (await GET()).text();

    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(urls).toEqual(['http://localhost:3000/artikel']);
  });
});

describe('sitemap halaman statis', () => {
  it('memuat /artikel', async () => {
    const { STATIC_PAGE_ROUTES } = await import('@/lib/sitemap-data');
    const urls = STATIC_PAGE_ROUTES.map((entry) => entry.url);
    expect(urls).toContain('http://localhost:3000/artikel');
  });

  it('tidak memuat URL duplikat', async () => {
    const { STATIC_PAGE_ROUTES } = await import('@/lib/sitemap-data');
    const urls = STATIC_PAGE_ROUTES.map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
  });
});
