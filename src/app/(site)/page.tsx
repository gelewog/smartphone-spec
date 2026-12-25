import type { Metadata } from 'next';
import Link from 'next/link';
import styles from './page.module.css';
import { prisma } from '@/lib/prisma';
import { statusLabel } from '@/lib/utils';
import { absoluteUrl } from '@/lib/site-url';
import { deviceFullName, deviceModelName } from '@/lib/device-name';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Spesifikasi & Perbandingan Smartphone',
  description:
    'Cari dan bandingkan spesifikasi smartphone terstruktur: RAM, storage, layar, baterai, 5G, dan NFC.',
  alternates: { canonical: '/' },
};

/** "50 MP (wide) + 48 MP …" -> "50 MP" */
function mainCamera(spec: string | null): string | null {
  if (!spec) return null;
  const m = spec.match(/(\d+(?:\.\d+)?)\s*MP/);
  return m ? `${m[1]} MP` : null;
}

async function getData() {
  const [latest, total, brandCount, brands] = await Promise.all([
    prisma.device.findMany({
      where: { visibility: 'published' },
      take: 8,
      orderBy: [{ year: 'desc' }, { model: 'asc' }],
      include: { brand: true },
    }),
    prisma.device.count({ where: { visibility: 'published' } }),
    // Hanya merek yang punya minimal satu device published — kalau tidak,
    // halaman merek menampilkan kartu dengan "0 perangkat".
    prisma.brand.count({ where: { devices: { some: { visibility: 'published' } } } }),
    prisma.brand.findMany({
      where: { devices: { some: { visibility: 'published' } } },
      orderBy: { name: 'asc' },
      include: { _count: { select: { devices: { where: { visibility: 'published' } } } } },
    }),
  ]);
  return { latest, total, brandCount, brands };
}

const QUICK_FILTERS = [
  { href: '/katalog?has5g=1', label: '5G' },
  { href: '/katalog?hasNfc=1', label: 'NFC' },
  { href: '/katalog?batteryMin=5000', label: 'Baterai ≥ 5000 mAh' },
  { href: '/katalog?screenMin=6.7', label: 'Layar ≥ 6.7"' },
];

export default async function HomePage() {
  const { latest, total, brandCount, brands } = await getData();
  const hero = latest[0];
  const websiteJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'SmartSpec',
    url: absoluteUrl('/'),
    description: 'Database spesifikasi dan perbandingan smartphone.',
    potentialAction: {
      '@type': 'SearchAction',
      target: `${absoluteUrl('/katalog')}?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };

  return (
    <div className={styles.home}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />
      {/* ---------------- hero ---------------- */}
      <section className={styles.hero}>
        <div className={styles.container}>
          <div className={styles.heroGrid}>
            <div className={styles.heroCopy}>
              <p className="eyebrow">Database spesifikasi smartphone</p>
              <h1 className={styles.display}>
                Bandingkan <span className={styles.displayAccent}>spesifikasi</span>{' '}
                sebelum membeli.
              </h1>
              <p className={styles.lead}>
                {total} perangkat dari {brandCount} merek — filter berdasarkan
                RAM, storage, layar dan baterai, lalu bandingkan hingga 3
                perangkat berdampingan.
              </p>

              <form
                action="/katalog"
                method="get"
                className={styles.searchForm}
                role="search"
              >
                <label htmlFor="hero-q" className="sr-only">
                  Cari merk atau model
                </label>
                <div className={styles.searchField}>
                  <svg
                    viewBox="0 0 24 24"
                    width="17"
                    height="17"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                  <input
                    id="hero-q"
                    name="q"
                    type="search"
                    placeholder="Cari merk atau model, mis. Galaxy S24"
                    className={styles.searchInput}
                    autoComplete="off"
                  />
                </div>
                <button type="submit" className={styles.searchBtn}>
                  Cari
                </button>
              </form>

              <ul className={styles.quickFilters}>
                {QUICK_FILTERS.map((f) => (
                  <li key={f.href}>
                    <Link href={f.href} className={styles.chip}>
                      {f.label}
                    </Link>
                  </li>
                ))}
              </ul>

              <dl className={styles.stats}>
                <div>
                  <dt>Perangkat</dt>
                  <dd>{total}</dd>
                </div>
                <div>
                  <dt>Merek</dt>
                  <dd>{brandCount}</dd>
                </div>
              </dl>
            </div>

            {hero && (
              <aside className={styles.heroCard} aria-label="Perangkat unggulan">
                <p className={styles.heroCardLabel}>Terbaru di database</p>
                <Link
                  href={`/perangkat/${hero.slug}`}
                  className={styles.heroCardLink}
                >
                  <div className={styles.heroCardMedia}>
                    {hero.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={hero.imageUrl}
                        alt={deviceFullName({
                          brandName: hero.brand.name,
                          model: hero.model,
                          canonicalName: hero.canonicalName,
                        })}
                        width={320}
                        height={320}
                        loading="eager"
                      />
                    ) : (
                      <span className={styles.heroCardInitial} aria-hidden="true">
                        {hero.brand.name.charAt(0)}
                      </span>
                    )}
                  </div>
                  <div className={styles.heroCardBody}>
                    <span className={styles.heroCardBrand}>{hero.brand.name}</span>
                    <h2 className={styles.heroCardModel}>
                      {deviceModelName({
                        brandName: hero.brand.name,
                        model: hero.model,
                        canonicalName: hero.canonicalName,
                      })}
                    </h2>
                    <ul className={styles.heroCardSpecs}>
                      <li>
                        <span>Layar</span>
                        {hero.displaySize != null
                          ? `${hero.displaySize}"`
                          : '—'}
                      </li>
                      <li>
                        <span>Baterai</span>
                        {hero.batteryCapacity != null
                          ? `${hero.batteryCapacity} mAh`
                          : '—'}
                      </li>
                      <li>
                        <span>RAM</span>
                        {hero.ram != null ? `${hero.ram} GB` : '—'}
                      </li>
                      <li>
                        <span>Kamera</span>
                        {mainCamera(hero.rearCamera) ?? '—'}
                      </li>
                    </ul>
                  </div>
                </Link>
                <Link
                  href={`/banding?slug=${hero.slug}`}
                  className={styles.heroCardCta}
                >
                  Bandingkan perangkat ini
                </Link>
              </aside>
            )}
          </div>
        </div>
      </section>

      {/* ---------------- latest ---------------- */}
      <section className={styles.section}>
        <div className={styles.container}>
          <div className={styles.sectionHead}>
            <div>
              <h2 className={styles.sectionTitle}>Rilis terbaru</h2>
              <p className={styles.sectionSub}>
                Perangkat terbaru di database, diurutkan dari tahun rilis.
              </p>
            </div>
            <Link href="/katalog" className={styles.seeAll}>
              Lihat semua ({total})
              <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className={styles.grid}>
            {latest.map((d) => (
              <article key={d.id} className={styles.card}>
                <Link href={`/perangkat/${d.slug}`} className={styles.cardLink}>
                  <div className={styles.cardMedia}>
                    {d.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={d.imageUrl}
                        alt={deviceFullName({
                          brandName: d.brand.name,
                          model: d.model,
                          canonicalName: d.canonicalName,
                        })}
                        width={300}
                        height={300}
                        loading="lazy"
                      />
                    ) : (
                      <span className={styles.cardInitial} aria-hidden="true">
                        {d.brand.name.charAt(0)}
                      </span>
                    )}
                    <span className={styles.cardTag}>
                      {statusLabel(d.status)}
                    </span>
                  </div>
                  <div className={styles.cardBody}>
                    <span className={styles.cardBrand}>{d.brand.name}</span>
                    <h3 className={styles.cardModel}>
                      {deviceModelName({
                        brandName: d.brand.name,
                        model: d.model,
                        canonicalName: d.canonicalName,
                      })}
                    </h3>
                    <ul className={styles.cardSpecs}>
                      <li title="Ukuran layar">
                        {d.displaySize != null ? `${d.displaySize}"` : '—'}
                      </li>
                      <li title="Baterai">
                        {d.batteryCapacity != null
                          ? `${d.batteryCapacity} mAh`
                          : '—'}
                      </li>
                      <li title="RAM">
                        {d.ram != null ? `${d.ram} GB` : '—'}
                      </li>
                      <li title="Kamera utama">{mainCamera(d.rearCamera) ?? '—'}</li>
                    </ul>
                    <div className={styles.cardFlags}>
                      {d.has5g && <span className={styles.flag}>5G</span>}
                      {d.nfc && <span className={styles.flag}>NFC</span>}
                      <span className={styles.flagMuted}>{d.year}</span>
                    </div>
                  </div>
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- brands ---------------- */}
      <section className={styles.section}>
        <div className={styles.container}>
          <div className={styles.sectionHead}>
            <div>
              <h2 className={styles.sectionTitle}>Jelajahi per merek</h2>
              <p className={styles.sectionSub}>
                Lompat langsung ke katalog terfilter.
              </p>
            </div>
          </div>
          <ul className={styles.brandGrid}>
            {brands.map((b) => (
              <li key={b.id}>
                <Link href={`/katalog?brand=${b.slug}`} className={styles.brandCard}>
                  <span className={styles.brandName}>{b.name}</span>
                  <span className={styles.brandCount}>
                    {b._count.devices} perangkat
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------------- compare CTA ---------------- */}
      <section className={styles.section}>
        <div className={styles.container}>
          <div className={styles.cta}>
            <div className={styles.ctaCopy}>
              <h2>Bandingkan berdampingan</h2>
              <p>
                Pilih hingga 3 perangkat, lihat baris yang berbeda disorot
                otomatis, lalu ekspor hasilnya ke CSV atau JSON.
              </p>
            </div>
            <div className={styles.ctaActions}>
              <Link href="/banding" className={styles.primaryBtn}>
                Buka alat perbandingan
              </Link>
              <Link href="/tentang" className={styles.ghostBtn}>
                Tentang SmartSpec
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
