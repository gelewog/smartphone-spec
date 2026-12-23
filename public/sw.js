const CACHE = 'smartspec-v2';
const PRECACHE = ['/', '/manifest.webmanifest', '/icon.svg'];

// Aset Next.js ber-hash: aman di-cache jangka panjang (cache-first).
const IMMUTABLE = /^\/_next\/static\//;
// Upload gambar pengguna: cache-first, tapi dibatasi ukurannya.
const UPLOADS = /^\/uploads\//;
const MAX_CACHEABLE_BYTES = 5 * 1024 * 1024;

/**
 * Simpan response ke cache hanya kalau statusnya 200 dan ukurannya wajar.
 * Response error (mis. 500 dari dev server) TIDAK boleh masuk cache —
 * itu penyebab halaman putih / error lama terus muncul setelah diperbaiki.
 */
function putIfCacheable(request, response) {
  if (!response || response.status !== 200) return response;
  if (response.type === 'opaque' || response.type === 'opaqueredirect') return response;

  const length = Number(response.headers.get('content-length') || 0);
  if (length > MAX_CACHEABLE_BYTES) return response;

  const copy = response.clone();
  caches
    .open(CACHE)
    .then((cache) => cache.put(request, copy))
    .catch(() => {});
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Hanya tangani origin sendiri; jangan sentuh admin/API sama sekali.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/admin')) return;
  if (url.pathname.startsWith('/api')) return;

  // 1) Navigasi: network-first, fallback cache, terakhir halaman offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => putIfCacheable(request, res))
        .catch(() => caches.match(request).then((r) => r || caches.match('/'))),
    );
    return;
  }

  // 2) Aset non-hash (RSC payload, HMR, dsb): network-first, supaya klien
  //    tidak pernah disajikan HTML/JS build lama.
  if (!IMMUTABLE.test(url.pathname) && !UPLOADS.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((res) => putIfCacheable(request, res))
        .catch(() => caches.match(request).then((r) => r || Response.error())),
    );
    return;
  }

  // 3) Aset ber-hash & upload: cache-first, fallback network.
  event.respondWith(
    caches
      .match(request)
      .then((cached) => cached || fetch(request).then((res) => putIfCacheable(request, res))),
  );
});
