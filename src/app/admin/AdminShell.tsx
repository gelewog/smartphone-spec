'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import styles from './admin.module.css';
import { logoutAction } from './actions';

type IconName = 'dashboard' | 'devices' | 'plus' | 'brands' | 'settings' | 'logout' | 'download';

function Icon({ name }: { name: IconName }) {
  const common = {
    viewBox: '0 0 24 24',
    width: 18,
    height: 18,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (name) {
    case 'dashboard':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7.5" height="8.5" rx="2" />
          <rect x="13.5" y="3" width="7.5" height="5" rx="2" />
          <rect x="13.5" y="11" width="7.5" height="10" rx="2" />
          <rect x="3" y="14.5" width="7.5" height="6.5" rx="2" />
        </svg>
      );
    case 'devices':
      return (
        <svg {...common}>
          <rect x="6" y="2.5" width="12" height="19" rx="3" />
          <path d="M10.5 5.5h3" />
          <path d="M11 18.5h2" />
        </svg>
      );
    case 'plus':
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case 'brands':
      return (
        <svg {...common}>
          <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" />
          <circle cx="7.5" cy="7.5" r="1.4" />
        </svg>
      );
    case 'download':
      return (
        <svg {...common}>
          <path d="M12 3v12" />
          <path d="m7 11 5 5 5-5" />
          <path d="M4 21h16" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3.2" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.05A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.05A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.05A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.05a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.05a1.7 1.7 0 0 0-1.55 1Z" />
        </svg>
      );
    case 'logout':
      return (
        <svg {...common}>
          <path d="M15 4h2.5A2.5 2.5 0 0 1 20 6.5v11A2.5 2.5 0 0 1 17.5 20H15" />
          <path d="M10 8l-4 4 4 4" />
          <path d="M6 12h9" />
        </svg>
      );
  }
}

const NAV: { href: string; label: string; icon: IconName; exact?: boolean }[] = [
  { href: '/admin', label: 'Dashboard', icon: 'dashboard', exact: true },
  { href: '/admin/new', label: 'Tambah Perangkat', icon: 'plus' },
  { href: '/admin/merek', label: 'Merek', icon: 'brands' },
  { href: '/admin/scrape', label: 'Import phonedb', icon: 'download' },
  { href: '/admin/pengaturan', label: 'Pengaturan', icon: 'settings' },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/admin';
  const [open, setOpen] = useState(false);

  // Tutup drawer setiap kali rute berubah (mis. setelah klik link di mobile).
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const isActive = (item: (typeof NAV)[number]) => {
    if (item.exact) return pathname === item.href;
    // "Perangkat" jangan ikut aktif saat sedang di /admin/devices/tambah.
    return pathname === item.href || pathname.startsWith(item.href + '/');
  };

  const current = NAV.find((item) => isActive(item)) ?? NAV[0];

  return (
    <div className={styles.shell}>
      {open && (
        <button
          type="button"
          className={styles.backdrop}
          onClick={() => setOpen(false)}
          aria-label="Tutup menu admin"
          tabIndex={-1}
        />
      )}

      <aside className={styles.sidebar} data-open={open ? 'true' : 'false'}>
        <div className={styles.sidebarHead}>
          <span className={styles.sidebarMark} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="6" y="2.5" width="12" height="19" rx="3" />
              <path d="M10.5 5.5h3" />
            </svg>
          </span>
          <span>
            <span className={styles.sidebarTitle}>Admin CMS</span>
            <span className={styles.sidebarSub}>SmartSpec</span>
          </span>
        </div>

        <nav className={styles.nav} aria-label="Navigasi admin">
          <span className={styles.navLabel}>Kelola</span>
          {NAV.slice(0, 3).map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.navLink} ${active ? styles.navLinkActive : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <span className={styles.navIcon}>
                  <Icon name={item.icon} />
                </span>
                {item.label}
              </Link>
            );
          })}

          <span className={styles.navLabel}>Lainnya</span>
          {NAV.slice(3).map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.navLink} ${active ? styles.navLinkActive : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <span className={styles.navIcon}>
                  <Icon name={item.icon} />
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className={styles.sidebarFoot}>
          <Link href="/katalog" className={styles.navLink}>
            <span className={styles.navIcon}>
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14 4h6v6" />
                <path d="M20 4 10 14" />
                <path d="M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
              </svg>
            </span>
            Lihat situs
          </Link>
          <form action={logoutAction}>
            <button type="submit" className={styles.logoutBtn}>
              <span className={styles.navIcon}>
                <Icon name="logout" />
              </span>
              Keluar
            </button>
          </form>
        </div>
      </aside>

      <div className={styles.content}>
        <div className={styles.topbar}>
          <button
            type="button"
            className={styles.menuBtn}
            onClick={() => setOpen(true)}
            aria-label="Buka menu admin"
            aria-expanded={open}
          >
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <span className={styles.topbarTitle}>{current.label}</span>
        </div>

        <div className={styles.contentInner}>{children}</div>
      </div>
    </div>
  );
}
