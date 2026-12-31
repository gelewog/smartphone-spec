import { describe, it, expect } from 'vitest';
import { loadFxRates, saveFxRates } from '@/lib/fx-db';
import { FX_STALE_DAYS, EMPTY_FX, type ParsedFx } from '@/lib/fx';

/**
 * `fx-db.ts` adalah lapisan yang menentukan kurs MANA yang masuk ke UI.
 * `tests/fx.test.ts` menguji `fx.ts` (murni) saja, jadi tanpa file ini
 * tiga perilaku penting tidak terkunci oleh test:
 *
 *  1. Tabel kosong / DB error TIDAK boleh melempar — halaman katalog tidak
 *     boleh 500 hanya karena kurs belum di-fetch.
 *  2. Kurs basi (>= FX_STALE_DAYS) harus dipisah ke `stale`, bukan dipakai
 *     diam-diam untuk menghitung Rupiah.
 *  3. `saveFxRates` memakai upsert per baris — kurs lama yang tidak muncul
 *     di jawaban API tidak boleh terhapus, karena itu akan membuat konversi
 *     perangkat lama mendadak jadi `null` tanpa ada data perangkat berubah.
 */

const NOW = new Date('2026-12-25T00:00:00Z');

function daysAgo(n: number): Date {
  return new Date(NOW.getTime() - n * 86_400_000);
}

type Row = { code: string; rateToIdr: unknown; fetchedAt: Date };

/** Tiruan `pick(client, 'fxRate')` — cukup bentuk yang dipakai `fx-db.ts`. */
function fakeClient(rows: Row[] | Error, sink?: { upserts: unknown[] }) {
  return {
    fxRate: {
      findMany: async () => {
        if (rows instanceof Error) throw rows;
        return rows;
      },
      upsert: async (args: unknown) => {
        sink?.upserts.push(args);
        return args;
      },
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

describe('loadFxRates', () => {
  it('memisahkan kurs segar dan kurs basi berdasarkan FX_STALE_DAYS', async () => {
    const fx = await loadFxRates(
      fakeClient([
        { code: 'GBP', rateToIdr: 23809.52381, fetchedAt: daysAgo(1) },
        { code: 'USD', rateToIdr: 18518.518519, fetchedAt: daysAgo(FX_STALE_DAYS) },
      ]),
      NOW,
    );

    expect(fx.rates.GBP).toBeCloseTo(23809.52381, 5);
    expect(fx.rates.USD).toBeUndefined();
    expect(fx.stale).toEqual(['USD']);
    expect(fx.asOf).toBe('2026-12-24');
  });

  it('tidak melempar dan mengembalikan EMPTY_FX bila tabel tidak bisa dibaca', async () => {
    const fx = await loadFxRates(fakeClient(new Error('relation does not exist')), NOW);
    expect(fx).toEqual(EMPTY_FX);
  });

  it('mengembalikan peta kosong untuk tabel kosong (bukan null)', async () => {
    const fx = await loadFxRates(fakeClient([]), NOW);
    expect(fx).toEqual({ rates: {}, stale: [], asOf: null });
  });

  it('melewati kurs nol, negatif, dan tidak valid alih-alih menyimpannya', async () => {
    const fx = await loadFxRates(
      fakeClient([
        { code: 'ZERO', rateToIdr: 0, fetchedAt: daysAgo(1) },
        { code: 'NEG', rateToIdr: -5, fetchedAt: daysAgo(1) },
        { code: 'JUNK', rateToIdr: 'bukan-angka', fetchedAt: daysAgo(1) },
        { code: 'GBP', rateToIdr: 23809.5, fetchedAt: daysAgo(1) },
      ]),
      NOW,
    );
    expect(Object.keys(fx.rates)).toEqual(['GBP']);
    expect(fx.stale).toEqual([]);
  });

  it('menerima Decimal Prisma (punya toNumber()) dari kolom numeric(18,6)', async () => {
    const decimal = { toNumber: () => 198.255353 };
    const fx = await loadFxRates(
      fakeClient([{ code: 'INR', rateToIdr: decimal, fetchedAt: daysAgo(0) }]),
      NOW,
    );
    expect(fx.rates.INR).toBeCloseTo(198.255353, 6);
  });

  it('asOf memakai tanggal kurs tertua yang DIPAKAI, bukan yang dibuang', async () => {
    const fx = await loadFxRates(
      fakeClient([
        { code: 'GBP', rateToIdr: 23809.5, fetchedAt: daysAgo(3) },
        { code: 'USD', rateToIdr: 18518.5, fetchedAt: daysAgo(2) },
        { code: 'JPY', rateToIdr: 113.7, fetchedAt: daysAgo(60) }, // basi
      ]),
      NOW,
    );
    expect(fx.asOf).toBe('2026-12-22');
    expect(fx.stale).toEqual(['JPY']);
  });
});

describe('saveFxRates', () => {
  const parsed: ParsedFx = {
    rates: { GBP: 23809.5, USD: 18518.5 },
    fetchedAt: NOW,
    missing: ['VND'],
  };

  it('menulis satu upsert per kurs dan mengembalikan jumlah sebenarnya', async () => {
    const sink = { upserts: [] as unknown[] };
    const written = await saveFxRates(fakeClient([], sink), parsed, 'er-api');

    expect(written).toBe(2);
    expect(sink.upserts).toHaveLength(2);
    const first = sink.upserts[0] as {
      where: { code: string };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    };
    expect(first.where).toEqual({ code: 'GBP' });
    expect(first.create).toMatchObject({ code: 'GBP', rateToIdr: 23809.5, source: 'er-api' });
    expect(first.update).toMatchObject({ rateToIdr: 23809.5, source: 'er-api' });
  });

  it('memakai upsert (bukan delete/create) supaya kurs lain tidak terhapus', async () => {
    const sink = { upserts: [] as unknown[] };
    const client = fakeClient([], sink);
    // Kalau implementasi diam-diam menambah deleteMany, ia tidak ada di fake ini
    // sehingga akan melempar — kegagalan yang kita inginkan terlihat.
    await saveFxRates(client, parsed, 'er-api');
    expect(sink.upserts).toHaveLength(2);
    expect('deleteMany' in client.fxRate).toBe(false);
  });

  it('mengembalikan 0 dan tidak menulis apa pun bila tidak ada kurs valid', async () => {
    const sink = { upserts: [] as unknown[] };
    const written = await saveFxRates(
      fakeClient([], sink),
      { rates: {}, fetchedAt: NOW, missing: ['GBP'] },
      'er-api',
    );
    expect(written).toBe(0);
    expect(sink.upserts).toHaveLength(0);
  });
});
