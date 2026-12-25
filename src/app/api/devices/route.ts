import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { deviceModelName } from '@/lib/device-name';

/**
 * Endpoint API publik: GET /api/devices?slugs=slug-a,slug-b
 *
 * Dipakai halaman /favorit (client-side) untuk mengambil data perangkat
 * dari slug yang tersimpan di localStorage. Juga berfungsi sebagai seed
 * API publik untuk integrator (lihat /api — dokumentasi).
 *
 * Batasan: maksimal 50 slug per permintaan, tanggapan selalu JSON.
 */

const MAX_SLUGS = 50;

const SELECT = {
  slug: true,
  brand: { select: { name: true, slug: true } },
  model: true,
  canonicalName: true,
  year: true,
  status: true,
  imageUrl: true,
  displaySize: true,
  ram: true,
  storage: true,
  batteryCapacity: true,
  has5g: true,
  nfc: true,
} as const;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const slugsParam = searchParams.get('slugs') ?? '';
  const slugs = [
    ...new Set(
      slugsParam
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    ),
  ].slice(0, MAX_SLUGS);

  if (slugs.length === 0) {
    return NextResponse.json(
      { error: 'Parameter "slugs" wajib diisi (dipisah koma, maks 50).' },
      { status: 400 },
    );
  }

  const devices = await prisma.device.findMany({
    // Varian draft dan device arsip tidak diekspos lewat API publik.
    where: { slug: { in: slugs }, visibility: 'published' },
    select: SELECT,
  });

  // Pertahankan urutan permintaan (slug yang tidak ada di DB dihilangkan).
  const bySlug = new Map(devices.map((d) => [d.slug, d]));
  const ordered = slugs
    .map((slug) => bySlug.get(slug))
    .filter((d) => d != null)
    .map((d) => ({
      ...d,
      // Nama tampilan siap pakai: bentuk ringkas, bukan judul scrape mentah.
      displayModel: deviceModelName({
        brandName: d.brand.name,
        model: d.model,
        canonicalName: d.canonicalName,
      }),
      // Perkaya dengan ringkasan spesifikasi siap tampil.
      display: d.displaySize != null ? `${d.displaySize}"` : null,
      ram: d.ram != null ? `${d.ram} GB` : null,
      storage: d.storage != null ? (d.storage >= 1024 ? '1 TB' : `${d.storage} GB`) : null,
      battery: d.batteryCapacity != null ? `${d.batteryCapacity} mAh` : null,
      url: `/perangkat/${d.slug}`,
    }));

  return NextResponse.json(
    { count: ordered.length, devices: ordered },
    { headers: { 'Cache-Control': 'public, max-age=60' } },
  );
}
