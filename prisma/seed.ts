import { PrismaClient } from '@prisma/client';
import { slugify } from '../src/lib/utils';

const prisma = new PrismaClient();

interface SeedBrand {
  name: string;
  slug: string;
}

interface SeedDevice {
  brand: string;
  model: string;
  year: number;
  status: string;
  imageUrl?: string;
  colors?: string;
  displaySize?: number;
  displayType?: string;
  displayResolution?: string;
  displayRefreshRate?: number;
  displayProtection?: string;
  chipset?: string;
  cpu?: string;
  gpu?: string;
  os?: string;
  ram?: number;
  storage?: number;
  cardSlot?: string;
  rearCamera?: string;
  rearCameraSpec?: string;
  frontCamera?: string;
  video?: string;
  batteryCapacity?: number;
  charging?: string;
  wifi?: string;
  bluetooth?: string;
  usb?: string;
  nfc?: boolean;
  has5g?: boolean;
  sim?: string;
  waterResistance?: string;
  dimensions?: string;
  weight?: number;
  build?: string;
}

const brands: SeedBrand[] = [
  { name: 'Apple', slug: 'apple' },
  { name: 'Samsung', slug: 'samsung' },
  { name: 'Google', slug: 'google' },
  { name: 'Xiaomi', slug: 'xiaomi' },
  { name: 'OnePlus', slug: 'oneplus' },
  { name: 'Sony', slug: 'sony' },
  { name: 'Asus', slug: 'asus' },
  { name: 'Oppo', slug: 'oppo' },
  { name: 'Vivo', slug: 'vivo' },
  { name: 'Nothing', slug: 'nothing' },
];

// Daftar perangkat TIDAK lagi di-hardcode di sini.
//
// Sumber data perangkat adalah phonedb.net, diimpor lewat halaman
// Admin -> Import (src/app/admin/actions.ts) atau scraper terjadwal
// (scripts/phonedb_scrape.py). Seed hanya menyiapkan merek, sehingga
// database tidak pernah berisi perangkat contoh yang tidak berasal dari
// sumber nyata.
const devices: SeedDevice[] = [];

async function main() {
  console.log('Seeding brands...');
  const brandMap: Record<string, string> = {};

  for (const b of brands) {
    const created = await prisma.brand.upsert({
      where: { slug: b.slug },
      update: { name: b.name },
      create: { name: b.name, slug: b.slug },
    });
    brandMap[b.name] = created.id;
  }

  console.log('Seeding devices...');
  for (const d of devices) {
    const brandId = brandMap[d.brand];
    const slug = slugify(`${d.brand}-${d.model}`);
    const data = {
      brandId,
      model: d.model,
      slug,
      year: d.year,
      status: d.status,
      imageUrl: d.imageUrl ?? `/uploads/${slug}.jpg`,
      colors: d.colors ?? null,
      displaySize: d.displaySize ?? null,
      displayType: d.displayType ?? null,
      displayResolution: d.displayResolution ?? null,
      displayRefreshRate: d.displayRefreshRate ?? null,
      displayProtection: d.displayProtection ?? null,
      chipset: d.chipset ?? null,
      cpu: d.cpu ?? null,
      gpu: d.gpu ?? null,
      os: d.os ?? null,
      ram: d.ram ?? null,
      storage: d.storage ?? null,
      // Turunkan dari cardSlot agar tidak ada data kontradiktif.
      storageExpandable: Boolean(d.cardSlot && d.cardSlot.toLowerCase() !== 'tidak'),
      cardSlot: d.cardSlot ?? null,
      rearCamera: d.rearCamera ?? null,
      rearCameraSpec: d.rearCameraSpec ?? null,
      frontCamera: d.frontCamera ?? null,
      video: d.video ?? null,
      batteryCapacity: d.batteryCapacity ?? null,
      charging: d.charging ?? null,
      wifi: d.wifi ?? null,
      bluetooth: d.bluetooth ?? null,
      usb: d.usb ?? null,
      nfc: d.nfc ?? false,
      has5g: d.has5g ?? false,
      sim: d.sim ?? null,
      waterResistance: d.waterResistance ?? null,
      dimensions: d.dimensions ?? null,
      weight: d.weight ?? null,
      build: d.build ?? null,
    };

    await prisma.device.upsert({
      where: { slug },
      update: data,
      create: data,
    });
  }

  const count = await prisma.device.count();
  console.log(`Done. Total devices: ${count}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });