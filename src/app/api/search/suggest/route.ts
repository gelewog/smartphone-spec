import { NextResponse } from 'next/server';
import {
  MIN_QUERY_LENGTH,
  fuzzySearchQuery,
  type FuzzyHit,
} from '@/lib/fuzzy-search';
import { findFuzzyDevices } from '@/lib/fuzzy-search-run';
import { deviceModelName } from '@/lib/device-name';

/**
 * Endpoint API publik: GET /api/search/suggest?q=<teks>
 *
 * Autocomplete kolom pencarian header. Sengaja endpoint terpisah dari
 * /api/devices — kontrak endpoint itu adalah "ambil per slug" (parameter
 * `slugs` wajib), sedangkan suggest butuh pencarian teks + respons ringan.
 *
 * Batasan: maksimal 8 saran, tanggapan di-cache 60 detik (data katalog
 * jarang berubah; cache header sama seperti /api/devices).
 *
 * Pencarian memakai pg_trgm (Fase 1 §5.4) supaya typo seperti "ipone 16"
 * tetap menemukan iPhone 16. Sebelumnya endpoint ini hanya `ILIKE %q%`, jadi
 * salah ketik satu huruf = nol hasil.
 */

const MAX_SUGGESTIONS = 8;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q')?.trim() ?? '';

  // Tanpa query: jangan query database — dropdown memang tidak tampil.
  if (q.length < MIN_QUERY_LENGTH) {
    return NextResponse.json({ count: 0, suggestions: [] });
  }

  // Satu query SQL: substring + trigram, sudah diperingkat. Sengaja tidak
  // dipecah jadi dua query Prisma lalu digabung di JS — penggabungan di JS
  // kehilangan urutan skor dan memaksa dua kali round-trip.
  //
  // Lewat `findFuzzyDevices`, bukan `prisma.$queryRaw` langsung: operator
  // trigram membaca ambangnya dari GUC sesi, dan helper itu yang mem-pin-nya
  // di dalam transaksi yang sama.
  const hits = await findFuzzyDevices(
    fuzzySearchQuery(q, MAX_SUGGESTIONS),
  );

  return NextResponse.json(
    {
      count: hits.length,
      suggestions: hits.map((d) => ({
        slug: d.slug,
        brand: d.brandName,
        model: deviceModelName({
          brandName: d.brandName,
          model: d.model,
          canonicalName: d.canonicalName,
        }),
        canonicalName: d.canonicalName || undefined,
        imageUrl: d.imageUrl,
        url: `/perangkat/${d.slug}`,
      })),
    },
    { headers: { 'Cache-Control': 'public, max-age=60' } },
  );
}
