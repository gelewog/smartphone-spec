/**
 * Aturan pencatatan `views` — modul MURNI (tanpa Prisma, React, atau Next).
 *
 * Kenapa aturannya dipisah dari route handler: angka `views` dipakai sebagai
 * sinyal peringkat (Fase 2, kriteria pasangan #3). Kalau yang masuk ke kolom
 * itu adalah kunjungan crawler, prefetch Next.js, dan preview tautan Slack,
 * peringkat "pasangan populer" akan menunjuk halaman yang tidak pernah dibaca
 * manusia. Menaruh aturan di sini membuat tiap penolakan bisa diuji tanpa
 * menyalakan server.
 *
 * Yang dihitung: satu pembukaan halaman per perangkat per sesi browser.
 * Bukan "pageview" mentah — reload berulang tidak menambah angka, karena
 * metrik yang kita butuhkan adalah "berapa orang membuka ini", bukan "berapa
 * kali tombol F5 ditekan".
 */

/** Batas panjang slug; slug terpanjang di DB saat ini 95 karakter. */
export const MAX_SLUG_LENGTH = 120;

/** Prefix kunci sessionStorage penanda "sudah dihitung di sesi ini". */
export const VIEW_DEDUPE_PREFIX = 'smartspec:viewed:';

/**
 * Slug yang boleh dipakai menulis ke DB.
 *
 * Sengaja ketat (`[a-z0-9-]` saja, tanpa garis miring, tanpa `..`): parameter
 * ini masuk ke query SQL mentah, dan walaupun sudah di-parameterisasi, menolak
 * bentuk aneh di pintu masuk lebih murah daripada mengaudit setiap pemakaian
 * berikutnya.
 */
export function isValidDeviceSlug(slug: unknown): slug is string {
  if (typeof slug !== 'string') return false;
  if (slug.length === 0 || slug.length > MAX_SLUG_LENGTH) return false;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

/**
 * Penanda User-Agent yang tidak dihitung sebagai pembaca.
 *
 * Dikelompokkan supaya niat tiap penolakan jelas:
 *  - mesin pencari & arsip  → googlebot, bingbot, applebot, archive.org
 *  - AI crawler             → gptbot, claudebot, ccbot, perplexitybot
 *  - alat monitoring/SEO    → lighthouse, pingdom, uptime, semrush, ahrefs
 *  - klien baris perintah   → curl, wget, python-requests, go-http-client
 *  - preview tautan         → facebookexternalhit, twitterbot, slackbot, whatsapp
 *  - browser otomatis       → headlesschrome, phantomjs, puppeteer, playwright
 */
const BOT_PATTERNS: readonly string[] = [
  // Mesin pencari & arsip
  'googlebot',
  'bingbot',
  'slurp',
  'duckduckbot',
  'baiduspider',
  'yandexbot',
  'sogou',
  'exabot',
  'applebot',
  'petalbot',
  'bytespider',
  'archive.org_bot',
  // AI crawler
  'gptbot',
  'chatgpt-user',
  'oai-searchbot',
  'claudebot',
  'claude-web',
  'anthropic-ai',
  'ccbot',
  'perplexitybot',
  'google-extended',
  // Monitoring & SEO
  'lighthouse',
  'pingdom',
  'uptime',
  'statuscake',
  'site24x7',
  'semrush',
  'ahrefs',
  'mj12bot',
  'dotbot',
  'screaming frog',
  // Klien baris perintah
  'curl/',
  'wget/',
  'python-requests',
  'python-urllib',
  'go-http-client',
  'java/',
  'okhttp',
  'axios/',
  'node-fetch',
  'undici',
  // Preview tautan (Slack, Discord, WhatsApp, Telegram, X, Facebook)
  'facebookexternalhit',
  'facebookcatalog',
  'twitterbot',
  'slackbot',
  'slack-imgproxy',
  'discordbot',
  'telegrambot',
  'whatsapp',
  'linkedinbot',
  'embedly',
  'quora link preview',
  'pinterest',
  'vkshare',
  'redditbot',
  // Browser otomatis
  'headlesschrome',
  'phantomjs',
  'puppeteer',
  'playwright',
  'selenium',
  'webdriver',
  // Umum
  'bot',
  'crawler',
  'spider',
  'scraper',
  'preview',
  'monitor',
];

/**
 * Apakah User-Agent ini layak dihitung sebagai pembaca manusia?
 *
 * UA kosong ditolak: klien yang tidak menyebut identitas hampir selalu skrip,
 * dan lebih baik kehilangan sebagian kecil view daripada mengisi kolom
 * peringkat dengan sampah.
 */
export function isTrackableUserAgent(userAgent: string | null | undefined): boolean {
  if (typeof userAgent !== 'string') return false;
  const ua = userAgent.trim().toLowerCase();
  if (ua.length === 0) return false;
  return !BOT_PATTERNS.some((pattern) => ua.includes(pattern));
}

/**
 * Header yang menandakan permintaan ini BUKAN pembukaan halaman oleh pembaca.
 *
 * `Next-Router-Prefetch` adalah yang paling penting: Next.js melakukan
 * prefetch otomatis untuk setiap `<Link>` yang terlihat di viewport. Tanpa
 * filter ini, membuka beranda yang memuat 12 kartu perangkat akan "membaca"
 * 12 halaman sekaligus, dan peringkat popularitas hanya mencerminkan tata
 * letak halaman — bukan minat pembaca.
 *
 * `Purpose`/`Sec-Purpose` dikirim browser saat prerender/prefetch spekulatif;
 * `X-Moz` adalah padanan lama Firefox.
 */
export function isPrefetchRequest(headers: Headers): boolean {
  const nextPrefetch = headers.get('next-router-prefetch');
  if (nextPrefetch === '1' || nextPrefetch === 'true') return true;

  for (const name of ['purpose', 'sec-purpose', 'x-purpose', 'x-moz']) {
    const value = headers.get(name);
    if (value && /prefetch|prerender|preview/i.test(value)) return true;
  }

  return false;
}

/** Penyimpanan minimal yang dibutuhkan untuk dedupe (sessionStorage). */
export type ViewStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

/**
 * Ambil sessionStorage bila tersedia.
 *
 * Bisa gagal karena tiga hal: server render (tidak ada `window`), mode privat
 * (akses melempar), atau kebijakan cookie pihak ketiga di iframe. Semua kasus
 * itu berarti "tidak bisa dedupe" — pemanggil memutuskan untuk tetap mencatat
 * atau tidak.
 */
function defaultStorage(): ViewStorage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Apakah perangkat ini perlu dicatat pada sesi ini?
 *
 * `navigator.webdriver` menandai browser yang dikendalikan otomasi. Dicek di
 * sisi klien karena UA browser otomatis modern (Playwright, Puppeteer) sengaja
 * dibuat mirip Chrome dan sering lolos filter UA di server.
 */
export function shouldTrackView(
  slug: string,
  storage: ViewStorage | null = defaultStorage(),
): boolean {
  if (!isValidDeviceSlug(slug)) return false;

  try {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return false;
  } catch {
    // navigator tidak bisa diakses — lanjutkan; ini bukan alasan membatalkan.
  }

  if (!storage) return true; // tanpa storage: catat, risiko dobel diterima.

  try {
    return storage.getItem(VIEW_DEDUPE_PREFIX + slug) === null;
  } catch {
    return true;
  }
}

/**
 * Tandai perangkat sudah dihitung pada sesi ini.
 *
 * Dipanggil SEBELUM `fetch` supaya efek ganda React StrictMode (dua kali jalan
 * di mode dev) tidak mengirim dua permintaan. Kalau permintaan ternyata gagal,
 * kita kehilangan satu view — itu kerugian yang jauh lebih kecil daripada
 * menghitung ganda setiap kunjungan di produksi.
 */
export function markViewTracked(
  slug: string,
  storage: ViewStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(VIEW_DEDUPE_PREFIX + slug, '1');
  } catch {
    // Kuota penuh / diblokir — abaikan, tracker tetap jalan tanpa dedupe.
  }
}
