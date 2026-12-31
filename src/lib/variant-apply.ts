/**
 * Terapkan pengelompokan varian ke database.
 *
 * Modul ini sengaja TANPA `server-only` dan menerima `client` Prisma sebagai
 * parameter, supaya bisa dipakai dari dua jalur:
 *   - importer web (`src/lib/phonedb-import.ts`, memakai `@/lib/prisma`);
 *   - script CLI (`scripts/phonedb_import.ts`, membuat PrismaClient sendiri).
 * Kalau modul ini mengimpor `@/lib/prisma` langsung, script tsx akan gagal
 * (sama seperti masalah `server-only` yang dulu membuat `parseCanonical`
 * dipindah ke modul murni).
 *
 * Keputusan (siapa induk, urutan varian, slug kanonik) ada di
 * `variant-group.ts` — murni dan teruji. Di sini hanya menulis hasilnya.
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  canonicalSlugFor,
  planVariantGroup,
  variantGroupKey,
  type VariantMember,
} from './variant-group';

type Db = PrismaClient | Prisma.TransactionClient;

const MEMBER_SELECT = {
  id: true,
  slug: true,
  model: true,
  canonicalName: true,
  year: true,
  phonedbId: true,
  createdAt: true,
  visibility: true,
  variantOfId: true,
  imageUrl: true,
  images: true,
  ram: true,
  storage: true,
  batteryCapacity: true,
  displaySize: true,
  chipset: true,
  brandId: true,
} as const;

export interface VariantSyncResult {
  /** Id induk (device yang jadi halaman publik), null bila bukan grup. */
  parentId: string | null;
  /** Slug induk setelah sinkronisasi. */
  parentSlug: string | null;
  /** Jumlah varian (di luar induk). */
  variantCount: number;
  /** Slug varian terurut seperti di pemilih (storage kecil → besar). */
  variantSlugs: string[];
  /**
   * Jumlah baris yang perlu diubah. Pada dry-run nilainya adalah "yang AKAN
   * diubah" (tidak ada query tulis dijalankan).
   */
  updated: number;
}

const NOTHING: VariantSyncResult = {
  parentId: null,
  parentSlug: null,
  variantCount: 0,
  variantSlugs: [],
  updated: 0,
};

/**
 * Sinkronkan grup varian yang memuat `deviceId`.
 *
 * Aturan:
 *   - grup = merek + nama kanonik + tahun (lihat `variantGroupKey`);
 *   - `archived` tidak pernah ikut digabung (PDA pra-2006 tidak boleh
 *     tercampur produk modern hanya karena namanya mirip);
 *   - satu induk `published` dengan slug kanonik, sisanya `draft` +
 *     `variantOfId` menunjuk induk;
 *   - idempoten: grup yang sudah benar → `updated: 0`, tidak ada query tulis.
 */
export async function syncVariantGroup(
  client: Db,
  deviceId: string,
  opts: { dryRun?: boolean } = {},
): Promise<VariantSyncResult> {
  const anchor = await client.device.findUnique({
    where: { id: deviceId },
    select: { brandId: true, canonicalName: true, year: true },
  });
  if (!anchor) return NOTHING;

  const key = variantGroupKey({
    brandId: anchor.brandId,
    canonicalName: anchor.canonicalName,
    year: anchor.year,
  });
  if (!key) return NOTHING;

  const rows = await client.device.findMany({
    where: {
      brandId: anchor.brandId,
      year: anchor.year,
      canonicalName: { not: null },
      visibility: { not: 'archived' },
    },
    select: MEMBER_SELECT,
  });

  // Kunci grup dicocokkan di JS karena harus case-insensitive — `where` SQL
  // di Postgres case-sensitive dan akan memecah grup hanya karena kapitalisasi.
  const members = rows.filter(
    (r) =>
      variantGroupKey({
        brandId: r.brandId,
        canonicalName: r.canonicalName,
        year: r.year,
      }) === key,
  ) as VariantMember[];

  if (members.length < 2) return NOTHING;

  // Induk yang sudah ada (ditunjuk `variantOfId` baris lain) dihormati supaya
  // impor berikutnya tidak memindahkan halaman publik ke slug lain.
  const existingParent = members.find(
    (m) => m.variantOfId === null && members.some((o) => o.variantOfId === m.id),
  );

  const plan = planVariantGroup(members, { existingParentId: existingParent?.id ?? null });
  if (!plan) return NOTHING;

  // Slug induk dinormalkan ke slug kanonik bila masih slug hasil scrape —
  // URL panjang "…-dual-sim-td-lte-apac-64gb-25128rn17a-xiaomi-arctic" tidak
  // layak diindeks. Dilewati bila slug kanonik sudah dipegang baris lain.
  let parentSlug = plan.parent.slug;
  let parentBrandSlug: string | null = null;
  if (plan.parent.canonicalName) {
    const brand = await client.device.findUnique({
      where: { id: plan.parent.id },
      select: { brand: { select: { slug: true } } },
    });
    parentBrandSlug = brand?.brand?.slug ?? null;
  }
  if (parentBrandSlug && plan.parent.canonicalName) {
    const desired = canonicalSlugFor(parentBrandSlug, plan.parent.canonicalName);
    if (desired && desired !== plan.parent.slug) {
      const clash = await client.device.findUnique({
        where: { slug: desired },
        select: { id: true },
      });
      const historyClash = await client.device.findFirst({
        where: { slugHistory: { has: desired }, id: { not: plan.parent.id } },
        select: { id: true },
      });
      if ((!clash || clash.id === plan.parent.id) && !historyClash) parentSlug = desired;
    }
  }

  let updated = 0;

  if (parentSlug !== plan.parent.slug) {
    if (!opts.dryRun) {
      await client.device.update({
        where: { id: plan.parent.id },
        // Slug lama disimpan agar URL yang sudah terindeks di-redirect, bukan 404.
        data: { slug: parentSlug, slugHistory: { push: plan.parent.slug } },
      });
    }
    updated += 1;
  }

  for (const u of plan.updates) {
    if (!opts.dryRun) {
      await client.device.update({
        where: { id: u.id },
        data: { visibility: u.visibility, variantOfId: u.variantOfId },
      });
    }
    updated += 1;
  }

  return {
    parentId: plan.parent.id,
    parentSlug,
    variantCount: plan.variants.length,
    variantSlugs: plan.variants.map((v) => v.slug),
    updated,
  };
}
