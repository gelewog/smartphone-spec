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
  it('hanya memakai bentuk yang indexable, bukan fungsi skalar', () => {
    const query = buildQuery('galxy', 8);
    const sql = query.text;

    // Operator, bukan fungsi: `col % q` dan `q <% col` bisa memakai index GIN
    // trigram; `similarity(col,q) > x` tidak akan pernah bisa.
    expect(sql).toContain('d.model % ');
    expect(sql).toContain(' <% d.model');
    expect(sql).toContain('d.canonical_name % ');
    expect(sql).toContain(' <% d.canonical_name');
    expect(sql).toContain('b.name % ');
    expect(sql).toContain(' <% b.name');

    // Predikat tidak boleh lagi memakai bentuk yang membunuh index.
    expect(sql).not.toMatch(/similarity\([^)]*\)\s*[<>]/);
    expect(sql).not.toMatch(/word_similarity\([^)]*\)\s*[<>]/);
    expect(sql).not.toContain("COALESCE(d.canonical_name, '') ILIKE");

    expect(sql).toContain('ILIKE');
    // Nilai pengguna tidak pernah masuk ke teks SQL.
    expect(sql).not.toContain('galxy');
    expect(query.values).toContain('galxy');
  });

  it('memisahkan cabang Device dan Brand agar BitmapOr bisa dibentuk', () => {
    const sql = buildQuery('galxy', 8).text;

    // Satu cabang tidak boleh menyebut kolom dari dua tabel sekaligus — itulah
    // yang membuat planner menaruh predikat di Join Filter (tanpa index), dan
    // index GIN tidak akan pernah dipakai apa pun yang kita tulis di sini.
    expect(sql).toContain('UNION');
    const [devicePredicate, brandPredicate] = extractPredicates(sql);
    expect(devicePredicate).not.toContain('b.name');
    expect(brandPredicate).not.toMatch(/d\.(model|slug|canonical_name)/);
    // Kedua cabang harus benar-benar berisi sesuatu, bukan string kosong yang
    // membuat asersi di atas lulus tanpa menguji apa pun.
    expect(devicePredicate).toContain('d.model');
    expect(brandPredicate).toContain('b.name');
  });
});

/**
 * Ambil HANYA predikat (grup dalam kurung setelah `published' AND`) dari tiap
 * cabang `hit`, bukan seluruh SQL.
 *
 * Memisah pada `UNION` saja tidak cukup: potongan kedua ikut membawa `SELECT`
 * akhir, yang memang menyebut `d.model` untuk menghitung skor. Tanpa
 * pemotongan ini, tes "cabang Brand tidak boleh menyebut kolom Device" akan
 * gagal — atau, kalau regexnya longgar, lulus karena alasan yang salah.
 *
 * Pencocokan dilakukan dengan menghitung kedalaman kurung, bukan regex, supaya
 * predikat yang berisi kurung bersarang tetap terpotong tepat.
 */
function extractPredicates(sql: string): [string, string] {
  const branches = sql.split('UNION');
  const predicates = branches.map((branch) => {
    const anchor = branch.indexOf("published' AND ");
    if (anchor === -1) return '';
    const open = branch.indexOf('(', anchor);
    if (open === -1) return '';

    let depth = 0;
    for (let i = open; i < branch.length; i += 1) {
      if (branch[i] === '(') depth += 1;
      else if (branch[i] === ')') {
        depth -= 1;
        if (depth === 0) return branch.slice(open + 1, i).trim();
      }
    }
    return '';
  });
  return [predicates[0] ?? '', predicates[1] ?? ''];
}
