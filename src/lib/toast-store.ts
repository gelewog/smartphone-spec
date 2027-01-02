/**
 * Logika antrean toast — murni, tanpa React dan tanpa DOM.
 *
 * Dipisah dari komponen supaya bisa diuji di lingkungan `node` (proyek ini
 * hanya punya `vitest` tanpa `@testing-library/react`), dan supaya timer
 * benar-benar bisa diverifikasi lewat fake timer.
 */

export type ToastVariant = 'info' | 'success' | 'warning' | 'danger';

/** Durasi tampil bawaan (ms). */
export const DEFAULT_TOAST_DURATION = 5000;

/**
 * Batas bawah durasi. Toast yang lewat terlalu cepat lebih buruk daripada
 * tidak muncul sama sekali, jadi durasi pendek dinaikkan ke angka ini.
 */
export const MIN_TOAST_DURATION = 1500;

/** Jumlah toast yang boleh menumpuk sebelum yang tertua dibuang. */
export const MAX_VISIBLE_TOASTS = 4;

export interface ToastInput {
  /** Judul singkat — wajib. Judul kosong tidak menghasilkan toast. */
  title: string;
  /** Penjelasan tambahan, opsional. */
  description?: string;
  /** Bawaan: `info`. */
  variant?: ToastVariant;
  /**
   * Lama tampil dalam ms. `0` atau `Infinity` = menempel sampai ditutup
   * manual (dipakai untuk error yang butuh perhatian).
   */
  duration?: number;
  /**
   * Kunci penggabung. Bila `key` sama dengan toast yang masih tampil,
   * toast lama diperbarui di tempat (tidak menumpuk). Bawaan: `title`.
   */
  key?: string;
}

export interface ToastItem {
  id: string;
  key: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  /** `0` = menempel sampai ditutup manual. */
  duration: number;
  createdAt: number;
}

export interface ToastStoreOptions {
  /** Batas tumpukan. Bawaan: {@link MAX_VISIBLE_TOASTS}. */
  max?: number;
  /** Sumber waktu, bisa diganti saat pengujian. */
  now?: () => number;
  setTimeoutFn?: (callback: () => void, ms: number) => number;
  clearTimeoutFn?: (handle: number) => void;
  createId?: () => string;
}

export interface ToastStore {
  subscribe(listener: () => void): () => void;
  /** Referensi stabil selama isi belum berubah — aman untuk `useSyncExternalStore`. */
  getSnapshot(): readonly ToastItem[];
  /** @returns toast yang dibuat/diperbarui, atau `null` bila judul kosong. */
  push(input: ToastInput): ToastItem | null;
  dismiss(id: string): void;
  clear(): void;
}

let idCounter = 0;

function defaultCreateId(): string {
  idCounter += 1;
  return `toast-${Date.now().toString(36)}-${idCounter}`;
}

/**
 * Normalisasi durasi: `undefined`/tidak valid → bawaan, `0`/`Infinity` →
 * menempel, nilai kecil → dinaikkan ke batas bawah.
 */
export function normalizeToastDuration(duration?: number): number {
  if (duration === undefined) return DEFAULT_TOAST_DURATION;
  if (duration === 0 || duration === Infinity) return 0;
  if (!Number.isFinite(duration) || duration < 0) return DEFAULT_TOAST_DURATION;
  return Math.max(MIN_TOAST_DURATION, Math.trunc(duration));
}

export function createToastStore(options: ToastStoreOptions = {}): ToastStore {
  const max = Math.max(1, options.max ?? MAX_VISIBLE_TOASTS);
  const now = options.now ?? (() => Date.now());
  const schedule =
    options.setTimeoutFn ??
    ((callback: () => void, ms: number) => globalThis.setTimeout(callback, ms) as unknown as number);
  const cancel =
    options.clearTimeoutFn ??
    ((handle: number) => {
      globalThis.clearTimeout(handle);
    });
  const createId = options.createId ?? defaultCreateId;

  let items: readonly ToastItem[] = [];
  const timers = new Map<string, number>();
  const listeners = new Set<() => void>();

  function emit(): void {
    for (const listener of listeners) listener();
  }

  function disarm(id: string): void {
    const handle = timers.get(id);
    if (handle !== undefined) {
      cancel(handle);
      timers.delete(id);
    }
  }

  function arm(item: ToastItem): void {
    disarm(item.id);
    if (item.duration > 0) {
      timers.set(
        item.id,
        schedule(() => dismiss(item.id), item.duration),
      );
    }
  }

  function dismiss(id: string): void {
    disarm(id);
    if (!items.some((item) => item.id === id)) return;
    items = items.filter((item) => item.id !== id);
    emit();
  }

  function push(input: ToastInput): ToastItem | null {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (title === '') return null;

    const variant = input.variant ?? 'info';
    const duration = normalizeToastDuration(input.duration);
    const key = (input.key ?? title).trim();

    const existing = items.find((item) => item.key === key);
    if (existing) {
      const updated: ToastItem = {
        ...existing,
        title,
        description: input.description,
        variant,
        duration,
        createdAt: now(),
      };
      items = items.map((item) => (item.id === existing.id ? updated : item));
      arm(updated);
      emit();
      return updated;
    }

    const item: ToastItem = {
      id: createId(),
      key,
      title,
      description: input.description,
      variant,
      duration,
      createdAt: now(),
    };

    let next = [...items, item];
    // Buang yang tertua bila tumpukan melewati batas; timernya ikut dibatalkan
    // supaya tidak ada `emit()` telat untuk toast yang sudah tidak tampil.
    while (next.length > max) {
      const dropped = next[0];
      next = next.slice(1);
      disarm(dropped.id);
    }
    items = next;
    arm(item);
    emit();
    return item;
  }

  function clear(): void {
    for (const id of [...timers.keys()]) disarm(id);
    if (items.length === 0) return;
    items = [];
    emit();
  }

  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => items,
    push,
    dismiss,
    clear,
  };
}
