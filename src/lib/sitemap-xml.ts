/**
 * Helper XML sitemap (ROADMAP §6.4).
 *
 * Satu tempat untuk membangun `<urlset>` dan `<sitemapindex>`, dipakai oleh
 * keenam route handler sitemap. Kalau tiap route menulis XML sendiri, cepat atau
 * lambat satu di antaranya lupa meng-escape `&` di URL dan seluruh file
 * ditolak Google — kegagalan yang tidak terlihat di browser.
 */

export interface SitemapEntry {
  url: string;
  lastModified?: Date;
  changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: number;
}

export interface SitemapIndexEntry {
  url: string;
  lastModified?: Date;
}

/**
 * Escape karakter yang wajib di-escape di XML. `&` paling penting: URL dengan
 * query string (`?a=1&b=2`) langsung merusak dokumen bila tidak di-escape.
 */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIso(date: Date | undefined): string | null {
  if (!date) return null;
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Bangun dokumen `<urlset>` dari daftar entri. */
export function buildUrlset(entries: SitemapEntry[]): string {
  const urls = entries
    .map((entry) => {
      const parts = [`    <loc>${escapeXml(entry.url)}</loc>`];
      const lastmod = toIso(entry.lastModified);
      if (lastmod) parts.push(`    <lastmod>${lastmod}</lastmod>`);
      if (entry.changeFrequency) {
        parts.push(`    <changefreq>${entry.changeFrequency}</changefreq>`);
      }
      if (entry.priority != null) {
        parts.push(`    <priority>${entry.priority.toFixed(1)}</priority>`);
      }
      return `  <url>\n${parts.join('\n')}\n  </url>`;
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
    '',
  ].join('\n');
}

/** Bangun dokumen `<sitemapindex>` yang menunjuk sitemap anak. */
export function buildSitemapIndex(entries: SitemapIndexEntry[]): string {
  const items = entries
    .map((entry) => {
      const parts = [`    <loc>${escapeXml(entry.url)}</loc>`];
      const lastmod = toIso(entry.lastModified);
      if (lastmod) parts.push(`    <lastmod>${lastmod}</lastmod>`);
      return `  <sitemap>\n${parts.join('\n')}\n  </sitemap>`;
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    items,
    '</sitemapindex>',
    '',
  ].join('\n');
}

/** Response XML dengan header cache yang sama untuk semua sitemap. */
export function xmlResponse(body: string): Response {
  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}

/**
 * `lastmod` akurat untuk seluruh dataset published.
 *
 * Dipakai sitemap device, merek, perbandingan, dan facet — keempatnya
 * diturunkan dari tabel `Device`, jadi tanggal terbaru di tabel itu adalah
 * tanggal terbaru yang jujur untuk keempatnya. Memakai `new Date()` (waktu
 * build) akan membuat `lastmod` selalu "hari ini", yang membuat Google
 * berhenti mempercayainya.
 */
export async function datasetLastModified(
  aggregate: () => Promise<Date | null>,
): Promise<Date | undefined> {
  const value = await aggregate();
  return value ?? undefined;
}
