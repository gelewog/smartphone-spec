/**
 * Verifikasi Task 1 (sekali pakai): buktikan `convertRef()` benar-benar
 * membaca kurs dari tabel `FxRate` di DB dan mengembalikan angka Rupiah
 * (bukan `null`) untuk RRP asing yang ada di 17 device published.
 */
import { PrismaClient } from '@prisma/client';
import { loadFxRates } from '../../src/lib/fx-db';
import { convertRefWithFx, fxAvailability, FX_STALE_DAYS } from '../../src/lib/fx';

const prisma = new PrismaClient();

async function main() {
  const fx = await loadFxRates(prisma);
  console.log('=== FxContext dari DB ===');
  console.log('asOf   :', fx.asOf);
  console.log('codes  :', Object.keys(fx.rates).length, 'segar');
  console.log('stale  :', fx.stale.length ? fx.stale.join(',') : '(tidak ada)');
  console.log('FX_STALE_DAYS =', FX_STALE_DAYS);

  const devices = await prisma.device.findMany({
    where: { visibility: 'published', releasePriceAmount: { not: null } },
    select: {
      slug: true,
      canonicalName: true,
      releasePriceAmount: true,
      releasePriceCurrency: true,
      priceIdr: true,
    },
    orderBy: { canonicalName: 'asc' },
  });

  console.log(`\n=== Konversi ${devices.length} device published ber-RRP ===`);
  let ok = 0;
  let nulls = 0;
  for (const d of devices) {
    const amount =
      d.releasePriceAmount === null ? null : Number(d.releasePriceAmount);
    const idr = convertRefWithFx(amount, d.releasePriceCurrency, fx);
    const avail = fxAvailability(amount, d.releasePriceCurrency, fx);
    const label = `${d.canonicalName} [${d.releasePriceCurrency} ${amount}]`;
    if (idr === null) {
      nulls += 1;
      console.log(`  NULL  ${label}  avail=${avail}`);
    } else {
      ok += 1;
      console.log(
        `  OK    ${label}  → Rp ${Math.round(idr).toLocaleString('id-ID')}  avail=${avail}`,
      );
    }
  }
  console.log(`\nRingkasan: ${ok} terkonversi, ${nulls} null`);

  // Acceptance eksplisit dari plan: 1949 GBP harus masuk akal.
  const gbp = convertRefWithFx(1949, 'GBP', fx);
  console.log(`\nAcceptance "1949 GBP": Rp ${gbp === null ? 'NULL' : Math.round(gbp).toLocaleString('id-ID')}`);

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('GAGAL:', e);
  await prisma.$disconnect();
  process.exit(1);
});
