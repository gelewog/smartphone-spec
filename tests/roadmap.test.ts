import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const roadmap = readFileSync(new URL('../ROADMAP.md', import.meta.url), 'utf8');

/**
 * Test ini menjaga ROADMAP.md sebagai "living document":
 *
 * 1. Kontrak struktur — semua seksi wajib ada dan berurutan, setiap fase punya
 *    acceptance criteria. Mencegah seksi hilang saat dokumen diedit.
 * 2. Klaim file — file yang disebut "akan diubah" harus benar-benar ada, dan
 *    artefak fase yang sudah selesai harus benar-benar tersedia. Test ini
 *    memaksa ROADMAP.md diperbarui setiap kali fase selesai.
 */

const SECTION_HEADINGS = [
  '## 1. Ringkasan Eksekutif',
  '## 2. Kondisi Aktual (Terverifikasi)',
  '## 3. Strategi: Kenapa Wedge Indonesia',
  '## 4. Fase 0 — Fondasi Data & Indexability',
  '## 5. Fase 1 — Schema Harga & Hub Merek',
  '## 6. Fase 2 — Halaman Perbandingan & Facet Landing',
  '## 7. Fase 3 — Konten Editorial & Review',
  '## 8. Fase 4 — Monetisasi & Skala',
  '## 9. Yang Secara Sadar TIDAK Dilakukan',
  '## 10. Metrik Keberhasilan',
  '## 11. Risiko & Mitigasi',
  '## 12. Urutan Eksekusi Ringkas',
  '## 13. Keputusan yang Masih Terbuka',
];

/** File yang menurut roadmap akan DIUBAH — harus sudah ada sekarang. */
const FILES_TO_MODIFY = [
  'src/app/layout.tsx',
  'src/app/(site)/page.tsx',
  'src/app/(site)/katalog/page.tsx',
  'src/app/(site)/merek/page.tsx',
  'src/app/(site)/favorit/page.tsx',
  'src/app/(site)/perangkat/[slug]/page.tsx',
  'prisma/schema.prisma',
  'src/lib/utils.ts',
  'src/components/icons.tsx',
];

/** File hasil Fase 0B yang sudah harus ada. */
const FILES_CREATED_PHASE_0B = [
  'src/app/sitemap.ts',
  'src/app/robots.ts',
  'src/app/opengraph-image.tsx',
];

/** File 0A yang sudah harus ada karena 0A selesai. */
const FILES_CREATED_PHASE_0A = ['scripts/classify_devices.ts'];

/** Rute publik yang menurut roadmap sudah ada dan dipakai sebagai basis. */
const EXISTING_ROUTES = [
  'src/app/(site)/page.tsx',
  'src/app/(site)/katalog/page.tsx',
  'src/app/(site)/banding/page.tsx',
  'src/app/(site)/merek/page.tsx',
  'src/app/(site)/favorit/page.tsx',
  'src/app/(site)/perangkat/[slug]/page.tsx',
];

describe('ROADMAP.md — kontrak struktur', () => {
  it('ada dan berisi dokumen yang substansial', () => {
    expect(existsSync(`${ROOT}ROADMAP.md`)).toBe(true);
    expect(roadmap.split('\n').length).toBeGreaterThan(500);
  });

  it('memuat 13 seksi wajib secara berurutan', () => {
    const positions = SECTION_HEADINGS.map((heading) => {
      const idx = roadmap.indexOf(heading);
      expect(idx, `seksi hilang: ${heading}`).toBeGreaterThan(-1);
      return idx;
    });

    // Setiap seksi harus muncul setelah seksi sebelumnya.
    for (let i = 1; i < positions.length; i += 1) {
      expect(
        positions[i],
        `urutan seksi salah: "${SECTION_HEADINGS[i]}" muncul sebelum "${SECTION_HEADINGS[i - 1]}"`,
      ).toBeGreaterThan(positions[i - 1]);
    }
  });

  it('setiap fase punya acceptance criteria', () => {
    for (const heading of SECTION_HEADINGS.filter((h) => /Fase \d/.test(h))) {
      const start = roadmap.indexOf(heading);
      const nextSection = roadmap.indexOf('\n## ', start + heading.length);
      const body = roadmap.slice(start, nextSection === -1 ? undefined : nextSection);
      expect(body, `fase tanpa acceptance criteria: ${heading}`).toContain('Acceptance criteria');
    }
  });

  it('memuat daftar "yang TIDAK dilakukan" minimal 8 baris', () => {
    const start = roadmap.indexOf('## 9. Yang Secara Sadar TIDAK Dilakukan');
    const end = roadmap.indexOf('\n## 10.');
    const body = roadmap.slice(start, end);

    // Baris data tabel = diawali "| " tapi bukan header ("| ❌ Jangan") dan
    // bukan separator ("|---").
    const rows = body
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('| ') && !line.startsWith('| ❌') && !line.startsWith('|---'));

    expect(rows.length).toBeGreaterThanOrEqual(8);
  });

  it('memuat tabel risiko dengan mitigasi', () => {
    const start = roadmap.indexOf('## 11. Risiko & Mitigasi');
    const end = roadmap.indexOf('\n## 12.');
    const body = roadmap.slice(start, end);
    expect(body).toMatch(/\|\s*Risiko\s*\|/);
    expect(body).toMatch(/\|\s*Mitigasi\s*\|/);
  });
});

describe('ROADMAP.md — klaim tentang file', () => {
  it('semua file yang akan diubah benar-benar ada', () => {
    for (const rel of FILES_TO_MODIFY) {
      expect(existsSync(`${ROOT}${rel}`), `file hilang/berubah nama: ${rel}`).toBe(true);
    }
  });

  it('semua rute publik yang dirujuk benar-benar ada', () => {
    for (const rel of EXISTING_ROUTES) {
      expect(existsSync(`${ROOT}${rel}`), `rute hilang: ${rel}`).toBe(true);
    }
  });

  it('file hasil Fase 0B sudah ada karena 0B selesai', () => {
    for (const rel of FILES_CREATED_PHASE_0B) {
      expect(existsSync(`${ROOT}${rel}`), `0B ditandai selesai tapi file hilang: ${rel}`).toBe(true);
    }
  });

  it('file hasil 0A sudah ada karena 0A selesai', () => {
    for (const rel of FILES_CREATED_PHASE_0A) {
      expect(existsSync(`${ROOT}${rel}`), `0A ditandai selesai tapi file hilang: ${rel}`).toBe(true);
    }
  });

  it('0A ditandai selesai di roadmap', () => {
    const start = roadmap.indexOf('### 4A — Karantina & Bersihkan Dataset');
    const end = roadmap.indexOf('### 4B —');
    const body = roadmap.slice(start, end);
    expect(body).toMatch(/Status: ✅ SELESAI/);
    // Semua kotak acceptance criteria 0A harus tercentang.
    expect(body).not.toMatch(/^- \[ \]/m);
  });

  it('0B ditandai selesai di roadmap', () => {
    const start = roadmap.indexOf('### 4B — Buka Akses Crawler');
    const end = roadmap.indexOf('\n## 5.');
    const body = roadmap.slice(start, end);
    expect(body).toMatch(/Status: ✅ SELESAI/);
    const pendingLighthouse = /- \[ \] Lighthouse SEO score ≥ 95[^\n]*/;
    expect(body.replace(pendingLighthouse, '')).not.toMatch(/^- \[ \]/m);
  });
});

describe('ROADMAP.md — klaim data terverifikasi', () => {
  it('mencatat jumlah device dan brand yang benar', () => {
    expect(roadmap).toMatch(/Total device \| \*\*122\*\*/);
    expect(roadmap).toMatch(/Total brand \| \*\*20\*\*/);
  });

  it('mencatat temuan vintage dan duplikasi varian', () => {
    expect(roadmap).toContain('61');
    expect(roadmap).toMatch(/vintage/i);
    expect(roadmap).toMatch(/1\.52/);
  });

  it('mencatat field yang kosong sesuai hasil audit', () => {
    expect(roadmap).toMatch(/`batteryCapacity` \| \*\*21\*\*/);
    expect(roadmap).toMatch(/`ram` \| \*\*41\*\*/);
  });

  it('mencatat bahwa pg_trgm belum aktif', () => {
    expect(roadmap).toMatch(/pg_trgm/);
    expect(roadmap).toMatch(/TIDAK aktif|tidak aktif/);
  });
});
