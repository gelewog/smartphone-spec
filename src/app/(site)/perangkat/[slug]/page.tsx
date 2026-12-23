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
import { statusBadgeClass } from './status';
import DeviceGallery from './DeviceGallery';
import FavoriteButton from './FavoriteButton';

export const dynamic = 'force-dynamic';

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

  return (
    <div className={styles.page}>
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
        {(sameBrand.length > 0) && (
          <section className={styles.related}>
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
