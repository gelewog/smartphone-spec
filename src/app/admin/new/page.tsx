import { prisma } from '@/lib/prisma';
import AdminGate from '../AdminGate';
import DeviceForm from '../DeviceForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Tambah perangkat' };

export default async function NewDevicePage() {
  const brands = await prisma.brand.findMany({ orderBy: { name: 'asc' } });
  return (
    <AdminGate loginRedirect>
      <DeviceForm device={null} brands={brands} />
    </AdminGate>
  );
}
