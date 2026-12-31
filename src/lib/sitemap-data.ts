import { prisma } from '@/lib/prisma';
import { absoluteUrl } from '@/lib/site-url';
import type { SitemapEntry } from './sitemap-xml';

/**
 * Sumber data untuk sitemap bertingkat (ROADMAP §6.4).
 *
 * Semua daftar URL di sini diturunkan dari sumber yang SAMA dengan
 * `generateStaticParams` halaman masing-masing. Itu bukan kerapian — kalau
 * sitemap menghitung daftar sendiri, cepat atau lambat ada URL yang diumumkan
 * ke Google tapi tidak pernah dibangun (404 di indeks), atau sebaliknya halaman
 * yang dibangun tapi tidak pernah diumumkan.
 */

/** Tanggal `updatedAt` terbaru seluruh dataset published. */
export async function lastDataUpdate(): Promise<Date | undefined> {
  const agg = await prisma.device.aggregate({
    where: { visibility: 'published' },
    _max: { updatedAt: true },
  });
  return agg._max.updatedAt ?? undefined;
}

/** Halaman statis yang tidak bergantung data. */
export const STATIC_PAGE_ROUTES: SitemapEntry[] = [
  { url: absoluteUrl('/'), changeFrequency: 'daily', priority: 1 },
  { url: absoluteUrl('/katalog'), changeFrequency: 'daily', priority: 0.9 },
  { url: absoluteUrl('/hp'), changeFrequency: 'weekly', priority: 0.9 },
  { url: absoluteUrl('/merek'), changeFrequency: 'weekly', priority: 0.8 },
  { url: absoluteUrl('/artikel'), changeFrequency: 'daily', priority: 0.7 },
  { url: absoluteUrl('/banding'), changeFrequency: 'monthly', priority: 0.6 },
  { url: absoluteUrl('/panduan'), changeFrequency: 'monthly', priority: 0.5 },
  { url: absoluteUrl('/tentang'), changeFrequency: 'yearly', priority: 0.4 },
  { url: absoluteUrl('/dokumentasi'), changeFrequency: 'monthly', priority: 0.4 },
];
