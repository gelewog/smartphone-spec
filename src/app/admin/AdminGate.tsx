import { redirect } from 'next/navigation';
import { isAuthenticated } from '@/lib/auth';
import AdminLogin from './AdminLogin';
import AdminShell from './AdminShell';

/**
 * Gerbang server-side untuk semua halaman admin:
 * - belum login  -> tampilkan form login (tanpa sidebar)
 * - sudah login  -> bungkus konten dengan AdminShell (sidebar + topbar)
 * Pakai ini di setiap page.tsx di bawah /admin agar konsisten.
 */
export default async function AdminGate({
  children,
  loginRedirect = false,
}: {
  children: React.ReactNode;
  /** Halaman yang wajib login (mis. /admin/new) dialihkan, bukan menampilkan form. */
  loginRedirect?: boolean;
}) {
  const authed = await isAuthenticated();
  if (!authed) {
    if (loginRedirect) redirect('/admin?login=1');
    return <AdminLogin />;
  }
  return <AdminShell>{children}</AdminShell>;
}
