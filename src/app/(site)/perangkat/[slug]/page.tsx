import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import styles from './page.module.css';
import { prisma } from '@/lib/prisma';
import { formatStorage, statusLabel, storageSlotLabel } from '@/lib/utils';
import { buildSpecCategories } from '@/lib/specs';
import {
  SPEC_CATEGORY_ICONS,
  SPEC_ROW_ICONS,
  CompareIcon,
} from '@/components/icons';
import { brandLogoUrl } from '@/lib/brand-logo';
import { absoluteUrl } from '@/lib/site-url';
import { getPairsForDevice } from '@/lib/compare-data';
import { statusBadgeClass } from './status';
import DeviceGallery from './DeviceGallery';
import FavoriteButton from './FavoriteButton';

export const revalidate = 3600;

export async function generateStaticParams() {
  const devices = await prisma.device.findMany({
    where: { visibility: 'published' },
    select: { slug: true },
  });
  return devices.map((device) => ({ slug: device.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const device = await prisma.device.findUnique({
    where: { slug },
    include: { brand: true },
  });

  if (!device || device.visibility !== 'published') return {};

  const detail = [
    device.displaySize != null ? `${device.displaySize}" ${device.displayType ?? ''}`.trim() : null,
    device.ram != null ? `${device.ram} GB RAM` : null,
    device.storage != null ? `${device.storage} GB storage` : null,
    device.batteryCapacity != null ? `${device.batteryCapacity} mAh` : null,
  ].filter(Boolean).join(', ');
  const description = `${device.brand.name} ${device.model}: spesifikasi ${detail || 'lengkap'} — layar, chipset, kamera, baterai, konektivitas, dan bodi.`;

  return {
    title: `${device.brand.name} ${device.model}`,
    description,
    alternates: { canonical: `/perangkat/${device.slug}` },
    openGraph: {
      type: 'article',
      title: `${device.brand.name} ${device.model} — SmartSpec`,
      description,
      url: absoluteUrl(`/perangkat/${device.slug}`),
      // `images` sengaja TIDAK diisi di sini. Kalau diisi, nilai ini menimpa
      // `opengraph-image.tsx` di folder yang sama — akibatnya device tanpa
      // `imageUrl` tidak punya OG image sama sekali, dan device yang punya
      // memakai foto produk berukuran sembarang (bukan 1200x630).
      // Konvensi file-based Next selalu menghasilkan kartu 1200x630 berisi
      // nama, merek, dan tiga spec utama.
    },
  };
}

function mainCamera(spec: string | null): string | null {
  if (!spec) return null;
  const m = spec.match(/(\d+(?:\.\d+)?)\s*MP/);
  return m ? `${m[1]} MP` : null;
}

export default async function DeviceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const device = await prisma.device.findUnique({
    where: { slug },
    include: { brand: true },
  });

  // Hanya device `published` yang punya halaman publik. `archived` (data
  // pra-smartphone) dan `draft` (varian duplikat) → 404, bukan redirect,
  // supaya crawler menghapusnya dari indeks alih-alih mengikuti rantai
  // pengalihan. Baris draft tetap tersimpan untuk kebutuhan Fase 1
  // (pemilih kapasitas storage pada halaman induk).
  if (!device || device.visibility !== 'published') notFound();

  const categories = buildSpecCategories(device);
  const badge = statusBadgeClass(device.status);

  // Gallery: pakai images hasil scraping; fallback ke imageUrl tunggal bila
  // perangkat lama belum punya gallery tersimpan.
  const galleryImages =
    device.images.length > 0
      ? device.images
      : device.imageUrl
        ? [device.imageUrl]
        : [];

  // Perangkat lain dari merek yang sama.
  const sameBrand = await prisma.device.findMany({
    where: {
      brandId: device.brandId,
      NOT: { id: device.id },
      visibility: 'published',
    },
    take: 4,
    include: { brand: true },
    orderBy: { year: 'desc' },
  });

  // Halaman perbandingan statis yang memuat perangkat ini — internal link
  // dua arah antara detail dan perbandingan, bukan hanya dari detail ke alat.
  const comparePairs = await getPairsForDevice(device.slug, 4);

  const quickSpecs: {
    icon: keyof typeof SPEC_CATEGORY_ICONS;
    label: string;
    value: string;
    sub?: string;
  }[] = [
    {
      icon: 'Display',
      label: 'Layar',
      value:
        device.displaySize != null
          ? `${device.displaySize}" ${device.displayType ?? ''}`.trim()
          : '—',
      sub: device.displayResolution ?? '',
    },
    {
      icon: 'Platform',
      label: 'Chipset',
      value: device.chipset ?? '—',
      sub: device.os ?? '',
    },
    {
      icon: 'Memory',
      label: 'Memori',
      value:
        device.ram != null || device.storage != null
          ? `${device.ram ?? '—'} GB / ${formatStorage(device.storage) ?? '—'}`
          : '—',
      sub: storageSlotLabel(device.cardSlot, device.storageExpandable),
    },
    {
      icon: 'Camera',
      label: 'Kamera',
      value: mainCamera(device.rearCamera) ?? '—',
      sub: device.frontCamera ? `Depan ${device.frontCamera}` : '',
    },
    {
      icon: 'Battery',
      label: 'Baterai',
      value:
        device.batteryCapacity != null
          ? `${device.batteryCapacity} mAh`
          : '—',
      sub: device.charging ?? '',
    },
    {
      icon: 'Body',
      label: 'Bodi',
      value: device.weight != null ? `${device.weight} g` : '—',
      sub: device.dimensions ?? '',
    },
  ];

  // JSON-LD memakai data nyata dari database. `offers` sengaja TIDAK
  // disertakan: SmartSpec belum punya field harga, dan harga karangan adalah
  // pelanggaran structured data yang bisa memicu manual action dari Google.
  //
  // `additionalProperty` diisi hanya dari field yang benar-benar ada nilainya,
  // sehingga tidak ada properti kosong yang membingungkan validator.
  const specProps: { name: string; value: string }[] = [];
  if (device.displaySize != null) {
    specProps.push({
      name: 'Layar',
      value: `${device.displaySize}"${device.displayType ? ` ${device.displayType}` : ''}`,
    });
  }
  if (device.chipset) specProps.push({ name: 'Chipset', value: device.chipset });
  if (device.ram != null) specProps.push({ name: 'RAM', value: `${device.ram} GB` });
  if (device.storage != null) specProps.push({ name: 'Storage', value: `${device.storage} GB` });
  if (device.batteryCapacity != null) specProps.push({ name: 'Baterai', value: `${device.batteryCapacity} mAh` });
  if (device.rearCamera) specProps.push({ name: 'Kamera belakang', value: device.rearCamera });

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: `${device.brand.name} ${device.model}`,
    brand: { '@type': 'Brand', name: device.brand.name },
    description: `${device.brand.name} ${device.model} (${device.year}) — spesifikasi lengkap: layar, chipset, kamera, baterai, dan konektivitas.`,
    // URL absolut wajib: Google tidak me-resolve path relatif di dalam JSON-LD,
    // sehingga `/uploads/x.webp` diabaikan dan `image` dianggap tidak ada.
    ...(device.imageUrl ? { image: [absoluteUrl(device.imageUrl)] } : {}),
    ...(specProps.length > 0
      ? {
          additionalProperty: specProps.map((p) => ({
            '@type': 'PropertyValue',
            name: p.name,
            value: p.value,
          })),
        }
      : {}),
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Beranda', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Katalog', item: absoluteUrl('/katalog') },
      {
        '@type': 'ListItem',
        position: 3,
        name: device.brand.name,
        item: absoluteUrl(`/katalog?brand=${device.brand.slug}`),
      },
      {
        '@type': 'ListItem',
        position: 4,
        name: device.model,
        item: absoluteUrl(`/perangkat/${device.slug}`),
      },
    ],
  };

  return (
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <ol>
            <li>
              <Link href="/">Beranda</Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/katalog">Katalog</Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href={`/katalog?brand=${device.brand.slug}`}>
                {device.brand.name}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">{device.model}</li>
          </ol>
        </nav>

        {/* ---------------------------- hero ---------------------------- */}
        <header className={styles.hero}>
          <div className={styles.gallery}>
            <DeviceGallery
              images={galleryImages}
              alt={`${device.brand.name} ${device.model}`}
              fallbackLetter={device.brand.name.charAt(0)}
            />
            <ul className={styles.badges}>
              <li className={`${styles.badge} ${styles[badge]}`}>
                {statusLabel(device.status)}
              </li>
              <li className={styles.badgeNeutral}>{device.year}</li>
              {device.has5g && <li className={styles.badgeFlag}>5G</li>}
              {device.nfc && <li className={styles.badgeFlag}>NFC</li>}
            </ul>
          </div>

          <div className={styles.heroBody}>
            <Link
              href={`/katalog?brand=${device.brand.slug}`}
              className={styles.brandLink}
            >
              {brandLogoUrl(device.brand.slug) ? (
                <span
                  className={styles.brandLogo}
                  style={{
                    WebkitMaskImage: `url("${brandLogoUrl(device.brand.slug)}")`,
                    maskImage: `url("${brandLogoUrl(device.brand.slug)}")`,
                  }}
                  aria-hidden="true"
                />
              ) : (
                <span className={styles.brandInitial} aria-hidden="true">
                  {device.brand.name.charAt(0)}
                </span>
              )}
              {device.brand.name}
            </Link>
            <h1 className={styles.title}>{device.model}</h1>

            {device.colors && (
              <p className={styles.colors}>{device.colors}</p>
            )}

            <div className={styles.actions}>
              <Link
                href={`/banding?slug=${device.slug}`}
                className={styles.primaryBtn}
              >
                <CompareIcon size={15} className={styles.btnIcon} />
                Bandingkan perangkat ini
              </Link>
              <Link
                href={`/katalog?brand=${device.brand.slug}`}
                className={styles.ghostBtn}
              >
                Semua {device.brand.name}
              </Link>
              <FavoriteButton slug={device.slug} />
            </div>

            <dl className={styles.quickSpecs}>
              {quickSpecs.map((s) => {
                const SpecIcon = SPEC_CATEGORY_ICONS[s.icon];
                return (
                  <div key={s.label} className={styles.quickSpec}>
                    <dt>
                      <SpecIcon size={13} className={styles.specIcon} />
                      {s.label}
                    </dt>
                    <dd>{s.value}</dd>
                    {s.sub ? <p className={styles.quickSub}>{s.sub}</p> : null}
                  </div>
                );
              })}
            </dl>
          </div>
        </header>

        {/* ---------------------------- sections ---------------------------- */}
        <div className={styles.body}>
          <div className={styles.specs}>
            {categories.map((cat) => {
              const CatIcon = SPEC_CATEGORY_ICONS[cat.key];
              return (
                <section key={cat.key} className={styles.section} id={cat.key}>
                  <h2 className={styles.sectionTitle}>
                    <CatIcon size={15} className={styles.sectionIcon} />
                    {cat.title}
                  </h2>
                  <dl className={styles.table}>
                    {cat.rows.map((r) => {
                      const RowIcon = SPEC_ROW_ICONS[r.label];
                      return (
                        <div key={r.label} className={styles.row}>
                          <dt>
                            {RowIcon ? (
                              <RowIcon size={12} className={styles.rowIcon} />
                            ) : null}
                            {r.label}
                          </dt>
                          <dd>{r.value}</dd>
                        </div>
                      );
                    })}
                  </dl>
                </section>
              );
            })}
          </div>

          <aside className={styles.aside} aria-label="Navigasi spesifikasi">
            <div className={styles.asideCard}>
              <p className={styles.asideTitle}>Kategori</p>
              <ul className={styles.asideList}>
                {categories.map((cat) => {
                  const CatIcon = SPEC_CATEGORY_ICONS[cat.key];
                  return (
                    <li key={cat.key}>
                      <a href={`#${cat.key}`}>
                        <CatIcon size={14} className={styles.asideIcon} />
                        {cat.title}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className={styles.asideCard}>
              <p className={styles.asideTitle}>Ringkasan cepat</p>
              <ul className={styles.asideFacts}>
                <li>
                  <span>Rilis</span>
                  <strong>{device.year}</strong>
                </li>
                <li>
                  <span>Status</span>
                  <strong>{statusLabel(device.status)}</strong>
                </li>
                <li>
                  <span>5G</span>
                  <strong>{device.has5g ? 'Ya' : 'Tidak'}</strong>
                </li>
                <li>
                  <span>NFC</span>
                  <strong>{device.nfc ? 'Ya' : 'Tidak'}</strong>
                </li>
              </ul>
            </div>
          </aside>
        </div>

        {/* ---------------------------- related ---------------------------- */}
        {(comparePairs.length > 0 || sameBrand.length > 0) && (
          <section className={styles.related}>
            {comparePairs.length > 0 && (
              <div className={styles.relatedBlock}>
                <div className={styles.relatedHead}>
                  <h2 className={styles.relatedTitle}>Bandingkan dengan</h2>
                  <Link href="/banding">Alat perbandingan</Link>
                </div>
                <ul className={styles.relatedGrid}>
                  {comparePairs.map((pair) => {
                    // Tampilkan perangkat LAIN sebagai nama tautan — pengunjung
                    // sudah tahu sedang melihat perangkat apa.
                    const other = pair.a.slug === device.slug ? pair.b : pair.a;
                    return (
                      <li key={pair.slug}>
                        <Link
                          href={`/banding/${pair.slug}`}
                          className={styles.relatedCard}
                        >
                          <span className={styles.relatedBrand}>
                            {other.brand.name}
                          </span>
                          <span className={styles.relatedModel}>{other.model}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {sameBrand.length > 0 && (
              <div className={styles.relatedBlock}>
                <div className={styles.relatedHead}>
                  <h2 className={styles.relatedTitle}>
                    Perangkat {device.brand.name} lainnya
                  </h2>
                  <Link href={`/katalog?brand=${device.brand.slug}`}>
                    Lihat semua
                  </Link>
                </div>
                <ul className={styles.relatedGrid}>
                  {sameBrand.map((d) => (
                    <li key={d.id}>
                      <Link
                        href={`/perangkat/${d.slug}`}
                        className={styles.relatedCard}
                      >
                        <span className={styles.relatedBrand}>
                          {d.brand.name}
                        </span>
                        <span className={styles.relatedModel}>{d.model}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
