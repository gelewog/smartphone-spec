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
    /** Nama kanonik device tanpa suffix wilayah/edisi/storage. */
    canonicalName: canonicalName || undefined,
    /** Daftar varian sebagai JSON array string. */
    variantNames: variantNames.length > 0 ? variantNames : undefined,
    /**
     * Harga disimpan APA ADANYA beserta mata uangnya, TIDAK dikonversi.
     *
     * `priceIdr` sengaja tetap null: sumbernya RRP negara pertama terbit
     * (GBP/CAD/JPY/...), dan menyalinnya ke kolom Rupiah akan menghasilkan
     * angka salah tanpa terlihat salah. Konversi dilakukan terpisah dengan
     * kurs yang tercatat, sehingga bisa diaudit dan diperbaiki.
     */
    priceAmount: m.price ? m.price.amount : null,
    priceCurrency: m.price?.currency || null,
    priceSource: m.price ? 'phonedb' : null,
    priceIdr: null,
    priceUpdatedAt: m.price ? new Date() : null,
  };

  let deviceSlug = deviceSlugBase;
  const clash = await prisma.device.findUnique({ where: { slug: deviceSlug } });
  if (clash) deviceSlug = `${deviceSlug}-${phonedbId}`;

  try {
    await prisma.device.create({ data: { ...data, slug: deviceSlug } });
  } catch (e) {
    // P2002 = unique violation: slug atau phonedbId sudah diambil oleh
    // impor paralel yang berlomba dengan check-then-create di atas.
    const code = (e as { code?: string }).code;
    if (code !== 'P2002') throw e;

    const winner = await prisma.device.findUnique({ where: { phonedbId } });
    if (winner) {
      // phonedbId sudah diimpor proses lain → idempoten, anggap sukses.
      return { model: winner.model, images };
    }
    // phonedbId belum ada berarti yang bentrok slug → coba slug unik baru.
    const retrySlug = `${deviceSlug}-${phonedbId}-${Date.now().toString(36)}`;
    await prisma.device.create({ data: { ...data, slug: retrySlug } });
  }

  return { model: m.model, images };
}
