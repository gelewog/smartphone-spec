import { forwardRef } from 'react';
import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { resolveFieldIds, useFieldContext } from './field-context';
import styles from './field.module.css';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

/** Kontrol teks satu baris. */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, id, 'aria-describedby': describedBy, ...rest },
  ref,
) {
  const field = useFieldContext();
  const ids = resolveFieldIds(id, field, describedBy);

  return (
    <input
      {...rest}
      ref={ref}
      id={ids.id}
      className={cx(styles.control, className)}
      aria-invalid={ids.invalid || rest['aria-invalid'] ? true : undefined}
      aria-describedby={ids.describedBy}
      required={rest.required ?? field?.required}
    />
  );
});

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

/** Kontrol teks banyak baris; bisa diperbesar ke bawah. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, id, rows, 'aria-describedby': describedBy, ...rest },
  ref,
) {
  const field = useFieldContext();
  const ids = resolveFieldIds(id, field, describedBy);

  return (
    <textarea
      {...rest}
      ref={ref}
      id={ids.id}
      rows={rows ?? 4}
      className={cx(styles.control, styles.textarea, className)}
      aria-invalid={ids.invalid || rest['aria-invalid'] ? true : undefined}
      aria-describedby={ids.describedBy}
      required={rest.required ?? field?.required}
    />
  );
});

function Chevron() {
  return (
    <svg className={styles.chevron} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M5 8l5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

/** Kontrol pilihan; panah bawaan diganti chevron agar seragam antarbrowser. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, id, children, 'aria-describedby': describedBy, ...rest },
  ref,
) {
  const field = useFieldContext();
  const ids = resolveFieldIds(id, field, describedBy);

  return (
    <span className={styles.selectWrap}>
      <select
        {...rest}
        ref={ref}
        id={ids.id}
        className={cx(styles.control, styles.select, className)}
        aria-invalid={ids.invalid || rest['aria-invalid'] ? true : undefined}
        aria-describedby={ids.describedBy}
        required={rest.required ?? field?.required}
      >
        {children}
      </select>
      <Chevron />
    </span>
  );
});
