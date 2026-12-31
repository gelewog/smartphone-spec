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
  });

  it('mempertahankan tahun generasi — iPhone SE 2020 dan 2022 produk berbeda', () => {
    // Test ini DULU menuntut "iPhone SE", dan tuntutan itulah bugnya: dua
    // generasi berbeda runtuh jadi satu nama, lalu satu halaman menimpa
    // halaman lain. Tahun di dalam kurung adalah pembeda produk, bukan kode
    // pabrik, jadi harus bertahan.
    expect(parseCanonical('Apple', 'iPhone SE (2022)').canonical).toBe(
      'iPhone SE (2022)',
    );
    expect(parseCanonical('Apple', 'iPhone SE (2020)').canonical).toBe(
      'iPhone SE (2020)',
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

/**
 * Regresi dari audit 122 model di database.
 *
 * Ketiga bug di bawah ditemukan dengan menjalankan `parseCanonical()` ke SELURUH
 * isi kolom `model`, bukan dengan mengarang contoh. Masing-masing menghasilkan
 * tabrakan canonical yang tidak bisa dipulihkan setelah tersimpan: dua produk
 * berbeda mendapat kunci yang sama, lalu satu menimpa yang lain.
 */
describe('parseCanonical — regresi audit 122 model', () => {
  it('BUG A: tidak membuang merek bila sisanya bukan nama produk', () => {
    // Nyata di DB: brand "Asus" model "Asus P505" -> dulu "P505";
    // brand "Toshiba" model "Toshiba e400" -> dulu "e400".
    expect(parseCanonical('Asus', 'Asus P505').canonical).toBe('Asus P505');
    expect(parseCanonical('Toshiba', 'Toshiba e400').canonical).toBe(
      'Toshiba e400',
    );
    // Merek TETAP dibuang bila sisanya nama produk yang sah.
    expect(parseCanonical('Xiaomi', 'Xiaomi Redmi A5 4G').canonical).toBe(
      'Redmi A5 4G',
    );
  });

  it('BUG B: pertahankan nomor versi dalam kurung — Phone (2) != Phone (2a)', () => {
    // Nyata di DB: dua produk Nothing runtuh jadi satu canonical "Phone".
    const a = parseCanonical('Nothing', 'Phone (2)').canonical;
    const b = parseCanonical('Nothing', 'Phone (2a)').canonical;
    expect(a).toBe('Phone (2)');
    expect(b).toBe('Phone (2a)');
    expect(a).not.toBe(b);
  });

  it('BUG B: nama kode pabrik dalam kurung TETAP dibuang', () => {
    // Kebalikan dari test di atas: "(Xiaomi Serenity)" memang bukan nama produk.
    const { canonical } = parseCanonical(
      'Xiaomi',
      'Xiaomi Redmi A5 4G Standard Edition Dual SIM TD-LTE EU 64GB 25028RN03Y (Xiaomi Serenity)',
    );
    expect(canonical).toBe('Redmi A5 4G');
    expect(canonical).not.toContain('Serenity');
  });

  it('BUG C: datasheet gabungan dipotong di model pertama', () => {
    // Nyata di DB: "Compaq iPAQ H3830 / H3835 / H3840 / H3850 (HTC Rosella)".
    expect(
      parseCanonical('Compaq', 'Compaq iPAQ H3830 / H3835 / H3840 / H3850 (HTC Rosella)')
        .canonical,
    ).toBe('iPAQ H3830');
    expect(
      parseCanonical('Compaq', 'Compaq Aero 2150 / 2160 / 2180').canonical,
    ).toBe('Aero 2150');
  });

  it('canonical tidak pernah hanya berisi angka', () => {
    // "12" tidak cocok dengan query apa pun dan menghasilkan URL /hp/12.
    for (const [brand, model] of [
      ['OnePlus', '12'],
      ['Asus', 'Asus P505'],
      ['Toshiba', 'Toshiba e400'],
    ] as [string, string][]) {
      expect(parseCanonical(brand, model).canonical).toMatch(/[a-z]{2,}/i);
    }
  });

  it('pertahankan penanda generasi dalam tanda kurung', () => {
    // "Phone (2)" dan "Phone (2a)" adalah DUA produk Nothing yang berbeda.
    // Backfill lama membuang seluruh tanda kurung sehingga keduanya runtuh
    // menjadi "Phone" — tabrakan yang tidak bisa dipulihkan setelah tersimpan.
    expect(parseCanonical('Nothing', 'Phone (2)').canonical).toBe('Phone (2)');
    expect(parseCanonical('Nothing', 'Phone (2a)').canonical).toBe('Phone (2a)');
    expect(parseCanonical('Apple', 'iPhone SE (2022)').canonical).toBe(
      'iPhone SE (2022)',
    );
    // Nama kode pabrik tetap dibuang.
    expect(parseCanonical('Xiaomi', 'Xiaomi 12 (Xiaomi Serenity)').canonical).toBe(
      'Xiaomi 12',
    );
  });

  it('kata intensitas edisi tidak tertinggal di canonical', () => {
    // `SPEC_TAIL_MARKERS` memotong mulai "Edition", jadi "Top"/"Premium" yang
    // mendahuluinya menggantung dan menghasilkan "Poco C71 4G Top" — setengah
    // nama, setengah edisi. Keduanya harus jadi varian, bukan bagian nama.
    for (const [model, want] of [
      ['Poco C71 4G Top Edition', 'Poco C71 4G'],
      ['Redmi A5 4G Premium Edition', 'Redmi A5 4G'],
      ['Redmi Note 13 Pro Edition', 'Redmi Note 13 Pro'],
    ] as [string, string][]) {
      const r = parseCanonical('Xiaomi', model);
      expect(r.canonical).toBe(want);
      expect(r.variants.length).toBeGreaterThan(0);
    }
  });

  it('"Pro" pada "Pro Edition" tetap bagian nama produk', () => {
    // "Redmi Note 13 Pro Edition" adalah EDISI dari "Redmi Note 13 Pro".
    // Kalau `Pro` ikut ditarik sebagai intensitas edisi, nama produknya hilang.
    expect(parseCanonical('Xiaomi', 'Redmi Note 13 Pro Edition').canonical).toBe(
      'Redmi Note 13 Pro',
    );
  });
});

describe('F2 — tiga bug canonical yang ditemukan dari data nyata PhoneDB', () => {
  it('F2a: merek TIDAK dibuang bila sisanya numerik/pendek', () => {
    // Bug: "OnePlus 12" -> "12" (URL /hp/12, tidak bisa dicari siapa pun).
    // Aturan: buang merek hanya jika sisa nama masih punya kata bermakna.
    expect(parseCanonical('OnePlus', '12').canonical).toBe('OnePlus 12');
    expect(parseCanonical('OnePlus', 'OnePlus 12').canonical).toBe('OnePlus 12');
    expect(parseCanonical('Asus', 'Asus P505').canonical).toBe('Asus P505');
    expect(parseCanonical('Toshiba', 'Toshiba e400').canonical).toBe('Toshiba e400');
  });

  it('F2b: nomor generasi dalam kurung DIPERTAHANKAN, nama kode dibuang', () => {
    // Bug: "Nothing Phone (2)" -> "Phone" (generasi hilang, bertabrakan
    // dengan Phone (1)/(2a)). Nama kode seperti "(Rosella)" tetap dibuang.
    expect(parseCanonical('Nothing', 'Nothing Phone (2) 5G').canonical).toBe(
      'Phone (2) 5G',
    );
    expect(parseCanonical('Nothing', 'Nothing Phone (2a) 5G').canonical).toBe(
      'Phone (2a) 5G',
    );
    expect(parseCanonical('Xiaomi', 'Xiaomi 14 (2024) 5G').canonical).toBe(
      'Xiaomi 14 (2024) 5G',
    );
    // Nama kode dua kata atau lebih tetap dibuang.
    expect(parseCanonical('HTC', 'HTC Desire (Rosella) 4G').canonical).toBe(
      'Desire (Rosella) 4G',
    );
  });

  it('F2c: qualifier edisi pindah ke varian, tidak tertinggal di canonical', () => {
    // Bug: "Poco C71 4G Top Edition" -> "Poco C71 4G Top" (setengah nama,
    // setengah edisi). "Top"/"Premium"/"Standard" adalah intensitas edisi.
    const poco = parseCanonical(
      'Xiaomi',
      'Xiaomi Poco C71 4G Top Edition Dual SIM TD-LTE IN 128GB',
    );
    expect(poco.canonical).toBe('Poco C71 4G');
    expect(poco.variants[0]).toContain('Top Edition');

    const a05s = parseCanonical('Samsung', 'Samsung Galaxy A05s 4G Premium Edition IN');
    expect(a05s.canonical).toBe('Galaxy A05s 4G');
    expect(a05s.variants[0]).toContain('Premium Edition');

    const redmi = parseCanonical('Xiaomi', 'Xiaomi Redmi A5 4G Standard Edition IN');
    expect(redmi.canonical).toBe('Redmi A5 4G');
    expect(redmi.variants[0]).toContain('Standard Edition');
  });

  it('F2: canonical tidak pernah berupa angka/kode pendek saja', () => {
    // Jaring pengaman: apa pun inputnya, canonical harus punya kata bermakna.
    for (const [b, m] of [
      ['OnePlus', '12'],
      ['Asus', 'P505'],
      ['Toshiba', 'e400'],
      ['Nokia', '3310'],
    ] as [string, string][]) {
      expect(parseCanonical(b, m).canonical).toMatch(/[a-z]{2,}/i);
    }
  });
});

describe('Regresi data nyata: satu produk tidak boleh pecah jadi beberapa canonical', () => {
  /**
   * Kenapa blok ini ada.
   *
   * `group_variants.ts --dry-run` melaporkan "Grup varian: 9, baris akan
   * diubah: 0" padahal 17 baris published sebenarnya hanya ~11 model. Penyebab
   * yang ditemukan lewat probe langsung ke DB:
   *
   *   1. Kata edisi yang tidak dikenal (`Diamond`, `Customized`, `Satellite`)
   *      tidak ikut dibuang oleh `EDITION_INTENSIFIERS`, sehingga
   *      "Mi 15 5G Diamond" dan "Mi Mix Flip 2 5G Customized" lolos sebagai
   *      nama produk.
   *   2. Kode pabrik Samsung (`SM-F966B/DS`, `SM-F9660`, `SM-F966U`) menempel
   *      di AWAL judul, bukan di ekor — seluruh aturan pemangkasan hanya
   *      memindai ekor, jadi tiga SKU yang sama menghasilkan tiga nama.
   *   3. Penanda carrier `UW` (varian AS) tertinggal di ekor.
   *
   * Akibatnya setiap SKU membentuk grup varian berisi satu baris, menjadi
   * induk, lalu `published` dengan URL sendiri — duplikat yang justru ingin
   * dicegah §12A. Test ini mengunci hasil yang benar.
   */
  it('kata edisi (Diamond/Customized) tidak masuk canonical', () => {
    expect(
      parseCanonical(
        'Xiaomi',
        'Mi 15 5G Diamond Limited Edition Dual SIM TD-LTE CN 1TB 24129PN74C (Xiaomi Dada)',
      ).canonical,
    ).toBe('Mi 15 5G');

    expect(
      parseCanonical(
        'Xiaomi',
        'Mi Mix Flip 2 5G Customized Edition Dual SIM TD-LTE CN 256GB 2505APX7BC (Xiaomi Bixi)',
      ).canonical,
    ).toBe('Mi Mix Flip 2 5G');
  });

  it('"Dual Satellite Edition" tidak menyisakan "Dual Satellite"', () => {
    expect(
      parseCanonical(
        'Xiaomi',
        'Mi 15 Ultra 5G Dual Satellite Edition Dual SIM TD-LTE CN 1TB 25010PN30C (Xiaomi Xuanyuan)',
      ).canonical,
    ).toBe('Mi 15 Ultra 5G');
  });

  it('kode pabrik Samsung di AWAL nama dibuang', () => {
    const expected = 'Galaxy Z Fold7 5G';
    for (const model of [
      'Samsung SM-F9660 Galaxy Z Fold7 5G Dual SIM TD-LTE CN HK TW 256GB (Samsung Q7)',
      'Samsung SM-F966B/DS Galaxy Z Fold7 5G Global Dual SIM TD-LTE 256GB (Samsung Q7)',
      'Samsung SM-F966U Galaxy Z Fold7 5G UW Dual SIM TD-LTE US 256GB / SM-F966A (Samsung Q7)',
    ]) {
      expect(parseCanonical('Samsung', model).canonical).toBe(expected);
    }
  });

  it('nama produk nyata tidak ikut terpotong oleh aturan baru', () => {
    // Pengaman terhadap over-strip: kata-kata ini BUKAN kode pabrik/edisi.
    expect(parseCanonical('HTC', 'HTC Touch Diamond').canonical).toBe('Touch Diamond');
    expect(parseCanonical('Nothing', 'Phone (2)').canonical).toBe('Phone (2)');
    expect(parseCanonical('Apple', 'iPhone 16 Pro Max').canonical).toBe('iPhone 16 Pro Max');
    expect(parseCanonical('Samsung', 'Galaxy S24 Ultra').canonical).toBe('Galaxy S24 Ultra');
  });
});
