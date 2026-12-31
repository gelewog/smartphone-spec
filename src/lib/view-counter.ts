/**
 * Pencatatan `views` — lapisan database.
 *
 * Dipisah dari `views.ts` (murni) dengan alasan yang sama seperti `fx-db.ts`
 * dipisah dari `fx.ts`: modul ini menerima `client` Prisma sebagai parameter,
 * jadi bisa dipakai dari route handler (`@/lib/prisma`) maupun dari script
 * verifikasi CLI (`tsx scripts/qa/...` yang membuat PrismaClient sendiri).
 *
 * Modul ini TIDAK mengimpor `@/lib/prisma` dan TIDAK mengimpor `server-only`.
 */
import type { PrismaClient } from '@prisma/client';
import { isValidDeviceSlug } from './views';

type Db = Pick<PrismaClient, '$executeRaw'>;

/**
 * Tambah satu view untuk slug tertentu. Mengembalikan `true` bila ada baris
 * yang benar-benar bertambah (slug ada dan `published`).
 *
 * Kenapa SQL mentah, bukan `prisma.device.update({ views: { increment: 1 } })`:
 * `Device.updatedAt` bertanda `@updatedAt`, sehingga setiap `update()` Prisma
 * menyetel ulang kolom itu. `updatedAt` dipakai sebagai `lastmod` di sitemap
 * (`src/lib/sitemap-data.ts` → `datasetLastModified`). Kalau view memakai
 * `update()`, setiap kunjungan mengubah `lastmod` seluruh sitemap ke hari ini
 * — dan `lastmod` yang selalu berubah adalah `lastmod` yang diabaikan Google
 * (lihat catatan panjang di `src/lib/sitemap-xml.ts`).
 *
 * Kunjungan halaman bukan perubahan data. Karena itu `updated_at` sengaja
 * TIDAK disentuh di sini; hanya `views` dan `views_updated_at`.
 *
 * Filter `visibility = 'published'` bukan sekadar kerapian: varian `draft`
 * dan device `archived` me-redirect ke halaman lain, jadi view-nya sudah
 * dihitung di slug induk. Menghitungnya lagi di sini akan membuat peringkat
 * popularitas menunjuk halaman yang tidak bisa dibuka langsung.
 */
export async function incrementView(
  client: Db,
  slug: unknown,
  now: Date = new Date(),
): Promise<boolean> {
  // Validasi di sini juga, bukan hanya di route: fungsi ini adalah pintu
  // tulis ke DB, dan setiap pemanggil baru (script, server action) harus
  // otomatis ikut terlindungi.
  if (!isValidDeviceSlug(slug)) return false;

  let affected: number;
  try {
    affected = await client.$executeRaw`
      UPDATE "Device"
         SET "views" = "views" + 1,
             "views_updated_at" = ${now}
       WHERE "slug" = ${slug}
         AND "visibility" = 'published'
    `;
  } catch {
    // Tracker tidak boleh menjatuhkan halaman. Kegagalan DB di sini berarti
    // kehilangan satu angka statistik, bukan data pembaca.
    return false;
  }

  return affected > 0;
}
