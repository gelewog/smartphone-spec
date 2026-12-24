import { prisma } from '@/lib/prisma';
import { absoluteUrl } from '@/lib/site-url';
import { buildUrlset, xmlResponse } from '@/lib/sitemap-xml';

/**
 * `/sitemap-brands.xml` — hub merek yang punya minimal satu perangkat published.
 *
 * Merek tanpa perangkat published TIDAK dimasukkan: `/merek/[slug]` memanggil
 * `notFound()` untuk kondisi itu, jadi mengumumkannya di sitemap berarti
 * mengundang Google meng-crawl 404.
 */
export const revalidate = 3600;

export async function GET() {
  const brands = await prisma.brand.findMany({
    where: { devices: { some: { visibility: 'published' } } },
    select: { slug: true, updatedAt: true },
    orderBy: { name: 'asc' },
  });

  return xmlResponse(
    buildUrlset(
      brands.map((brand) => ({
        url: absoluteUrl(`/merek/${brand.slug}`),
        lastModified: brand.updatedAt,
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      })),
    ),
  );
}
