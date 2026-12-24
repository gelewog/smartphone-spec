import { absoluteUrl } from '@/lib/site-url';
import { buildUrlset, xmlResponse } from '@/lib/sitemap-xml';
import { getPairCandidates } from '@/lib/compare-data';
import { isIndexablePair } from '@/lib/compare-pair';

/**
 * `/sitemap-compare.xml` — halaman perbandingan statis.
 *
 * Hanya pasangan yang LOLOS ambang yang masuk. Pasangan tipis tetap bisa
 * dibuka (tautan pengguna tidak boleh mati) tapi `noindex`; mengumumkannya di
 * sitemap akan menjadi sinyal yang saling bertentangan dan bisa menurunkan
 * kepercayaan crawler terhadap seluruh sitemap.
 */
export const revalidate = 3600;

export async function GET() {
  const pairs = await getPairCandidates();
  const indexable = pairs.filter((pair) => isIndexablePair(pair.a, pair.b));

  return xmlResponse(
    buildUrlset(
      indexable.map((pair) => ({
        url: absoluteUrl(`/banding/${pair.slug}`),
        changeFrequency: 'weekly' as const,
        priority: 0.6,
      })),
    ),
  );
}
