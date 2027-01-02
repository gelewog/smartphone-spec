import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

/**
 * Test untuk `scripts/qa/check-trgm-index.py`.
 *
 * Kenapa perlu diuji
 * ------------------
 * Skrip ini satu-satunya yang memverifikasi index trigram masih ada, karena
 * `prisma migrate status` tidak bisa melihat index `USING gin (col gin_trgm_ops)`
 * sama sekali — dan `prisma db push` menghapusnya tanpa peringatan.
 *
 * Dua bug yang pernah terjadi dan harus dijaga oleh test ini:
 *
 *  1. `EXPECTED` hanya memuat tiga dari empat kolom yang dicari
 *     `fuzzy-search-sql.ts` — `Device.slug` tidak pernah diperiksa, sehingga
 *     checker melaporkan "Semua index trigram ada" padahal satu kolom yang
 *     dipakai predikat tidak ter-index. Bug ini tidak menimbulkan error, hanya
 *     satu cabang BitmapOr hilang dan query jatuh ke seq scan.
 *
 *  2. Mode `--explain` meloloskan pemeriksaan palsu. Dengan hanya
 *     `enable_seqscan=off`, planner bisa memindai index btree lain
 *     (`Device_canonical_name_idx`, `Brand_name_key`) SELURUHNYA lalu
 *     memfilter baris. Plan-nya menyebut nama index tetapi tanpa `Index Cond`.
 *     Pemeriksaan lama hanya mencari nama index + "Bitmap Index Scan"/"Index
 *     Scan", jadi lolos. Sekarang indexscan/indexonlyscan juga dimatikan dan
 *     `Index Cond` wajib ada.
 */

const ROOT = join(__dirname, '..');
const SRC = readFileSync(
  join(ROOT, 'scripts/qa/check-trgm-index.py'),
  'utf8',
);
const SQL_SRC = readFileSync(join(ROOT, 'src/lib/fuzzy-search-sql.ts'), 'utf8');

/** Isi badan sebuah fungsi `export function <name>` di fuzzy-search-sql.ts. */
function functionBody(name: string): string {
  const start = SQL_SRC.indexOf(`export function ${name}`);
  expect(start, `fungsi ${name} tidak ditemukan`).toBeGreaterThan(-1);
  const end = SQL_SRC.indexOf('\n}', start);
  return SQL_SRC.slice(start, end);
}

/** Entri `("idx_...", "Device", "kolom")` dari literal EXPECTED. */
function expectedIndexes(): { index: string; table: string; column: string }[] {
  const start = SRC.indexOf('EXPECTED = [');
  expect(start, 'EXPECTED tidak ditemukan').toBeGreaterThan(-1);
  const block = SRC.slice(start, SRC.indexOf('\n]', start));
  return [...block.matchAll(/\(\s*"(idx_\w+)",\s*"(\w+)",\s*"(\w+)"/g)].map(
    (match) => ({ index: match[1], table: match[2], column: match[3] }),
  );
}

/** Kolom `d.<col>` / `b.<col>` yang disebut sebuah predikat. */
function predicateColumns(body: string): string[] {
  const cols = [...body.matchAll(/\b([db])\.(\w+)/g)].map((match) => match[2]);
  return [...new Set(cols)].sort();
}

describe('check-trgm-index — cakupan EXPECTED', () => {
  it('setiap kolom di deviceMatchPredicate punya index yang diperiksa', () => {
    // Satu cabang tanpa index membatalkan BitmapOr untuk SEMUA cabang lain,
    // jadi daftar ini tidak boleh ketinggalan satu kolom pun.
    const columns = predicateColumns(functionBody('deviceMatchPredicate'));
    expect(columns).toEqual(['canonical_name', 'model', 'slug']);

    const indexed = expectedIndexes()
      .filter((entry) => entry.table === 'Device')
      .map((entry) => entry.column)
      .sort();

    expect(indexed).toEqual(columns);
  });

  it('setiap kolom di brandMatchPredicate punya index yang diperiksa', () => {
    const columns = predicateColumns(functionBody('brandMatchPredicate'));
    expect(columns).toEqual(['name']);

    const indexed = expectedIndexes()
      .filter((entry) => entry.table === 'Brand')
      .map((entry) => entry.column)
      .sort();

    expect(indexed).toEqual(columns);
  });

  it('memeriksa Device.slug — regresi yang pernah lolos', () => {
    const entries = expectedIndexes();
    expect(entries.map((entry) => entry.index)).toContain('idx_device_slug_gin');
    expect(
      entries.some(
        (entry) => entry.table === 'Device' && entry.column === 'slug',
      ),
    ).toBe(true);
  });

  it('query metadata mencari semua index yang diharapkan', () => {
    // Kalau nama index ada di EXPECTED tetapi tidak ada di klausa `IN (...)`,
    // ia akan selalu dilaporkan HILANG meski index-nya ada.
    const start = SRC.indexOf('SELECT c.relname AS index_name');
    expect(start).toBeGreaterThan(-1);
    const query = SRC.slice(start, SRC.indexOf('"""', start));

    for (const entry of expectedIndexes()) {
      expect(query, `${entry.index} tidak dicari di query`).toContain(
        `'${entry.index}'`,
      );
    }
  });
});

describe('check-trgm-index — mode --explain tidak boleh lolos palsu', () => {
  it('mematikan seqscan, indexscan, dan indexonlyscan', () => {
    const explainBlock = SRC.slice(SRC.indexOf('if args.explain:'));
    expect(explainBlock).toMatch(/SET enable_seqscan\s*=\s*off/);
    expect(explainBlock).toMatch(/SET enable_indexscan\s*=\s*off/);
    expect(explainBlock).toMatch(/SET enable_indexonlyscan\s*=\s*off/);
  });

  it('mewajibkan Index Cond, bukan sekadar nama index muncul di plan', () => {
    expect(SRC).toMatch(/has_index_cond\s*=\s*"index cond"\s+in\s+lowered/);
    // Lulus hanya jika nama index DAN Index Cond sama-sama ada.
    expect(SRC).toMatch(/if used and has_index_cond:/);
  });

  it('melaporkan kegagalan saat index dipindai penuh tanpa Index Cond', () => {
    expect(SRC).toMatch(/elif used and not has_index_cond:/);
    expect(SRC).toMatch(/problems\.append\(f"\{name\} tidak memakai Index Cond"\)/);
  });

  it('tidak lagi meloloskan plan hanya karena ada "Bitmap Index Scan"', () => {
    // Heuristik lama: nama index + salah satu string ini = OK. Itu yang
    // membuat btree full-scan dianggap bukti index trigram dipakai.
    expect(SRC).not.toMatch(
      /name\.lower\(\) in lowered and \(\s*\n\s*"bitmap index scan" in lowered/,
    );
  });
});

describe('check-trgm-index — pesan dan exit code', () => {
  it('menunjuk perbaikan yang benar-benar ada (prisma migrate deploy)', () => {
    // Pesan lama menunjuk `scripts/qa/apply-trgm-index.py` yang tidak pernah
    // ada, jadi pengguna diarahkan ke berkas hantu.
    expect(SRC).not.toMatch(/apply-trgm-index\.py/);
    expect(SRC).toMatch(/npx prisma migrate deploy/);
  });

  it('memberi exit 1 saat ada masalah dan 0 saat bersih', () => {
    expect(SRC).toMatch(/if problems:[\s\S]*?return 1/);
    expect(SRC).toMatch(/Semua index trigram ada\.[\s\S]*?return 0/);
  });

  it('mendokumentasikan bahwa GUC trgm tidak selalu terdaftar', () => {
    // Jebakan nyata: di sesi yang belum memuat library trgm,
    // current_setting('pg_trgm.*') melempar "unrecognized configuration
    // parameter", bukan mengembalikan default. Skrip verifikasi harus
    // memanaskan modul lebih dulu.
    const verify = readFileSync(
      join(ROOT, 'scripts/qa/verify-fuzzy-live.ts'),
      'utf8',
    );
    expect(verify).toMatch(/similarity\('x',\s*'x'\)/);
    expect(verify).toMatch(/unrecognized configuration parameter/);
  });
});
