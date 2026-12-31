import { absoluteUrl } from '@/lib/site-url';
import { buildSitemapIndex, xmlResponse } from '@/lib/sitemap-xml';
import { lastDataUpdate } from '@/lib/sitemap-data';
import { articleLastModified } from '@/lib/article';

/**
 * `/sitemap.xml` — INDEX, bukan daftar URL (ROADMAP §6.4).
 *
 * Dipecah jadi enam sitemap anak karena satu file besar menyulitkan diagnosis:
 * kalau satu URL salah, seluruh file ditolak dan tidak ada cara mengetahui
 * bagian mana yang bermasalah. Dengan index, Search Console melaporkan
 * kesalahan per file.
 *
 * `lastmod` tiap anak memakai tanggal data terbaru yang benar-benar dipakai
 * anak itu — bukan waktu build. Sitemap artikel punya sumber tanggalnya
 * sendiri (`Article.updatedAt`) karena artikel bisa berubah tanpa satu pun
 * baris `Device` tersentuh.
 */
export const revalidate = 3600;

export async function GET() {
  const [lastData, lastArticle] = await Promise.all([
    lastDataUpdate(),
    articleLastModified(),
  ]);

  return xmlResponse(
    buildSitemapIndex([
      { url: absoluteUrl('/sitemap-pages.xml'), lastModified: lastData },
      { url: absoluteUrl('/sitemap-devices.xml'), lastModified: lastData },
      { url: absoluteUrl('/sitemap-brands.xml'), lastModified: lastData },
      { url: absoluteUrl('/sitemap-compare.xml'), lastModified: lastData },
      { url: absoluteUrl('/sitemap-facets.xml'), lastModified: lastData },
      { url: absoluteUrl('/sitemap-articles.xml'), lastModified: lastArticle },
    ]),
  );
}
