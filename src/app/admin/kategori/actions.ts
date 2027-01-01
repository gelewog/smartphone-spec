'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { validateCategoryInput } from '@/lib/category';
import { requireAdmin } from '../guard';

/**
 * Aksi admin untuk model `Category` (`/admin/kategori`).
 *
 * Aturan validasi ada di `src/lib/category.ts` (murni, ada test-nya). File ini
 * hanya boleh berisi hal yang butuh DB: cek duplikat, migrasi slug, dan
 * revalidasi. Dengan begitu aturan URL kategori tidak pernah berubah tanpa
 * test yang gagal.
 */

export type CategoryFormValues = {
  id: string;
  name: string;
  slug: string;
  description: string;
  order: string;
};

export type CategoryFormState = {
  error?: string;
  values?: CategoryFormValues;
};

function text(value: FormDataEntryValue | null): string {
  return value == null ? '' : String(value).trim();
}

function readValues(formData: FormData): CategoryFormValues {
  return {
    id: text(formData.get('id')),
    name: text(formData.get('name')),
    slug: text(formData.get('slug')),
    description: text(formData.get('description')),
    order: text(formData.get('order')),
  };
}

/**
 * Halaman publik yang menampilkan nama/slug kategori.
 *
 * `[kategori]` dan `[slug]` adalah rute dinamis, jadi keduanya diinvalidasi
 * dengan tipe `'page'`. Tanpa ini, `revalidate = 3600` di halaman publik
 * membuat perubahan nama kategori tidak terlihat sampai satu jam.
 */
function revalidateCategoryPaths(): void {
  revalidatePath('/admin/kategori');
  revalidatePath('/admin/artikel');
  revalidatePath('/admin/berita');
  revalidatePath('/artikel');
  revalidatePath('/artikel/kategori/[kategori]', 'page');
  revalidatePath('/artikel/[slug]', 'page');
  revalidatePath('/sitemap-articles.xml');
}

/** Order kosong / bukan angka → 0, supaya form yang tidak mengisi order tetap sah. */
function parseOrder(raw: string): number | null {
  if (raw === '') return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function saveCategoryAction(
  _prev: CategoryFormState | undefined,
  formData: FormData,
): Promise<CategoryFormState> {
  await requireAdmin();

  const values = readValues(formData);

  const validation = validateCategoryInput({
    name: values.name,
    slug: values.slug,
    description: values.description,
    order: parseOrder(values.order),
  });
  if (!validation.ok) {
    return { error: validation.error, values };
  }
  const input = validation.value;

  const existing = values.id
    ? await prisma.category.findUnique({ where: { id: values.id } })
    : null;
  if (values.id && !existing) {
    return { error: 'Kategori tidak ditemukan — mungkin sudah dihapus.', values };
  }

  // `slug` dan `name` sama-sama @unique. Diperiksa terpisah dari `id` supaya
  // menyimpan ulang kategori tanpa mengubah apa pun tidak dianggap bentrok.
  const clash = await prisma.category.findFirst({
    where: {
      OR: [{ slug: input.slug }, { name: input.name }],
      ...(existing ? { id: { not: existing.id } } : {}),
    },
    select: { slug: true, name: true },
  });
  if (clash) {
    const error =
      clash.slug === input.slug
        ? `Slug "${input.slug}" sudah dipakai kategori lain.`
        : `Nama "${input.name}" sudah dipakai kategori lain.`;
    return { error, values };
  }

  const slugChanged = Boolean(existing && existing.slug !== input.slug);

  if (!existing) {
    await prisma.category.create({ data: input });
    revalidateCategoryPaths();
    redirect('/admin/kategori?ok=created');
  }

  if (slugChanged) {
    // Artikel menyimpan slug kategori sebagai string (bukan FK), jadi
    // mengganti slug tanpa memindahkan artikel akan membuat artikel lama
    // menggantung di slug yang tidak punya baris kategori. Keduanya harus
    // terjadi bersama — kalau tidak, kegagalan di tengah meninggalkan data
    // yang lebih buruk daripada sebelum disimpan.
    const affected = await prisma.article.count({
      where: { category: existing.slug },
    });
    await prisma.$transaction([
      prisma.category.update({ where: { id: existing.id }, data: input }),
      prisma.article.updateMany({
        where: { category: existing.slug },
        data: { category: input.slug },
      }),
    ]);
    revalidateCategoryPaths();
    // URL kategori lama tidak punya baris lagi → 404. Itu konsekuensi yang
    // harus diketahui admin, bukan disembunyikan.
    redirect(`/admin/kategori?ok=migrated&n=${affected}`);
  }

  await prisma.category.update({ where: { id: existing.id }, data: input });
  revalidateCategoryPaths();
  redirect('/admin/kategori?ok=saved');
}

export async function deleteCategoryAction(formData: FormData): Promise<void> {
  await requireAdmin();

  const id = text(formData.get('id'));
  if (!id) redirect('/admin/kategori?err=missing');

  const category = await prisma.category.findUnique({
    where: { id },
    select: { slug: true },
  });
  if (!category) redirect('/admin/kategori?err=notfound');

  // Kategori adalah string di `Article`, bukan relasi — jadi DB TIDAK akan
  // menolak penghapusan dan artikelnya akan tetap menunjuk slug tanpa nama.
  // Karena itu penolakan harus dilakukan di sini, bukan diserahkan ke constraint.
  const used = await prisma.article.count({ where: { category: category.slug } });
  if (used > 0) {
    redirect(`/admin/kategori?err=inuse&n=${used}`);
  }

  await prisma.category.delete({ where: { id } });
  revalidateCategoryPaths();
  redirect('/admin/kategori?ok=deleted');
}
