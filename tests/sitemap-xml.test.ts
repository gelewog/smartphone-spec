import { describe, it, expect } from 'vitest';
import { buildSitemapIndex, buildUrlset } from '@/lib/sitemap-xml';

/**
 * Test XML sitemap (ROADMAP §6.4).
 *
 * Yang diuji adalah hal-hal yang membuat Google MENOLAK seluruh file tanpa
 * pesan yang jelas di browser: karakter tidak ter-escape, elemen wajib hilang,
 * dan `lastmod` tidak valid. Semuanya tidak terlihat saat membuka URL di
 * browser — XML yang rusak tetap tampil sebagai teks.
 */

describe('buildUrlset', () => {
  it('menghasilkan dokumen urlset yang valid', () => {
    const xml = buildUrlset([{ url: 'https://example.com/a' }]);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<loc>https://example.com/a</loc>');
    expect(xml.trimEnd().endsWith('</urlset>')).toBe(true);
  });

  it('meng-escape & di URL — kegagalan yang paling sering terjadi', () => {
    // `&` mentah membuat dokumen tidak well-formed dan SELURUH sitemap ditolak.
    const xml = buildUrlset([{ url: 'https://example.com/a?x=1&y=2' }]);
    expect(xml).toContain('x=1&amp;y=2');
    expect(xml).not.toContain('x=1&y=2<');
  });

  it('meng-escape < > " \'', () => {
    const xml = buildUrlset([{ url: 'https://example.com/a<b>c"d\'e' }]);
    expect(xml).toContain('&lt;b&gt;');
    expect(xml).toContain('&quot;');
    expect(xml).toContain('&apos;');
  });

  it('menulis lastmod sebagai ISO 8601', () => {
    const xml = buildUrlset([
      { url: 'https://example.com/a', lastModified: new Date('2026-12-24T05:00:00.000Z') },
    ]);
    expect(xml).toContain('<lastmod>2026-12-24T05:00:00.000Z</lastmod>');
  });

  it('melewati lastmod yang tidak valid alih-alih menulis "Invalid Date"', () => {
    const xml = buildUrlset([{ url: 'https://example.com/a', lastModified: new Date('nope') }]);
    expect(xml).not.toContain('<lastmod>');
    expect(xml).not.toContain('Invalid');
  });

  it('menulis priority dengan satu desimal', () => {
    const xml = buildUrlset([{ url: 'https://example.com/a', priority: 0.8 }]);
    expect(xml).toContain('<priority>0.8</priority>');
  });

  it('menangani daftar kosong tanpa menghasilkan urlset rusak', () => {
    const xml = buildUrlset([]);
    expect(xml).toContain('<urlset');
    expect(xml).toContain('</urlset>');
    expect(xml).not.toContain('<url>');
  });
});

describe('buildSitemapIndex', () => {
  it('menghasilkan dokumen sitemapindex yang valid', () => {
    const xml = buildSitemapIndex([{ url: 'https://example.com/sitemap-devices.xml' }]);
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<loc>https://example.com/sitemap-devices.xml</loc>');
    expect(xml.trimEnd().endsWith('</sitemapindex>')).toBe(true);
  });

  it('meng-escape URL anak', () => {
    const xml = buildSitemapIndex([{ url: 'https://example.com/s.xml?a=1&b=2' }]);
    expect(xml).toContain('a=1&amp;b=2');
  });
});
