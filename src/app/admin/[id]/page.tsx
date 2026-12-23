import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import AdminGate from '../AdminGate';
import DeviceForm from '../DeviceForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Edit perangkat' };

export default async function EditDevicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [device, brands] = await Promise.all([
    prisma.device.findUnique({ where: { id }, include: { brand: true } }),
    prisma.brand.findMany({ orderBy: { name: 'asc' } }),
  ]);
  if (!device) notFound();
  return (
    <AdminGate loginRedirect>
      <DeviceForm device={device} brands={brands} />
    </AdminGate>
  );
}
