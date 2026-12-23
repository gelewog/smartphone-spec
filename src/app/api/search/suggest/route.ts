import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

/**
 * Endpoint API publik: GET /api/search/suggest?q=<teks>
 *
 * Autocomplete kolom pencarian header. Sengaja endpoint terpisah dari
 * /api/devices — kontrak endpoint itu adalah "ambil per slug" (parameter
 * `slugs` wajib), sedangkan suggest butuh pencarian teks + respons ringan.
 *
 * Batasan: maksimal 8 saran, tanggapan di-cache 60 detik (data katalog
 * jarang berubah; cache header sama seperti /api/devices).
 */

const MAX_SUGGESTIONS = 8;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q')?.trim() ?? '';

  // Tanpa query: jangan query database — dropdown memang tidak tampil.
  if (q.length < 2) {
    return NextResponse.json({ count: 0, suggestions: [] });
  }

  const devices = await prisma.device.findMany({
    where: {
      visibility: 'published',
      OR: [
        { model: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { brand: { name: { contains: q, mode: 'insensitive' } } },
      ],
    },
    orderBy: [{ year: 'desc' }, { model: 'asc' }],
    select: {
      slug: true,
      model: true,
      imageUrl: true,
      brand: { select: { name: true } },
    },
    take: MAX_SUGGESTIONS,
  });

  return NextResponse.json(
    {
      count: devices.length,
      suggestions: devices.map((d) => ({
        slug: d.slug,
        brand: d.brand.name,
        model: d.model,
        imageUrl: d.imageUrl,
        url: `/perangkat/${d.slug}`,
      })),
    },
    { headers: { 'Cache-Control': 'public, max-age=60' } },
  );
}
