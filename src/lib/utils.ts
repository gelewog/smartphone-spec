export type DeviceStatus = 'released' | 'upcoming' | 'discontinued';

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Storage tersimpan dalam GB. Nilai >= 1024 GB ditampilkan dalam TB memakai
 * pembagi 1024 (bukan 1000) agar 1024 GB menjadi "1 TB", bukan "1.024 TB".
 *
 * Ini satu-satunya sumber format storage — jangan buat helper duplikat.
 */
export function formatStorage(gb: number | null): string | null {
  if (gb == null) return null;
  if (gb >= 1024) {
    const tb = gb / 1024;
    return `${Number.isInteger(tb) ? tb : tb.toFixed(1)} TB`;
  }
  return `${gb} GB`;
}

/**
 * Ambil parameter query sebagai integer yang valid, atau null.
 * Menolak NaN, Infinity, desimal, dan nilai di luar rentang aman.
 */
export function intParam(raw: string | string[] | undefined, min = 0): number | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min) return null;
  return n;
}

/**
 * Seperti intParam, tetapi mengizinkan desimal (mis. ukuran layar 6.7).
 */
export function floatParam(raw: string | string[] | undefined, min = 0): number | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min) return null;
  return n;
}

/**
 * Normalisasi nomor halaman: selalu integer >= 1, dibatasi maxPage.
 * Mencegah `?page=1.5` menghasilkan offset pecahan dan label "Halaman 1.5".
 */
export function clampPage(raw: string | string[] | undefined, maxPage: number): number {
  const n = intParam(raw, 1);
  if (n == null) return 1;
  return Math.min(Math.max(n, 1), Math.max(maxPage, 1));
}

/**
 * Teks ringkas untuk kemampuan perluasan storage. `cardSlot` adalah sumber
 * utama (bisa berisi detail seperti "microSDXC (shared SIM slot)"); nilai
 * "Tidak"/kosong dianggap tanpa slot. `storageExpandable` hanya fallback.
 */
export function storageSlotLabel(
  cardSlot: string | null,
  storageExpandable: boolean,
): string {
  const slot = cardSlot?.trim();
  if (slot && slot.toLowerCase() !== 'tidak') return slot;
  return storageExpandable ? 'Slot microSD' : 'Tanpa slot';
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'released':
      return 'Released';
    case 'upcoming':
      return 'Upcoming';
    case 'discontinued':
      return 'Discontinued';
    default:
      return status;
  }
}

export const statusVariants: DeviceStatus[] = ['released', 'upcoming', 'discontinued'];
