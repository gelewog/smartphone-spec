import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { brandLogoUrl } from '@/lib/brand-logo';
import { absoluteUrl } from '@/lib/site-url';
import { getFacetsForBrand } from '@/lib/facet-data';
import { deviceModelName } from '@/lib/device-name';
import styles from '../page.module.css';

// ISR per merek — revalidate saat dataset berubah.
export const revalidate = 3600;

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const brand = await prisma.brand.findUnique({ where: { slug } });
  if (!brand) return { title: 'Merek tidak ditemukan' };

  const count = await prisma.device.count({
    where: { brandId: brand.id, visibility: 'published' },
  });

  return {
    title: `${brand.name} — Katalog & Spesifikasi Smartphone`,
    description: `Katalog ${count} smartphone merek ${brand.name} di SmartSpec. Bandingkan spesifikasi lengkap dan temukan perangkat yang tepat untuk Anda.`,
    alternates: { canonical: absoluteUrl(`/merek/${slug}`) },
    openGraph: {
      title: `${brand.name} — SmartSpec`,
      description: `Temukan ${count} perangkat ${brand.name}. Spesifikasi lengkap, banding, dan panduan pembelian.`,
      type: 'website',
      url: absoluteUrl(`/merek/${slug}`),
    },
  };
}

export default async function MerekHubPage({ params }: Props) {
  const { slug } = await params;
  const brand = await prisma.brand.findUnique({
    where: { slug },
    include: { devices: { where: { visibility: 'published' }, orderBy: [{ year: 'desc' }, { model: 'asc' }] } },
  });

  if (!brand || brand.devices.length === 0) notFound();

  const count = brand.devices.length;

  // Facet yang punya isi untuk merek ini (ROADMAP §6.3). Facet kosong untuk
  // merek ini tidak ditautkan: pengunjung yang mengira akan melihat "HP 5G
  // Xiaomi" lalu mendapat daftar kosong lebih buruk daripada tidak ada tautan.
  const brandFacets = await getFacetsForBrand(slug);

  // JSON-LD: Brand + ItemList
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Brand',
    name: brand.name,
    url: absoluteUrl(`/merek/${slug}`),
    description: `Katalog ${count} smartphone ${brand.name}`,
    sameAs: [],
  };

  const logoUrl = brandLogoUrl(brand.slug);

  return (
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className={styles.container}>
        {/* Breadcrumb */}
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <ol>
            <li><Link href="/">Beranda</Link></li>
            <li aria-hidden="true">/</li>
            <li><Link href="/merek">Merek</Link></li>
            <li aria-current="page">{brand.name}</li>
          </ol>
        </nav>

        {/* Header merek */}
        <header className={styles.head}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-4)' }}>
            {logoUrl ? (
              <span
                className={styles.logo}
                style={{ WebkitMaskImage: `url("${logoUrl}")`, maskImage: `url("${logoUrl}")` }}
                aria-hidden="true"
              />
            ) : (
              <span className={styles.initial} aria-hidden="true">
                {brand.name.charAt(0)}
              </span>
            )}
            <div>
              <p className="eyebrow">Direktori merek</p>
              <h1 className={styles.title}>{brand.name}</h1>
              <p className={styles.lead}>
                {count} perangkat terdaftar. Jelajahi spesifikasi lengkap dan
                bandingkan antar model.
              </p>
            </div>
          </div>
        </header>

        {/* Grid perangkat */}
        <ul className={styles.grid}>
          {brand.devices.map((device) => (
            <li key={device.id}>
              <Link
                href={`/perangkat/${device.slug}`}
                className={styles.card}
                aria-label={`${deviceModelName({
                  brandName: brand.name,
                  model: device.model,
                  canonicalName: device.canonicalName,
                })} — ${device.year}`}
              >
                {device.imageUrl ? (
                  <img
                    src={device.imageUrl}
                    alt=""
                    width={40}
                    height={40}
                    style={{ borderRadius: '8px', flexShrink: 0 }}
                    loading="lazy"
                  />
                ) : (
                  <span className={styles.initial} aria-hidden="true">
                    {deviceModelName({
                      brandName: brand.name,
                      model: device.model,
                      canonicalName: device.canonicalName,
                    }).charAt(0)}
                  </span>
                )}
                <span className={styles.name}>
                  {deviceModelName({
                    brandName: brand.name,
                    model: device.model,
                    canonicalName: device.canonicalName,
                  })}
                  <span style={{ fontSize: '0.8rem', color: 'var(--fg-muted, #8a8f98)', fontWeight: 400 }}>
                    {' '}{device.year}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>

        {brandFacets.length > 0 && (
          <section className={styles.facetBlock} aria-label={`Panduan ${brand.name}`}>
            <h2 className={styles.facetTitle}>
              {brand.name} berdasarkan kebutuhan
            </h2>
            <ul className={styles.facetList}>
              {brandFacets.map(({ facet, count: facetCount }) => (
                <li key={facet.slug}>
                  <Link href={`/hp/${facet.slug}`} className={styles.facetLink}>
                    {facet.heading}
                    <span className={styles.facetCount}>{facetCount}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
