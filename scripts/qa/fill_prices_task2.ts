/**
 * Isi `priceIdr` untuk device published yang HARGA RESMI INDONESIANYA
 * terverifikasi. Task 2 di `tasks/plan.md`.
 *
 * ATURAN YANG DIPATUHI (ROADMAP §12B)
 * -----------------------------------
 * 1. Yang ditulis hanya harga ritel resmi Indonesia dari sumber yang bisa
 *    disebut. Bukan konversi kurs, bukan RRP negara lain.
 * 2. `priceSource` = 'manual' (bukan 'phonedb') agar importer berikutnya tahu
 *    baris ini diverifikasi manusia dan tidak boleh ditimpa hasil scraping.
 * 3. `priceUpdatedAt` = waktu verifikasi. Tanpa ini `offerPrice()` menolak
 *    mengirim `offers` ke JSON-LD (guardrail 30 hari).
 * 4. `priceMaxIdr` hanya diisi bila memang ada rentang varian dan batas atas
 *    lebih besar dari batas bawah.
 * 5. Device yang TIDAK dijual resmi di Indonesia sengaja DIBIARKAN kosong.
 *    Halaman akan menulis "Harga belum tersedia" — lebih baik daripada angka
 *    karangan. Daftarnya dicetak di akhir sebagai laporan.
 *
 * SUMBER HARGA (diverifikasi 25 Des 2026)
 * ---------------------------------------
 * - Xiaomi/Redmi/Poco: daftar harga toko resmi mi.co.id yang ditelusuri
 *   Kompas Tekno, "Update Harga HP Xiaomi, Redmi, dan Poco 4 Desember 2026".
 * - Samsung Galaxy Z Fold7: Samsung Newsroom Indonesia (harga resmi peluncuran).
 * - Xiaomi 15 Ultra: harga peluncuran Indonesia (detikINET/Antara/CNBC, Mar 2025).
 *
 * Jalankan:
 *   npx tsx scripts/qa/fill_prices_task2.ts --dry-run
 *   npx tsx scripts/qa/fill_prices_task2.ts
 */
import { PrismaClient } from '@prisma/client';

const DRY_RUN = process.argv.includes('--dry-run');
const prisma = new PrismaClient();

interface Verified {
  /** `canonicalName` device published — kunci yang stabil setelah grouping. */
  canonical: string;
  priceIdr: number;
  priceMaxIdr: number | null;
  source: string;
  note: string;
}

const VERIFIED: Verified[] = [
  {
    canonical: 'Redmi A7 Pro 4G',
    priceIdr: 2_299_000,
    priceMaxIdr: 2_599_000,
    source: 'mi.co.id via Kompas Tekno, 4 Des 2026 (4/64 & 4/128)',
    note: 'Cocok dengan angka hasil scrape — scrape benar.',
  },
  {
    canonical: 'Redmi 17 5G',
    priceIdr: 3_999_000,
    priceMaxIdr: 4_499_000,
    source: 'mi.co.id via Kompas Tekno, 4 Des 2026 (6/128 & 6/256)',
    note: 'RRP CN 1399 CNY bukan harga Indonesia; diganti harga resmi ID.',
  },
  {
    canonical: 'Poco C81 Pro 4G',
    priceIdr: 1_849_000,
    priceMaxIdr: 2_449_000,
    source: 'mi.co.id via Kompas Tekno, 4 Des 2026 (4/64 & 4/128)',
    note: 'RRP EU 149 EUR bukan harga Indonesia; diganti harga resmi ID.',
  },
  {
    canonical: 'Galaxy Z Fold7 5G',
    priceIdr: 28_499_000,
    priceMaxIdr: 34_999_000,
    source: 'Samsung Newsroom Indonesia (12/256, 12/512, 16/1TB)',
    note: 'Menyerap 7 SKU (CN/HK/TW, Global, US). RRP 1799 GBP tidak dipakai.',
  },
  {
    canonical: 'Mi 15 5G',
    priceIdr: 11_999_000,
    priceMaxIdr: 12_999_000,
    source: 'Harga peluncuran Xiaomi 15 Indonesia Mar 2025 (12/256 & 12/512)',
    note: 'Canonical "Mi 15 5G" = Xiaomi 15. Varian CN Diamond 1TB tidak dijual di ID, tapi harga resmi model ini ada.',
  },
  {
    canonical: 'Mi 15 Ultra 5G',
    priceIdr: 16_999_000,
    priceMaxIdr: 19_999_000,
    source: 'Harga peluncuran Indonesia Mar 2025 (detikINET/Antara/CNBC)',
    note: '16/512 & 16/1TB. RRP IN 109999 INR bukan harga Indonesia.',
  },
];

/**
 * Device published yang TIDAK dijual resmi di Indonesia — sengaja dibiarkan
 * tanpa `priceIdr`. Dicetak sebagai laporan supaya keputusan "tetap tampil
 * sebagai referensi" vs "jangan publish" bisa diambil sadar, bukan diam-diam.
 */
const NOT_SOLD_IN_ID: { canonical: string; reason: string }[] = [
  { canonical: 'Civi 5 Pro 5G', reason: 'Hanya rilis Tiongkok; tidak ada harga resmi ID.' },
  { canonical: 'Mi 15 Pro 5G', reason: 'Hanya rilis Tiongkok; tidak ada harga resmi ID.' },
  { canonical: 'Mi 15S Pro 5G', reason: 'Hanya rilis Tiongkok (chip Xring O1); tidak ada harga resmi ID.' },
  { canonical: 'Poco C81 4G', reason: 'Hanya C81 Pro yang masuk Indonesia menurut daftar mi.co.id.' },
  { canonical: 'Poco C81x 4G', reason: 'Tidak ada di daftar harga resmi mi.co.id Indonesia.' },
  { canonical: 'Redmi A7 4G', reason: 'Tidak ada di daftar harga resmi mi.co.id Indonesia.' },
  { canonical: 'Mi Mix Flip 2 5G', reason: 'Belum ada harga resmi ID yang bisa diverifikasi.' },

];

async function main() {
  console.log(`${DRY_RUN ? 'DRY RUN — ' : ''}Task 2: isi priceIdr terverifikasi\n`);

  const rows = await prisma.device.findMany({
    where: { visibility: 'published' },
    select: { id: true, slug: true, canonicalName: true, priceIdr: true, priceMaxIdr: true, releasePriceAmount: true, releasePriceCurrency: true },
  });
  const byCanonical = new Map(rows.map((r) => [r.canonicalName ?? '', r]));

  let written = 0;
  for (const v of VERIFIED) {
    const row = byCanonical.get(v.canonical);
    if (!row) {
      console.log(`  LEWAT  ${v.canonical} — tidak ada baris published dengan canonical ini`);
      continue;
    }
    const max = v.priceMaxIdr !== null && v.priceMaxIdr > v.priceIdr ? v.priceMaxIdr : null;
    const label = `Rp ${v.priceIdr.toLocaleString('id-ID')}${max ? ` – Rp ${max.toLocaleString('id-ID')}` : ''}`;
    if (DRY_RUN) {
      console.log(`  SET    ${v.canonical.padEnd(22)} ${label}`);
      continue;
    }
    await prisma.device.update({
      where: { id: row.id },
      data: {
        priceIdr: v.priceIdr,
        priceMaxIdr: max,
        priceSource: 'manual',
        priceUpdatedAt: new Date(),
      },
    });
    written += 1;
    console.log(`  OK     ${v.canonical.padEnd(22)} ${label}  (${v.source})`);
  }

  console.log(`\nDitulis: ${written}/${VERIFIED.length}`);

  console.log('\n=== Tidak dijual resmi di Indonesia (priceIdr sengaja kosong) ===');
  for (const n of NOT_SOLD_IN_ID) {
    const row = byCanonical.get(n.canonical);
    const state = row ? (row.priceIdr ? `punya harga ${row.priceIdr}` : 'kosong') : 'tidak published';
    console.log(`  ${n.canonical.padEnd(22)} ${state.padEnd(18)} ${n.reason}`);
  }

  const filled = await prisma.device.count({ where: { visibility: 'published', priceIdr: { gt: 0 } } });
  const pub = await prisma.device.count({ where: { visibility: 'published' } });
  console.log(`\nDB: ${filled}/${pub} published punya priceIdr > 0`);
  await prisma.$disconnect();
}

main();
