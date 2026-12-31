/**
 * Ambil kurs harian → tabel `FxRate`.
 *
 * Pemakaian:
 *   npx tsx scripts/fetch_fx.ts              # ambil & simpan
 *   npx tsx scripts/fetch_fx.ts --dry-run    # tampilkan saja, tidak menulis
 *   npx tsx scripts/fetch_fx.ts --from-file rates.json   # tanpa jaringan
 *
 * Kenapa `open.er-api.com`: satu panggilan mengembalikan semua mata uang yang
 * dibutuhkan (frankfurter tidak punya TWD/PEN/SAR/RUB/CLP/VND — padahal TWD
 * dan PEN ada di data kita), tanpa API key, dan menyertakan
 * `time_last_update_unix` sehingga kurs bisa diberi tanggal terbit yang
 * sebenarnya, bukan tanggal script dijalankan.
 *
 * Arah konversi adalah bagian paling berbahaya di sini: API berbasis IDR
 * mengembalikan "1 IDR = 0.0000542 USD". Membaca itu sebagai "Rp per USD"
 * menghasilkan harga Rp 0,00005. `parseErApiResponse()` menolak jawaban yang
 * basisnya bukan IDR dan membalik angkanya secara eksplisit; script ini tidak
 * pernah membalik sendiri.
 */
import { PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import {
  FX_CURRENCIES,
  parseErApiResponse,
  type ParsedFx,
} from '../src/lib/fx';
import { saveFxRates } from '../src/lib/fx-db';

const API_URL = 'https://open.er-api.com/v6/latest/IDR';
const SOURCE = 'open.er-api.com';

function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  if (i === -1) return null;
  return process.argv[i + 1] ?? null;
}

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

async function fetchFromApi(): Promise<unknown> {
  const res = await fetch(API_URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`API kurs menjawab HTTP ${res.status}`);
  }
  return res.json();
}

function printRates(parsed: ParsedFx, label: string): void {
  console.log(`\n${label} — kurs terbit ${parsed.fetchedAt.toISOString()}`);
  const codes = Object.keys(parsed.rates).sort();
  for (const code of codes) {
    const rate = parsed.rates[code];
    // JPY ~ Rp 114 dan GBP ~ Rp 23.800: tampilkan desimal hanya bila perlu.
    const shown = rate >= 100 ? rate.toFixed(2) : rate.toFixed(6);
    console.log(`  ${code}  1 ${code} = Rp ${shown}`);
  }
  if (parsed.missing.length > 0) {
    console.log(`  tidak tersedia dari API: ${parsed.missing.join(', ')}`);
  }
}

async function main(): Promise<void> {
  const dryRun = hasFlag('--dry-run');
  const fromFile = argValue('--from-file');

  let json: unknown;
  if (fromFile) {
    const text = await readFile(fromFile, 'utf8');
    json = JSON.parse(text);
    console.log(`Membaca kurs dari berkas: ${fromFile}`);
  } else {
    console.log(`Mengambil kurs dari ${API_URL} …`);
    json = await fetchFromApi();
  }

  const parsed = parseErApiResponse(json, FX_CURRENCIES);
  printRates(parsed, dryRun ? 'HASIL (dry-run, tidak disimpan)' : 'HASIL');

  const count = Object.keys(parsed.rates).length;
  if (count === 0) {
    throw new Error('Tidak ada kurs valid di jawaban API — tidak ada yang disimpan.');
  }

  if (dryRun) {
    console.log('\nDry-run: tabel FxRate tidak diubah.');
    return;
  }

  const prisma = new PrismaClient();
  try {
    const written = await saveFxRates(prisma, parsed, SOURCE);
    console.log(`\n${written} kurs disimpan ke tabel FxRate (source: ${SOURCE}).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(`\nGAGAL: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
