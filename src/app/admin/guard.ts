import { redirect } from 'next/navigation';
import { isAuthenticated } from '@/lib/auth';

/**
 * Gerbang auth untuk server action admin (bukan untuk render halaman — itu
 * tugas `AdminGate`).
 *
 * Kenapa dipisah dari `actions.ts`: tiap modul action (`kategori/`, `artikel/`)
 * butuh pemeriksaan yang sama. Menyalin 5 baris ke setiap file membuat satu
 * modul bisa lupa memeriksa, dan server action adalah endpoint POST yang bisa
 * dipanggil langsung tanpa pernah memuat halamannya — lupa sekali berarti
 * tulis-tulis DB tanpa login.
 *
 * `redirect()` melempar, jadi pemanggil tidak bisa "lolos" ke baris berikutnya.
 */
export async function requireAdmin(): Promise<void> {
  if (!(await isAuthenticated())) {
    redirect('/admin?login=1');
  }
}
