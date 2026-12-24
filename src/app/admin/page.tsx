import { prisma } from '@/lib/prisma';
import AdminGate from './AdminGate';
import AdminClient from './AdminClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Admin CMS',
};

export default async function AdminPage() {
  const [devices, brands] = await Promise.all([
    prisma.device.findMany({
      orderBy: [{ brand: { name: 'asc' } }, { model: 'asc' }],
      include: { brand: true },
    }),
    prisma.brand.findMany({ orderBy: { name: 'asc' } }),
  ]);

  return (
    <AdminGate>
      <AdminClient
        devices={devices.map((d) => ({
          id: d.id,
          slug: d.slug,
          model: d.model,
          year: d.year,
          status: d.status,
          imageUrl: d.imageUrl,
          priceIdr: d.priceIdr?.toNumber() ?? null,
          brand: { name: d.brand.name },
        }))}
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
      />
    </AdminGate>
  );
}
