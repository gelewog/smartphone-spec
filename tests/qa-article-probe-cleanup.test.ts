import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

/**
 * Test untuk pembersihan artikel probe di `check-article-publish-fresh.py`.
 *
 * Kenapa perlu diuji: skrip ini menjaga bug 404-ter-cache, jadi ia TIDAK
 * menghapus artikelnya lewat UI seperti `e2e-admin-article.py`. Versi
 * sebelumnya meninggalkan dua artikel `probe-*` setiap kali dijalankan, dan
 * `check-empty-state.py` yang jalan sesudahnya lalu gagal karena mengira masih
 * ada artikel editorial asli. Dua hal yang harus dijaga:
 *
 *   1. `cleanup()` benar-benar dipanggil, termasuk saat ada langkah yang gagal.
 *   2. Hapusnya bersasar: HANYA dua slug milik run ini, memakai daftar `in:`
 *      yang eksplisit. Pola longgar (`startsWith`, `contains`) bisa menyapu
 *      artikel editorial asli saat nanti sudah ada konten sungguhan.
 *
 * Playwright di-stub saat memuat modul supaya tes tidak butuh browser, lalu
 * `subprocess.run` diganti perekam, sehingga yang diuji adalah perintah yang
 * benar-benar akan dijalankan skrip — bukan tiruan logikanya.
 */

const SCRIPT = new URL('../scripts/qa/check-article-publish-fresh.py', import.meta.url).pathname;
const SRC = readFileSync(SCRIPT, 'utf8');

/** Jalankan `cleanup()` dari skrip asli dengan subprocess.run dipalsukan. */
function runCleanup(opts: { raise?: boolean } = {}): {
  argv: string[];
  stdout: string;
} {
  const probe = `
import importlib.util, json, sys, types

# Stub playwright: modul mengimpornya di level atas, tes ini tidak butuh browser.
pw = types.ModuleType("playwright")
sync = types.ModuleType("playwright.sync_api")
sync.sync_playwright = lambda: None
sys.modules["playwright"] = pw
sys.modules["playwright.sync_api"] = sync

spec = importlib.util.spec_from_file_location("caf", ${JSON.stringify(SCRIPT)})
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

captured = {}

class Result:
    stdout = "DELETED=2"

def fake_run(argv, **kwargs):
    captured["argv"] = list(argv)
    captured["kwargs"] = {k: v for k, v in kwargs.items() if k != "env"}
    if ${opts.raise ? 'True' : 'False'}:
        raise OSError("node hilang")
    return Result()

mod.subprocess.run = fake_run
mod.cleanup()

print("PROBE=" + json.dumps({"argv": captured.get("argv", [])}))
`;
  const out = execFileSync('python3', ['-c', probe], { encoding: 'utf8', timeout: 120_000 });
  const line = out.split('\n').find((l) => l.startsWith('PROBE='));
  if (!line) throw new Error(`probe tidak mengeluarkan PROBE=; keluaran: ${out}`);
  return { argv: JSON.parse(line.slice('PROBE='.length)).argv, stdout: out };
}

describe('check-article-publish-fresh — bersih-bersih', () => {
  it('menghapus lewat npm.sh supaya .env proyek tidak tertimpa', () => {
    const { argv } = runCleanup();
    expect(argv[0]).toBe('bash');
    // Wrapper ini yang meng-unset DATABASE_URL warisan shell.
    expect(argv[1]).toMatch(/scripts\/qa\/npm\.sh$/);
    expect(argv[2]).toBe('node');
    expect(argv[3]).toBe('-e');
  });

  it('hanya menyasar dua slug probe milik run ini', () => {
    const { argv } = runCleanup();
    const js = argv[4];
    expect(js).toMatch(/p\.article\.deleteMany\(/);
    expect(js).toContain("'probe-nocache-");
    expect(js).toContain("'probe-cached404-");
  });

  it('memakai daftar in: eksplisit, bukan pola longgar', () => {
    const { argv } = runCleanup();
    const js = argv[4];
    expect(js).toMatch(/slug:\s*\{\s*in:\s*\[/);
    // Pola awalan/penampung bisa menghapus artikel editorial sungguhan.
    expect(js).not.toMatch(/startsWith|contains|mode:\s*'insensitive'/);
  });

  it('melaporkan jumlah baris yang terhapus', () => {
    const { stdout } = runCleanup();
    expect(stdout).toMatch(/bersih-bersih: DELETED=2/);
  });

  it('tidak melempar saat pembersihan gagal', () => {
    // Kalau node/DB bermasalah, kegagalan bersih-bersih tidak boleh menutupi
    // hasil pengujian cache yang sudah dikumpulkan.
    expect(() => runCleanup({ raise: true })).not.toThrow();
  });
});

describe('check-article-publish-fresh — alur main()', () => {
  it('memanggil cleanup() tanpa syarat, sebelum memutuskan exit code', () => {
    // Indentasi 4 spasi = level `main()`, bukan di dalam blok `with`.
    expect(SRC).toMatch(/^ {4}cleanup\(\)$/m);
    const cleanupPos = SRC.lastIndexOf('\n    cleanup()');
    const decisionPos = SRC.indexOf('bad = [s for s in steps');
    expect(cleanupPos).toBeGreaterThan(0);
    expect(decisionPos).toBeGreaterThan(0);
    // Harus bersih-bersih DULU: cabang gagal pun tetap harus membersihkan.
    expect(cleanupPos).toBeLessThan(decisionPos);
    expect(SRC).not.toMatch(/if\s+not\s+bad:\s*\n\s*cleanup\(\)/);
  });

  it('tetap memberi exit 2 saat ada langkah basi', () => {
    expect(SRC).toMatch(/return 2/);
    expect(SRC).toMatch(/return 0/);
  });
});
