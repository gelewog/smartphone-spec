import type { HTMLAttributes, ReactNode } from 'react';
import styles from './surface.module.css';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: CardPadding;
  /** Tambahkan umpan balik hover (untuk kartu yang bisa diklik). */
  interactive?: boolean;
}

/** Permukaan dasar: panel, kartu daftar, kotak form. */
export function Card({ padding = 'md', interactive = false, className, children, ...rest }: CardProps) {
  return (
    <div
      {...rest}
      className={cx(styles.card, className)}
      data-padding={padding}
      data-interactive={interactive ? 'true' : undefined}
    >
      {children}
    </div>
  );
}

export interface CardHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Aksi di kanan judul (tombol, badge). */
  actions?: ReactNode;
  className?: string;
}

export function CardHeader({ title, subtitle, actions, className }: CardHeaderProps) {
  return (
    <div className={cx(styles.cardHeader, className)}>
      <div>
        <h3 className={styles.cardTitle}>{title}</h3>
        {subtitle != null ? <p className={styles.cardSubtitle}>{subtitle}</p> : null}
      </div>
      {actions != null ? <div>{actions}</div> : null}
    </div>
  );
}

export function CardBody({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx(styles.cardBody, className)}>
      {children}
    </div>
  );
}

export function CardFooter({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx(styles.cardFooter, className)}>
      {children}
    </div>
  );
}
