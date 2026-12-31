import { prisma } from '@/lib/prisma';

/**
 * Aturan publikasi artikel editorial (ROADMAP §7.1).
 *
 * Semua rute publik — `/artikel`, `/artikel/[slug]`, dan `/sitemap-articles.xml`
 * — WAJIB melewati helper di file ini. Alasannya bukan kerapian: aturan
 * "draft jangan terindeks" gampang bocor kalau tiap halaman menulis
 * `where` sendiri, dan kebocoran seperti itu tidak terlihat di browser
 * (halamannya tetap 200) tetapi langsung terlihat di indeks Google.
 */

export const ARTICLE_STATUS = {
  draft: 'draft',
  published: 'published',
  archived: 'archived',
} as const;

export type ArticleStatus = (typeof ARTICLE_STATUS)[keyof typeof ARTICLE_STATUS];

/**
 * Nilai `status` yang boleh terlihat publik.
 *
 * Status tak dikenal (`''`, `'Published'` salah kapital, dsb.) sengaja TIDAK
 * lolos: salah ketik pada kolom status tidak boleh membuat artikel terbit.
 * Bandingkan dengan `DEVICE_VISIBILITY` yang memakai whitelist serupa.
 */
export const PUBLIC_ARTICLE_STATUS = ARTICLE_STATUS.published;

/** Kategori artikel yang dikenal. Kategori di luar daftar tetap ditampilkan. */
export const ARTICLE_CATEGORIES = ['news', 'rumor', 'guide', 'review'] as const;

export type ArticleCategory = (typeof ARTICLE_CATEGORIES)[number];

const CATEGORY_LABEL: Record<string, string> = {
  news: 'Berita',
  rumor: 'Rumor',
  guide: 'Panduan',
  review: 'Ulasan',
};

/** Label kategori untuk UI. Nilai tak dikenal dikembalikan apa adanya. */
export function categoryLabel(category: string): string {
  return CATEGORY_LABEL[category] ?? category;
}

/** Apakah kategori ini termasuk daftar yang punya halaman kategori. */
export function isArticleCategory(value: string): value is ArticleCategory {
  return (ARTICLE_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Apakah satu baris artikel boleh terlihat publik.
 *
 * Butuh DUA syarat: status `published` DAN `publishedAt` terisi. Syarat kedua
 * bukan formalitas — JSON-LD `Article` mewajibkan `datePublished`; artikel
 * berstatus published tanpa tanggal akan menghasilkan markup tidak valid dan
 * Rich Results menolaknya.
 */
export function isPublicArticle(row: {
  status: string | null;
  publishedAt: Date | null;
}): boolean {
  return row.status === PUBLIC_ARTICLE_STATUS && row.publishedAt instanceof Date;
}

/**
 * `where` Prisma untuk artikel publik.
 *
 * `publishedAt: { not: null }` wajib ada di sini, bukan hanya di
 * `isPublicArticle`. Kalau hanya divalidasi di JavaScript, baris yang lolos
 * query tapi gagal validasi akan "hilang" dari daftar tanpa jejak — jumlah
 * artikel diindex bisa berbeda dari jumlah di sitemap.
 */
export const PUBLIC_ARTICLE_WHERE = {
  status: PUBLIC_ARTICLE_STATUS,
  publishedAt: { not: null },
} as const;

/** Field minimal untuk kartu daftar artikel. */
export const ARTICLE_CARD_SELECT = {
  slug: true,
  title: true,
  excerpt: true,
  category: true,
  coverUrl: true,
  publishedAt: true,
  author: true,
  // `status` ikut diambil HANYA agar `isPublicArticle` bisa memverifikasi ulang
  // di sisi JavaScript; kolom ini dibuang lagi sebelum data keluar fungsi.
  status: true,
} as const;

export type ArticleCard = {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  coverUrl: string | null;
  publishedAt: Date | null;
  author: string;
};

/**
 * Daftar artikel publik, terbaru dulu.
 *
 * Dipakai bersama oleh `/artikel`, `/artikel/kategori/[kategori]`, dan
 * halaman beranda supaya urutannya tidak pernah berbeda antar halaman.
 *
 * CATATAN: pemanggil saat ini memakai `take: 60` tanpa paginasi, jadi artikel
 * ke-61 dan seterusnya TIDAK tampil di index maupun halaman kategori. Ini
 * disengaja untuk Task 9 (belum ada konten), tetapi WAJIB diganti paginasi
 * sebelum Task 11 mengisi lebih dari 60 artikel — kalau tidak, artikel terbit
 * akan hilang dari daftar padahal ada di sitemap.
 */
export async function listPublicArticles(options?: {
  category?: string;
  take?: number;
  skip?: number;
}): Promise<ArticleCard[]> {
  const rows = await prisma.article.findMany({
    where: {
      ...PUBLIC_ARTICLE_WHERE,
      ...(options?.category ? { category: options.category } : {}),
    },
    select: ARTICLE_CARD_SELECT,
    orderBy: { publishedAt: 'desc' },
    take: options?.take,
    skip: options?.skip,
  });
  return rows.filter(isPublicArticle).map((row) => ({
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    category: row.category,
    coverUrl: row.coverUrl,
    publishedAt: row.publishedAt,
    author: row.author,
  }));
}

/** Satu artikel publik berdasarkan slug. `null` untuk draft/archived/hilang. */
export async function findPublicArticle(slug: string) {
  const row = await prisma.article.findUnique({
    where: { slug },
    include: {
      device: {
        select: {
          slug: true,
          model: true,
          canonicalName: true,
          visibility: true,
          brand: { select: { name: true } },
        },
      },
    },
  });

  if (!row || !isPublicArticle(row)) return null;
  if (row.device && row.device.visibility !== 'published') {
    // Tautan ke perangkat yang tidak terbit akan jadi 404 di halaman detail.
    // Lebih baik tidak menautkannya sama sekali (lihat `deviceLink`).
    return { ...row, device: null };
  }
  return row;
}

/** Slug artikel publik — sumber tunggal `generateStaticParams` & sitemap. */
export async function listPublicArticleSlugs(): Promise<string[]> {
  const rows = await prisma.article.findMany({
    where: PUBLIC_ARTICLE_WHERE,
    select: { slug: true },
  });
  return rows.map((row) => row.slug);
}

/** Jumlah artikel publik, untuk sinyal kelayakan halaman kategori. */
export async function countPublicArticles(category?: string): Promise<number> {
  return prisma.article.count({
    where: {
      ...PUBLIC_ARTICLE_WHERE,
      ...(category ? { category } : {}),
    },
  });
}

/** `updatedAt` terbaru artikel publik — `lastmod` sitemap artikel. */
export async function articleLastModified(): Promise<Date | undefined> {
  const agg = await prisma.article.aggregate({
    where: PUBLIC_ARTICLE_WHERE,
    _max: { updatedAt: true },
  });
  return agg._max.updatedAt ?? undefined;
}

/**
 * Tanggal artikel dalam bahasa Indonesia.
 *
 * Memakai locale eksplisit `id-ID` + `timeZone: 'Asia/Jakarta'` supaya server
 * (UTC) dan browser (WIB) menampilkan tanggal yang sama. Tanpa `timeZone`,
 * artikel yang terbit 01:00 WIB akan tampil "31 Desember" di server dan
 * "1 Januari" di browser — perbedaan yang merusak `datePublished` di mata
 * pembaca.
 */
export function formatArticleDate(date: Date | null): string {
  if (!date) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

/** Tanggal ISO (YYYY-MM-DD) untuk atribut `datetime` dan JSON-LD. */
export function articleDateIso(date: Date | null): string | null {
  return date ? date.toISOString() : null;
}

/**
 * JSON-LD `Article` (schema.org).
 *
 * Wajib: `headline`, `datePublished`, `author`, `image`. `dateModified`
 * diisi `updatedAt` apa adanya. `publisher` ditambahkan agar memenuhi
 * syarat artikel untuk Google News/Top Stories.
 */
export function buildArticleJsonLd(input: {
  slug: string;
  title: string;
  excerpt: string;
  author: string;
  publishedAt: Date | null;
  updatedAt: Date;
  coverUrl: string | null;
  siteUrl: string;
  siteName: string;
}) {
  const url = `${input.siteUrl}/artikel/${input.slug}`;
  const image = input.coverUrl
    ? input.coverUrl.startsWith('http')
      ? input.coverUrl
      : `${input.siteUrl}${input.coverUrl}`
    : null;

  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.title,
    description: input.excerpt,
    datePublished: articleDateIso(input.publishedAt),
    dateModified: input.updatedAt.toISOString(),
    author: { '@type': 'Person', name: input.author },
    publisher: { '@type': 'Organization', name: input.siteName },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    ...(image ? { image: [image] } : {}),
  };
}

/** Breadcrumb JSON-LD untuk halaman artikel. */
export function buildArticleBreadcrumbJsonLd(input: {
  title: string;
  slug: string;
  siteUrl: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Beranda', item: `${input.siteUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Artikel', item: `${input.siteUrl}/artikel` },
      {
        '@type': 'ListItem',
        position: 3,
        name: input.title,
        item: `${input.siteUrl}/artikel/${input.slug}`,
      },
    ],
  };
}
