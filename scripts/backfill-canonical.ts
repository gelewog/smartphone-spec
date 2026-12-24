/**
 * Isi `canonicalName` + `variantNames` untuk device yang belum punya.
 *
 * KENAPA SCRIPT INI ADA
 * ---------------------
 * `parseCanonical()` sudah ditulis di Fase 1 SP-2 dan dipanggil dari
 * `importMappedDevice()`. Tapi tidak ada impor baru setelah itu, jadi kolom
 * `canonical_name` tetap NULL untuk SELURUH 26 device published. Akibatnya
 * pencarian fuzzy kehilangan satu dari empat cabangnya, dan tidak ada yang
 * tahu karena cabang itu kebetulan juga tautologi (lihat fuzzy-search.ts).
 *
 * Script ini menjalankan fungsi yang sama terhadap data yang SUDAH ada.
 * Idempoten: aman dijalankan berkali-kali.
 *
 *   npx tsx scripts/backfill-canonical.ts --dry-run
 *   npx tsx scripts/backfill-canonical.ts
 */
import { prisma } from '../src/lib/prisma';
import { parseCanonical } from '../src/lib/canonical-name';

const DRY_RUN = process.argv.includes('--dry-run');

interface Row {
  id: string;
  model: string;
  canonicalName: string | null;
  brand: { name: string };
}

async function main() {
  const devices = await prisma.device.findMany({
    select: {
      id: true,
      model: true,
      canonicalName: true,
      brand: { select: { name: true } },
    },
    orderBy: { model: 'asc' },
  });

  console.log(`Total device: ${devices.length}${DRY_RUN ? ' (DRY RUN)' : ''}\n`);

  let filled = 0;
  let unchanged = 0;
  let changed = 0;
  const collisions = new Map<string, Row[]>();

  for (const device of devices as Row[]) {
    const { canonical, variants } = parseCanonical(device.brand.name, device.model);

    // Model kosong tidak bisa dikanonikalisasi — lewati, jangan tulis "".
    if (!canonical) {
      console.log(`  SKIP  ${device.model} — model kosong`);
      continue;
    }

    const isNew = device.canonicalName === null;
    const isDifferent = !isNew && device.canonicalName !== canonical;

    if (isNew) filled += 1;
    else if (isDifferent) changed += 1;
    else {
      unchanged += 1;
      continue;
    }

    // Deteksi tabrakan: dua device berbeda mendapat canonical yang sama.
    // Ini bukan otomatis salah (varian regional memang bertabrakan), tapi
    // harus terlihat — kalau tidak, dua halaman berebut kata kunci yang sama.
    const key = `${device.brand.name}::${canonical}`;
    const bucket = collisions.get(key) ?? [];
    bucket.push(device);
    collisions.set(key, bucket);

    const label = isNew ? 'FILL ' : 'FIX  ';
    console.log(`  ${label} ${device.model}  →  ${canonical}`);
    if (variants.length > 0) console.log(`         varian: ${variants.join(', ')}`);

    if (!DRY_RUN) {
      await prisma.device.update({
        where: { id: device.id },
        data: { canonicalName: canonical, variantNames: variants },
      });
    }
  }

  console.log(
    `\nDiringkas: ${filled} diisi, ${changed} dikoreksi, ${unchanged} sudah benar.`,
  );

  const realCollisions = [...collisions.entries()].filter(([, rows]) => rows.length > 1);
  if (realCollisions.length > 0) {
    console.log(`\n⚠ ${realCollisions.length} canonical dipakai lebih dari satu device:`);
    for (const [key, rows] of realCollisions) {
      console.log(`  ${key}`);
      for (const row of rows) console.log(`    - ${row.model}`);
    }
  }

  if (DRY_RUN) console.log('\nDRY RUN — tidak ada yang ditulis. Jalankan tanpa --dry-run.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
