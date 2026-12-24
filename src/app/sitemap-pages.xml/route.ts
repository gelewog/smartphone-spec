import { absoluteUrl } from '@/lib/site-url';
import { buildUrlset, xmlResponse } from '@/lib/sitemap-xml';
import { STATIC_PAGE_ROUTES } from '@/lib/sitemap-data';

/**
 * `/sitemap-pages.xml` — halaman statis yang tidak bergantung data perangkat.
 *
 * `/banding` (alat interaktif) sengaja TIDAK dimasukkan: halamannya `noindex`,
 * dan mengumumkan URL `noindex` di sitemap adalah sinyal yang saling
 * bertentangan. Halaman perbandingan statis ada di `sitemap-compare.xml`.
 */
export const revalidate = 3600;

export function GET() {
  return xmlResponse(buildUrlset(STATIC_PAGE_ROUTES));
}
