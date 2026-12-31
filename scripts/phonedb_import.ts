#!/usr/bin/env node
/**
 * Impor hasil scrape phonedb (scripts/phonedb_data.json) ke database.
 *
 * Latar belakang: scripts/phonedb_scrape.py (dipanggil cron) menulis JSON +
 * mengunduh gambar/gallery ke public/uploads, TAPI tidak ada kode yang
 * memindahkan hasil itu ke database. Akibatnya cron "sukses" sementara
 * katalog tidak bertambah dan kolom `images` tetap kosong.
 *
 * Skrip ini menutup celah tersebut:
 *   1. Membaca phonedb_data.json.
 *   2. Memetakan specs -> kolom Device memakai mapDevice() yang sama dengan
 *      jalur impor admin (tidak ada logika duplikat).
 *   3. Menyimpan gambar utama + SELURUH gallery ke kolom imageUrl & images,
 *      memakai file yang sudah diunduh scraper (tanpa unduh ulang).
 *   4. Upsert: cocokkan lewat phonedbId, lalu slug.
 *
 * Pemakaian:
 *   npx tsx scripts/phonedb_import.ts            # impor
 *   npx tsx scripts/phonedb_import.ts --dry-run  # hanya laporan
 *   npx tsx scripts/phonedb_import.ts --force-specs  # timpa specs yang ada
 */
import 'dotenv/config';
import { readFileSync, existsSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { mapDevice, type DevicePrice } from '../src/lib/phonedb';
import { parseCanonical } from '../src/lib/canonical-name';
import { syncVariantGroup } from '../src/lib/variant-apply';
import { slugify } from '../src/lib/utils';

const PROJECT = path.resolve(__dirname, '..');
const DATA_FILE = path.join(PROJECT, 'scripts', 'phonedb_data.json');
const UPLOADS = path.join(PROJECT, 'public', 'uploads');
const LEGACY_IMGS = path.join(PROJECT, 'scripts', 'phonedb_imgs');

const DRY_RUN = process.argv.includes('--dry-run');
const FORCE_SPECS = process.argv.includes('--force-specs');

const prisma = new PrismaClient();

interface ScrapedRecord {
  phonedb_id?: number | null;
  slug?: string;
  brand?: string;
  model?: string;
  specs?: Record<string, string>;
  features?: string[];
  gallery_files?: string[];
  image_file?: string;
  gallery_count?: number;
  /**
   * Harga + mata uang asli seperti tercantum di halaman sumber.
   * Bentuk: { amount, currency, raw } — lihat parse_price() di phonedb_scrape.py.
   * `null`/absen = perangkat tidak mencantumkan harga (umum untuk model lama).
   */
  price?: { amount: number; currency?: string; raw?: string } | null;
}

type Outcome = 'created' | 'updated' | 'images-only' | 'unchanged' | 'failed';

const stats: Record<Outcome, number> = {
  created: 0,
  updated: 0,
  'images-only': 0,
  unchanged: 0,
  failed: 0,
};

/**
 * Ubah daftar path absolut dari scraper menjadi URL publik `/uploads/...`.
 * Hanya file yang benar-benar ada di disk yang dipakai, supaya database tidak
 * menyimpan referensi gambar hantu (404 di halaman detail).
 *
 * Catatan: run lama menulis gambar ke scripts/phonedb_imgs, yang TIDAK
 * disajikan oleh route /uploads. File seperti itu disalin ke public/uploads
 * agar URL yang disimpan benar-benar bisa diakses browser.
 */
function toPublicImages(rec: ScrapedRecord, copy = false): string[] {
  const raw = [...(rec.gallery_files ?? [])];
  if (raw.length === 0 && rec.image_file) raw.push(rec.image_file);

  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of raw) {
    if (!p) continue;
    const base = path.basename(p);
    const inUploads = path.join(UPLOADS, base);
    const inLegacy = path.join(LEGACY_IMGS, base);

    if (!existsSync(inUploads)) {
      if (!existsSync(inLegacy)) continue; // tidak ada di mana pun
      if (!copy) continue; // dry-run: jangan klaim URL yang belum ada
      try {
        copyFileSync(inLegacy, inUploads);
      } catch {
        continue;
      }
    }

    const url = `/uploads/${base}`;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

/** Slug perangkat tanpa menduplikasi nama merek (sama dengan jalur admin). */
function deviceSlugFor(brandName: string, model: string, fallbackId: number): string {
  const modelHasBrand = model.toLowerCase().startsWith(brandName.toLowerCase());
  const base = modelHasBrand ? model : `${brandName} ${model}`;
  return slugify(base) || `device-${fallbackId}`;
}

async function upsertBrand(name: string) {
  const slug = slugify(name) || `brand-${Date.now()}`;
  return prisma.brand.upsert({
    where: { name },
    update: {},
    create: { name, slug },
  });
}

async function importRecord(rec: ScrapedRecord): Promise<Outcome> {
  const specs = rec.specs ?? {};
  const brandName = (rec.brand || specs['Brand'] || '').trim();
  const modelName = (rec.model || specs['Model'] || '').trim();
  if (!brandName || !modelName) return 'failed';

  const phonedbId = typeof rec.phonedb_id === 'number' ? rec.phonedb_id : null;
  const images = toPublicImages(rec, !DRY_RUN);

  // Harga dari halaman sumber: angka + MATA UANG ASLI (lihat parse_price()).
  // Tidak pernah dikonversi ke Rupiah di sini, dan tidak pernah mengisi
  // `priceIdr` — kolom itu milik harga pasar yang diverifikasi manusia.
  // Yang disimpan hanya fakta yang benar-benar tercantum di sumber, di kolom
  // `releasePrice*`.
  const price: DevicePrice | null =
    rec.price && typeof rec.price.amount === 'number' && rec.price.amount > 0
      ? {
          amount: rec.price.amount,
          currency: rec.price.currency ?? '',
          raw: rec.price.raw ?? String(rec.price.amount),
        }
      : null;

  // Pemetaan memakai fungsi yang sama dengan impor lewat admin.
  const mapped = mapDevice(
    {
      phonedbId: phonedbId ?? 0,
      slug: rec.slug ?? '',
      name: modelName,
      brandName,
    },
    specs,
    null,
    [],
    price,
    Array.isArray(rec.features) ? rec.features : [],
  );

  // Nama kanonik: buang ekor spesifikasi (Dual SIM / TD-LTE / 128GB / kode
  // pabrik / nama kode). Tanpa ini kolom canonical_name selalu null untuk
  // jalur impor massal, dan judul panjang hasil scrape masuk apa adanya.
  const { canonical: canonicalName, variants: variantNames } = parseCanonical(
    brandName,
    mapped.model || modelName,
  );

  // Kolom harga acuan hanya ikut ditulis bila sumber mencantumkan harga.
  //
  // Semua mata uang (termasuk IDR) diperlakukan sama: angka sumber disimpan
  // apa adanya di `releasePrice*`, dan `priceIdr` dibiarkan kosong sampai ada
  // harga pasar yang diverifikasi. RRP resmi di situs sumber ≠ harga pasar
  // yang boleh diklaim ke pembaca.
  const priceData = price
    ? {
        releasePriceAmount: price.amount,
        releasePriceCurrency: price.currency || null,
        releasePriceRaw: price.raw || null,
        releasePriceSource: 'phonedb',
        releasePriceAt: new Date(),
      }
    : null;

  const slugBase = deviceSlugFor(brandName, modelName, phonedbId ?? 0);

  // Cari perangkat yang sudah ada: phonedbId dulu, lalu slug.
  let existing = phonedbId
    ? await prisma.device.findUnique({ where: { phonedbId } })
    : null;
  if (!existing) {
    existing = await prisma.device.findUnique({ where: { slug: slugBase } });
  }
  // Record seed lama punya slug bersih (mis. "apple-iphone-16-pro-max").
  if (!existing && rec.slug) {
    existing = await prisma.device.findUnique({ where: { slug: rec.slug } });
  }

  if (existing) {
    // Perangkat sudah ada. Default: JANGAN timpa spesifikasi yang sudah diisi
    // (mencegah regresi dari scrape yang lebih tipis). Gambar/gallery selalu
    // disegarkan karena itu inti tugas ini.
    const data: Record<string, unknown> = {};
    if (images.length > 0) {
      data.imageUrl = images[0];
      data.images = images;
    }
    if (!existing.phonedbId && phonedbId) data.phonedbId = phonedbId;

    // Nama kanonik selalu dihitung ulang: murni turunan dari model + merek,
    // jadi aman ditulis ulang dan menyembuhkan baris lama yang masih null.
    if (canonicalName) data.canonicalName = canonicalName;
    if (variantNames.length > 0) data.variantNames = variantNames;

    // Harga acuan hanya ditimpa bila sumber mencantumkan harga pada run ini.
    // Perangkat lama tanpa harga di sumber TIDAK menghapus harga rilis yang
    // sudah tersimpan. `priceIdr` (harga pasar/manual) tidak pernah disentuh
    // scrape — kolom itu hanya diisi manusia lewat admin.
    if (priceData) {
      Object.assign(data, priceData);
    }

    if (FORCE_SPECS) {
      Object.assign(data, {
        model: mapped.model || existing.model,
        year: mapped.year || existing.year,
        displaySize: mapped.displaySize ?? existing.displaySize,
        displayType: mapped.displayType ?? existing.displayType,
        displayResolution: mapped.displayResolution ?? existing.displayResolution,
        displayRefreshRate: mapped.displayRefreshRate ?? existing.displayRefreshRate,
        chipset: mapped.chipset ?? existing.chipset,
        cpu: mapped.cpu ?? existing.cpu,
        gpu: mapped.gpu ?? existing.gpu,
        os: mapped.os ?? existing.os,
        ram: mapped.ram ?? existing.ram,
        storage: mapped.storage ?? existing.storage,
        rearCamera: mapped.rearCamera ?? existing.rearCamera,
        frontCamera: mapped.frontCamera ?? existing.frontCamera,
        video: mapped.video ?? existing.video,
        batteryCapacity: mapped.batteryCapacity ?? existing.batteryCapacity,
        charging: mapped.charging ?? existing.charging,
        wifi: mapped.wifi ?? existing.wifi,
        bluetooth: mapped.bluetooth ?? existing.bluetooth,
        usb: mapped.usb ?? existing.usb,
        nfc: mapped.nfc,
        has5g: mapped.has5g,
        sim: mapped.sim ?? existing.sim,
        waterResistance: mapped.waterResistance ?? existing.waterResistance,
        dimensions: mapped.dimensions ?? existing.dimensions,
        weight: mapped.weight ?? existing.weight,
      });
    }

    if (Object.keys(data).length === 0) {
      // Tidak ada kolom yang berubah. Grup varian TETAP disinkronkan: baris ini
      // mungkin baru saja menjadi anggota grup setelah perangkat lain diimpor.
      await syncVariantGroup(prisma, existing.id).catch(() => {});
      return 'unchanged';
    }
    if (!DRY_RUN) {
      await prisma.device.update({ where: { id: existing.id }, data });
      await syncVariantGroup(prisma, existing.id).catch(() => {});
    }
    // Hanya gambar yang berubah -> bedakan dari update penuh di laporan.
    const onlyImages =
      Object.keys(data).every((k) => k === 'imageUrl' || k === 'images');
    return onlyImages ? 'images-only' : 'updated';
  }

  // Belum ada -> buat baru.
  const brand = await upsertBrand(brandName);

  let slug = slugBase;
  const clash = await prisma.device.findUnique({ where: { slug } });
  if (clash) slug = `${slug}-${phonedbId ?? Date.now().toString(36)}`;

  if (!DRY_RUN) {
    await prisma.device.create({
      data: {
        slug,
        brandId: brand.id,
        phonedbId,
        model: mapped.model || modelName,
        year: mapped.year || new Date().getFullYear(),
        status: 'released',
        imageUrl: images[0] ?? null,
        images,
        displaySize: mapped.displaySize,
        displayType: mapped.displayType,
        displayResolution: mapped.displayResolution,
        displayRefreshRate: mapped.displayRefreshRate,
        chipset: mapped.chipset,
        cpu: mapped.cpu,
        gpu: mapped.gpu,
        os: mapped.os,
        ram: mapped.ram,
        storage: mapped.storage,
        rearCamera: mapped.rearCamera,
        frontCamera: mapped.frontCamera,
        video: mapped.video,
        batteryCapacity: mapped.batteryCapacity,
        charging: mapped.charging,
        wifi: mapped.wifi,
        bluetooth: mapped.bluetooth,
        usb: mapped.usb,
        nfc: mapped.nfc,
        has5g: mapped.has5g,
        sim: mapped.sim,
        waterResistance: mapped.waterResistance,
        dimensions: mapped.dimensions,
        weight: mapped.weight,
        canonicalName: canonicalName || null,
        variantNames: variantNames.length > 0 ? variantNames : undefined,
        // Perangkat baru tanpa harga di sumber -> kolom harga acuan null, bukan 0.
        // priceIdr sengaja null: harga pasar hanya diisi manusia setelah verifikasi.
        releasePriceAmount: price?.amount ?? null,
        releasePriceCurrency: price?.currency || null,
        releasePriceRaw: price?.raw ?? null,
        releasePriceSource: price ? 'phonedb' : null,
        releasePriceAt: price ? new Date() : null,
        priceIdr: null,
        priceMaxIdr: null,
        priceSource: null,
        priceUpdatedAt: null,
      },
    });
    // Perangkat baru bisa langsung tergabung ke grup varian (mis. SKU wilayah
    // lain dengan nama kanonik sama sudah ada sebelumnya).
    if (phonedbId) {
      const created = await prisma.device.findUnique({
        where: { phonedbId },
        select: { id: true },
      });
      if (created) await syncVariantGroup(prisma, created.id).catch(() => {});
    }
  }
  return 'created';
}

async function main(): Promise<number> {
  if (!existsSync(DATA_FILE)) {
    console.error(`FATAL: ${DATA_FILE} tidak ditemukan. Jalankan scraper dulu.`);
    return 1;
  }

  let records: ScrapedRecord[];
  try {
    const parsed = JSON.parse(readFileSync(DATA_FILE, 'utf-8'));
    records = Array.isArray(parsed) ? parsed : parsed.devices ?? [];
  } catch (e) {
    console.error(`FATAL: gagal membaca JSON: ${e instanceof Error ? e.message : e}`);
    return 1;
  }

  console.log(
    `IMPORT: ${records.length} record dari ${path.basename(DATA_FILE)}` +
      (DRY_RUN ? ' (dry-run)' : '') +
      (FORCE_SPECS ? ' [force-specs]' : ''),
  );

  for (const rec of records) {
    const label = rec.slug || rec.model || '(tanpa nama)';
    try {
      const outcome = await importRecord(rec);
      stats[outcome] += 1;
      const n = toPublicImages(rec, false).length;
      console.log(`  ${outcome.toUpperCase().padEnd(11)} ${label} | imgs=${n}`);
    } catch (e) {
      stats.failed += 1;
      console.error(`  FAILED      ${label} | ${e instanceof Error ? e.message : e}`);
    }
  }

  const total = Object.values(stats).reduce((a, b) => a + b, 0);
  console.log(
    `SUMMARY: created=${stats.created} updated=${stats.updated} ` +
      `images-only=${stats['images-only']} unchanged=${stats.unchanged} ` +
      `failed=${stats.failed} total=${total}`,
  );

  // Exit non-zero bila ada kegagalan, agar wrapper/cron menandainya gagal.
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
