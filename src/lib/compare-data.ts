import { prisma } from './prisma';
import type { Prisma } from '@prisma/client';
import {
  comparePair,
  parsePairCandidates,
  rankPairsForDevice,
  selectPairCandidates,
  type PairCandidate,
  type PairComparison,
  type PairDevice,
} from './compare-pair';

/**
 * Akses data untuk halaman perbandingan statis.
 *
 * Semua field yang dipakai `comparePair` dipilih eksplisit supaya modul itu
 * bisa dipakai ulang tanpa `include: { brand: true }` yang menarik seluruh
 * kolom Brand.
 */
const PAIR_DEVICE_SELECT = {
  slug: true,
  model: true,
  canonicalName: true,
  year: true,
  status: true,
  displaySize: true,
  displayType: true,
  displayResolution: true,
  displayRefreshRate: true,
  displayProtection: true,
  chipset: true,
  cpu: true,
  gpu: true,
  os: true,
  ram: true,
  storage: true,
  cardSlot: true,
  rearCamera: true,
  frontCamera: true,
  video: true,
  batteryCapacity: true,
  charging: true,
  wifi: true,
  bluetooth: true,
  usb: true,
  has5g: true,
  nfc: true,
  waterResistance: true,
  dimensions: true,
  weight: true,
  build: true,
  colors: true,
  priceIdr: true,
  priceMaxIdr: true,
  priceUpdatedAt: true,
  // Sinyal popularitas untuk kriteria pasangan #3 (ROADMAP §6.1). Tanpa kolom
  // ini di SELECT, `pairRelevance` selalu menerima `undefined` dan kriteria #3
  // diam-diam tidak pernah aktif — test unit tetap hijau karena test menyuntik
  // `views` sendiri, tapi produksi tidak.
  views: true,
  brand: { select: { name: true, slug: true } },
} as const;

/**
 * Prisma mengembalikan `Decimal` untuk kolom harga, sedangkan `PairDevice`
 * memakai `number` supaya modul perbandingan tetap murni (bisa diuji tanpa
 * Prisma). Normalisasi dilakukan di sini — satu tempat, setelah query.
 */
type RawPairDevice = Prisma.DeviceGetPayload<{ select: typeof PAIR_DEVICE_SELECT }>;

function toPairDevice(row: RawPairDevice): PairDevice {
  return {
    ...row,
    priceIdr: row.priceIdr != null ? row.priceIdr.toNumber() : null,
    priceMaxIdr: row.priceMaxIdr != null ? row.priceMaxIdr.toNumber() : null,
  };
}

/** Semua perangkat published, terurut deterministik (penting untuk sitemap). */
export async function getPublishedPairDevices(): Promise<PairDevice[]> {
  const rows = await prisma.device.findMany({
    where: { visibility: 'published' },
    orderBy: { slug: 'asc' },
    select: PAIR_DEVICE_SELECT,
  });
  return rows.map(toPairDevice);
}

/** Daftar pasangan yang layak jadi halaman statis. */
export async function getPairCandidates(): Promise<PairCandidate[]> {
  return selectPairCandidates(await getPublishedPairDevices());
}

/**
 * Cari perbandingan dari slug pasangan di URL.
 *
 * Slug perangkat boleh mengandung `-vs-`, jadi setiap kemungkinan pemisahan
 * diverifikasi ke database. Hasilnya `null` bila tidak ada kombinasi yang
 * cocok dengan dua perangkat published — pemanggil lalu `notFound()`.
 *
 * Slug yang urutannya terbalik (`b-vs-a`) tetap dilayani, tapi pemanggil
 * sebaiknya me-redirect ke slug kanonis supaya tidak ada dua URL untuk isi
 * yang sama.
 */
export async function getComparisonBySlug(
  rawPair: string,
): Promise<{ comparison: PairComparison; canonical: string; isCanonical: boolean } | null> {
  const candidates = parsePairCandidates(rawPair).filter(({ a, b }) => a !== b);
  if (candidates.length === 0) return null;

  // Kumpulkan semua slug yang mungkin, lalu satu query — bukan satu query per
  // kandidat pemisahan.
  const allSlugs = [...new Set(candidates.flatMap((c) => [c.a, c.b]))];
  const devices = await prisma.device.findMany({
    where: { visibility: 'published', OR: [{ slug: { in: allSlugs } }, { slugHistory: { hasSome: allSlugs } }] },
    select: { ...PAIR_DEVICE_SELECT, slugHistory: true },
  });
  const bySlug = new Map(devices.map((d) => [d.slug, toPairDevice(d)]));
  for (const device of devices) {
    for (const oldSlug of device.slugHistory) {
      if (allSlugs.includes(oldSlug) && !bySlug.has(oldSlug)) bySlug.set(oldSlug, toPairDevice(device));
    }
  }

  for (const { a, b } of candidates) {
    // `x-vs-x` bukan perbandingan — tidak ada yang bisa dibandingkan, dan
    // halamannya akan lolos ambang dengan diffCount 0.
    if (a === b) continue;
    const deviceA = bySlug.get(a);
    const deviceB = bySlug.get(b);
    if (!deviceA || !deviceB || deviceA.slug === deviceB.slug) continue;

    const comparison = comparePair(deviceA, deviceB);
    return {
      comparison,
      canonical: comparison.slug,
      isCanonical: comparison.slug === decodeURIComponent(rawPair),
    };
  }

  return null;
}

/**
 * Pasangan lain yang memuat perangkat tertentu — dipakai sebagai internal link
 * ("bandingkan dengan") di halaman perbandingan maupun halaman detail.
 *
 * Diurutkan berdasarkan relevansi (rilis berdekatan & spesifikasi sebanding),
 * bukan diffCount terbesar — lihat `pairRelevance`.
 */
export async function getPairsForDevice(
  deviceSlug: string,
  limit = 4,
): Promise<PairCandidate[]> {
  return rankPairsForDevice(await getPairCandidates(), deviceSlug, limit);
}
