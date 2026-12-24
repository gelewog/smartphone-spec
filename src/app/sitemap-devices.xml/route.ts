import { prisma } from '@/lib/prisma';
import { absoluteUrl } from '@/lib/site-url';
import { buildUrlset, xmlResponse } from '@/lib/sitemap-xml';

/**
 * `/sitemap-devices.xml` — satu URL per perangkat `published`.
 *
 * Sumber yang sama dengan `generateStaticParams` di `/perangkat/[slug]`:
 * `visibility = 'published'`. Perangkat `draft` dan `archived` tidak masuk —
 * keduanya `noindex` atau tidak dirender sama sekali.
 */
export const revalidate = 3600;

export async function GET() {
  const devices = await prisma.device.findMany({
    where: { visibility: 'published' },
    select: { slug: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' },
  });

  return xmlResponse(
    buildUrlset(
      devices.map((device) => ({
        url: absoluteUrl(`/perangkat/${device.slug}`),
        lastModified: device.updatedAt,
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      })),
    ),
  );
}
