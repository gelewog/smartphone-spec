'use client';

import Link from 'next/link';
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ReactElement } from 'react';
import ThemeToggle from './ThemeToggle';
import {
  CatalogIcon,
  CompareIcon,
  BrandIcon,
  HeartIcon,
  GuideIcon,
  InfoIcon,
  ChevronRightIcon,
  CloseIcon,
  SearchIcon,
  type IconProps,
} from '@/components/icons';

const NAV_ITEMS: {
  href: string;
  label: string;
  hint: string;
  icon: (p: IconProps) => ReactElement;
}[] = [
  { href: '/katalog', label: 'Katalog', hint: 'Semua perangkat', icon: CatalogIcon },
  { href: '/banding', label: 'Bandingkan', hint: 'Hingga 3 perangkat', icon: CompareIcon },
  { href: '/merek', label: 'Merek', hint: 'Direktori merek', icon: BrandIcon },
  { href: '/favorit', label: 'Favorit', hint: 'Tersimpan di perangkat ini', icon: HeartIcon },
  { href: '/panduan', label: 'Panduan', hint: 'Cara pakai SmartSpec', icon: GuideIcon },
  { href: '/tentang', label: 'Tentang', hint: 'Soal SmartSpec', icon: InfoIcon },
];

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === '/') return pathname === '/';
  // Halaman detail perangkat (/perangkat/*) tetap menyalakan pil Katalog.
  if (href === '/katalog' && pathname.startsWith('/perangkat/')) return true;
  return pathname === href || pathname.startsWith(href + '/');
}

/** Markup kolom pencarian, dipakai versi live (Suspense) maupun fallback. */
function SearchField({
  id,
  defaultValue = '',
  inputRef,
  showHint = false,
}: {
  id: string;
  defaultValue?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  showHint?: boolean;
}) {
  return (
    <form className="header-search" action="/katalog" method="get" role="search">
      <label htmlFor={id} className="sr-only">
        Cari smartphone
      </label>
      <SearchIcon size={16} className="header-search-icon" />
      <input
        ref={inputRef}
        id={id}
        name="q"
        type="search"
        placeholder="Cari merek atau model…"
        defaultValue={defaultValue}
        autoComplete="off"
        enterKeyHint="search"
      />
      {showHint && (
        <kbd className="header-search-kbd" aria-hidden="true">
          /
        </kbd>
      )}
    </form>
  );
}

interface Suggestion {
  slug: string;
  brand: string;
  model: string;
  imageUrl: string | null;
  url: string;
}

const SUGGEST_DEBOUNCE_MS = 250;
const SUGGEST_MIN_CHARS = 2;

/**
 * Kolom pencarian + dropdown autocomplete (debounce 250ms, ARIA combobox).
 * Tanpa JS (fallback SSR) markup tetap form GET biasa ke /katalog.
 */
function SuggestField({
  id,
  defaultValue = '',
  inputRef,
  showHint = false,
}: {
  id: string;
  defaultValue?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  showHint?: boolean;
}) {
  const router = useRouter();
  const localRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? localRef;

  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');

  const wrapRef = useRef<HTMLDivElement>(null);
  const listboxId = `${id}-suggest-list`;
  const seq = useRef(0);

  /* ---- tutup saat pindah halaman / klik di luar ---- */
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  /* ---- debounce fetch saran (re-run tiap query berubah) ---- */
  useEffect(() => {
    const value = query.trim();
    if (value.length < SUGGEST_MIN_CHARS) {
      setItems([]);
      setOpen(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = window.setTimeout(async () => {
      const current = ++seq.current;
      try {
        const res = await fetch(
          `/api/search/suggest?q=${encodeURIComponent(value)}`,
        );
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { suggestions: Suggestion[] };
        // Abaikan respons basi (pengguna sudah mengetik lagi).
        if (current !== seq.current) return;
        setItems(data.suggestions ?? []);
        setActiveIndex(-1);
        setOpen((data.suggestions ?? []).length > 0);
      } catch {
        if (current === seq.current) {
          setItems([]);
          setOpen(false);
        }
      } finally {
        if (current === seq.current) setLoading(false);
      }
    }, SUGGEST_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [query]);

  const openSuggest = () => {
    // Query pendek: effect debounce sudah menutup dropdown. Query panjang
    // dengan items lama: buka lagi (mis. fokus kembali ke input).
    if (query.trim().length >= SUGGEST_MIN_CHARS) setOpen(true);
  };

  const pick = (item: Suggestion) => {
    setOpen(false);
    setItems([]);
    setQuery('');
    if (ref.current) ref.current.value = '';
    router.push(item.url);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!open || items.length === 0) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((i) => (i + 1) % items.length);
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((i) => (i <= 0 ? items.length - 1 : i - 1));
        break;
      case 'Enter':
        if (activeIndex >= 0) {
          event.preventDefault();
          pick(items[activeIndex]);
        }
        break;
      case 'Escape':
        setOpen(false);
        break;
    }
  };

  return (
    <div className="header-search-wrap" ref={wrapRef}>
      <form
        className="header-search"
        action="/katalog"
        method="get"
        role="search"
        onSubmit={() => {
          // Enter dengan item aktif sudah dicegah di onKeyDown; submit
          // normal (tanpa highlight) tetap jalan ke /katalog?q=…
          setOpen(false);
        }}
      >
        <label htmlFor={id} className="sr-only">
          Cari smartphone
        </label>
        <SearchIcon size={16} className="header-search-icon" />
        <input
          ref={ref}
          id={id}
          name="q"
          type="search"
          placeholder="Cari merek atau model…"
          defaultValue={defaultValue}
          autoComplete="off"
          enterKeyHint="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && activeIndex >= 0 ? `${id}-suggest-${activeIndex}` : undefined
          }
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            openSuggest();
          }}
          onFocus={openSuggest}
          onKeyDown={onKeyDown}
        />
        {showHint && (
          <kbd className="header-search-kbd" aria-hidden="true">
            /
          </kbd>
        )}
      </form>

      {open && (
        <ul
          id={listboxId}
          className="header-suggest"
          role="listbox"
          aria-label="Saran pencarian"
        >
          {items.map((item, index) => (
            <li
              key={item.slug}
              id={`${id}-suggest-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              className={`header-suggest-item${index === activeIndex ? ' is-active' : ''}`}
              onMouseEnter={() => setActiveIndex(index)}
              // mousedown agar input tidak kehilangan fokus sebelum klik.
              onMouseDown={(event) => {
                event.preventDefault();
                pick(item);
              }}
            >
              <span className="header-suggest-thumb" aria-hidden="true">
                {item.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.imageUrl} alt="" width={36} height={27} loading="lazy" />
                ) : (
                  item.brand.charAt(0)
                )}
              </span>
              <span className="header-suggest-text">
                <span className="header-suggest-brand">{item.brand}</span>
                <span className="header-suggest-model">{item.model}</span>
              </span>
            </li>
          ))}
          {loading && (
            <li className="header-suggest-loading" aria-live="polite">
              Mencari…
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * Membaca q= agar kolom tetap terisi di /katalog.
 * useSearchParams membuat subtree jadi client-side, jadi wajib dibungkus
 * Suspense — kalau tidak, halaman statis (mis. /404) ikut bail out.
 */
function LiveSearchField(props: {
  id: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  showHint?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const q = pathname === '/katalog' ? searchParams.get('q') ?? '' : '';
  return <SuggestField {...props} defaultValue={q} />;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function SiteHeader() {
  const pathname = usePathname();
  const adminActive = isActive(pathname, '/admin');

  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  /* ---- elevasi saat halaman digulir (rAF-throttled) ---- */
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setScrolled(window.scrollY > 6);
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  /* ---- tutup panel saat pindah halaman ---- */
  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  /* ---- kunci scroll body selama drawer terbuka ---- */
  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [menuOpen]);

  /* ---- Escape menutup panel, fokus kembali ke pemicunya ---- */
  useEffect(() => {
    if (!menuOpen && !searchOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (menuOpen) {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
      setSearchOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, searchOpen]);

  /* ---- fokus masuk ke drawer saat dibuka ---- */
  useEffect(() => {
    if (!menuOpen) return;
    const timer = window.setTimeout(() => {
      drawerRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [menuOpen]);

  /* ---- fokus ke kolom cari mobile saat panel dibuka ---- */
  useEffect(() => {
    if (!searchOpen) return;
    const timer = window.setTimeout(() => {
      document.getElementById('header-search-mobile')?.focus();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [searchOpen]);

  /* ---- pintasan "/" memfokuskan pencarian (desktop saja) ---- */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (!window.matchMedia('(min-width: 1024px)').matches) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const input = document.querySelector<HTMLInputElement>(
        '.header-actions .header-search input',
      );
      if (!input) return;
      event.preventDefault();
      input.focus();
      input.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }, []);

  /* ---- jebakan fokus di dalam drawer (Tab / Shift+Tab) ---- */
  const trapFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const nodes = drawerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (!nodes || nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Lewati ke konten utama
      </a>

      <header className={`site-header${scrolled ? ' is-scrolled' : ''}`}>
        <div className="header-inner">
          <Link href="/" className="logo" aria-label="SmartSpec — beranda">
            <span className="logo-mark" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="6" y="2.5" width="12" height="19" rx="3" />
                <path d="M10.5 5.5h3" />
              </svg>
            </span>
            <span className="logo-text">
              Smart<span>Spec</span>
            </span>
          </Link>

          <nav className="site-nav" aria-label="Navigasi utama">
            <ul className="nav-list">
              {NAV_ITEMS.map((item) => {
                const active = isActive(pathname, item.href);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="nav-link"
                      aria-current={active ? 'page' : undefined}
                    >
                      <Icon size={15} className="nav-link-icon" />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="header-actions">
            <div className="header-search-slot">
              <Suspense fallback={<SearchField id="header-q" showHint />}>
                <LiveSearchField id="header-q" showHint />
              </Suspense>
            </div>

            <button
              type="button"
              className="icon-btn header-search-toggle"
              aria-expanded={searchOpen}
              aria-controls="header-search-row"
              aria-label={searchOpen ? 'Tutup pencarian' : 'Buka pencarian'}
              onClick={() => {
                setSearchOpen((open) => !open);
                setMenuOpen(false);
              }}
            >
              <SearchIcon size={18} />
            </button>

            <ThemeToggle />

            <Link
              href="/admin"
              className="nav-cta"
              aria-current={adminActive ? 'page' : undefined}
            >
              Admin
            </Link>

            <button
              ref={menuButtonRef}
              type="button"
              className="icon-btn nav-toggle"
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
              onClick={() => {
                setMenuOpen((open) => !open);
                setSearchOpen(false);
              }}
            >
              <span className="nav-toggle-bars" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </button>
          </div>
        </div>

        <div
          id="header-search-row"
          className={`header-search-row${searchOpen ? ' is-open' : ''}`}
          inert={!searchOpen}
        >
          <div className="header-search-row-inner">
            <Suspense fallback={<SearchField id="header-search-mobile" />}>
              <LiveSearchField id="header-search-mobile" />
            </Suspense>
          </div>
        </div>
      </header>

      <div
        className={`nav-scrim${menuOpen ? ' is-open' : ''}`}
        onClick={closeMenu}
        aria-hidden="true"
      />

      <div
        id="site-menu"
        ref={drawerRef}
        className={`nav-drawer${menuOpen ? ' is-open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Menu navigasi"
        aria-hidden={!menuOpen}
        inert={!menuOpen}
        onKeyDown={trapFocus}
      >
        <div className="nav-drawer-head">
          <span className="nav-drawer-title">Menu</span>
          <button
            type="button"
            className="icon-btn"
            onClick={closeMenu}
            aria-label="Tutup menu"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <nav aria-label="Navigasi seluler">
          <ul className="drawer-nav-list">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="drawer-nav-link"
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon size={17} className="drawer-nav-icon" />
                    <span className="drawer-nav-text">
                      <span className="drawer-nav-label">{item.label}</span>
                      <span className="drawer-nav-hint">{item.hint}</span>
                    </span>
                    <ChevronRightIcon size={16} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="nav-drawer-foot">
          <Link
            href="/admin"
            className="nav-cta nav-cta-block"
            aria-current={adminActive ? 'page' : undefined}
          >
            Admin CMS
          </Link>
        </div>
      </div>
    </>
  );
}
