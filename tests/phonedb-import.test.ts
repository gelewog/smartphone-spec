import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Jalur TULIS harga (`importMappedDevice` → kolom `releasePriceAmount` dkk) belum
 * pernah diuji: semua test lain mem-mock `phonedb-import`, sehingga
 * `parsePrice()` diuji tetapi penulisannya ke DB tidak. Padahal justru di
 * sinilah risiko terbesarnya — harga acuan bisa tersimpan tanpa mata uang,
 * atau (lebih buruk) tersalin apa adanya ke kolom Rupiah.
 *
 * `priceIdr` adalah kontrak terpenting di sini: nilainya harus TETAP null
 * selama belum ada kurs yang tercatat, karena 1949 GBP != 1949 IDR.
 */

const createMock = vi.fn();
const upsertMock = vi.fn();
const findUniqueMock = vi.fn();
const updateMock = vi.fn();
const updateManyMock = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    brand: { upsert: (...a: unknown[]) => upsertMock(...a) },
    device: {
      create: (...a: unknown[]) => createMock(...a),
      update: (...a: unknown[]) => updateMock(...a),
      updateMany: (...a: unknown[]) => updateManyMock(...a),
      findUnique: (...a: unknown[]) => findUniqueMock(...a),
    },
  },
}));

// Gambar tidak diunduh di test ini (imageUrls kosong) — cukup di-stub agar
// modul bisa diimpor tanpa menyentuh jaringan.
vi.mock('@/lib/phonedb', () => ({
  fetchDeviceImage: vi.fn(),
}));

import { importMappedDevice } from '../src/lib/phonedb-import';
import type { MappedDevice } from '../src/lib/phonedb';

function baseDevice(over: Partial<MappedDevice> = {}): MappedDevice {
  return {
    model: 'Xiaomi Poco C71 4G',
    year: 2025,
    imageUrl: null,
    imageUrls: [],
    displaySize: 6.88,
    displayType: 'IPS',
    displayResolution: '720x1640',
    displayRefreshRate: 120,
    chipset: 'MediaTek Helio G81',
    cpu: 'Octa-core',
    gpu: 'Mali-G52',
    os: 'Android 15',
    ram: 4,
    storage: 128,
    rearCamera: '50 MP',
    frontCamera: '8 MP',
    video: '1080p',
    batteryCapacity: 5000,
    charging: '18W',
    wifi: 'Wi-Fi 5',
    bluetooth: '5.0',
    usb: 'USB-C',
    nfc: false,
    has5g: false,
    sim: 'Dual SIM',
    waterResistance: null,
    dimensions: '160 x 75 x 8 mm',
    weight: 190,
    price: null,
    features: [],
    ...over,
  };
}

beforeEach(() => {
  createMock.mockReset().mockResolvedValue({});
  upsertMock.mockReset().mockResolvedValue({ id: 'brand-1', name: 'Xiaomi', slug: 'xiaomi' });
  findUniqueMock.mockReset().mockResolvedValue(null);
  updateMock.mockReset().mockResolvedValue({});
  updateManyMock.mockReset().mockResolvedValue({ count: 0 });
});

describe('importMappedDevice — harga tersimpan lengkap dengan mata uang', () => {
  it('menulis releasePrice* apa adanya (tanpa konversi)', async () => {
    await importMappedDevice(26006, baseDevice({ price: { amount: 7499, currency: 'INR', raw: '7499 INR' } }), 'Xiaomi');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.releasePriceAmount).toBe(7499);
    expect(data.releasePriceCurrency).toBe('INR');
    expect(data.releasePriceRaw).toBe('7499 INR');
    expect(data.releasePriceSource).toBe('phonedb');
    expect(data.releasePriceAt).toBeInstanceOf(Date);
  });

  it('TIDAK PERNAH menyalin harga asing ke priceIdr', async () => {
    await importMappedDevice(26006, baseDevice({ price: { amount: 7499, currency: 'INR', raw: '7499 INR' } }), 'Xiaomi');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.priceIdr).toBeNull();
  });

  it('harga sumber dalam IDR pun TIDAK mengisi priceIdr (harga pasar milik manusia)', async () => {
    await importMappedDevice(26007, baseDevice({ price: { amount: 2_449_000, currency: 'IDR', raw: '2449000 IDR' } }), 'Xiaomi');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.releasePriceAmount).toBe(2_449_000);
    expect(data.releasePriceCurrency).toBe('IDR');
    expect(data.priceIdr).toBeNull();
    expect(data.priceSource).toBeNull();
  });

  it('perangkat tanpa harga -> semua kolom harga acuan null, bukan 0', async () => {
    await importMappedDevice(999, baseDevice({ price: null }), 'Toshiba');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.releasePriceAmount).toBeNull();
    expect(data.releasePriceCurrency).toBeNull();
    expect(data.releasePriceRaw).toBeNull();
    expect(data.releasePriceSource).toBeNull();
    expect(data.releasePriceAt).toBeNull();
  });

  it('mata uang kosong tidak disimpan sebagai string kosong', async () => {
    await importMappedDevice(1000, baseDevice({ price: { amount: 500, currency: '', raw: '500' } }), 'Xiaomi');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.releasePriceCurrency).toBeNull();
    expect(data.releasePriceAmount).toBe(500);
  });
});

describe('importMappedDevice — re-import memperbarui harga (idempoten, bukan no-op)', () => {
  it('perangkat yang SUDAH ada harus di-update, bukan dilewati', async () => {
    const existing = { id: 'dev-1', slug: 'xiaomi-poco-c71-4g', model: 'Xiaomi Poco C71 4G', releasePriceAmount: null };
    findUniqueMock.mockImplementation(({ where }: { where: Record<string, unknown> }) => {
      if ('slug' in where) return Promise.resolve(existing);
      if ('phonedbId' in where) return Promise.resolve(existing);
      return Promise.resolve(null);
    });
    createMock.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));

    await importMappedDevice(26006, baseDevice({ price: { amount: 7499, currency: 'INR', raw: '7499 INR' } }), 'Xiaomi');

    expect(updateMock).toHaveBeenCalled();
    const payload = updateMock.mock.calls[0]![0];
    expect(payload.where).toEqual({ phonedbId: 26006 });
    expect(payload.data.releasePriceAmount).toBe(7499);
    expect(payload.data.releasePriceCurrency).toBe('INR');
    expect('priceIdr' in payload.data).toBe(false);
  });

  it('update tidak menulis kolom harga acuan saat sumber tidak punya harga', async () => {
    // Perangkat lama yang sudah ada dan di-scrape ulang tanpa harga: update
    // TIDAK boleh menghapus/menimpa harga rilis lama. Jadi payload update
    // tidak boleh memuat kolom releasePrice*.
    const existing = { id: 'dev-2', slug: 'toshiba-e400', model: 'Toshiba e400', releasePriceAmount: 100 };
    findUniqueMock.mockImplementation(({ where }: { where: Record<string, unknown> }) => {
      if ('slug' in where) return Promise.resolve(existing);
      if ('phonedbId' in where) return Promise.resolve(existing);
      return Promise.resolve(null);
    });

    await importMappedDevice(999, baseDevice({ price: null }), 'Toshiba');

    expect(updateMock).toHaveBeenCalled();
    const payload = updateMock.mock.calls[0]![0];
    expect('releasePriceAmount' in payload.data).toBe(false);
    expect('releasePriceCurrency' in payload.data).toBe(false);
    expect('priceIdr' in payload.data).toBe(false);
  });

  it('perangkat baru tanpa fitur tetap disimpan dengan features []', async () => {
    findUniqueMock.mockResolvedValue(null);
    await importMappedDevice(1234, baseDevice({ price: null, features: ['fingerprint', 'wlan'] }), 'Xiaomi');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.features).toEqual(['fingerprint', 'wlan']);
  });
});
