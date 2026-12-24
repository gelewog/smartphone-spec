'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import styles from './admin.module.css';
import { deleteDeviceAction, bulkUpdatePricesAction } from './actions';

export interface DeviceRow {
  id?: string;
  slug: string;
  model: string;
  year: number;
  status?: string;
  imageUrl: string | null;
  has5g?: boolean;
  brand: { name: string };
  /** Harga dalam Rupiah (nullable). */
  priceIdr?: number | null;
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
  /** {deviceId: rawPriceString} — input field tidak terkontrol langsung */
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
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
      if (!q) return true;
      return `${d.brand.name} ${d.model} ${d.year}`.toLowerCase().includes(q);
    });
  }, [devices, query, brand, status]);

  const rows = compact ? devices : filtered;
  const isFiltered = !compact && rows.length !== devices.length;

  /** Inline handler untuk bulk save harga — akses closure state langsung. */
  async function handleSavePrices() {
    const entries = rows
      .filter((d) => d.id)
      .map((d) => ({
        deviceId: d.id!,
        priceIdr: Number(priceDrafts[d.id!]?.replace(/[^0-9]/g, '')) || null,
      }));

    const filled = entries.filter((e) => e.priceIdr && e.priceIdr > 0);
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
        setSaveMsg(`${res.updated} harga berhasil disimpan.`);
        // Reset drafts
        const cleared: Record<string, string> = {};
        rows.forEach((d) => { if (d.id) cleared[d.id] = ''; });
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
              ? 'Coba ubah kata kunci atau hapus filter merek/status.'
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
                        value={priceDrafts[d.id ?? ''] ?? ''}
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

function formatIdr(n: number | null): string {
  if (n == null || n === 0) return '';
  return n.toLocaleString('id-ID');
}

function PriceInput({
  deviceId,
  currentPrice,
  value,
  onChange,
}: {
  deviceId: string;
  currentPrice: number | null;
  value: string;
  onChange: (v: string) => void;
}) {
  // Tampilkan harga yang sudah ada jika user belum mengetik apa pun
  const display = value || (currentPrice ? formatIdr(currentPrice) : '—');
  const isFilled = value.trim() !== '' && Number(value) > 0;

  return (
    <>
      {!isFilled && currentPrice != null && currentPrice > 0 ? (
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text-secondary)' }}>
          Rp {display}
        </span>
      ) : (
        <input
          type="text"
          inputMode="numeric"
          placeholder="—"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ''))}
          style={{
            width: '120px',
            padding: '4px 8px',
            background: 'var(--bg)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-sm)',
            color: isFilled ? 'var(--text-primary)' : 'var(--text-muted)',
            fontSize: '13px',
            fontFamily: 'var(--font-mono)',
          }}
          title={`Masukkan harga untuk ${deviceId}`}
        />
      )}
    </>
  );
}
