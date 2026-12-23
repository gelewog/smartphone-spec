/**
 * Klasifikasi device untuk Fase 0A (ROADMAP.md §4A).
 *
 * Masalah yang diselesaikan:
 *   1. 61 device adalah PDA/ponsel pra-2006 (Casio Cassiopeia, Asus MyPal, …)
 *      yang tidak relevan untuk pembaca yang mencari smartphone.
 *   2. 61 device modern ternyata hanya 26 model unik — sisanya varian
 *      storage/wilayah/edisi hasil scraping phonedb.net, dengan nama seperti
 *      "Xiaomi Redmi A5 4G Standard Edition Dual SIM TD-LTE MEA 64GB
 *      25028RN03A (Xiaomi Serenity)". Nama itu tidak mungkin di-ranking dan
 *      tidak berguna bagi pembaca.
 *
 * Aturan klasifikasi:
 *   - year <= 2005                    → archived
 *   - nama dinormalisasi ke model kanonik; dalam satu grup
 *     (brand + model kanonik + year) dipilih SATU pemenang → published,
 *     sisanya → draft dengan variantOfId = pemenang.
 *
 * Pemilihan pemenang (skor, tertinggi menang):
 *   - nama lebih pendek (nama bersih, tanpa noise edition/wilayah)
 *   - punya imageUrl, lalu jumlah images lebih banyak
 *   - field lebih lengkap (batteryCapacity, ram, displaySize, chipset)
 *   - lebih awal dibuat (createdAt) sebagai tie-break deterministik
 *
 * Pemakaian:
 *   npx tsx scripts/classify_devices.ts              # dry-run, tulis laporan
 *   npx tsx scripts/classify_devices.ts --apply      # tulis ke database
 *
 * Laporan ditulis ke scripts/qa/classify_<timestamp>.csv berisi satu baris per
 * device: keputusan, alasan, model kanonik, dan slug pemenang — supaya bisa
 * direview manual sebelum `--apply`.
 */
import { PrismaClient, Prisma } from '@prisma/client';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const prisma = new PrismaClient();

const VINTAGE_MAX_YEAR = 2005;

/** Penanda wilayah/edisi yang muncul di nama hasil scraping phonedb.net. */
const REGION_TOKENS = [
  'IN', 'LATAM', 'EU', 'MEA', 'APAC', 'CN', 'RU', 'KR', 'JP', 'US',
  'Global', 'India', 'China', 'Brazil', 'Russia',
];

/**
 * Normalisasi nama model menjadi bentuk kanonik yang layak jadi judul halaman.
 *
 * Contoh:
 *   "Xiaomi Redmi A5 4G Standard Edition Dual SIM TD-LTE MEA 64GB
 *    25028RN03A (Xiaomi Serenity)"
 *   → "Redmi A5 4G"
 *
 * Catatan penting: parenthetical hanya dibuang bila berisi lebih dari satu kata
 * (codename seperti "(Xiaomi Serenity)"). Parenthetical satu token dipertahankan
 * karena bagian dari nama produk — "Nothing Phone (2)" harus tetap "(2)".
 */
export function canonicalModel(brandName: string, model: string): string {
  let s = model.trim();

  // Codename dalam kurung di akhir: "(Xiaomi Serenity)" → buang; "(2)" → simpan.
  s = s.replace(/\s*\(([^)]*\s[^)]*)\)\s*$/, '');

  // Brand di awal nama duplikat dengan kolom brand.
  if (s.toLowerCase().startsWith(`${brandName.toLowerCase()} `)) {
    s = s.slice(brandName.length + 1);
  }

  // Kapasitas storage: "64GB", "128 GB", "1TB".
  s = s.replace(/\b\d+\s?(?:GB|TB)\b/gi, ' ');

  // Kode model pabrikan: "25028RN03A", "26020RN1AC" — minimal 6 karakter,
  // mengandung angka, alfanumerik semua.
  s = s.replace(/\b(?=[A-Z0-9]*\d)[A-Z0-9]{6,}\b/g, ' ');

  // Noise edisi & SIM & jaringan.
  s = s.replace(/\b(?:Premium|Standard|Top|Lite)\s+Edition\b/gi, ' ');
  s = s.replace(/\bDual\s*SIM\b/gi, ' ');
  s = s.replace(/\bTD-LTE\b/gi, ' ');
  s = s.replace(/\bNFC\b/gi, ' ');

  // Penanda wilayah.
  const regionPattern = new RegExp(`\\b(?:${REGION_TOKENS.join('|')})\\b`, 'g');
  s = s.replace(regionPattern, ' ');

  return s.replace(/\s+/g, ' ').trim();
}

/** Skor kelengkapan data — dipakai memilih pemenang dalam satu grup varian. */
function completenessScore(d: {
  imageUrl: string | null;
  images: string[];
  batteryCapacity: number | null;
  ram: number | null;
  displaySize: number | null;
  chipset: string | null;
}): number {
  let score = 0;
  if (d.imageUrl) score += 4;
  score += Math.min(d.images.length, 5); // maksimal 5 poin
  if (d.batteryCapacity != null) score += 2;
  if (d.ram != null) score += 2;
  if (d.displaySize != null) score += 2;
  if (d.chipset != null) score += 2;
  return score;
}

type Decision = {
  id: string;
  slug: string;
  brandName: string;
  brandSlug: string;
  model: string;
  year: number;
  visibility: 'published' | 'draft' | 'archived';
  canonical: string;
  reason: string;
  variantOfSlug: string;
  /** Slug tujuan setelah rename (hanya untuk pemenang). */
  newSlug: string;
  /** Model tujuan setelah rename (hanya untuk pemenang). */
  newModel: string;
};

/** Samakan dengan `slugify` di src/lib/utils.ts agar URL konsisten. */
function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function csvEscape(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

async function main() {
  const apply = process.argv.includes('--apply');

  const devices = await prisma.device.findMany({
    include: { brand: { select: { name: true, slug: true } } },
    orderBy: [{ year: 'asc' }, { model: 'asc' }],
  });

  console.log(`Total device: ${devices.length}`);
  console.log(`Mode: ${apply ? 'APPLY (menulis ke database)' : 'DRY-RUN (hanya laporan)'}\n`);

  const decisions: Decision[] = [];

  // ---- 1. Arsipkan vintage -------------------------------------------------
  const vintage = devices.filter((d) => d.year <= VINTAGE_MAX_YEAR);
  const modern = devices.filter((d) => d.year > VINTAGE_MAX_YEAR);

  for (const d of vintage) {
    decisions.push({
      id: d.id,
      slug: d.slug,
      brandName: d.brand.name,
      brandSlug: d.brand.slug,
      model: d.model,
      year: d.year,
      visibility: 'archived',
      canonical: canonicalModel(d.brand.name, d.model),
      reason: `tahun ${d.year} <= ${VINTAGE_MAX_YEAR} (pra-smartphone)`,
      variantOfSlug: '',
      newSlug: '',
      newModel: '',
    });
  }

  // ---- 2. Kelompokkan modern berdasarkan model kanonik ---------------------
  const groups = new Map<string, typeof modern>();
  for (const d of modern) {
    const key = `${d.brandId}::${canonicalModel(d.brand.name, d.model)}::${d.year}`;
    const bucket = groups.get(key);
    if (bucket) bucket.push(d);
    else groups.set(key, [d]);
  }

  let publishedCount = 0;
  let draftCount = 0;

  for (const [, members] of groups) {
    // Pemenang: skor kelengkapan tertinggi, lalu nama terpendek (paling bersih),
    // lalu createdAt paling awal agar hasil deterministik antar-run.
    const ranked = [...members].sort((a, b) => {
      const scoreDiff = completenessScore(b) - completenessScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      const lenDiff = a.model.length - b.model.length;
      if (lenDiff !== 0) return lenDiff;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    const winner = ranked[0];
    const canonical = canonicalModel(winner.brand.name, winner.model);

    // Pemenang di-rename ke nama & slug kanonik. Tanpa langkah ini, URL yang
    // dipublikasikan tetap berbentuk
    // "xiaomi-redmi-a5-4g-premium-edition-dual-sim-td-lte-in-128gb-...-xiaomi-serenity"
    // sehingga tujuan Fase 0 (URL yang layak diindeks) tidak tercapai.
    const newModel = canonical;
    // "+" pada nama produk (Redmi Note 13 Pro+) harus jadi "-plus", bukan
    // dibuang: tanpa itu slug bertabrakan dengan model non-plus.
    const newSlug = `${winner.brand.slug}-${slugify(canonical.replace(/\+/g, '-plus '))}`;

    decisions.push({
      id: winner.id,
      slug: winner.slug,
      brandName: winner.brand.name,
      brandSlug: winner.brand.slug,
      model: winner.model,
      year: winner.year,
      visibility: 'published',
      canonical,
      reason:
        members.length > 1
          ? `pemenang dari ${members.length} varian (skor ${completenessScore(winner)})`
          : 'satu-satunya device untuk model ini',
      variantOfSlug: '',
      newSlug,
      newModel,
    });
    publishedCount += 1;

    for (const loser of ranked.slice(1)) {
      decisions.push({
        id: loser.id,
        slug: loser.slug,
        brandName: loser.brand.name,
        brandSlug: loser.brand.slug,
        model: loser.model,
        year: loser.year,
        visibility: 'draft',
        canonical,
        reason: `varian dari ${newSlug} (skor ${completenessScore(loser)})`,
        variantOfSlug: newSlug,
        newSlug: '',
        newModel: '',
      });
      draftCount += 1;
    }
  }

  // ---- 2b. Validasi tabrakan slug sebelum menyentuh database --------------
  const existingSlugs = new Map(devices.map((d) => [d.slug, d.id]));
  const plannedSlugs = new Map<string, string>(); // newSlug -> id pemenang
  const collisions: string[] = [];

  for (const d of decisions) {
    if (!d.newSlug) continue;

    // Tabrakan dengan device lain yang sudah ada di database.
    const owner = existingSlugs.get(d.newSlug);
    if (owner && owner !== d.id) {
      collisions.push(`${d.newSlug} sudah dipakai device lain (${owner})`);
    }

    // Tabrakan antar pemenang (dua model kanonik menghasilkan slug sama).
    const planned = plannedSlugs.get(d.newSlug);
    if (planned && planned !== d.id) {
      collisions.push(`${d.newSlug} dihasilkan dua pemenang berbeda (${planned} & ${d.id})`);
    }
    plannedSlugs.set(d.newSlug, d.id);
  }

  if (collisions.length > 0) {
    console.error('Slug kanonik bertabrakan — batalkan sebelum menyentuh database:');
    for (const c of collisions) console.error(`  - ${c}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Validasi slug: ${plannedSlugs.size} slug kanonik unik, 0 tabrakan.\n`);

  // ---- 3. Ringkasan -------------------------------------------------------
  const archivedCount = decisions.filter((d) => d.visibility === 'archived').length;
  console.log('Rencana klasifikasi:');
  console.log(`  published : ${publishedCount}`);
  console.log(`  draft     : ${draftCount}`);
  console.log(`  archived  : ${archivedCount}`);
  console.log(`  total     : ${decisions.length}\n`);

  const multiVariant = [...groups.values()].filter((g) => g.length > 1);
  console.log(`Model dengan >1 varian: ${multiVariant.length} grup, ` +
    `${multiVariant.reduce((n, g) => n + g.length, 0)} device\n`);

  // ---- 4. Laporan CSV -----------------------------------------------------
  mkdirSync(join(process.cwd(), 'scripts', 'qa'), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const reportPath = join(process.cwd(), 'scripts', 'qa', `classify_${stamp}.csv`);
  const header = 'visibility,brand,canonical,year,model,slug,new_slug,variant_of,reason';
  const lines = decisions.map((d) =>
    [
      d.visibility,
      d.brandName,
      d.canonical,
      String(d.year),
      d.model,
      d.slug,
      d.newSlug,
      d.variantOfSlug,
      d.reason,
    ].map(csvEscape).join(','),
  );
  writeFileSync(reportPath, [header, ...lines].join('\n') + '\n', 'utf8');
  console.log(`Laporan: ${reportPath}\n`);

  // ---- 5. Apply -----------------------------------------------------------
  if (!apply) {
    console.log('DRY-RUN selesai. Review laporan di atas, lalu jalankan dengan --apply.');
    return;
  }

  // Dua fase, karena `variantOf` menunjuk lewat slug: pemenang harus sudah
  // di-rename SEBELUM variannya di-connect. Kalau tidak, connect akan gagal
  // mencari slug yang belum ada.
  //
  // Batch paralel dipakai karena 122 update sekuensial melewati batas waktu
  // transaksi interaktif Prisma (default 5 detik).
  const BATCH = 25;

  async function runBatched<T>(items: T[], fn: (item: T) => Promise<unknown>) {
    for (let i = 0; i < items.length; i += BATCH) {
      await Promise.all(items.slice(i, i + BATCH).map(fn));
    }
  }

  await prisma.$transaction(
    async (tx) => {
      // Fase 1: pemenang (rename + published) dan device archived.
      const phase1 = decisions.filter(
        (d) => d.visibility !== 'draft',
      );
      await runBatched(phase1, (d) => {
        const data: Prisma.DeviceUpdateInput = { visibility: d.visibility };
        if (d.newSlug && d.newModel) {
          data.model = d.newModel;
          data.slug = d.newSlug;
        }
        return tx.device.update({ where: { id: d.id }, data });
      });

      // Fase 2: varian → draft + variantOfId menunjuk slug pemenang yang baru.
      const phase2 = decisions.filter((d) => d.visibility === 'draft');
      await runBatched(phase2, (d) =>
        tx.device.update({
          where: { id: d.id },
          data: {
            visibility: 'draft',
            variantOf: { connect: { slug: d.variantOfSlug } },
          },
        }),
      );
    },
    { timeout: 120_000, maxWait: 20_000 },
  );

  const after = await prisma.device.groupBy({
    by: ['visibility'],
    _count: { _all: true },
  });
  console.log('Tersimpan. Distribusi visibility di database:');
  for (const row of after) {
    console.log(`  ${row.visibility.padEnd(10)} ${row._count._all}`);
  }
}

// Hanya jalankan main() bila file ini dieksekusi langsung (`npx tsx ...`),
// bukan saat di-import oleh test. Tanpa guard ini, mengimpor `canonicalModel`
// di test akan mengeksekusi klasifikasi dan menyentuh database.
const isDirectRun =
  process.argv[1] != null &&
  /classify_devices\.(ts|js|mts|mjs)$/.test(process.argv[1]);

if (isDirectRun) {
  main()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
