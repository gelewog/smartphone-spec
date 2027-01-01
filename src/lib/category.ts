import { prisma } from '@/lib/prisma';
import { slugify } from '@/lib/utils';
import { categoryLabel } from '@/lib/article';

/**
 * Kategori artikel yang tersimpan di DB (model `Category`).
 *
 * Sebelumnya daftar kategori adalah konstanta `ARTICLE_CATEGORIES` di
 * `src/lib/article.ts`. Konstanta itu MASIH dipakai sebagai fallback: artikel
 * lama bisa menyimpan slug yang barisnya sudah dihapus dari tabel kategori, dan
 * halaman publik tidak boleh menampilkan slug mentah hanya karena datanya
 * bersih-bersih.
 *
 * Semua logika publik yang membaca kategori WAJIB lewat modul ini supaya
 * filter `/artikel`, halaman kategori, dan admin memakai urutan yang sama.
 */

export type CategoryRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  order: number;
};

const MAX_NAME = 60;
const MAX_DESCRIPTION = 240;

/** Batas `order` — cukup untuk mengurutkan puluhan kategori tanpa overflow. */
const MIN_ORDER = -9999;
const MAX_ORDER = 9999;

/**
 * Slug kategori dari input manusia.
 *
 * Memakai `slugify` yang sama dengan perangkat/artikel supaya `/artikel/
 * kategori/<slug>` konsisten: tidak ada slug dengan spasi atau huruf besar yang
 * menghasilkan URL berbeda untuk kategori yang sama.
 */
export function normalizeCategorySlug(input: string): string {
  return slugify(input);
}

/** Urutan tampil: `order` menaik, lalu nama sebagai pemecah seri. */
export function sortCategories<T extends { order: number; name: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    a.order === b.order ? a.name.localeCompare(b.name, 'id') : a.order - b.order,
  );
}

export type CategoryInput = {
  name: string;
  slug?: string | null;
  description?: string | null;
  order?: number | null;
};

export type CategoryValidation =
  | { ok: true; value: { name: string; slug: string; description: string | null; order: number } }
  | { ok: false; error: string };

/**
 * Validasi input kategori.
 *
 * Slug default diturunkan dari nama, tetapi admin boleh mengisinya sendiri —
 * mis. nama berbahasa Indonesia ("Ulasan") dengan slug Inggris (`review`) agar
 * URL lama tetap hidup. Slug yang berubah setelah artikel terbit akan membuat
 * tautan kategori lama 404, jadi perubahan slug ditangani terpisah di action
 * (dengan peringatan), bukan di sini.
 */
export function validateCategoryInput(input: CategoryInput): CategoryValidation {
  const name = (input.name ?? '').trim();
  if (name.length === 0) return { ok: false, error: 'Nama kategori wajib diisi.' };
  if (name.length > MAX_NAME) {
    return { ok: false, error: `Nama kategori maksimal ${MAX_NAME} karakter.` };
  }

  const rawSlug = (input.slug ?? '').trim();
  const slug = normalizeCategorySlug(rawSlug.length > 0 ? rawSlug : name);
  if (slug.length === 0) {
    return { ok: false, error: 'Slug kategori tidak valid (gunakan huruf dan angka).' };
  }

  const description = (input.description ?? '').trim();
  if (description.length > MAX_DESCRIPTION) {
    return { ok: false, error: `Deskripsi maksimal ${MAX_DESCRIPTION} karakter.` };
  }

  const orderRaw = input.order;
  const order =
    orderRaw === null || orderRaw === undefined || Number.isNaN(orderRaw)
      ? 0
      : Math.trunc(orderRaw);
  if (order < MIN_ORDER || order > MAX_ORDER) {
    return { ok: false, error: `Urutan harus di antara ${MIN_ORDER} dan ${MAX_ORDER}.` };
  }

  return {
    ok: true,
    value: { name, slug, description: description.length > 0 ? description : null, order },
  };
}

/** Label kategori: pakai nama dari DB, jatuh ke label bawaan bila tidak ada. */
export function resolveCategoryLabel(slug: string, labels: Record<string, string>): string {
  return labels[slug] ?? categoryLabel(slug);
}

/** Semua kategori, sudah berurutan. */
export async function listCategories(): Promise<CategoryRow[]> {
  const rows = await prisma.category.findMany({
    select: { id: true, slug: true, name: true, description: true, order: true },
  });
  return sortCategories(rows);
}

/** Peta `slug → nama` untuk halaman publik. */
export async function listCategoryLabels(): Promise<Record<string, string>> {
  const rows = await prisma.category.findMany({ select: { slug: true, name: true } });
  return Object.fromEntries(rows.map((row) => [row.slug, row.name]));
}

export type CategoryWithCount = CategoryRow & { articleCount: number };

/**
 * Kategori + jumlah artikel PUBLIK di dalamnya.
 *
 * Dipakai filter `/artikel` (yang hanya menampilkan kategori berisi) dan admin
 * (yang perlu melihat kategori kosong juga). Karena itu penghitungannya
 * dilakukan di sini dengan `where` publik, bukan `_count` mentah — `_count`
 * akan ikut menghitung draft dan menampilkan angka yang tidak pernah cocok
 * dengan isi halaman kategori.
 *
 * `where` opsional: tanpa argumen semua artikel dihitung — itu yang dibutuhkan
 * halaman admin (draft ikut dihitung karena admin memang mengelolanya).
 */
export async function listCategoriesWithCounts(
  where?: { status: string; publishedAt: { not: null } },
): Promise<CategoryWithCount[]> {
  const [rows, grouped] = await Promise.all([
    listCategories(),
    prisma.article.groupBy({
      by: ['category'],
      where,
      _count: { _all: true },
    }),
  ]);

  const counts = new Map(grouped.map((entry) => [entry.category, entry._count._all]));
  return rows.map((row) => ({ ...row, articleCount: counts.get(row.slug) ?? 0 }));
}

/**
 * Slug kategori yang layak punya halaman.
 *
 * Gabungan dari tabel kategori DAN slug yang benar-benar dipakai artikel
 * publik. Tanpa bagian kedua, menghapus satu baris kategori akan membuat
 * artikel terbit yang masih memakainya menunjuk ke halaman 404.
 */
export async function listCategorySlugsWithArticles(): Promise<string[]> {
  const [rows, grouped] = await Promise.all([
    prisma.category.findMany({ select: { slug: true } }),
    prisma.article.groupBy({
      by: ['category'],
      where: { status: 'published', publishedAt: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const slugs = new Set<string>(rows.map((row) => row.slug));
  for (const entry of grouped) {
    if (entry._count._all > 0) slugs.add(entry.category);
  }
  return [...slugs].sort();
}
