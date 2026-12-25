import { describe, it, expect } from 'vitest';
import { deviceFullName, deviceModelName, deviceSkuLabel } from '@/lib/device-name';

/**
 * Mengunci kontrak helper nama tampilan perangkat.
 *
 * Kolom `model` berisi judul scrape phonedb yang panjang, sedangkan
 * `canonicalName` berisi bentuk ringkas. Helper ini menjamin UI selalu
 * memakai nama ringkas (dan menghitung ulang dari `model` bila
 * `canonicalName` kosong), sehingga judul mentah tidak pernah bocor ke
 * `/katalog` maupun detail `/perangkat`.
 */

const input = {
  brandName: 'Xiaomi',
  model: 'Xiaomi Poco C85 5G Top Edition Dual SIM TD-LTE IN 128GB 2508CPC2BI (Xiaomi Tornado)',
  canonicalName: 'Poco C85 5G',
};

describe('deviceModelName', () => {
  it('memakai canonicalName bila tersedia', () => {
    expect(deviceModelName(input)).toBe('Poco C85 5G');
  });

  it('menghitung ulang dari model bila canonicalName kosong', () => {
    expect(deviceModelName({ ...input, canonicalName: null })).toBe('Poco C85 5G');
  });

  it('mengembalikan model mentah sebagai jaring pengaman terakhir', () => {
    expect(deviceModelName({ brandName: 'Xiaomi', model: 'Redmi A5 4G', canonicalName: null }))
      .toBe('Redmi A5 4G');
  });
});

describe('deviceFullName', () => {
  it('menggabungkan merek dan nama model', () => {
    expect(deviceFullName(input)).toBe('Xiaomi Poco C85 5G');
  });

  it('tidak menggandakan merek bila model sudah diawali merek', () => {
    const oneplus = deviceFullName({
      brandName: 'OnePlus',
      model: 'OnePlus 12',
      canonicalName: 'OnePlus 12',
    });
    expect(oneplus).toBe('OnePlus 12');
  });

  it('menghitung canonical bila canonicalName kosong', () => {
    expect(deviceFullName({ ...input, canonicalName: null })).toBe('Xiaomi Poco C85 5G');
  });
});
/**
 * Label pembeda SKU.
 *
 * Satu nama kanonik ("Redmi A7 Pro 4G") menaungi beberapa baris karena tiap
 * wilayah rilis punya kode pabrik sendiri dan sebagian punya dua pilihan
 * storage. Katalog menampilkan label ini agar kartu tidak tampak identik.
 */
describe('deviceSkuLabel', () => {
  it('mengambil wilayah, storage, dan kode model dari variantNames', () => {
    expect(
      deviceSkuLabel({
        model:
          'Xiaomi Redmi A7 Pro 4G Standard Edition Dual SIM TD-LTE APAC 64GB 25128RN17A (Xiaomi Arctic)',
        variantNames: ['Standard Edition Dual SIM TD-LTE APAC 64GB 25128RN17A'],
        storage: 64,
      }),
    ).toBe('APAC · 64 GB · 25128RN17A');
  });

  it('membedakan varian yang hanya berbeda storage', () => {
    const base = {
      model: 'Xiaomi Redmi A7 Pro 4G Standard Edition Dual SIM TD-LTE EU 128GB 25128RN17Y',
      variantNames: ['Standard Edition Dual SIM TD-LTE EU 128GB 25128RN17Y'],
    };
    expect(deviceSkuLabel({ ...base, storage: 128 })).toBe('EU · 128 GB · 25128RN17Y');
    expect(
      deviceSkuLabel({
        ...base,
        variantNames: ['Standard Edition Dual SIM TD-LTE EU 64GB 25128RN17Y'],
        storage: 64,
      }),
    ).toBe('EU · 64 GB · 25128RN17Y');
  });

  it('jatuh ke model bila variantNames kosong', () => {
    expect(
      deviceSkuLabel({
        model: 'Xiaomi Redmi A7 Pro 4G Standard Edition Dual SIM TD-LTE LATAM 64GB 25128RN17L',
        variantNames: null,
        storage: 64,
      }),
    ).toBe('LATAM · 64 GB · 25128RN17L');
  });

  it('mengembalikan null bila tidak ada pembeda sama sekali', () => {
    expect(
      deviceSkuLabel({ model: 'iPhone 16 Pro Max', variantNames: null, storage: null }),
    ).toBeNull();
  });
});
