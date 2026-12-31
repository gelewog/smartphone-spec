import 'server-only';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { slugify } from '@/lib/utils';
import { fetchDeviceImage, type MappedDevice } from '@/lib/phonedb';
// `parseCanonical` pindah ke modul murni agar bisa dipakai script CLI;
// di-impor untuk dipakai di sini, dan di-re-export supaya pemanggil lama
// tidak perlu diubah.
import { parseCanonical } from '@/lib/canonical-name';
import { syncVariantGroup, type VariantSyncResult } from '@/lib/variant-apply';
export { parseCanonical } from '@/lib/canonical-name';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
/** Ekstensi file gambar yang boleh disimpan (SVG sengaja tidak, demi XSS). */
const ALLOWED_IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif']);


/** Buat slug perangkat tanpa menduplikasi nama merek. */
export function deviceSlugFor(
  brandName: string,
  model: string,
  fallbackId: number,
): string {
  const modelHasBrand = model.toLowerCase().startsWith(brandName.toLowerCase());
  const base = modelHasBrand ? model : `${brandName} ${model}`;
  return slugify(base) || `device-${fallbackId}`;
}

export interface ImageProgress {
  /** Jumlah gambar yang sudah selesai diproses (berhasil atau gagal). */
  done: number;
  total: number;
  /** Path publik gambar yang berhasil disimpan. */
  saved: string[];
}

/**
 * Unduh seluruh gambar perangkat (utama + gallery) ke public/uploads lalu
 * kembalikan path publik `/uploads/...`. Gambar pertama menjadi imageUrl.
 *
 * Kegagalan unduh satu gambar tidak menggagalkan impor — gambar yang gagal
 * dilewati agar perangkat tetap tersimpan.
 */
export async function downloadDeviceImages(
  slug: string,
  imageUrls: string[],
  onProgress?: (p: ImageProgress) => void,
): Promise<{ imageUrl: string | null; images: string[] }> {
  if (imageUrls.length === 0) return { imageUrl: null, images: [] };

  const dir = path.join(process.cwd(), 'public', 'uploads');
  await mkdir(dir, { recursive: true });

  const saved: string[] = [];
  for (let i = 0; i < imageUrls.length; i += 1) {
    const src = imageUrls[i];
    try {
      // fetchDeviceImage pakai pinned CA (server gambar phonedb.net juga
      // memakai rantai TLS tidak lengkap).
      const buf = await fetchDeviceImage(src);
      if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) continue;

      const rawExt = path.extname(new URL(src).pathname).toLowerCase();
      const ext = ALLOWED_IMAGE_EXT.has(rawExt) ? rawExt : '.jpg';
      const filename = slug + (i === 0 ? '' : `_${i}`) + ext;
      await writeFile(path.join(dir, filename), buf);
      saved.push(`/uploads/${filename}`);
    } catch {
      // Lewati gambar yang gagal; perangkat tetap diimpor.
    } finally {
      onProgress?.({ done: i + 1, total: imageUrls.length, saved: [...saved] });
    }
  }

  return { imageUrl: saved[0] ?? null, images: saved };
}

export interface ImportHooks {
  /** Dipanggil saat unduhan gambar mulai (sebelum gambar pertama). */
  onImagesStart?: (total: number) => void;
  /** Dipanggil setiap satu gambar selesai diproses. */
  onImageProgress?: (p: ImageProgress) => void;
  /** Dipanggil tepat sebelum menulis ke database. */
  onSaving?: (images: string[]) => void;
}

/** Simpan satu perangkat phonedb ke database (idempoten via phonedbId). */
export async function importMappedDevice(
  phonedbId: number,
  m: MappedDevice,
  brandName: string,
  hooks: ImportHooks = {},
): Promise<{ model: string; images: string[] }> {
  const brandSlug = slugify(brandName) || `brand-${Date.now()}`;
  const brand = await prisma.brand.upsert({
    where: { name: brandName },
    update: {},
    create: { name: brandName, slug: brandSlug },
  });

  // Unduh gambar utama + seluruh gallery ke public/uploads agar tidak
  // bergantung pada hotlink phonedb.net (dan gallery ikut tersimpan).
  const deviceSlugBase = deviceSlugFor(brandName, m.model, phonedbId);
  if (m.imageUrls.length > 0) hooks.onImagesStart?.(m.imageUrls.length);
  const { imageUrl, images } = await downloadDeviceImages(
    deviceSlugBase,
    m.imageUrls,
    hooks.onImageProgress,
  );

  hooks.onSaving?.(images);

  // Ekstrak canonical name & variant names (Fase 1)
  const { canonical: canonicalName, variants: variantNames } = parseCanonical(brandName, m.model);

  const data = {
    phonedbId,
    brandId: brand.id,
    model: m.model,
    year: m.year,
    status: 'released',
    imageUrl: imageUrl ?? m.imageUrl,
    images,
    displaySize: m.displaySize,
    displayType: m.displayType,
    displayResolution: m.displayResolution,
    displayRefreshRate: m.displayRefreshRate,
    chipset: m.chipset,
    cpu: m.cpu,
    gpu: m.gpu,
    os: m.os,
    ram: m.ram,
    storage: m.storage,
    rearCamera: m.rearCamera,
    frontCamera: m.frontCamera,
    video: m.video,
    batteryCapacity: m.batteryCapacity,
    charging: m.charging,
    wifi: m.wifi,
    bluetooth: m.bluetooth,
    usb: m.usb,
    nfc: m.nfc,
    has5g: m.has5g,
    sim: m.sim,
    waterResistance: m.waterResistance,
    dimensions: m.dimensions,
    weight: m.weight,
    /** Fitur dari datasheet phonedb.net beserta URL ikonnya. */
    features: m.features as any,
    /** Nama kanonik device tanpa suffix wilayah/edisi/storage. */
    canonicalName: canonicalName || undefined,
    /** Daftar varian sebagai JSON array string. */
    variantNames: variantNames.length > 0 ? variantNames : undefined,
  };

  /**
   * Harga acuan RILIS ditulis ke kolom `releasePrice*`, BUKAN ke `priceIdr`.
   *
   * `priceIdr` adalah harga pasar/manual yang tampil ke publik dan sudah
   * diverifikasi manusia; RRP negara pertama terbit (GBP/CAD/JPY/INR) bukan
   * harga ritel Indonesia. Menyalinnya ke `priceIdr` menghasilkan angka salah
   * ~300x tanpa terlihat salah, dan mengisinya dengan RRP asing lewat konversi
   * otomatis sama-sama menyesatkan.
   */
  const priceData = m.price
    ? {
        releasePriceAmount: m.price.amount,
        releasePriceCurrency: m.price.currency || null,
        releasePriceRaw: m.price.raw || null,
        releasePriceSource: 'phonedb',
        releasePriceAt: new Date(),
      }
    : null;

  // Data untuk CREATE: perangkat baru tanpa harga -> kolom harga null, bukan 0.
  // `priceIdr` sengaja dibiarkan null sampai admin memverifikasi harga pasar.
  const createData = {
    ...data,
    releasePriceAmount: null,
    releasePriceCurrency: null,
    releasePriceRaw: null,
    releasePriceSource: null,
    releasePriceAt: null,
    priceIdr: null,
    priceMaxIdr: null,
    priceSource: null,
    priceUpdatedAt: null,
    ...priceData,
  };

  // Data untuk UPDATE. Kolom harga acuan hanya ikut bila sumber mencantumkannya
  // — re-scrape perangkat lama yang tidak punya harga TIDAK boleh menghapus
  // harga rilis yang sudah tersimpan. `priceIdr` (harga manual admin) juga
  // tidak pernah disentuh.
  const updateData = { ...data, ...priceData };

  // Re-import: baris dengan phonedbId yang sama sudah ada -> PERBARUI.
  //
  // Sebelumnya jalur ini hanya mengembalikan baris pemenang tanpa menulis
  // apa pun, sehingga re-scrape tidak pernah menyegarkan data perangkat
  // yang sudah ada (kolom harga acuan tetap kosong). Slug tidak ikut diubah
  // agar URL yang sudah terindeks tetap stabil.
  const existing = await prisma.device.findUnique({ where: { phonedbId } });
  if (existing) {
    await prisma.device.update({ where: { phonedbId }, data: updateData });
    return { model: m.model, images };
  }

  let deviceSlug = deviceSlugBase;
  const clash = await prisma.device.findUnique({ where: { slug: deviceSlug } });
  if (clash) deviceSlug = `${deviceSlug}-${phonedbId}`;

  try {
    await prisma.device.create({ data: { ...createData, slug: deviceSlug } });
  } catch (e) {
    // P2002 = unique violation: slug atau phonedbId sudah diambil oleh
    // impor paralel yang berlomba dengan check-then-create di atas.
    const code = (e as { code?: string }).code;
    if (code !== 'P2002') throw e;

    const winner = await prisma.device.findUnique({ where: { phonedbId } });
    if (winner) {
      // phonedbId sudah diimpor proses lain → segarkan datanya, jangan diam.
      await prisma.device.update({ where: { phonedbId }, data: updateData });
      return { model: m.model, images };
    }
    // phonedbId belum ada berarti yang bentrok slug → coba slug unik baru.
    const retrySlug = `${deviceSlug}-${phonedbId}-${Date.now().toString(36)}`;
    await prisma.device.create({ data: { ...createData, slug: retrySlug } });
  }

  return { model: m.model, images };
}

/**
 * Bungkus `importMappedDevice` dengan penataan grup varian.
 *
 * Perangkat dengan nama kanonik sama (wilayah × storage) dijadikan satu
 * halaman induk + varian `draft`, supaya katalog tidak menampilkan banyak
 * kartu berjudul sama. Dipisah dari `importMappedDevice` agar fungsi itu tetap
 * murni "tulis satu perangkat" (dan test harganya tidak perlu tahu soal varian).
 */
export async function importAndGroupDevice(
  phonedbId: number,
  m: MappedDevice,
  brandName: string,
  hooks: ImportHooks = {},
): Promise<{ model: string; images: string[]; variant: VariantSyncResult }> {
  const result = await importMappedDevice(phonedbId, m, brandName, hooks);

  let variant: VariantSyncResult = {
    parentId: null,
    parentSlug: null,
    variantCount: 0,
    variantSlugs: [],
    updated: 0,
  };
  try {
    const row = await prisma.device.findUnique({
      where: { phonedbId },
      select: { id: true },
    });
    if (row) variant = await syncVariantGroup(prisma, row.id);
  } catch (e) {
    // Penataan varian tidak boleh menggagalkan impor yang sudah tersimpan.
    console.warn(
      `[variant] gagal menata grup untuk phonedbId ${phonedbId}: ${
        e instanceof Error ? e.message : e
      }`,
    );
  }

  return { ...result, variant };
}