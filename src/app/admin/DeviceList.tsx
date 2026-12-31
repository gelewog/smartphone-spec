'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import styles from './admin.module.css';
import { deleteDeviceAction, bulkUpdatePricesAction } from './actions';
import {
  formatIdr,
  formatIdrRange,
  formatRefPrice,
  idrDigits,
  priceFreshness,
} from '@/lib/price';

export interface DeviceRow {
  id?: string;
  slug: string;
  model: string;
  year: number;
  status?: string;
  imageUrl: string | null;
  has5g?: boolean;
  brand: { name: string };
  /** Harga terendah dalam Rupiah (nullable = belum ada data). */
  priceIdr?: number | null;
  /** Batas atas rentang harga dalam Rupiah (nullable = harga tunggal). */
  priceMaxIdr?: number | null;
  /**
   * Harga acuan RILIS dari sumber (mis. `149` + `EUR`), BUKAN harga pasar.
   * Ditampilkan di samping harga Rupiah supaya admin bisa memeriksa asal
   * angkanya — kolom Rupiah sering diisi manual dari angka ini.
   */
  releasePriceAmount?: number | null;
  releasePriceCurrency?: string | null;
  /**
   * Titik awal konversi dari tabel `FxRate` (Rupiah). `null` bila kurs mata
   * uang ini tidak tersedia atau sudah basi.
   *
   * SENGAJA tidak disimpan otomatis: RRP negara pertama terbit bukan harga
   * ritel Indonesia. Angka ini hanya ditampilkan agar admin tidak perlu
   * membuka kalkulator — keputusan tetap milik manusia.
   */
  fxConvertedIdr?: number | null;
  /** `ok` | `stale` | `missing` | `no-ref` — menentukan pesan hint di kolom harga. */
  fxStatus?: 'ok' | 'stale' | 'missing' | 'no-ref';
  /** ISO string; `null` = belum pernah diverifikasi. */
  priceUpdatedAt?: string | null;
  priceSource?: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  released: 'Released',
  upcoming: 'Upcoming',
  discontinued: 'Discontinued',
};

const STATUS_CLASS: Record<string, string> = {
  released: 'badgeSuccess',
  upcoming: 'badgeWarning',
  discontinued: 'badgeDanger',
};

function StatusBadge({ status }: { status?: string }) {
  const cls = STATUS_CLASS[status ?? ''] ?? 'badgeInfo';
  return (
    <span className={`badge ${cls}`}>{STATUS_LABEL[status ?? ''] ?? status}</span>
  );
}

export default function DeviceList({
  devices,
  compact = false,
}: {
  devices: DeviceRow[];
  /** Ringkas: tanpa filter & tanpa kolom harga — dipakai di dashboard. */
  compact?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [brand, setBrand] = useState('');
  const [status, setStatus] = useState('');
  /** '' | 'missing' | 'stale' — filter khusus kolom harga. */
  const [priceFilter, setPriceFilter] = useState('');
  /** {deviceId: {min, max}} — input field tidak terkontrol langsung */
  const [priceDrafts, setPriceDrafts] = useState<
    Record<string, { min: string; max: string }>
  >({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  const brands = useMemo(
    () => Array.from(new Set(devices.map((d) => d.brand.name))).sort(),
    [devices],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return devices.filter((d) => {
      if (brand && d.brand.name !== brand) return false;
      if (status && d.status !== status) return false;
      if (priceFilter === 'missing' && d.priceIdr != null && d.priceIdr > 0) return false;
      if (
        priceFilter === 'stale' &&
        // Harga kosong sudah ditangkap filter "belum ada harga" — di sini
        // hanya harga yang ADA tapi tanggal verifikasinya sudah lewat ambang.
        (d.priceIdr == null || d.priceIdr <= 0 || !priceFreshness(d.priceUpdatedAt).stale)
      ) {
        return false;
      }
      if (!q) return true;
      return `${d.brand.name} ${d.model} ${d.year}`.toLowerCase().includes(q);
    });
  }, [devices, query, brand, status, priceFilter]);

  const rows = compact ? devices : filtered;
  const isFiltered = !compact && rows.length !== devices.length;

  /** Inline handler untuk bulk save harga — akses closure state langsung. */
  async function handleSavePrices() {
    // Hanya baris yang benar-benar diketik admin yang dikirim. Mengirim semua
    // baris berarti menimpa harga yang sudah benar dengan `null` hanya karena
    // admin sedang mengisi perangkat lain.
    const entries = rows
      .filter((d) => d.id)
      .map((d) => {
        const draft = priceDrafts[d.id!];
        const min = Number((draft?.min ?? '').replace(/[^0-9]/g, ''));
        const max = Number((draft?.max ?? '').replace(/[^0-9]/g, ''));
        return {
          deviceId: d.id!,
          priceIdr: min > 0 ? min : null,
          priceMaxIdr: max > 0 ? max : null,
        };
      });

    const filled = entries.filter((e) => e.priceIdr !== null);
    if (filled.length === 0) return;

    setSaving(true);
    try {
      const res = await bulkUpdatePricesAction(null, (() => {
        const fd = new FormData();
        fd.set('entries', JSON.stringify(filled));
        return fd;
      })());
      if (res.error) {
        setSaveMsg(`Error: ${res.error}`);
      } else {
        const skipped = res.skipped ? ` (${res.skipped} dilewati)` : '';
        setSaveMsg(`${res.updated} harga berhasil disimpan${skipped}.`);
        // Reset drafts
        const cleared: Record<string, { min: string; max: string }> = {};
        rows.forEach((d) => {
          if (d.id) cleared[d.id] = { min: '', max: '' };
        });
        setPriceDrafts(cleared);
      }
    } catch {
      setSaveMsg('Gagal menyimpan harga.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {!compact && (
        <div className={styles.filters} role="search">
          <div className={styles.searchWrap}>
            <span className={styles.searchIcon} aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </span>
            <label htmlFor="device-search" className="sr-only">
              Cari perangkat
            </label>
            <input
              id="device-search"
              type="search"
              className={styles.searchInput}
              placeholder="Cari merek atau model…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <label htmlFor="device-brand" className="sr-only">
            Filter merek
          </label>
          <select
            id="device-brand"
            className={styles.select}
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
          >
            <option value="">Semua merek</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <label htmlFor="device-status" className="sr-only">
            Filter status
          </label>
          <select
            id="device-status"
            className={styles.select}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Semua status</option>
            <option value="released">Released</option>
            <option value="upcoming">Upcoming</option>
            <option value="discontinued">Discontinued</option>
          </select>

          <label htmlFor="device-price" className="sr-only">
            Filter harga
          </label>
          <select
            id="device-price"
            className={styles.select}
            value={priceFilter}
            onChange={(e) => setPriceFilter(e.target.value)}
          >
            <option value="">Semua harga</option>
            <option value="missing">Belum ada harga</option>
            <option value="stale">Harga perlu diperbarui</option>
          </select>
        </div>
      )}

      {rows.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </span>
          <h2 className={styles.emptyTitle}>
            {isFiltered ? 'Tidak ada perangkat yang cocok' : 'Belum ada perangkat'}
          </h2>
          <p className={styles.emptyText}>
            {isFiltered
              ? 'Coba ubah kata kunci atau hapus filter merek/status/harga.'
              : 'Tambahkan perangkat pertama untuk mulai mengisi database spesifikasi.'}
          </p>
          {isFiltered ? (
            <button
              type="button"
              className={styles.btnGhost}
              onClick={() => {
                setQuery('');
                setBrand('');
                setStatus('');
                setPriceFilter('');
              }}
            >
              Reset filter
            </button>
          ) : (
            <Link href="/admin/new" className={styles.btnPrimary}>
              Tambah perangkat
            </Link>
          )}
        </div>
      ) : (
        <>
          {/* Tabel — tampil di layar ≥ 720px */}
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="sr-only">Daftar perangkat</caption>
              <thead>
                <tr>
                  <th scope="col">Perangkat</th>
                  <th scope="col">Tahun</th>
                  <th scope="col">Harga</th>
                  <th scope="col">Status</th>
                  <th scope="col" className={styles.actionsCol}>
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div className={styles.deviceCell}>
                        {d.imageUrl ? (
                          <img
                            src={d.imageUrl}
                            alt=""
                            width={44}
                            height={44}
                            className={styles.thumb}
                            loading="lazy"
                          />
                        ) : (
                          <span className={styles.thumbEmpty} aria-hidden="true">
                            <svg
                              viewBox="0 0 24 24"
                              width="18"
                              height="18"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.6"
                              strokeLinecap="round"
                            >
                              <rect x="6" y="2.5" width="12" height="19" rx="3" />
                            </svg>
                          </span>
                        )}
                        <span className={styles.deviceText}>
                          <Link
                            href={`/perangkat/${d.slug}`}
                            className={styles.modelLink}
                            title={`Lihat halaman ${d.model}`}
                          >
                            {d.model}
                          </Link>
                          <span className={styles.brandName}>{d.brand.name}</span>
                        </span>
                      </div>
                    </td>
                    <td className={styles.numeric}>{d.year}</td>
                    <td className={styles.priceCell}>
                      <PriceInput
                        deviceId={d.id ?? ''}
                        currentPrice={d.priceIdr ?? null}
                        currentMax={d.priceMaxIdr ?? null}
                        refPrice={formatRefPrice(
                          d.releasePriceAmount,
                          d.releasePriceCurrency,
                        )}
                        fxConvertedIdr={d.fxConvertedIdr ?? null}
                        fxStatus={d.fxStatus}
                        freshness={priceFreshness(d.priceUpdatedAt)}
                        value={priceDrafts[d.id ?? ''] ?? { min: '', max: '' }}
                        onChange={(val) =>
                          setPriceDrafts((prev) => ({ ...prev, [d.id ?? '']: val }))
                        }
                      />
                    </td>
                    <td>
                      <StatusBadge status={d.status} />
                    </td>
                    <td>
                      <div className={styles.rowActions}>
                        <Link
                          href={`/admin/${d.id}`}
                          className={styles.btnGhost}
                        >
                          Edit
                        </Link>
                        <DeleteButton
                          id={d.id}
                          label={`${d.brand.name} ${d.model}`}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Tombol simpan harga massal */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--sp-4)' }}>
            <button
              type="button"
              className={styles.btnPrimary}
              disabled={saving}
              onClick={handleSavePrices}
            >
              {saving ? 'Menyimpan…' : '💾 Simpan Semua Harga'}
            </button>
          </div>

          {saveMsg && (
            <div role="status" aria-live="polite" style={{ color: 'var(--accent-strong)', fontSize: '14px', marginTop: 'var(--sp-2)' }}>
              {saveMsg}
            </div>
          )}

          {/* Kartu — tampil di layar < 720px */}
          <ul className={styles.cards}>
            {rows.map((d) => (
              <li key={d.id} className={styles.card}>
                {d.imageUrl ? (
                  <img
                    src={d.imageUrl}
                    alt=""
                    width={56}
                    height={56}
                    className={styles.thumb}
                    loading="lazy"
                  />
                ) : (
                  <span className={styles.thumbEmpty} aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="18"
                      height="18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    >
                      <rect x="6" y="2.5" width="12" height="19" rx="3" />
                    </svg>
                  </span>
                )}
                <div className={styles.cardBody}>
                  <span className={styles.deviceText}>
                    <Link
                      href={`/perangkat/${d.slug}`}
                      className={styles.modelLink}
                    >
                      {d.model}
                    </Link>
                    <span className={styles.brandName}>{d.brand.name}</span>
                  </span>
                  <span className={styles.cardMeta}>
                    <span className={styles.numeric}>{d.year}</span>
                    <StatusBadge status={d.status} />
                  </span>
                  <span className={styles.cardActions}>
                    <Link
                      href={`/admin/${d.id}`}
                      className={styles.btnGhost}
                    >
                      Edit
                    </Link>
                    <DeleteButton
                      id={d.id}
                      label={`${d.brand.name} ${d.model}`}
                    />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function DeleteButton({ id, label }: { id?: string; label?: string }) {
  return (
    <form
      action={deleteDeviceAction}
      onSubmit={(e) => {
        const ok = window.confirm(
          `Hapus ${label}? Tindakan ini tidak dapat dibatalkan.`,
        );
        if (!ok) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={styles.btnDanger}>
        Hapus
      </button>
    </form>
  );
}

/* ---------- Price Input (inline editing) ---------- */

/**
 * Sel harga di tabel admin: input rentang Rupiah + konteks yang membuat
 * angkanya bisa diperiksa.
 *
 * Tiga hal yang sengaja ditampilkan bersamaan karena tanpanya admin mengisi
 * kolom Rupiah secara buta:
 *  - harga referensi asli dari sumber (`149 EUR`) — asal angkanya
 *  - kesegaran (`Diperbarui 3 hari lalu`) — kapan terakhir diverifikasi
 *  - rentang (`Rp 2.299.000 – 2.699.000`) — untuk perangkat multi-varian
 */
function PriceInput({
  deviceId,
  currentPrice,
  currentMax,
  refPrice,
  fxConvertedIdr,
  fxStatus,
  freshness,
  value,
  onChange,
}: {
  deviceId: string;
  currentPrice: number | null;
  currentMax: number | null;
  refPrice: string | null;
  /** Hasil konversi kurs (titik awal), bukan harga final. */
  fxConvertedIdr: number | null;
  fxStatus?: 'ok' | 'stale' | 'missing' | 'no-ref';
  freshness: { label: string; stale: boolean };
  value: { min: string; max: string };
  onChange: (v: { min: string; max: string }) => void;
}) {
  const hasStored = currentPrice != null && currentPrice > 0;
  /** Admin sudah menekan nominal untuk mulai mengetik. */
  const [open, setOpen] = useState(false);
  const editing = open || value.min !== '' || value.max !== '';

  // Placeholder memakai harga tersimpan supaya admin melihat angka sekarang
  // sambil mengetik — bukan kolom kosong yang membuatnya ragu.
  const minPlaceholder = hasStored ? idrDigits(currentPrice) : '—';
  const maxPlaceholder = currentMax != null && currentMax > 0 ? idrDigits(currentMax) : '';

  return (
    <div className={styles.priceCellInner}>
      {!editing && hasStored ? (
        // Nominal yang tersimpan adalah tombol: tanpa ini, harga yang sudah ada
        // tidak bisa dikoreksi sama sekali dari tabel (input hanya muncul saat
        // kolomnya masih kosong).
        <button
          type="button"
          className={`${styles.priceValue} ${styles.priceValueButton}`}
          onClick={() => setOpen(true)}
          title="Klik untuk mengubah harga"
        >
          {formatIdrRange(currentPrice, currentMax)}
        </button>
      ) : (
        <div className={styles.priceInputs}>
          <input
            type="text"
            inputMode="numeric"
            aria-label={`Harga minimum ${deviceId}`}
            placeholder={minPlaceholder}
            value={value.min}
            // `autoFocus` supaya klik nominal langsung menaruh kursor di sini.
            autoFocus={open}
            onChange={(e) =>
              onChange({
                ...value,
                min: e.target.value.replace(/[^0-9]/g, ''),
              })
            }
            className={styles.priceInput}
          />
          <span aria-hidden="true" className={styles.priceDash}>
            –
          </span>
          <input
            type="text"
            inputMode="numeric"
            aria-label={`Harga maksimum ${deviceId}`}
            placeholder={maxPlaceholder || 'maks'}
            value={value.max}
            onChange={(e) =>
              onChange({
                ...value,
                max: e.target.value.replace(/[^0-9]/g, ''),
              })
            }
            className={styles.priceInput}
          />
        </div>
      )}

      {(refPrice || hasStored) && (
        <span className={styles.priceMeta}>
          {refPrice && <span>Acuan {refPrice}</span>}
          {hasStored && (
            <span className={freshness.stale ? styles.priceStale : undefined}>
              {refPrice ? ' · ' : ''}
              {freshness.label}
            </span>
          )}
        </span>
      )}

      {/* Titik awal konversi dari tabel FxRate.
          Tiga keadaan dibedakan supaya admin tahu harus berbuat apa:
          `ok` = klik untuk mengisi, `stale` = kurs tua (tunggu fetcher),
          `missing` = mata uang belum pernah diambil (isi manual). */}
      {fxStatus === 'ok' && fxConvertedIdr !== null && !hasStored && (
        <button
          type="button"
          className={styles.priceFxHint}
          title={`Isi dengan hasil konversi kurs hari ini (${refPrice ?? ''})`}
          onClick={() => onChange({ min: String(fxConvertedIdr), max: '' })}
        >
          ≈ {formatIdr(fxConvertedIdr)} <span aria-hidden="true">↵</span>
        </button>
      )}
      {fxStatus === 'stale' && (
        <span className={styles.priceFxHintStale}>
          Kurs {refPrice?.split(' ').pop() ?? ''} basi — isi manual
        </span>
      )}
      {fxStatus === 'missing' && refPrice && (
        <span className={styles.priceFxHintStale}>
          Kurs {refPrice.split(' ').pop()} belum ada — isi manual
        </span>
      )}
    </div>
  );
}
