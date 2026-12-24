import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getComparisonBySlug, getPairCandidates } from '@/lib/compare-data';
import {
  isIndexablePair,
  pairDiffThreshold,
  pairRelevance,
  rankPairsForDevice,
} from '@/lib/compare-pair';
import { absoluteUrl } from '@/lib/site-url';
import { CompareIcon } from '@/components/icons';
import styles from './page.module.css';

/**
 * Halaman perbandingan statis: `/banding/xiaomi-14-ultra-vs-oneplus-12`.
 *
 * Ini BUKAN pengganti `/banding` (alat interaktif dengan `?slug=`), melainkan
 * pasangannya: `/banding` tetap dinamis dan `noindex` karena isinya berubah per
 * query string, sementara halaman ini punya URL tetap, konten teks asli, dan
 * boleh diindeks.
 *
 * `revalidate` disamakan dengan halaman detail perangkat — perbandingan
 * diturunkan dari data yang sama, jadi keduanya basi bersamaan.
 */
export const revalidate = 3600;

/**
 * Pasangan yang di-prerender saat build. Daftar ini berasal dari fungsi yang
 * sama dengan `sitemap.ts`, sehingga tidak mungkin ada URL di sitemap yang
 * tidak pernah dibangun.
 */
export async function generateStaticParams() {
  const candidates = await getPairCandidates();
  return candidates.map((c) => ({ pair: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ pair: string }>;
}): Promise<Metadata> {
  const { pair } = await params;
  const found = await getComparisonBySlug(pair);
  if (!found) return {};

  const { comparison } = found;
  const { a, b } = comparison;
  const indexable = isIndexablePair(a, b);

  const title = `${a.brand.name} ${a.model} vs ${b.brand.name} ${b.model}`;
  // Deskripsi memakai angka nyata, bukan templat kosong — ini yang muncul di
  // SERP dan menentukan apakah orang mengklik.
  const description =
    `${title}: ${comparison.diffCount} dari ${comparison.comparedCount} spesifikasi berbeda. ` +
    `Bandingkan layar, chipset, RAM, kamera, baterai, dan konektivitas berdampingan.`;

  return {
    title,
    description,
    alternates: { canonical: `/banding/${comparison.slug}` },
    // Pasangan yang isinya terlalu tipis tetap bisa dibuka (tautan dari
    // /banding harus tetap bekerja) tapi tidak diindeks.
    robots: indexable ? undefined : { index: false, follow: true },
    openGraph: {
      type: 'article',
      title: `${title} — SmartSpec`,
      description,
      url: absoluteUrl(`/banding/${comparison.slug}`),
    },
  };
}

export default async function PairComparePage({
  params,
}: {
  params: Promise<{ pair: string }>;
}) {
  const { pair } = await params;
  const found = await getComparisonBySlug(pair);
  if (!found) notFound();

  const { comparison, canonical, isCanonical } = found;

  // Satu isi, satu URL. `b-vs-a` dialihkan permanen ke bentuk kanonis supaya
  // tidak ada dua halaman yang bersaing di indeks.
  if (!isCanonical) redirect(`/banding/${canonical}`);

  const { a, b } = comparison;
  const indexable = isIndexablePair(a, b);
  const threshold = pairDiffThreshold(a, b);

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Beranda', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Bandingkan', item: absoluteUrl('/banding') },
      {
        '@type': 'ListItem',
        position: 3,
        name: `${a.brand.name} ${a.model} vs ${b.brand.name} ${b.model}`,
        item: absoluteUrl(`/banding/${comparison.slug}`),
      },
    ],
  };

  // Dua `Product` di satu halaman: Google menerima beberapa entitas Product
  // selama masing-masing punya identitas sendiri. Tanpa ini, halaman
  // perbandingan tidak punya structured data sama sekali.
  const productJsonLd = [a, b].map((device) => ({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: `${device.brand.name} ${device.model}`,
    brand: { '@type': 'Brand', name: device.brand.name },
    description: `${device.brand.name} ${device.model} (${device.year}) — spesifikasi lengkap dan perbandingan langsung.`,
    url: absoluteUrl(`/perangkat/${device.slug}`),
  }));

  // Pasangan lain dari perangkat yang sama — internal link yang membuat
  // halaman ini tidak menjadi daun mati di grafik tautan. Digabung dari kedua
  // sisi lalu diurutkan ulang supaya yang tampil benar-benar kompetitor
  // sekelas, bukan sekadar pasangan mana pun yang memuat perangkat ini.
  const allCandidates = await getPairCandidates();
  const related = Array.from(
    new Map(
      [
        ...rankPairsForDevice(allCandidates, a.slug, 6),
        ...rankPairsForDevice(allCandidates, b.slug, 6),
      ]
        .filter((c) => c.slug !== comparison.slug)
        .sort((x, y) => pairRelevance(x) - pairRelevance(y))
        .map((c) => [c.slug, c] as const),
    ).values(),
  ).slice(0, 6);

  return (
    <div className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {productJsonLd.map((json) => (
        <script
          key={json.name}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(json) }}
        />
      ))}

      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <ol>
            <li>
              <Link href="/">Beranda</Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/banding">Bandingkan</Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">
              {a.brand.name} {a.model} vs {b.brand.name} {b.model}
            </li>
          </ol>
        </nav>

        <header className={styles.head}>
          <h1 className={styles.title}>
            <Link href={`/perangkat/${a.slug}`}>{a.brand.name} {a.model}</Link>
            <span className={styles.titleVs}> vs </span>
            <Link href={`/perangkat/${b.slug}`}>{b.brand.name} {b.model}</Link>
          </h1>
          <p className={styles.lede}>{comparison.summary}</p>
          <div className={styles.metaRow}>
            <span className={`${styles.pill} ${styles.pillStrong}`}>
              {comparison.diffCount} perbedaan
            </span>
            <span className={styles.pill}>{comparison.comparedCount} spesifikasi dibandingkan</span>
            <span className={styles.pill}>{comparison.edges.length} dinilai lebih baik</span>
          </div>
        </header>

        <section className={styles.verdict} aria-label="Ringkasan perbedaan">
          <h2 className={styles.verdictTitle}>Ringkasan perbedaan</h2>
          <ul className={styles.verdictList}>
            {comparison.verdicts.map((sentence, i) => (
              <li key={sentence} className={styles.verdictItem}>
                <span className={styles.verdictSide} aria-hidden="true">
                  {i + 1}
                </span>
                <span>{sentence}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption>
              Spesifikasi {a.brand.name} {a.model} dan {b.brand.name} {b.model}
              berdampingan. Baris yang disorot adalah spesifikasi yang berbeda.
            </caption>
            <thead>
              <tr>
                <th scope="col">Spesifikasi</th>
                <th scope="col">
                  <Link href={`/perangkat/${a.slug}`} className={styles.thLink}>
                    <span className={styles.thBrand}>{a.brand.name}</span>
                    <span className={styles.thModel}>{a.model}</span>
                  </Link>
                </th>
                <th scope="col">
                  <Link href={`/perangkat/${b.slug}`} className={styles.thLink}>
                    <span className={styles.thBrand}>{b.brand.name}</span>
                    <span className={styles.thModel}>{b.model}</span>
                  </Link>
                </th>
              </tr>
            </thead>
            <tbody>
              {comparison.allGroups.map((group) => (
                <GroupRows key={group.key} group={group} />
              ))}
            </tbody>
          </table>
        </div>

        {!indexable && (
          // Jujur ke pembaca sekaligus ke crawler: halaman ini ada karena
          // tautan pengguna, tapi isinya belum cukup untuk diindeks.
          <p className={styles.ctaText}>
            Kedua perangkat hanya berbeda di {comparison.diffCount} spesifikasi
            (ambang untuk halaman ini: {threshold}). Halaman ini tidak diindeks
            mesin pencari.
          </p>
        )}

        {related.length > 0 && (
          <section className={styles.related}>
            <h2 className={styles.relatedTitle}>Perbandingan lain</h2>
            <ul className={styles.relatedList}>
              {related.map((c) => (
                <li key={c.slug}>
                  <Link href={`/banding/${c.slug}`} className={styles.relatedCard}>
                    <span className={styles.relatedBrand}>
                      {c.a.brand.name} vs {c.b.brand.name}
                    </span>
                    <span className={styles.relatedModel}>
                      {c.a.model} vs {c.b.model}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className={styles.cta}>
          <p className={styles.ctaText}>
            Ingin menambahkan perangkat ketiga atau mengekspor hasilnya?
          </p>
          <Link
            href={`/banding?slug=${a.slug}&slug=${b.slug}`}
            className={styles.ctaBtn}
          >
            <CompareIcon size={15} />
            Buka di alat perbandingan
          </Link>
        </section>
      </div>
    </div>
  );
}

function GroupRows({
  group,
}: {
  group: import('@/lib/compare-pair').PairDiffGroup;
}) {
  return (
    <>
      <tr className={styles.groupRow}>
        <th scope="colgroup" colSpan={3}>
          {group.title}
        </th>
      </tr>
      {group.rows.map((row) => (
        <tr key={row.key} className={row.different ? styles.diffRow : undefined}>
          <th scope="row" className={styles.rowLabel}>
            {row.label}
          </th>
          <td className={row.better === 'a' ? styles.uniqueCell : undefined}>
            {row.aLabel}
          </td>
          <td className={row.better === 'b' ? styles.uniqueCell : undefined}>
            {row.bLabel}
          </td>
        </tr>
      ))}
    </>
  );
}
