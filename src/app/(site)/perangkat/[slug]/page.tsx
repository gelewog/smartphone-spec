import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import styles from './page.module.css';
import { prisma } from '@/lib/prisma';
import { formatStorage, statusLabel, storageSlotLabel } from '@/lib/utils';
import { buildSpecCategories } from '@/lib/specs';
import {
  SPEC_CATEGORY_ICONS,
  SPEC_ROW_ICONS,
  FEATURE_ICONS,
  CompareIcon,
} from '@/components/icons';
import { brandLogoUrl } from '@/lib/brand-logo';
import { absoluteUrl } from '@/lib/site-url';
import { getPairsForDevice } from '@/lib/compare-data';
import { deviceFullName, deviceModelName, deviceSkuLabel } from '@/lib/device-name';
import {
  PRICE_STALE_DAYS,
  formatIdrRange,
  formatRefPrice,
  offerPrice,
  priceFreshness,
} from '@/lib/price';
import { resolvePublicPrice } from '@/lib/market-price';
import { statusBadgeClass } from './status';
import DeviceGallery from './DeviceGallery';
import FavoriteButton from './FavoriteButton';
import ViewTracker from './ViewTracker';
import VariantTabs from './VariantTabs';
import FeatureIcon from '@/components/FeatureIcon';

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

  // Slug lama (pernah terbit, lalu dinormalkan saat penggabungan varian) →
  // redirect permanen ke slug sekarang, supaya tautan lama tidak jadi 404.
  if (!device) {
    const moved = await prisma.device.findFirst({
      where: { slugHistory: { has: slug } },
      select: { slug: true, visibility: true, variantOf: { select: { slug: true, visibility: true } } },
    });
    if (moved?.visibility === 'draft' && moved.variantOf?.visibility === 'published') {
      permanentRedirect(`/perangkat/${moved.variantOf.slug}`);
    }
    if (moved && moved.visibility === 'published') {
      permanentRedirect(`/perangkat/${moved.slug}`);
    }
    notFound();
  }

  // Perangkat `draft` adalah varian dari halaman induk (wilayah × storage).
  // URL-nya dulu pernah terbit, jadi diarahkan permanen ke halaman induk —
  // bukan 404 — supaya tautan lama dan hasil indeks tidak hilang.
  if (device.visibility === 'archived') notFound();
  if (device.visibility === 'draft') {
    const parent = device.variantOfId
      ? await prisma.device.findUnique({
          where: { id: device.variantOfId },
          select: { slug: true, visibility: true },
        })
      : null;
    if (parent && parent.visibility === 'published') {
      permanentRedirect(`/perangkat/${parent.slug}`);
    }
    notFound();
  }

  const fullName = deviceFullName({
    brandName: device.brand.name,
    model: device.model,
    canonicalName: device.canonicalName,
  });

  const detail = [
    device.displaySize != null ? `${device.displaySize}" ${device.displayType ?? ''}`.trim() : null,
    device.ram != null ? `${device.ram} GB RAM` : null,
    device.storage != null ? `${device.storage} GB storage` : null,
    device.batteryCapacity != null ? `${device.batteryCapacity} mAh` : null,
  ].filter(Boolean).join(', ');
  const description = `${fullName}: spesifikasi ${detail || 'lengkap'} — layar, chipset, kamera, baterai, konektivitas, dan bodi.`;

  return {
    title: fullName,
    description,
    alternates: { canonical: `/perangkat/${device.slug}` },
    openGraph: {
      type: 'article',
      title: `${fullName} — SmartSpec`,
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

  // Slug lama (pernah terbit, lalu dinormalkan saat penggabungan varian) →
  // redirect permanen ke slug sekarang, supaya tautan lama tidak jadi 404.
  if (!device) {
    const moved = await prisma.device.findFirst({
      where: { slugHistory: { has: slug } },
      select: { slug: true, visibility: true, variantOf: { select: { slug: true, visibility: true } } },
    });
    if (moved?.visibility === 'draft' && moved.variantOf?.visibility === 'published') {
      permanentRedirect(`/perangkat/${moved.variantOf.slug}`);
    }
    if (moved && moved.visibility === 'published') {
      permanentRedirect(`/perangkat/${moved.slug}`);
    }
    notFound();
  }

  // Hanya device `published` yang punya halaman publik.
  // - `archived` (data pra-smartphone) → 404.
  // - `draft` (varian wilayah × storage) → redirect ke halaman INDUK, karena
  //   URL-nya pernah terbit dan variannya kini dipilih di halaman induk.
  if (device.visibility === 'archived') notFound();
  if (device.visibility === 'draft') {
    const parent = device.variantOfId
      ? await prisma.device.findUnique({
          where: { id: device.variantOfId },
          select: { slug: true, visibility: true },
        })
      : null;
    if (parent && parent.visibility === 'published') {
      permanentRedirect(`/perangkat/${parent.slug}`);
    }
    notFound();
  }

  const displayName = deviceModelName({
    brandName: device.brand.name,
    model: device.model,
    canonicalName: device.canonicalName,
  });
  const fullName = deviceFullName({
    brandName: device.brand.name,
    model: device.model,
    canonicalName: device.canonicalName,
  });

  /**
   * Pembeda SKU (wilayah · storage · kode model pabrik). Beberapa baris bisa
   * berbagi satu nama kanonik — jadi label ini yang menjelaskan kenapa
   * "Redmi A7 Pro 4G" punya lebih dari satu halaman.
   */
  const skuLabel = deviceSkuLabel({
    model: device.model,
    variantNames: device.variantNames,
    storage: device.storage,
  });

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

  /*
   * Blok harga untuk hero.
   *
   * Prioritas (lihat `resolvePublicPrice`): harga MANUAL admin dulu, baru
   * estimasi pasar bila manual tidak ada / basi. Harga acuan rilis PhoneDB
   * ditampilkan terpisah sebagai "Acuan" — ia fakta historis RRP luar negeri,
   * bukan harga yang bisa dibeli di Indonesia.
   *
   * - Ada harga → nominal + kesegaran (+ label estimasi bila dari median).
   * - Tidak ada → tampil "Harga belum tersedia". Sengaja tidak pernah Rp 0 dan
   *   tidak pernah dikirim sebagai `offers` ke JSON-LD.
   */
  const publicPrice = resolvePublicPrice(device);
  const priceText = publicPrice
    ? formatIdrRange(publicPrice.amount, publicPrice.max)
    : null;
  const priceFresh = priceFreshness(publicPrice?.updatedAt ?? null);
  const refPrice = formatRefPrice(
    device.releasePriceAmount,
    device.releasePriceCurrency,
  );

  // JSON-LD memakai data nyata dari database.
  //
  // `offers` hanya disertakan lewat `offerPrice()`: harga harus ADA (> 0) DAN
  // `priceUpdatedAt` belum lewat 30 hari. Harga kosong/0 di structured data
  // adalah pelanggaran yang bisa memicu manual action dari Google, dan harga
  // basi adalah klaim palsu. Tanpa `offers`, halaman tetap jujur menampilkan
  // "Harga belum tersedia" sebagai teks biasa.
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

  const offer = offerPrice(device);
  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: fullName,
    brand: { '@type': 'Brand', name: device.brand.name },
    description: `${fullName} (${device.year}) — spesifikasi lengkap: layar, chipset, kamera, baterai, dan konektivitas.`,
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
    ...(offer
      ? {
          offers: {
            '@type': 'Offer',
            priceCurrency: 'IDR',
            price: offer.price,
            // `priceValidUntil` = tanggal verifikasi + 30 hari, sama dengan
            // ambang basi yang dipakai UI — klaim structured data dan klaim
            // halaman tidak pernah berbeda.
            priceValidUntil: new Date(
              new Date(device.priceUpdatedAt as Date).getTime() +
                PRICE_STALE_DAYS * 86_400_000,
            )
              .toISOString()
              .slice(0, 10),
            availability: 'https://schema.org/InStock',
            url: absoluteUrl(`/perangkat/${device.slug}`),
          },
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
        name: displayName,
        item: absoluteUrl(`/perangkat/${device.slug}`),
      },
    ],
  };

  // Halaman perangkat ini bisa jadi INDUK dari beberapa varian (wilayah ×
  // storage) yang berstatus `draft`. Varian tidak punya URL publik sendiri,
  // jadi datanya dimuat di sini dan ditampilkan lewat pemilih varian.
  const variantRows = await prisma.device.findMany({
    where: { variantOfId: device.id },
    include: { brand: true },
    orderBy: [{ storage: 'asc' }, { slug: 'asc' }],
  });

  // Blok spesifikasi — satu sumber untuk halaman biasa maupun tiap panel varian
  // (`buildSpecCategories` dipanggil untuk perangkat yang benar-benar dirender).
  //
  // `idPrefix` wajib untuk panel varian: semua panel ada di DOM sekaligus
  // (yang non-aktif hanya `hidden`), jadi tanpa prefix setiap panel akan punya
  // `id="display"` yang sama dan anchor kategori menunjuk section yang salah.
  const specBlocks = (cats: typeof categories, idPrefix = '') => (
    <>
      {cats.map((cat) => {
        const CatIcon = SPEC_CATEGORY_ICONS[cat.key];
        return (
          <section
            key={cat.key}
            className={styles.section}
            id={idPrefix ? `${idPrefix}-${cat.key}` : cat.key}
          >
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
    </>
  );

  const variantTabs =
    variantRows.length > 0
      ? [
          {
            slug: device.slug,
            label: skuLabel ?? 'Standar',
            code: null,
            content: specBlocks(categories, `v-${device.slug}`),
          },
          ...variantRows.map((v) => ({
            slug: v.slug,
            label:
              deviceSkuLabel({
                model: v.model,
                variantNames: v.variantNames,
                storage: v.storage,
              }) ?? `${v.storage ?? '?'} GB`,
            code: null,
            content: specBlocks(buildSpecCategories(v), `v-${v.slug}`),
          })),
        ]
      : [];

  /**
   * Prefix anchor untuk daftar "Kategori" di sidebar. Saat ada pemilih varian,
   * tiap panel punya id sendiri (`v-<slug>-display`), jadi anchor sidebar harus
   * menunjuk panel yang sedang aktif — prefix-nya slug induk.
   */
  const anchorPrefix = variantTabs.length > 0 ? `v-${device.slug}-` : '';

  return (
    <div className={styles.page}>
      {/*
        Pencatat popularitas (Fase 1 §5.1). Ditaruh di paling atas supaya
        ter-mount sebelum pembaca sempat menavigasi pergi, dan sengaja tidak
        dirender untuk halaman yang di-redirect (draft/archived sudah keluar
        lewat `notFound()`/`permanentRedirect()` di atas).
      */}
      <ViewTracker slug={device.slug} />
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
            <li aria-current="page">{displayName}</li>
          </ol>
        </nav>

        {/* ---------------------------- hero ---------------------------- */}
        <header className={styles.hero}>
          <div className={styles.gallery}>
            <DeviceGallery
              images={galleryImages}
              alt={fullName}
              fallbackLetter={device.brand.name.charAt(0)}
            />
            <ul className={styles.badges}>
              <li className={`${styles.badge} ${styles[badge]}`}>
                {statusLabel(device.status)}
              </li>
              <li className={styles.badgeNeutral}>{device.year}</li>
              {device.views > 0 && (
                <li className={styles.badgeViews}>{device.views} kali dilihat</li>
              )}
              {device.ratingCount && device.ratingAvg != null && (
                <li className={styles.badgeRating}>
                  {device.ratingAvg.toFixed(1)} ({device.ratingCount} ulasan)
                </li>
              )}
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
            <h1 className={styles.title}>{displayName}</h1>

            {/*
              Blok harga.
              - Ada harga → nominal + kesegaran + acuan mata uang asli.
              - Belum ada  → teks "Harga belum tersedia". Tidak pernah Rp 0.
            */}
            {priceText ? (
              <p className={styles.price}>
                <span className={styles.priceValue}>{priceText}</span>
                <span
                  className={
                    priceFresh.stale ? styles.priceStale : styles.priceFresh
                  }
                >
                  {priceFresh.label}
                </span>
                {publicPrice?.isEstimate && (
                  <span className={styles.priceRef}>
                    Estimasi pasar dari median listing marketplace
                  </span>
                )}
                {refPrice && (
                  <span className={styles.priceRef}>Acuan {refPrice}</span>
                )}
              </p>
            ) : (
              <p className={styles.priceMissing}>Harga belum tersedia</p>
            )}

            {/*
              Chip pembeda di bawah judul.
              - Perangkat tanpa varian: label SKU tunggal (wilayah · storage ·
                kode model) — menjelaskan apa yang membedakannya dari saudara
                regionalnya.
              - Perangkat INDUK: jumlah varian + rentang storage, karena satu
                halaman ini mewakili seluruh varian (dipilih di pemilih varian).
            */}
            {variantRows.length > 0 ? (
              (() => {
                const storageSet = [
                  ...new Set(
                    [...variantRows.map((v) => v.storage), device.storage].filter(
                      (s): s is number => s != null,
                    ),
                  ),
                ].sort((a, b) => a - b);
                const range =
                  storageSet.length > 1
                    ? ` · ${formatStorage(storageSet[0])} – ${formatStorage(
                        storageSet[storageSet.length - 1],
                      )}`
                    : '';
                return (
                  <p className={styles.sku}>
                    <span className={styles.skuChip}>
                      {variantRows.length + 1} varian{range}
                    </span>
                  </p>
                );
              })()
            ) : (
              skuLabel && (
                <p className={styles.sku}>
                  <span className={styles.skuChip}>{skuLabel}</span>
                </p>
              )
            )}

            {device.colors && (
              <p className={styles.colors}>{device.colors}</p>
            )}

            {device.model.toLowerCase().trim() !==
              displayName.toLowerCase().trim() && (
              <p className={styles.colors}>Model: {device.model}</p>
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
            {variantTabs.length > 0 ? (
              <VariantTabs tabs={variantTabs} initialSlug={device.slug} />
            ) : (
              specBlocks(categories)
            )}
          </div>

          <aside className={styles.aside} aria-label="Navigasi spesifikasi">
            <div className={styles.asideCard}>
              <p className={styles.asideTitle}>Kategori</p>
              <ul className={styles.asideList}>
                {categories.map((cat) => {
                  const CatIcon = SPEC_CATEGORY_ICONS[cat.key];
                  return (
                    <li key={cat.key}>
                      <a href={`#${anchorPrefix}${cat.key}`}>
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
                {priceText && (
                  <li>
                    <span>Harga</span>
                    <strong>{priceText}</strong>
                  </li>
                )}
              </ul>
            </div>

            {Array.isArray(device.features) && device.features.length > 0 && (
              <div className={styles.asideCard}>
                <p className={styles.asideTitle}>Fitur</p>
                <ul className={styles.featureList}>
                  {(device.features as string[]).map((featName) => (
                    <li key={featName} className={styles.featureItem} title={featName}>
                      <FeatureIcon name={featName} size={16} />
                      <span className={styles.featureLabel}>{featName}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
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
                          <span className={styles.relatedModel}>
                            {deviceModelName({
                              brandName: other.brand.name,
                              model: other.model,
                              canonicalName: other.canonicalName,
                            })}
                          </span>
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
                        <span className={styles.relatedModel}>
                          {deviceModelName({
                            brandName: d.brand.name,
                            model: d.model,
                            canonicalName: d.canonicalName,
                          })}
                        </span>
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
