import { describe, it, expect } from 'vitest';
import { comparePair, type PairDevice } from '@/lib/compare-pair';
import { buildCompareCategories, priceVerdict } from '@/app/(site)/banding/compare';
import type { DeviceWithBrand } from '@/lib/specs';

/**
 * Baris harga di perbandingan adalah satu-satunya field di mana "lebih kecil"
 * berarti menang. Kesalahan di sini langsung menyesatkan pembaca: perangkat
 * tanpa harga yang dianggap 0 akan tampak paling murah dan memenangkan verdict.
 */

function pairDevice(overrides: Partial<PairDevice> & { slug: string }): PairDevice {
  return {
    model: overrides.slug,
    year: 2024,
    status: 'released',
    displaySize: 6.7,
    displayType: 'OLED',
    displayResolution: '1080 x 2400',
    displayRefreshRate: 120,
    displayProtection: 'Gorilla Glass',
    chipset: 'Chipset A',
    cpu: 'Octa-core',
    gpu: 'GPU A',
    os: 'Android 14',
    ram: 8,
    storage: 256,
    cardSlot: 'Tidak',
    rearCamera: '50 MP (wide)',
    frontCamera: '12 MP',
    video: '4K@60fps',
    batteryCapacity: 5000,
    charging: '65W wired',
    wifi: 'Wi-Fi 6',
    bluetooth: '5.3',
    usb: 'USB-C',
    has5g: true,
    nfc: true,
    waterResistance: 'IP68',
    dimensions: '160 x 75 x 8',
    weight: 190,
    build: 'Aluminium',
    colors: 'Hitam',
    brand: { name: 'Merek', slug: 'merek' },
    priceIdr: null,
    priceMaxIdr: null,
    // Default: harga baru diverifikasi. Tanpa ini setiap fixture dianggap
    // basi (`priceFreshness(null).stale === true`) dan labelnya mendapat
    // tambahan "(perlu dicek)" yang tidak sedang diuji.
    priceUpdatedAt: new Date(),
    ...overrides,
  };
}

describe('baris harga di tabel perbandingan', () => {
  it('menampilkan harga Rupiah bila terisi', () => {
    const cmp = comparePair(
      pairDevice({ slug: 'a', priceIdr: 2299000 }),
      pairDevice({ slug: 'b', priceIdr: 3499000 }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'priceIdr')!;
    expect(row.aLabel).toBe('Rp 2.299.000');
    expect(row.bLabel).toBe('Rp 3.499.000');
    expect(row.different).toBe(true);
  });

  it('yang lebih murah dinilai lebih baik', () => {
    const cmp = comparePair(
      pairDevice({ slug: 'a', priceIdr: 2299000 }),
      pairDevice({ slug: 'b', priceIdr: 3499000 }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'priceIdr')!;
    expect(row.better).toBe('a');
  });

  it('perangkat tanpa harga TIDAK pernah tampil sebagai Rp 0', () => {
    // 0 akan terbaca sebagai gratis dan memenangkan perbandingan.
    const cmp = comparePair(
      pairDevice({ slug: 'a', priceIdr: null }),
      pairDevice({ slug: 'b', priceIdr: 3499000 }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'priceIdr')!;
    expect(row.aLabel).toBe('Harga belum tersedia');
    expect(row.aLabel).not.toContain('Rp 0');
    // Hanya satu sisi punya harga → tidak ada yang bisa dinilai lebih baik.
    expect(row.better).toBeNull();
    expect(row.different).toBe(false);
  });

  it('harga kosong di kedua sisi tidak dihitung sebagai perbedaan', () => {
    const cmp = comparePair(
      pairDevice({ slug: 'a', priceIdr: null }),
      pairDevice({ slug: 'b', priceIdr: null }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'priceIdr')!;
    expect(row.different).toBe(false);
  });

  it('harga basi ditandai di sel tabel', () => {
    const old = new Date('2026-01-01T00:00:00Z');
    const cmp = comparePair(
      pairDevice({ slug: 'a', priceIdr: 2299000, priceUpdatedAt: old }),
      pairDevice({ slug: 'b', priceIdr: 3499000, priceUpdatedAt: new Date() }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'priceIdr')!;
    expect(row.aLabel).toContain('perlu dicek');
  });

  it('rentang harga ditampilkan sebagai rentang', () => {
    const cmp = comparePair(
      pairDevice({ slug: 'a', priceIdr: 2299000, priceMaxIdr: 2699000 }),
      pairDevice({ slug: 'b', priceIdr: 3499000 }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'priceIdr')!;
    expect(row.aLabel).toBe('Rp 2.299.000 – Rp 2.699.000');
  });

  it('harga muncul di kategori Ringkasan, bukan terkubur di Bodi', () => {
    const cmp = comparePair(
      pairDevice({ slug: 'a', priceIdr: 2299000 }),
      pairDevice({ slug: 'b', priceIdr: 3499000 }),
    );
    const umum = cmp.allGroups.find((g) => g.key === 'umum')!;
    expect(umum.rows.some((r) => r.key === 'priceIdr')).toBe(true);
  });
});

describe('priceVerdict', () => {
  /** `priceVerdict` bekerja pada `CompareDevice` (Device + brand) penuh. */
  function full(
    overrides: Partial<DeviceWithBrand> & { slug: string; model: string },
  ): DeviceWithBrand {
    return {
      id: overrides.slug,
      brandId: 'b1',
      visibility: 'published',
      variantOfId: null,
      slugHistory: [],
      year: 2024,
      status: 'released',
      imageUrl: null,
      images: [],
      colors: null,
      phonedbId: null,
      displaySize: 6.7,
      displayType: 'OLED',
      displayResolution: '1080 x 2400',
      displayRefreshRate: 120,
      displayProtection: null,
      chipset: 'Chipset A',
      cpu: null,
      gpu: null,
      os: 'Android 14',
      ram: 8,
      storage: 256,
      storageExpandable: false,
      cardSlot: 'Tidak',
      rearCamera: '50 MP',
      rearCameraSpec: null,
      frontCamera: '12 MP',
      video: null,
      batteryCapacity: 5000,
      charging: '65W',
      wifi: null,
      bluetooth: null,
      usb: null,
      nfc: true,
      has5g: true,
      sim: null,
      waterResistance: null,
      dimensions: null,
      weight: 190,
      build: null,
      releasePriceAmount: null,
      releasePriceCurrency: null,
      priceSource: null,
      priceIdr: null,
      priceMaxIdr: null,
      priceUpdatedAt: null,
      canonicalName: null,
      variantNames: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      brand: { id: 'b1', name: 'Xiaomi', slug: 'xiaomi' } as DeviceWithBrand['brand'],
      ...overrides,
    } as DeviceWithBrand;
  }

  it('menyebut yang lebih murah beserta selisihnya', () => {
    const text = priceVerdict([
      full({ slug: 'a', model: 'Poco C85', priceIdr: 2299000 as never }),
      full({ slug: 'b', model: 'Redmi Note 14', priceIdr: 3499000 as never }),
    ]);
    expect(text).toContain('Poco C85');
    expect(text).toContain('Rp 1.200.000');
    expect(text).toMatch(/lebih murah/i);
  });

  it('null bila kurang dari dua perangkat punya harga', () => {
    // Satu berharga, satu belum → tidak ada kesimpulan yang jujur.
    expect(
      priceVerdict([
        full({ slug: 'a', model: 'A', priceIdr: 2299000 as never }),
        full({ slug: 'b', model: 'B', priceIdr: null }),
      ]),
    ).toBeNull();
    expect(priceVerdict([full({ slug: 'a', model: 'A', priceIdr: 100 as never })])).toBeNull();
  });

  it('harga sama → tidak mengarang pemenang', () => {
    const text = priceVerdict([
      full({ slug: 'a', model: 'A', priceIdr: 2299000 as never }),
      full({ slug: 'b', model: 'B', priceIdr: 2299000 as never }),
    ]);
    expect(text).toMatch(/harga yang sama/i);
    expect(text).not.toMatch(/lebih murah/i);
  });

  it('harga 0 atau negatif tidak dianggap gratis', () => {
    expect(
      priceVerdict([
        full({ slug: 'a', model: 'A', priceIdr: 0 as never }),
        full({ slug: 'b', model: 'B', priceIdr: 0 as never }),
      ]),
    ).toBeNull();
  });
});

describe('buildCompareCategories menyertakan baris harga', () => {
  it('kategori Ringkasan memuat baris Harga', () => {
    const cats = buildCompareCategories([
      { slug: 'a', model: 'A', brand: { name: 'X', slug: 'x' }, year: 2024 } as never,
      { slug: 'b', model: 'B', brand: { name: 'X', slug: 'x' }, year: 2025 } as never,
    ]);
    const ringkasan = cats.find((c) => c.key === 'Ringkasan')!;
    expect(ringkasan.rows.some((r) => r.label === 'Harga')).toBe(true);
  });
});
