import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { BrandIcon } from '@/components/icons';
import { brandLogoUrl } from '@/lib/brand-logo';
import { absoluteUrl } from '@/lib/site-url';
import styles from './page.module.css';

// ISR: direktori merek hanya berubah saat dataset berubah, bukan per request.
// `force-dynamic` di sini membuat setiap kunjungan menembak DB tanpa manfaat.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Merek',
  description:
    'Direktori semua merek smartphone di SmartSpec — jumlah perangkat per merek dan tautan ke katalog terfilter.',
  alternates: { canonical: '/merek' },
};

export default async function MerekPage() {
  const brands = await prisma.brand.findMany({
    // Merek tanpa device published tidak ditampilkan: kartunya akan berbunyi
    // "0 perangkat" dan mengarah ke katalog kosong.
    where: { devices: { some: { visibility: 'published' } } },
    orderBy: { name: 'asc' },
    include: { _count: { select: { devices: { where: { visibility: 'published' } } } } },
  });

  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Direktori merek smartphone SmartSpec',
    numberOfItems: brands.length,
    itemListElement: brands.map((brand, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: brand.name,
      url: absoluteUrl(`/katalog?brand=${encodeURIComponent(brand.slug)}`),
    })),
  };

  return (
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }}
      />
      <div className={styles.container}>
        <header className={styles.head}>
          <p className="eyebrow">Direktori</p>
          <h1 className={styles.title}>Semua merek</h1>
          <p className={styles.lead}>
            {brands.length} merek di database. Pilih merek untuk membuka katalog
            yang sudah terfilter.
          </p>
        </header>

        <ul className={styles.grid}>
          {brands.map((b) => {
            const logoUrl = brandLogoUrl(b.slug);
            return (
            <li key={b.id}>
              <Link
                href={`/katalog?brand=${b.slug}`}
                className={styles.card}
                aria-label={`${b.name} — ${b._count.devices} perangkat`}
              >
                {logoUrl ? (
                  <span
                    className={styles.logo}
                    style={{ WebkitMaskImage: `url("${logoUrl}")`, maskImage: `url("${logoUrl}")` }}
                    aria-hidden="true"
                  />
                ) : (
                  <span className={styles.initial} aria-hidden="true">
                    {b.name.charAt(0)}
                  </span>
                )}
                <span className={styles.name}>{b.name}</span>
                <span className={styles.count}>
                  <BrandIcon size={11} className={styles.countIcon} />
                  {b._count.devices} perangkat
                </span>
              </Link>
            </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
