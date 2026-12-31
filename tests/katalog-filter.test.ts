import { describe, it, expect } from 'vitest';
import {
  buildSpecFilter,
  withVariantMatch,
  FILTER_OPTION_VISIBILITY,
} from '../src/lib/katalog-filter';

/**
 * Predikat filter katalog setelah penggabungan varian.
 *
 * Kontrak yang dijaga: filter spesifikasi (storage/ram/layar/baterai/5G/NFC)
 * harus cocok ke baris induk ATAU ke salah satu varian `draft`-nya. Tanpa itu
 * `?storage=128` mengembalikan nol hasil, karena "Redmi A7 Pro 4G" hanya punya
 * satu baris published (64 GB) sementara varian 128 GB berstatus draft.
 */

describe('buildSpecFilter', () => {
  it('tanpa filter apa pun → objek kosong (jangan pasang OR kosong)', () => {
    expect(buildSpecFilter({})).toEqual({});
    expect(buildSpecFilter({ ram: null, storage: null, has5g: false })).toEqual({});
  });

  it('storage + NFC masuk ke satu predikat yang sama', () => {
    expect(buildSpecFilter({ storage: 128, hasNfc: true })).toEqual({
      storage: 128,
      nfc: true,
    });
  });

  it('rentang layar berbentuk gte/lte', () => {
    expect(buildSpecFilter({ screenMin: 6, screenMax: 7 })).toEqual({
      displaySize: { gte: 6, lte: 7 },
    });
  });

  it('hanya batas bawah layar', () => {
    expect(buildSpecFilter({ screenMin: 6.5 })).toEqual({
      displaySize: { gte: 6.5 },
    });
  });

  it('baterai minimum berbentuk gte', () => {
    expect(buildSpecFilter({ batteryMin: 5000 })).toEqual({
      batteryCapacity: { gte: 5000 },
    });
  });

  it('has5g=false diabaikan (checkbox tidak dicentang)', () => {
    expect(buildSpecFilter({ has5g: false })).toEqual({});
  });
});

describe('withVariantMatch', () => {
  it('membungkus filter dalam OR: baris sendiri ATAU varian', () => {
    const where = withVariantMatch({ visibility: 'published' }, { storage: 128 });
    expect(where).toEqual({
      visibility: 'published',
      OR: [{ storage: 128 }, { variants: { some: { storage: 128 } } }],
    });
  });

  it('predikat yang sama dipakai dua kali — filter gabungan harus terpenuhi satu varian', () => {
    const where = withVariantMatch({}, { storage: 128, nfc: true });
    const ors = where.OR as Record<string, unknown>[];
    expect(ors[0]).toEqual({ storage: 128, nfc: true });
    expect(ors[1]).toEqual({
      variants: { some: { storage: 128, nfc: true } },
    });
  });

  it('filter kosong → where tidak berubah, tanpa OR', () => {
    const base = { visibility: 'published' };
    const where = withVariantMatch(base, {});
    expect(where).toEqual(base);
    expect(where.OR).toBeUndefined();
  });

  it('tidak menimpa filter lain (brand, status, AND fuzzy)', () => {
    const base = {
      visibility: 'published',
      brand: { slug: 'xiaomi' },
      AND: [{ OR: [{ model: { contains: 'redmi' } }] }],
    };
    const where = withVariantMatch(base, { storage: 128 });
    expect(where.brand).toEqual({ slug: 'xiaomi' });
    expect(where.AND).toEqual(base.AND);
    expect(Array.isArray(where.OR)).toBe(true);
  });
});

describe('FILTER_OPTION_VISIBILITY', () => {
  it('mencakup draft (varian) tapi bukan archived', () => {
    expect(FILTER_OPTION_VISIBILITY).toEqual({ not: 'archived' });
  });
});
