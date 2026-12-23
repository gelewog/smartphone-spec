import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Test untuk scripts/run_phonedb_scrape.sh — wrapper yang dipanggil cron.
 *
 * Wrapper ini tidak dijalankan terhadap phonedb.net sungguhan (lambat + tidak
 * deterministik). Sebagai gantinya PHONEDB_PYTHON diarahkan ke "fake scraper"
 * yang menulis fixture JSON, sehingga yang diuji adalah logika wrapper:
 * backup, verifikasi, deteksi regresi, dan penulisan status.
 */

const WRAPPER = path.resolve(__dirname, "../scripts/run_phonedb_scrape.sh");

type Device = { slug: string; brand: string; specs: Record<string, string> };

function device(slug: string, specCount: number): Device {
  const specs: Record<string, string> = {};
  for (let i = 0; i < specCount; i++) specs[`Field ${i}`] = `value ${i}`;
  return { slug, brand: slug.split("-")[0], specs };
}

let tmpDir: string;
let fakeScraper: string;

/** Pasang fake scraper yang menulis `payload` (atau gagal bila payload null). */
function installFakeScraper(payload: Device[] | null, exitCode = 0): void {
  const json = payload === null ? "null" : JSON.stringify(payload);
  const script = `#!/usr/bin/env python3
import sys, pathlib
# Wrapper memanggil: <python> <scraper>. Tulis fixture ke scripts/phonedb_data.json.
target = pathlib.Path(__file__).parent / "phonedb_data.json"
target.write_text(${JSON.stringify(json)}, encoding="utf-8")
sys.exit(${exitCode})
`;
  fs.writeFileSync(fakeScraper, script, { mode: 0o755 });
}

function runWrapper(extraEnv: Record<string, string> = {}): { code: number; stdout: string } {
  try {
    const stdout = execFileSync("bash", [WRAPPER], {
      env: {
        ...process.env,
        PHONEDB_PROJECT_DIR: tmpDir,
        // Verifier tetap memakai python3 asli; hanya scraper yang dipalsukan.
        PHONEDB_PYTHON: process.env.PHONEDB_PYTHON || "/usr/bin/python3",
        PHONEDB_SCRAPER: fakeScraper,
        ...extraEnv,
      },
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { code: 0, stdout };
  } catch (err) {
    const e = err as { status?: number; stdout?: string };
    return { code: e.status ?? 1, stdout: e.stdout ?? "" };
  }
}

/**
 * Siapkan importer palsu: file importer + pengganti tsx. Wrapper menjalankan
 * `node <tsx> <importer>`, jadi tsx palsu cukup mencetak penanda dan keluar
 * dengan kode yang diminta lewat FAKE_IMPORT_EXIT.
 */
function installFakeImporter(exitCode = 0): void {
  const importer = path.join(tmpDir, "scripts/phonedb_import.ts");
  fs.writeFileSync(importer, "// fake importer\n");

  const tsx = path.join(tmpDir, "node_modules/tsx/dist/cli.mjs");
  fs.mkdirSync(path.dirname(tsx), { recursive: true });
  fs.writeFileSync(
    tsx,
    'console.log("IMPORTER_RAN");process.exit(Number(process.env.FAKE_IMPORT_EXIT||0));\n',
  );
}

/**
 * Pasang skrip backfill palsu. tsx palsu memilih penanda berdasarkan argumen
 * skrip yang dijalankan, sehingga importer dan backfill bisa dibedakan.
 * Exit code backfill diambil dari FAKE_BACKFILL_EXIT.
 */
function installBackfillScript(exitCode = 0): void {
  fs.writeFileSync(
    path.join(tmpDir, "scripts/phonedb_backfill_images.ts"),
    "// fake backfill\n",
  );

  const tsx = path.join(tmpDir, "node_modules/tsx/dist/cli.mjs");
  fs.mkdirSync(path.dirname(tsx), { recursive: true });
  fs.writeFileSync(
    tsx,
    [
      'const script = process.argv[2] || "";',
      'if (script.includes("backfill")) {',
      '  console.log("BACKFILL_RAN");',
      "  process.exit(Number(process.env.FAKE_BACKFILL_EXIT || " + exitCode + "));",
      "}",
      'console.log("IMPORTER_RAN");',
      "process.exit(Number(process.env.FAKE_IMPORT_EXIT || 0));",
      "",
    ].join("\n"),
  );
}

function readLog(): string {
  return fs.readFileSync(path.join(tmpDir, "scripts/qa/phonedb_scrape.log"), "utf-8");
}

function readStatus(): Record<string, unknown> {
  const p = path.join(tmpDir, "scripts/qa/scrape_status.json");
  return JSON.parse(fs.readFileSync(p, "utf-8"));
}

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "phonedb-wrapper-"));
  fs.mkdirSync(path.join(tmpDir, "scripts/qa"), { recursive: true });
  fakeScraper = path.join(tmpDir, "scripts", "fake_scraper.py");
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("run_phonedb_scrape.sh", () => {
  it("menulis status ok bila semua device punya specs", () => {
    installFakeScraper([device("apple-iphone", 10), device("samsung-galaxy", 8)]);

    const { code } = runWrapper();
    const status = readStatus();

    expect(code).toBe(0);
    expect(status.ok).toBe(true);
    expect(status.total).toBe(2);
    expect(status.with_specs).toBe(2);
    expect(status.failed_slugs).toEqual([]);
  });

  it("menandai ok=false dan mencatat slug yang specs-nya kosong", () => {
    const empty = { slug: "broken-phone", brand: "Broken", specs: {} };
    installFakeScraper([device("apple-iphone", 10), empty]);

    const { code } = runWrapper();
    const status = readStatus();

    expect(code).toBe(0); // scraper sendiri sukses, tapi hasilnya tidak valid
    expect(status.ok).toBe(false);
    expect(status.failed_slugs).toEqual(["broken-phone"]);
  });

  it("membuat backup output lama ke phonedb_data.prev.json", () => {
    const dataPath = path.join(tmpDir, "scripts/phonedb_data.json");
    fs.writeFileSync(dataPath, JSON.stringify([device("old-phone", 5)]));

    installFakeScraper([device("new-phone", 6)]);
    runWrapper();

    const prev = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "scripts/phonedb_data.prev.json"), "utf-8"),
    );
    expect(prev[0].slug).toBe("old-phone");
  });

  it("mendeteksi regresi bila jumlah spec turun lebih dari 20%", () => {
    const dataPath = path.join(tmpDir, "scripts/phonedb_data.json");
    // Run sebelumnya: 20 field
    fs.writeFileSync(dataPath, JSON.stringify([device("apple-iphone", 20)]));

    // Run sekarang: 10 field (-50%) -> regresi
    installFakeScraper([device("apple-iphone", 10)]);
    runWrapper();

    const status = readStatus();
    expect(status.ok).toBe(false);
    expect(status.regressions).toEqual([
      { slug: "apple-iphone", before: 20, after: 10 },
    ]);
  });

  it("tidak menandai regresi untuk penurunan kecil (<=20%)", () => {
    const dataPath = path.join(tmpDir, "scripts/phonedb_data.json");
    fs.writeFileSync(dataPath, JSON.stringify([device("apple-iphone", 10)]));

    // 9 dari 10 = -10%, masih dalam toleransi
    installFakeScraper([device("apple-iphone", 9)]);
    runWrapper();

    const status = readStatus();
    expect(status.ok).toBe(true);
    expect(status.regressions).toEqual([]);
  });

  it("menandai ok=false bila output tidak bisa dibaca", () => {
    installFakeScraper(null); // menulis "null"

    runWrapper();
    const status = readStatus();

    expect(status.ok).toBe(false);
    expect(status.total).toBe(0);
    expect(String(status.error)).toMatch(/unreadable|missing/i);
  });

  it("menandai ok=false bila scraper keluar dengan kode error", () => {
    installFakeScraper([device("apple-iphone", 10)], 1);

    const { code } = runWrapper();
    const status = readStatus();

    expect(code).toBe(1);
    expect(status.ok).toBe(false);
    expect(status.exit_code).toBe(1);
  });

  it("menulis log yang bisa diaudit", () => {
    installFakeScraper([device("apple-iphone", 10)]);
    runWrapper();

    const log = readLog();
    expect(log).toContain("=== run start ===");
    expect(log).toContain("=== run end");
    expect(log).toContain("VERIFY:");
  });

  // --- Impor ke database -------------------------------------------------
  // Scraper hanya menulis JSON + gambar; tanpa langkah impor katalog tidak
  // bertambah. Test ini menjaga wiring tersebut tidak hilang.

  it("menjalankan importer setelah scrape sukses", () => {
    installFakeScraper([device("apple-iphone", 10)]);
    installFakeImporter(0);

    const { code } = runWrapper();

    expect(code).toBe(0);
    const log = readLog();
    expect(log).toContain("IMPORTER_RAN");
    expect(log).toContain("import: mulai");
    expect(log).toContain("import: selesai (ok)");
  });

  it("meneruskan kegagalan importer sebagai exit code wrapper", () => {
    installFakeScraper([device("apple-iphone", 10)]);
    installFakeImporter(3);

    const { code } = runWrapper({ FAKE_IMPORT_EXIT: "3" });

    expect(code).toBe(3);
    expect(readLog()).toContain("import: GAGAL (exit=3)");
  });

  it("tetap sukses bila importer tidak ada (scrape tetap valid)", () => {
    installFakeScraper([device("apple-iphone", 10)]);
    // Tidak ada phonedb_import.ts di tmpDir.
    const { code } = runWrapper();

    expect(code).toBe(0);
    expect(readLog()).toContain("impor DILEWATI");
  });
  // --- Backfill gambar/gallery -------------------------------------------
  // Perangkat lama bisa tersimpan dengan imageUrl hotlink + gallery kosong.
  // Wrapper harus menjalankan backfill, dan kegagalannya TIDAK boleh
  // membatalkan run (spesifikasi sudah tersimpan).

  it("menjalankan backfill gambar setelah importer", () => {
    installFakeScraper([device("apple-iphone", 10)]);
    installFakeImporter(0);
    installBackfillScript();

    const { code } = runWrapper();

    expect(code).toBe(0);
    const log = readLog();
    expect(log).toContain("BACKFILL_RAN");
    expect(log).toContain("backfill gambar: mulai");
    expect(log).toContain("backfill gambar: selesai (ok)");
  });

  it("tidak menggagalkan run bila backfill error", () => {
    installFakeScraper([device("apple-iphone", 10)]);
    installFakeImporter(0);
    installBackfillScript(4);

    const { code } = runWrapper({ FAKE_BACKFILL_EXIT: "4" });

    // Spesifikasi sudah masuk; backfill gagal hanya dicatat.
    expect(code).toBe(0);
    expect(readLog()).toContain("backfill gambar: GAGAL (exit=4)");
  });

  it("melewati backfill bila skripnya tidak ada", () => {
    installFakeScraper([device("apple-iphone", 10)]);
    installFakeImporter(0);
    // Tidak ada phonedb_backfill_images.ts di tmpDir.

    const { code } = runWrapper();

    expect(code).toBe(0);
    expect(readLog()).not.toContain("BACKFILL_RAN");
  });
});
