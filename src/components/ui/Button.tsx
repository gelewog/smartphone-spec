import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Ikon di kiri label. */
  icon?: ReactNode;
  /** Tampilkan spinner dan nonaktifkan tombol. */
  loading?: boolean;
  /** Penuh selebar induk. */
  block?: boolean;
}

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/**
 * Tombol dasar. Varian dan ukuran dipasang sebagai `data-*` supaya
 * `className` dari pemanggil tidak pernah bertabrakan dengan milik primitif.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, loading = false, block = false, className, children, disabled, type, ...rest },
  ref,
) {
  const isDisabled = disabled === true || loading;

  return (
    <button
      {...rest}
      ref={ref}
      type={type ?? 'button'}
      className={cx(styles.button, className)}
      data-variant={variant}
      data-size={size}
      data-block={block ? 'true' : undefined}
      data-loading={loading ? 'true' : undefined}
      disabled={isDisabled}
      aria-busy={loading || undefined}
    >
      {loading ? <span className={styles.spinner} aria-hidden="true" /> : icon ? <span className={styles.icon}>{icon}</span> : null}
      {children != null ? <span className={styles.label}>{children}</span> : null}
    </button>
  );
});
