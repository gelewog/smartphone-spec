import fs from 'fs';
import { PrismaClient } from '@prisma/client';

const env = {};
for (const raw of fs.readFileSync('.env', 'utf8').split('\n')) {
  const line = raw.trim();
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const i = line.indexOf('=');
  env[line.slice(0, i)] = line.slice(i + 1).replace(/^['"]|['"]$/g, '');
}
process.env.DATABASE_URL = env.DATABASE_URL;

const p = new PrismaClient();
const out = {
  devices: await p.device.count(),
  brands: await p.brand.count(),
  has5g: await p.device.count({ where: { has5g: true } }),
  nfc: await p.device.count({ where: { nfc: true } }),
  upcoming: await p.device.count({ where: { status: 'upcoming' } }),
  discontinued: await p.device.count({ where: { status: 'discontinued' } }),
  noImage: await p.device.count({ where: { imageUrl: null } }),
  noPrice: await p.device.count({ where: { price: null } }),
};
console.log(JSON.stringify(out, null, 2));
const brands = await p.brand.findMany({
  orderBy: { name: 'asc' },
  select: { name: true, _count: { select: { devices: true } } },
});
console.log(brands.map((b) => `${b.name}:${b._count.devices}`).join(', '));
const sample = await p.device.findMany({
  take: 3,
  select: { model: true, year: true, price: true, status: true, imageUrl: true },
});
console.log(sample);
await p.$disconnect();
