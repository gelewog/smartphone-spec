/**
 * Terapkan pengelompokan varian ke SELURUH dataset.
 *
 * Masalah: satu nama kanonik ("Redmi A7 Pro 4G") menaungi beberapa baris SKU
 * (wilayah × storage). Semua baris `published` dan tidak saling terhubung,
 * jadi katalog menampilkan 7 kartu berjudul sama. Script ini menegakkan
 * hierarki: satu INDUK `published` (slug kanonik, layak diindeks), sisanya
 * `draft` + `variantOfId` menunjuk induk.
 *
 * Logika keputusan ada di `src/lib/variant-apply.ts` (syncVariantGroup) —
 * kode yang SAMA dipanggil importer web dan importer CLI, jadi tidak ada dua
 * versi aturan pengelompokan.
 *
 *   npx tsx scripts/group_variants.ts --dry-run
 *   npx tsx scripts/group_variants.ts
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { parseCanonical } from '../src/lib/canonical-name';
import { syncVariantGroup } from '../src/lib/variant-apply';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');

function csvEscape(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

async function main() {
  const rows = await prisma.device.findMany({
    where: { visibility: { not: 'archived' } },
    select: {
      id: true,
      slug: true,
      model: true,
      canonicalName: true,
      brandId: true,
      brand: { select: { name: true } },
    },
    orderBy: [{ canonicalName: 'asc' }, { phonedbId: 'asc' }],
  });

  console.log(`Total device non-archived: ${rows.length}${DRY_RUN ? ' (DRY RUN)' : ''}`);

  // Baris lama bisa belum punya canonicalName — isi dulu supaya pengelompokan
  // tidak diam-diam melewatkan mereka. Turunan murni dari model + merek.
  let filled = 0;
  for (const r of rows) {
    if (r.canonicalName) continue;
    const { canonical } = parseCanonical(r.brand.name, r.model);
    if (!canonical) continue;
    filled += 1;
    if (!DRY_RUN) {
      await prisma.device.update({
        where: { id: r.id },
        data: { canonicalName: canonical },
      });
    }
  }
  if (filled > 0) console.log(`canonicalName diisi untuk ${filled} device.\n`);

  // Satu kali per grup: syncVariantGroup idempoten, jadi baris kedua dari grup
  // yang sama akan mengembalikan "tidak ada perubahan" — tapi kita tetap
  // menghitungnya sekali saja berdasarkan induk yang sama.
  const seenParents = new Set<string>();
  let groups = 0;
  let plannedChanges = 0;
  const report: string[] = ['parent_slug,parent_id,variants,changes'];

  for (const r of rows) {
    const res = await syncVariantGroup(prisma, r.id, { dryRun: DRY_RUN });
    if (!res.parentId || res.variantCount < 1) continue;
    if (seenParents.has(res.parentId)) continue;
    seenParents.add(res.parentId);

    groups += 1;
    plannedChanges += res.updated;

    console.log(
      `${r.brand.name} ${r.canonicalName ?? '?'}  →  induk: ${res.parentSlug}` +
        (res.parentSlug !== r.slug && r.slug === res.parentSlug ? '' : ''),
    );
    for (const vs of res.variantSlugs) console.log(`    varian (draft): ${vs}`);

    report.push(
      [res.parentSlug ?? '', res.parentId, String(res.variantCount), String(res.updated)]
        .map(csvEscape)
        .join(','),
    );
  }

  mkdirSync(join(process.cwd(), 'scripts', 'qa'), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const reportPath = join(process.cwd(), 'scripts', 'qa', `group_variants_${stamp}.csv`);
  writeFileSync(reportPath, report.join('\n') + '\n', 'utf8');

  console.log(`\nGrup varian: ${groups}, baris ${DRY_RUN ? 'akan diubah' : 'diubah'}: ${plannedChanges}`);
  console.log(`Laporan: ${reportPath}`);
  if (DRY_RUN) console.log('DRY RUN — tidak ada yang ditulis.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
