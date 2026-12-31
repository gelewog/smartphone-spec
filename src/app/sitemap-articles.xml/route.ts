import { articleLastModified, listPublicArticleSlugs } from '@/lib/article';
import { absoluteUrl } from '@/lib/site-url';
import { buildUrlset, xmlResponse } from '@/lib/sitemap-xml';

/**
 * `/sitemap-articles.xml` — artikel editorial (ROADMAP §7.1).
 *
 * Daftar slug diambil dari `listPublicArticleSlugs()` — helper yang SAMA
 * dipakai `generateStaticParams` halaman detail. Kalau sitemap menghitung
 * daftar sendiri, draft bisa lolos ke sitemap (diundang ke indeks) atau
 * artikel terbit tidak pernah diumumkan.
 *
 * `lastmod` memakai `updatedAt` terbaru artikel publik, bukan waktu build.
 */
export const revalidate = 3600;

export async function GET() {
  const [slugs, lastModified] = await Promise.all([
    listPublicArticleSlugs(),
    articleLastModified(),
  ]);

  return xmlResponse(
    buildUrlset([
      {
        url: absoluteUrl('/artikel'),
        lastModified,
        changeFrequency: 'daily',
        priority: 0.8,
      },
      ...slugs.map((slug) => ({
        url: absoluteUrl(`/artikel/${slug}`),
        lastModified,
        changeFrequency: 'monthly' as const,
        priority: 0.6,
      })),
    ]),
  );
}
