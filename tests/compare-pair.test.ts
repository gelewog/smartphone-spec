import { describe, it, expect } from 'vitest';
import {
  canonicalPairSlug,
  comparePair,
  isIndexablePair,
  pairDiffThreshold,
  parsePairCandidates,
  pairRelevance,
  rankPairsForDevice,
  selectPairCandidates,
  MIN_DIFF_CROSS_BRAND,
  MIN_DIFF_SAME_BRAND,
  MAX_STATIC_PAIRS,
  type PairDevice,
} from '@/lib/compare-pair';

/**
 * Modul ini menentukan URL mana yang lahir (`/banding/[pair]`), URL mana yang
 * masuk sitemap, dan URL mana yang `noindex`. Kesalahan di sini tidak terlihat
 * sebagai bug — terlihat sebagai ratusan halaman thin content di indeks.
 */

function device(overrides: Partial<PairDevice> & { slug: string }): PairDevice {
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
    ...overrides,
  };
}

describe('canonicalPairSlug', () => {
  it('mengurutkan slug sehingga a-vs-b dan b-vs-a identik', () => {
    expect(canonicalPairSlug('b', 'a')).toBe('a-vs-b');
    expect(canonicalPairSlug('a', 'b')).toBe('a-vs-b');
  });

  it('tidak menghasilkan slug sama untuk pasangan berbeda', () => {
    expect(canonicalPairSlug('a', 'b')).not.toBe(canonicalPairSlug('a', 'c'));
  });
});

describe('parsePairCandidates', () => {
  it('memecah satu pemisah', () => {
    expect(parsePairCandidates('a-vs-b')).toEqual([{ a: 'a', b: 'b' }]);
  });

  it('mencoba setiap kemungkinan bila slug perangkat sendiri memuat -vs-', () => {
    const result = parsePairCandidates('a-vs-b-vs-c');
    expect(result).toEqual([
      { a: 'a', b: 'b-vs-c' },
      { a: 'a-vs-b', b: 'c' },
    ]);
  });

  it('mengembalikan daftar kosong untuk slug tanpa pemisah', () => {
    expect(parsePairCandidates('iphone-16')).toEqual([]);
  });

  it('tidak menjatuhkan halaman pada percent-encoding rusak', () => {
    expect(() => parsePairCandidates('%zz-vs-b')).not.toThrow();
  });

  it('mengabaikan sisi kosong', () => {
    expect(parsePairCandidates('-vs-b')).toEqual([]);
    expect(parsePairCandidates('a-vs-')).toEqual([]);
  });
});

describe('comparePair', () => {
  it('menghitung field yang berbeda, bukan field yang sama', () => {
    const a = device({ slug: 'a' });
    const b = device({ slug: 'b', batteryCapacity: 6000 });
    const cmp = comparePair(a, b);
    expect(cmp.diffCount).toBe(1);
    expect(cmp.diffGroups).toHaveLength(1);
    expect(cmp.diffGroups[0].rows[0].key).toBe('batteryCapacity');
  });

  it('menandai baterai lebih besar sebagai lebih baik', () => {
    const cmp = comparePair(
      device({ slug: 'a', batteryCapacity: 5000 }),
      device({ slug: 'b', batteryCapacity: 6000 }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'batteryCapacity')!;
    expect(row.better).toBe('b');
  });

  it('menandai perangkat lebih ringan sebagai lebih baik', () => {
    const cmp = comparePair(
      device({ slug: 'a', weight: 220 }),
      device({ slug: 'b', weight: 190 }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'weight')!;
    expect(row.better).toBe('b');
  });

  it('tidak menilai ukuran layar lebih baik/buruk (preferensi, bukan kualitas)', () => {
    const cmp = comparePair(
      device({ slug: 'a', displaySize: 6.1 }),
      device({ slug: 'b', displaySize: 6.9 }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'displaySize')!;
    expect(row.different).toBe(true);
    expect(row.better).toBeNull();
  });

  it('fitur yang ada dinilai lebih baik daripada tidak ada', () => {
    const cmp = comparePair(
      device({ slug: 'a', nfc: false }),
      device({ slug: 'b', nfc: true }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'nfc')!;
    expect(row.better).toBe('b');
  });

  it('field kosong di satu sisi tidak dihitung berbeda', () => {
    // "tidak ada data" bukan "berbeda" — kalau dihitung, perangkat dengan
    // dataset tidak lengkap akan tampak punya puluhan perbedaan palsu.
    const cmp = comparePair(
      device({ slug: 'a', chipset: null }),
      device({ slug: 'b', chipset: 'Snapdragon' }),
    );
    const row = cmp.allGroups.flatMap((g) => g.rows).find((r) => r.key === 'chipset')!;
    expect(row.different).toBe(false);
  });

  it('slug hasil selalu kanonis, apa pun urutan argumen', () => {
    const a = device({ slug: 'zzz' });
    const b = device({ slug: 'aaa' });
    expect(comparePair(a, b).slug).toBe(comparePair(b, a).slug);
  });

  it('menghasilkan verdict berupa kalimat yang menyebut angka kedua sisi', () => {
    const cmp = comparePair(
      device({ slug: 'a', model: 'Satu', batteryCapacity: 5000 }),
      device({ slug: 'b', model: 'Dua', batteryCapacity: 6000 }),
    );
    const text = cmp.verdicts.join(' ');
    // Hanya pemenang yang disebut namanya; yang kalah muncul lewat angkanya.
    expect(text).toContain('Dua');
    expect(text).toContain('6.000 mAh');
    expect(text).toContain('5.000 mAh');
    expect(text).toMatch(/unggul/i);
  });

  it('menyebut nama perangkat yang unggul, bukan hanya angkanya', () => {
    const cmp = comparePair(
      device({ slug: 'a', model: 'Satu', ram: 16 }),
      device({ slug: 'b', model: 'Dua', ram: 8 }),
    );
    expect(cmp.verdicts.join(' ')).toContain('Satu');
    expect(cmp.verdicts.join(' ')).toContain('16 GB');
  });

  it('meringkas kamera ke angka MP, bukan seluruh daftar lensa', () => {
    const cmp = comparePair(
      device({
        slug: 'a',
        model: 'Satu',
        rearCamera: '50 MP (wide) + 48 MP (ultrawide) + 12 MP (5x tele)',
      }),
      device({ slug: 'b', model: 'Dua', rearCamera: '12 MP (wide)' }),
    );
    const text = cmp.verdicts.join(' ');
    expect(text).toContain('50 MP');
    expect(text).not.toContain('ultrawide');
  });

  it('tetap memberi verdict saat semua field identik', () => {
    const cmp = comparePair(device({ slug: 'a' }), device({ slug: 'b' }));
    expect(cmp.diffCount).toBe(0);
    expect(cmp.verdicts).toHaveLength(1);
    expect(cmp.verdicts[0]).toMatch(/tidak memiliki perbedaan/i);
  });

  it('setiap baris punya label yang tidak kosong', () => {
    const cmp = comparePair(device({ slug: 'a' }), device({ slug: 'b', ram: 12 }));
    for (const row of cmp.allGroups.flatMap((g) => g.rows)) {
      expect(row.label.length).toBeGreaterThan(0);
      expect(row.aLabel.length).toBeGreaterThan(0);
      expect(row.bLabel.length).toBeGreaterThan(0);
    }
  });

  it('diffCount tidak pernah melebihi comparedCount', () => {
    const cmp = comparePair(
      device({ slug: 'a' }),
      device({ slug: 'b', ram: 12, storage: 512, batteryCapacity: 6000 }),
    );
    expect(cmp.diffCount).toBeLessThanOrEqual(cmp.comparedCount);
  });
});

describe('ambang indexability', () => {
  it('pasangan satu merek memakai ambang lebih longgar', () => {
    const same = pairDiffThreshold(
      { brand: { slug: 'xiaomi' } },
      { brand: { slug: 'xiaomi' } },
    );
    const cross = pairDiffThreshold(
      { brand: { slug: 'xiaomi' } },
      { brand: { slug: 'samsung' } },
    );
    expect(same).toBe(MIN_DIFF_SAME_BRAND);
    expect(cross).toBe(MIN_DIFF_CROSS_BRAND);
    expect(same).toBeLessThan(cross);
  });

  it('perangkat yang sama tidak pernah jadi pasangan yang diindeks', () => {
    const d = device({ slug: 'a' });
    expect(isIndexablePair(d, d)).toBe(false);
  });

  it('pasangan nyaris identik tidak lolos ambang', () => {
    const a = device({ slug: 'a', brand: { name: 'Xiaomi', slug: 'xiaomi' } });
    const b = device({ slug: 'b', brand: { name: 'Xiaomi', slug: 'xiaomi' }, ram: 12 });
    // Hanya 1 perbedaan, ambang sesama merek 4.
    expect(isIndexablePair(a, b)).toBe(false);
  });

  it('pasangan yang cukup berbeda lolos ambang', () => {
    const a = device({ slug: 'a', brand: { name: 'Xiaomi', slug: 'xiaomi' } });
    const b = device({
      slug: 'b',
      brand: { name: 'Xiaomi', slug: 'xiaomi' },
      ram: 12,
      storage: 512,
      batteryCapacity: 6000,
      weight: 210,
    });
    expect(isIndexablePair(a, b)).toBe(true);
  });
});

describe('peringkat relevansi internal link', () => {
  it('mengutamakan rilis berdekatan di atas perbedaan besar', () => {
    const flagship = { a: device({ slug: 'flagship', year: 2024 }), b: device({ slug: 'x', year: 2024 }), diffCount: 13 };
    const oldBudget = { a: device({ slug: 'flagship', year: 2024 }), b: device({ slug: 'y', year: 2021 }), diffCount: 25 };
    // Selisih tahun harus mengalahkan selisih jumlah perbedaan.
    expect(pairRelevance(flagship)).toBeLessThan(pairRelevance(oldBudget));
  });

  it('memilih diffCount mendekati ideal, bukan maksimum', () => {
    const near = { a: device({ slug: 'a' }), b: device({ slug: 'b' }), diffCount: 12 };
    const far = { a: device({ slug: 'a' }), b: device({ slug: 'c' }), diffCount: 26 };
    expect(pairRelevance(near)).toBeLessThan(pairRelevance(far));
  });

  it('tidak memasangkan flagship dengan perangkat murah setahun jauh', () => {
    const candidates = [
      { a: device({ slug: 'flagship', year: 2024 }), b: device({ slug: 'peer', year: 2024 }), slug: 'flagship-vs-peer', diffCount: 13 },
      { a: device({ slug: 'flagship', year: 2024 }), b: device({ slug: 'budget', year: 2026 }), slug: 'budget-vs-flagship', diffCount: 24 },
    ];
    const ranked = rankPairsForDevice(candidates, 'flagship', 2);
    expect(ranked[0].slug).toBe('flagship-vs-peer');
  });

  it('hanya mengembalikan pasangan yang memuat perangkat itu', () => {
    const candidates = [
      { a: device({ slug: 'a' }), b: device({ slug: 'b' }), slug: 'a-vs-b', diffCount: 12 },
      { a: device({ slug: 'c' }), b: device({ slug: 'd' }), slug: 'c-vs-d', diffCount: 12 },
    ];
    const ranked = rankPairsForDevice(candidates, 'a', 4);
    expect(ranked).toHaveLength(1);
    expect(ranked[0].slug).toBe('a-vs-b');
  });

  it('menghormati batas limit', () => {
    const candidates = ['b', 'c', 'd'].map((other) => ({
      a: device({ slug: 'a' }),
      b: device({ slug: other }),
      slug: `a-vs-${other}`,
      diffCount: 12,
    }));
    expect(rankPairsForDevice(candidates, 'a', 2)).toHaveLength(2);
  });
});

describe('selectPairCandidates', () => {
  it('mengembalikan daftar kosong untuk nol atau satu perangkat', () => {
    expect(selectPairCandidates([])).toEqual([]);
    expect(selectPairCandidates([device({ slug: 'a' })])).toEqual([]);
  });

  it('tidak pernah menghasilkan pasangan ganda (a,b) dan (b,a)', () => {
    const devices = [
      device({ slug: 'a', batteryCapacity: 5000, brand: { name: 'X', slug: 'x' } }),
      device({
        slug: 'b',
        brand: { name: 'X', slug: 'x' },
        batteryCapacity: 6000,
        ram: 12,
        storage: 512,
        weight: 210,
      }),
    ];
    const result = selectPairCandidates(devices);
    expect(result).toHaveLength(1);
    expect(result[0].slug).toBe('a-vs-b');
  });

  it('deterministik — urutan input tidak mengubah hasil', () => {
    const devices = [
      device({ slug: 'a', brand: { name: 'X', slug: 'x' } }),
      device({ slug: 'b', brand: { name: 'X', slug: 'x' }, ram: 16, storage: 512, batteryCapacity: 6000, weight: 220 }),
      device({ slug: 'c', brand: { name: 'Y', slug: 'y' }, ram: 4, storage: 64, batteryCapacity: 4000, weight: 160 }),
    ];
    const forward = selectPairCandidates(devices).map((c) => c.slug);
    const backward = selectPairCandidates([...devices].reverse()).map((c) => c.slug);
    expect(new Set(forward)).toEqual(new Set(backward));
  });

  it('tidak melebihi plafon halaman statis', () => {
    // 40 perangkat yang semuanya berbeda jauh → 780 pasangan teoritis.
    const devices = Array.from({ length: 40 }, (_, i) =>
      device({
        slug: `d${String(i).padStart(2, '0')}`,
        brand: { name: 'X', slug: 'x' },
        ram: 4 + i,
        storage: 64 + i * 8,
        batteryCapacity: 3000 + i * 100,
        weight: 150 + i,
      }),
    );
    const result = selectPairCandidates(devices);
    expect(result.length).toBeLessThanOrEqual(MAX_STATIC_PAIRS);
  });

  it('memprioritaskan pasangan sesama merek saat memotong plafon', () => {
    const devices = Array.from({ length: 40 }, (_, i) =>
      device({
        slug: `d${String(i).padStart(2, '0')}`,
        brand: i < 20 ? { name: 'Sama', slug: 'sama' } : { name: 'Lain', slug: 'lain' },
        ram: 4 + i,
        storage: 64 + i * 8,
        batteryCapacity: 3000 + i * 100,
        weight: 150 + i,
      }),
    );
    const result = selectPairCandidates(devices);
    const first = result[0];
    expect(first.a.brand.slug).toBe(first.b.brand.slug);
  });

  it('setiap kandidat benar-benar lolos ambang', () => {
    const devices = [
      device({ slug: 'a', brand: { name: 'X', slug: 'x' } }),
      device({ slug: 'b', brand: { name: 'X', slug: 'x' }, ram: 16, storage: 512, batteryCapacity: 6000, weight: 220 }),
    ];
    for (const c of selectPairCandidates(devices)) {
      expect(c.diffCount).toBeGreaterThanOrEqual(pairDiffThreshold(c.a, c.b));
    }
  });
});
