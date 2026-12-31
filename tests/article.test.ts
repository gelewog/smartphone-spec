import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  ARTICLE_CATEGORIES,
  PUBLIC_ARTICLE_WHERE,
  articleDateIso,
  buildArticleBreadcrumbJsonLd,
  buildArticleJsonLd,
  categoryLabel,
  formatArticleDate,
  isArticleCategory,
  isPublicArticle,
} from '@/lib/article';

const schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');

describe('isPublicArticle — gerbang publikasi', () => {
  const publishedAt = new Date('2026-12-30T02:00:00Z');

  it('hanya `published` + punya publishedAt yang lolos', () => {
    expect(isPublicArticle({ status: 'published', publishedAt })).toBe(true);
  });

  it('draft tidak lolos meski punya publishedAt', () => {
    expect(isPublicArticle({ status: 'draft', publishedAt })).toBe(false);
  });

  it('archived tidak lolos', () => {
    expect(isPublicArticle({ status: 'archived', publishedAt })).toBe(false);
  });

  it('published tanpa publishedAt tidak lolos', () => {
    // JSON-LD mewajibkan datePublished; tanpa tanggal, markup tidak valid.
    expect(isPublicArticle({ status: 'published', publishedAt: null })).toBe(false);
  });

  it('status null / salah kapital tidak lolos', () => {
    expect(isPublicArticle({ status: null, publishedAt })).toBe(false);
    expect(isPublicArticle({ status: 'Published', publishedAt })).toBe(false);
    expect(isPublicArticle({ status: '', publishedAt })).toBe(false);
  });

  it('publishedAt bukan Date tidak lolos', () => {
    // Baris hasil query mentah bisa berisi string; jangan sampai dianggap terbit.
    expect(
      isPublicArticle({
        status: 'published',
        publishedAt: '2026-12-30T02:00:00Z' as unknown as Date,
      }),
    ).toBe(false);
  });
});

describe('PUBLIC_ARTICLE_WHERE — filter query', () => {
  it('memfilter status published DAN publishedAt terisi', () => {
    expect(PUBLIC_ARTICLE_WHERE.status).toBe('published');
    expect(PUBLIC_ARTICLE_WHERE.publishedAt).toEqual({ not: null });
  });

  it('hanya punya dua kunci (tidak ada filter tak sengaja)', () => {
    expect(Object.keys(PUBLIC_ARTICLE_WHERE).sort()).toEqual(['publishedAt', 'status']);
  });
});

describe('kategori', () => {
  it('label Indonesia untuk empat kategori', () => {
    expect(categoryLabel('news')).toBe('Berita');
    expect(categoryLabel('rumor')).toBe('Rumor');
    expect(categoryLabel('guide')).toBe('Panduan');
    expect(categoryLabel('review')).toBe('Ulasan');
  });

  it('kategori tak dikenal dikembalikan apa adanya', () => {
    expect(categoryLabel('opini')).toBe('opini');
  });

  it('isArticleCategory hanya menerima daftar resmi', () => {
    for (const category of ARTICLE_CATEGORIES) {
      expect(isArticleCategory(category)).toBe(true);
    }
    expect(isArticleCategory('opini')).toBe(false);
    expect(isArticleCategory('')).toBe(false);
  });
});

describe('formatArticleDate', () => {
  it('null jadi em dash', () => {
    expect(formatArticleDate(null)).toBe('—');
  });

  it('memakai WIB sehingga tanggal tidak bergeser antara server UTC dan browser', () => {
    // 2026-12-31T18:30:00Z = 1 Januari 2027 01:30 WIB.
    expect(formatArticleDate(new Date('2026-12-31T18:30:00Z'))).toBe('1 Januari 2027');
  });

  it('memakai format Indonesia', () => {
    expect(formatArticleDate(new Date('2026-12-25T03:00:00Z'))).toBe('25 Desember 2026');
  });
});

describe('articleDateIso', () => {
  it('null jadi null', () => {
    expect(articleDateIso(null)).toBeNull();
  });

  it('Date jadi string ISO', () => {
    expect(articleDateIso(new Date('2026-12-30T02:00:00Z'))).toBe('2026-12-30T02:00:00.000Z');
  });
});

describe('buildArticleJsonLd', () => {
  const base = {
    slug: 'contoh-artikel',
    title: 'Contoh Artikel',
    excerpt: 'Ringkasan contoh.',
    author: 'Redaksi SmartSpec',
    publishedAt: new Date('2026-12-30T02:00:00Z'),
    updatedAt: new Date('2026-12-31T05:00:00Z'),
    coverUrl: null,
    siteUrl: 'https://example.com',
    siteName: 'SmartSpec',
  };

  it('memuat field wajib Article', () => {
    const json = buildArticleJsonLd(base);
    expect(json['@type']).toBe('Article');
    expect(json.headline).toBe('Contoh Artikel');
    expect(json.description).toBe('Ringkasan contoh.');
    expect(json.datePublished).toBe('2026-12-30T02:00:00.000Z');
    expect(json.dateModified).toBe('2026-12-31T05:00:00.000Z');
    expect(json.author).toEqual({ '@type': 'Person', name: 'Redaksi SmartSpec' });
    expect(json.publisher).toEqual({ '@type': 'Organization', name: 'SmartSpec' });
    expect(json.mainEntityOfPage).toEqual({
      '@type': 'WebPage',
      '@id': 'https://example.com/artikel/contoh-artikel',
    });
  });

  it('tanpa coverUrl, `image` tidak dikirim (bukan array kosong)', () => {
    expect(buildArticleJsonLd(base)).not.toHaveProperty('image');
  });

  it('coverUrl relatif dijadikan absolut', () => {
    expect(buildArticleJsonLd({ ...base, coverUrl: '/uploads/a.jpg' }).image).toEqual([
      'https://example.com/uploads/a.jpg',
    ]);
  });

  it('coverUrl absolut dibiarkan', () => {
    expect(
      buildArticleJsonLd({ ...base, coverUrl: 'https://cdn.example.com/a.jpg' }).image,
    ).toEqual(['https://cdn.example.com/a.jpg']);
  });
});

describe('buildArticleBreadcrumbJsonLd', () => {
  it('tiga tingkat: beranda → artikel → judul', () => {
    const json = buildArticleBreadcrumbJsonLd({
      title: 'Contoh Artikel',
      slug: 'contoh-artikel',
      siteUrl: 'https://example.com',
    });
    expect(json['@type']).toBe('BreadcrumbList');
    expect(json.itemListElement.map((item) => item.position)).toEqual([1, 2, 3]);
    expect(json.itemListElement[2].item).toBe('https://example.com/artikel/contoh-artikel');
  });
});

describe('schema.prisma — kontrak model Article', () => {
  const articleBlock = schema.slice(
    schema.indexOf('model Article {'),
    schema.indexOf('}', schema.indexOf('model Article {')) + 1,
  );

  it('punya kolom status dengan default draft', () => {
    expect(articleBlock).toMatch(/status\s+String\s+@default\("draft"\)/);
  });

  it('publishedAt nullable (draft belum punya tanggal terbit)', () => {
    expect(articleBlock).toMatch(/publishedAt\s+DateTime\?/);
  });

  it('punya index untuk daftar per status', () => {
    expect(articleBlock).toContain('@@index([status, publishedAt])');
  });
});
