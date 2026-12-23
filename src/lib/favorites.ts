/**
 * Favorit perangkat — client-side, disimpan di localStorage.
 *
 * Format: array slug perangkat, terbaru ditambahkan di akhir.
 * Disinkron antar tab/komponen via custom event 'smartspec:favorites'.
 */

const STORAGE_KEY = 'smartspec-favorites';
export const FAVORITES_EVENT = 'smartspec:favorites';

export const FAVORITES_LIMIT = 50;

function read(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is string => typeof s === 'string' && s.length > 0,
    );
  } catch {
    return [];
  }
}

function write(slugs: string[]): string[] {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slugs));
  } catch {
    // localStorage bisa penuh / diblokir private mode — abaikan, UI tetap jalan.
  }
  window.dispatchEvent(new CustomEvent(FAVORITES_EVENT));
  return slugs;
}

export function getFavorites(): string[] {
  if (typeof window === 'undefined') return [];
  return read();
}

export function isFavorite(slug: string): boolean {
  return read().includes(slug);
}

/** Toggle favorit. Mengembalikan status terbaru (true = jadi favorit). */
export function toggleFavorite(slug: string): boolean {
  const current = read();
  if (current.includes(slug)) {
    write(current.filter((s) => s !== slug));
    return false;
  }
  // Batasi jumlah: buang yang tertua bila melewati limit.
  write([...current, slug].slice(-FAVORITES_LIMIT));
  return true;
}

/** Hapus satu slug; mengembalikan daftar tersisa. */
export function removeFavorite(slug: string): string[] {
  const next = read().filter((s) => s !== slug);
  write(next);
  return next;
}

/**
 * Berlangganan perubahan favorit (event storage dari tab lain + custom event
 * dari tab ini). Mengembalikan fungsi unsubscribe.
 */
export function onFavoritesChange(handler: (slugs: string[]) => void): () => void {
  const emit = () => handler(getFavorites());
  window.addEventListener(FAVORITES_EVENT, emit);
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) emit();
  });
  return () => window.removeEventListener(FAVORITES_EVENT, emit);
}
