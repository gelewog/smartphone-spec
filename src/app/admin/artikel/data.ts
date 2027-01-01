import { prisma } from '@/lib/prisma';
import { resolveCategoryLabel } from '@/lib/category';
import type { ArticleRow } from './ArticleList';

/**
 * Data mentah untuk daftar artikel di admin.
 *
 * Dipisah dari `page.tsx` supaya `/admin/berita` (yang menampilkan artikel
 * kategori `news`) membaca baris dengan fungsi yang SAMA — kalau keduanya
 * menulis query sendiri, filter, urutan, atau label kategori bisa berbeda
 * diam-diam antara dua halaman yang tampak sama.
 */

export type AdminArticleFilter = {
  /** Batasi ke satu slug kategori (dipakai `/admin/berita`). */
  category?: string;
  /** Batasi ke satu status (dipakai hitungan dashboard). */
  status?: string;
};

export async function loadArticleRows(
  options: AdminArticleFilter = {},
): Promise<ArticleRow[]> {
  const [articles, labels] = await Promise.all([
    prisma.article.findMany({
      where: {
        ...(options.category ? { category: options.category } : {}),
        ...(options.status ? { status: options.status } : {}),
      },
      orderBy: [{ publishedAt: 'desc' }, { updatedAt: 'desc' }],
      select: {
        id: true,
        slug: true,
        title: true,
        category: true,
        status: true,
        publishedAt: true,
        updatedAt: true,
        author: true,
      },
    }),
    // Peta `slug → nama` dari tabel Category. Artikel yang kategorinya sudah
    // dihapus tetap mendapat label fallback dari `resolveCategoryLabel`.
    prisma.category.findMany({ select: { slug: true, name: true } }),
  ]);

  const labelMap = Object.fromEntries(labels.map((row) => [row.slug, row.name]));

  return articles.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    categoryLabel: resolveCategoryLabel(row.category, labelMap),
    status: row.status,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
    author: row.author,
  }));
}

/** Jumlah artikel per status — untuk ringkasan di kepala halaman. */
export async function countArticlesByStatus(): Promise<Record<string, number>> {
  const grouped = await prisma.article.groupBy({
    by: ['status'],
    _count: { _all: true },
  });
  return Object.fromEntries(
    grouped.map((entry) => [entry.status, entry._count._all]),
  );
}

/** Pilihan perangkat untuk drop-down "Perangkat terkait". */
export async function loadDeviceOptions(): Promise<
  { id: string; label: string }[]
> {
  const devices = await prisma.device.findMany({
    orderBy: [{ brand: { name: 'asc' } }, { model: 'asc' }],
    select: { id: true, model: true, brand: { select: { name: true } } },
    take: 500,
  });
  return devices.map((d) => ({
    id: d.id,
    label: `${d.brand.name} ${d.model}`,
  }));
}
