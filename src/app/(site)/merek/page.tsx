import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { BrandIcon } from '@/components/icons';
import { brandLogoUrl } from '@/lib/brand-logo';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Merek',
  description:
    'Direktori semua merek smartphone di SmartSpec — jumlah perangkat per merek dan tautan ke katalog terfilter.',
};

export default async function MerekPage() {
  const brands = await prisma.brand.findMany({
    // Merek tanpa device published tidak ditampilkan: kartunya akan berbunyi
    // "0 perangkat" dan mengarah ke katalog kosong.
    where: { devices: { some: { visibility: 'published' } } },
    orderBy: { name: 'asc' },
    include: { _count: { select: { devices: { where: { visibility: 'published' } } } } },
  });

  return (
    <div className={styles.page}>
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
