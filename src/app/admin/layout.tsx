import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui';

/**
 * Layout untuk seluruh rute `/admin/*`.
 *
 * Tugasnya satu: memasang `<ToastProvider>` supaya setiap klien di bawah
 * `/admin` bisa memanggil `useToast()` (umpan balik simpan/hapus/unggah).
 *
 * Sengaja tidak merender `<html>`/`<body>`: root layout sudah menyediakannya,
 * dan kerangka visual admin (sidebar + topbar) tetap diurus `AdminGate` →
 * `AdminShell` per halaman. Dengan begitu halaman login yang tampil tanpa
 * sidebar tidak ikut terkunci di dalam kerangka admin.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}
