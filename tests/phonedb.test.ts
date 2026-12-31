import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import https from "node:https";
import {
  parseSearchResults,
  fetchDeviceDetail,
  fetchDeviceById,
  findLatestDeviceId,
  findFirstDeviceId,
  isDevicePage,
  parseDetailName,
  parseDetailSlug,
  parseDetailImage,
  parsePrice,
  resetLatestDeviceIdCache,
  type ScrapeDevicePreview,
} from "../src/lib/phonedb";
import { PHONEDB_INTERMEDIATE_CA } from "../src/lib/phonedb-ca";

// Fixture: potongan HTML hasil pencarian phonedb.net
const SEARCH_HTML = `
<html><body>
<div class="content_block">
  <a href="index.php?m=device&amp;id=4021&amp;c=samsung-galaxy-a15">
    <img src="img/samsung_galaxy_a15_thumb.jpg">Samsung Galaxy A15
  </a>
  <a href="index.php?m=device&amp;id=4021&amp;c=samsung-galaxy-a15">All details</a>
  <a href="index.php?m=device&amp;id=3990&amp;c=xiaomi-redmi-13c">
    Xiaomi Redmi 13C
  </a>
  <a href="index.php?m=device&amp;id=4021&amp;c=samsung-galaxy-a15">dup link</a>
</div>
</body></html>`;

// Fixture: potongan halaman detail phonedb (tabel spesifikasi)
const DETAIL_HTML = `
<html><body>
<img src="img/samsung_galaxy_a15_main.jpg" alt="device">
<table>
<tr><td>Released</td><td>2023</td><td>December</td></tr>
<tr><td>Price</td><td>200 USD</td></tr>
<tr><td>Display Diagonal</td><td>171.3 mm</td></tr>
<tr><td>Display Type</td><td>Super AMOLED</td></tr>
<tr><td>Resolution</td><td>720x1600</td></tr>
<tr><td>Display Refresh Rate</td><td>90 Hz</td></tr>
<tr><td>Application processor, Chipset:</td><td>MediaTek Helio G99</td></tr>
<tr><td>CPU</td><td>2x2.2 GHz Cortex-A76</td></tr>
<tr><td>Graphical Controller</td><td>Mali-G57 MC2</td></tr>
<tr><td>Operating System</td><td>Android 13</td></tr>
<tr><td>RAM Capacity (converted)</td><td>4 GiB RAM</td></tr>
<tr><td>Non-volatile Memory Capacity (converted)</td><td>128 GB</td></tr>
<tr><td>Nominal Battery Capacity</td><td>6000 mAh</td></tr>
<tr><td>Mass</td><td>199 g</td></tr>
<tr><td>Dimensions</td><td>160.1 x 76.8 x 8.4 mm</td></tr>
<tr><td>Supported Cellular Networks</td><td>GSM, LTE, 5G/NR</td></tr>
<tr><td>Wireless Services</td><td>Bluetooth, NFC</td></tr>
<tr><td>Protection from liquids</td><td>No</td></tr>
</table>
</body></html>`;

describe("parseSearchResults", () => {
  it("mengekstrak device dari HTML pencarian", () => {
    const results = parseSearchResults(SEARCH_HTML);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      phonedbId: 4021,
      slug: "samsung-galaxy-a15",
      name: "Samsung Galaxy A15",
      brandName: "Samsung",
    });
  });

  it("deduplikasi berdasarkan phonedbId dan membuang link 'All details'", () => {
    const results = parseSearchResults(SEARCH_HTML);
    const ids = results.map((r) => r.phonedbId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(results.some((r) => /^all details$/i.test(r.name))).toBe(false);
  });

  it("mengembalikan array kosong untuk HTML tanpa hasil", () => {
    expect(parseSearchResults("<html><body>No devices found</body></html>")).toEqual([]);
  });

  it("menangani brand multi-kata", () => {
    const html = SEARCH_HTML.replace("Samsung Galaxy A15", "General Mobile GM 24");
    const results = parseSearchResults(html);
    expect(results[0].brandName).toBe("General Mobile");
  });
});

describe("fetchDeviceDetail (parsing offline via mock fetch)", () => {
  const preview: ScrapeDevicePreview = {
    phonedbId: 4021,
    slug: "samsung-galaxy-a15",
    name: "Samsung Galaxy A15",
    brandName: "Samsung",
  };

  it("memetakan spesifikasi utama dengan konversi unit yang benar", async () => {
    global.fetch = (async () =>
      new Response(DETAIL_HTML, { status: 200 })) as typeof fetch;

    const detail = await fetchDeviceDetail(preview);
    const m = detail.mapped;

    expect(m.model).toBe("Samsung Galaxy A15");
    expect(m.year).toBe(2023);
    expect(m.displaySize).toBeCloseTo(6.74, 1); // 171.3mm → inch
    expect(m.displayType).toBe("Super AMOLED");
    expect(m.displayResolution).toBe("720x1600");
    expect(m.displayRefreshRate).toBe(90);
    expect(m.chipset).toBe("MediaTek Helio G99");
    expect(m.cpu).toBe("2x2.2 GHz Cortex-A76");
    expect(m.gpu).toBe("Mali-G57 MC2");
    expect(m.os).toBe("Android 13");
    expect(m.ram).toBe(4); // 4 GiB → 4 GB
    expect(m.storage).toBe(128);
    expect(m.batteryCapacity).toBe(6000);
    expect(m.weight).toBe(199);
    expect(m.dimensions).toBe("160.1 x 76.8 x 8.4 mm");
    expect(m.has5g).toBe(true);
    expect(m.nfc).toBe(true);
  });

  it("mendeteksi NFC dari label 'NFC' (format phonedb.net saat ini)", async () => {
    // Halaman phonedb terbaru menuliskan NFC sebagai baris tersendiri
    // ("NFC A , NFC B"), bukan di dalam "Wireless Services" seperti halaman
    // lama. Fixture sengaja memakai label itu saja: tanpa dukungan label "NFC",
    // pemetaan mengembalikan false dan perangkat ber-NFC tersimpan tanpa NFC.
    const html = DETAIL_HTML.replace(
      /<tr><td>Wireless Services<\/td><td>Bluetooth, NFC<\/td><\/tr>/,
      "<tr><td>NFC</td><td>NFC A , NFC B</td></tr>",
    );
    expect(html).not.toContain("Wireless Services");

    global.fetch = (async () =>
      new Response(html, { status: 200 })) as typeof fetch;
    const detail = await fetchDeviceDetail({
      phonedbId: 4021,
      slug: "samsung-galaxy-a15",
      name: "Samsung Galaxy A15",
      brandName: "Samsung",
    });

    expect(detail.mapped.nfc).toBe(true);
  });

  it("mendeteksi URL gambar utama", async () => {
    global.fetch = (async () =>
      new Response(DETAIL_HTML, { status: 200 })) as typeof fetch;
    const detail = await fetchDeviceDetail(preview);
    expect(detail.imageUrl).toBe("https://phonedb.net/img/samsung_galaxy_a15_main.jpg");
  });

  it("melempar error saat HTTP tidak OK", async () => {
    global.fetch = (async () =>
      new Response("not found", { status: 404 })) as typeof fetch;
    await expect(fetchDeviceDetail(preview)).rejects.toThrow(/HTTP 404/);
  });

  it("fallback tahun = tahun sekarang bila 'Released' tidak ada", async () => {
    const html = DETAIL_HTML.replace(/<tr><td>Released<\/td><td>2023<\/td><td>December<\/td><\/tr>/, "");
    global.fetch = (async () => new Response(html, { status: 200 })) as typeof fetch;
    const detail = await fetchDeviceDetail(preview);
    expect(detail.mapped.year).toBe(new Date().getFullYear());
  });
});

/* ============================================================
 * Mode ID-based
 * ============================================================ */

// Fixture: halaman detail dengan og:url + og:image + label "Brand"
const ID_DETAIL_HTML = `
<html><head>
<title>Xiaomi Poco C81 Pro 4G Standard Edition Global Dual SIM TD-LTE 256GB | Device Specs | PhoneDB</title>
<meta property="og:url" content="https://phonedb.net/index.php?m=device&id=26026&c=xiaomi_poco_c81_pro_4g" />
<meta property="og:image" content="https://phonedb.net/img/xiaomi_poco_c81_pro_4g.jpg" />
</head><body>
<table>
<tr><td>Brand</td><td>Xiaomi</td></tr>
<tr><td>Released</td><td>2026 Apr 27</td></tr>
<tr><td>Display Diagonal</td><td>175 mm</td></tr>
<tr><td>Resolution</td><td>720x1600</td></tr>
<tr><td>Nominal Battery Capacity</td><td>6000 mAh battery</td></tr>
<tr><td>Mass</td><td>208 g</td></tr>
<tr><td>RAM Capacity (converted)</td><td>4 GiB RAM</td></tr>
<tr><td>Non-volatile Memory Capacity (converted)</td><td>256 GB ROM</td></tr>
</table>
</body></html>`;

const ERROR_HTML = `
<html><head><title>Error | Specs | Device Specs | PhoneDB</title></head>
<body>Error 404: not found</body></html>`;

// Fixture: halaman daftar (untuk deteksi ID terakhir)
const LIST_HTML = `
<html><body>
<a href="/index.php?m=device&id=26024&c=a">A</a>
<a href="/index.php?m=device&id=26026&c=b">B</a>
<a href="/index.php?m=device&id=26025&c=c">C</a>
</body></html>`;

describe("deteksi ID phonedb", () => {
  beforeEach(() => {
    // Cache ID terakhir dibersihkan agar setiap test mem-fetch ulang.
    resetLatestDeviceIdCache();
  });

  it("findLatestDeviceId mengembalikan ID terbesar dari halaman daftar", async () => {
    global.fetch = (async () => new Response(LIST_HTML, { status: 200 })) as typeof fetch;
    await expect(findLatestDeviceId()).resolves.toBe(26026);
  });

  it("findFirstDeviceId mengembalikan ID terkecil dari halaman daftar", async () => {
    global.fetch = (async () => new Response(LIST_HTML, { status: 200 })) as typeof fetch;
    await expect(findFirstDeviceId()).resolves.toBe(26024);
  });

  it("findLatestDeviceId melempar error bila halaman tanpa ID", async () => {
    global.fetch = (async () => new Response("<html></html>", { status: 200 })) as typeof fetch;
    await expect(findLatestDeviceId()).rejects.toThrow(/ID terakhir/);
  });
});

describe("parsing halaman detail berbasis ID", () => {
  it("isDevicePage membedakan halaman perangkat dari halaman error", () => {
    expect(isDevicePage(ID_DETAIL_HTML)).toBe(true);
    expect(isDevicePage(ERROR_HTML)).toBe(false);
  });

  it("parseDetailName membuang suffix '| Device Specs | PhoneDB'", () => {
    expect(parseDetailName(ID_DETAIL_HTML)).toBe(
      "Xiaomi Poco C81 Pro 4G Standard Edition Global Dual SIM TD-LTE 256GB",
    );
  });

  it("parseDetailSlug mengambil slug dari og:url", () => {
    expect(parseDetailSlug(ID_DETAIL_HTML)).toBe("xiaomi_poco_c81_pro_4g");
  });

  it("parseDetailImage mengambil URL dari og:image", () => {
    expect(parseDetailImage(ID_DETAIL_HTML)).toBe(
      "https://phonedb.net/img/xiaomi_poco_c81_pro_4g.jpg",
    );
  });

  it("parseDetailImage fallback ke img/*.jpg pertama", () => {
    const html = ID_DETAIL_HTML.replace(/<meta property="og:image"[^>]*>/, "").replace(
      "</head>",
      '</head><body><img src="img/fallback.jpg"></body>',
    );
    expect(parseDetailImage(html)).toBe("https://phonedb.net/img/fallback.jpg");
  });
});

describe("fetchDeviceById", () => {
  it("mengembalikan detail lengkap untuk ID valid", async () => {
    global.fetch = (async () =>
      new Response(ID_DETAIL_HTML, { status: 200 })) as typeof fetch;

    const d = await fetchDeviceById(26026);
    expect(d).not.toBeNull();
    expect(d!.phonedbId).toBe(26026);
    expect(d!.brandName).toBe("Xiaomi"); // dari label "Brand", bukan tebakan
    expect(d!.slug).toBe("xiaomi_poco_c81_pro_4g");
    expect(d!.mapped.ram).toBe(4);
    expect(d!.mapped.storage).toBe(256);
    expect(d!.mapped.batteryCapacity).toBe(6000);
    expect(d!.mapped.weight).toBe(208);
    expect(d!.mapped.year).toBe(2026);
  });

  it("mengembalikan null untuk ID yang tidak ada (halaman error)", async () => {
    global.fetch = (async () => new Response(ERROR_HTML, { status: 200 })) as typeof fetch;
    await expect(fetchDeviceById(999999)).resolves.toBeNull();
  });

  it("memetakan nilai desimal ke Int tanpa kegagalan (bug weight 199.5g)", async () => {
    const html = ID_DETAIL_HTML.replace("<td>208 g</td>", "<td>199.5 g</td>");
    global.fetch = (async () => new Response(html, { status: 200 })) as typeof fetch;
    const d = await fetchDeviceById(26026);
    expect(d).not.toBeNull();
    // Harus bulat (kolom Prisma weight Int?), bukan 199.5
    expect(d!.mapped.weight).toBe(200);
    expect(Number.isInteger(d!.mapped.weight)).toBe(true);
  });

  it("toGb: RAM < 512 MiB menjadi null, bukan 0 GB", async () => {
    const html = ID_DETAIL_HTML.replace(
      "<td>4 GiB RAM</td>",
      "<td>256 MiB RAM</td>",
    );
    global.fetch = (async () => new Response(html, { status: 200 })) as typeof fetch;
    const d = await fetchDeviceById(26026);
    expect(d).not.toBeNull();
    expect(d!.mapped.ram).toBeNull();
  });

  it("toGb: RAM 512 MiB dibulatkan ke 1 GB", async () => {
    const html = ID_DETAIL_HTML.replace(
      "<td>4 GiB RAM</td>",
      "<td>512 MiB RAM</td>",
    );
    global.fetch = (async () => new Response(html, { status: 200 })) as typeof fetch;
    const d = await fetchDeviceById(26026);
    expect(d).not.toBeNull();
    expect(d!.mapped.ram).toBe(1);
  });
});

describe("fallback TLS dengan intermediate CA di-pin", () => {
  const CERT_ERROR = Object.assign(new Error("fetch failed"), {
    cause: { code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" },
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("memakai fallback https dengan ca gabungan saat rantai TLS tidak lengkap", async () => {
    vi.spyOn(global, "fetch").mockRejectedValue(CERT_ERROR);
    let capturedCa: unknown;
    vi.spyOn(https, "request").mockImplementation(((
      _url: URL,
      opts: { ca?: unknown },
      cb: (res: unknown) => void,
    ) => {
      capturedCa = opts.ca;
      const res = {
        statusCode: 200,
        headers: {},
        setEncoding: () => {},
        on: (ev: string, fn: (c?: unknown) => void) => {
          if (ev === "data") fn(ID_DETAIL_HTML);
          if (ev === "end") fn();
        },
        resume: () => {},
      } as unknown;
      cb(res);
      return { on: () => {}, setTimeout: () => {}, end: () => {} } as never;
    }) as never);

    const d = await fetchDeviceById(26026);

    expect(d).not.toBeNull();
    expect(d!.phonedbId).toBe(26026);
    // Verifikasi TLS tetap aktif: ca berisi root store Node + intermediate pin.
    expect(Array.isArray(capturedCa)).toBe(true);
    const bundle = capturedCa as string[];
    expect(bundle.length).toBeGreaterThan(1);
    expect(bundle[bundle.length - 1]).toBe(PHONEDB_INTERMEDIATE_CA);
  });

  it("tidak mematikan verifikasi TLS (rejectUnauthorized tidak di-false)", async () => {
    vi.spyOn(global, "fetch").mockRejectedValue(CERT_ERROR);
    let capturedOpts: Record<string, unknown> = {};
    vi.spyOn(https, "request").mockImplementation(((
      _url: URL,
      opts: Record<string, unknown>,
      cb: (res: unknown) => void,
    ) => {
      capturedOpts = opts;
      const res = {
        statusCode: 200,
        headers: {},
        setEncoding: () => {},
        on: (ev: string, fn: (c?: unknown) => void) => {
          if (ev === "data") fn(ID_DETAIL_HTML);
          if (ev === "end") fn();
        },
        resume: () => {},
      } as unknown;
      cb(res);
      return { on: () => {}, setTimeout: () => {}, end: () => {} } as never;
    }) as never);

    await fetchDeviceById(26026);

    expect(capturedOpts.rejectUnauthorized).not.toBe(false);
  });
});

describe("cache findLatestDeviceId", () => {
  /** Hitung hanya fetch halaman daftar (probe verifikasi URL-nya mengandung id=). */
  function listFetchCount(
    spy: ReturnType<typeof vi.spyOn>,
  ): number {
    return spy.mock.calls.filter(
      (args: unknown[]) => String(args[0]).includes("s=list"),
    ).length;
  }

  function mockFetch(): ReturnType<typeof vi.spyOn> {
    return vi
      .spyOn(global, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        // Probe ID kandidat (…m=device&id=N) → halaman error agar probe berhenti.
        return new Response(
          url.includes("s=list") ? LIST_HTML : ERROR_HTML,
          { status: 200 },
        );
      });
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    resetLatestDeviceIdCache();
  });

  it("mem-cache hasil — call kedua tidak mem-fetch halaman daftar lagi", async () => {
    resetLatestDeviceIdCache();
    const fetchSpy = mockFetch();
    await expect(findLatestDeviceId()).resolves.toBe(26026);
    expect(listFetchCount(fetchSpy)).toBe(1);
    await expect(findLatestDeviceId()).resolves.toBe(26026);
    // Cache hit: tetap 1 fetch halaman daftar walau sudah 2 call.
    expect(listFetchCount(fetchSpy)).toBe(1);
  });

  it("resetLatestDeviceIdCache memaksa fetch halaman daftar ulang", async () => {
    resetLatestDeviceIdCache();
    const fetchSpy = mockFetch();
    await findLatestDeviceId();
    resetLatestDeviceIdCache();
    await findLatestDeviceId();
    expect(listFetchCount(fetchSpy)).toBe(2);
  });
});

/**
 * Harga: ANGKA + MATA UANG.
 *
 * Kenapa ini diuji terpisah: `parseSpecTable()` menyimpan pasangan label->nilai
 * per baris, sedangkan di phonedb.net kode mata uang berada di <tr> BERIKUTNYA
 * dengan sel label kosong — jadi baris itu selalu dibuang dan harga tersimpan
 * tanpa satuan. Harga tanpa mata uang tidak bisa dipakai: 1949 GBP dan 1949 IDR
 * berbeda sekitar 300x, dan tanpa kode mata uang keduanya terlihat sama.
 */
describe("parsePrice", () => {
  // Bentuk mayoritas halaman phonedb.net: mata uang di baris terpisah.
  const SPLIT_CURRENCY = `
<table>
<tr>
  <td><strong>Price</strong><img src="icons/10x10/info_gray.gif"></td>
  <td><a id="datasheet_item_id500"></a>1949</td>
</tr>
<tr>
  <td></td>
  <td><a id="datasheet_item_id499"></a>GBP<img src="icons/10x10/info_gray.gif"></td>
</tr>
</table>`;

  it("mengambil harga DAN mata uang dari baris terpisah", () => {
    expect(parsePrice(SPLIT_CURRENCY)).toEqual({
      amount: 1949,
      currency: "GBP",
      raw: "1949 GBP",
    });
  });

  it("mengambil mata uang inline bila ditulis di sel yang sama", () => {
    expect(parsePrice("<tr><td>Price</td><td>200 USD</td></tr>")).toEqual({
      amount: 200,
      currency: "USD",
      raw: "200 USD",
    });
  });

  it("menangani harga desimal", () => {
    const html = "<tr><td>Price</td><td>2279.99</td></tr><tr><td></td><td>CAD</td></tr>";
    expect(parsePrice(html)).toEqual({
      amount: 2279.99,
      currency: "CAD",
      raw: "2279.99 CAD",
    });
  });

  it("tidak mengarang harga bila perangkat tidak mencantumkannya", () => {
    // Perangkat lama (Compaq, Toshiba) memang tanpa harga. Harus null, bukan 0
    // dan bukan error — pemanggil membedakan "tidak ada data" dari "gratis".
    expect(parsePrice("<tr><td>Released</td><td>2003</td></tr>")).toBeNull();
    expect(parsePrice("")).toBeNull();
  });

  it("mengenali label walau tanpa tag <strong>", () => {
    // Sebagian halaman hanya memakai <td>Price</td>. Menuntut <strong> membuat
    // harga di halaman itu diam-diam terlewat tanpa gejala apa pun.
    expect(parsePrice("<tr><td>Price</td><td>500 EUR</td></tr>")?.amount).toBe(500);
  });
});
