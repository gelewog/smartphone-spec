import { describe, it, expect } from 'vitest';
import {
  PRICE_BUCKETS,
  PRICE_STALE_DAYS,
  convertRef,
  formatIdr,
  formatIdrRange,
  formatRefPrice,
  idrDigits,
  isPriceBucketKey,
  offerPrice,
  priceBucketLabel,
  priceBucketOf,
  priceBucketWhere,
  priceFreshness,
  toNumberOrNull,
} from '@/lib/price';

/**
 * Modul harga memutuskan dua hal yang berisiko kalau salah:
 *  - angka apa yang tampil di kartu & halaman detail (salah format = harga
 *    terlihat salah 1000x)
 *  - kapan `offers` boleh dikirim ke JSON-LD (harga 0 atau basi = pelanggaran
 *    structured data)
 */

const NOW = new Date('2026-12-24T12:00:00Z');

function daysAgo(n: number): Date {
  return new Date(NOW.getTime() - n * 86_400_000);
}

describe('toNumberOrNull', () => {
  it('menerima number, string, dan Decimal Prisma', () => {
    expect(toNumberOrNull(2299000)).toBe(2299000);
    expect(toNumberOrNull('149.99')).toBe(149.99);
    expect(toNumberOrNull({ toNumber: () => 2299000 })).toBe(2299000);
  });

  it('null/undefined/NaN menjadi null, bukan 0', () => {
    // 0 dan null berbeda artinya: 0 berarti "gratis", null berarti "tidak ada data".
    expect(toNumberOrNull(null)).toBeNull();
    expect(toNumberOrNull(undefined)).toBeNull();
    expect(toNumberOrNull(Number.NaN)).toBeNull();
    expect(toNumberOrNull('bukan angka')).toBeNull();
  });
});

describe('formatIdr', () => {
  it('mengelompokkan ribuan dengan titik', () => {
    expect(formatIdr(2299000)).toBe('Rp 2.299.000');
    expect(formatIdr(999)).toBe('Rp 999');
    expect(formatIdr(1000)).toBe('Rp 1.000');
  });

  it('menerima Decimal Prisma tanpa kehilangan nilai', () => {
    expect(formatIdr({ toNumber: () => 1499000 })).toBe('Rp 1.499.000');
  });

  it('membulatkan pecahan ke rupiah terdekat', () => {
    expect(formatIdr(2298999.6)).toBe('Rp 2.299.000');
    expect(formatIdr(2298444.2)).toBe('Rp 2.298.444');
  });

  it('null dan nol menjadi null — bukan "Rp 0"', () => {
    expect(formatIdr(null)).toBeNull();
    expect(formatIdr(0)).toBeNull();
    expect(formatIdr(-5)).toBeNull();
  });
});

describe('idrDigits', () => {
  it('hanya digit, untuk value input admin', () => {
    expect(idrDigits(2299000)).toBe('2299000');
    expect(idrDigits(null)).toBe('');
    expect(idrDigits(0)).toBe('');
  });
});

describe('formatIdrRange', () => {
  it('menampilkan satu harga bila batas atas kosong atau tidak lebih besar', () => {
    expect(formatIdrRange(2299000)).toBe('Rp 2.299.000');
    expect(formatIdrRange(2299000, null)).toBe('Rp 2.299.000');
    expect(formatIdrRange(2299000, 2299000)).toBe('Rp 2.299.000');
    // Batas atas di bawah batas bawah = data salah, jangan tampilkan rentang terbalik.
    expect(formatIdrRange(2299000, 1999000)).toBe('Rp 2.299.000');
  });

  it('menampilkan rentang bila batas atas lebih besar', () => {
    expect(formatIdrRange(2299000, 2699000)).toBe(
      'Rp 2.299.000 – Rp 2.699.000',
    );
  });

  it('null bila harga minimum tidak ada — rentang tanpa titik bawah tak bermakna', () => {
    expect(formatIdrRange(null, 2699000)).toBeNull();
  });
});

describe('priceFreshness', () => {
  it('menyebut hari ini, kemarin, lalu jumlah hari', () => {
    expect(priceFreshness(NOW, NOW).label).toBe('Diperbarui hari ini');
    expect(priceFreshness(daysAgo(1), NOW).label).toBe('Diperbarui kemarin');
    expect(priceFreshness(daysAgo(3), NOW).label).toBe('Diperbarui 3 hari lalu');
  });

  it('menghitung hari dengan pembulatan ke bawah', () => {
    const f = priceFreshness(daysAgo(3), NOW);
    expect(f.days).toBe(3);
    expect(f.stale).toBe(false);
  });

  it('melewati ambang 30 hari menjadi bulan dan ditandai basi', () => {
    const f = priceFreshness(daysAgo(PRICE_STALE_DAYS), NOW);
    expect(f.stale).toBe(true);
    expect(f.label).toBe('Diperbarui 1 bulan lalu');

    const older = priceFreshness(daysAgo(95), NOW);
    expect(older.stale).toBe(true);
    expect(older.label).toBe('Diperbarui 3 bulan lalu');
  });

  it('tanggal kosong atau rusak dianggap basi, bukan segar', () => {
    // Default yang aman: tanpa tanggal, harga tidak boleh dianggap terverifikasi.
    expect(priceFreshness(null, NOW)).toEqual({
      days: null,
      label: 'Harga belum diverifikasi',
      stale: true,
    });
    expect(priceFreshness('bukan tanggal', NOW).stale).toBe(true);
  });

  it('menerima string ISO seperti yang dikirim lewat RSC', () => {
    const f = priceFreshness(daysAgo(2).toISOString(), NOW);
    expect(f.days).toBe(2);
    expect(f.stale).toBe(false);
  });
});

describe('convertRef', () => {
  it('mengalikan dengan kurs yang diberikan', () => {
    expect(convertRef(149, 'EUR', { EUR: 17500 })).toBe(2607500);
    expect(convertRef('189.99', 'brl', { BRL: 3100 })).toBe(588969);
  });

  it('IDR tidak butuh kurs', () => {
    expect(convertRef(2299000, 'IDR', null)).toBe(2299000);
  });

  it('TANPA kurs hasilnya null — bukan tebakan', () => {
    // Ini aturan terpenting di modul ini: "1949 GBP" yang disalin ke kolom
    // rupiah salah ~300x dan tidak terlihat salah di UI.
    expect(convertRef(1949, 'GBP', null)).toBeNull();
    expect(convertRef(1949, 'GBP', {})).toBeNull();
    expect(convertRef(1949, 'GBP', { EUR: 17500 })).toBeNull();
  });

  it('mata uang kosong atau nilai tidak valid menghasilkan null', () => {
    expect(convertRef(149, null, { EUR: 17500 })).toBeNull();
    expect(convertRef(0, 'EUR', { EUR: 17500 })).toBeNull();
    expect(convertRef(null, 'EUR', { EUR: 17500 })).toBeNull();
  });
});

describe('formatRefPrice', () => {
  it('menampilkan harga asli dalam mata uang aslinya', () => {
    expect(formatRefPrice(149, 'EUR')).toBe('149 EUR');
    expect(formatRefPrice('189.99', 'BRL')).toBe('189.99 BRL');
  });

  it('null bila nilai atau mata uang tidak ada', () => {
    expect(formatRefPrice(null, 'EUR')).toBeNull();
    expect(formatRefPrice(149, null)).toBeNull();
    expect(formatRefPrice(0, 'EUR')).toBeNull();
  });
});

describe('ember harga katalog', () => {
  it('setiap ember punya batas bawah/atas yang menyambung tanpa celah', () => {
    for (let i = 1; i < PRICE_BUCKETS.length; i += 1) {
      expect(PRICE_BUCKETS[i].min).toBe(PRICE_BUCKETS[i - 1].max);
    }
    expect(PRICE_BUCKETS[0].min).toBeNull();
    expect(PRICE_BUCKETS[PRICE_BUCKETS.length - 1].max).toBeNull();
  });

  it('harga tepat di batas masuk ember yang lebih mahal, bukan dua-duanya', () => {
    expect(priceBucketOf(1_999_999)).toBe('lt2');
    expect(priceBucketOf(2_000_000)).toBe('2to4');
    expect(priceBucketOf(4_000_000)).toBe('4to7');
    expect(priceBucketOf(7_000_000)).toBe('gt7');
  });

  it('harga kosong tidak masuk ember mana pun', () => {
    expect(priceBucketOf(null)).toBeNull();
    expect(priceBucketOf(0)).toBeNull();
  });

  it('predikat Prisma memakai batas atas eksklusif', () => {
    expect(priceBucketWhere('lt2')).toEqual({ lt: 2_000_000 });
    expect(priceBucketWhere('2to4')).toEqual({ gte: 2_000_000, lt: 4_000_000 });
    expect(priceBucketWhere('gt7')).toEqual({ gte: 7_000_000 });
  });

  it('ember tak dikenal tidak menghasilkan predikat (jangan menyaring apa pun)', () => {
    expect(priceBucketWhere('murah')).toBeNull();
    expect(priceBucketWhere(undefined)).toBeNull();
    expect(isPriceBucketKey('4to7')).toBe(true);
    expect(isPriceBucketKey('4-7')).toBe(false);
  });

  it('label ember siap tampil di chip filter', () => {
    expect(priceBucketLabel('lt2')).toBe('< Rp 2 jt');
    expect(priceBucketLabel('gt7')).toBe('> Rp 7 jt');
  });
});

describe('offerPrice — gerbang JSON-LD', () => {
  const base = { priceIdr: 2299000, priceUpdatedAt: new Date('2026-12-20T00:00:00Z') };

  it('mengeluarkan harga bila terisi dan masih segar', () => {
    expect(offerPrice(base, NOW)).toEqual({ price: 2299000, priceHigh: null });
  });

  it('meneruskan rentang harga sebagai priceHigh', () => {
    expect(offerPrice({ ...base, priceMaxIdr: 2699000 }, NOW)).toEqual({
      price: 2299000,
      priceHigh: 2699000,
    });
  });

  it('TIDAK mengeluarkan offers saat harga kosong atau nol', () => {
    // Harga 0 di structured data adalah pelanggaran, bukan harga gratis.
    expect(offerPrice({ ...base, priceIdr: null }, NOW)).toBeNull();
    expect(offerPrice({ ...base, priceIdr: 0 }, NOW)).toBeNull();
    expect(offerPrice({ priceUpdatedAt: base.priceUpdatedAt }, NOW)).toBeNull();
  });

  it('TIDAK mengeluarkan offers saat harga basi atau tanpa tanggal', () => {
    expect(
      offerPrice({ priceIdr: 2299000, priceUpdatedAt: daysAgo(PRICE_STALE_DAYS) }, NOW),
    ).toBeNull();
    expect(offerPrice({ priceIdr: 2299000, priceUpdatedAt: null }, NOW)).toBeNull();
  });

  it('priceHigh yang tidak lebih besar dari harga diabaikan', () => {
    expect(offerPrice({ ...base, priceMaxIdr: 2299000 }, NOW)?.priceHigh).toBeNull();
    expect(offerPrice({ ...base, priceMaxIdr: 1000 }, NOW)?.priceHigh).toBeNull();
  });
});
