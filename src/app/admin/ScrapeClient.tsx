'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { scrapeInfoAction, scrapeOneAction, type ScrapeInfo } from './actions';
import ScrapeConsole, { type ScrapeConsoleApi } from './ScrapeConsole';
import type { JobSnapshot } from '@/lib/scrape-types';
import styles from './admin.module.css';

type OneState = { error?: string; ok?: string; info?: ScrapeInfo };

/* ---------- Ikon inline (tanpa dependensi) ---------- */

function Svg({
  children,
  size = 16,
}: {
  children: React.ReactNode;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const IconDownload = () => (
  <Svg size={18}>
    <path d="M12 3v12" />
    <path d="m7 11 5 5 5-5" />
    <path d="M4 20h16" />
  </Svg>
);

const IconLayers = () => (
  <Svg size={18}>
    <path d="M12 3 3 8l9 5 9-5-9-5Z" />
    <path d="m3 14 9 5 9-5" />
  </Svg>
);

const IconHash = () => (
  <Svg size={15}>
    <path d="M5 9h14M5 15h14M10 4l-1.5 16M15.5 4 14 20" />
  </Svg>
);

const IconCheck = () => (
  <Svg size={15}>
    <path d="m4 12.5 5 5L20 6.5" />
  </Svg>
);

const IconAlert = () => (
  <Svg size={15}>
    <path d="M12 4.5 3.5 19h17L12 4.5Z" />
    <path d="M12 10v4" />
    <path d="M12 16.6v.2" />
  </Svg>
);

const IconInfo = () => (
  <Svg size={15}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5" />
    <path d="M12 8v.2" />
  </Svg>
);

/* ---------- Komponen kecil ---------- */

function Notice({
  kind,
  children,
  live = true,
}: {
  kind: 'ok' | 'err' | 'info';
  children: React.ReactNode;
  live?: boolean;
}) {
  const cls =
    kind === 'ok'
      ? styles.scNoticeOk
      : kind === 'err'
        ? styles.scNoticeErr
        : styles.scNoticeInfo;
  return (
    <p
      className={`${styles.scNotice} ${cls}`}
      role={kind === 'err' ? 'alert' : 'status'}
      aria-live={live ? 'polite' : undefined}
    >
      {kind === 'ok' ? (
        <IconCheck />
      ) : kind === 'err' ? (
        <IconAlert />
      ) : (
        <IconInfo />
      )}
      <span>{children}</span>
    </p>
  );
}

function StatCard({
  label,
  value,
  icon,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className={styles.stat}>
      <span className={styles.scStatTop}>
        {icon && <span className={styles.scStatIcon}>{icon}</span>}
        <span className={styles.statLabel}>{label}</span>
      </span>
      <span className={styles.statValue}>{value}</span>
      {hint && <span className={styles.statHint}>{hint}</span>}
    </div>
  );
}

/* ---------- Halaman ---------- */

export default function ScrapeClient({
  info,
  initialJob = null,
}: {
  info: ScrapeInfo | null;
  initialJob?: JobSnapshot | null;
}) {
  const [oneState, oneAction, onePending] = useActionState(
    scrapeOneAction,
    {} as OneState,
  );
  const consoleApi = useRef<ScrapeConsoleApi | null>(null);
  const [jobRunning, setJobRunning] = useState(
    initialJob?.status === 'running',
  );

  const [from, setFrom] = useState(
    info ? String(Math.max(info.firstId, info.latestId - 49)) : '1',
  );
  const [to, setTo] = useState(info ? String(info.latestId) : '');
  const [limit, setLimit] = useState('10');

  const fromRef = useRef<HTMLInputElement>(null);

  // Statistik live: di-refresh dari hasil scrapeOne/scrapeBatch agar kartu
  // ringkasan dan progress bar tidak stale setelah impor.
  const [liveInfo, setLiveInfo] = useState<ScrapeInfo | null>(info);
  const currentInfo = liveInfo ?? info;

  useEffect(() => {
    if (oneState.info) setLiveInfo(oneState.info);
  }, [oneState.info]);

  /** Perkiraan ID terakhir yang akan dipindai pada batch berikutnya. */
  const preview = useMemo(() => {
    const f = Number(from);
    const t = Number(to);
    const l = Number(limit);
    if (!Number.isFinite(f) || !Number.isFinite(t) || f < 1 || t < f) return null;
    const max = Number.isFinite(l) && l > 0 ? l : 10;
    return { start: f, end: Math.min(t, f + max - 1), limit: max, total: t - f + 1 };
  }, [from, to, limit]);

  const rangeTotal = currentInfo ? currentInfo.latestId - currentInfo.firstId + 1 : 0;
  const pct =
    currentInfo && rangeTotal > 0
      ? Math.min(100, Math.max(0, (currentInfo.imported / rangeTotal) * 100))
      : 0;

  return (
    <div className={styles.page}>
      {/* ---------- Judul ---------- */}
      <header className={styles.pageHead}>
        <div>
          <p className={styles.scEyebrow}>Admin · Impor data</p>
          <h1 className={styles.pageTitle}>Import dari phonedb.net</h1>
          <p className={styles.pageSub}>
            Impor perangkat berdasarkan ID phonedb.net. Rentang ID terdeteksi
            otomatis dari ID terakhir yang tersedia di phonedb.net.
          </p>
        </div>
      </header>

          {/* ---------- Ringkasan rentang ID ---------- */}
          <section className={styles.panel} aria-labelledby="sc-range">
            <div className={styles.panelHead}>
              <div>
                <h2 className={styles.panelTitle} id="sc-range">
                  Ringkasan data sumber
                </h2>
              </div>
              {currentInfo && (
                <span className={styles.panelCount}>
                  {currentInfo.imported.toLocaleString('id-ID')} /{' '}
                  {rangeTotal.toLocaleString('id-ID')} ID
                </span>
              )}
            </div>

            <div className={styles.scPanelBody}>
              {currentInfo ? (
                <>
                  <div className={styles.stats}>
                    <StatCard
                      label="ID awal"
                      value={currentInfo.firstId}
                      icon={<IconHash />}
                    />
                    <StatCard
                      label="ID terakhir"
                      value={currentInfo.latestId}
                      icon={<IconHash />}
                    />
                    <StatCard
                      label="Sudah diimpor"
                      value={currentInfo.imported.toLocaleString('id-ID')}
                      icon={<IconCheck />}
                    />
                    <StatCard
                      label="Perkiraan sisa"
                      value={currentInfo.remaining.toLocaleString('id-ID')}
                      icon={<IconInfo />}
                    />
                  </div>

                  <div className={styles.scProgress}>
                    <div
                      className={styles.scProgressTrack}
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(pct)}
                      aria-label="Progres impor"
                    >
                      <div
                        className={styles.scProgressFill}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className={styles.scProgressMeta}>
                      <span>{pct.toFixed(pct >= 10 ? 0 : 1)}% selesai</span>
                      <span>
                        {currentInfo.remaining.toLocaleString('id-ID')} ID belum
                        diimpor
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <Notice kind="err" live={false}>
                  Gagal membaca rentang ID dari phonedb.net. Coba muat ulang
                  halaman.
                </Notice>
              )}
            </div>
          </section>

          {/* ---------- Form ---------- */}
          <div className={styles.scGrid}>
            {/* Impor satu ID */}
            <section className={styles.scCard} aria-labelledby="sc-one">
              <div className={styles.scCardHead}>
                <span className={styles.scCardIcon} aria-hidden="true">
                  <IconDownload />
                </span>
                <div>
                  <h2 className={styles.scCardTitle} id="sc-one">
                    Impor satu ID
                  </h2>
                  <p className={styles.scCardDesc}>
                    Ambil satu perangkat berdasarkan ID phonedb.net tertentu.
                  </p>
                </div>
              </div>

              <form action={oneAction} className={styles.scForm}>
                <div className={styles.scField}>
                  <label className={styles.scFieldLabel} htmlFor="phonedbId">
                    ID phonedb
                  </label>
                  <input
                    id="phonedbId"
                    className={styles.scInput}
                    type="number"
                    name="phonedbId"
                    min={1}
                    inputMode="numeric"
                    placeholder="mis. 26026"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className={styles.btnPrimary}
                  disabled={onePending}
                  aria-busy={onePending}
                >
                  {onePending ? (
                    <>
                      <span className={styles.scSpinner} aria-hidden="true" />
                      Mengimpor…
                    </>
                  ) : (
                    'Impor ID'
                  )}
                </button>
              </form>

              {oneState.ok && <Notice kind="ok">{oneState.ok}</Notice>}
              {oneState.error && <Notice kind="err">{oneState.error}</Notice>}
            </section>

            {/* Impor batch */}
            <section className={styles.scCard} aria-labelledby="sc-batch">
              <div className={styles.scCardHead}>
                <span className={styles.scCardIcon} aria-hidden="true">
                  <IconLayers />
                </span>
                <div>
                  <h2 className={styles.scCardTitle} id="sc-batch">
                    Impor batch berurutan
                  </h2>
                  <p className={styles.scCardDesc}>
                    Pindai rentang ID secara berurutan. ID yang sudah ada
                    dilewati otomatis, dan progres tiap ID tampil langsung di
                    konsol bawah.
                  </p>
                </div>
              </div>

              <form
                className={styles.scFormBatch}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Number(from);
                  const t = Number(to);
                  const l = Number(limit) || 10;
                  if (!Number.isFinite(f) || !Number.isFinite(t) || f < 1 || t < f) {
                    return;
                  }
                  consoleApi.current?.start({ from: f, to: t, limit: l });
                }}
              >
                <div className={styles.scField}>
                  <label className={styles.scFieldLabel} htmlFor="from">
                    Dari ID
                  </label>
                  <input
                    id="from"
                    ref={fromRef}
                    className={styles.scInput}
                    type="number"
                    name="from"
                    min={1}
                    inputMode="numeric"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    required
                  />
                </div>
                <div className={styles.scField}>
                  <label className={styles.scFieldLabel} htmlFor="to">
                    Sampai ID
                  </label>
                  <input
                    id="to"
                    className={styles.scInput}
                    type="number"
                    name="to"
                    min={1}
                    inputMode="numeric"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    required
                  />
                </div>
                <div className={styles.scField}>
                  <label className={styles.scFieldLabel} htmlFor="limit">
                    Maks. ID
                  </label>
                  <input
                    id="limit"
                    className={styles.scInput}
                    type="number"
                    name="limit"
                    min={1}
                    max={50}
                    inputMode="numeric"
                    value={limit}
                    onChange={(e) => setLimit(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className={styles.btnPrimary}
                  disabled={jobRunning}
                  aria-busy={jobRunning}
                >
                  {jobRunning ? (
                    <>
                      <span className={styles.scSpinner} aria-hidden="true" />
                      Berjalan…
                    </>
                  ) : (
                    'Mulai batch'
                  )}
                </button>
              </form>

              <p className={styles.scPreview}>
                {preview ? (
                  <>
                    Akan memindai ID{' '}
                    <strong className={styles.numeric}>{preview.start}</strong>{' '}
                    – <strong className={styles.numeric}>{preview.end}</strong>{' '}
                    <span className={styles.scMuted}>
                      (maks. {preview.limit} ID, dari {preview.total} ID dalam
                      rentang)
                    </span>
                  </>
                ) : (
                  <span className={styles.scMuted}>
                    Isi rentang ID yang valid untuk melihat perkiraan.
                  </span>
                )}
              </p>
            </section>
          </div>

          {/* ---------- Konsol live ---------- */}
          <ScrapeConsole
            initial={initialJob}
            onReady={(api) => {
              consoleApi.current = api;
              setJobRunning(api.running);
            }}
            onJobEnd={async () => {
              setJobRunning(false);
              try {
                setLiveInfo(await scrapeInfoAction());
              } catch {
                // Statistik gagal di-refresh; konsol tetap menampilkan hasil.
              }
            }}
          />
    </div>
  );
}
