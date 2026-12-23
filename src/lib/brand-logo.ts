// Logo merek dari Simple Icons CDN (SVG monochrome, dirender via CSS mask
// agar mengikuti warna teks tema). Dipakai bersama oleh /merek dan halaman
// detail /perangkat/[slug] — jangan duplikasi logika ini di halaman lain.
//
// Slug CDN terverifikasi manual (HTTP 200). Slug DB yang berbeda di CDN
// dipetakan lewat CDN_SLUG_OVERRIDES; merek yang tidak tersedia di CDN
// memakai fallback inisial (lihat pemanggil).
const SIMPLE_ICONS_CDN = 'https://cdn.simpleicons.org';

const CDN_SLUG_OVERRIDES: Record<string, string> = {
  'hewlett-packard': 'hp',
};

const NO_CDN_LOGO = new Set(['casio', 'i-mate', 'nothing', 't-mobile']);

/** URL logo CDN untuk slug merek, atau null bila tidak tersedia di CDN. */
export function brandLogoUrl(slug: string): string | null {
  if (NO_CDN_LOGO.has(slug)) return null;
  return `${SIMPLE_ICONS_CDN}/${CDN_SLUG_OVERRIDES[slug] ?? slug}`;
}
