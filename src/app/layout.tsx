import type { Metadata, Viewport } from 'next';
import './globals.css';
import ServiceWorkerRegister from './ServiceWorkerRegister';

export const metadata: Metadata = {
  title: {
    default: 'SmartSpec — Spesifikasi & Perbandingan Smartphone',
    template: '%s — SmartSpec',
  },
  description:
    'Database spesifikasi smartphone: filter harga, RAM, storage, layar, baterai, 5G dan NFC, lalu bandingkan hingga 3 perangkat berdampingan.',
  manifest: '/manifest.webmanifest',
  applicationName: 'SmartSpec',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'SmartSpec',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F8FC' },
    { media: '(prefers-color-scheme: dark)', color: '#090F17' },
  ],
  width: 'device-width',
  initialScale: 1,
};

/**
 * Dijalankan sebelum paint supaya tidak ada kedipan tema:
 * pakai pilihan tersimpan, jika tidak ada ikuti preferensi sistem.
 */
const themeScript = `(function(){try{var s=localStorage.getItem('smartspec-theme');var m=window.matchMedia('(prefers-color-scheme: dark)').matches;var t=(s==='light'||s==='dark')?s:(m?'dark':'light');document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

/**
 * Root layout minimal: html/body + tema + service worker saja.
 * Header/footer situs publik ada di route group (site),
 * sedangkan /admin memakai layout sendiri (AdminShell).
 */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
