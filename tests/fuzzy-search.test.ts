import { describe, it, expect } from 'vitest';
import {
  MIN_QUERY_LENGTH,
  buildFuzzyWhere,
  escapeLike,
  fuzzyTokens,
  fuzzySearchQuery,
  fuzzySlugQuery,
  WORD_SIMILARITY_THRESHOLD,
} from '@/lib/fuzzy-search';

/**
 * Test ini menjaga satu hal yang mudah salah tanpa terlihat: bahwa setiap
 * cabang `OR` di pencarian benar-benar mempersempit hasil.
 *
 * Bug yang pernah lolos: `{ canonicalName: { not: null } }` dimasukkan ke
 * dalam `OR` sebagai "fuzzy match". Cabang itu tidak memakai `q` sama sekali,
 * jadi ia cocok dengan SEMUA device yang punya nama kanonik — artinya query
 * apa pun (>= 2 huruf) mengembalikan 8 device acak. Halamannya tetap tampak
 * wajar, jadi tidak ada yang curiga. Yang menangkapnya hanya test seperti ini.
 */

describe.each([
  ['autocomplete', fuzzySearchQuery],
  ['katalog', fuzzySlugQuery],
])('query %s', (_name, buildQuery) => {
  it('memakai word_similarity untuk galxy pada filter dan peringkat', () => {
    const query = buildQuery('galxy', 8);
    expect(query.text.split('word_similarity(')).toHaveLength(7);
    for (const field of ['d.model', "COALESCE(d.canonical_name, '')", 'b.name']) {
      expect(query.text.split(`, ${field})`).length).toBeGreaterThanOrEqual(3);
    }
    expect(query.text).toContain('similarity(d.model,');
    expect(query.text).toContain('ILIKE');
    expect(query.text).not.toContain('galxy');
    expect(query.values).toContain('galxy');
    expect(query.values).toContain(WORD_SIMILARITY_THRESHOLD);
  });
});

/** Ambil semua nilai primitif dari sebuah pohon where, untuk inspeksi. */
function collectLeaves(node: unknown, out: unknown[] = []): unknown[] {
  if (node === null || typeof node !== 'object') {
    out.push(node);
    return out;
  }
  for (const value of Object.values(node as Record<string, unknown>)) {
    collectLeaves(value, out);
  }
  return out;
}

describe('fuzzyTokens', () => {
  it('memecah query menjadi kata, bukan satu string utuh', () => {
    // "ipone 16" harus jadi dua token: pencarian per-kata inilah yang membuat
    // typo satu kata tetap menemukan device-nya.
    expect(fuzzyTokens('ipone 16')).toEqual(['ipone', '16']);
  });

  it('membuang token yang terlalu pendek untuk bermakna', () => {
    // Token 1 huruf ("a", "s") menghasilkan trigram sampah dan mencocokkan
    // hampir semua baris — lebih baik diabaikan.
    expect(fuzzyTokens('a iphone s 16')).toEqual(['iphone', '16']);
  });

  it('menormalkan spasi berlebih dan huruf besar', () => {
    expect(fuzzyTokens('  IPHONE   16  ')).toEqual(['iphone', '16']);
  });

  it('mengembalikan array kosong untuk input tanpa token layak', () => {
    expect(fuzzyTokens('   ')).toEqual([]);
    expect(fuzzyTokens('a b')).toEqual([]);
  });
});

describe('escapeLike', () => {
  it('meloloskan wildcard LIKE agar tidak jadi pencarian semua baris', () => {
    // Tanpa escape, query "%" jadi `ILIKE '%%%'` = cocok semua device.
    expect(escapeLike('%')).toBe('\\%');
    expect(escapeLike('_')).toBe('\\_');
    expect(escapeLike('100%')).toBe('100\\%');
  });

  it('meloloskan backslash lebih dulu agar tidak terjadi escape ganda', () => {
    expect(escapeLike('a\\b')).toBe('a\\\\b');
  });
});

describe('buildFuzzyWhere', () => {
  it('tidak query database untuk query terlalu pendek', () => {
    expect(buildFuzzyWhere('')).toBeNull();
    expect(buildFuzzyWhere('a')).toBeNull();
    expect(buildFuzzyWhere('a'.repeat(MIN_QUERY_LENGTH - 1))).toBeNull();
  });

  it('menghasilkan OR yang setiap cabangnya memakai query', () => {
    const where = buildFuzzyWhere('ipone 16');
    expect(where).not.toBeNull();

    const branches = (where as { OR?: unknown[] }).OR;
    expect(Array.isArray(branches)).toBe(true);
    expect(branches!.length).toBeGreaterThan(0);

    // Setiap cabang harus memuat token query di dalamnya. Cabang yang tidak
    // menyebut token apa pun adalah cabang tautologi — persis bug yang lalu.
    const tokens = fuzzyTokens('ipone 16');
    for (const branch of branches!) {
      const leaves = collectLeaves(branch).map((v) => String(v).toLowerCase());
      const mentionsQuery = tokens.some((token) =>
        leaves.some((leaf) => leaf.includes(token)),
      );
      expect(
        mentionsQuery,
        `cabang OR tanpa token query (tautologi): ${JSON.stringify(branch)}`,
      ).toBe(true);
    }
  });

  it('tidak meninggalkan cabang "canonicalName tidak null" tanpa query', () => {
    const where = buildFuzzyWhere('xiaomi');
    const serialized = JSON.stringify(where);
    // Bentuk tautologi yang pernah lolos.
    expect(serialized).not.toContain('"not":null');
  });

  it('mencakup nama kanonik supaya varian regional tetap ketemu', () => {
    const where = buildFuzzyWhere('redmi');
    expect(JSON.stringify(where)).toContain('canonicalName');
  });

  it('mencakup nama merek supaya "xiaomi" menemukan semua produknya', () => {
    const where = buildFuzzyWhere('xiaomi');
    expect(JSON.stringify(where)).toContain('brand');
  });

  it('meng-escape wildcard di dalam token', () => {
    const where = buildFuzzyWhere('100%');
    expect(JSON.stringify(where)).toContain('100\\\\%');
  });
});
