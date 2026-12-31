import { describe, it, expect } from 'vitest';
import {
  EMPTY_FX,
  FX_STALE_DAYS,
  convertRefWithFx,
  fxAgeDays,
  fxAvailability,
  parseErApiResponse,
  type FxContext,
} from '@/lib/fx';
import { convertRef } from '@/lib/price';

/**
 * Modul kurs menentukan apakah sebuah angka Rupiah boleh muncul di UI.
 * Dua kesalahan yang dijaga di sini:
 *  - arah konversi terbalik (API berbasis IDR mengembalikan "1 IDR = X USD")
 *  - kurs basi dipakai diam-diam, sehingga harga terlihat terverifikasi
 *    padahal angkanya dari bulan lalu
 */

const NOW = new Date('2026-12-25T00:00:00Z');

function daysAgo(n: number): Date {
  return new Date(NOW.getTime() - n * 86_400_000);
}

const FRESH_FX: FxContext = {
  rates: { GBP: 23809.52, USD: 18518.52, CNY: 2747.25 },
  stale: [],
  asOf: '2026-12-24',
};

describe('fxAgeDays', () => {
  it('menghitung umur kurs dalam hari penuh', () => {
    expect(fxAgeDays(NOW, NOW)).toBe(0);
    expect(fxAgeDays(daysAgo(3), NOW)).toBe(3);
  });

  it('kurs tanpa tanggal atau tanggal rusak dianggap basi', () => {
    expect(fxAgeDays(null, NOW)).toBe(Number.POSITIVE_INFINITY);
    expect(fxAgeDays(undefined, NOW)).toBe(Number.POSITIVE_INFINITY);
    expect(fxAgeDays('bukan tanggal', NOW)).toBe(Number.POSITIVE_INFINITY);
  });

  it('menerima string ISO seperti yang datang dari Prisma JSON', () => {
    expect(fxAgeDays(daysAgo(2).toISOString(), NOW)).toBe(2);
  });
});

describe('convertRefWithFx', () => {
  it('mengonversi memakai kurs yang tersedia', () => {
    expect(convertRefWithFx(1949, 'GBP', FRESH_FX)).toBe(46_404_754);
    expect(convertRefWithFx(2999, 'CNY', FRESH_FX)).toBe(8_239_003);
  });

  it('IDR tidak butuh kurs sama sekali', () => {
    expect(convertRefWithFx(2_299_000, 'IDR', EMPTY_FX)).toBe(2_299_000);
  });

  it('tanpa kurs hasilnya null — bukan tebakan', () => {
    // Inilah aturan inti Task 1: tabel FxRate kosong TIDAK boleh membuat
    // konversi mengarang angka. Harga referensi tetap tampil apa adanya.
    expect(convertRefWithFx(1949, 'GBP', EMPTY_FX)).toBeNull();
    expect(convertRefWithFx(1949, 'JPY', FRESH_FX)).toBeNull();
  });

  it('kurs yang hanya ada di daftar `stale` tidak dipakai', () => {
    const fx: FxContext = { rates: {}, stale: ['GBP'], asOf: null };
    expect(convertRefWithFx(1949, 'GBP', fx)).toBeNull();
  });

  it('sepakat dengan convertRef untuk kurs yang sama', () => {
    // Pembungkus tidak boleh punya aturan pembulatan sendiri.
    expect(convertRefWithFx(149, 'EUR', { ...FRESH_FX, rates: { EUR: 19607.84 } })).toBe(
      convertRef(149, 'EUR', { EUR: 19607.84 }),
    );
  });
});

describe('fxAvailability', () => {
  it('ok bila kurs segar tersedia atau mata uangnya IDR', () => {
    expect(fxAvailability(1949, 'GBP', FRESH_FX)).toBe('ok');
    expect(fxAvailability(2_299_000, 'IDR', EMPTY_FX)).toBe('ok');
  });

  it('stale bila kursnya ada tapi sudah lewat ambang', () => {
    const fx: FxContext = { rates: {}, stale: ['GBP'], asOf: null };
    expect(fxAvailability(1949, 'GBP', fx)).toBe('stale');
  });

  it('missing bila mata uangnya belum pernah diambil', () => {
    expect(fxAvailability(192_900, 'JPY', FRESH_FX)).toBe('missing');
  });

  it('no-ref bila perangkat tidak punya harga referensi', () => {
    expect(fxAvailability(null, 'GBP', FRESH_FX)).toBe('no-ref');
    expect(fxAvailability(1949, null, FRESH_FX)).toBe('no-ref');
    expect(fxAvailability(0, 'GBP', FRESH_FX)).toBe('no-ref');
  });
});

describe('parseErApiResponse — arah konversi', () => {
  /** Bentuk jawaban asli open.er-api.com (dipendekkan). */
  const REAL_SHAPE = {
    result: 'success',
    base_code: 'IDR',
    time_last_update_unix: 1798156951,
    rates: {
      USD: 0.000054262,
      GBP: 0.000042475,
      JPY: 0.0087879,
      IDR: 1,
    },
  };

  it('MEMBALIK angka API: rates.USD adalah USD per 1 IDR', () => {
    // 1 / 0.000054262 = 18.429,10 → Rp 18.429 per USD, bukan Rp 0,00005.
    const parsed = parseErApiResponse(REAL_SHAPE, ['USD']);
    expect(parsed.rates.USD).toBeCloseTo(18_429.1, 1);
    expect(parsed.rates.USD).toBeGreaterThan(1000);
  });

  it('menghasilkan kurs masuk akal untuk GBP dan JPY', () => {
    const parsed = parseErApiResponse(REAL_SHAPE, ['GBP', 'JPY']);
    expect(parsed.rates.GBP).toBeCloseTo(23_543.3, 0);
    expect(parsed.rates.JPY).toBeCloseTo(113.79, 1);
  });

  it('menolak jawaban yang basisnya bukan IDR', () => {
    // Kalau API diam-diam mengubah basis, membalik angkanya menghasilkan
    // kurs yang salah tanpa gejala. Lebih baik gagal keras.
    expect(() =>
      parseErApiResponse({ ...REAL_SHAPE, base_code: 'USD' }, ['GBP']),
    ).toThrow(/Basis kurs harus IDR/);
  });

  it('menolak jawaban tanpa result=success', () => {
    expect(() => parseErApiResponse({ ...REAL_SHAPE, result: 'error' }, ['GBP'])).toThrow(
      /result=success/,
    );
  });

  it('mencatat mata uang yang tidak ada di jawaban sebagai missing', () => {
    const parsed = parseErApiResponse(REAL_SHAPE, ['USD', 'TWD', 'PEN']);
    expect(parsed.missing).toEqual(['TWD', 'PEN']);
    expect(parsed.rates.USD).toBeGreaterThan(0);
    expect(parsed.rates.TWD).toBeUndefined();
  });

  it('mengabaikan kurs nol/negatif, bukan menyimpannya sebagai 0', () => {
    const parsed = parseErApiResponse(
      { ...REAL_SHAPE, rates: { USD: 0, GBP: -1 } },
      ['USD', 'GBP'],
    );
    expect(parsed.rates).toEqual({});
    expect(parsed.missing).toEqual(['USD', 'GBP']);
  });

  it('memakai tanggal terbit dari API, bukan jam sekarang', () => {
    const parsed = parseErApiResponse(REAL_SHAPE, ['USD'], NOW);
    expect(parsed.fetchedAt).toEqual(new Date(1798156951 * 1000));
  });

  it('jatuh ke `now` bila API tidak menyertakan tanggal', () => {
    const parsed = parseErApiResponse(
      { result: 'success', base_code: 'IDR', rates: { USD: 0.00005 } },
      ['USD'],
      NOW,
    );
    expect(parsed.fetchedAt).toEqual(NOW);
  });

  it('menyimpan 6 desimal, cukup untuk JPY tanpa derau float', () => {
    const parsed = parseErApiResponse(REAL_SHAPE, ['JPY']);
    const digits = String(parsed.rates.JPY).split('.')[1] ?? '';
    expect(digits.length).toBeLessThanOrEqual(6);
  });
});

describe('ambang basi kurs', () => {
  it('kurs sehari sebelum ambang masih dipakai, tepat di ambang tidak', () => {
    // Perilaku ini dijaga test supaya perubahan FX_STALE_DAYS tidak diam-diam
    // membalik arti "segar" di UI admin.
    expect(FX_STALE_DAYS).toBe(7);
    expect(fxAgeDays(daysAgo(FX_STALE_DAYS - 1), NOW)).toBeLessThan(FX_STALE_DAYS);
    expect(fxAgeDays(daysAgo(FX_STALE_DAYS), NOW)).toBe(FX_STALE_DAYS);
  });
});
