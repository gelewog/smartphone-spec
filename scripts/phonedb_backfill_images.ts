#!/usr/bin/env node
/**
 * Backfill gambar + gallery untuk perangkat yang masih memakai HOTLINK.
 *
 * Latar belakang: perangkat hasil seed lama menyimpan `imageUrl` berupa URL
 * eksternal (https://phonedb.net/img/...) dan `images` kosong, sehingga
 * gallery tidak pernah tampil dan halaman bergantung pada server phonedb.net.
 *
 * Skrip ini, untuk setiap perangkat yang imageUrl-nya masih http(s) ATAU
 * gallery-nya kosong (dan punya phonedbId):
 *   1. Ambil ulang halaman detail phonedb (fetchDeviceById).
 *   2. Unduh gambar utama + SELURUH gallery ke public/uploads.
 *   3. Simpan hasilnya ke kolom imageUrl & images.
 *
 * Idempoten: aman dijalankan berulang. Perangkat yang sudah lokal + punya
 * gallery dilewati tanpa request jaringan.
 *
 * Pemakaian:
 *   npx tsx scripts/phonedb_backfill_images.ts
 *   npx tsx scripts/phonedb_backfill_images.ts --dry-run
 *   npx tsx scripts/phonedb_backfill_images.ts --limit 5
 */
import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { fetchDeviceById, fetchDeviceImage } from '../src/lib/phonedb';

const PROJECT = path.resolve(__dirname, '..');
const UPLOADS = path.join(PROJECT, 'public', 'uploads');

const DRY_RUN = process.argv.includes('--dry-run');
const limitArg = process.argv.indexOf('--limit');
const LIMIT = limitArg > -1 ? Number(process.argv[limitArg + 1]) || 0 : 0;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif']);

const prisma = new PrismaClient();

const stats = {
  scanned: 0,
  skipped: 0,
  fixed: 0,
  partial: 0,
  failed: 0,
  imagesSaved: 0,
};

/** Unduh semua URL gambar ke public/uploads; kembalikan path publik. */
async function downloadAll(slug: string, urls: string[]): Promise<string[]> {
  await mkdir(UPLOADS, { recursive: true });
  const saved: string[] = [];
  for (let i = 0; i < urls.length; i += 1) {
    const src = urls[i];
    try {
      const buf = await fetchDeviceImage(src);
      if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) continue;

      let rawExt = '.jpg';
      try {
        rawExt = path.extname(new URL(src).pathname).toLowerCase();
      } catch {
        /* URL relatif/tak lazim: pakai .jpg */
      }
      const ext = ALLOWED_IMAGE_EXT.has(rawExt) ? rawExt : '.jpg';
      const filename = slug + (i === 0 ? '' : `_${i}`) + ext;
      await writeFile(path.join(UPLOADS, filename), buf);
      saved.push(`/uploads/${filename}`);
    } catch {
      // Satu gambar gagal tidak menggagalkan perangkat.
    }
  }
  return saved;
}

async function main(): Promise<number> {
  const devices = await prisma.device.findMany({
    where: {
      phonedbId: { not: null },
      OR: [{ imageUrl: { startsWith: 'http' } }, { images: { equals: [] } }],
    },
    select: { id: true, slug: true, phonedbId: true, imageUrl: true, images: true },
    orderBy: { id: 'asc' },
  });

  const targets = LIMIT > 0 ? devices.slice(0, LIMIT) : devices;
  console.log(
    `BACKFILL: ${targets.length} perangkat perlu gambar/gallery` +
      (devices.length !== targets.length ? ` (dari ${devices.length})` : '') +
      (DRY_RUN ? ' (dry-run)' : ''),
  );

  for (const d of targets) {
    stats.scanned += 1;
    const id = d.phonedbId as number;
    try {
      const detail = await fetchDeviceById(id);
      if (!detail) {
        stats.skipped += 1;
        console.log(`  SKIP        ${d.slug} (id=${id}: halaman tidak valid)`);
        continue;
      }

      const urls = detail.mapped.imageUrls;
      if (urls.length === 0) {
        stats.skipped += 1;
        console.log(`  SKIP        ${d.slug} (id=${id}: tidak ada gambar di sumber)`);
        continue;
      }

      if (DRY_RUN) {
        stats.fixed += 1;
        console.log(`  WOULD-FIX   ${d.slug} | imgs=${urls.length}`);
        continue;
      }

      const saved = await downloadAll(d.slug, urls);
      if (saved.length === 0) {
        stats.failed += 1;
        console.log(`  FAILED      ${d.slug} | semua unduhan gagal (${urls.length} URL)`);
        continue;
      }

      await prisma.device.update({
        where: { id: d.id },
        data: { imageUrl: saved[0], images: saved },
      });

      stats.imagesSaved += saved.length;
      if (saved.length < urls.length) {
        stats.partial += 1;
        console.log(`  PARTIAL     ${d.slug} | ${saved.length}/${urls.length} gambar`);
      } else {
        stats.fixed += 1;
        console.log(`  FIXED       ${d.slug} | imgs=${saved.length}`);
      }
    } catch (e) {
      stats.failed += 1;
      console.error(`  FAILED      ${d.slug} | ${e instanceof Error ? e.message : e}`);
    }
  }

  console.log(
    `SUMMARY: scanned=${stats.scanned} fixed=${stats.fixed} partial=${stats.partial} ` +
      `skipped=${stats.skipped} failed=${stats.failed} images_saved=${stats.imagesSaved}`,
  );
  return stats.failed > 0 ? 1 : 0;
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
