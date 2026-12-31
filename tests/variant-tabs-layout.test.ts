import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

/**
 * Regresi "space kosong di tengah halaman" pada /perangkat/[slug].
 *
 * `.specs` di page.module.css adalah grid 2 kolom pada ≥1180px. Pemilih varian
 * (`VariantTabs`) dirender sebagai SATU anak `.specs`, jadi tanpa
 * `grid-column: 1 / -1` ia hanya menempati kolom pertama dan menyisakan kolom
 * kanan kosong setinggi panel — persis celah yang dilaporkan.
 *
 * Panel varian juga harus memakai grid yang sama dengan `.specs`, kalau tidak
 * tujuh kategori spesifikasi menumpuk dalam satu kolom sempit.
 */

const TABS_CSS = readFileSync(
  new URL(
    '../src/app/(site)/perangkat/[slug]/VariantTabs.module.css',
    import.meta.url,
  ),
  'utf8',
);
const PAGE_CSS = readFileSync(
  new URL('../src/app/(site)/perangkat/[slug]/page.module.css', import.meta.url),
  'utf8',
);

/** Ambil blok aturan untuk selektor persis (mis. `.wrap {`). */
function rule(css: string, selector: string): string {
  const idx = css.indexOf(`\n${selector} {`);
  if (idx === -1) return '';
  const end = css.indexOf('}', idx);
  return css.slice(idx, end + 1);
}

describe('VariantTabs layout', () => {
  it('.wrap membentang penuh di grid .specs (tidak menyisakan kolom kosong)', () => {
    const wrap = rule(TABS_CSS, '.wrap');
    expect(wrap).toMatch(/grid-column:\s*1\s*\/\s*-1/);
  });

  it('.specs memang grid multi-kolom — alasan aturan grid-column di atas ada', () => {
    const specs = rule(PAGE_CSS, '.specs');
    expect(specs).toMatch(/display:\s*grid/);
    expect(PAGE_CSS).toMatch(
      /@media \(min-width: 1180px\) \{\s*\.specs \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/,
    );
  });

  it('.panel memakai grid 2 kolom agar sama dengan halaman tanpa varian', () => {
    const panel = rule(TABS_CSS, '.panel');
    expect(panel).toMatch(/display:\s*grid/);
    expect(panel).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(TABS_CSS).toMatch(
      /@media \(min-width: 1180px\) \{\s*\.panel \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/,
    );
  });

  it('.panel[hidden] tetap display:none — panel non-aktif tidak boleh ikut mengisi grid', () => {
    // `display: grid` pada `.panel` akan menimpa aturan `hidden` bawaan browser;
    // tanpa aturan eksplisit ini, semua panel varian tampil bersamaan.
    expect(TABS_CSS).toMatch(/\.panel\[hidden\] \{\s*display:\s*none;/);
  });
});
