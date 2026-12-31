import { prisma } from '@/lib/prisma';
import { buildCompareCategories } from './compare';
import BandingClient from './BandingClient';

export const dynamic = 'force-dynamic';

/** Batas perangkat berdampingan — tabel tetap terbaca di 320px. */
const MAX_DEVICES = 3;

export const metadata = {
  title: 'Bandingkan smartphone',
  description:
    'Bandingkan spesifikasi hingga 3 smartphone berdampingan. Baris yang berbeda disorot otomatis, hasilnya bisa diunduh sebagai CSV atau JSON.',
  alternates: { canonical: '/banding' },
  // Halaman ini membaca `?slug=` — isinya berbeda untuk setiap kombinasi query
  // string yang tak terbatas, jadi tidak boleh masuk indeks. Versi yang layak
  // diindeks ada di `/banding/[pair]` (satu URL per pasangan, ada teks asli).
  robots: { index: false, follow: true },
};

export default async function BandingPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string | string[] }>;
}) {
  const sp = await searchParams;
  const rawSlugs = Array.isArray(sp.slug) ? sp.slug : sp.slug ? [sp.slug] : [];

  // Dedupe sambil mempertahankan urutan pilihan pengguna. Tanpa ini,
  // /banding?slug=a&slug=a merender dua kolom perangkat yang sama dan
  // seluruh baris tampak identik (tidak ada selisih untuk disorot).
  const requestedSlugs = Array.from(new Set(rawSlugs.filter(Boolean)));

  const allDevices = await prisma.device.findMany({
    where: { visibility: 'published' },
    orderBy: [{ brand: { name: 'asc' } }, { model: 'asc' }],
    // Hanya kolom yang dipakai pemilih; payload RSC tetap ringan saat
    // katalog tumbuh.
    select: { slug: true, model: true, canonicalName: true, brand: { select: { name: true } } },
  });

  const selected = await prisma.device.findMany({
    // Varian draft tetap bisa dibuka lewat URL langsung, tapi tidak boleh
    // masuk alat perbandingan — isinya duplikat dan membingungkan.
    where: { slug: { in: requestedSlugs }, visibility: 'published' },
    include: { brand: true },
  });

  // Preserve requested order
  const ordered = requestedSlugs
    .map((s) => selected.find((d) => d.slug === s))
    .filter((d): d is NonNullable<typeof d> => Boolean(d))
    .slice(0, MAX_DEVICES);

  // Slug yang diminta tapi tidak ada di database (mis. tautan lama / typo).
  const missingSlugs = requestedSlugs.filter(
    (s) => !selected.some((d) => d.slug === s),
  );

  // Perangkat valid yang melebihi batas 3 — sebelumnya dibuang diam-diam.
  const overflow = Math.max(
    0,
    requestedSlugs.length - missingSlugs.length - MAX_DEVICES,
  );

  const categories = buildCompareCategories(ordered);

  return (
    <BandingClient
      allDevices={allDevices.map((d) => ({
        slug: d.slug,
        brand: d.brand.name,
        model: d.model,
        canonicalName: d.canonicalName,
      }))}
      selectedDevices={ordered}
      initialCategories={categories}
      missingSlugs={missingSlugs}
      overflow={overflow}
      maxDevices={MAX_DEVICES}
    />
  );
}