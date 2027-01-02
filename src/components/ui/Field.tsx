import { useId } from 'react';
import type { ReactNode } from 'react';
import { FieldContext } from './field-context';
import styles from './field.module.css';

export interface FieldProps {
  label: ReactNode;
  /**
   * `id` tetap untuk kontrol di dalam Field. Berguna bila ada kode lain yang
   * perlu merujuk kontrol ini (mis. `aria-controls`, tautan anchor, atau tes).
   * Bila diisi, `Field` memakai nilai ini untuk label **dan** kontrol sekaligus
   * sehingga asosiasinya tidak pernah putus.
   */
  id?: string;
  /** Teks bantuan di bawah kontrol. */
  hint?: ReactNode;
  /** Pesan galat; kehadirannya menandai kontrol `aria-invalid`. */
  error?: ReactNode;
  /** Tambahan kecil di kanan label (mis. "opsional"). */
  addon?: ReactNode;
  /**
   * Panjang maksimum + penghitung karakter. `max` wajib agar penghitung
   * punya arti.
   */
  counter?: { value: number; max: number };
  required?: boolean;
  /** Sembunyikan label secara visual (tetap terbaca pembaca layar). */
  labelHidden?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Pembungkus satu kontrol form: label, hint, galat, dan penghitung karakter.
 * Menyediakan konteks sehingga `<Input>`, `<Textarea>`, dan `<Select>` di
 * dalamnya otomatis mendapat `id` + `aria-describedby`.
 */
export function Field({
  label,
  id: explicitId,
  hint,
  error,
  addon,
  counter,
  required = false,
  labelHidden = false,
  className,
  children,
}: FieldProps) {
  const baseId = useId();
  const id = explicitId != null ? explicitId : `f-${baseId}`;
  const hintId = hint != null ? `${id}-hint` : '';
  const errorId = error != null ? `${id}-error` : '';
  const over = counter != null && counter.value > counter.max;

  return (
    <FieldContext.Provider value={{ id, hintId, errorId, invalid: error != null, required }}>
      <div className={[styles.field, className].filter(Boolean).join(' ')}>
        <div className={styles.labelRow}>
          <label className={labelHidden ? 'sr-only' : styles.label} htmlFor={id}>
            {label}
            {required ? (
              <span className={styles.required} aria-hidden="true">
                *
              </span>
            ) : null}
          </label>
          {counter != null ? (
            <span className={styles.counter} data-over={over ? 'true' : 'false'} aria-live="polite">
              {counter.value}/{counter.max}
            </span>
          ) : (
            addon ?? null
          )}
        </div>

        {children}

        {error != null ? (
          <p className={styles.error} id={errorId || undefined} role="alert">
            {error}
          </p>
        ) : null}
        {hint != null ? (
          <p className={styles.hint} id={hintId || undefined}>
            {hint}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
