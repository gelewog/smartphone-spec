import { describe, it, expect } from 'vitest';
import { parseCanonical } from '@/lib/canonical-name';

/**
 * Test ini menjaga kolom `canonicalName` tetap terisi dan tetap benar.
 *
 * Kenapa perlu: `parseCanonical()` sudah ada sejak Fase 1 SP-2, tapi kolom
 * `canonical_name` di database ternyata NULL untuk SELURUH 26 device
 * published. Artinya fungsi itu tidak pernah dipakai untuk mengisi data lama —
 * hanya untuk impor baru, dan tidak ada impor baru. Akibatnya pencarian fuzzy
 * kehilangan salah satu dari empat cabangnya tanpa ada yang tahu.
 *
 * Test ini tidak menyentuh database (tidak ada DB di CI), jadi ia mengunci
 * PERILAKU fungsi; `scripts/backfill-canonical.ts` yang menjalankannya ke data.
 */

describe('parseCanonical — kasus nyata dari dataset', () => {
  it('membuang merek dari nama model', () => {
    const { canonical } = parseCanonical('Xiaomi', 'Xiaomi Redmi A5 4G');
    expect(canonical).toBe('Redmi A5 4G');
  });

  it('tidak menggandakan merek saat model sudah tanpa merek', () => {
    const { canonical } = parseCanonical('Xiaomi', 'Redmi A5 4G');
    expect(canonical).toBe('Redmi A5 4G');
  });

  it('membuang kata edisi dari canonical dan menyimpannya sebagai varian', () => {
    const { canonical, variants } = parseCanonical(
      'Xiaomi',
      'Redmi A5 4G Premium Edition IN',
    );
    expect(canonical).toBe('Redmi A5 4G');
    expect(variants.join(' ')).toContain('Premium');
  });

  it('membuang sufiks wilayah', () => {
    const { canonical } = parseCanonical('Samsung', 'Galaxy A16 5G EU');
    // "EU" adalah penanda wilayah, bukan bagian nama produk.
    expect(canonical).not.toMatch(/\bEU\b/);
    expect(canonical).toContain('Galaxy A16');
  });

  it('membuang ukuran storage dari canonical', () => {
    const { canonical } = parseCanonical('Xiaomi', 'Redmi Note 13 256GB');
    expect(canonical).toBe('Redmi Note 13');
  });

  it('mempertahankan penanda jaringan 4G/5G — itu pembeda produk nyata', () => {
    // Ini mudah salah: "5G" bukan varian, itu model yang berbeda harganya.
    expect(parseCanonical('Xiaomi', 'Redmi A7 Pro 5G').canonical).toBe(
      'Redmi A7 Pro 5G',
    );
    expect(parseCanonical('Xiaomi', 'Redmi A7 Pro 4G').canonical).toBe(
      'Redmi A7 Pro 4G',
    );
  });

  it('tidak pernah mengembalikan string kosong untuk model yang ada isinya', () => {
    // Canonical kosong akan lolos ke metadata dan judul halaman sebagai "".
    // Model yang benar-benar kosong dikecualikan: tidak ada yang bisa
    // dikanonikalisasi, dan pemanggil harus memperlakukannya sebagai data
    // tidak lengkap — bukan diam-diam mendapat nama karangan.
    for (const model of ['Xiaomi', '???', '5G', 'Redmi A5 4G']) {
      const { canonical } = parseCanonical('Xiaomi', model);
      expect(canonical.length).toBeGreaterThan(0);
    }
  });

  it('mengembalikan kosong untuk model kosong, bukan mengarang', () => {
    expect(parseCanonical('Xiaomi', '').canonical).toBe('');
    expect(parseCanonical('Xiaomi', '   ').canonical).toBe('');
  });

  it('idempoten: canonical dari canonical tetap canonical', () => {
    // Backfill aman dijalankan berulang — kalau tidak idempoten, setiap
    // menjalankan ulang script akan memotong nama produk lebih pendek lagi.
    const first = parseCanonical('Xiaomi', 'Redmi A5 4G Premium Edition IN').canonical;
    const second = parseCanonical('Xiaomi', first).canonical;
    expect(second).toBe(first);
  });
});

describe('parseCanonical — judul scrape panjang (bentuk data sebenarnya)', () => {
  // Judul nyata dari database. Test ini ada karena backfill pertama
  // menghasilkan canonical yang nyaris sama panjang dengan judul aslinya:
  // pemindaian dari kanan berhenti di "TD-LTE" dan menyerah.
  const REAL_TITLE =
    'Redmi A5 4G Premium Edition Dual SIM TD-LTE EU 128GB 25028RN03Y (Xiaomi Serenity)';

  it('memotong seluruh ekor spesifikasi, bukan hanya sebagian', () => {
    const { canonical } = parseCanonical('Xiaomi', REAL_TITLE);
    expect(canonical).toBe('Redmi A5 4G');
  });

  it('membuang nama kode dalam tanda kurung', () => {
    const { canonical } = parseCanonical('Xiaomi', REAL_TITLE);
    expect(canonical).not.toContain('Serenity');
    expect(canonical).not.toContain('(');
  });

  it('membuang kode pabrik', () => {
    const { canonical } = parseCanonical('Xiaomi', REAL_TITLE);
    expect(canonical).not.toMatch(/25028RN03Y/);
  });

  it('membuang penanda SIM dan pita jaringan', () => {
    const { canonical } = parseCanonical('Xiaomi', REAL_TITLE);
    expect(canonical).not.toMatch(/Dual SIM/i);
    expect(canonical).not.toMatch(/TD-LTE/i);
  });

  it('menyimpan sisa judul sebagai varian, tidak membuangnya', () => {
    const { variants } = parseCanonical('Xiaomi', REAL_TITLE);
    expect(variants.length).toBe(1);
    expect(variants[0]).toContain('128GB');
  });

  it('mempertahankan "Pro Max" utuh — bukan dua produk yang sama', () => {
    // Backfill pertama menghasilkan "iPhone 16 Pro" dari "iPhone 16 Pro Max",
    // karena "max" diperlakukan sebagai kata edisi.
    expect(parseCanonical('Apple', 'iPhone 16 Pro Max').canonical).toBe(
      'iPhone 16 Pro Max',
    );
  });

  it('mempertahankan "Ultra" utuh', () => {
    expect(parseCanonical('Samsung', 'Galaxy S24 Ultra').canonical).toBe(
      'Galaxy S24 Ultra',
    );
  });

  it('mempertahankan "Pro+" utuh', () => {
    expect(parseCanonical('Xiaomi', 'Redmi Note 13 Pro+').canonical).toBe(
      'Redmi Note 13 Pro+',
    );
  });

  it('tidak memotong nama yang tidak punya ekor spesifikasi', () => {
    expect(parseCanonical('Sony', 'Xperia 1 VI').canonical).toBe('Xperia 1 VI');
    expect(parseCanonical('Apple', 'iPhone SE (2022)').canonical).toBe(
      'iPhone SE',
    );
  });

  it('membedakan 4G dan 5G sebagai produk berbeda', () => {
    const a = parseCanonical('Xiaomi', 'Redmi A7 Pro 4G Standard Edition EU').canonical;
    const b = parseCanonical('Xiaomi', 'Redmi A7 Pro 5G Standard Edition IN').canonical;
    expect(a).toBe('Redmi A7 Pro 4G');
    expect(b).toBe('Redmi A7 Pro 5G');
    expect(a).not.toBe(b);
  });
});
