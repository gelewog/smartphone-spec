/**
 * Tipe bersama untuk job scraping phonedb.
 *
 * File ini sengaja TANPA `server-only` dan tanpa dependensi Node, karena
 * diimpor juga oleh komponen klien (ScrapeClient) untuk mengetik payload SSE.
 */

/** Tahapan satu ID di dalam job. */
export type JobStage =
  | 'fetching' // sedang mengambil halaman detail
  | 'downloading' // sedang mengunduh gambar (utama + gallery)
  | 'saving' // sedang menulis ke database
  | 'imported'
  | 'skipped'
  | 'missing'
  | 'failed';

export type JobStatus = 'running' | 'done' | 'failed' | 'cancelled';

export interface JobRow {
  phonedbId: number;
  stage: JobStage;
  /** Nama perangkat (bila sudah diketahui). */
  label?: string;
  message?: string;
  /** Path publik gambar yang sudah tersimpan, mis. `/uploads/x.jpg`. */
  images: string[];
  /** Jumlah URL gambar yang ditemukan di halaman detail. */
  imageTotal: number;
  startedAt?: number;
  finishedAt?: number;
}

export interface ScrapeInfo {
  firstId: number;
  latestId: number;
  imported: number;
  remaining: number;
}

export interface JobCounts {
  imported: number;
  skipped: number;
  missing: number;
  failed: number;
}

export interface JobSnapshot {
  id: string;
  status: JobStatus;
  from: number;
  to: number;
  limit: number;
  /** ID berikutnya yang akan dipindai. */
  cursor: number;
  /** Jumlah ID yang benar-benar diproses (imported + missing + failed). */
  processed: number;
  rows: JobRow[];
  counts: JobCounts;
  /** Total gambar yang berhasil disimpan pada job ini. */
  imagesSaved: number;
  startedAt: number;
  finishedAt?: number;
  error?: string;
  /** ID lanjutan bila rentang belum habis (null bila selesai). */
  nextFrom: number | null;
  /** true bila job dihentikan karena `limit` tercapai, bukan karena rentang habis. */
  limitReached: boolean;
}

/** Pesan yang dikirim lewat SSE. */
export type JobEvent =
  | { type: 'snapshot'; snapshot: JobSnapshot }
  | { type: 'ping'; at: number };

export const STAGE_LABEL: Record<JobStage, string> = {
  fetching: 'Mengambil',
  downloading: 'Unduh gambar',
  saving: 'Menyimpan',
  imported: 'Diimpor',
  skipped: 'Dilewati',
  missing: 'Tidak ada',
  failed: 'Gagal',
};

