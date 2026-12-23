/**
 * Satu sumber kebenaran untuk origin situs.
 *
 * Dipakai oleh `metadataBase`, canonical, sitemap, robots, dan JSON-LD. Kalau
 * nilai ini salah, seluruh URL absolut di situs ikut salah — jadi jangan
 * menaruh fallback `localhost` di tempat lain.
 *
 * `NEXT_PUBLIC_` dipakai (bukan `SITE_URL`) karena nilainya juga dibutuhkan di
 * komponen client. Variabel ini WAJIB diisi di produksi; fallback ke
 * `localhost` hanya agar `npm run dev` dan `npm run build` lokal tidak gagal.
 */
const RAW_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL?.trim();

/**
 * Env kosong (`NEXT_PUBLIC_SITE_URL=""`) harus diperlakukan sama seperti env
 * yang tidak diset. Tanpa guard ini, `??` tidak menangkap string kosong dan
 * `new URL('/', '/')` melempar error saat build.
 */
export const SITE_URL = (RAW_SITE_URL ? RAW_SITE_URL : 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

export function absoluteUrl(path = '/') {
  return new URL(path, `${SITE_URL}/`).toString();
}
