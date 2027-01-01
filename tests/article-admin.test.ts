import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  ARTICLE_STATUS_OPTIONS,
  deriveExcerpt,
  isArticleStatus,
  nextStatus,
  parseLocalDateTime,
  resolvePublishedAt,
  toLocalDateTimeInput,
  uniqueSlug,
  validateArticleForm,
} from '@/lib/article-admin';

/**
 * Test untuk lapisan TULIS artikel (`src/lib/article-admin.ts`).
 *
 * Bedanya dengan `tests/article.test.ts`: file itu menguji gerbang BACA publik
 * (`isPublicArticle`, `PUBLIC_ARTICLE_WHERE`). Yang diuji di sini adalah aturan
 * simpan dari admin — terutama invariant yang kalau bocor baru terasa di
 * produksi: artikel terbit tanpa `publishedAt`, atau slug bentrok yang menimpa
 * artikel lain.
 */

const schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');

describe('isArticleStatus', () => {
  it('menerima tiga status resmi', () => {
    for (const option of ARTICLE_STATUS_OPTIONS) {
      expect(isArticleStatus(option.value)).toBe(true);
    }
  });

  it('menolak nilai di luar daftar, termasuk salah kapital', () => {
    expect(isArticleStatus('Published')).toBe(false);
    expect(isArticleStatus('')).toBe(false);
    expect(isArticleStatus('deleted')).toBe(false);
  });
});

describe('uniqueSlug', () => {
  it('memakai slug apa adanya bila belum terpakai', () => {
    expect(uniqueSlug('Ulasan iPhone 17', ['berita-lain'])).toBe('ulasan-iphone-17');
  });

  it('menambahkan akhiran angka saat bentrok', () => {
    expect(uniqueSlug('ulasan-iphone-17', ['ulasan-iphone-17'])).toBe('ulasan-iphone-17-2');
    expect(uniqueSlug('ulasan-iphone-17', ['ulasan-iphone-17', 'ulasan-iphone-17-2'])).toBe(
      'ulasan-iphone-17-3',
    );
  });

  it('melewati akhiran yang sudah dipakai tanpa melompati nomor', () => {
    // Kasus nyata: artikel "-2" dihapus lalu "-3" masih ada.
    expect(uniqueSlug('tips', ['tips', 'tips-3'])).toBe('tips-2');
  });

  it('mengembalikan string kosong untuk input yang tidak menghasilkan slug', () => {
    expect(uniqueSlug('  !!!  ', [])).toBe('');
  });
});

describe('deriveExcerpt', () => {
  it('membuang penanda markdown dan merapikan spasi', () => {
    const excerpt = deriveExcerpt('## Judul\n\nIsi **tebal** dan [tautan](https://x.test).');
    expect(excerpt).not.toContain('#');
    expect(excerpt).not.toContain('**');
    expect(excerpt).toContain('tautan');
    expect(excerpt).not.toContain('http');
  });

  it('memotong di batas kata dan memberi elipsis', () => {
    const body = Array.from({ length: 80 }, (_, i) => `kata${i}`).join(' ');
    const excerpt = deriveExcerpt(body, 60);
    expect(excerpt.endsWith('…')).toBe(true);
    expect(excerpt.length).toBeLessThanOrEqual(61);
    // Tidak boleh memotong di tengah satu kata.
    expect(excerpt.slice(0, -1).split(' ').every((word) => /^kata\d+$/.test(word))).toBe(true);
  });

  it('tidak menambah elipsis bila isi sudah pendek', () => {
    expect(deriveExcerpt('Ringkas saja.')).toBe('Ringkas saja.');
  });
});

describe('resolvePublishedAt — invariant datePublished', () => {
  it('artikel terbit tanpa tanggal memakai waktu sekarang', () => {
    const before = Date.now();
    const result = resolvePublishedAt({ status: 'published', requested: null, existing: null });
    expect(result).toBeInstanceOf(Date);
    expect(result!.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('artikel terbit memakai tanggal yang diminta admin', () => {
    const requested = new Date('2026-12-20T03:00:00Z');
    expect(resolvePublishedAt({ status: 'published', requested, existing: null })).toEqual(requested);
  });

  it('menerbitkan ulang mempertahankan tanggal lama, bukan menimpanya', () => {
    const existing = new Date('2026-11-01T00:00:00Z');
    const requested = new Date('2026-12-31T00:00:00Z');
    expect(resolvePublishedAt({ status: 'published', requested, existing })).toEqual(requested);
    expect(resolvePublishedAt({ status: 'published', requested: null, existing })).toEqual(existing);
  });

  it('draf tidak pernah mendapat tanggal baru', () => {
    const existing = new Date('2026-11-01T00:00:00Z');
    expect(resolvePublishedAt({ status: 'draft', requested: null, existing })).toEqual(existing);
    expect(resolvePublishedAt({ status: 'draft', requested: null, existing: null })).toBeNull();
  });
});

describe('validateArticleForm', () => {
  const base = {
    title: 'Ulasan iPhone 17',
    body: 'Paragraf pertama.\n\nParagraf kedua.',
    category: 'review',
    status: 'draft',
    author: 'Redaksi',
  };

  it('menerima input lengkap dan menurunkan excerpt otomatis', () => {
    const result = validateArticleForm(base);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('harusnya valid');
    expect(result.value.slug).toBe('ulasan-iphone-17');
    expect(result.value.excerpt).toBe('Paragraf pertama. Paragraf kedua.');
    expect(result.value.publishedAt).toBeNull();
  });

  it('mengumpulkan SEMUA error sekaligus, bukan yang pertama saja', () => {
    const result = validateArticleForm({ ...base, title: '  ', body: '', author: '' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('harusnya gagal');
    expect(Object.keys(result.errors).sort()).toEqual(['author', 'body', 'title']);
  });

  it('menolak kategori yang bukan slug', () => {
    const result = validateArticleForm({ ...base, category: 'Ulasan Gadget' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('harusnya gagal');
    expect(result.errors.category).toBeDefined();
  });

  it('menerima kategori apa pun yang berbentuk slug (bukan hanya 4 bawaan)', () => {
    // Kategori sekarang dari tabel `Category`, jadi "harga" harus lolos walau
    // bukan bagian dari ARTICLE_CATEGORIES.
    const result = validateArticleForm({ ...base, category: 'harga' });
    expect(result.ok).toBe(true);
  });

  it('menolak status tak dikenal', () => {
    const result = validateArticleForm({ ...base, status: 'Published' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('harusnya gagal');
    expect(result.errors.status).toBeDefined();
  });

  it('menolak coverUrl yang bukan path lokal maupun URL absolut', () => {
    const result = validateArticleForm({ ...base, coverUrl: 'gambar.jpg' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('harusnya gagal');
    expect(result.errors.coverUrl).toBeDefined();
  });

  it('menerima coverUrl path lokal dan URL https', () => {
    for (const coverUrl of ['/uploads/a.jpg', 'https://cdn.test/a.jpg']) {
      expect(validateArticleForm({ ...base, coverUrl }).ok).toBe(true);
    }
  });

  it('judul dengan simbol tetap menghasilkan slug yang bisa dipakai di URL', () => {
    const result = validateArticleForm({ ...base, title: 'Harga HP 5G: Naik atau Turun?!' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('harusnya valid');
    expect(result.value.slug).toMatch(/^[a-z0-9-]+$/);
  });

  it('artikel berstatus published selalu punya publishedAt', () => {
    const result = validateArticleForm({ ...base, status: 'published' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('harusnya valid');
    expect(result.value.publishedAt).toBeInstanceOf(Date);
  });

  it('body berisi baris kosong saja ditolak', () => {
    const result = validateArticleForm({ ...base, body: '\n\n   \n\n' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('harusnya gagal');
    expect(result.errors.body).toBeDefined();
  });

  it('menolak ringkasan yang terlalu panjang alih-alih memotongnya diam-diam', () => {
    const result = validateArticleForm({ ...base, excerpt: 'x'.repeat(400) });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('harusnya gagal');
    expect(result.errors.excerpt).toBeDefined();
  });
});

describe('nextStatus — transisi dari daftar artikel', () => {
  it('draf → terbit, terbit → draf', () => {
    expect(nextStatus('draft', 'publish')).toBe('published');
    expect(nextStatus('published', 'unpublish')).toBe('draft');
  });

  it('arsip tidak bisa diterbitkan langsung (harus lewat form)', () => {
    // Kalau boleh, artikel arsip yang tanggalnya sudah tua akan muncul lagi di
    // indeks sebagai "berita baru" — keputusan yang harus disengaja.
    expect(nextStatus('archived', 'publish')).toBeNull();
    expect(nextStatus('archived', 'archive')).toBe('archived');
  });

  it('status tak dikenal tidak menghasilkan transisi', () => {
    expect(nextStatus('whatever', 'publish')).toBeNull();
    expect(nextStatus('whatever', 'archive')).toBeNull();
  });

  it('arsip hanya sah dari status selain published', () => {
    expect(nextStatus('draft', 'archive')).toBe('archived');
    expect(nextStatus('published', 'archive')).toBeNull();
  });
});

describe('datetime-local helpers', () => {
  it('round-trip Date → input → Date', () => {
    const date = new Date(2026, 11, 31, 22, 5, 0);
    const input = toLocalDateTimeInput(date);
    expect(input).toBe('2026-12-31T22:05');
    const back = parseLocalDateTime(input);
    expect(back?.getTime()).toBe(date.getTime());
  });

  it('string kosong berarti null, bukan Invalid Date', () => {
    expect(parseLocalDateTime('')).toBeNull();
    expect(parseLocalDateTime(null)).toBeNull();
    expect(parseLocalDateTime('   ')).toBeNull();
  });

  it('nilai ngawur tidak menghasilkan Date', () => {
    expect(parseLocalDateTime('besok sore')).toBeNull();
  });

  it('toLocalDateTimeInput(null) → string kosong', () => {
    expect(toLocalDateTimeInput(null)).toBe('');
  });
});

describe('schema — prasyarat data untuk halaman admin', () => {
  it('model Article punya kolom yang dipakai form admin', () => {
    const model = schema.slice(schema.indexOf('model Article'), schema.indexOf('model Review'));
    for (const field of ['slug', 'title', 'excerpt', 'body', 'coverUrl', 'category', 'status', 'publishedAt', 'author', 'deviceId']) {
      expect(model).toContain(field);
    }
  });

  it('model Category ada dengan slug unik dan kolom urutan', () => {
    const model = schema.slice(schema.indexOf('model Category'), schema.indexOf('model Article'));
    expect(model).toContain('slug');
    expect(model).toMatch(/slug\s+String\s+@unique/);
    expect(model).toContain('order');
  });
});
