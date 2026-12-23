import { describe, it, expect } from 'vitest';
import { canonicalModel } from '../scripts/classify_devices';

/**
 * Test untuk normalisasi nama model hasil scraping phonedb.net.
 *
 * Fungsi ini menentukan slug publik yang akan diindeks crawler, jadi
 * kesalahannya mahal: nama terlalu agresif → model berbeda bertabrakan;
 * terlalu konservatif → URL tetap sampah.
 */

describe('canonicalModel — membersihkan noise scraping', () => {
  it('membuang codename dalam kurung', () => {
    expect(
      canonicalModel(
        'Xiaomi',
        'Xiaomi Poco C71 4G Premium Edition Dual SIM TD-LTE IN 64GB 25028PC03I (Xiaomi Serenity)',
      ),
    ).toBe('Poco C71 4G');
  });

  it('membuang storage, kode model, edisi, SIM, jaringan, dan wilayah', () => {
    expect(
      canonicalModel(
        'Xiaomi',
        'Xiaomi Redmi A5 4G Standard Edition Dual SIM TD-LTE MEA 64GB 25028RN03A (Xiaomi Serenity)',
      ),
    ).toBe('Redmi A5 4G');
  });

  it('membuang prefix brand yang duplikat dengan kolom brand', () => {
    expect(canonicalModel('Samsung', 'Samsung Galaxy S24 Ultra')).toBe('Galaxy S24 Ultra');
  });

  it('mempertahankan nama yang sudah bersih', () => {
    expect(canonicalModel('Apple', 'iPhone 16 Pro Max')).toBe('iPhone 16 Pro Max');
    expect(canonicalModel('Google', 'Pixel 9 Pro XL')).toBe('Pixel 9 Pro XL');
    expect(canonicalModel('OnePlus', '12')).toBe('12');
  });

  // Regresi: parenthetical satu token adalah bagian nama produk, bukan codename.
  // Membuangnya mengubah "Nothing Phone (2)" menjadi "Phone" — salah.
  it('mempertahankan parenthetical satu token', () => {
    expect(canonicalModel('Nothing', 'Phone (2)')).toBe('Phone (2)');
    expect(canonicalModel('Apple', 'iPhone SE (2022)')).toBe('iPhone SE (2022)');
  });

  it('mempertahankan tanda + pada nama produk', () => {
    expect(canonicalModel('Xiaomi', 'Redmi Note 13 Pro+')).toBe('Redmi Note 13 Pro+');
  });

  it('tidak menyisakan spasi ganda atau spasi di tepi', () => {
    const out = canonicalModel(
      'Xiaomi',
      'Xiaomi Redmi A7 Pro 4G Standard Edition Dual SIM TD-LTE APAC 128GB 25128RN17A (Xiaomi Arctic)',
    );
    expect(out).toBe('Redmi A7 Pro 4G');
    expect(out).not.toMatch(/\s{2,}/);
    expect(out).toBe(out.trim());
  });
});

describe('canonicalModel — model berbeda tetap terpisah', () => {
  // Kalau normalisasi terlalu agresif, dua model berbeda bisa jatuh ke grup
  // yang sama dan salah satunya akan diarsipkan sebagai "varian" — kehilangan
  // model yang sah.
  it('Pro dan non-Pro tidak bertabrakan', () => {
    expect(canonicalModel('Xiaomi', 'Redmi A7 Pro 4G Standard Edition')).not.toBe(
      canonicalModel('Xiaomi', 'Redmi A7 4G Standard Edition'),
    );
  });

  it('4G dan 5G tidak bertabrakan', () => {
    expect(canonicalModel('Xiaomi', 'Redmi A7 Pro 4G Standard Edition')).not.toBe(
      canonicalModel('Xiaomi', 'Redmi A7 Pro 5G Standard Edition'),
    );
  });

  it('varian storage dari model yang sama bertabrakan (memang tujuannya)', () => {
    const a = canonicalModel('Xiaomi', 'Xiaomi Redmi A5 4G Standard Edition Dual SIM TD-LTE EU 64GB 25028RN03Y (Xiaomi Serenity)');
    const b = canonicalModel('Xiaomi', 'Xiaomi Redmi A5 4G Premium Edition Dual SIM TD-LTE IN 128GB 25028RN03I (Xiaomi Serenity)');
    expect(a).toBe(b);
  });
});
