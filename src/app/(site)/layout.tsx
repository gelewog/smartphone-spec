import Link from 'next/link';
import {
  CatalogIcon,
  CompareIcon,
  BrandIcon,
  HeartIcon,
  GuideIcon,
  InfoIcon,
} from '@/components/icons';
import SiteHeader from '../SiteHeader';

/**
 * Layout khusus halaman publik: header + footer situs.
 * Rute /admin TIDAK melewati layout ini (ada di luar route group),
 * sehingga bebas dari header/footer publik.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="site-main" id="main">
        {children}
      </main>
      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-grid">
            <div className="footer-brand">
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
              <p>
                Database spesifikasi smartphone untuk riset dan perbandingan —
                data terstruktur, tanpa iklan yang mengganggu.
              </p>
            </div>

            <div>
              <h2 className="footer-col-title">Jelajahi</h2>
              <ul className="footer-links">
                <li>
                  <Link href="/katalog">
                    <CatalogIcon size={14} className="footer-link-icon" />
                    Semua perangkat
                  </Link>
                </li>
                <li>
                  <Link href="/hp/5g">
                    <CatalogIcon size={14} className="footer-link-icon" />
                    Smartphone 5G
                  </Link>
                </li>
                <li>
                  <Link href="/hp/nfc">
                    <CatalogIcon size={14} className="footer-link-icon" />
                    Dengan NFC
                  </Link>
                </li>
                <li>
                  <Link href="/hp">
                    <GuideIcon size={14} className="footer-link-icon" />
                    Semua panduan
                  </Link>
                </li>
                <li>
                  <Link href="/artikel">
                    <GuideIcon size={14} className="footer-link-icon" />
                    Artikel &amp; ulasan
                  </Link>
                </li>
                <li>
                  <Link href="/merek">
                    <BrandIcon size={14} className="footer-link-icon" />
                    Direktori merek
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="footer-col-title">Alat</h2>
              <ul className="footer-links">
                <li>
                  <Link href="/banding">
                    <CompareIcon size={14} className="footer-link-icon" />
                    Bandingkan perangkat
                  </Link>
                </li>
                <li>
                  <Link href="/favorit">
                    <HeartIcon size={14} className="footer-link-icon" />
                    Favorit
                  </Link>
                </li>
                <li>
                  <Link href="/panduan">
                    <GuideIcon size={14} className="footer-link-icon" />
                    Panduan penggunaan
                  </Link>
                </li>
                <li>
                  <Link href="/dokumentasi">
                    <InfoIcon size={14} className="footer-link-icon" />
                    API &amp; dokumentasi
                  </Link>
                </li>
                <li>
                  <Link href="/tentang">
                    <InfoIcon size={14} className="footer-link-icon" />
                    Tentang SmartSpec
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <p className="footer-meta">
            <span>© {new Date().getFullYear()} SmartSpec</span>
            <span>Dibuat untuk riset spesifikasi smartphone</span>
          </p>
        </div>
      </footer>
    </>
  );
}
