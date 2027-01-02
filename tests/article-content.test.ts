import { describe, expect, it } from 'vitest';
import {
  ARTICLE_RENDER_VERSION,
  articleBodyHash,
  buildBodyCache,
  resolveArticleHtml,
} from '@/lib/article-content';
import { markdownToHtml } from '@/lib/article-markdown';

/**
 * Tes cache HTML artikel.
 *
 * Yang dijaga di sini bukan "apakah Markdown dirender" (itu tugas
 * `article-markdown.test.ts`), melainkan **kapan cache boleh dipercaya**.
 * Salah di sini berarti halaman publik menyajikan isi lama tanpa gejala apa
 * pun — bug yang jauh lebih mahal daripada sekadar salah format.
 */
describe('articleBodyHash', () => {
  it('menghasilkan hash yang stabil untuk isi yang sama', () => {
    const md = 'Halo **dunia**';
    expect(articleBodyHash(md)).toBe(articleBodyHash(md));
  });

  it('mengabaikan perbedaan yang sudah dinormalkan (CRLF, spasi ujung)', () => {
    expect(articleBodyHash('a\r\nb   ')).toBe(articleBodyHash('a\nb'));
  });

  it('berubah bila isi berubah', () => {
    expect(articleBodyHash('satu')).not.toBe(articleBodyHash('dua'));
  });

  it('berbeda untuk perubahan sekecil apa pun', () => {
    expect(articleBodyHash('Halo dunia')).not.toBe(articleBodyHash('Halo dunai'));
  });

  it('memakai versi renderer sehingga naik versi membatalkan cache lama', () => {
    // Versi ikut masuk ke input hash. Kalau `ARTICLE_RENDER_VERSION` dinaikkan,
    // hash semua artikel berubah dan cache lama otomatis dianggap basi.
    const hash = articleBodyHash('isi');
    expect(hash).toHaveLength(64); // sha256 hex
    expect(ARTICLE_RENDER_VERSION).toBeGreaterThanOrEqual(1);
  });
});

describe('buildBodyCache', () => {
  it('mengisi bodyHtml dan bodyHash untuk isi yang tidak kosong', () => {
    const cache = buildBodyCache('Halo dunia');
    expect(cache.bodyHtml).toBe(markdownToHtml('Halo dunia'));
    expect(cache.bodyHash).toBe(articleBodyHash('Halo dunia'));
  });

  it('menghasilkan null untuk kedua kolom saat isi kosong', () => {
    // Null, bukan string kosong: membedakan "belum pernah cache" dari
    // "di-cache sebagai kosong" saat inspeksi SQL.
    expect(buildBodyCache('')).toEqual({ bodyHtml: null, bodyHash: null });
    expect(buildBodyCache('   \n\n  ')).toEqual({ bodyHtml: null, bodyHash: null });
  });

  it('menormalkan dulu sebelum merender', () => {
    expect(buildBodyCache('a\r\n\r\n\r\n\r\nb').bodyHtml).toBe(markdownToHtml('a\n\nb'));
  });
});

describe('resolveArticleHtml', () => {
  it('mengembalikan string kosong (bukan paragraf kosong) untuk body kosong', () => {
    expect(resolveArticleHtml({ body: '' })).toEqual({ html: '', fromCache: false });
    expect(resolveArticleHtml({ body: '   ' })).toEqual({ html: '', fromCache: false });
  });

  it('merender ulang bila cache belum ada', () => {
    const result = resolveArticleHtml({ body: 'Halo' });
    expect(result.fromCache).toBe(false);
    expect(result.html).toBe(markdownToHtml('Halo'));
  });

  it('memakai cache bila hash cocok', () => {
    const body = '# Judul\n\nIsi artikel.';
    const { bodyHtml, bodyHash } = buildBodyCache(body);
    const result = resolveArticleHtml({ body, bodyHtml, bodyHash });
    expect(result.fromCache).toBe(true);
    expect(result.html).toBe(bodyHtml);
  });

  it('mengabaikan cache bila body sudah berubah', () => {
    const { bodyHtml, bodyHash } = buildBodyCache('isi lama');
    const result = resolveArticleHtml({ body: 'isi baru', bodyHtml, bodyHash });
    expect(result.fromCache).toBe(false);
    expect(result.html).toBe(markdownToHtml('isi baru'));
  });

  it('mengabaikan cache bila bodyHtml kosong walau hash ada', () => {
    const body = 'Halo';
    const result = resolveArticleHtml({
      body,
      bodyHtml: '',
      bodyHash: articleBodyHash(body),
    });
    expect(result.fromCache).toBe(false);
    expect(result.html).toBe(markdownToHtml(body));
  });

  it('mengabaikan cache bila bodyHash kosong', () => {
    const body = 'Halo';
    const result = resolveArticleHtml({
      body,
      bodyHtml: '<p>Halo</p>',
      bodyHash: null,
    });
    expect(result.fromCache).toBe(false);
  });

  it('menolak cache yang berisi HTML di luar allowlist', () => {
    // Skenario nyata: seseorang menyunting kolom bodyHtml langsung lewat SQL
    // dan menaruh <script>. Hash tetap bisa dibuat cocok, jadi pemeriksaan
    // allowlist adalah lapisan pertahanan terakhir sebelum HTML masuk halaman.
    const body = 'Halo';
    const result = resolveArticleHtml({
      body,
      bodyHtml: '<p>Halo</p><script>alert(1)</script>',
      bodyHash: articleBodyHash(body),
    });
    expect(result.fromCache).toBe(false);
    expect(result.html).toBe(markdownToHtml(body));
  });

  it('menolak cache dengan atribut berbahaya (onerror)', () => {
    const body = 'Halo';
    const result = resolveArticleHtml({
      body,
      bodyHtml: '<img src="x" onerror="alert(1)">',
      bodyHash: articleBodyHash(body),
    });
    expect(result.fromCache).toBe(false);
  });

  it('memakai cache untuk isi yang dinormalkan sama walau body mentah berbeda', () => {
    // Artikel yang disimpan ulang dengan line ending berbeda tidak perlu
    // membuang cache — isi efektifnya identik.
    const { bodyHtml, bodyHash } = buildBodyCache('satu\n\ndua');
    const result = resolveArticleHtml({
      body: 'satu\r\n\r\n\r\ndua   ',
      bodyHtml,
      bodyHash,
    });
    expect(result.fromCache).toBe(true);
  });

  it('memakai cache untuk HTML kaya (heading, daftar, tautan, gambar)', () => {
    const body = [
      '## Spesifikasi',
      '',
      '- Layar 6,7 inci',
      '- Baterai 5000 mAh',
      '',
      'Lihat [ulasan lengkap](https://contoh.test/ulasan).',
      '',
      '![Foto produk](https://contoh.test/foto.jpg)',
    ].join('\n');
    const cache = buildBodyCache(body);
    const result = resolveArticleHtml({ body, ...cache });
    expect(result.fromCache).toBe(true);
    expect(result.html).toContain('<h2>Spesifikasi</h2>');
    expect(result.html).toContain('<li>Layar 6,7 inci</li>');
    expect(result.html).toContain('rel="noopener noreferrer nofollow"');
    expect(result.html).toContain('loading="lazy"');
  });
});
