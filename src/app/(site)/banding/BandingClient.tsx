'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import styles from './page.module.css';
import {
  isCellUnique,
  isDifferent,
  priceVerdict,
  toCSV,
  toJSON,
  type CompareCategory,
} from './compare';
import type { DeviceWithBrand } from '@/lib/specs';
import { deviceModelName } from '@/lib/device-name';
import { SPEC_CATEGORY_ICONS, DownloadIcon, CloseIcon } from '@/components/icons';

interface AllDevice {
  slug: string;
  brand: string;
  model: string;
  canonicalName?: string | null;
}

function modelLabel(d: { brand: string | { name: string }; model: string; canonicalName?: string | null }): string {
  return deviceModelName({
    brandName: typeof d.brand === 'string' ? d.brand : d.brand.name,
    model: d.model,
    canonicalName: d.canonicalName,
  });
}

export default function BandingClient({
  allDevices,
  selectedDevices,
  initialCategories,
  missingSlugs = [],
  overflow = 0,
  maxDevices = 3,
}: {
  allDevices: AllDevice[];
  selectedDevices: DeviceWithBrand[];
  initialCategories: CompareCategory[];
  missingSlugs?: string[];
  overflow?: number;
  maxDevices?: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const toastSeq = useRef(0);

  const selectedSlugs = useMemo(
    () => selectedDevices.map((d) => d.slug),
    [selectedDevices],
  );

  const atLimit = selectedSlugs.length >= maxDevices;

  /**
   * Timer dibersihkan saat unmount / toast berganti. Dipakai id inkremental
   * supaya pesan yang sama tetap me-restart timer (state identik tidak
   * memicu effect).
   */
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  function showToast(message: string) {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, message });
  }

  // Export data selalu dihitung ulang dari props saat ini, sehingga tombol
  // export tetap aktif meski seleksi berubah via navigasi client-side.
  const csv = useMemo(
    () => (selectedDevices.length ? toCSV(selectedDevices, initialCategories) : ''),
    [selectedDevices, initialCategories],
  );
  const json = useMemo(
    () => (selectedDevices.length ? JSON.stringify(toJSON(selectedDevices), null, 2) : ''),
    [selectedDevices],
  );

  /** Jumlah baris yang berbeda — memberi tahu apakah tabel benar-benar informatif. */
  const diffCount = useMemo(
    () =>
      initialCategories.reduce(
        (n, cat) => n + cat.rows.filter((r) => isDifferent(r.values)).length,
        0,
      ),
    [initialCategories],
  );

  /**
   * Verdict harga dihitung dari perangkat terpilih. `null` bila tidak ada
   * kesimpulan jujur (kurang dari dua perangkat punya harga, atau harganya
   * sama) — dalam hal itu barisnya tidak ditampilkan sama sekali.
   */
  const priceLine = useMemo(() => priceVerdict(selectedDevices), [selectedDevices]);

  const available = allDevices.filter((d) => !selectedSlugs.includes(d.slug));

  function updateSelection(slugs: string[]) {
    startTransition(() => {
      const params = new URLSearchParams();
      for (const s of slugs) params.append('slug', s);
      const qs = params.toString();
      router.push(qs ? `/banding?${qs}` : '/banding');
    });
  }

  function add(slug: string) {
    if (!slug) return;
    if (selectedSlugs.includes(slug)) return;
    if (atLimit) {
      showToast(`Maksimal ${maxDevices} perangkat untuk dibandingkan.`);
      return;
    }
    updateSelection([...selectedSlugs, slug]);
  }

  function remove(slug: string) {
    updateSelection(selectedSlugs.filter((s) => s !== slug));
  }

  function download(filename: string, content: string, mime: string) {
    // BOM hanya untuk CSV (agar Excel membaca UTF-8 dengan benar). BOM pada
    // JSON membuat JSON.parse gagal di banyak parser.
    const body = mime.startsWith('text/csv') ? '\uFEFF' + content : content;
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.head}>
          <p className="eyebrow">Perbandingan</p>
          <h1 className={styles.title}>Bandingkan smartphone</h1>
          <p className={styles.sub}>
            Pilih hingga {maxDevices} perangkat dan bandingkan spesifikasinya
            berdampingan — baris yang berbeda disorot otomatis.
          </p>
        </header>

        <div className={styles.picker} role="region" aria-label="Pemilih perangkat">
          {(missingSlugs.length > 0 || overflow > 0) && (
            <ul className={styles.notices}>
              {missingSlugs.length > 0 && (
                <li className={styles.notice}>
                  {missingSlugs.length === 1
                    ? 'Satu perangkat pada tautan tidak ditemukan'
                    : `${missingSlugs.length} perangkat pada tautan tidak ditemukan`}{' '}
                  dan tidak ikut dibandingkan.
                </li>
              )}
              {overflow > 0 && (
                <li className={styles.notice}>
                  {overflow === 1
                    ? 'Satu perangkat dilewati'
                    : `${overflow} perangkat dilewati`}{' '}
                  karena batas perbandingan {maxDevices} perangkat.
                </li>
              )}
            </ul>
          )}

          <div className={styles.pickerControls}>
            <label htmlFor="add-device" className="sr-only">
              Tambah perangkat
            </label>
            <select
              id="add-device"
              className={styles.select}
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  add(e.target.value);
                  e.target.value = '';
                }
              }}
              disabled={atLimit || available.length === 0}
            >
              <option value="" disabled>
                {atLimit
                  ? `Maksimal ${maxDevices} perangkat`
                  : available.length === 0
                    ? 'Semua perangkat sudah dipilih'
                    : 'Tambah perangkat…'}
              </option>
              {available.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.brand} {modelLabel(d)}
                </option>
              ))}
            </select>
          </div>

          {isPending && (
            <span className={styles.loading} role="status">
              Memuat…
            </span>
          )}

          {selectedDevices.length > 0 && (
            <ul className={styles.selectedList}>
              {selectedDevices.map((d, i) => (
                <li key={d.slug} className={styles.selectedItem}>
                  <span className={styles.pos} aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className={styles.selectedName}>
                    {d.brand.name} {modelLabel(d)}
                  </span>
                  <button
                    type="button"
                    className={styles.removeBtn}
                    onClick={() => remove(d.slug)}
                    aria-label={`Hapus ${d.brand.name} ${modelLabel(d)} dari perbandingan`}
                  >
                    <CloseIcon size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {selectedDevices.length === 0 && (
            <p className={styles.emptyPick}>
              Belum ada perangkat dipilih. Tambahkan untuk mulai membandingkan,
              atau <Link href="/katalog">jelajahi katalog</Link>.
            </p>
          )}

          {selectedDevices.length === 1 && (
            <p className={styles.hint}>
              Tambahkan minimal satu perangkat lagi — perbedaan baru bisa
              disorot saat ada dua perangkat.
            </p>
          )}
        </div>

        {selectedDevices.length > 0 && (
          <>
            {priceLine && (
              <p className={styles.priceLine}>{priceLine}</p>
            )}

            <div className={styles.exportBar}>
              <div className={styles.exportMeta}>
                <strong>{selectedDevices.length}</strong> perangkat ·{' '}
                <strong>{diffCount}</strong> baris berbeda
              </div>
              <div className={styles.exportActions}>
                <button
                  type="button"
                  className={styles.exportBtn}
                  onClick={() =>
                    download('perbandingan.csv', csv, 'text/csv;charset=utf-8')
                  }
                  disabled={!csv}
                >
                  <DownloadIcon size={14} />
                  Export CSV
                </button>
                <button
                  type="button"
                  className={styles.exportBtn}
                  onClick={() =>
                    download('perbandingan.json', json, 'application/json;charset=utf-8')
                  }
                  disabled={!json}
                >
                  <DownloadIcon size={14} />
                  Export JSON
                </button>
              </div>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className="sr-only">
                  Perbandingan spesifikasi {selectedDevices.length} smartphone.
                  {diffCount > 0
                    ? ` ${diffCount} baris ditandai berbeda.`
                    : ' Semua nilai yang dibandingkan sama.'}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Spesifikasi</th>
                    {selectedDevices.map((d) => (
                      <th scope="col" key={d.slug}>
                        <Link
                          href={`/perangkat/${d.slug}`}
                          className={styles.thLink}
                        >
                          <span className={styles.thBrand}>{d.brand.name}</span>
                          <span className={styles.thModel}>{modelLabel(d)}</span>
                        </Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {initialCategories.map((cat) => (
                    <CategoryRows key={cat.key} category={cat} />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {toast && (
        <div className={styles.toast} role="alert">
          {toast.message}
        </div>
      )}
    </div>
  );
}

function CategoryRows({ category }: { category: CompareCategory }) {
  // key bertipe string (bisa datang dari buildSummary); fallback ke InfoIcon
  // menjaga render tetap benar untuk kategori di luar SPEC_CATEGORY_ICONS.
  const CatIcon =
    SPEC_CATEGORY_ICONS[category.key as keyof typeof SPEC_CATEGORY_ICONS] ??
    SPEC_CATEGORY_ICONS.Ringkasan;
  return (
    <>
      <tr className={styles.catRow}>
        <th scope="colgroup" colSpan={category.span + 1}>
          <span className={styles.catLabel}>
            <CatIcon size={13} />
            {category.title}
          </span>
        </th>
      </tr>
      {category.rows.map((row) => {
        const diff = isDifferent(row.values);
        return (
          <tr key={row.key} className={diff ? styles.diffRow : undefined}>
            <th scope="row" className={styles.rowLabel}>
              {row.label}
            </th>
            {row.values.map((value, i) => {
              // Sorot hanya bila nilai ini tidak dipakai perangkat lain.
              const cellDiff = isCellUnique(row.values, i);
              return (
                <td
                  key={`${row.key}-${i}`}
                  className={cellDiff ? styles.diffCell : undefined}
                >
                  {cellDiff ? <span className="sr-only">Berbeda: </span> : null}
                  {value}
                </td>
              );
            })}
          </tr>
        );
      })}
    </>
  );
}