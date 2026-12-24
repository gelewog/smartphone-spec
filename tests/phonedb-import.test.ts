import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Jalur TULIS harga (`importMappedDevice` → kolom `priceAmount` dkk) belum
 * pernah diuji: semua test lain mem-mock `phonedb-import`, sehingga
 * `parsePrice()` diuji tetapi penulisannya ke DB tidak. Padahal justru di
 * sinilah risiko terbesarnya — harga bisa tersimpan tanpa mata uang, atau
 * (lebih buruk) tersalin apa adanya ke kolom Rupiah.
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
    rearCamera: '13 MP',
    frontCamera: '8 MP',
    video: '1080p',
    batteryCapacity: 5200,
    charging: '18W',
    wifi: '802.11 a/b/g/n',
    bluetooth: '5.0',
    usb: 'USB Type-C',
    nfc: false,
    has5g: false,
    sim: 'Dual SIM',
    waterResistance: null,
    dimensions: null,
    weight: 193,
    price: null,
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
  it('menulis priceAmount + priceCurrency + priceSource apa adanya (tanpa konversi)', async () => {
    await importMappedDevice(26006, baseDevice({ price: { amount: 7499, currency: 'INR', raw: '7499 INR' } }), 'Xiaomi');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.priceAmount).toBe(7499);
    expect(data.priceCurrency).toBe('INR');
    expect(data.priceSource).toBe('phonedb');
    expect(data.priceUpdatedAt).toBeInstanceOf(Date);
  });

  it('TIDAK PERNAH menyalin harga asing ke priceIdr', async () => {
    // Kontrak inti: 7499 INR bukan 7499 Rupiah. Selama belum ada kurs
    // tercatat, priceIdr wajib null walau harga sumber tersedia.
    await importMappedDevice(26006, baseDevice({ price: { amount: 7499, currency: 'INR', raw: '7499 INR' } }), 'Xiaomi');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.priceIdr).toBeNull();
  });

  it('perangkat tanpa harga -> semua kolom harga null, bukan 0', async () => {
    // Perangkat lama (Compaq, Toshiba) memang tanpa harga. Harus null agar
    // pemanggil bisa membedakan "tidak ada data" dari "gratis".
    await importMappedDevice(999, baseDevice({ price: null }), 'Toshiba');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.priceAmount).toBeNull();
    expect(data.priceCurrency).toBeNull();
    expect(data.priceSource).toBeNull();
    expect(data.priceUpdatedAt).toBeNull();
  });

  it('mata uang kosong tidak disimpan sebagai string kosong', async () => {
    // Sebagian halaman phonedb.net tidak mencantumkan kode mata uang. Simpan
    // null agar tidak terlihat seperti mata uang yang sah.
    await importMappedDevice(1000, baseDevice({ price: { amount: 500, currency: '', raw: '500' } }), 'Xiaomi');

    const data = createMock.mock.calls[0]![0].data;
    expect(data.priceCurrency).toBeNull();
    expect(data.priceAmount).toBe(500);
  });
});

describe('importMappedDevice — re-import memperbarui harga (idempoten, bukan no-op)', () => {
  it('perangkat yang SUDAH ada harus di-update, bukan dilewati', async () => {
    // Bug nyata: jalur "idempoten" hanya mengembalikan baris pemenang tanpa
    // menulis apa pun. Akibatnya re-scrape tidak pernah mengisi harga untuk
    // 122 device yang sudah ada — persis kondisi priceAmount = 0.
    const existing = { id: 'dev-1', slug: 'xiaomi-poco-c71-4g', model: 'Xiaomi Poco C71 4G', priceAmount: null };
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
    expect(payload.data.priceAmount).toBe(7499);
    expect(payload.data.priceCurrency).toBe('INR');
    // `priceIdr` TIDAK ikut ditulis sama sekali — bukan diisi, bukan di-null-kan.
    // Menulis null akan menghapus hasil konversi manual yang sudah ada.
    expect('priceIdr' in payload.data).toBe(false);
  });

  it('update tidak boleh menimpa harga lama dengan null saat sumber tidak punya harga', async () => {
    // Re-scrape perangkat lama yang tidak mencantumkan harga tidak boleh
    // menghapus harga yang sudah diverifikasi manual.
    const existing = { id: 'dev-2', slug: 'toshiba-e400', model: 'Toshiba e400', priceAmount: 100 };
    findUniqueMock.mockImplementation(({ where }: { where: Record<string, unknown> }) => {
      if ('slug' in where) return Promise.resolve(existing);
      if ('phonedbId' in where) return Promise.resolve(existing);
      return Promise.resolve(null);
    });
    createMock.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));

    await importMappedDevice(999, baseDevice({ price: null }), 'Toshiba');

    // Baris tetap di-update (spesifikasi ikut disegarkan), tapi kolom harga
    // TIDAK ikut ditulis — kalau ikut, harga manual yang sudah diverifikasi
    // akan terhapus oleh re-scrape yang kebetulan tidak menemukan harga.
    expect(updateMock).toHaveBeenCalled();
    const payload = updateMock.mock.calls[0]![0];
    expect('priceAmount' in payload.data).toBe(false);
    expect('priceCurrency' in payload.data).toBe(false);
    expect('priceSource' in payload.data).toBe(false);
    expect('priceIdr' in payload.data).toBe(false);
  });
});
