import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { incrementView } from '@/lib/view-counter';
import { isPrefetchRequest, isTrackableUserAgent } from '@/lib/views';

/**
 * Endpoint pencatat popularitas: POST /api/devices/[slug]/view
 *
 * Dipanggil fire-and-forget dari halaman detail perangkat (lihat
 * `ViewTracker.tsx`). Selalu membalas 204 — termasuk saat permintaan
 * diabaikan — supaya pemanggil tidak perlu menangani error dan tidak ada
 * yang mencoba mengulang.
 *
 * Kenapa POST dan bukan GET: GET pada URL yang mengubah state akan dieksekusi
 * oleh prefetch, crawler, dan cache. POST menutup ketiganya sekaligus.
 *
 * Kenapa route handler, bukan increment di server component halaman detail:
 * halaman itu SSG dengan `revalidate = 3600`. Menulis ke DB di dalamnya
 * berarti (a) hanya terhitung sekali per jam per proses build, dan (b)
 * memaksa halaman jadi dinamis — kehilangan seluruh manfaat ISR yang sudah
 * dibangun di Fase 0.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;

  // Prefetch Next.js: setiap <Link> yang terlihat di viewport memicu ini.
  // Tanpa filter, membuka beranda yang memuat 12 kartu perangkat akan
  // "membaca" 12 halaman sekaligus (lihat catatan di src/lib/views.ts).
  if (isPrefetchRequest(request.headers)) {
    return new NextResponse(null, { status: 204 });
  }

  if (!isTrackableUserAgent(request.headers.get('user-agent'))) {
    return new NextResponse(null, { status: 204 });
  }

  // Slug tidak valid / device tidak published → `incrementView` mengembalikan
  // false. Tetap 204: membalas 404 di sini akan memberi tahu pemindai bahwa
  // endpoint ini bisa dipakai untuk menebak slug yang ada.
  await incrementView(prisma, slug);

  return new NextResponse(null, { status: 204 });
}
