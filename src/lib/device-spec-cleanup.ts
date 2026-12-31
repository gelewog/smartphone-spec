/**
 * Kontrak kolom yang dibersihkan saat "reset spesifikasi teknis".
 *
 * Dipakai oleh `scripts/cleanup_device_specs.ts` (runner) dan diuji oleh
 * `tests/device-spec-cleanup.test.ts`. Semua kolom di sini adalah kolom
 * SPESIFIKASI TEKNIS device. Kolom identitas & data pendukung TIDAK boleh
 * muncul di sini — itu adalah aturan yang diuji secara eksplisit.
 */

/**
 * Kolom spesifikasi yang di-null-kan saat reset.
 * (semua tipe nullable di schema Prisma)
 */
export const SPEC_NULL_FIELDS = [
  // Display
  'displaySize',
  'displayType',
  'displayResolution',
  'displayRefreshRate',
  'displayProtection',
  // Platform
  'chipset',
  'cpu',
  'gpu',
  'os',
  // Memory
  'ram',
  'storage',
  'cardSlot',
  // Camera
  'rearCamera',
  'rearCameraSpec',
  'frontCamera',
  'video',
  // Battery
  'batteryCapacity',
  'charging',
  // Comms
  'wifi',
  'bluetooth',
  'usb',
  'sim',
  'waterResistance',
  // Body
  'dimensions',
  'weight',
  'build',
] as const;

/**
 * Kolom boolean spesifikasi yang di-reset ke `false` saat reset
 * (bukan null, karena schema-nya non-nullable dengan default).
 */
export const SPEC_FALSE_FIELDS = ['storageExpandable', 'nfc', 'has5g'] as const;

/** Seluruh kolom yang disentuh saat reset spesifikasi teknis. */
export const SPEC_CLEARED_FIELDS = [
  ...SPEC_NULL_FIELDS,
  ...SPEC_FALSE_FIELDS,
] as const;

/**
 * Data `updateMany` yang dikirim Prisma untuk membersihkan spesifikasi.
 * Dibentuk di satu tempat agar runner & test memakai representasi yang sama.
 */
export function buildSpecClearData(): Record<string, null | false> {
  const data: Record<string, null | false> = {};
  for (const field of SPEC_NULL_FIELDS) data[field] = null;
  for (const field of SPEC_FALSE_FIELDS) data[field] = false;
  return data;
}

/**
 * Kolom yang DILARANG ikut terhapus oleh reset: identitas, relasi/turunan,
 * harga, gambar, warna, dan kanonisasi. Test memastikan tidak ada irisan.
 */
export const PRESERVED_FIELDS = [
  'id',
  'slug',
  'brandId',
  'model',
  'visibility',
  'variantOfId',
  'year',
  'status',
  'imageUrl',
  'images',
  'colors',
  'phonedbId',
  // Harga acuan rilis (PhoneDB) — fakta sumber, bukan spesifikasi teknis.
  'releasePriceAmount',
  'releasePriceCurrency',
  'releasePriceRaw',
  'releasePriceSource',
  'releasePriceAt',
  // Harga manual admin (prioritas utama UI publik).
  'priceIdr',
  'priceMaxIdr',
  'priceSource',
  'priceUpdatedAt',
  // Estimasi pasar (median marketplace).
  'marketPriceIdr',
  'marketPriceUpdatedAt',
  'marketPriceSampleCount',
  'canonicalName',
  'variantNames',
  'createdAt',
  'updatedAt',
] as const;