import { describe, it, expect } from 'vitest';
import {
  canonicalSlugFor,
  completenessScore,
  pickVariantParent,
  planVariantGroup,
  variantGroupKey,
  type VariantMember,
} from '../src/lib/variant-group';

/**
 * Pengelompokan varian: satu nama kanonik ("Redmi A7 Pro 4G") bisa menaungi
 * beberapa baris SKU (wilayah × storage). Yang diuji di sini adalah keputusan
 * yang tidak boleh salah:
 *
 *   - siapa INDUK (halaman publik) — kalau salah, URL yang diindeks menunjuk
 *     SKU yang salah;
 *   - status varian harus `draft` + `variantOfId` menunjuk induk;
 *   - rencana harus IDEMPOTEN: dijalankan dua kali tidak menghasilkan update.
 */

function member(over: Partial<VariantMember> & { id: string }): VariantMember {
  return {
    slug: `slug-${over.id}`,
    model: 'Redmi A7 Pro 4G Standard Edition Dual SIM TD-LTE APAC 64GB 25128RN17A',
    canonicalName: 'Redmi A7 Pro 4G',
    year: 2026,
    phonedbId: Number(over.id.replace(/\D/g, '')) || 1,
    createdAt: new Date('2026-12-24T00:00:00Z'),
    visibility: 'published',
    variantOfId: null,
    imageUrl: '/uploads/x.jpg',
    images: ['/uploads/x.jpg'],
    ram: 4,
    storage: 64,
    batteryCapacity: 6000,
    displaySize: 6.89,
    chipset: 'UNISOC Tiger T615',
    ...over,
  };
}

describe('variantGroupKey', () => {
  it('menggabungkan merek + kanonik + tahun', () => {
    expect(
      variantGroupKey({ brandId: 'b1', canonicalName: 'Redmi A7 Pro 4G', year: 2026 }),
    ).toBe('b1::redmi a7 pro 4g::2026');
  });

  it('kapitalisasi berbeda tetap satu grup', () => {
    expect(
      variantGroupKey({ brandId: 'b1', canonicalName: 'REDMI a7 pro 4g', year: 2026 }),
    ).toBe(variantGroupKey({ brandId: 'b1', canonicalName: 'Redmi A7 Pro 4G', year: 2026 }));
  });

  it('tahun berbeda = grup berbeda (generasi lain)', () => {
    expect(
      variantGroupKey({ brandId: 'b1', canonicalName: 'Redmi A7 4G', year: 2024 }),
    ).not.toBe(variantGroupKey({ brandId: 'b1', canonicalName: 'Redmi A7 4G', year: 2026 }));
  });

  it('kanonik kosong → null (tidak ada dasar untuk menggabungkan)', () => {
    expect(variantGroupKey({ brandId: 'b1', canonicalName: null, year: 2026 })).toBeNull();
    expect(variantGroupKey({ brandId: 'b1', canonicalName: '   ', year: 2026 })).toBeNull();
  });
});

describe('completenessScore', () => {
  it('baris lengkap mengalahkan baris tanpa gambar dan tanpa chipset', () => {
    const full = member({ id: 'd1' });
    const bare = member({
      id: 'd2',
      imageUrl: null,
      images: [],
      batteryCapacity: null,
      ram: null,
      displaySize: null,
      chipset: null,
    });
    expect(completenessScore(full)).toBeGreaterThan(completenessScore(bare));
  });
});

describe('pickVariantParent', () => {
  it('memilih baris dengan data paling lengkap', () => {
    const bare = member({ id: 'd1', images: [], imageUrl: null, chipset: null });
    const full = member({ id: 'd2' });
    expect(pickVariantParent([bare, full])?.id).toBe('d2');
  });

  it('deterministik saat skor sama: phonedbId terkecil menang', () => {
    const a = member({ id: 'd1', phonedbId: 26012 });
    const b = member({ id: 'd2', phonedbId: 26013 });
    expect(pickVariantParent([b, a])?.id).toBe('d1');
    expect(pickVariantParent([a, b])?.id).toBe('d1');
  });

  it('menghormati induk yang sudah ada selama skornya setara', () => {
    const a = member({ id: 'd1', phonedbId: 26012 });
    const b = member({ id: 'd2', phonedbId: 26013 });
    expect(pickVariantParent([a, b], 'd2')?.id).toBe('d2');
  });

  it('mengganti induk bila induk lama kehilangan data', () => {
    const old = member({ id: 'd1', phonedbId: 26012, images: [], imageUrl: null });
    const fresh = member({ id: 'd2', phonedbId: 26013 });
    expect(pickVariantParent([old, fresh], 'd1')?.id).toBe('d2');
  });

  it('daftar kosong → null', () => {
    expect(pickVariantParent([])).toBeNull();
  });
});

describe('canonicalSlugFor', () => {
  it('menghasilkan slug kanonik yang layak diindeks', () => {
    expect(canonicalSlugFor('xiaomi', 'Redmi A7 Pro 4G')).toBe('xiaomi-redmi-a7-pro-4g');
  });

  it('tanda + dipetakan ke -plus supaya tidak bertabrakan dengan model non-plus', () => {
    expect(canonicalSlugFor('xiaomi', 'Redmi Note 13 Pro+')).toBe(
      'xiaomi-redmi-note-13-pro-plus',
    );
  });
});

describe('planVariantGroup', () => {
  it('induk published, sisanya draft + variantOfId menunjuk induk', () => {
    const members = [
      member({ id: 'd1', phonedbId: 26012, storage: 64 }),
      member({ id: 'd2', phonedbId: 26013, storage: 128 }),
      member({ id: 'd3', phonedbId: 26014, storage: 256 }),
    ];
    const plan = planVariantGroup(members);
    expect(plan).not.toBeNull();
    expect(plan!.parent.id).toBe('d1');
    expect(plan!.variants.map((v) => v.id)).toEqual(['d2', 'd3']);

    const draftUpdates = plan!.updates.filter((u) => u.visibility === 'draft');
    expect(draftUpdates).toEqual([
      { id: 'd2', visibility: 'draft', variantOfId: 'd1' },
      { id: 'd3', visibility: 'draft', variantOfId: 'd1' },
    ]);
  });

  it('varian terurut dari storage terkecil (urutan pemilih di UI)', () => {
    const plan = planVariantGroup([
      member({ id: 'd1', phonedbId: 26012, storage: 64 }),
      member({ id: 'd2', phonedbId: 26013, storage: 256 }),
      member({ id: 'd3', phonedbId: 26014, storage: 128 }),
    ]);
    expect(plan!.variants.map((v) => v.storage)).toEqual([128, 256]);
  });

  it('IDEMPOTEN: rencana yang sudah diterapkan tidak menghasilkan update', () => {
    const applied = [
      member({ id: 'd1', phonedbId: 26012, visibility: 'published', variantOfId: null }),
      member({ id: 'd2', phonedbId: 26013, visibility: 'draft', variantOfId: 'd1' }),
    ];
    const plan = planVariantGroup(applied, { existingParentId: 'd1' });
    expect(plan!.updates).toEqual([]);
  });

  it('satu anggota → null (bukan grup varian)', () => {
    expect(planVariantGroup([member({ id: 'd1' })])).toBeNull();
  });

  it('id yang dilindungi tidak diturunkan jadi draft', () => {
    const members = [
      member({ id: 'd1', phonedbId: 26012 }),
      member({ id: 'd2', phonedbId: 26013 }),
    ];
    const plan = planVariantGroup(members, { protectedIds: new Set(['d2']) });
    expect(plan!.updates.every((u) => u.id !== 'd2')).toBe(true);
  });

  it('induk yang masih draft dinaikkan ke published dan variantOfId dilepas', () => {
    const members = [
      member({ id: 'd1', phonedbId: 26012, visibility: 'draft', variantOfId: 'dx' }),
      member({ id: 'd2', phonedbId: 26013, visibility: 'draft', variantOfId: 'd1' }),
    ];
    const plan = planVariantGroup(members, { existingParentId: 'd1' });
    expect(plan!.updates).toContainEqual({
      id: 'd1',
      visibility: 'published',
      variantOfId: null,
    });
  });
});
