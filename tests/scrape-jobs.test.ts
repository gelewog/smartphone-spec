import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Uji mesin job scraping dengan dependensi yang di-mock.
 *
 * Fokus: kontrak yang dipakai UI — urutan tahap per ID, akumulasi gambar,
 * penanganan ID kosong/gagal, pembatasan limit, dan penolakan job ganda.
 *
 * Catatan: store job hidup di `globalThis` (bertahan lintas reload modul),
 * jadi setiap test harus membersihkannya agar job dari test sebelumnya tidak
 * memblokir job baru.
 */

const deviceFindUnique = vi.fn();
const fetchDeviceById = vi.fn();
const importMappedDevice = vi.fn();
const recordMissingIds = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    device: {
      findUnique: (...args: unknown[]) => deviceFindUnique(...args),
    },
  },
}));

vi.mock('@/lib/phonedb', () => ({
  fetchDeviceById: (...args: unknown[]) => fetchDeviceById(...args),
}));

vi.mock('@/lib/phonedb-import', () => ({
  importMappedDevice: (...args: unknown[]) => importMappedDevice(...args),
  importAndGroupDevice: async (...args: unknown[]) => {
    const res = (await importMappedDevice(...args)) as {
      model: string;
      images: string[];
    };
    return {
      ...res,
      variant: {
        parentId: null,
        parentSlug: null,
        variantCount: 0,
        variantSlugs: [],
        updated: 0,
      },
    };
  },
}));

vi.mock('@/lib/scrape-missing', () => ({
  recordMissingIds: (...args: unknown[]) => recordMissingIds(...args),
  readMissingIds: async () => [],
}));

import * as mod from '@/lib/scrape-jobs';

function detail(id: number, imageCount: number, name = `Device ${id}`) {
  return {
    phonedbId: id,
    slug: `device-${id}`,
    name,
    brandName: 'Acme',
    imageUrl: imageCount > 0 ? `https://img/${id}/0.jpg` : null,
    specs: {},
    mapped: {
      model: name,
      year: 2024,
      imageUrl: imageCount > 0 ? `https://img/${id}/0.jpg` : null,
      imageUrls: Array.from(
        { length: imageCount },
        (_, i) => `https://img/${id}/${i}.jpg`,
      ),
    },
  };
}

/** Tunggu sampai job mencapai status final (atau timeout). */
async function waitDone(id: string, timeoutMs = 4000) {
  const started = Date.now();
  for (;;) {
    const snap = mod.getJob(id);
    if (snap && snap.status !== 'running') return snap;
    if (Date.now() - started > timeoutMs) {
      throw new Error(`job ${id} tidak selesai dalam batas waktu`);
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** Tunggu sampai kondisi terpenuhi (polling pendek). */
async function waitFor(cond: () => boolean, timeoutMs = 2000) {
  const started = Date.now();
  while (!cond()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error('kondisi tidak terpenuhi dalam batas waktu');
    }
    await new Promise((r) => setTimeout(r, 5));
  }
}

/** Buang seluruh job yang tersisa agar test berikutnya mulai bersih. */
function clearStore(): void {
  const store = (
    globalThis as unknown as {
      __scrapeJobs?: { jobs: Map<string, unknown> };
    }
  ).__scrapeJobs;
  store?.jobs.clear();
}

beforeEach(() => {
  clearStore();
  deviceFindUnique.mockReset();
  fetchDeviceById.mockReset();
  importMappedDevice.mockReset();
  recordMissingIds.mockReset();
  recordMissingIds.mockResolvedValue(undefined);
  deviceFindUnique.mockResolvedValue(null);
});

afterEach(() => {
  clearStore();
  vi.clearAllMocks();
});

describe('startJob — validasi', () => {
  it('menolak rentang terbalik dengan status 400', () => {
    const res = mod.startJob({ from: 100, to: 50, limit: 5 });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(400);
    expect(res.error).toMatch(/tidak valid/i);
  });

  it('menolak from < 1', () => {
    const res = mod.startJob({ from: 0, to: 10, limit: 5 });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(400);
  });

  it('membatasi limit maksimum 50', async () => {
    fetchDeviceById.mockResolvedValue(detail(1, 0));
    importMappedDevice.mockResolvedValue({ model: 'X', images: [] });

    const res = mod.startJob({ from: 1, to: 1000, limit: 999 });
    expect(res.ok).toBe(true);
    expect(res.snapshot?.limit).toBe(50);
    await waitDone(res.snapshot!.id);
  });

  it('menolak job kedua saat masih ada job berjalan', async () => {
    const gate: { release: (() => void) | null } = { release: null };
    fetchDeviceById.mockImplementation(
      () =>
        new Promise((r) => {
          gate.release = () => r(detail(1, 0));
        }),
    );
    importMappedDevice.mockResolvedValue({ model: 'X', images: [] });

    const first = mod.startJob({ from: 1, to: 5, limit: 1 });
    expect(first.ok).toBe(true);

    // Job berjalan asinkron: tunggu sampai fetch benar-benar tertahan di
    // promise yang bisa kita lepas, baru cek penolakan job kedua.
    await waitFor(() => gate.release !== null);

    const second = mod.startJob({ from: 10, to: 20, limit: 1 });
    expect(second.ok).toBe(false);
    expect(second.status).toBe(409);
    expect(second.snapshot?.id).toBe(first.snapshot?.id);

    gate.release?.();
    await waitDone(first.snapshot!.id);
  });
});

describe('job — alur per ID', () => {
  it('menandai ID yang sudah ada sebagai skipped tanpa fetch', async () => {
    deviceFindUnique.mockResolvedValue({
      model: 'Lama',
      images: ['/uploads/a.jpg'],
    });

    const res = mod.startJob({ from: 7, to: 7, limit: 1 });
    const snap = await waitDone(res.snapshot!.id);

    expect(snap.rows).toHaveLength(1);
    expect(snap.rows[0].stage).toBe('skipped');
    expect(snap.rows[0].label).toBe('Lama');
    expect(snap.rows[0].images).toEqual(['/uploads/a.jpg']);
    expect(fetchDeviceById).not.toHaveBeenCalled();
    expect(snap.counts.skipped).toBe(1);
    // skipped tidak dihitung ke `processed`.
    expect(snap.processed).toBe(0);
  });

  it('menandai ID tanpa halaman sebagai missing dan mencatatnya', async () => {
    fetchDeviceById.mockResolvedValue(null);

    const res = mod.startJob({ from: 3, to: 3, limit: 1 });
    const snap = await waitDone(res.snapshot!.id);

    expect(snap.rows[0].stage).toBe('missing');
    expect(snap.counts.missing).toBe(1);
    expect(snap.processed).toBe(1);
    expect(recordMissingIds).toHaveBeenCalledWith([3]);
  });

  it('mencatat gambar yang tersimpan bertahap lalu imported', async () => {
    fetchDeviceById.mockResolvedValue(detail(5, 3));

    const stages: string[] = [];
    importMappedDevice.mockImplementation(
      async (
        _id: number,
        _m: unknown,
        _b: string,
        hooks: {
          onImagesStart?: (n: number) => void;
          onImageProgress?: (p: {
            done: number;
            total: number;
            saved: string[];
          }) => void;
          onSaving?: (images: string[]) => void;
        },
      ) => {
        hooks.onImagesStart?.(3);
        const saved: string[] = [];
        for (let i = 0; i < 3; i += 1) {
          saved.push(`/uploads/d5_${i}.jpg`);
          hooks.onImageProgress?.({
            done: i + 1,
            total: 3,
            saved: [...saved],
          });
        }
        hooks.onSaving?.(saved);
        return { model: 'Device 5', images: saved };
      },
    );

    const res = mod.startJob({ from: 5, to: 5, limit: 1 });
    const id = res.snapshot!.id;

    const unsubscribe = mod.subscribe(id, (ev) => {
      if (ev.type === 'snapshot') {
        stages.push(ev.snapshot.rows[0]?.stage ?? 'none');
      }
    });

    const snap = await waitDone(id);
    unsubscribe?.();

    // Tahap harus bergerak maju, bukan melompat langsung ke imported.
    expect(stages).toContain('fetching');
    expect(stages).toContain('downloading');
    expect(stages).toContain('saving');
    expect(stages[stages.length - 1]).toBe('imported');

    expect(snap.rows[0].stage).toBe('imported');
    expect(snap.rows[0].images).toHaveLength(3);
    expect(snap.rows[0].imageTotal).toBe(3);
    expect(snap.imagesSaved).toBe(3);
    expect(snap.counts.imported).toBe(1);
  });

  it('mencatat kegagalan fetch sebagai failed tanpa menghentikan job', async () => {
    fetchDeviceById
      .mockRejectedValueOnce(new Error('jaringan mati'))
      .mockResolvedValueOnce(detail(2, 0));
    importMappedDevice.mockResolvedValue({ model: 'Device 2', images: [] });

    const res = mod.startJob({ from: 1, to: 2, limit: 2 });
    const snap = await waitDone(res.snapshot!.id);

    expect(snap.rows).toHaveLength(2);
    expect(snap.rows[0].stage).toBe('failed');
    expect(snap.rows[0].message).toMatch(/jaringan mati/);
    expect(snap.rows[1].stage).toBe('imported');
    expect(snap.status).toBe('done');
  });

  it('memperlakukan P2002 saat simpan sebagai skipped', async () => {
    fetchDeviceById.mockResolvedValue(detail(9, 0));
    const err = Object.assign(new Error('unique'), { code: 'P2002' });
    importMappedDevice.mockRejectedValue(err);

    const res = mod.startJob({ from: 9, to: 9, limit: 1 });
    const snap = await waitDone(res.snapshot!.id);

    expect(snap.rows[0].stage).toBe('skipped');
    expect(snap.rows[0].message).toMatch(/proses lain/i);
  });

  it('berhenti saat limit tercapai dan melaporkan nextFrom', async () => {
    fetchDeviceById.mockImplementation(async (id: number) => detail(id, 0));
    importMappedDevice.mockImplementation(async (id: number) => ({
      model: `Device ${id}`,
      images: [],
    }));

    const res = mod.startJob({ from: 1, to: 100, limit: 2 });
    const snap = await waitDone(res.snapshot!.id);

    expect(snap.processed).toBe(2);
    expect(snap.limitReached).toBe(true);
    expect(snap.nextFrom).toBe(3);
    expect(snap.status).toBe('done');
  });

  it('nextFrom null bila rentang habis', async () => {
    fetchDeviceById.mockImplementation(async (id: number) => detail(id, 0));
    importMappedDevice.mockResolvedValue({ model: 'X', images: [] });

    const res = mod.startJob({ from: 1, to: 2, limit: 10 });
    const snap = await waitDone(res.snapshot!.id);

    expect(snap.nextFrom).toBeNull();
    expect(snap.limitReached).toBe(false);
  });
});

describe('job — pembatalan', () => {
  it('menghentikan job setelah ID aktif selesai', async () => {
    const gate: { release: (() => void) | null } = { release: null };
    fetchDeviceById.mockImplementationOnce(
      () =>
        new Promise((r) => {
          gate.release = () => r(detail(1, 0));
        }),
    );
    importMappedDevice.mockResolvedValue({ model: 'Device 1', images: [] });

    const res = mod.startJob({ from: 1, to: 10, limit: 10 });
    const id = res.snapshot!.id;

    await waitFor(() => gate.release !== null);

    expect(mod.requestCancel(id)).toBe(true);
    gate.release?.();

    const snap = await waitDone(id);
    expect(snap.status).toBe('cancelled');
    // Hanya ID pertama yang diproses.
    expect(snap.rows).toHaveLength(1);
    expect(snap.nextFrom).toBe(2);
  });

  it('requestCancel mengembalikan false untuk job tak dikenal', () => {
    expect(mod.requestCancel('tidak-ada')).toBe(false);
  });
});

describe('subscribe', () => {
  it('mengirim snapshot awal segera setelah berlangganan', async () => {
    deviceFindUnique.mockResolvedValue({ model: 'Lama', images: [] });

    const res = mod.startJob({ from: 1, to: 1, limit: 1 });
    const id = res.snapshot!.id;

    const received: string[] = [];
    const unsub = mod.subscribe(id, (ev) => {
      if (ev.type === 'snapshot') received.push(ev.snapshot.status);
    });

    expect(received.length).toBeGreaterThan(0);
    unsub?.();
    await waitDone(id);
  });

  it('mengembalikan null untuk job tak dikenal', () => {
    expect(mod.subscribe('tidak-ada', () => {})).toBeNull();
  });
});
