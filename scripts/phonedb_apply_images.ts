#!/usr/bin/env node
/**
 * Perbarui kolom imageUrl/images di database agar menunjuk ke hasil
 * scripts/normalize_images.py (.webp dengan latar transparan), bukan lagi
 * .jpg dengan latar putih yang baked-in.
 *
 * Kenapa perlu skrip terpisah:
 *   normalize_images.py hanya menghasilkan file; ia tidak menyentuh database.
 *   File yang DILEWATI (mis. latar gelap) tidak punya pasangan .webp, jadi
 *   referensinya harus tetap .jpg. Karena itu daftar perubahan diambil dari
 *   public/uploads/normalized.json, bukan dari menebak per ekstensi.
 *
 * Pemakaian:
 *   npx tsx scripts/phonedb_apply_images.ts --dry-run
 *   npx tsx scripts/phonedb_apply_images.ts
 */
import 'dotenv/config';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const PROJECT = path.resolve(__dirname, '..');
const UPLOADS = path.join(PROJECT, 'public', 'uploads');
const MANIFEST = path.join(UPLOADS, 'normalized.json');

const DRY_RUN = process.argv.includes('--dry-run');

const prisma = new PrismaClient();

/** '/uploads/x.jpg' -> '/uploads/x.webp' bila x.webp ada di manifest. */
function makeResolver(files: Set<string>) {
  const cache = new Map<string, string | null>();
  return (url: string): string | null => {
    if (!url.startsWith('/uploads/')) return null;
    if (cache.has(url)) return cache.get(url)!;

    const base = path.basename(url);
    const stem = base.replace(/\.[^.]+$/, '');
    const webp = `${stem}.webp`;
    let out: string | null = null;
    if (files.has(webp) && existsSync(path.join(UPLOADS, webp))) {
      out = `/uploads/${webp}`;
    }
    cache.set(url, out);
    return out;
  };
}

async function main(): Promise<number> {
  if (!existsSync(MANIFEST)) {
    console.error(`FATAL: ${MANIFEST} tidak ada. Jalankan dulu:`);
    console.error('  python3 scripts/normalize_images.py --apply');
    return 1;
  }

  let files: string[];
  try {
    const parsed = JSON.parse(readFileSync(MANIFEST, 'utf-8'));
    files = Array.isArray(parsed.files) ? parsed.files : [];
  } catch (e) {
    console.error(`FATAL: manifest tidak terbaca: ${e instanceof Error ? e.message : e}`);
    return 1;
  }

  const resolve = makeResolver(new Set(files));
  const devices = await prisma.device.findMany({
    select: { id: true, slug: true, imageUrl: true, images: true },
    orderBy: { slug: 'asc' },
  });

  let updated = 0;
  let unchanged = 0;
  let missing = 0;
  const samples: string[] = [];

  for (const d of devices) {
    const oldList = d.images.length > 0 ? d.images : d.imageUrl ? [d.imageUrl] : [];
    let converted = 0;
    const newList = oldList.map((u) => {
      const v = resolve(u);
      if (v) converted += 1;
      return v ?? u;
    });

    if (converted === 0) {
      unchanged += 1;
      continue;
    }
    // Pertahankan dedup + urutan: gambar pertama tetap gambar utama.
    const seen = new Set<string>();
    const deduped = newList.filter((u) => (seen.has(u) ? false : (seen.add(u), true)));
    const newMain = deduped[0] ?? null;

    if (DRY_RUN) {
      if (samples.length < 5) {
        samples.push(`  ${d.slug}: ${converted} gambar -> ${newMain}`);
      }
      updated += 1;
      continue;
    }

    await prisma.device.update({
      where: { id: d.id },
      data: { imageUrl: newMain, images: deduped },
    });
    updated += 1;
    if (samples.length < 5) samples.push(`  ${d.slug}: ${converted} gambar -> ${newMain}`);
  }

  // Referensi yang tidak punya pasangan .webp: tetap .jpg (disengaja).
  const allRefs = devices.flatMap((d) => (d.images.length ? d.images : d.imageUrl ? [d.imageUrl] : []));
  for (const u of allRefs) {
    if (!resolve(u)) missing += 1;
  }

  console.log(
    `SUMMARY devices=${devices.length} updated=${updated} ` +
      `unchanged=${unchanged} refs_tanpa_webp=${missing}` +
      (DRY_RUN ? ' (dry-run)' : ''),
  );
  if (samples.length) console.log(samples.join('\n'));
  return 0;
}

main()
  .then(async (code) => {
    await prisma.$disconnect();
    process.exit(code);
  })
  .catch(async (e) => {
    console.error('FATAL:', e instanceof Error ? e.message : e);
    await prisma.$disconnect();
    process.exit(1);
  });
