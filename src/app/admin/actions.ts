'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { writeFile, mkdir } from 'fs/promises';
import { randomUUID } from 'crypto';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { slugify } from '@/lib/utils';
import { verifyAdminPassword, createSession, destroySession, isAuthenticated } from '@/lib/auth';
import { fetchDeviceById, findFirstDeviceId, findLatestDeviceId } from '@/lib/phonedb';
import { importAndGroupDevice } from '@/lib/phonedb-import';
import { readMissingIds } from '@/lib/scrape-missing';
import type { ScrapeInfo } from '@/lib/scrape-types';

export type { ScrapeInfo };

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

// Rate limit login sederhana (per proses) untuk memperlambat brute force.
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 10 * 60 * 1000; // 10 menit
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function clientKey(): string {
  // Tanpa proxy tepercaya, kunci per-proses ini hanya mitigasi tambahan,
  // bukan pengganti rate limiting di lapisan infrastruktur.
  return 'admin-login';
}

function tooManyAttempts(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
    return false;
  }
  return entry.count >= LOGIN_MAX_ATTEMPTS;
}

function recordFailure(key: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

export async function loginAction(prev: unknown, formData: FormData) {
  const key = clientKey();
  if (tooManyAttempts(key)) {
    return { error: 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.' };
  }

  const password = String(formData.get('password') ?? '');
  if (!(await verifyAdminPassword(password))) {
    recordFailure(key);
    return { error: 'Password salah.' };
  }

  loginAttempts.delete(key);
  await createSession();
  redirect('/admin');
}

export async function logoutAction() {
  await destroySession();
  redirect('/admin');
}

async function requireAuth() {
  if (!(await isAuthenticated())) {
    redirect('/admin?login=1');
  }
}

function num(value: FormDataEntryValue | null): number | null {
  if (value == null) return null;
  const s = String(value).trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function float(value: FormDataEntryValue | null): number | null {
  return num(value);
}

function str(value: FormDataEntryValue | null): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

function bool(value: FormDataEntryValue | null): boolean {
  return value === 'on' || value === 'true';
}

async function handleImageUpload(formData: FormData): Promise<string | null> {
  const file = formData.get('image') as File | null;
  if (!file || file.size === 0) return null;

  if (!ALLOWED_MIME.has(file.type)) {
    throw new Error('Format gambar tidak didukung (gunakan JPG/PNG/WebP/GIF).');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Ukuran gambar melebihi 10MB.');
  }

  const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
  const dir = path.join(process.cwd(), 'public', 'uploads');
  await mkdir(dir, { recursive: true });
  const filename = `${Date.now()}-${randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(dir, filename), buffer);
  return `/uploads/${filename}`;
}

interface DevicePayload {
  brandId: string;
  model: string;
  slug: string;
  year: number;
  status: string;
  imageUrl: string | null;
  colors: string | null;
  displaySize: number | null;
  displayType: string | null;
  displayResolution: string | null;
  displayRefreshRate: number | null;
  displayProtection: string | null;
  chipset: string | null;
  cpu: string | null;
  gpu: string | null;
  os: string | null;
  ram: number | null;
  storage: number | null;
  storageExpandable: boolean;
  cardSlot: string | null;
  rearCamera: string | null;
  rearCameraSpec: string | null;
  frontCamera: string | null;
  video: string | null;
  batteryCapacity: number | null;
  charging: string | null;
  wifi: string | null;
  bluetooth: string | null;
  usb: string | null;
  nfc: boolean;
  has5g: boolean;
  sim: string | null;
  waterResistance: string | null;
  dimensions: string | null;
  weight: number | null;
  build: string | null;
}

/**
 * Prioritas gambar: file yang baru diupload > nilai field "URL gambar" >
 * gambar lama. Field URL selalu dikirim oleh form, jadi `formData.has()`
 * dipakai untuk membedakan "dikosongkan user" (null) dari "tidak ada field".
 */
function resolveImageUrl(
  formData: FormData,
  existingImageUrl: string | null,
  uploadedImageUrl: string | null,
): string | null {
  if (uploadedImageUrl) return uploadedImageUrl;
  if (formData.has('imageUrl')) return str(formData.get('imageUrl'));
  return existingImageUrl;
}

function buildPayload(
  formData: FormData,
  brandId: string,
  brandName: string,
  existingImageUrl: string | null,
  uploadedImageUrl: string | null,
): DevicePayload {
  const model = str(formData.get('model')) ?? '';
  const slug =
    str(formData.get('slug')) ||
    slugify(`${brandName}-${model}`) ||
    `device-${Date.now()}`;
  return {
    brandId,
    model,
    slug,
    year: num(formData.get('year')) ?? new Date().getFullYear(),
    status: str(formData.get('status')) ?? 'released',
    imageUrl: resolveImageUrl(formData, existingImageUrl, uploadedImageUrl),
    colors: str(formData.get('colors')),
    displaySize: float(formData.get('displaySize')),
    displayType: str(formData.get('displayType')),
    displayResolution: str(formData.get('displayResolution')),
    displayRefreshRate: num(formData.get('displayRefreshRate')),
    displayProtection: str(formData.get('displayProtection')),
    chipset: str(formData.get('chipset')),
    cpu: str(formData.get('cpu')),
    gpu: str(formData.get('gpu')),
    os: str(formData.get('os')),
    ram: num(formData.get('ram')),
    storage: num(formData.get('storage')),
    storageExpandable: bool(formData.get('storageExpandable')),
    cardSlot: str(formData.get('cardSlot')),
    rearCamera: str(formData.get('rearCamera')),
    rearCameraSpec: str(formData.get('rearCameraSpec')),
    frontCamera: str(formData.get('frontCamera')),
    video: str(formData.get('video')),
    batteryCapacity: num(formData.get('batteryCapacity')),
    charging: str(formData.get('charging')),
    wifi: str(formData.get('wifi')),
    bluetooth: str(formData.get('bluetooth')),
    usb: str(formData.get('usb')),
    nfc: bool(formData.get('nfc')),
    has5g: bool(formData.get('has5g')),
    sim: str(formData.get('sim')),
    waterResistance: str(formData.get('waterResistance')),
    dimensions: str(formData.get('dimensions')),
    weight: num(formData.get('weight')),
    build: str(formData.get('build')),
  };
}

export async function saveDeviceAction(prev: unknown, formData: FormData) {
  await requireAuth();

  try {
    const id = str(formData.get('id'));
    const brandId = str(formData.get('brandId'));
    if (!brandId) throw new Error('Merek wajib dipilih.');
    if (!str(formData.get('model'))) throw new Error('Model wajib diisi.');

    const existing = id
      ? await prisma.device.findUnique({ where: { id }, select: { imageUrl: true } })
      : null;

    const brand = await prisma.brand.findUnique({ where: { id: brandId } });
    if (!brand) throw new Error('Merek tidak ditemukan.');

    const imageUrl = await handleImageUpload(formData);
    const payload = buildPayload(
      formData,
      brandId,
      brand.name,
      existing?.imageUrl ?? null,
      imageUrl,
    );

    if (id) {
      await prisma.device.update({ where: { id }, data: payload });
    } else {
      await prisma.device.create({ data: payload });
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Terjadi kesalahan.' };
  }

  revalidatePath('/admin');
  revalidatePath('/katalog');
  revalidatePath('/banding');
  redirect('/admin?ok=1');
}

export async function deleteDeviceAction(formData: FormData) {
  await requireAuth();
  const id = str(formData.get('id'));
  if (id) {
    await prisma.device.delete({ where: { id } }).catch(() => {});
  }
  revalidatePath('/admin');
  revalidatePath('/katalog');
  redirect('/admin');
}
/* ============ Scrape phonedb.net (ID-based) ============ */

/** Ambil rentang ID phonedb + statistik perangkat yang sudah diimpor. */
export async function scrapeInfoAction(): Promise<ScrapeInfo> {
  await requireAuth();
  const [firstId, latestId, imported, missingIds] = await Promise.all([
    findFirstDeviceId(),
    findLatestDeviceId(),
    prisma.device.count({ where: { phonedbId: { not: null } } }),
    readMissingIds(),
  ]);
  const rangeTotal = latestId - firstId + 1;
  const missingInRange = missingIds.filter((i) => i >= firstId && i <= latestId).length;
  return {
    firstId,
    latestId,
    imported,
    remaining: Math.max(0, rangeTotal - imported - missingInRange),
  };
}

/** Impor satu ID tertentu (dipakai form "Impor satu ID"). */
export async function scrapeOneAction(
  _prev: unknown,
  formData: FormData,
): Promise<{ error?: string; ok?: string; info?: ScrapeInfo }> {
  await requireAuth();
  const id = num(formData.get('phonedbId'));
  if (!id || id < 1) return { error: 'ID phonedb tidak valid.' };

  try {
    const existing = await prisma.device.findUnique({ where: { phonedbId: id } });
    if (existing) {
      return {
        ok: `ID ${id} sudah ada (${existing.model}).`,
        info: await scrapeInfoAction(),
      };
    }

    const detail = await fetchDeviceById(id);
    if (!detail) return { error: `ID ${id} tidak ada di phonedb.net.` };

    const { model, variant } = await importAndGroupDevice(
      id,
      detail.mapped,
      detail.brandName,
    );
    revalidatePath('/admin');
    revalidatePath('/katalog');
    revalidatePath('/banding');
    return {
      ok: `${model} (ID ${id}) berhasil diimpor.${
        variant.variantCount > 0 ? ` ${variant.variantCount} varian digabung ke halaman induk.` : ''
      }`,
      info: await scrapeInfoAction(),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Gagal mengimpor perangkat.' };
  }
}

/* ============ Harga & Kanonisasi (Fase 1) ============ */

interface BulkPriceEntry {
  deviceId: string;
  priceIdr: number | null;
  /** Batas atas rentang harga; abaikan bila kosong/tidak lebih besar dari priceIdr. */
  priceMaxIdr?: number | null;
}

/** Plafon harga ponsel — di atas ini pasti salah ketik (mis. kurs belum dikonversi). */
const MAX_RUPIAH = 1_000_000_000;

/** Angka rupiah yang sah: bulat dan positif. `null` = bukan angka yang bisa dipakai. */
function cleanRupiah(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const n = Math.round(raw);
  if (n <= 0) return null;
  // Menyimpan harga 5 miliar merusak sort termahal dan membuat `offers`
  // JSON-LD mengklaim harga yang tidak masuk akal.
  if (n > MAX_RUPIAH) return null;
  return n;
}

/**
 * Update harga massal — menerima array `{deviceId, priceIdr, priceMaxIdr?}`.
 *
 * Yang ditulis selalu lengkap supaya harga yang tersimpan bisa dipercaya:
 *  - `priceUpdatedAt` = sekarang (harga ini baru diverifikasi manusia)
 *  - `priceSource` = 'manual' (beda dari 'phonedb' hasil scraping, sehingga
 *    importer berikutnya tahu baris mana yang tidak boleh ditimpa)
 *
 * `priceIdr` kosong berarti menghapus harga — `priceUpdatedAt` ikut dikosongkan
 * supaya tidak ada baris "pernah diverifikasi" tanpa harga yang bisa
 * membuat gerbang JSON-LD salah menilai kesegaran.
 */
export async function bulkUpdatePricesAction(
  _prev: unknown,
  formData: FormData,
): Promise<{ error?: string; updated: number; skipped?: number }> {
  await requireAuth();

  const entriesRaw = str(formData.get('entries'));
  if (!entriesRaw) return { updated: 0 };

  let entries: BulkPriceEntry[];
  try {
    entries = JSON.parse(entriesRaw) as BulkPriceEntry[];
  } catch {
    return { error: 'Data harga tidak valid.', updated: 0 };
  }

  if (!Array.isArray(entries) || entries.length === 0) return { updated: 0 };

  const ids = entries.map((e) => e.deviceId).filter(Boolean);
  if (ids.length === 0) return { updated: 0 };

  const now = new Date();
  let updated = 0;
  let skipped = 0;

  for (const entry of entries) {
    if (!entry?.deviceId) {
      skipped += 1;
      continue;
    }

    const priceValue = cleanRupiah(entry.priceIdr);
    const maxRaw = cleanRupiah(entry.priceMaxIdr);
    // Rentang hanya bermakna kalau ada batas bawah DAN batas atas lebih besar.
    // Batas atas tanpa batas bawah akan tampil sebagai "– Rp 2.699.000".
    const maxValue =
      priceValue !== null && maxRaw !== null && maxRaw > priceValue ? maxRaw : null;

    if (priceValue === null && entry.priceIdr !== null && entry.priceIdr !== undefined) {
      // Ada nilai tapi tidak lolos validasi (negatif / > 1 miliar) — jangan
      // diam-diam menghapus harga yang sudah benar.
      skipped += 1;
      continue;
    }

    try {
      await prisma.device.update({
        where: { id: entry.deviceId },
        data: {
          priceIdr: priceValue,
          priceMaxIdr: maxValue,
          priceUpdatedAt: priceValue !== null ? now : null,
          priceSource: priceValue !== null ? 'manual' : null,
        },
      });
      updated += 1;
    } catch {
      // Device mungkin sudah dihapus — hitung sebagai dilewati, bukan error.
      skipped += 1;
    }
  }

  revalidatePath('/admin');
  revalidatePath('/katalog');
  revalidatePath('/banding');
  // Halaman detail ikut menampilkan harga & `offers` JSON-LD, jadi cache-nya
  // juga harus dibuang — kalau tidak, harga baru tidak muncul sampai ISR basi.
  revalidatePath('/perangkat/[slug]', 'page');
  return { updated, skipped };
}
