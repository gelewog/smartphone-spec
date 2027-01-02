import { createHash } from 'node:crypto';

import { isSafeArticleHtml, markdownToHtml, normalizeMarkdown } from './article-markdown';

/**
 * Cache HTML artikel — khusus server.
 *
 * MASALAH: setiap render halaman artikel menjalankan parser Markdown. Untuk
 * body 20–40 KB itu puluhan milidetik per request, dan hasilnya selalu sama
 * untuk input yang sama.
 *
 * SOLUSI: simpan `bodyHtml` + `bodyHash` di database. Hash dihitung dari
 * Markdown ternormalisasi, jadi saat render cukup satu lintasan ringan untuk
 * membandingkan. Cocok → pakai `bodyHtml`. Tidak cocok → bangkitkan ulang.
 * Akibatnya cache tidak pernah menyajikan HTML basi meski artikel diubah
 * lewat SQL manual, dan artikel lama tanpa `bodyHtml` tetap tampil benar.
 */

/**
 * Versi renderer. Naikkan angka ini setiap kali output `markdownToHtml`
 * berubah (tag baru, escape berbeda, aturan tautan berbeda).
 *
 * Hash ikut berubah karena versi masuk ke dalam input hash — jadi semua cache
 * lama otomatis dianggap basi dan dibangkitkan ulang, tanpa perlu migrasi
 * manual atau skrip backfill.
 */
export const ARTICLE_RENDER_VERSION = 1;

/** Hash isi body, terikat pada versi renderer. */
export function articleBodyHash(markdown: string): string {
  const normalized = normalizeMarkdown(markdown);
  return createHash('sha256')
    .update(`v${ARTICLE_RENDER_VERSION}\n${normalized}`, 'utf8')
    .digest('hex');
}

export type ArticleBodySource = {
  /** Markdown mentah dari kolom `Article.body`. */
  body: string;
  /** Cache HTML (kolom `Article.bodyHtml`), boleh kosong/`null`. */
  bodyHtml?: string | null;
  /** Hash saat cache ditulis (kolom `Article.bodyHash`), boleh kosong/`null`. */
  bodyHash?: string | null;
};

export type ArticleHtmlResult = {
  html: string;
  /** `true` bila memakai cache. Dipakai tes dan log, bukan untuk tampilan. */
  fromCache: boolean;
};

/**
 * HTML final untuk halaman artikel, memakai cache hanya bila masih valid.
 *
 * Cache dipercaya bila TIGA syarat terpenuhi:
 * 1. hash-nya cocok dengan body saat ini (isi tidak berubah),
 * 2. lolos `isSafeArticleHtml` (tidak disisipi tag/atribut di luar allowlist),
 * 3. versi renderer sama (tercermin di dalam hash).
 *
 * Bila salah satu gagal, HTML dibangkitkan ulang dari Markdown. Jalur render
 * ulang selalu aman karena renderer memakai allowlist tertutup.
 */
export function resolveArticleHtml(source: ArticleBodySource): ArticleHtmlResult {
  const markdown = normalizeMarkdown(source.body ?? '');
  if (markdown === '') return { html: '', fromCache: false };

  const cachedHtml = source.bodyHtml ?? '';
  const cachedHash = source.bodyHash ?? '';

  if (cachedHtml !== '' && cachedHash !== '' && cachedHash === articleBodyHash(markdown) && isSafeArticleHtml(cachedHtml)) {
    return { html: cachedHtml, fromCache: true };
  }

  return { html: markdownToHtml(markdown), fromCache: false };
}

/**
 * Pasangan kolom yang harus ditulis setiap kali artikel disimpan.
 *
 * Body kosong → keduanya `null`, bukan string kosong: lebih mudah dibedakan
 * di SQL antara "belum pernah di-cache" dan "di-cache sebagai kosong".
 */
export function buildBodyCache(markdown: string): { bodyHtml: string | null; bodyHash: string | null } {
  const normalized = normalizeMarkdown(markdown ?? '');
  if (normalized === '') return { bodyHtml: null, bodyHash: null };
  return { bodyHtml: markdownToHtml(normalized), bodyHash: articleBodyHash(normalized) };
}
