'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  STAGE_LABEL,
  type JobEvent,
  type JobRow,
  type JobSnapshot,
  type JobStage,
} from '@/lib/scrape-types';
import styles from './admin.module.css';

/* ---------- Ikon ---------- */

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
      focusable="false"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const IconPlay = () => (
  <Svg size={16}>
    <path d="M8 5.5v13l11-6.5-11-6.5Z" />
  </Svg>
);

const IconStop = () => (
  <Svg size={16}>
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </Svg>
);

const IconImage = () => (
  <Svg size={14}>
    <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
    <circle cx="8.5" cy="10" r="1.6" />
    <path d="m4 17 5-5 4 4 3-2.5 4 3.5" />
  </Svg>
);

const IconCheck = () => (
  <Svg size={14}>
    <path d="m4 12.5 5 5L20 6.5" />
  </Svg>
);

const IconAlert = () => (
  <Svg size={14}>
    <path d="M12 4.5 3.5 19h17L12 4.5Z" />
    <path d="M12 10v4" />
    <path d="M12 16.6v.2" />
  </Svg>
);

/* ---------- Utilitas ---------- */

function fmtDuration(ms: number): string {
  if (ms < 0 || !Number.isFinite(ms)) return '0s';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}j ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function fmtClock(ts: number): string {
  return new Date(ts).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/** Kelas pil status per tahap. */
function stageClass(stage: JobStage): string {
  switch (stage) {
    case 'imported':
      return styles.scLiveOk;
    case 'skipped':
      return styles.scLiveSkip;
    case 'missing':
      return styles.scLiveMiss;
    case 'failed':
      return styles.scLiveFail;
    default:
      return styles.scLiveRun;
  }
}

const TERMINAL: JobStage[] = ['imported', 'skipped', 'missing', 'failed'];

/* ---------- Thumbnail gallery ---------- */

function GalleryStrip({
  images,
  total,
  stage,
}: {
  images: string[];
  total: number;
  stage: JobStage;
}) {
  const pending = Math.max(0, total - images.length);
  if (total === 0 && images.length === 0) return null;

  return (
    <div className={styles.scThumbs} aria-label={`${images.length} dari ${total} gambar`}>
      {images.slice(0, 6).map((src) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt=""
          className={styles.scThumb}
          loading="lazy"
          decoding="async"
        />
      ))}
      {images.length > 6 && (
        <span className={styles.scThumbMore}>+{images.length - 6}</span>
      )}
      {pending > 0 && TERMINAL.indexOf(stage) === -1 && (
        <span className={styles.scThumbPending} aria-hidden="true" />
      )}
      <span className={styles.scThumbCount}>
        <IconImage />
        {images.length}/{total}
      </span>
    </div>
  );
}

/* ---------- Baris feed ---------- */

function FeedRow({ row }: { row: JobRow }) {
  const active = TERMINAL.indexOf(row.stage) === -1;
  const elapsed =
    row.startedAt != null
      ? (row.finishedAt ?? Date.now()) - row.startedAt
      : null;

  return (
    <li
      className={`${styles.scFeedRow} ${active ? styles.scFeedRowActive : ''}`}
      data-stage={row.stage}
    >
      <span className={`${styles.scFeedPill} ${stageClass(row.stage)}`}>
        {active ? (
          <span className={styles.scDotPulse} aria-hidden="true" />
        ) : row.stage === 'imported' ? (
          <IconCheck />
        ) : row.stage === 'failed' ? (
          <IconAlert />
        ) : (
          <span className={styles.scDot} aria-hidden="true" />
        )}
        {STAGE_LABEL[row.stage]}
      </span>

      <span className={styles.scFeedId}>#{row.phonedbId}</span>

      <span className={styles.scFeedBody}>
        <span className={styles.scFeedLabel}>
          {row.label ?? <span className={styles.scMuted}>Mengambil data…</span>}
        </span>
        {row.message && (
          <span className={styles.scFeedMsg}>{row.message}</span>
        )}
        <GalleryStrip
          images={row.images}
          total={row.imageTotal}
          stage={row.stage}
        />
      </span>

      <span className={styles.scFeedTime}>
        {elapsed != null && elapsed > 0 ? fmtDuration(elapsed) : '—'}
      </span>
    </li>
  );
}

/* ---------- Panel konsol ---------- */

export interface ScrapeConsoleApi {
  start: (input: { from: number; to: number; limit: number }) => void;
  running: boolean;
}

export interface ScrapeConsoleProps {
  /** Snapshot awal dari server (job terakhir), bila ada. */
  initial: JobSnapshot | null;
  /** Dipanggil setiap job berakhir agar statistik di halaman ikut segar. */
  onJobEnd?: () => void;
  /** Menerima handle untuk memulai job dari form di luar komponen ini. */
  onReady?: (api: ScrapeConsoleApi) => void;
}

export default function ScrapeConsole({
  initial,
  onJobEnd,
  onReady,
}: ScrapeConsoleProps) {
  const [snapshot, setSnapshot] = useState<JobSnapshot | null>(initial);
  const [conn, setConn] = useState<'idle' | 'live' | 'closed' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const esRef = useRef<EventSource | null>(null);
  const endedRef = useRef<string | null>(null);

  // Timer berjalan hanya saat job aktif, supaya tidak ada re-render sia-sia.
  const running = snapshot?.status === 'running';
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  const closeStream = useCallback(() => {
    esRef.current?.close();
    esRef.current = null;
  }, []);

  const attach = useCallback(
    (id: string) => {
      closeStream();
      setConn('live');
      const es = new EventSource(`/api/admin/scrape/jobs/${id}/stream`);
      esRef.current = es;

      es.onmessage = (ev: MessageEvent<string>) => {
        try {
          const data = JSON.parse(ev.data) as JobEvent;
          if (data.type !== 'snapshot') return;
          setSnapshot(data.snapshot);
          if (data.snapshot.status !== 'running') {
            setConn('closed');
            closeStream();
            if (endedRef.current !== data.snapshot.id) {
              endedRef.current = data.snapshot.id;
              onJobEnd?.();
            }
          }
        } catch {
          // Abaikan frame yang tidak bisa di-parse.
        }
      };

      es.onerror = () => {
        // EventSource menutup otomatis setelah stream final; jangan tampilkan
        // error bila job memang sudah selesai.
        setConn((prev) => (prev === 'closed' ? prev : 'error'));
        closeStream();
      };
    },
    [closeStream, onJobEnd],
  );

  // Pulihkan job terakhir saat halaman dimuat / di-reload.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/scrape/jobs', { cache: 'no-store' });
        if (!res.ok) return;
        const body = (await res.json()) as { snapshot: JobSnapshot | null };
        if (cancelled || !body.snapshot) return;
        setSnapshot((prev) => prev ?? body.snapshot);
        if (body.snapshot.status === 'running') attach(body.snapshot.id);
      } catch {
        // Offline / belum login — biarkan UI kosong.
      }
    })();
    return () => {
      cancelled = true;
      closeStream();
    };
  }, [attach, closeStream]);

  const start = useCallback(
    async (input: { from: number; to: number; limit: number }) => {
      setError(null);
      try {
        const res = await fetch('/api/admin/scrape/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const body = (await res.json()) as {
          snapshot?: JobSnapshot | null;
          error?: string;
        };
        if (!res.ok) {
          setError(body.error ?? 'Gagal memulai job.');
          if (body.snapshot) setSnapshot(body.snapshot);
          return;
        }
        if (body.snapshot) {
          setSnapshot(body.snapshot);
          attach(body.snapshot.id);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Gagal memulai job.');
      }
    },
    [attach],
  );

  const cancel = useCallback(async () => {
    if (!snapshot) return;
    try {
      await fetch(`/api/admin/scrape/jobs/${snapshot.id}/cancel`, {
        method: 'POST',
      });
    } catch {
      // Abaikan: job tetap berhenti sendiri saat ID aktif selesai.
    }
  }, [snapshot]);

  // Bagikan handle ke induk supaya form batch bisa memicu job tanpa
  // menduplikasi state di dua komponen.
  useEffect(() => {
    onReady?.({ start, running });
  }, [onReady, running, start]);

  const elapsed = snapshot
    ? (snapshot.finishedAt ?? now) - snapshot.startedAt
    : 0;

  const totalTarget = useMemo(() => {
    if (!snapshot) return 0;
    const span = snapshot.to - snapshot.from + 1;
    return Math.min(span, snapshot.limit);
  }, [snapshot]);

  const pct = snapshot
    ? Math.min(100, Math.round((snapshot.processed / Math.max(1, totalTarget)) * 100))
    : 0;

  const activeRow = snapshot?.rows.find(
    (r) => TERMINAL.indexOf(r.stage) === -1,
  );

  return (
    <section className={styles.scConsole} aria-labelledby="sc-live">
      {/* ---------- Kepala konsol ---------- */}
      <div className={styles.scConsoleHead}>
        <div className={styles.scConsoleTitle}>
          <span
            className={`${styles.scLiveDot} ${
              running ? styles.scLiveDotOn : styles.scLiveDotOff
            }`}
            aria-hidden="true"
          />
          <h2 className={styles.scCardTitle} id="sc-live">
            Konsol scraping
          </h2>
          <span className={styles.scConsoleState} aria-live="polite">
            {running
              ? `Berjalan · ${fmtClock(snapshot!.startedAt)}`
              : snapshot
                ? snapshot.status === 'done'
                  ? 'Selesai'
                  : snapshot.status === 'cancelled'
                    ? 'Dihentikan'
                    : 'Gagal'
                : 'Siap'}
          </span>
        </div>

        <div className={styles.scConsoleActions}>
          {running ? (
            <button
              type="button"
              className={styles.btnGhost}
              onClick={cancel}
              title="Hentikan setelah ID yang sedang diproses selesai"
            >
              <IconStop />
              Hentikan
            </button>
          ) : (
            <span className={styles.scMuted}>
              {conn === 'live'
                ? 'Menyambung…'
                : snapshot
                  ? `Durasi ${fmtDuration(elapsed)}`
                  : 'Belum ada job'}
            </span>
          )}
        </div>
      </div>

      {error && (
        <p className={`${styles.scNotice} ${styles.scNoticeErr}`} role="alert">
          <IconAlert />
          <span>{error}</span>
        </p>
      )}

      {/* ---------- Metrik ---------- */}
      <div className={styles.scMetrics}>
        <div className={styles.scMetric}>
          <span className={styles.scMetricLabel}>Diproses</span>
          <span className={styles.scMetricValue}>
            {snapshot ? snapshot.processed : 0}
            <span className={styles.scMetricOf}>
              /{totalTarget || '—'}
            </span>
          </span>
        </div>
        <div className={styles.scMetric}>
          <span className={styles.scMetricLabel}>Diimpor</span>
          <span className={`${styles.scMetricValue} ${styles.scLiveOkText}`}>
            {snapshot?.counts.imported ?? 0}
          </span>
        </div>
        <div className={styles.scMetric}>
          <span className={styles.scMetricLabel}>Gambar</span>
          <span className={`${styles.scMetricValue} ${styles.scLiveOkText}`}>
            {snapshot?.imagesSaved ?? 0}
          </span>
        </div>
        <div className={styles.scMetric}>
          <span className={styles.scMetricLabel}>Dilewati</span>
          <span className={styles.scMetricValue}>
            {snapshot?.counts.skipped ?? 0}
          </span>
        </div>
        <div className={styles.scMetric}>
          <span className={styles.scMetricLabel}>Kosong</span>
          <span className={styles.scMetricValue}>
            {snapshot?.counts.missing ?? 0}
          </span>
        </div>
        <div className={styles.scMetric}>
          <span className={styles.scMetricLabel}>Gagal</span>
          <span
            className={`${styles.scMetricValue} ${
              (snapshot?.counts.failed ?? 0) > 0 ? styles.scLiveFailText : ''
            }`}
          >
            {snapshot?.counts.failed ?? 0}
          </span>
        </div>
        <div className={styles.scMetric}>
          <span className={styles.scMetricLabel}>Durasi</span>
          <span className={styles.scMetricValue}>{fmtDuration(elapsed)}</span>
        </div>
      </div>

      {/* ---------- Progres ---------- */}
      <div className={styles.scProgress}>
        <div
          className={styles.scProgressTrack}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label="Progres job"
        >
          <div
            className={`${styles.scProgressFill} ${
              running ? styles.scProgressLive : ''
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className={styles.scProgressMeta}>
          <span>
            {pct}% · ID {snapshot ? snapshot.cursor - 1 : 0} dari rentang{' '}
            {snapshot ? `${snapshot.from}–${snapshot.to}` : '—'}
          </span>
          <span>
            {activeRow
              ? `Sedang memproses #${activeRow.phonedbId}`
              : running
                ? 'Menyiapkan…'
                : snapshot?.nextFrom
                  ? `Lanjut dari #${snapshot.nextFrom}`
                  : 'Tidak ada antrean'}
          </span>
        </div>
      </div>

      {/* ---------- Feed live ---------- */}
      <div className={styles.scFeedWrap}>
        {snapshot && snapshot.rows.length > 0 ? (
          <ul className={styles.scFeed} aria-label="Aktivitas scraping">
            {[...snapshot.rows].reverse().map((row) => (
              <FeedRow key={row.phonedbId} row={row} />
            ))}
          </ul>
        ) : (
          <div className={styles.scEmpty}>
            <span className={styles.scEmptyIcon}>
              <IconPlay />
            </span>
            <p className={styles.scEmptyTitle}>Belum ada aktivitas</p>
            <p className={styles.scEmptyText}>
              Isi rentang ID lalu tekan <strong>Mulai batch</strong>. Setiap ID
              akan muncul di sini lengkap dengan gambar yang tersimpan.
            </p>
          </div>
        )}
      </div>

      {/* ---------- Penutup ---------- */}
      {snapshot && snapshot.status !== 'running' && (
        <div className={styles.scConsoleFoot}>
          <span>
            {snapshot.status === 'done'
              ? `Selesai dalam ${fmtDuration(elapsed)}`
              : snapshot.status === 'cancelled'
                ? 'Job dihentikan oleh pengguna'
                : 'Job berhenti karena error'}
            {snapshot.error ? ` — ${snapshot.error}` : ''}
          </span>
          {snapshot.nextFrom != null && (
            <span className={styles.scMuted}>
              ID berikutnya: <strong className={styles.numeric}>{snapshot.nextFrom}</strong>
            </span>
          )}
        </div>
      )}
    </section>
  );
}
