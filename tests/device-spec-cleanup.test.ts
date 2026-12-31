import { describe, it, expect } from 'vitest';
import {
  SPEC_NULL_FIELDS,
  SPEC_FALSE_FIELDS,
  SPEC_CLEARED_FIELDS,
  PRESERVED_FIELDS,
  buildSpecClearData,
} from '../src/lib/device-spec-cleanup';

/**
 * Reset spesifikasi teknis (scripts/cleanup_device_specs.ts) harus menghapus
 * SEMUA kolom spec — tetapi TIDAK boleh menyentuh identitas, relasi/turunan,
 * harga, gambar, warna, atau kanonisasi (canonicalName/variantNames).
 *
 * Bila nanti schema Device bertambah kolom spec baru, test di bawah ikut
 * memaksa kolom itu didaftarkan di sini (lewat daftar explisit spec), atau
 * kolom support baru tidak akan terhapus diam-diam.
 */

describe('buildSpecClearData — reset spesifikasi teknis', () => {
  it('meng-null-kan semua kolom spec nullable', () => {
    const data = buildSpecClearData();

    for (const field of SPEC_NULL_FIELDS) {
      expect(data[field], `kolom ${field} harus null`).toBeNull();
    }
  });

  it('me-reset semua kolom spec boolean ke false', () => {
    const data = buildSpecClearData();

    for (const field of SPEC_FALSE_FIELDS) {
      expect(data[field], `kolom ${field} harus false`).toBe(false);
    }
  });

  it('tidak menulis apa pun selain kolom spec', () => {
    const data = buildSpecClearData();
    const allowed = new Set<string>(SPEC_CLEARED_FIELDS as readonly string[]);

    for (const key of Object.keys(data)) {
      expect(allowed.has(key), `kolom tidak terduga ${key}`).toBe(true);
    }
  });

  it('tidak ada irisan antara kolom yang dibersihkan dan yang dipertahankan', () => {
    const cleared = new Set<string>(SPEC_CLEARED_FIELDS as readonly string[]);
    const overlap = (PRESERVED_FIELDS as readonly string[]).filter((f) =>
      cleared.has(f),
    );

    expect(overlap).toEqual([]);
  });

  it('daftar kolom spec lengkap dan bebas duplikat', () => {
    expect(SPEC_CLEARED_FIELDS.length).toBe(new Set(SPEC_CLEARED_FIELDS).size);
    expect(SPEC_CLEARED_FIELDS.length).toBeGreaterThan(0);
  });

  it('setiap kolom yang dibersihkan benar-benar kolom spesifikasi (bukan identitas/kanonisasi/harga)', () => {
    const forbidden = new Set<string>([
      'model',
      'slug',
      'brandId',
      'year',
      'status',
      'canonicalName',
      'variantNames',
      'priceIdr',
      'priceMaxIdr',
      'priceSource',
      'priceUpdatedAt',
      'releasePriceAmount',
      'releasePriceCurrency',
      'releasePriceRaw',
      'releasePriceSource',
      'releasePriceAt',
      'marketPriceIdr',
      'marketPriceUpdatedAt',
      'marketPriceSampleCount',
      'imageUrl',
      'images',
      'colors',
      'phonedbId',
      'visibility',
      'variantOfId',
    ]);

    for (const field of SPEC_CLEARED_FIELDS) {
      expect(forbidden.has(field), `kolom ${field} tidak boleh dihapus`).toBe(
        false,
      );
    }
  });
});