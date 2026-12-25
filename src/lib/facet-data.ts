import { prisma } from './prisma';
import {
  FACETS,
  selectFacetDevices,
  type FacetDef,
  type FacetDevice,
} from './facets';

/**
 * Akses data untuk facet landing page.
 *
 * `priceIdr` bertipe `Decimal` di Prisma, bukan `number`. Konversinya
 * dilakukan di sini — sekali, di batas modul — supaya `facets.ts` tetap murni
 * dan bisa diuji tanpa Prisma sama sekali. Kalau konversi ditaruh di halaman,
 * setiap halaman baru harus mengingatnya, dan cepat atau lambat ada yang lupa
 * sehingga `Decimal` bocor ke perbandingan `>=` dan menghasilkan hasil salah.
 */
const FACET_DEVICE_SELECT = {
  slug: true,
  model: true,
  canonicalName: true,
  year: true,
  imageUrl: true,
  priceIdr: true,
  ram: true,
  storage: true,
  batteryCapacity: true,
  displaySize: true,
  displayRefreshRate: true,
  rearCamera: true,
  chipset: true,
  has5g: true,
  nfc: true,
  brand: { select: { name: true, slug: true } },
} as const;

/** `Decimal | null` → `number | null`. Lihat catatan di atas. */
function toNumber(value: unknown): number | null {
  if (value == null) return null;
  // `Decimal` punya `toNumber()`; number/string ditangani sebagai fallback agar
  // fungsi ini juga aman kalau tipe Prisma berubah di kemudian hari.
  if (typeof value === 'object' && 'toNumber' in (value as object)) {
    return (value as { toNumber: () => number }).toNumber();
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Baris Prisma → `FacetDevice` (Decimal dikonversi di satu tempat). */
function toFacetDevice(row: {
  slug: string;
  model: string;
  canonicalName?: string | null;
  year: number;
  imageUrl: string | null;
  priceIdr: unknown;
  ram: number | null;
  storage: number | null;
  batteryCapacity: number | null;
  displaySize: number | null;
  displayRefreshRate: number | null;
  rearCamera: string | null;
  chipset: string | null;
  has5g: boolean;
  nfc: boolean;
  brand: { name: string; slug: string };
}): FacetDevice {
  return { ...row, priceIdr: toNumber(row.priceIdr) };
}

/** Seluruh device published, terurut deterministik (dipakai sitemap juga). */
export async function getFacetDevices(): Promise<FacetDevice[]> {
  const rows = await prisma.device.findMany({
    where: { visibility: 'published' },
    orderBy: { slug: 'asc' },
    select: FACET_DEVICE_SELECT,
  });

  return rows.map(toFacetDevice);
}

/**
 * `updatedAt` terbaru seluruh dataset published.
 *
 * Dipakai label "terakhir diperbarui" di halaman facet. Query terpisah, bukan
 * `max()` di atas hasil `getFacetDevices()`, karena `FacetDevice` sengaja tidak
 * memuat `updatedAt` — menambahkannya akan memaksa setiap fixture test facet
 * menyertakan tanggal yang tidak dipakai predikat apa pun.
 */
export async function getLastUpdated(): Promise<Date> {
  const agg = await prisma.device.aggregate({
    where: { visibility: 'published' },
    _max: { updatedAt: true },
  });
  return agg._max.updatedAt ?? new Date(0);
}

export interface FacetPageData {
  facet: FacetDef;
  devices: FacetDevice[];
  totalPublished: number;
  /** Tanggal data terbaru — dipakai label "diperbarui". */
  lastUpdated: Date;
}

/**
 * Data satu facet. Mengembalikan `null` bila slug tidak dikenal — pemanggil
 * memanggil `notFound()`. Facet yang sah tapi kosong tetap dikembalikan
 * (dengan `devices: []`) supaya halaman bisa menjelaskan keadaannya alih-alih
 * 404; 404 untuk halaman yang sah merusak tautan internal.
 */
export async function getFacetPageData(slug: string): Promise<FacetPageData | null> {
  const facet = FACETS.find((f) => f.slug === slug);
  if (!facet) return null;

  const [all, lastUpdated] = await Promise.all([getFacetDevices(), getLastUpdated()]);

  return {
    facet,
    devices: selectFacetDevices(facet, all),
    totalPublished: all.length,
    lastUpdated,
  };
}

/**
 * Jumlah device per facet — satu query untuk semua facet.
 *
 * Dipakai halaman indeks `/hp` dan sitemap. Menghitung per facet dengan query
 * sendiri berarti 8 query untuk data yang sama.
 */
export async function getFacetCounts(): Promise<{ facet: FacetDef; count: number }[]> {
  const all = await getFacetDevices();
  return FACETS.map((facet) => ({
    facet,
    count: all.filter(facet.match).length,
  }));
}

/**
 * Facet yang punya isi untuk satu merek — dipakai hub merek (§6.3).
 *
 * Tautan dari hub merek ke facet yang kosong untuk merek itu adalah tautan
 * yang mengecewakan: pengunjung mengira akan melihat HP 5G merek tersebut,
 * yang ia dapat daftar kosong. Karena itu facet tanpa perangkat merek ini
 * dibuang di sini, bukan di halaman.
 */
export async function getFacetsForBrand(
  brandSlug: string,
): Promise<{ facet: FacetDef; count: number }[]> {
  const rows = await prisma.device.findMany({
    where: { visibility: 'published', brand: { slug: brandSlug } },
    orderBy: { slug: 'asc' },
    select: FACET_DEVICE_SELECT,
  });
  const devices = rows.map(toFacetDevice);

  return FACETS.map((facet) => ({
    facet,
    count: devices.filter(facet.match).length,
  })).filter((entry) => entry.count > 0);
}
