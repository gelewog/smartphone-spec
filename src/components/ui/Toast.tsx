'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { createToastStore } from '@/lib/toast-store';
import type { ToastInput, ToastItem, ToastStore, ToastVariant } from '@/lib/toast-store';
import styles from './surface.module.css';

export interface ToastApi {
  /** Tampilkan toast. Mengembalikan id, atau `null` bila judul kosong. */
  toast(input: ToastInput): string | null;
  success(title: string, description?: string): string | null;
  error(title: string, description?: string): string | null;
  warning(title: string, description?: string): string | null;
  info(title: string, description?: string): string | null;
  dismiss(id: string): void;
  clear(): void;
}

const ToastContext = createContext<ToastApi | null>(null);

function ToastItemView({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: string) => void;
}) {
  return (
    <div className={styles.toast} data-variant={item.variant} role="status" aria-live="polite">
      <div className={styles.toastBody}>
        <p className={styles.toastTitle}>{item.title}</p>
        {item.description ? <p className={styles.toastDescription}>{item.description}</p> : null}
      </div>
      <button
        type="button"
        className={styles.toastClose}
        onClick={() => onDismiss(item.id)}
        aria-label={`Tutup notifikasi: ${item.title}`}
      >
        <svg viewBox="0 0 20 20" width="12" height="12" fill="none" aria-hidden="true">
          <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

/**
 * Menyediakan `useToast()` untuk seluruh sub-pohon. Satu provider per
 * aplikasi (dipasang di layout admin) sudah cukup.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<ToastStore | null>(null);
  if (storeRef.current === null) storeRef.current = createToastStore();
  const store = storeRef.current;
  const items = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  // Buang semua timer saat provider dilepas agar tidak ada callback yang
  // mencoba mengubah state setelah unmount.
  useEffect(() => () => store.clear(), [store]);

  const api = useMemo<ToastApi>(() => {
    const show = (title: string, description: string | undefined, variant: ToastVariant) =>
      store.push({ title, description, variant })?.id ?? null;

    return {
      toast: (input) => store.push(input)?.id ?? null,
      success: (title, description) => show(title, description, 'success'),
      error: (title, description) => show(title, description, 'danger'),
      warning: (title, description) => show(title, description, 'warning'),
      info: (title, description) => show(title, description, 'info'),
      dismiss: (id) => store.dismiss(id),
      clear: () => store.clear(),
    };
  }, [store]);

  const dismiss = useCallback((id: string) => store.dismiss(id), [store]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className={styles.toastViewport}>
        {items.map((item) => (
          <ToastItemView key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Akses API toast. Dipanggil di dalam `ToastProvider`.
 * Bila dipakai di luar provider, kesalahannya jelas saat render
 * (lebih baik daripada toast yang diam-diam tidak muncul).
 */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (api === null) {
    throw new Error('useToast() harus dipakai di dalam <ToastProvider>.');
  }
  return api;
}
