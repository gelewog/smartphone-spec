'use client';

import { useCallback, useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import styles from './dialog.module.css';

export type DialogSize = 'sm' | 'md' | 'lg';

export interface DialogProps {
  open: boolean;
  /** Dipanggil untuk setiap permintaan tutup: Esc, backdrop, atau tombol ✕. */
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  size?: DialogSize;
  /** Sembunyikan tombol ✕ (mis. dialog yang wajib dipilih). */
  hideClose?: boolean;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
}

/**
 * Dialog memakai `<dialog>` native: fokus terkurung, lapisan atas, dan
 * penutupan lewat Esc sudah ditangani browser, jadi tidak ada dependency
 * dan tidak ada jebakan fokus buatan sendiri.
 *
 * Prop `open` tetap satu-satunya sumber kebenaran: efek di bawah hanya
 * menyinkronkan DOM ke nilai prop tersebut.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  size = 'md',
  hideClose = false,
  footer,
  children,
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (open && !el.open) {
      // `showModal()` memasukkan dialog ke top layer + membuat latar inert.
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  // Esc memicu `cancel`; cegah penutupan bawaan agar state React tetap
  // menjadi sumber kebenaran (kalau tidak, DOM tertutup tanpa React tahu).
  const handleCancel = useCallback(
    (event: React.SyntheticEvent<HTMLDialogElement>) => {
      event.preventDefault();
      onClose();
    },
    [onClose],
  );

  // Klik pada area backdrop: target-nya elemen <dialog> itu sendiri.
  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLDialogElement>) => {
      if (event.target === ref.current) onClose();
    },
    [onClose],
  );

  return (
    <dialog
      ref={ref}
      className={[styles.dialog, className].filter(Boolean).join(' ')}
      data-size={size}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      onClick={handleClick}
    >
      <div className={styles.inner}>
        <header className={styles.header}>
          <div>
            <h2 className={styles.title} id={titleId}>
              {title}
            </h2>
            {description ? (
              <p className={styles.description} id={descriptionId}>
                {description}
              </p>
            ) : null}
          </div>
          {hideClose ? null : (
            <button type="button" className={styles.close} onClick={onClose} aria-label="Tutup dialog">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </header>

        <div className={styles.body}>{children}</div>

        {footer ? <footer className={styles.footer}>{footer}</footer> : null}
      </div>
    </dialog>
  );
}
