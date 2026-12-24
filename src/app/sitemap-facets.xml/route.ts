import { absoluteUrl } from '@/lib/site-url';
import { buildUrlset, xmlResponse } from '@/lib/sitemap-xml';
import { FACET_SLUGS } from '@/lib/facets';
import { lastDataUpdate } from '@/lib/sitemap-data';

/**
 * `/sitemap-facets.xml` — indeks panduan `/hp` + kedelapan facet.
 *
 * Facet yang kosong TETAP dimasukkan: halamannya sah dan punya konten asli
 * (intro, kriteria, FAQ), hanya daftar perangkatnya kosong sementara. Itu
 * berbeda dari halaman tipis — dan menghapusnya dari sitemap berarti Google
 * tidak akan menemukannya lagi saat data perangkat bertambah.
 */
export const revalidate = 3600;

export async function GET() {
  const lastData = await lastDataUpdate();

  return xmlResponse(
    buildUrlset([
      {
        url: absoluteUrl('/hp'),
        lastModified: lastData,
        changeFrequency: 'weekly' as const,
        priority: 0.9,
      },
      ...FACET_SLUGS.map((slug) => ({
        url: absoluteUrl(`/hp/${slug}`),
        lastModified: lastData,
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      })),
    ]),
  );
}
