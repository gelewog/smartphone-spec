/**
 * Verifikasi Task 2 (sekali pakai) — buktikan acceptance criteria:
 *  1. Device yang diisi punya `priceIdr > 0` + `priceUpdatedAt` + `priceSource`.
 *  2. Urutan sort `termurah` benar (nulls last).
 *  3. `offerPrice()` mengeluarkan angka untuk yang berharga (JSON-LD `offers`
 *     hanya dikirim lewat gerbang ini).
 *  4. Tidak ada nilai 0 / negatif yang bisa tampil sebagai "Rp 0".
 *
 *   npx tsx scripts/qa/verify_task2_prices.ts
 */
import { PrismaClient } from '@prisma/client';
import { offerPrice, formatIdrRange, priceFreshness } from '../../src/lib/price';

const prisma = new PrismaClient();
const now = new Date();

async function main() {
  const rows = await prisma.device.findMany({
    where: { visibility: 'published' },
    select: {
      slug: true, canonicalName: true, priceIdr: true, priceMaxIdr: true,
      priceSource: true, priceUpdatedAt: true,
    },
    orderBy: [{ priceIdr: { sort: 'asc', nulls: 'last' } }, { canonicalName: 'asc' }],
  });

  console.log('=== Urutan katalog (sort=termurah, nulls last) ===');
  let prev = -1;
  let orderOk = true;
  for (const r of rows) {
    const idr = r.priceIdr === null ? null : Number(r.priceIdr);
    const offer = offerPrice(r, now);
    const fresh = priceFreshness(r.priceUpdatedAt, now);
    const label = formatIdrRange(r.priceIdr, r.priceMaxIdr);
    if (idr !== null) {
      if (idr <= 0) orderOk = false;
      if (idr < prev) orderOk = false;
      prev = idr;
    }
    console.log(
      [
        (r.canonicalName ?? '').padEnd(22),
        (label ?? 'belum tersedia').padEnd(34),
        offer ? `offers=Rp${offer.price.toLocaleString('id-ID')}` : 'offers=TIDAK DIKIRIM',
        r.priceSource ?? '-',
        fresh.stale ? 'BASI' : 'segar',
      ].join(' | '),
    );
  }

  const priced = rows.filter((r) => r.priceIdr !== null);
  const missingMeta = priced.filter((r) => !r.priceSource || !r.priceUpdatedAt);
  const zeroOrNeg = priced.filter((r) => Number(r.priceIdr) <= 0);
  const withOffers = priced.filter((r) => offerPrice(r, now) !== null);

  console.log('\n=== Ringkasan ===');
  console.log('published            :', rows.length);
  console.log('punya priceIdr       :', priced.length);
  console.log('offers dikirim       :', withOffers.length);
  console.log('tanpa metadata harga :', missingMeta.length, missingMeta.length ? '❌' : '✅');
  console.log('nilai 0 / negatif    :', zeroOrNeg.length, zeroOrNeg.length ? '❌' : '✅');
  console.log('urutan sort benar    :', orderOk ? '✅' : '❌');

  if (priced.length !== withOffers.length) {
    console.log('\n⚠ ada harga tersimpan tapi offers tidak dikirim (kemungkinan basi):');
    for (const r of priced) {
      if (offerPrice(r, now) === null) {
        console.log('  -', r.canonicalName, priceFreshness(r.priceUpdatedAt, now));
      }
    }
  }

  await prisma.$disconnect();
}

main();
