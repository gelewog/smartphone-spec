'use client';

import { useEffect } from 'react';
import { markViewTracked, shouldTrackView } from '@/lib/views';

/**
 * Pencatat view halaman detail perangkat.
 *
 * Tidak merender apa pun (`return null`). Dipasang di halaman detail yang
 * SSG + `revalidate = 3600`, jadi satu-satunya cara mencatat kunjungan tanpa
 * mematikan ISR adalah dari sisi klien.
 *
 * Tiga hal yang dijaga di sini:
 *  1. **Tidak memblokir render.** `fetch` tidak di-`await`, tidak ada state,
 *     dan semua kegagalan ditelan. Kalau endpoint mati, halaman tetap utuh.
 *  2. **Tidak menghitung ganda.** Penanda sesi ditulis SEBELUM `fetch`
 *     (lihat `markViewTracked`) — React StrictMode menjalankan effect dua
 *     kali di mode dev, dan itu tidak boleh jadi dua view.
 *  3. **Tidak menghitung otomasi.** `navigator.webdriver` dicek di klien
 *     karena UA Playwright/Puppeteer sengaja mirip Chrome dan sering lolos
 *     filter UA di server.
 *
 * `keepalive` dipakai supaya permintaan tetap terkirim bila pembaca langsung
 * menutup tab atau menekan tautan lain sebelum request selesai.
 */
export default function ViewTracker({ slug }: { slug: string }) {
  useEffect(() => {
    if (!shouldTrackView(slug)) return;

    // Tandai lebih dulu: kalau `fetch` gagal, kita kehilangan satu view —
    // jauh lebih baik daripada menghitung ganda setiap kunjungan.
    markViewTracked(slug);

    void fetch(`/api/devices/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
      keepalive: true,
      // Tanpa body & tanpa kredensial: endpoint ini tidak butuh apa pun
      // selain slug di URL.
      credentials: 'omit',
    }).catch(() => {
      // Statistik, bukan fitur. Diamkan.
    });
  }, [slug]);

  return null;
}
