import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  FACET_SLUGS,
  PRICE_FACET_SLUGS,
  getFacet,
  relatedFacets,
  type FacetContext,
  type FacetDevice,
} from '@/lib/facets';
import { getFacetDevices, getFacetPageData, getLastUpdated } from '@/lib/facet-data';
import { absoluteUrl } from '@/lib/site-url';
import { deviceFullName, deviceModelName } from '@/lib/device-name';
import { formatStorage } from '@/lib/utils';
import styles from '../page.module.css';

/**
 * Facet landing page: `/hp/5g`, `/hp/ram-8gb`, dst. (ROADMAP §6.2)
 *
 * Halaman ini menjawab query KEBUTUHAN ("HP 5G terbaik"), bukan query nama
 * produk — pasangan dari `/banding/[pair]` yang menjawab query perbandingan.
 * Keduanya statis dan boleh diindeks; alat interaktif `/banding` tetap
 * `noindex` karena isinya berubah per query string.
 *
 * Semua logika seleksi ada di `lib/facets.ts` sebagai predikat murni. Halaman
 * ini tidak boleh menulis ambang sendiri — kalau menulis, angka yang dijanjikan
 * teks dan angka yang difilter cepat atau lambat berbeda.
 */
export const revalidate = 3600;

/** Semua facet di-prerender saat build; slug lain 404. */
export function generateStaticParams() {
  return FACET_SLUGS.map((facet) => ({ facet }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ facet: string }>;
}): Promise<Metadata> {
  const { facet: slug } = await params;
  const facet = getFacet(slug);
  if (!facet) return {};

  return {
    title: facet.title,
    description: facet.description,
    alternates: { canonical: absoluteUrl(`/hp/${facet.slug}`) },
    openGraph: {
      type: 'website',
      title: `${facet.title} — SmartSpec`,
      description: facet.description,
      url: absoluteUrl(`/hp/${facet.slug}`),
    },
  };
}

/** Satu baris spesifikasi ringkas di kartu perangkat. */
function specLine(device: FacetDevice): string {
  return [
    device.displaySize != null ? `${device.displaySize}"` : null,
    device.ram != null ? `${device.ram} GB` : null,
    formatStorage(device.storage),
    device.batteryCapacity != null ? `${device.batteryCapacity} mAh` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export default async function FacetPage({
  params,
}: {
  params: Promise<{ facet: string }>;
}) {
  const { facet: slug } = await params;
  const data = await getFacetPageData(slug);
  if (!data) notFound();

  const { facet, devices, totalPublished, lastUpdated } = data;

  // Konteks untuk jawaban FAQ berbasis data — jawaban memakai angka nyata,
  // bukan templat kosong.
  const ctx: FacetContext = { count: devices.length, totalPublished, devices };

  // Facet terkait hanya yang benar-benar berisi; tautan ke facet kosong adalah
  // tautan mati yang halus.
  const allDevices = await getFacetDevices();
  const related = relatedFacets(facet, allDevices);

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: facet.faq.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer(ctx) },
    })),
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Beranda', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Panduan HP', item: absoluteUrl('/hp') },
      {
        '@type': 'ListItem',
        position: 3,
        name: facet.heading,
        item: absoluteUrl(`/hp/${facet.slug}`),
      },
    ],
  };

  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: facet.heading,
    numberOfItems: devices.length,
    itemListElement: devices.map((device, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: deviceFullName({
        brandName: device.brand.name,
        model: device.model,
        canonicalName: device.canonicalName,
      }),
      url: absoluteUrl(`/perangkat/${device.slug}`),
    })),
  };

  return (
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {devices.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }}
        />
      )}

      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <ol>
            <li>
              <Link href="/">Beranda</Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/hp">Panduan HP</Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">{facet.heading}</li>
          </ol>
        </nav>

        <header className={styles.head}>
          <p className={styles.eyebrow}>Panduan berdasarkan kebutuhan</p>
          <h1 className={styles.title}>{facet.heading}</h1>
          <p className={styles.lede}>{facet.description}</p>
          <div className={styles.metaRow}>
            <span className={`${styles.pill} ${styles.pillStrong}`}>
              {devices.length} perangkat
            </span>
            <span className={styles.pill}>
              dari {totalPublished} perangkat terverifikasi
            </span>
            <span className={styles.pill}>
              Diperbarui{' '}
              {lastUpdated.getTime() === 0
                ? '—'
                : new Intl.DateTimeFormat('id-ID', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  }).format(lastUpdated)}
            </span>
          </div>
        </header>

        {/* ------------------------------ intro ------------------------------ */}
        <div className={styles.prose}>
          {facet.intro.map((paragraph) => (
            <p key={paragraph.slice(0, 40)}>{paragraph}</p>
          ))}
        </div>

        {/* ----------------------------- criteria ---------------------------- */}
        <section className={styles.criteria} aria-label="Kriteria pemilihan">
          <h2 className={styles.criteriaTitle}>
            Kenapa perangkat ini masuk daftar
          </h2>
          <ul className={styles.criteriaList}>
            {facet.criteria.map((item) => (
              <li key={item.slice(0, 40)}>{item}</li>
            ))}
          </ul>
        </section>

        {/* ------------------------------- grid ------------------------------ */}
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>Daftar perangkat</h2>
          <p className={styles.sectionNote}>
            {devices.length} perangkat, terurut{' '}
            {facet.slug === 'kamera-terbaik'
              ? 'dari kamera tertinggi'
              : facet.slug === 'layar-besar'
                ? 'dari layar terbesar'
                : facet.slug === 'baterai-6000mah'
                  ? 'dari baterai terbesar'
                  : facet.slug === 'storage-256gb'
                    ? 'dari storage terbesar'
                    : facet.slug === 'ram-8gb'
                      ? 'dari RAM terbesar'
                      : facet.slug in PRICE_FACET_SLUGS
                        ? 'dari harga termurah'
                        : 'dari yang terbaru'}
          </p>
        </div>

        {devices.length === 0 ? (
          <p className={styles.empty}>
            Belum ada perangkat yang memenuhi kriteria ini di database. Daftar
            ini bertambah otomatis begitu data perangkat baru masuk — tidak ada
            perangkat yang diisi manual untuk mengisi halaman.{' '}
            <Link href="/katalog">Lihat seluruh katalog</Link> sementara itu.
          </p>
        ) : (
          <ul className={styles.grid}>
            {devices.map((device) => (
              <li key={device.slug}>
                <Link
                  href={`/perangkat/${device.slug}`}
                  className={styles.card}
                  aria-label={`${deviceFullName({
                    brandName: device.brand.name,
                    model: device.model,
                    canonicalName: device.canonicalName,
                  })} — ${device.year}`}
                >
                  {device.imageUrl ? (
                    <img
                      className={styles.thumb}
                      src={device.imageUrl}
                      alt=""
                      width={56}
                      height={56}
                      loading="lazy"
                    />
                  ) : (
                    <span className={styles.thumbFallback} aria-hidden="true">
                      {deviceModelName({
                        brandName: device.brand.name,
                        model: device.model,
                        canonicalName: device.canonicalName,
                      }).charAt(0)}
                    </span>
                  )}
                  <span className={styles.cardBody}>
                    <span className={styles.cardBrand}>{device.brand.name}</span>
                    <span className={styles.cardName}>
                      {deviceModelName({
                        brandName: device.brand.name,
                        model: device.model,
                        canonicalName: device.canonicalName,
                      })}
                    </span>
                    <span className={styles.cardSpecs}>
                      {specLine(device) || `${device.year}`}
                    </span>
                    {device.chipset && (
                      <span className={styles.cardSpecs}>{device.chipset}</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {/* -------------------------------- faq ------------------------------ */}
        <section className={styles.faq} aria-label="Pertanyaan umum">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Pertanyaan umum</h2>
          </div>
          <div className={styles.faqList}>
            {facet.faq.map((item) => (
              <details key={item.question} className={styles.faqItem}>
                <summary>{item.question}</summary>
                <p className={styles.faqAnswer}>{item.answer(ctx)}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ------------------------------ related ---------------------------- */}
        {related.length > 0 && (
          <section className={styles.related} aria-label="Panduan terkait">
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>Panduan lain</h2>
            </div>
            <ul className={styles.relatedList}>
              {related.map((other) => {
                const count = allDevices.filter(other.match).length;
                return (
                  <li key={other.slug}>
                    <Link href={`/hp/${other.slug}`} className={styles.relatedLink}>
                      {other.heading}
                      <span className={styles.relatedCount}>{count}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <footer className={styles.footer}>
          <span>
            Data berasal dari database SmartSpec dan diperbarui otomatis.
          </span>
          <Link href="/hp" className={styles.footerLink}>
            Semua panduan →
          </Link>
        </footer>
      </div>
    </div>
  );
}
