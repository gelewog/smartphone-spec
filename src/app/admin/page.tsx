import AdminGate from './AdminGate';
import AdminClient from './AdminClient';
import { prisma } from '@/lib/prisma';
import { loadFxRates } from '@/lib/fx-db';
import { convertRefWithFx, fxAvailability } from '@/lib/fx';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Admin CMS',
};

export default async function AdminPage() {
  const [devices, brands, fx] = await Promise.all([
    prisma.device.findMany({
      orderBy: [{ brand: { name: 'asc' } }, { model: 'asc' }],
      include: { brand: true },
    }),
    prisma.brand.findMany({ orderBy: { name: 'asc' } }),
    // Kurs dari tabel FxRate dipakai sebagai titik awal konversi.
    // `loadFxRates()` tidak pernah melempar: tabel kosong hanya membuat
    // hint konversi hilang, bukan halaman admin mati.
    loadFxRates(prisma),
  ]);

  return (
    <AdminGate>
      <AdminClient
        fxAsOf={fx.asOf}
        fxStaleCount={fx.stale.length}
        devices={devices.map((d) => {
          const amount = d.releasePriceAmount?.toNumber() ?? null;
          const currency = d.releasePriceCurrency;
          return {
            id: d.id,
            slug: d.slug,
            model: d.model,
            year: d.year,
            status: d.status,
            imageUrl: d.imageUrl,
            priceIdr: d.priceIdr?.toNumber() ?? null,
            priceMaxIdr: d.priceMaxIdr?.toNumber() ?? null,
            /** Harga acuan rilis asli dari sumber (mis. 149 EUR) — ditampilkan
             *  di samping harga Rupiah supaya admin bisa memeriksa asalnya. */
            releasePriceAmount: amount,
            releasePriceCurrency: currency,
            priceUpdatedAt: d.priceUpdatedAt ? d.priceUpdatedAt.toISOString() : null,
            priceSource: d.priceSource,
            /**
             * Titik awal konversi kurs (§5.2.1). `null` bila mata uangnya belum
             * punya kurs segar. Angka ini TIDAK disimpan otomatis: RRP negara
             * pertama terbit ≠ harga ritel Indonesia, jadi admin tetap yang
             * memutuskan angka finalnya.
             */
            fxConvertedIdr: convertRefWithFx(amount, currency, fx),
            fxStatus: fxAvailability(amount, currency, fx),
            brand: { name: d.brand.name },
          };
        })}
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
      />
    </AdminGate>
  );
}
