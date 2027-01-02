import type { Metadata } from 'next';
import Link from 'next/link';
import {
  SearchIcon,
  BrandIcon,
  RamIcon,
  StorageIcon,
  DisplayIcon,
  BatteryIcon,
  InfoIcon,
  NetworkIcon,
  CloseIcon,
} from '@/components/icons';
import { prisma } from '@/lib/prisma';
import {
  clampPage,
  floatParam,
  formatStorage,
  intParam,
  statusLabel,
  statusVariants,
} from '@/lib/utils';
import type { Prisma } from '@prisma/client';
import { absoluteUrl } from '@/lib/site-url';
import { buildFuzzyWhere, fuzzySlugQuery } from '@/lib/fuzzy-search';
import { findFuzzySlugs } from '@/lib/fuzzy-search-run';
import { buildSpecFilter, withVariantMatch, FILTER_OPTION_VISIBILITY } from '@/lib/katalog-filter';
import { deviceFullName, deviceModelName, deviceSkuLabel } from '@/lib/device-name';
import {
  PRICE_BUCKETS,
  formatIdrRange,
  isPriceBucketKey,
  priceBucketLabel,
  priceBucketWhere,
  priceFreshness,
} from '@/lib/price';
import { resolvePublicPrice } from '@/lib/market-price';

/**
 * Batas jumlah slug yang diambil dari pencarian trigram di katalog.
 *
 * Katalog memaginasi 24 per halaman, jadi 200 sudah jauh melewati halaman
 * pertama dan kedua. Batas ini mencegah query tanpa hasil masuk akal
 * ("a") mengembalikan seluruh tabel.
 */
const MAX_SEARCH_SLUGS = 200;
import styles from './page.module.css';
import SortSelect from './SortSelect';

export const revalidate = 3600;

const PER_PAGE = 12;

const SORTS: { value: string; label: string }[] = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'oldest', label: 'Terlama' },
  { value: 'name_asc', label: 'Nama (A–Z)' },
  { value: 'termurah', label: 'Harga terendah' },
  { value: 'termahal', label: 'Harga tertinggi' },
];

/**
 * Sort berbasis harga butuh `nulls: 'last'` eksplisit di `orderBy` (lihat
 * `<CatalogPage/>`): SQL menaruh NULL paling awal pada `asc`, sehingga tanpa
 * itu "harga terendah" akan dipenuhi perangkat yang harganya belum diketahui.
 */

// Opsi RAM/storage diturunkan dari data nyata di database (lihat `ramOptions`
// dan `storageOptions` di komponen), supaya filter tidak pernah menawarkan
// nilai yang tidak akan pernah cocok.

interface SearchParams {
  q?: string;
  brand?: string;
  status?: string;
  sort?: string;
  page?: string;
  ram?: string;
  storage?: string;
  screenMin?: string;
  screenMax?: string;
  batteryMin?: string;
  has5g?: string;
  hasNfc?: string;
  /** Ember harga: `lt2` | `2to4` | `4to7` | `gt7`. */
  price?: string;
}

function boolParam(raw: string | string[] | undefined): boolean {
  return raw === '1' || raw === 'true';
}

function buildQuery(
  sp: SearchParams,
  page = 1,
  overrides: Record<string, string> = {},
): string {
  const params = new URLSearchParams();
  const merged: Record<string, string | undefined> = { ...sp };
  delete merged.page;
  for (const [key, value] of Object.entries(merged)) {
    if (value != null && value !== '') params.set(key, String(value));
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value != null && value !== '') params.set(key, value);
    else params.delete(key);
  }
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return qs ? `/katalog?${qs}` : '/katalog';
}

function activeChips(sp: SearchParams, brandName: string) {
  const chips: { key: string; label: string; href: string }[] = [];
  if (sp.q?.trim()) {
    chips.push({
      key: 'q',
      label: `"${sp.q.trim()}"`,
      href: buildQuery(sp, 1, { q: '' }),
    });
  }
  if (sp.brand && brandName) {
    chips.push({
      key: 'brand',
      label: brandName,
      href: buildQuery(sp, 1, { brand: '' }),
    });
  }
  if (intParam(sp.ram) != null) {
    chips.push({
      key: 'ram',
      label: `RAM ${intParam(sp.ram)} GB`,
      href: buildQuery(sp, 1, { ram: '' }),
    });
  }
  if (intParam(sp.storage) != null) {
    chips.push({
      key: 'storage',
      label: formatStorage(intParam(sp.storage)) ?? '',
      href: buildQuery(sp, 1, { storage: '' }),
    });
  }
  if (floatParam(sp.screenMin) != null) {
    chips.push({
      key: 'screenMin',
      label: `Layar ≥ ${floatParam(sp.screenMin)}"`,
      href: buildQuery(sp, 1, { screenMin: '' }),
    });
  }
  if (floatParam(sp.screenMax) != null) {
    chips.push({
      key: 'screenMax',
      label: `Layar ≤ ${floatParam(sp.screenMax)}"`,
      href: buildQuery(sp, 1, { screenMax: '' }),
    });
  }
  if (intParam(sp.batteryMin) != null) {
    chips.push({
      key: 'batteryMin',
      label: `Baterai ≥ ${intParam(sp.batteryMin)} mAh`,
      href: buildQuery(sp, 1, { batteryMin: '' }),
    });
  }
  if (boolParam(sp.has5g)) {
    chips.push({ key: 'has5g', label: '5G', href: buildQuery(sp, 1, { has5g: '' }) });
  }
  if (boolParam(sp.hasNfc)) {
    chips.push({ key: 'hasNfc', label: 'NFC', href: buildQuery(sp, 1, { hasNfc: '' }) });
  }
  if (sp.status) {
    chips.push({
      key: 'status',
      label: statusLabel(sp.status),
      href: buildQuery(sp, 1, { status: '' }),
    });
  }
  if (isPriceBucketKey(sp.price)) {
    chips.push({
      key: 'price',
      label: `Harga ${priceBucketLabel(sp.price)}`,
      href: buildQuery(sp, 1, { price: '' }),
    });
  }
  return chips;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const page = Math.max(1, intParam(sp.page) ?? 1);
  const hasFilters = Object.entries(sp).some(
    ([key, value]) => key !== 'page' && value != null && value !== '',
  );
  // Faceted URLs are useful for navigation but are not canonical landing pages.
  // Pagination without filters keeps its own canonical so crawlers can discover
  // the complete catalog without creating duplicate filter variants.
  const canonical = hasFilters ? '/katalog' : page > 1 ? `/katalog?page=${page}` : '/katalog';
  const robots = hasFilters ? { index: false, follow: true } : undefined;

  return {
    title: page > 1 ? `Katalog smartphone — halaman ${page}` : 'Katalog smartphone',
    description:
      'Jelajahi dan filter spesifikasi smartphone berdasarkan RAM, storage, layar, baterai, 5G, dan NFC.',
    alternates: { canonical },
    robots,
  };
}

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? '';
  const brand = sp.brand?.trim() ?? '';
  const status = sp.status?.trim() ?? '';
  const sort = sp.sort?.trim() ?? 'newest';

  const ram = intParam(sp.ram);
  const storage = intParam(sp.storage);
  const screenMin = floatParam(sp.screenMin);
  const screenMax = floatParam(sp.screenMax);
  const batteryMin = intParam(sp.batteryMin);
  const has5g = boolParam(sp.has5g);
  const hasNfc = boolParam(sp.hasNfc);
  const priceBucket = isPriceBucketKey(sp.price) ? sp.price : null;

  // Hanya perangkat published yang boleh muncul di katalog. Filter ini masuk
  // ke `where` dasar sehingga otomatis berlaku untuk count, paginasi, dan
  // groupBy opsi filter di bawah.
  const where: Prisma.DeviceWhereInput = { visibility: 'published' };
  // Pencarian teks memakai predikat bersama dengan /api/search/suggest
  // (Fase 1 §5.4). Dua tempat, satu definisi: kalau di sini ditulis ulang,
  // autocomplete dan katalog akan mulai menjawab berbeda untuk query yang
  // sama — dan itu tidak akan ketahuan sampai ada yang mengeluh.
  if (q) {
    const fuzzy = buildFuzzyWhere(q);
    // `null` = query terlalu pendek untuk bermakna. Jangan pasang filter
    // sama sekali, jangan pula mengembalikan semua baris seolah cocok.
    if (fuzzy) {
      // Ambil slug yang cocok lewat trigram, lalu serahkan sisanya ke Prisma.
      // `where.OR` saja hanya menangani substring — "xiomi" tidak akan
      // menemukan "Xiaomi" tanpa lapis similarity ini.
      const hits = await findFuzzySlugs(
        fuzzySlugQuery(q, MAX_SEARCH_SLUGS),
      );
      const slugs = hits.map((hit) => hit.slug);
      // Gabungkan: slug hasil trigram ATAU predikat substring. Kalau hasil
      // trigram kosong, tetap pakai predikat substring supaya perilaku lama
      // tidak hilang untuk query yang sangat pendek.
      where.AND = [
        { OR: [{ slug: { in: slugs } }, ...(fuzzy.OR as object[])] },
      ];
    }
  }
  if (brand) where.brand = { slug: brand };
  if (status && statusVariants.includes(status as (typeof statusVariants)[number])) {
    where.status = status;
  }
  /*
   * Filter ember harga menyaring kolom `priceIdr` milik baris induk.
   * Sengaja TIDAK lewat `withVariantMatch`: harga yang kita tampilkan di kartu
   * adalah harga baris published ini, jadi menyaring berdasarkan harga varian
   * draft akan menampilkan kartu yang harganya di luar ember yang dipilih.
   */
  if (priceBucket) {
    const priceWhere = priceBucketWhere(priceBucket);
    if (priceWhere) where.priceIdr = priceWhere;
  }

  /*
   * Filter spesifikasi harus mencocokkan VARIAN juga, bukan hanya baris induk.
   * Penjelasan lengkap + alasan bentuk `OR` ada di `@/lib/katalog-filter`.
   */
  const specFilter = buildSpecFilter({
    ram,
    storage,
    screenMin,
    screenMax,
    batteryMin,
    has5g,
    hasNfc,
  });

  const orderBy: Prisma.DeviceOrderByWithRelationInput =
    sort === 'oldest'
      ? { year: 'asc' }
      : sort === 'name_asc'
        ? { model: 'asc' }
        : sort === 'termurah'
          ? // `nulls: 'last'` wajib: SQL menaruh NULL paling awal pada `asc`,
            // sehingga "harga terendah" akan dipenuhi perangkat yang harganya
            // belum diketahui. Tanpa ini, seluruh halaman pertama sort termurah
            // berisi perangkat tanpa harga.
            { priceIdr: { sort: 'asc', nulls: 'last' } }
          : sort === 'termahal'
            ? { priceIdr: { sort: 'desc', nulls: 'last' } }
            : { year: 'desc' };

  // Filter spesifikasi dipasang setelah semua filter lain supaya predikat
  // varian tidak menimpa `where.AND` hasil pencarian fuzzy.
  const listWhere = withVariantMatch(where, specFilter);

  const total = await prisma.device.count({ where: listWhere });
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const page = clampPage(sp.page, totalPages);

  const [brands, devices, ramGroups, storageGroups] = await Promise.all([
    prisma.brand.findMany({
      where: { devices: { some: { visibility: 'published' } } },
      orderBy: { name: 'asc' },
    }),
    prisma.device.findMany({
      where: listWhere,
      orderBy: [orderBy, { model: 'asc' }],
      // `variants` = baris `draft` yang digabung ke perangkat ini (wilayah ×
      // storage). Satu kartu perangkat mewakili seluruh variannya, jadi angka
      // ini yang diberitahukan di kartu — bukan deretan kartu berjudul sama.
      include: {
        brand: true,
        variants: { select: { storage: true }, orderBy: { storage: 'asc' } },
      },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
    }),
    // Nilai filter diambil dari data nyata agar tidak ada opsi yang mustahil.
    // `draft` ikut dihitung karena varian (wilayah × storage) tersimpan sebagai
    // draft — tanpa itu dropdown tidak menawarkan 128 GB walau perangkatnya ada.
    prisma.device.groupBy({
      by: ['ram'],
      where: { visibility: FILTER_OPTION_VISIBILITY, ram: { not: null } },
    }),
    prisma.device.groupBy({
      by: ['storage'],
      where: { visibility: FILTER_OPTION_VISIBILITY, storage: { not: null } },
    }),
  ]);

  const ramOptions = ramGroups
    .map((g) => g.ram)
    .filter((v): v is number => v != null)
    .sort((a, b) => a - b);
  const storageOptions = storageGroups
    .map((g) => g.storage)
    .filter((v): v is number => v != null)
    .sort((a, b) => a - b);

  // Nilai filter yang sedang aktif tetap ditampilkan walau tidak ada di data,
  // supaya select tidak kehilangan pilihan dan chip tetap konsisten.
  if (ram != null && !ramOptions.includes(ram)) {
    ramOptions.push(ram);
    ramOptions.sort((a, b) => a - b);
  }
  if (storage != null && !storageOptions.includes(storage)) {
    storageOptions.push(storage);
    storageOptions.sort((a, b) => a - b);
  }

  const chips = activeChips(sp, brands.find((b) => b.slug === brand)?.name ?? '');
  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Katalog smartphone SmartSpec',
    numberOfItems: devices.length,
    itemListElement: devices.map((device, index) => ({
      '@type': 'ListItem',
      position: (page - 1) * PER_PAGE + index + 1,
      url: absoluteUrl(`/perangkat/${device.slug}`),
      name: deviceFullName({
        brandName: device.brand.name,
        model: device.model,
        canonicalName: device.canonicalName,
      }),
    })),
  };
  const first = total === 0 ? 0 : (page - 1) * PER_PAGE + 1;
  const last = Math.min(page * PER_PAGE, total);

  return (
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }}
      />
      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <ol>
            <li>
              <Link href="/">Beranda</Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">Katalog</li>
          </ol>
        </nav>

        <header className={styles.head}>
          <div>
            <h1 className={styles.title}>Katalog smartphone</h1>
            <p className={styles.sub}>
              {total} perangkat — saring berdasarkan RAM, storage, layar, baterai,
              dan konektivitas.
            </p>
            <p className={styles.compareLink}>
              <Link href="/banding">
                Bandingkan spesifikasi berdampingan
              </Link>
            </p>
          </div>
        </header>

        <div className={styles.layout}>
          {/* ---------------- filter ---------------- */}
          <aside className={styles.sidebar} aria-label="Filter katalog">
            <form
              id="filters"
              action="/katalog"
              method="get"
              className={styles.filterForm}
              role="search"
            >
              <div className={styles.filterHead}>
                <h2 className={styles.filterTitle}>Filter</h2>
                <Link href="/katalog" className={styles.resetLink}>
                  Reset
                </Link>
              </div>

              <div className={`${styles.group} ${styles.spanFull}`}>
                <label htmlFor="q" className={styles.groupLabel}>
                  <SearchIcon size={13} className={styles.filterIcon} />
                  Cari
                </label>
                <input
                  id="q"
                  name="q"
                  type="search"
                  defaultValue={q}
                  placeholder="Merk atau model…"
                  className={styles.textInput}
                  autoComplete="off"
                />
              </div>

              <div className={`${styles.group} ${styles.spanFull}`}>
                <label htmlFor="brand" className={styles.groupLabel}>
                  <BrandIcon size={13} className={styles.filterIcon} />
                  Merek
                </label>
                <select
                  id="brand"
                  name="brand"
                  defaultValue={brand}
                  className={styles.select}
                >
                  <option value="">Semua merek</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.slug}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.group}>
                <label htmlFor="ram" className={styles.groupLabel}>
                  <RamIcon size={13} className={styles.filterIcon} />
                  RAM
                </label>
                <select
                  id="ram"
                  name="ram"
                  defaultValue={ram != null ? String(ram) : ''}
                  className={styles.select}
                >
                  <option value="">Semua</option>
                  {ramOptions.map((v) => (
                    <option key={v} value={v}>
                      {v} GB
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.group}>
                <label htmlFor="storage" className={styles.groupLabel}>
                  <StorageIcon size={13} className={styles.filterIcon} />
                  Storage
                </label>
                <select
                  id="storage"
                  name="storage"
                  defaultValue={storage != null ? String(storage) : ''}
                  className={styles.select}
                >
                  <option value="">Semua</option>
                  {storageOptions.map((v) => (
                    <option key={v} value={v}>
                      {formatStorage(v)}
                    </option>
                  ))}
                </select>
              </div>

              <div className={`${styles.group} ${styles.spanFull}`}>
                <span className={styles.groupLabel}>
                  <DisplayIcon size={13} className={styles.filterIcon} />
                  Layar (inci)
                </span>
                <div className={styles.range}>
                  <input
                    aria-label="Layar minimum (inci)"
                    name="screenMin"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min={0}
                    defaultValue={screenMin ?? ''}
                    placeholder="Min"
                    className={styles.numInput}
                  />
                  <span aria-hidden="true" className={styles.dash}>
                    –
                  </span>
                  <input
                    aria-label="Layar maksimum (inci)"
                    name="screenMax"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min={0}
                    defaultValue={screenMax ?? ''}
                    placeholder="Maks"
                    className={styles.numInput}
                  />
                </div>
              </div>

              <div className={styles.group}>
                <label htmlFor="batteryMin" className={styles.groupLabel}>
                  <BatteryIcon size={13} className={styles.filterIcon} />
                  Baterai min (mAh)
                </label>
                <input
                  id="batteryMin"
                  name="batteryMin"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={100}
                  defaultValue={batteryMin ?? ''}
                  placeholder="5000"
                  className={styles.numInput}
                />
              </div>

              <div className={styles.group}>
                <label htmlFor="status" className={styles.groupLabel}>
                  <InfoIcon size={13} className={styles.filterIcon} />
                  Status
                </label>
                <select
                  id="status"
                  name="status"
                  defaultValue={status}
                  className={styles.select}
                >
                  <option value="">Semua</option>
                  {statusVariants.map((s) => (
                    <option key={s} value={s}>
                      {statusLabel(s)}
                    </option>
                  ))}
                </select>
              </div>

              <div className={`${styles.group} ${styles.spanFull}`}>
                <span className={styles.groupLabel}>
                  <NetworkIcon size={13} className={styles.filterIcon} />
                  Konektivitas
                </span>
                <div className={styles.checkRow}>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      name="has5g"
                      value="1"
                      defaultChecked={has5g}
                    />
                    5G
                  </label>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      name="hasNfc"
                      value="1"
                      defaultChecked={hasNfc}
                    />
                    NFC
                  </label>
                </div>
              </div>

              <div className={`${styles.group} ${styles.spanFull}`}>
                <label htmlFor="price" className={styles.groupLabel}>
                  <InfoIcon size={13} className={styles.filterIcon} />
                  Harga
                </label>
                <select
                  id="price"
                  name="price"
                  defaultValue={priceBucket ?? ''}
                  className={styles.select}
                >
                  <option value="">Semua harga</option>
                  {PRICE_BUCKETS.map((b) => (
                    <option key={b.key} value={b.key}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className={`${styles.group} ${styles.spanFull}`}>
                <button type="submit" className={styles.applyBtn}>
                  Terapkan filter
                </button>
              </div>
            </form>
          </aside>

          {/* ---------------- results ---------------- */}
          <section className={styles.results}>
            <div className={styles.resultBar}>
              <p className={styles.resultCount}>
                {total === 0 ? (
                  'Tidak ada hasil'
                ) : (
                  <>
                    Menampilkan <strong>{first}</strong>–<strong>{last}</strong> dari{' '}
                    <strong>{total}</strong> perangkat
                  </>
                )}
              </p>
              <SortSelect formId="filters" value={sort} options={SORTS} />
            </div>

            {chips.length > 0 && (
              <ul className={styles.chipRow} aria-label="Filter aktif">
                {chips.map((c) => (
                  <li key={c.key}>
                    <Link href={c.href} className={styles.chip}>
                      {c.label}
                      <CloseIcon size={10} className={styles.chipX} />
                      <span className="sr-only">hapus filter</span>
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href="/katalog" className={styles.clearBtn}>
                    Hapus semua
                  </Link>
                </li>
              </ul>
            )}

            {devices.length === 0 ? (
              <div className={styles.empty} role="status">
                <p className={styles.emptyTitle}>
                  Tidak ada perangkat yang cocok
                </p>
                <p className={styles.emptySub}>
                  Longgarkan filter atau hapus beberapa kriteria.
                </p>
                <Link href="/katalog" className={styles.emptyBtn}>
                  Reset filter
                </Link>
              </div>
            ) : (
              <div className={styles.grid}>
                {devices.map((d) => (
                  <article key={d.id} className={styles.card}>
                    <Link
                      href={`/perangkat/${d.slug}`}
                      className={styles.cardLink}
                    >
                      <div className={styles.media}>
                        {d.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={d.imageUrl}
                            alt={deviceFullName({
                              brandName: d.brand.name,
                              model: d.model,
                              canonicalName: d.canonicalName,
                            })}
                            width={280}
                            height={210}
                            loading="lazy"
                          />
                        ) : (
                          <span className={styles.initial} aria-hidden="true">
                            {d.brand.name.charAt(0)}
                          </span>
                        )}
                        <span className={styles.chipStatus}>
                          {statusLabel(d.status)}
                        </span>
                      </div>

                      <div className={styles.cardBody}>
                        <span className={styles.cardBrand}>{d.brand.name}</span>
                        <h2 className={styles.cardModel}>
                          {deviceModelName({
                            brandName: d.brand.name,
                            model: d.model,
                            canonicalName: d.canonicalName,
                          })}
                        </h2>
                        {(() => {
                          const sku = deviceSkuLabel({
                            model: d.model,
                            variantNames: d.variantNames,
                            storage: d.storage,
                          });
                          // Varian `draft` yang digabung ke kartu ini. Bila ada,
                          // kartu mewakili seluruh varian → tampilkan jumlahnya
                          // (bukan label satu SKU, yang hanya berlaku untuk satu
                          // varian dan justru menyesatkan di halaman induk).
                          const variantTotal = d.variants.length;
                          const storageSet = [
                            ...new Set(
                              [...d.variants.map((v) => v.storage), d.storage].filter(
                                (s): s is number => s != null,
                              ),
                            ),
                          ].sort((a, b) => a - b);
                          const storageRange =
                            storageSet.length > 1
                              ? `${formatStorage(storageSet[0])} – ${formatStorage(
                                  storageSet[storageSet.length - 1],
                                )}`
                              : null;

                          if (variantTotal === 0 && !sku) return null;
                          return (
                            <p className={styles.cardSku}>
                              {variantTotal > 0 ? (
                                <span className={styles.cardVariantCount}>
                                  {variantTotal + 1} varian
                                  {storageRange ? ` · ${storageRange}` : ''}
                                </span>
                              ) : (
                                sku && (
                                  <span className={styles.cardSkuLabel}>{sku}</span>
                                )
                              )}
                            </p>
                          );
                        })()}

                        <ul className={styles.miniSpecs}>
                          <li>
                            <DisplayIcon size={10} className={styles.miniSpecIcon} />
                            {d.displaySize != null ? `${d.displaySize}"` : '—'}
                          </li>
                          <li>
                            <RamIcon size={10} className={styles.miniSpecIcon} />
                            {d.ram != null ? `${d.ram} GB` : '—'}
                          </li>
                          <li>
                            <StorageIcon size={10} className={styles.miniSpecIcon} />
                            {d.storage != null ? (formatStorage(d.storage) ?? '—') : '—'}
                          </li>
                          <li>
                            <BatteryIcon size={10} className={styles.miniSpecIcon} />
                            {d.batteryCapacity != null
                              ? `${d.batteryCapacity} mAh`
                              : '—'}
                          </li>
                        </ul>

                        <div className={styles.flags}>
                          {d.has5g && <span className={styles.flag}>5G</span>}
                          {d.nfc && <span className={styles.flag}>NFC</span>}
                          <span className={styles.year}>{d.year}</span>
                        </div>

                        {/*
                          Badge harga hanya muncul kalau harga Rupiahnya ADA.
                          Perangkat tanpa harga tidak ditampilkan "Rp 0" atau
                          "hubungi kami" — kartu cukup tidak punya baris harga.
                        */}
                        {(() => {
                          // Prioritas sama dengan halaman detail: harga manual
                          // admin dulu, baru estimasi pasar (lihat
                          // `resolvePublicPrice`).
                          const resolved = resolvePublicPrice(d);
                          const priceText = resolved
                            ? formatIdrRange(resolved.amount, resolved.max)
                            : null;
                          if (!priceText) return null;
                          const fresh = priceFreshness(resolved?.updatedAt ?? null);
                          return (
                            <p className={styles.cardPrice}>
                              <span className={styles.cardPriceValue}>
                                {priceText}
                              </span>
                              <span
                                className={
                                  fresh.stale
                                    ? styles.cardPriceStale
                                    : styles.cardPriceFresh
                                }
                              >
                                {resolved?.isEstimate
                                  ? 'estimasi pasar'
                                  : fresh.stale
                                    ? 'harga perlu dicek'
                                    : fresh.label.replace('Diperbarui ', '')}
                              </span>
                            </p>
                          );
                        })()}
                      </div>
                    </Link>
                  </article>
                ))}
              </div>
            )}

            {total > 0 && (
              <nav className={styles.pagination} aria-label="Paginasi katalog">
                <p className={styles.pageInfo}>
                  Halaman {page} dari {totalPages}
                </p>
                <div className={styles.pageControls}>
                  {page > 1 ? (
                    <Link href={buildQuery(sp, page - 1)} className={styles.pageBtn}>
                      ← Prev
                    </Link>
                  ) : (
                    <span
                      className={`${styles.pageBtn} ${styles.disabled}`}
                      aria-disabled="true"
                    >
                      ← Prev
                    </span>
                  )}
                  {page < totalPages ? (
                    <Link href={buildQuery(sp, page + 1)} className={styles.pageBtn}>
                      Next →
                    </Link>
                  ) : (
                    <span
                      className={`${styles.pageBtn} ${styles.disabled}`}
                      aria-disabled="true"
                    >
                      Next →
                    </span>
                  )}
                </div>
              </nav>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
