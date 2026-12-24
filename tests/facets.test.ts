import { describe, it, expect } from 'vitest';
import {
  FACETS,
  FACET_SLUGS,
  getFacet,
  rearCameraMp,
  relatedFacets,
  selectFacetDevices,
  type FacetContext,
  type FacetDevice,
} from '@/lib/facets';

/**
 * Test ini menjaga klaim halaman facet terhadap datanya.
 *
 * Yang diuji bukan "apakah halamannya render" — itu pekerjaan build. Yang
 * diuji adalah hal-hal yang kalau salah menghasilkan halaman yang tampak benar
 * tapi menyesatkan: ambang yang tidak cocok dengan teks, tautan ke facet
 * kosong, dan jawaban FAQ yang mengarang angka.
 */

function device(overrides: Partial<FacetDevice> & { slug: string }): FacetDevice {
  return {
    model: overrides.slug,
    year: 2024,
    imageUrl: null,
    priceIdr: null,
    ram: 8,
    storage: 256,
    batteryCapacity: 5000,
    displaySize: 6.5,
    displayRefreshRate: 120,
    rearCamera: '50 MP (wide)',
    chipset: 'Chipset A',
    has5g: true,
    nfc: true,
    brand: { name: 'Merek', slug: 'merek' },
    ...overrides,
  };
}

describe('rearCameraMp', () => {
  it('mengambil angka MP pertama', () => {
    expect(rearCameraMp('50 MP (wide) + 8 MP (ultrawide)')).toBe(50);
    expect(rearCameraMp('13.0 MP camera')).toBe(13);
    expect(rearCameraMp('200 MP')).toBe(200);
  });

  it('mengembalikan null, bukan 0, saat tidak ada angka', () => {
    // 0 akan lolos ambang ">= 0" dan diam-diam memasukkan perangkat tanpa data.
    expect(rearCameraMp(null)).toBeNull();
    expect(rearCameraMp('')).toBeNull();
    expect(rearCameraMp('kamera depan')).toBeNull();
  });
});

describe('registry FACETS', () => {
  it('punya 8 facet sesuai ROADMAP §6.2', () => {
    expect(FACETS).toHaveLength(8);
    expect(FACET_SLUGS).toHaveLength(8);
  });

  it('tidak memuat facet harga selama priceIdr masih kosong', () => {
    // Halaman "HP di bawah 3 juta" tanpa data harga hanya bisa diisi tebakan.
    expect(FACET_SLUGS).not.toContain('harga-di-bawah-3-juta');
  });

  it('semua slug unik dan URL-safe', () => {
    expect(new Set(FACET_SLUGS).size).toBe(FACET_SLUGS.length);
    for (const slug of FACET_SLUGS) {
      expect(slug).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('setiap facet punya konten asli yang cukup', () => {
    for (const facet of FACETS) {
      expect(facet.title.length, facet.slug).toBeGreaterThan(20);
      expect(facet.description.length, facet.slug).toBeGreaterThan(60);
      // Intro minimal dua paragraf — syarat §6.2, bukan satu kalimat.
      expect(facet.intro.length, facet.slug).toBeGreaterThanOrEqual(2);
      expect(facet.criteria.length, facet.slug).toBeGreaterThanOrEqual(3);
      expect(facet.faq.length, facet.slug).toBeGreaterThanOrEqual(3);
    }
  });

  it('heading tidak identik dengan title (mencegah duplikasi H1/title)', () => {
    for (const facet of FACETS) {
      expect(facet.heading, facet.slug).not.toBe(facet.title);
    }
  });

  it('semua facet terkait menunjuk slug yang benar-benar ada', () => {
    for (const facet of FACETS) {
      for (const slug of facet.related) {
        expect(getFacet(slug), `${facet.slug} → ${slug}`).not.toBeNull();
      }
    }
  });

  it('tidak ada facet yang menautkan dirinya sendiri', () => {
    for (const facet of FACETS) {
      expect(facet.related, facet.slug).not.toContain(facet.slug);
    }
  });
});

describe('getFacet', () => {
  it('mengembalikan definisi untuk slug dikenal', () => {
    expect(getFacet('5g')?.slug).toBe('5g');
  });

  it('mengembalikan null untuk slug tak dikenal (pemanggil notFound)', () => {
    expect(getFacet('tidak-ada')).toBeNull();
    expect(getFacet('harga-di-bawah-3-juta')).toBeNull();
  });
});

describe('predikat facet — ambang sesuai teks halaman', () => {
  it('5g hanya menerima has5g true', () => {
    const facet = getFacet('5g')!;
    expect(facet.match(device({ slug: 'a', has5g: true }))).toBe(true);
    expect(facet.match(device({ slug: 'b', has5g: false }))).toBe(false);
  });

  it('ram-8gb memakai ambang "minimal 8", bukan "tepat 8"', () => {
    const facet = getFacet('ram-8gb')!;
    expect(facet.match(device({ slug: 'a', ram: 7 }))).toBe(false);
    expect(facet.match(device({ slug: 'b', ram: 8 }))).toBe(true);
    expect(facet.match(device({ slug: 'c', ram: 16 }))).toBe(true);
    // null tidak boleh lolos: `(null ?? 0) >= 8` = false.
    expect(facet.match(device({ slug: 'd', ram: null }))).toBe(false);
  });

  it('storage-256gb dan baterai-6000mah memakai ambang minimal', () => {
    const storage = getFacet('storage-256gb')!;
    expect(storage.match(device({ slug: 'a', storage: 128 }))).toBe(false);
    expect(storage.match(device({ slug: 'b', storage: 256 }))).toBe(true);
    expect(storage.match(device({ slug: 'c', storage: 512 }))).toBe(true);

    const battery = getFacet('baterai-6000mah')!;
    expect(battery.match(device({ slug: 'a', batteryCapacity: 5000 }))).toBe(false);
    expect(battery.match(device({ slug: 'b', batteryCapacity: 6000 }))).toBe(true);
    expect(battery.match(device({ slug: 'c', batteryCapacity: null }))).toBe(false);
  });

  it('gaming mensyaratkan RAM DAN refresh rate (irisan, bukan gabungan)', () => {
    const facet = getFacet('gaming')!;
    expect(facet.match(device({ slug: 'a', ram: 8, displayRefreshRate: 120 }))).toBe(true);
    expect(facet.match(device({ slug: 'b', ram: 8, displayRefreshRate: 60 }))).toBe(false);
    expect(facet.match(device({ slug: 'c', ram: 6, displayRefreshRate: 120 }))).toBe(false);
  });

  it('kamera-terbaik tidak memasukkan perangkat tanpa data kamera', () => {
    const facet = getFacet('kamera-terbaik')!;
    expect(facet.match(device({ slug: 'a', rearCamera: '50 MP (wide)' }))).toBe(true);
    expect(facet.match(device({ slug: 'b', rearCamera: null }))).toBe(false);
  });

  it('layar-besar memakai ambang 6.7 inci', () => {
    const facet = getFacet('layar-besar')!;
    expect(facet.match(device({ slug: 'a', displaySize: 6.6 }))).toBe(false);
    expect(facet.match(device({ slug: 'b', displaySize: 6.7 }))).toBe(true);
  });
});

describe('selectFacetDevices', () => {
  it('menyaring dan mengurutkan secara deterministik', () => {
    const facet = getFacet('ram-8gb')!;
    const devices = [
      device({ slug: 'a', ram: 8, year: 2023 }),
      device({ slug: 'b', ram: 12, year: 2024 }),
      device({ slug: 'c', ram: 6, year: 2025 }),
    ];
    const result = selectFacetDevices(facet, devices);
    expect(result.map((d) => d.slug)).toEqual(['b', 'a']);
  });

  it('urutan stabil untuk tahun dan nama sama (sitemap butuh ini)', () => {
    const facet = getFacet('5g')!;
    const devices = [
      device({ slug: 'z', model: 'Zeta', year: 2024 }),
      device({ slug: 'a', model: 'Alpha', year: 2024 }),
    ];
    expect(selectFacetDevices(facet, devices).map((d) => d.model)).toEqual(['Alpha', 'Zeta']);
  });

  it('tidak memutasi input', () => {
    const facet = getFacet('5g')!;
    const devices = [device({ slug: 'b' }), device({ slug: 'a', model: 'A' })];
    const before = devices.map((d) => d.slug);
    selectFacetDevices(facet, devices);
    expect(devices.map((d) => d.slug)).toEqual(before);
  });
});

describe('relatedFacets', () => {
  it('membuang facet terkait yang kosong untuk dataset ini', () => {
    const facet = getFacet('5g')!;
    // Dataset hanya berisi perangkat 5G tanpa NFC, layar 6.8" → facet 'nfc'
    // harus hilang, 'layar-besar' dan 'gaming' harus tetap ada.
    const devices = [device({ slug: 'a', has5g: true, nfc: false, displaySize: 6.8 })];
    const related = relatedFacets(facet, devices).map((f) => f.slug);
    expect(related).not.toContain('nfc');
    expect(related).toContain('layar-besar');
    expect(related).toContain('gaming');
  });

  it('mengembalikan array kosong bila tidak ada yang berisi', () => {
    const facet = getFacet('5g')!;
    const devices = [device({ slug: 'a', has5g: true, nfc: false, ram: 4, displaySize: 6.1 })];
    expect(relatedFacets(facet, devices)).toEqual([]);
  });
});

describe('jawaban FAQ berbasis data', () => {
  function ctx(devices: FacetDevice[]): FacetContext {
    return { count: devices.length, totalPublished: 26, devices };
  }

  it('menyebut jumlah nyata, bukan angka karangan', () => {
    const facet = getFacet('5g')!;
    const devices = [device({ slug: 'a' }), device({ slug: 'b' })];
    const answer = facet.faq[0].answer(ctx(devices));
    expect(answer).toContain('2');
    expect(answer).toContain('26');
  });

  it('menghitung irisan fitur dari devices, bukan dari jumlah total', () => {
    const facet = getFacet('5g')!;
    const nfcQuestion = facet.faq.find((f) => /NFC/.test(f.question))!;
    const devices = [
      device({ slug: 'a', nfc: true }),
      device({ slug: 'b', nfc: false }),
      device({ slug: 'c', nfc: false }),
    ];
    const answer = nfcQuestion.answer(ctx(devices));
    expect(answer).toContain('1');
    expect(answer).toContain('3');
  });

  it('semua jawaban tidak kosong untuk dataset kosong', () => {
    for (const facet of FACETS) {
      for (const item of facet.faq) {
        const answer = item.answer(ctx([]));
        expect(answer.length, `${facet.slug}: ${item.question}`).toBeGreaterThan(20);
      }
    }
  });
});
