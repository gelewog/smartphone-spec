/**
 * Pembacaan & penulisan tabel `FxRate` — lapisan database untuk kurs.
 *
 * Dipisah dari `fx.ts` (murni) dengan alasan yang sama seperti
 * `variant-apply.ts` dipisah dari `variant-group.ts`: modul ini menerima
 * `client` Prisma sebagai parameter, sehingga bisa dipakai dari dua jalur —
 * RSC/server action (`@/lib/prisma`) dan script CLI (`scripts/fetch_fx.ts`
 * yang membuat PrismaClient sendiri di bawah `tsx`).
 *
 * Modul ini TIDAK mengimpor `@/lib/prisma` dan TIDAK mengimpor `server-only`,
 * supaya `tsx scripts/fetch_fx.ts` tidak gagal saat runtime.
 */
import type { PrismaClient } from '@prisma/client';
import {
  EMPTY_FX,
  FX_STALE_DAYS,
  fxAgeDays,
  type FxContext,
  type ParsedFx,
} from './fx';
import { toNumberOrNull, type Numeric } from './price';

type Db = Pick<PrismaClient, 'fxRate'>;

/**
 * Muat kurs segar dari tabel `FxRate`.
 *
 * Selalu mengembalikan objek (bukan `null`) supaya pemanggil tidak perlu
 * menulis `?.rates ?? {}` di setiap tempat. Kegagalan DB juga menghasilkan
 * peta kosong: konversi berhenti, harga referensi tetap tampil apa adanya.
 * Melempar error di sini akan mematikan halaman katalog hanya karena tabel
 * kurs kosong — harga bukan alasan yang cukup untuk 500.
 */
export async function loadFxRates(
  client: Db,
  now: Date = new Date(),
): Promise<FxContext> {
  let rows: { code: string; rateToIdr: unknown; fetchedAt: Date }[];
  try {
    rows = await client.fxRate.findMany({
      select: { code: true, rateToIdr: true, fetchedAt: true },
    });
  } catch {
    return EMPTY_FX;
  }

  const rates: Record<string, number> = {};
  const stale: string[] = [];
  let oldest: Date | null = null;

  for (const row of rows) {
    const rate = toNumberOrNull(row.rateToIdr as Numeric);
    if (rate === null || rate <= 0) continue;
    if (fxAgeDays(row.fetchedAt, now) >= FX_STALE_DAYS) {
      stale.push(row.code);
      continue;
    }
    rates[row.code] = rate;
    if (oldest === null || row.fetchedAt < oldest) oldest = row.fetchedAt;
  }

  return {
    rates,
    stale,
    asOf: oldest ? oldest.toISOString().slice(0, 10) : null,
  };
}

/**
 * Tulis hasil fetch ke tabel `FxRate`.
 *
 * `upsert` per baris, bukan `deleteMany` + `createMany`: kurs yang sudah ada
 * tapi tidak muncul di jawaban API (mis. mata uang yang dihapus dari daftar)
 * harus tetap ada. Menghapusnya akan membuat konversi perangkat lama
 * mendadak jadi `null` tanpa ada yang mengubah data perangkatnya.
 *
 * Mengembalikan jumlah baris yang ditulis supaya script bisa melaporkan hasil
 * nyata, bukan asumsi.
 */
export async function saveFxRates(
  client: Db,
  parsed: ParsedFx,
  source: string,
): Promise<number> {
  const entries = Object.entries(parsed.rates);
  if (entries.length === 0) return 0;

  let written = 0;
  for (const [code, rateToIdr] of entries) {
    await client.fxRate.upsert({
      where: { code },
      create: {
        code,
        rateToIdr,
        source,
        fetchedAt: parsed.fetchedAt,
      },
      update: {
        rateToIdr,
        source,
        fetchedAt: parsed.fetchedAt,
      },
    });
    written += 1;
  }
  return written;
}
