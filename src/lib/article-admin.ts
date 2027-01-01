import { slugify } from '@/lib/utils';
import { ARTICLE_STATUS, type ArticleStatus } from '@/lib/article';

/**
 * Aturan editor artikel untuk halaman admin (`/admin/artikel`, `/admin/berita`).
 *
 * Semua fungsi di file ini MURNI — tidak menyentuh Prisma — supaya bisa diuji
 * tanpa database. Server action tinggal memanggilnya lalu menulis hasilnya.
 *
 * Kenapa dipisah dari `src/lib/article.ts`: file itu adalah gerbang BACA
 * (`PUBLIC_ARTICLE_WHERE`, `isPublicArticle`) yang dipakai halaman publik.
 * Kalau aturan tulis ikut masuk ke sana, setiap perubahan form admin berisiko
 * mengubah cara publik membaca artikel. Dua arah, dua modul.
 */

const MAX_TITLE = 140;
const MAX_EXCERPT = 320;
const MAX_BODY = 60_000;
const MAX_AUTHOR = 80;
const MAX_SLUG = 120;

/** Status yang boleh dipilih admin. `archived` sengaja disertakan. */
export const ARTICLE_STATUS_OPTIONS = [
  { value: ARTICLE_STATUS.draft, label: 'Draf' },
  { value: ARTICLE_STATUS.published, label: 'Terbit' },
  { value: ARTICLE_STATUS.archived, label: 'Arsip' },
] as const;

export function isArticleStatus(value: string): value is ArticleStatus {
  return Object.values(ARTICLE_STATUS).includes(value as ArticleStatus);
}

/**
 * Kumpulan slug yang sudah dipakai → slug unik.
 *
 * Dipisah dari query supaya bisa dites. `taken` adalah slug milik artikel LAIN
 * (saat edit, slug artikel itu sendiri tidak boleh dianggap bentrok).
 */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const root = slugify(base);
  if (root.length === 0) return '';
  if (!used.has(root)) return root;
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${root}-${i}`;
    if (!used.has(candidate)) return candidate;
  }
  // Praktis tak terjangkau (butuh 999 artikel berslug identik), tetapi daripada
  // mengembalikan slug yang sudah dipakai, pakai akhiran waktu.
  return `${root}-${Date.now()}`;
}

/**
 * Ringkasan otomatis dari isi artikel.
 *
 * `excerpt` kosong hampir selalu bukan kelalaian yang disadari: penulis mengisi
 * judul + isi, lalu menekan Simpan. Tanpa fallback, kartu artikel di `/artikel`
 * tampil dengan kutipan kosong, dan `description` JSON-LD ikut kosong — dua hal
 * yang sama-sama merugikan SERP. Jadi excerpt diturunkan dari paragraf pertama.
 */
export function deriveExcerpt(body: string, max = MAX_EXCERPT): string {
  const plain = body
    .replace(/[#>*_`]/g, ' ')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  // Potong di batas kata agar tidak berakhir dengan suku kata menggantung.
  const cut = plain.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * Tanggal terbit efektif.
 *
 * Aturan yang dijaga di sini: artikel `published` WAJIB punya `publishedAt`,
 * karena JSON-LD `Article` menuntut `datePublished`. Sebaliknya artikel yang
 * dikembalikan ke draf TIDAK menghapus tanggal lamanya — tanggal itu dipakai
 * lagi apa adanya kalau artikel diterbitkan ulang, sehingga URL yang pernah
 * diindeks tidak berpindah `datePublished`.
 */
export function resolvePublishedAt(input: {
  status: string;
  requested: Date | null;
  existing: Date | null;
}): Date | null {
  if (input.status !== ARTICLE_STATUS.published) return input.existing ?? input.requested;
  return input.requested ?? input.existing ?? new Date();
}

export type ArticleFormInput = {
  title: string;
  slug?: string | null;
  excerpt?: string | null;
  body: string;
  category: string;
  status: string;
  author: string;
  coverUrl?: string | null;
  deviceId?: string | null;
  publishedAt?: Date | null;
  existingPublishedAt?: Date | null;
};

export type ArticleFormValue = {
  title: string;
  slug: string;
  slugBase: string;
  excerpt: string;
  body: string;
  category: string;
  status: ArticleStatus;
  author: string;
  coverUrl: string | null;
  deviceId: string | null;
  publishedAt: Date | null;
};

export type ArticleFormValidation =
  | { ok: true; value: ArticleFormValue }
  | { ok: false; errors: Record<string, string> };

/**
 * Validasi form artikel. Mengembalikan SEMUA kesalahan sekaligus, bukan yang
 * pertama: admin yang mengisi form panjang tidak boleh memperbaiki satu kolom
 * per satu percobaan simpan.
 */
export function validateArticleForm(input: ArticleFormInput): ArticleFormValidation {
  const errors: Record<string, string> = {};

  const title = (input.title ?? '').trim();
  if (title.length === 0) errors.title = 'Judul wajib diisi.';
  else if (title.length > MAX_TITLE) errors.title = `Judul maksimal ${MAX_TITLE} karakter.`;

  const body = (input.body ?? '').trim();
  if (body.length === 0) errors.body = 'Isi artikel wajib diisi.';
  else if (body.length > MAX_BODY) errors.body = `Isi artikel maksimal ${MAX_BODY} karakter.`;

  if (body.length > 0 && body.split(/\n\s*\n/).filter((p) => p.trim()).length === 0) {
    errors.body = 'Isi artikel tidak boleh hanya berisi baris kosong.';
  }

  const category = (input.category ?? '').trim();
  if (category.length === 0) {
    errors.category = 'Kategori wajib dipilih.';
  } else if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(category)) {
    // Kategori kini berasal dari tabel `Category`, jadi daftarnya tidak lagi
    // bisa di-hardcode di sini. Yang divalidasi adalah BENTUKNYA: harus slug
    // (huruf kecil, angka, tanda hubung). Keberadaan barisnya diperiksa di
    // server action — di situlah DB bisa di-query.
    errors.category = 'Kategori tidak valid.';
  }

  const author = (input.author ?? '').trim();
  if (author.length === 0) errors.author = 'Penulis wajib diisi.';
  else if (author.length > MAX_AUTHOR) errors.author = `Nama penulis maksimal ${MAX_AUTHOR} karakter.`;

  const status = (input.status ?? '').trim();
  if (!isArticleStatus(status)) errors.status = 'Status tidak dikenal.';

  const slugBase = slugify((input.slug ?? '').trim() || title);
  if (slugBase.length === 0) {
    // Judul kosong sudah dilaporkan di atas. Menambah error slug di sini cuma
    // mengalihkan perhatian ke kolom yang benar-benar salah.
    if (title.length > 0) {
      errors.slug = 'Slug tidak valid — gunakan judul yang mengandung huruf/angka.';
    }
  } else if (slugBase.length > MAX_SLUG) {
    errors.slug = `Slug maksimal ${MAX_SLUG} karakter.`;
  }

  let excerpt = (input.excerpt ?? '').trim();
  if (excerpt.length > MAX_EXCERPT) {
    errors.excerpt = `Ringkasan maksimal ${MAX_EXCERPT} karakter.`;
  } else if (excerpt.length === 0 && body.length > 0) {
    excerpt = deriveExcerpt(body);
  }

  const coverUrl = (input.coverUrl ?? '').trim();
  if (coverUrl.length > 0 && !coverUrl.startsWith('/') && !/^https?:\/\//i.test(coverUrl)) {
    // Nilai lain akan tersimpan tetapi tidak bisa dirender (bukan URL absolut,
    // bukan path lokal) — lebih baik ditolak saat simpan.
    errors.coverUrl = 'URL gambar harus diawali "/" atau "http(s)://".';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const publishedAt = resolvePublishedAt({
    status,
    requested: input.publishedAt ?? null,
    existing: input.existingPublishedAt ?? null,
  });

  return {
    ok: true,
    value: {
      title,
      slug: slugBase,
      slugBase,
      excerpt,
      body,
      category,
      status: status as ArticleStatus,
      author,
      coverUrl: coverUrl.length > 0 ? coverUrl : null,
      deviceId: input.deviceId?.trim() ? input.deviceId.trim() : null,
      publishedAt,
    },
  };
}

/**
 * Perubahan status yang boleh dilakukan dari daftar artikel.
 *
 * Dibatasi supaya tombol "Terbitkan" pada artikel terarsip tidak diam-diam
 * mengembalikannya ke draf, dan supaya status tak dikenal tidak masuk DB.
 */
export function nextStatus(current: string, action: 'publish' | 'unpublish' | 'archive') {
  if (!isArticleStatus(current)) return null;
  if (action === 'publish') return current === ARTICLE_STATUS.archived ? null : ARTICLE_STATUS.published;
  if (action === 'unpublish') return current === ARTICLE_STATUS.published ? ARTICLE_STATUS.draft : null;
  return current === ARTICLE_STATUS.published ? null : ARTICLE_STATUS.archived;
}

/** `datetime-local` → Date. String kosong berarti "biarkan kosong". */
export function parseLocalDateTime(value: string | null | undefined): Date | null {
  const raw = (value ?? '').trim();
  if (raw === '') return null;
  // `datetime-local` menghasilkan "2026-12-31T23:00" tanpa zona. Menambahkan
  // ":00" membuatnya terbaca konsisten sebagai waktu lokal server.
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ? `${raw}:00` : raw;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Date → nilai untuk `<input type="datetime-local">` (waktu lokal). */
export function toLocalDateTimeInput(date: Date | null): string {
  if (!date) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
