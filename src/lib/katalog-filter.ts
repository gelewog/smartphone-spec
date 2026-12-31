/**
 * Penyusun predikat filter katalog — modul MURNI (bisa diuji tanpa Next/DB).
 *
 * Kenapa ada: setelah penggabungan varian, satu perangkat hanya punya SATU
 * baris `published`; saudara wilayah/storage-nya berstatus `draft` dan menempel
 * lewat `variantOfId`. Contoh nyata: "Redmi A7 Pro 4G" `published` = 64 GB,
 * sedangkan varian 128 GB `draft`.
 *
 * Akibatnya filter `storage=128` yang hanya menyaring kolom baris induk
 * mengembalikan nol hasil — padahal perangkat dengan storage itu ada. Karena
 * itu filter spesifikasi harus cocok ke barisnya sendiri ATAU ke salah satu
 * variannya.
 */
import type { Prisma } from '@prisma/client';

export interface SpecFilterParams {
  ram?: number | null;
  storage?: number | null;
  screenMin?: number | null;
  screenMax?: number | null;
  batteryMin?: number | null;
  has5g?: boolean;
  hasNfc?: boolean;
}

/**
 * Predikat spesifikasi untuk SATU baris device.
 * Mengembalikan objek kosong bila tidak ada filter — pemanggil tidak boleh
 * memasang `OR` kosong (itu akan cocok dengan semua baris).
 */
export function buildSpecFilter(sp: SpecFilterParams): Prisma.DeviceWhereInput {
  const f: Prisma.DeviceWhereInput = {};
  if (sp.ram != null) f.ram = sp.ram;
  if (sp.storage != null) f.storage = sp.storage;

  if (sp.screenMin != null || sp.screenMax != null) {
    f.displaySize = {};
    if (sp.screenMin != null) f.displaySize.gte = sp.screenMin;
    if (sp.screenMax != null) f.displaySize.lte = sp.screenMax;
  }

  if (sp.batteryMin != null) f.batteryCapacity = { gte: sp.batteryMin };
  if (sp.has5g) f.has5g = true;
  if (sp.hasNfc) f.nfc = true;
  return f;
}

/**
 * Pasang predikat spesifikasi ke `where` sehingga varian `draft` ikut cocok.
 *
 * `OR: [ own, { variants: { some: own } } ]` — predikat yang sama dipakai dua
 * kali dengan sengaja: filter gabungan (mis. storage 128 + NFC) harus terpenuhi
 * oleh SATU baris varian yang sama, bukan storage di varian A dan NFC di
 * varian B.
 */
export function withVariantMatch(
  where: Prisma.DeviceWhereInput,
  specFilter: Prisma.DeviceWhereInput,
): Prisma.DeviceWhereInput {
  if (Object.keys(specFilter).length === 0) return where;
  return { ...where, OR: [specFilter, { variants: { some: specFilter } }] };
}

/**
 * Filter visibility untuk opsi dropdown RAM/storage.
 *
 * Varian `draft` harus ikut dihitung (128 GB hanya ada di varian), `archived`
 * tidak (PDA pra-2006 tidak boleh menawarkan nilai yang tak bisa dipilih).
 */
export const FILTER_OPTION_VISIBILITY: Prisma.DeviceWhereInput['visibility'] = {
  not: 'archived',
};
