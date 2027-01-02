import type { HTMLAttributes } from 'react';
import styles from './surface.module.css';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** Titik kecil di kiri teks — penanda status. */
  dot?: boolean;
}

/** Label status ringkas. `tone` dipetakan ke warna semantik di globals.css. */
export function Badge({ tone = 'neutral', dot = false, className, children, ...rest }: BadgeProps) {
  return (
    <span {...rest} className={[styles.badge, className].filter(Boolean).join(' ')} data-tone={tone}>
      {dot ? <span className={styles.badgeDot} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
