import 'server-only';
import { randomUUID } from 'crypto';
import { prisma } from '@/lib/prisma';
import { fetchDeviceById } from '@/lib/phonedb';
import { importAndGroupDevice } from '@/lib/phonedb-import';
import { recordMissingIds } from '@/lib/scrape-missing';
import type {
  JobCounts,
  JobEvent,
  JobRow,
  JobSnapshot,
} from '@/lib/scrape-types';

/**
 * Mesin job scraping.
 *
 * Kenapa bukan server action: server action hanya mengembalikan SATU nilai di
 * akhir, sehingga UI tidak bisa menampilkan progres per-ID. Job di sini
 * berjalan di background proses Node dan mem-publish snapshot ke subscriber
 * SSE setiap ada perubahan, jadi halaman bisa menampilkan tiap ID secara live.
 */

const MAX_LIMIT = 50;
const MAX_JOBS_KEPT = 20;
/** Job yang tidak ada subscriber-nya tetap disimpan selama ini (ms). */
const JOB_TTL_MS = 30 * 60 * 1000;

type Listener = (event: JobEvent) => void;

interface Job {
  snapshot: JobSnapshot;
  listeners: Set<Listener>;
  cancelRequested: boolean;
  touchedAt: number;
}

interface JobStore {
  jobs: Map<string, Job>;
}

const globalForJobs = globalThis as unknown as { __scrapeJobs?: JobStore };
const store: JobStore = (globalForJobs.__scrapeJobs ??= { jobs: new Map() });

function prune(): void {
  const now = Date.now();
  const entries = [...store.jobs.entries()].sort(
    (a, b) => a[1].touchedAt - b[1].touchedAt,
  );
  for (const [id, job] of entries) {
    if (store.jobs.size <= MAX_JOBS_KEPT && now - job.touchedAt < JOB_TTL_MS) break;
    if (job.listeners.size > 0) continue; // masih ditonton, jangan buang
    store.jobs.delete(id);
  }
}

function countsOf(rows: JobRow[]): JobCounts {
  const counts: JobCounts = { imported: 0, skipped: 0, missing: 0, failed: 0 };
  for (const r of rows) {
    if (r.stage === 'imported') counts.imported += 1;
    else if (r.stage === 'skipped') counts.skipped += 1;
    else if (r.stage === 'missing') counts.missing += 1;
    else if (r.stage === 'failed') counts.failed += 1;
  }
  return counts;
}

function publish(job: Job): void {
  job.touchedAt = Date.now();
  job.snapshot.counts = countsOf(job.snapshot.rows);
  job.snapshot.imagesSaved = job.snapshot.rows.reduce(
    (n, r) => n + r.images.length,
    0,
  );
  const event: JobEvent = { type: 'snapshot', snapshot: job.snapshot };
  for (const listener of job.listeners) {
    try {
      listener(event);
    } catch {
      // Subscriber yang sudah putus tidak boleh menghentikan job.
    }
  }
}

/** Ambil snapshot job (atau null bila tidak ada / sudah dibuang). */
export function getJob(id: string): JobSnapshot | null {
  const job = store.jobs.get(id);
  return job ? job.snapshot : null;
}

/** Job terbaru — dipakai halaman untuk memulihkan tampilan setelah reload. */
export function latestJob(): JobSnapshot | null {
  let best: Job | null = null;
  for (const job of store.jobs.values()) {
    if (!best || job.snapshot.startedAt > best.snapshot.startedAt) best = job;
  }
  return best ? best.snapshot : null;
}

export function requestCancel(id: string): boolean {
  const job = store.jobs.get(id);
  if (!job || job.snapshot.status !== 'running') return false;
  job.cancelRequested = true;
  return true;
}

/** Berlangganan event job. Mengembalikan fungsi unsubscribe. */
export function subscribe(id: string, listener: Listener): (() => void) | null {
  const job = store.jobs.get(id);
  if (!job) return null;
  job.listeners.add(listener);
  job.touchedAt = Date.now();
  // Kirim kondisi terkini segera supaya klien tidak menunggu perubahan berikut.
  listener({ type: 'snapshot', snapshot: job.snapshot });
  return () => {
    job.listeners.delete(listener);
    job.touchedAt = Date.now();
  };
}

export interface StartJobInput {
  from: number;
  to: number;
  limit: number;
}

export interface StartJobResult {
  ok: boolean;
  error?: string;
  /** Kode HTTP yang cocok: 400 untuk input salah, 409 untuk job bentrok. */
  status?: number;
  snapshot?: JobSnapshot;
}

/**
 * Mulai job baru. Job berjalan tanpa ditunggu (fire-and-forget) — pemanggil
 * langsung menerima snapshot awal, lalu mengikuti progres lewat SSE.
 */
export function startJob(input: StartJobInput): StartJobResult {
  const from = Math.floor(input.from);
  const to = Math.floor(input.to);
  const limit = Math.min(Math.max(Math.floor(input.limit) || 10, 1), MAX_LIMIT);

  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 1 || to < from) {
    return { ok: false, status: 400, error: 'Rentang ID tidak valid.' };
  }

  // Satu job aktif pada satu waktu: scraping memukul situs pihak ketiga dan
  // menulis ke folder upload yang sama, jadi paralel hanya menambah risiko.
  for (const job of store.jobs.values()) {
    if (job.snapshot.status === 'running') {
      return {
        ok: false,
        status: 409,
        error: 'Masih ada job yang berjalan. Tunggu sampai selesai atau hentikan dulu.',
        snapshot: job.snapshot,
      };
    }
  }

  const snapshot: JobSnapshot = {
    id: randomUUID(),
    status: 'running',
    from,
    to,
    limit,
    cursor: from,
    processed: 0,
    rows: [],
    counts: { imported: 0, skipped: 0, missing: 0, failed: 0 },
    imagesSaved: 0,
    startedAt: Date.now(),
    nextFrom: from,
    limitReached: false,
  };

  const job: Job = {
    snapshot,
    listeners: new Set(),
    cancelRequested: false,
    touchedAt: Date.now(),
  };
  store.jobs.set(snapshot.id, job);
  prune();

  void runJob(job).catch((e: unknown) => {
    job.snapshot.status = 'failed';
    job.snapshot.error = e instanceof Error ? e.message : 'Job gagal.';
    job.snapshot.finishedAt = Date.now();
    publish(job);
  });

  return { ok: true, snapshot };
}

async function runJob(job: Job): Promise<void> {
  const { snapshot } = job;
  const rows = new Map<number, JobRow>();
  const missing: number[] = [];

  const addRow = (row: JobRow): JobRow => {
    rows.set(row.phonedbId, row);
    snapshot.rows = [...rows.values()];
    return row;
  };

  const patchRow = (id: number, patch: Partial<JobRow>): void => {
    const row = rows.get(id);
    if (!row) return;
    Object.assign(row, patch);
    snapshot.rows = [...rows.values()];
    publish(job);
  };

  try {
    while (snapshot.cursor <= snapshot.to && snapshot.processed < snapshot.limit) {
      if (job.cancelRequested) {
        snapshot.status = 'cancelled';
        break;
      }

      const id = snapshot.cursor;
      snapshot.cursor += 1;

      const existing = await prisma.device.findUnique({
        where: { phonedbId: id },
        select: { model: true, images: true },
      });
      if (existing) {
        addRow({
          phonedbId: id,
          stage: 'skipped',
          label: existing.model,
          message: 'Sudah ada di database.',
          images: existing.images,
          imageTotal: existing.images.length,
          finishedAt: Date.now(),
        });
        publish(job);
        continue;
      }

      snapshot.processed += 1;
      addRow({
        phonedbId: id,
        stage: 'fetching',
        images: [],
        imageTotal: 0,
        startedAt: Date.now(),
      });
      publish(job);

      let detail;
      try {
        detail = await fetchDeviceById(id);
      } catch (e) {
        patchRow(id, {
          stage: 'failed',
          message: e instanceof Error ? e.message : 'Gagal mengambil halaman.',
          finishedAt: Date.now(),
        });
        continue;
      }

      if (!detail) {
        patchRow(id, { stage: 'missing', finishedAt: Date.now() });
        missing.push(id);
        publish(job);
        continue;
      }

      patchRow(id, {
        label: detail.name,
        imageTotal: detail.mapped.imageUrls.length,
        stage: detail.mapped.imageUrls.length > 0 ? 'downloading' : 'saving',
      });

      try {
        const { model, images } = await importAndGroupDevice(
          id,
          detail.mapped,
          detail.brandName,
          {
            onImagesStart: (total) => {
              patchRow(id, { stage: 'downloading', imageTotal: total });
            },
            onImageProgress: (p) => {
              // Gambar yang sudah tersimpan ditampilkan bertahap agar user
              // melihat gallery terbentuk, bukan menunggu di akhir.
              patchRow(id, { images: p.saved, imageTotal: p.total });
            },
            onSaving: (images) => {
              patchRow(id, { stage: 'saving', images });
            },
          },
        );
        patchRow(id, {
          stage: 'imported',
          label: model,
          images,
          imageTotal: images.length,
          finishedAt: Date.now(),
        });
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === 'P2002') {
          patchRow(id, {
            stage: 'skipped',
            message: 'Sudah diimpor oleh proses lain.',
            finishedAt: Date.now(),
          });
        } else {
          patchRow(id, {
            stage: 'failed',
            message: e instanceof Error ? e.message : 'Gagal menyimpan.',
            finishedAt: Date.now(),
          });
        }
      }
    }

    if (snapshot.status === 'running') {
      snapshot.limitReached =
        snapshot.processed >= snapshot.limit && snapshot.cursor <= snapshot.to;
      snapshot.status = 'done';
    }
  } catch (e) {
    snapshot.status = 'failed';
    snapshot.error = e instanceof Error ? e.message : 'Job gagal.';
  } finally {
    snapshot.finishedAt = Date.now();
    snapshot.nextFrom = snapshot.cursor <= snapshot.to ? snapshot.cursor : null;
    await recordMissingIds(missing).catch(() => {});
    publish(job);
  }
}
