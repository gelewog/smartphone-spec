import { describe, it, expect } from 'vitest';
import {
  MAX_SLUG_LENGTH,
  VIEW_DEDUPE_PREFIX,
  isPrefetchRequest,
  isTrackableUserAgent,
  isValidDeviceSlug,
  markViewTracked,
  shouldTrackView,
  type ViewStorage,
} from '@/lib/views';

/**
 * Aturan pencatatan `views` menentukan kualitas sinyal popularitas yang
 * dipakai Fase 2 (kriteria pasangan #3). Yang diuji di sini adalah
 * penolakan-penolakan: kalau crawler atau prefetch lolos, angkanya naik tapi
 * maknanya hilang.
 */

/** sessionStorage palsu — cukup untuk menguji dedupe tanpa DOM. */
function memoryStorage(initial: Record<string, string> = {}): ViewStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('isValidDeviceSlug', () => {
  it('menerima slug nyata dari database', () => {
    expect(isValidDeviceSlug('xiaomi-redmi-17-5g')).toBe(true);
    expect(isValidDeviceSlug('samsung-galaxy-z-fold7-5g')).toBe(true);
    // Slug terpanjang di DB: 95 karakter, hasil scrape phonedb.
    expect(
      isValidDeviceSlug(
        'xiaomi-mi-mix-flip-2-5g-diamond-limited-edition-dual-sim-td-lte-cn-512gb-2505apx7bc-xiaomi-bixi',
      ),
    ).toBe(true);
  });

  it('menolak tipe selain string', () => {
    expect(isValidDeviceSlug(null)).toBe(false);
    expect(isValidDeviceSlug(undefined)).toBe(false);
    expect(isValidDeviceSlug(42)).toBe(false);
    expect(isValidDeviceSlug(['a'])).toBe(false);
  });

  it('menolak string kosong dan yang melebihi batas panjang', () => {
    expect(isValidDeviceSlug('')).toBe(false);
    expect(isValidDeviceSlug('a'.repeat(MAX_SLUG_LENGTH))).toBe(true);
    expect(isValidDeviceSlug('a'.repeat(MAX_SLUG_LENGTH + 1))).toBe(false);
  });

  it('menolak bentuk yang bukan slug', () => {
    expect(isValidDeviceSlug('Xiaomi-Redmi')).toBe(false); // huruf besar
    expect(isValidDeviceSlug('-awalan-garis')).toBe(false);
    expect(isValidDeviceSlug('akhiran-garis-')).toBe(false);
    expect(isValidDeviceSlug('dua--garis')).toBe(false);
    expect(isValidDeviceSlug('spasi di dalam')).toBe(false);
    expect(isValidDeviceSlug('garis/miring')).toBe(false);
    expect(isValidDeviceSlug('../etc/passwd')).toBe(false);
    expect(isValidDeviceSlug('slug?x=1')).toBe(false);
  });
});

describe('isTrackableUserAgent', () => {
  it('menghitung browser sungguhan', () => {
    expect(
      isTrackableUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      ),
    ).toBe(true);
    expect(
      isTrackableUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      ),
    ).toBe(true);
    expect(
      isTrackableUserAgent(
        'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe(true);
  });

  it('menolak mesin pencari', () => {
    expect(
      isTrackableUserAgent(
        'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      ),
    ).toBe(false);
    expect(
      isTrackableUserAgent(
        'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
      ),
    ).toBe(false);
    expect(isTrackableUserAgent('Mozilla/5.0 (compatible; YandexBot/3.0)')).toBe(
      false,
    );
  });

  it('menolak AI crawler', () => {
    expect(isTrackableUserAgent('Mozilla/5.0 (compatible; GPTBot/1.1)')).toBe(false);
    expect(isTrackableUserAgent('ClaudeBot/1.0')).toBe(false);
    expect(isTrackableUserAgent('Mozilla/5.0 (compatible; CCBot/2.0)')).toBe(false);
    expect(isTrackableUserAgent('PerplexityBot/1.0')).toBe(false);
  });

  it('menolak preview tautan', () => {
    expect(isTrackableUserAgent('facebookexternalhit/1.1')).toBe(false);
    expect(isTrackableUserAgent('Twitterbot/1.0')).toBe(false);
    expect(isTrackableUserAgent('Slackbot-LinkExpanding 1.0')).toBe(false);
    expect(isTrackableUserAgent('WhatsApp/2.23.20.0')).toBe(false);
    expect(isTrackableUserAgent('TelegramBot (like TwitterBot)')).toBe(false);
  });

  it('menolak klien baris perintah, monitoring, dan browser otomatis', () => {
    expect(isTrackableUserAgent('curl/8.5.0')).toBe(false);
    expect(isTrackableUserAgent('Wget/1.21.4')).toBe(false);
    expect(isTrackableUserAgent('python-requests/2.31.0')).toBe(false);
    expect(isTrackableUserAgent('Go-http-client/1.1')).toBe(false);
    expect(isTrackableUserAgent('node-fetch/1.0')).toBe(false);
    expect(isTrackableUserAgent('Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0.0.0')).toBe(
      false,
    );
    expect(
      isTrackableUserAgent(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36',
      ),
    ).toBe(false);
    expect(isTrackableUserAgent('Mozilla/5.0 (compatible; Lighthouse 12.0)')).toBe(false);
  });

  it('menolak UA kosong atau hilang', () => {
    expect(isTrackableUserAgent('')).toBe(false);
    expect(isTrackableUserAgent('   ')).toBe(false);
    expect(isTrackableUserAgent(null)).toBe(false);
    expect(isTrackableUserAgent(undefined)).toBe(false);
  });

  it('tidak peka huruf besar/kecil', () => {
    expect(isTrackableUserAgent('GOOGLEBOT/2.1')).toBe(false);
    expect(isTrackableUserAgent('Curl/8.5.0')).toBe(false);
  });
});

describe('isPrefetchRequest', () => {
  it('menolak prefetch Next.js', () => {
    expect(
      isPrefetchRequest(new Headers({ 'next-router-prefetch': '1' })),
    ).toBe(true);
    expect(
      isPrefetchRequest(new Headers({ 'next-router-prefetch': 'true' })),
    ).toBe(true);
  });

  it('menolak prerender/preview spekulatif browser', () => {
    expect(isPrefetchRequest(new Headers({ purpose: 'prefetch' }))).toBe(true);
    expect(isPrefetchRequest(new Headers({ 'sec-purpose': 'prefetch' }))).toBe(
      true,
    );
    expect(isPrefetchRequest(new Headers({ 'sec-purpose': 'prerender' }))).toBe(
      true,
    );
    expect(isPrefetchRequest(new Headers({ 'x-moz': 'prefetch' }))).toBe(true);
  });

  it('meloloskan navigasi biasa', () => {
    expect(isPrefetchRequest(new Headers())).toBe(false);
    expect(
      isPrefetchRequest(new Headers({ 'next-router-prefetch': '0' })),
    ).toBe(false);
    expect(isPrefetchRequest(new Headers({ purpose: 'navigation' }))).toBe(false);
  });
});

describe('shouldTrackView', () => {
  it('mencatat kunjungan pertama', () => {
    const storage = memoryStorage();
    expect(shouldTrackView('xiaomi-redmi-17-5g', storage)).toBe(true);
  });

  it('tidak mencatat ulang pada sesi yang sama', () => {
    const storage = memoryStorage();
    expect(shouldTrackView('xiaomi-redmi-17-5g', storage)).toBe(true);
    markViewTracked('xiaomi-redmi-17-5g', storage);
    expect(shouldTrackView('xiaomi-redmi-17-5g', storage)).toBe(false);
  });

  it('dedupe berlaku per perangkat, bukan global', () => {
    const storage = memoryStorage();
    markViewTracked('perangkat-a', storage);
    expect(shouldTrackView('perangkat-a', storage)).toBe(false);
    expect(shouldTrackView('perangkat-b', storage)).toBe(true);
  });

  it('memakai prefiks kunci yang stabil', () => {
    const storage = memoryStorage();
    markViewTracked('perangkat-a', storage);
    expect(storage.data[`${VIEW_DEDUPE_PREFIX}perangkat-a`]).toBe('1');
  });

  it('menolak slug tidak valid tanpa menyentuh storage', () => {
    const storage = memoryStorage();
    expect(shouldTrackView('../etc/passwd', storage)).toBe(false);
    expect(shouldTrackView('', storage)).toBe(false);
    expect(Object.keys(storage.data)).toHaveLength(0);
  });

  it('tetap mencatat bila storage tidak tersedia', () => {
    // Mode privat / storage diblokir: kehilangan dedupe lebih baik daripada
    // kehilangan seluruh data popularitas.
    expect(shouldTrackView('xiaomi-redmi-17-5g', null)).toBe(true);
  });

  it('tetap mencatat bila storage melempar error', () => {
    const broken: ViewStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(shouldTrackView('xiaomi-redmi-17-5g', broken)).toBe(true);
    // markViewTracked tidak boleh melempar ke pemanggil (effect React).
    expect(() => markViewTracked('xiaomi-redmi-17-5g', broken)).not.toThrow();
  });
});
