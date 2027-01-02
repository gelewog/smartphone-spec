'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import {
  nextStatus,
  parseLocalDateTime,
  uniqueSlug,
  validateArticleForm,
} from '@/lib/article-admin';
import { ARTICLE_STATUS } from '@/lib/article';
import { buildBodyCache } from '@/lib/article-content';
import { requireAdmin } from '../guard';

/**
 * Aksi admin untuk artikel editorial (`/admin/artikel`, `/admin/berita`).
 *
 * Aturan tulis (validasi field, tanggal terbit, transisi status) ada di
 * `src/lib/article-admin.ts` dan sudah diuji tanpa DB. File ini hanya
 * menambahkan tiga hal yang memang butuh database: keunikan slug, penulisan
 * baris, dan invalidasi cache.
 */

export type ArticleFormValues = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  category: string;
  status: string;
  author: string;
  coverUrl: string;
  deviceId: string;
  publishedAt: string;
};

export type ArticleFormState = {
  /** Kesalahan per field — semuanya dikembalikan sekaligus. */
  errors?: Record<string, string>;
  /** Kesalahan tingkat form (mis. slug bentrok, artikel sudah dihapus). */
  error?: string;
  values?: ArticleFormValues;
};

function text(value: FormDataEntryValue | null): string {
  return value == null ? '' : String(value).trim();
}

function readValues(formData: FormData): ArticleFormValues {
  return {
    id: text(formData.get('id')),
    title: text(formData.get('title')),
    slug: text(formData.get('slug')),
    excerpt: text(formData.get('excerpt')),
    body: text(formData.get('body')),
    category: text(formData.get('category')),
    status: text(formData.get('status')),
    author: text(formData.get('author')),
    coverUrl: text(formData.get('coverUrl')),
    deviceId: text(formData.get('deviceId')),
    publishedAt: text(formData.get('publishedAt')),
  };
}

/**
 * Halaman yang menampilkan artikel.
 *
 * `/artikel/[slug]` dan `/artikel/kategori/[kategori]` dinamis → `'page'`.
 * Tanpa invalidasi tipe ini, `revalidate = 3600` di halaman publik membuat
 * artikel yang baru diterbitkan tidak muncul sampai satu jam.
 */
function revalidateArticlePaths(slug?: string): void {
  revalidatePath('/admin/artikel');
  revalidatePath('/admin/berita');
  revalidatePath('/admin/kategori');
  revalidatePath('/admin');
  revalidatePath('/artikel');
  revalidatePath('/artikel/[slug]', 'page');
  revalidatePath('/artikel/kategori/[kategori]', 'page');
  revalidatePath('/sitemap-articles.xml');
  if (slug) revalidatePath(`/artikel/${slug}`);
}

/**
 * Halaman admin yang boleh dituju setelah aksi selesai.
 *
 * `/admin/berita` mengelola kategori `news` dengan komponen yang sama, jadi
 * setelah simpan admin harus kembali ke halaman tempat ia menekan tombol.
 * Nilainya diambil dari form (bisa dipalsukan), maka WAJIB lewat whitelist —
 * tanpa ini `returnTo` menjadi open redirect.
 */
const RETURN_PATHS = ['/admin/artikel', '/admin/berita'] as const;

function returnPath(value: string): string {
  return (RETURN_PATHS as readonly string[]).includes(value)
    ? value
    : '/admin/artikel';
}

export async function saveArticleAction(
  _prev: ArticleFormState | undefined,
  formData: FormData,
): Promise<ArticleFormState> {
  await requireAdmin();

  const back = returnPath(text(formData.get('returnTo')));
  const values = readValues(formData);

  const existing = values.id
    ? await prisma.article.findUnique({ where: { id: values.id } })
    : null;
  if (values.id && !existing) {
    return { error: 'Artikel tidak ditemukan — mungkin sudah dihapus.', values };
  }

  const validation = validateArticleForm({
    title: values.title,
    slug: values.slug,
    excerpt: values.excerpt,
    body: values.body,
    category: values.category,
    status: values.status,
    author: values.author,
    coverUrl: values.coverUrl,
    deviceId: values.deviceId,
    publishedAt: parseLocalDateTime(values.publishedAt),
    existingPublishedAt: existing?.publishedAt ?? null,
  });
  if (!validation.ok) {
    return { errors: validation.errors, values };
  }
  const input = validation.value;

  // Kategori harus ada di tabel `Category`. Tanpa pemeriksaan ini, salah ketik
  // slug kategori akan tersimpan: artikelnya terbit, tetapi halaman
  // `/artikel/kategori/<slug>` 404 dan artikel itu tidak muncul di filter mana pun.
  const category = await prisma.category.findUnique({
    where: { slug: input.category },
    select: { slug: true },
  });
  if (!category) {
    return {
      errors: { category: `Kategori "${input.category}" tidak terdaftar.` },
      values,
    };
  }

  // `deviceId` opsional; kalau diisi, perangkatnya harus benar-benar ada.
  if (input.deviceId) {
    const device = await prisma.device.findUnique({
      where: { id: input.deviceId },
      select: { id: true },
    });
    if (!device) {
      return { errors: { deviceId: 'Perangkat tidak ditemukan.' }, values };
    }
  }

  /**
   * Slug final.
   *
   * Admin boleh mengetik slug sendiri, tetapi slug yang sudah dipakai artikel
   * LAIN tidak boleh menimpa — ia diberi akhiran angka, bukan diam-diam
   * menggagalkan simpan. Saat edit, slug artikel itu sendiri dikecualikan.
   */
  const taken = await prisma.article.findMany({
    where: {
      slug: { startsWith: input.slugBase.slice(0, 60) },
      ...(existing ? { id: { not: existing.id } } : {}),
    },
    select: { slug: true },
  });
  const slug = uniqueSlug(input.slugBase, taken.map((row) => row.slug));

  const data = {
    slug,
    title: input.title,
    excerpt: input.excerpt,
    body: input.body,
    // Cache HTML ikut ditulis di transaksi yang sama dengan body. Kalau
    // dihitung saat render, setiap request membayar biaya parse Markdown.
    ...buildBodyCache(input.body),
    coverUrl: input.coverUrl,
    category: input.category,
    status: input.status,
    publishedAt: input.publishedAt,
    author: input.author,
    deviceId: input.deviceId,
  };

  if (existing) {
    await prisma.article.update({ where: { id: existing.id }, data });
    revalidateArticlePaths(existing.slug);
    revalidateArticlePaths(slug);
    redirect(`${back}?ok=saved`);
  }

  await prisma.article.create({ data });
  revalidateArticlePaths(slug);
  redirect(`${back}?ok=created`);
}

export async function setArticleStatusAction(formData: FormData): Promise<void> {
  await requireAdmin();

  const back = returnPath(text(formData.get('returnTo')));
  const id = text(formData.get('id'));
  const action = text(formData.get('action'));
  if (!id) redirect(`${back}?err=missing`);

  const article = await prisma.article.findUnique({
    where: { id },
    select: { status: true, publishedAt: true, slug: true },
  });
  if (!article) redirect(`${back}?err=notfound`);

  if (action !== 'publish' && action !== 'unpublish' && action !== 'archive') {
    redirect(`${back}?err=badstatus`);
  }

  const next = nextStatus(article.status, action);
  if (!next) {
    // Transisi ditolak aturan (mis. menerbitkan artikel terarsip). Ditolak di
    // sini, bukan dipaksa ke status terdekat — admin harus tahu.
    redirect(`${back}?err=badstatus`);
  }

  await prisma.article.update({
    where: { id },
    data: {
      status: next,
      // Menerbitkan artikel yang belum punya tanggal mengisi `publishedAt`;
      // artikel yang sudah punya tanggal mempertahankannya supaya `datePublished`
      // yang sudah diindeks Google tidak berpindah.
      ...(next === ARTICLE_STATUS.published && !article.publishedAt
        ? { publishedAt: new Date() }
        : {}),
    },
  });

  revalidateArticlePaths(article.slug);
  redirect(`${back}?ok=${next === ARTICLE_STATUS.published ? 'published' : 'unpublished'}`);
}

export async function deleteArticleAction(formData: FormData): Promise<void> {
  await requireAdmin();

  const back = returnPath(text(formData.get('returnTo')));
  const id = text(formData.get('id'));
  if (!id) redirect(`${back}?err=missing`);

  const article = await prisma.article.findUnique({
    where: { id },
    select: { slug: true },
  });
  if (!article) redirect(`${back}?err=notfound`);

  // Hapus permanen. Versi lama artikel tidak disimpan: tabel `Article` belum
  // punya riwayat revisi, dan menu arsip sudah tersedia untuk artikel yang
  // ingin ditarik tanpa dihapus. Ini juga alasannya tombol hapus memakai
  // konfirmasi di sisi klien.
  await prisma.article.delete({ where: { id } });
  revalidateArticlePaths(article.slug);
  redirect(`${back}?ok=deleted`);
}
