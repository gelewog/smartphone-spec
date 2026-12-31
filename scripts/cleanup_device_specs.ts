/**
 * Bersihkan spesifikasi teknis semua Device agar siap scraping ulang manual.
 *
 * YANG DIKOSONGKAN (spesifikasi teknis): lihat `src/lib/device-spec-cleanup.ts`
 * — kombinasi kolom nullable yang di-null-kan dan boolean yang di-reset false.
 *
 * YANG DIPERTAHANKAN: identitas (id, slug, brandId, model, visibility,
 * variantOfId, variants, year, status) + pendukung (imageUrl, images, colors,
 * phonedbId, harga, canonicalName, variantNames).
 */
import { PrismaClient } from '@prisma/client';
import { buildSpecClearData } from '../src/lib/device-spec-cleanup';

const prisma = new PrismaClient();

async function main() {
  const before = await prisma.device.count();

  const result = await prisma.device.updateMany({
    data: buildSpecClearData(),
  });

  console.log(`Device dibersihkan: ${result.count}/${before}`);

  // Verifikasi: tidak ada lagi spesifikasi yang tertinggal.
  const withSpec = await prisma.device.findMany({
    where: {
      OR: [
        { displaySize: { not: null } },
        { chipset: { not: null } },
        { ram: { not: null } },
        { batteryCapacity: { not: null } },
        { rearCamera: { not: null } },
        { weight: { not: null } },
        { dimensions: { not: null } },
      ],
    },
    select: { id: true, model: true },
  });

  console.log('Sisa device dengan spesifikasi teknis:', withSpec.length);
  if (withSpec.length) console.log(withSpec);

  // Verifikasi data identitas + pendukung masih ada.
  const sample = await prisma.device.findMany({
    take: 3,
    orderBy: { updatedAt: 'desc' },
    select: {
      model: true,
      canonicalName: true,
      priceIdr: true,
      colors: true,
      brand: { select: { name: true } },
    },
  });
  console.log('\nSampel yang dipertahankan:');
  for (const d of sample) {
    console.log(
      `  [${d.brand.name}] ${d.model} | canonical=${d.canonicalName} | price=${d.priceIdr} | colors=${d.colors}`,
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });