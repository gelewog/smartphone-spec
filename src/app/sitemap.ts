import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { absoluteUrl } from '@/lib/site-url';

export const revalidate = 3600;

const STATIC_ROUTES = [
  '/',
  '/katalog',
  '/banding',
  '/merek',
  '/panduan',
  '/tentang',
  '/dokumentasi',
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const devices = await prisma.device.findMany({
    where: { visibility: 'published' },
    select: { slug: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' },
  });

  return [
    ...STATIC_ROUTES.map((route) => ({
      url: absoluteUrl(route),
      lastModified: new Date(),
      changeFrequency: route === '/' || route === '/katalog' ? 'daily' as const : 'monthly' as const,
      priority: route === '/' ? 1 : 0.7,
    })),
    ...devices.map((device) => ({
      url: absoluteUrl(`/perangkat/${device.slug}`),
      lastModified: device.updatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
