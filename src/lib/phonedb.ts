/**
 * Scraper untuk phonedb.net
 *
 * Pola URL yang diketahui:
 * - Pencarian:  https://phonedb.net/index.php?m=device&s=list&search_exp=<query>
 * - Detail:     https://phonedb.net/index.php?m=device&id=<id>&c=<slug>  (redirect → ikuti)
 * - Gambar:     https://phonedb.net/img/<file>.jpg
 */

const BASE = "https://phonedb.net";
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

export interface ScrapeDevicePreview {
  phonedbId: number;
  slug: string;
  name: string;
  brandName: string;
}

export interface ScrapeDeviceDetail extends ScrapeDevicePreview {
  imageUrl: string | null;
  specs: Record<string, string>;
  /** Data sudah dipetakan ke bentuk yang mirip model Device Prisma. */
  mapped: MappedDevice;
}

/**
 * Harga retail yang tercantum di phonedb.net, LENGKAP dengan mata uangnya.
 *
 * Kenapa mata uang wajib ikut: di HTML phonedb.net, baris "Price" hanya berisi
 * angka ("1949") dan kode mata uangnya ada di <tr> BERIKUTNYA ("GBP").
 * `parseSpecTable()` menyimpan pasangan label->nilai per baris, jadi baris
 * mata uang (yang sel labelnya kosong) selalu dibuang — harga tersimpan tanpa
 * satuan, dan 1949 GBP terbaca sama dengan 1949 IDR padahal beda ~300x.
 */
export interface DevicePrice {
  /** Angka harga apa adanya dari sumber, tanpa konversi. */
  amount: number;
  /** Kode ISO-4217, mis. "GBP". String kosong bila sumber tidak mencantumkannya. */
  currency: string;
  /** Teks asli gabungan, mis. "1949 GBP" — untuk audit. */
  raw: string;
}

/** Satu fitur dari datasheet phonedb.net. */
export interface FeatureEntry {
  /** Nilai fitur (mis. "fingerprint", "dual_sim", "android"). */
  name: string;
}

export interface MappedDevice {
  model: string;
  year: number;
  imageUrl: string | null;
  /** Semua URL gambar di halaman detail (utama + gallery), urut tanpa duplikat. */
  imageUrls: string[];
  displaySize: number | null;
  displayType: string | null;
  displayResolution: string | null;
  displayRefreshRate: number | null;
  chipset: string | null;
  cpu: string | null;
  gpu: string | null;
  os: string | null;
  ram: number | null;
  storage: number | null;
  rearCamera: string | null;
  frontCamera: string | null;
  video: string | null;
  batteryCapacity: number | null;
  charging: string | null;
  wifi: string | null;
  bluetooth: string | null;
  usb: string | null;
  nfc: boolean;
  has5g: boolean;
  sim: string | null;
  waterResistance: string | null;
  dimensions: string | null;
  weight: number | null;
  /** Harga + mata uang; null bila perangkat tidak mencantumkan harga. */
  price: DevicePrice | null;
  /** Fitur dari datasheet phonedb.net (nama saja, tanpa iconUrl). */
  features: string[];
}

import https from "node:https";
import { rootCertificates } from "node:tls";
import { PHONEDB_INTERMEDIATE_CA } from "./phonedb-ca";

/**
 * Trust store untuk phonedb.net: root CA bawaan Node DIGABUNG dengan
 * intermediate DigiCert yang di-pin.
 *
 * Mengapa digabung: opsi `ca` pada `https.request` MENGGANTI trust store
 * default, bukan menambah. Bila hanya intermediate yang dioper, root-nya
 * hilang dan verifikasi gagal dengan UNABLE_TO_GET_ISSUER_CERT.
 */
const PHONEDB_CA_BUNDLE = [...rootCertificates, PHONEDB_INTERMEDIATE_CA];

async function fetchHtmlOnce(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html" },
    redirect: "follow",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Fetch gagal: HTTP ${res.status} untuk ${url}`);
  return res.text();
}

/**
 * Fallback `node:https` untuk phonedb.net.
 *
 * Server hanya mengirim leaf certificate tanpa intermediate, sehingga rantai
 * TLS tidak lengkap (UNABLE_TO_VERIFY_LEAF_SIGNATURE). Intermediate resmi
 * DigiCert di-pin lewat `ca`, jadi verifikasi sertifikat TETAP AKTIF —
 * tidak ada `rejectUnauthorized: false` dan tidak butuh env var.
 */
function fetchHtmlWithPinnedCa(url: string, depth = 0): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: "GET",
        // Root store Node + intermediate DigiCert yang di-pin.
        ca: PHONEDB_CA_BUNDLE,
        headers: { "User-Agent": UA, Accept: "text/html" },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const loc = res.headers.location;
        if (status >= 300 && status < 400 && loc && depth < 5) {
          res.resume();
          resolve(fetchHtmlWithPinnedCa(new URL(loc, url).href, depth + 1));
          return;
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (body += c));
        res.on("end", () => {
          if (status < 200 || status >= 300) {
            reject(new Error(`Fetch gagal: HTTP ${status} untuk ${url}`));
            return;
          }
          resolve(body);
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(30_000, () => req.destroy(new Error("Timeout")));
    req.end();
  });
}

/** Kode error sertifikat TLS yang diketahui berasal dari rantai phonedb.net. */
const TLS_CERT_ERROR_CODES = new Set([
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
]);

/**
 * Unduh satu gambar dari phonedb.net sebagai Buffer.
 *
 * Memakai `node:https` dengan bundle CA yang sama seperti fetchHtml, karena
 * server gambar juga memakai rantai TLS yang tidak lengkap. Verifikasi
 * sertifikat tetap aktif.
 */
function fetchImageBuffer(url: string, depth = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: "GET",
        ca: PHONEDB_CA_BUNDLE,
        headers: { "User-Agent": UA, Accept: "image/*" },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const loc = res.headers.location;
        if (status >= 300 && status < 400 && loc && depth < 5) {
          res.resume();
          resolve(fetchImageBuffer(new URL(loc, url).href, depth + 1));
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`Fetch gambar gagal: HTTP ${status}`));
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    req.on("error", reject);
    req.setTimeout(30_000, () => req.destroy(new Error("Timeout")));
    req.end();
  });
}

/** Unduh gambar: coba fetch biasa, fallback ke node:https ber-pinned CA. */
export async function fetchDeviceImage(url: string): Promise<Buffer> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "image/*" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (e) {
    const code = (e as { cause?: { code?: string } })?.cause?.code;
    if (code && TLS_CERT_ERROR_CODES.has(code)) {
      return fetchImageBuffer(url);
    }
    throw e;
  }
}

/**
 * Ambil semua URL gambar (utama + gallery) dari satu ID phonedb.
 * Dipakai jalur impor untuk menyimpan gallery tanpa fetch ulang halaman.
 */
export async function fetchDeviceImageUrls(id: number): Promise<string[]> {
  const html = await fetchHtml(`${BASE}/index.php?m=device&id=${id}`);
  return parseDetailImages(html);
}

async function fetchHtml(url: string): Promise<string> {
  try {
    return await fetchHtmlOnce(url);
  } catch (e) {
    const code = (e as { cause?: { code?: string } })?.cause?.code;
    if (code && TLS_CERT_ERROR_CODES.has(code)) {
      // Rantai tidak lengkap: ulangi lewat node:https dengan intermediate CA
      // yang di-pin. Verifikasi sertifikat tetap aktif.
      return fetchHtmlWithPinnedCa(url);
    }
    throw e;
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "—")
    .replace(/&deg;/g, "°");
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Ambil baris label/value dari tabel spesifikasi. */
function parseSpecTable(html: string): Record<string, string> {
  const specs: Record<string, string> = {};
  const rows = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? [];
  for (const row of rows) {
    const cells = row.match(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g) ?? [];
    if (cells.length < 2) continue;
    const label = stripTags(cells[0] ?? '');
    const value = stripTags(cells.slice(1).join(" "));
    if (!label || !value) continue;
    // Lewati baris script/iklan
    if (label.length > 80 || /adsbygoogle|function|var /.test(value)) continue;
    specs[label] = value;
  }
  return specs;
}

/**
 * Ambil harga BESERTA mata uangnya dari HTML halaman detail.
 *
 * `parseSpecTable()` tidak bisa dipakai untuk ini: ia mengabaikan sel yang
 * labelnya kosong, dan baris mata uang memang punya sel label kosong. Di sini
 * baris dipindai berurutan, lalu kode mata uang dicari di baris-baris
 * setelahnya.
 *
 * Mengembalikan `null` bila perangkat tidak mencantumkan harga — kondisi normal
 * untuk perangkat lama, bukan kegagalan.
 */
export function parsePrice(html: string): DevicePrice | null {
  const rows = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? [];

  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i]!.match(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g) ?? [];
    if (cells.length < 2) continue;

    // Label harga dikenali dari TEKS sel pertama, bukan dari tag pembungkusnya.
    // Bentuk nyata di phonedb.net memakai <strong>Price</strong>, tapi sebagian
    // halaman (dan fixture) hanya memakai <td>Price</td>; menuntut <strong>
    // membuat harga pada halaman itu diam-diam terlewat.
    const label = stripTags(cells[0] ?? "").replace(/:$/, "").trim();
    if (!/^price$/i.test(label)) continue;

    const amountTxt = stripTags(cells[cells.length - 1] ?? "");
    const amountM = amountTxt.match(/\d[\d\s.,]*/);
    if (!amountM) continue;

    // Kode mata uang bisa berada di dua tempat, dan keduanya nyata:
    //   1. INLINE  — "<td>200 USD</td>" (fixture lama, beberapa halaman)
    //   2. BARIS TERPISAH — baris "Price" berisi "1949", baris berikutnya "GBP"
    //      (bentuk yang dipakai mayoritas halaman phonedb.net)
    let currency = amountTxt.match(/\b([A-Z]{3})\b/)?.[1] ?? "";

    for (const nxt of currency ? [] : rows.slice(i + 1, i + 3)) {
      for (const cell of nxt.match(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g) ?? []) {
        const txt = stripTags(cell);
        const cm = txt.match(/^([A-Z]{3})$/);
        if (cm) {
          currency = cm[1]!;
          break;
        }
      }
      if (currency) break;
    }

    const rawAmount = amountM[0]!.trim();
    const amount = Number(rawAmount.replace(/,/g, "").replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) continue;

    return {
      amount,
      currency,
      raw: `${rawAmount}${currency ? ` ${currency}` : ""}`.trim(),
    };
  }
  return null;
}

function firstOf(specs: Record<string, string>, keys: string[]): string | null {
  for (const k of keys) {
    if (specs[k]) return specs[k];
  }
  return null;
}

function toNumber(s: string | null): number | null {
  if (!s) return null;
  const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Versi toNumber yang aman untuk kolom Prisma `Int?`: membulatkan nilai
 * desimal (mis. "199.5 g" → 200) alih-alih mengembalikan float yang
 * menyebabkan row gagal disimpan.
 */
function toInt(s: string | null): number | null {
  const n = toNumber(s);
  if (n == null) return null;
  return Math.round(n);
}

/** "171.3 mm" atau "6.75 inches" → inch. */
function toInches(s: string | null): number | null {
  if (!s) return null;
  if (/inches|inch|"/i.test(s)) return toNumber(s);
  const mm = toNumber(s);
  if (mm == null) return null;
  return Math.round((mm / 25.4) * 100) / 100;
}

/** "4 GiB RAM" → 4 (GB). */
function toGb(s: string | null): number | null {
  if (!s) return null;
  const n = toNumber(s);
  if (n == null) return null;
  if (/kib/i.test(s)) return null;
  if (/mib|mb\b/i.test(s)) {
    // Nilai < 512 MiB dibulatkan ke 0 — lebih jujur menyimpan null daripada
    // 0 GB yang menyesatkan. 512 MiB → 1 GB (pembulatan standar).
    const gb = Math.round(n / 1024);
    return gb > 0 ? gb : null;
  }
  return n; // GiB / GB
}

/** Cari nama brand dari teks nama perangkat "Samsung Galaxy A15" → "Samsung". */
const MULTIWORD_BRANDS = [
  "General Mobile",
  "Huawei Honor",
  "ZTE Nubia",
  "BBK Vivo",
];
function extractBrand(deviceName: string): string {
  for (const brand of MULTIWORD_BRANDS) {
    if (deviceName.startsWith(brand + " ")) return brand;
  }
  return deviceName.split(" ")[0].trim();
}

/** Parse daftar hasil pencarian phonedb. */
export function parseSearchResults(html: string): ScrapeDevicePreview[] {
  const results: ScrapeDevicePreview[] = [];
  const seen = new Set<number>();
  const linkRe =
    /href="(index\.php\?m=device&amp;id=(\d+)&amp;c=([^"]+))"[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null) {
    const id = Number(m[2]);
    if (seen.has(id)) continue;
    const text = stripTags(m[4]);
    // Buang link "All details" / teks kosong
    if (!text || /^all details$/i.test(text)) continue;
    seen.add(id);
    results.push({
      phonedbId: id,
      slug: m[3],
      name: text,
      brandName: extractBrand(text),
    });
  }
  return results;
}

export async function searchDevices(query: string): Promise<ScrapeDevicePreview[]> {
  const url = `${BASE}/index.php?m=device&s=list&search_exp=${encodeURIComponent(query)}`;
  const html = await fetchHtml(url);
  return parseSearchResults(html);
}

/* ============================================================
 * Mode ID-based
 *
 * phonedb.net memakai ID numerik berurutan untuk setiap perangkat.
 * Halaman detail: /index.php?m=device&id=<id> (redirect ke &c=<slug>).
 * ID yang tidak ada mengembalikan halaman "Error 404: not found".
 * ============================================================ */

/**
 * Ambil ID perangkat terbesar yang ada di phonedb.net.
 *
 * Catatan: `order_field=article&order_mode=desc` TIDAK diurutkan berdasarkan ID
 * (memberi 25973 padahal ID 26026 ada). Halaman daftar default diurutkan
 * berdasarkan artikel terbaru, jadi max-nya dipakai sebagai kandidat lalu
 * diverifikasi dengan probe naik (+1) sampai menemukan ID kosong.
 *
 * Hasil di-cache per proses (TTL 5 menit) agar membuka halaman admin scrape
 * tidak memicu belasan HTTP request setiap kali.
 */
const LATEST_ID_CACHE_TTL_MS = 5 * 60 * 1000;
let latestIdCache: { value: number; expiresAt: number } | null = null;

/** Reset cache ID terakhir (untuk testing / force refresh). */
export function resetLatestDeviceIdCache(): void {
  latestIdCache = null;
}

export async function findLatestDeviceId(): Promise<number> {
  if (latestIdCache && latestIdCache.expiresAt > Date.now()) {
    return latestIdCache.value;
  }

  const html = await fetchHtml(`${BASE}/index.php?m=device&s=list`);
  const ids = [...html.matchAll(/m=device&(?:amp;)?id=(\d+)/g)].map((m) =>
    Number(m[1]),
  );
  if (ids.length === 0) throw new Error("Tidak bisa menentukan ID terakhir phonedb.");

  let candidate = Math.max(...ids);

  // Verifikasi: naik satu per satu selama ID masih menunjuk perangkat valid.
  for (let step = 0; step < 20; step += 1) {
    const next = candidate + 1;
    let page: string;
    try {
      page = await fetchHtml(`${BASE}/index.php?m=device&id=${next}`);
    } catch (e) {
      // Error jaringan sesaat tidak boleh membuat hasil underestimate —
      // lempar agar caller bisa retry; hanya 404-style halaman yang menghentikan probe.
      throw new Error(
        `Gagal memverifikasi ID kandidat ${next}: ${
          e instanceof Error ? e.message : 'kesalahan jaringan'
        }`,
      );
    }
    if (!isDevicePage(page)) break;
    candidate = next;
  }

  latestIdCache = { value: candidate, expiresAt: Date.now() + LATEST_ID_CACHE_TTL_MS };
  return candidate;
}

/** Ambil ID perangkat terkecil (biasanya 1). */
export async function findFirstDeviceId(): Promise<number> {
  const url = `${BASE}/index.php?m=device&s=list&order_field=article&order_mode=asc`;
  const html = await fetchHtml(url);
  const ids = [...html.matchAll(/m=device&(?:amp;)?id=(\d+)/g)].map((m) =>
    Number(m[1]),
  );
  if (ids.length === 0) throw new Error("Tidak bisa menentukan ID awal phonedb.");
  return Math.min(...ids);
}

/** Cek apakah halaman detail berisi perangkat valid (bukan halaman Error). */
export function isDevicePage(html: string): boolean {
  if (/Error 404: not found/i.test(html)) return false;
  return /<title>[^<]*\|\s*Device Specs\s*\|\s*PhoneDB/i.test(html);
}

/** Ambil nama perangkat dari <title> halaman detail. */
export function parseDetailName(html: string): string | null {
  const t = html.match(/<title>([\s\S]*?)<\/title>/i);
  if (!t) return null;
  const name = decodeEntities(stripTags(t[1]))
    .replace(/\s*\|\s*Device Specs\s*\|\s*PhoneDB\s*$/i, "")
    .trim();
  return name || null;
}

/** Ambil slug kanonik dari og:url (…&c=<slug>) atau dari redirect. */
export function parseDetailSlug(html: string): string {
  const og = html.match(/property="og:url"\s+content="[^"]*?[?&](?:amp;)?c=([^"&]+)"/i);
  if (og) return decodeEntities(og[1]);
  const href = html.match(/[?&](?:amp;)?c=([a-z0-9_\-]+)/i);
  return href ? decodeEntities(href[1]) : "";
}

/** Ambil URL gambar utama dari og:image (fallback: img/*.jpg pertama). */
export function parseDetailImage(html: string): string | null {
  const og = html.match(/property="og:image"\s+content="([^"]+)"/i);
  if (og) return decodeEntities(og[1]);
  const img = html.match(/src="(img\/[^"]+\.(?:jpg|jpeg|png|webp))"/i);
  return img ? `${BASE}/${img[1]}` : null;
}

/**
 * Ambil SEMUA gambar di halaman detail (utama + gallery), urut sesuai
 * kemunculan dan tanpa duplikat. Dipakai untuk menyimpan gallery perangkat.
 */
export function parseDetailImages(html: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const re = /src="(img\/[^"]+\.(?:jpg|jpeg|png|webp))"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const url = `${BASE}/${m[1]}`;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  // Pastikan gambar utama (og:image) berada di urutan pertama.
  const main = parseDetailImage(html);
  if (main) {
    const i = out.indexOf(main);
    if (i > 0) {
      out.splice(i, 1);
      out.unshift(main);
    } else if (i === -1) {
      out.unshift(main);
    }
  }
  return out;
}

/**
 * Ambil satu perangkat berdasarkan ID.
 * Mengembalikan `null` bila ID tidak menunjuk ke perangkat (404 / halaman error).
 */
/**
 * Ambil fitur beserta URL ikon dari datasheet phonedb.net.
 *
 * Setiap fitur di halaman detail dirender sebagai baris berisi ikon 32x32
 * dengan `alt` berisi label phonedb, mis. "Additional sensors: fingerprint".
 * Nama fitur adalah bagian setelah ":" -- bukan label lengkapnya. Baris tanpa
 * ":" (mis. "Dual Cellular Network Operation") ikonnya bukan fitur bertanda,
 * jadi tidak diambil.
 */
export function parseFeatureIcons(html: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  // Ikon datasheet: <a href="#datasheet_item_idNNN"><img ... alt="..."></a>
  const re = /<a\s+href="#datasheet_item_id\d+"\s*>\s*<img\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const attrs = m[1] ?? "";
    const altM = attrs.match(/\balt="([^"]*)"/);
    const srcM = attrs.match(/\bsrc="icons\/32x32\/([^"\/]+?)\.(?:gif|png|jpg)"/i);
    const alt = decodeEntities(altM?.[1] ?? "").trim();
    const colon = alt.indexOf(":");
    const name =
      colon >= 0
        ? alt.slice(colon + 1).trim()
        : srcM
          ? srcM[1].trim()
          : "";
    if (!name) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    // TIDAK simpan iconUrl — UI akan menggunakan FeatureIcon SVG kustom
    out.push(name);
  }
  return out;
}


export async function fetchDeviceById(id: number): Promise<ScrapeDeviceDetail | null> {
  const url = `${BASE}/index.php?m=device&id=${id}`;
  const html = await fetchHtml(url);
  if (!isDevicePage(html)) return null;

  const specs = parseSpecTable(html);
  const name = parseDetailName(html);
  if (!name) return null;

  const brandName = specs["Brand"] ?? extractBrand(name);
  const preview: ScrapeDevicePreview = {
    phonedbId: id,
    slug: parseDetailSlug(html),
    name,
    brandName,
  };
  const imageUrl = parseDetailImage(html);
  const imageUrls = parseDetailImages(html);

  return {
    ...preview,
    imageUrl,
    specs,
    mapped: mapDevice(preview, specs, imageUrl, imageUrls, parsePrice(html), parseFeatureIcons(html)),
  };
}

export function mapDevice(
  preview: ScrapeDevicePreview,
  specs: Record<string, string>,
  imageUrl: string | null,
  imageUrls: string[] = [],
  // Harga dioper terpisah (bukan dibaca dari `specs`) karena mata uangnya
  // berada di baris tabel yang berbeda — lihat `parsePrice()`.
  price: DevicePrice | null = null,
  features: string[] = [],
): MappedDevice {
  const dims =
    firstOf(specs, ["Dimensions"]) ??
    ([
      firstOf(specs, ["Height"]),
      firstOf(specs, ["Width"]),
      firstOf(specs, ["Depth"]),
    ]
      .filter(Boolean)
      .join(" x ") || null);

  const networks = firstOf(specs, [
    "Supported Cellular Networks",
    "Sec. Supported Cellular Networks:",
  ]) ?? "";

  const resolution = firstOf(specs, ["Resolution"]);
  const displayDiag = firstOf(specs, ["Display Diagonal"]);

  return {
    model: preview.name,
    year:
      toInt(firstOf(specs, ["Released", "Announced"]) ?? "") ??
      new Date().getFullYear(),
    imageUrl: imageUrl,
    imageUrls,
    displaySize: toInches(displayDiag),
    displayType: firstOf(specs, ["Display Type"]),
    displayResolution: resolution
      ? resolution.includes("×") || resolution.includes("x")
        ? resolution
        : `${resolution} px`
      : null,
    displayRefreshRate: toInt(firstOf(specs, ["Display Refresh Rate"])),
    chipset: firstOf(specs, [
      "Application processor, Chipset:",
      "CPU",
      "Platform",
    ]),
    cpu: firstOf(specs, ["CPU", "CPU Clock"]),
    gpu: firstOf(specs, ["Graphical Controller", "GPU Clock:"]),
    os: firstOf(specs, ["Operating System", "Software Environment:"]),
    ram: toGb(firstOf(specs, ["RAM Capacity (converted)", "Operative Memory:"])),
    storage: toGb(
      firstOf(specs, [
        "Non-volatile Memory Capacity (converted)",
        "Non-volatile Memory:",
      ]),
    ),
    rearCamera: firstOf(specs, ["Number of effective pixels", "Camera Image Sensor"]),
    frontCamera: firstOf(specs, [
      "Secondary Camera Number of pixels",
      "Secondary Camera Sensor",
    ]),
    video: firstOf(specs, ["Video Recording", "Secondary Video Recording"]),
    batteryCapacity: toInt(
      firstOf(specs, ["Nominal Battery Capacity", "Battery"]),
    ),
    charging: firstOf(specs, ["Max. Charging Power"]),
    wifi: firstOf(specs, ["Wireless LAN"]),
    bluetooth: firstOf(specs, ["Bluetooth"]),
    usb: firstOf(specs, ["USB", "USB Services"]),
    nfc: /nfc/i.test(firstOf(specs, ["Wireless Services", "Communication Interfaces:", "NFC"]) ?? ""),
    has5g: /5g/i.test(networks) || /5g/i.test(firstOf(specs, ["Supported Cellular Data Links"]) ?? ""),
    sim: firstOf(specs, ["SIM Card Slot", "Sec. SIM Card Slot"]),
    waterResistance:
      firstOf(specs, ["Protection from liquids", "Ingress Protection:"]) ?? null,
    dimensions: dims,
    weight: toInt(firstOf(specs, ["Mass", "Weight"])),
    price,
    features,
  };
}

export async function fetchDeviceDetail(
  preview: ScrapeDevicePreview,
): Promise<ScrapeDeviceDetail> {
  const url = `${BASE}/${preview.slug ? `index.php?m=device&id=${preview.phonedbId}&c=${preview.slug}` : `index.php?m=device&id=${preview.phonedbId}`}`;
  const html = await fetchHtml(url);
  const specs = parseSpecTable(html);

  // Gambar utama: img/<something>.jpg pertama di halaman detail
  let imageUrl: string | null = null;
  const imgMatch = html.match(/src="(img\/[^"]+\.jpg)"/);
  if (imgMatch) imageUrl = `${BASE}/${imgMatch[1]}`;
  const imageUrls = parseDetailImages(html);

  return {
    ...preview,
    imageUrl,
    specs,
    mapped: mapDevice(preview, specs, imageUrl, imageUrls, null, parseFeatureIcons(html)),
  };
}
