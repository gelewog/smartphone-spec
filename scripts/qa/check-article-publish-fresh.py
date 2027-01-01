"""Regression check untuk bug "artikel terbit tapi halaman publik 404".

Bug yang dijaga di sini (root cause sudah terbukti, lihat probe pertama):
halaman `/artikel/[slug]` dulu memakai ISR (`revalidate = 3600`). Satu
kunjungan ke slug draf menempelkan 404 ke route cache, dan `revalidatePath`
di server action TIDAK menghapus entry 404 itu — sehingga artikel yang baru
diterbitkan tetap 404 sampai TTL habis.

Fix-nya: halaman detail membaca DB per request (`dynamic = 'force-dynamic'`).
Skrip ini memverifikasi bahwa urutan yang dulu gagal sekarang lolos:

  A. draft -> terbit -> fetch            harapan 200
  B. draft -> fetch (404) -> terbit -> fetch   harapan 200  ← dulu gagal
  B'. setelah 3 detik (cek tidak balik 404)    harapan 200

Exit 0 = semua segar. Exit 2 = ada langkah yang basi.

Dijalankan manual: scripts/qa/run.sh check-article-publish-fresh.py
"""

from __future__ import annotations

import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

BASE = os.environ.get("SMARTSPEC_BASE", "http://localhost:3100")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENV_PATH = os.path.join(ROOT, ".env")

STAMP = int(time.time())
SLUG_A = f"probe-nocache-{STAMP}"
SLUG_B = f"probe-cached404-{STAMP}"
CAT_SLUG = "guide"
ARTICLE_SUBMIT = 'form:has(input[name="title"]) button[type="submit"]'

steps: list[tuple[str, bool, str]] = []


def admin_password() -> str:
    for line in open(ENV_PATH, encoding="utf-8").read().splitlines():
        if line.startswith("ADMIN_PASSWORD="):
            value = line.split("=", 1)[1].strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            return value
    raise SystemExit("ADMIN_PASSWORD tidak ditemukan di .env")


def fetch(path: str) -> tuple[int, str]:
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "qa"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            r.read()
            return r.status, r.headers.get("x-nextjs-cache") or "-"
    except urllib.error.HTTPError as e:
        e.read()
        return e.code, e.headers.get("x-nextjs-cache") or "-"


def check(label: str, ok: bool, detail: str = "") -> None:
    steps.append((label, ok, detail))
    print(("PASS " if ok else "FAIL ") + label + (f" — {detail}" if detail else ""), flush=True)


def cleanup() -> None:
    """Hapus artikel probe milik run ini.

    Skrip ini sengaja memeriksa perilaku cache, bukan CRUD, jadi artikelnya
    tidak dihapus lewat UI. Tanpa langkah ini setiap kali dijalankan akan
    tertinggal 2 artikel di DB — dan `check-empty-state.py` yang dijalankan
    sesudahnya jadi gagal karena mengira masih ada artikel editorial.
    """
    script = (
        "const {PrismaClient}=require('@prisma/client');"
        "const p=new PrismaClient();"
        f"p.article.deleteMany({{where:{{slug:{{in:['{SLUG_A}','{SLUG_B}']}}}}}})"
        ".then(r=>{console.log('DELETED='+r.count);return p.$disconnect()})"
    )
    try:
        out = subprocess.run(
            ["bash", os.path.join(ROOT, "scripts/qa/npm.sh"), "node", "-e", script],
            capture_output=True,
            text=True,
            timeout=120,
        )
        rows = [l for l in out.stdout.splitlines() if l.startswith("DELETED=")]
        print(f"bersih-bersih: {rows[0] if rows else 'gagal menghapus'}", flush=True)
    except Exception as exc:  # pragma: no cover - jalur darurat
        print(f"bersih-bersih gagal: {exc}", flush=True)


def main() -> int:
    pwd = admin_password()
    print(f"slug A={SLUG_A}  slug B={SLUG_B}\n", flush=True)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page()

        page.goto(f"{BASE}/admin?login=1", wait_until="networkidle")
        page.fill('input[name="password"]', pwd)
        page.click('button[type="submit"]')
        page.wait_for_timeout(2000)
        check("login admin", page.url.rstrip("/").endswith("/admin"), page.url)

        def create_draft(slug: str, title: str) -> str:
            page.goto(f"{BASE}/admin/artikel/new", wait_until="networkidle")
            page.fill('input[name="title"]', title)
            page.fill('input[name="slug"]', slug)
            page.fill('textarea[name="excerpt"]', "ringkasan probe")
            page.fill('textarea[name="body"]', "Paragraf satu.\n\nParagraf dua.")
            page.select_option('select[name="category"]', CAT_SLUG)
            page.fill('input[name="author"]', "QA")
            page.select_option('select[name="status"]', "draft")
            page.click(ARTICLE_SUBMIT)
            page.wait_for_timeout(2500)
            page.goto(f"{BASE}/admin/artikel?q={slug}", wait_until="networkidle")
            hrefs = page.eval_on_selector_all(
                "a[href]", "els => els.map(e => e.getAttribute('href'))"
            )
            target = [
                h for h in hrefs if h and h.startswith("/admin/artikel/") and "/new" not in h
            ]
            if not target:
                raise SystemExit(f"baris artikel {slug} tidak ditemukan di admin")
            return BASE + target[0]

        def publish(edit_url: str) -> None:
            page.goto(edit_url, wait_until="networkidle")
            page.select_option('select[name="status"]', "published")
            dt = page.query_selector('input[name="publishedAt"]')
            if dt and not dt.input_value():
                dt.fill("2027-01-01T09:00")
            page.click(ARTICLE_SUBMIT)
            page.wait_for_timeout(2500)

        # ---- A: kontrol, tanpa 404 sebelumnya ----
        edit_a = create_draft(SLUG_A, "Probe tanpa cache 404")
        d = fetch(f"/artikel/{SLUG_A}")
        check("A: draf 404 sebelum terbit", d[0] == 404, f"{d}")
        publish(edit_a)
        a = fetch(f"/artikel/{SLUG_A}")
        check("A: terbit -> 200", a[0] == 200, f"{a}")

        # ---- B: kasus bug, 404 ter-cache sebelum terbit ----
        edit_b = create_draft(SLUG_B, "Probe dengan cache 404")
        b0 = fetch(f"/artikel/{SLUG_B}")
        check("B0: draf 404 (membuat entry cache)", b0[0] == 404, f"{b0}")
        publish(edit_b)
        b1 = fetch(f"/artikel/{SLUG_B}")
        check("B1: terbit -> 200 (DULU 404 HIT)", b1[0] == 200, f"{b1}")
        time.sleep(3)
        b2 = fetch(f"/artikel/{SLUG_B}")
        check("B2: masih 200 setelah 3 detik", b2[0] == 200, f"{b2}")

        # ---- C: halaman kategori tidak boleh 404 basi untuk kategori baru ----
        c = fetch(f"/artikel/kategori/{CAT_SLUG}")
        check("C: halaman kategori 200", c[0] == 200, f"{c}")

        browser.close()

    # Selalu bersihkan, juga saat ada langkah yang gagal — sisa baris uji
    # tidak boleh membuat run berikutnya tampak gagal.
    cleanup()

    bad = [s for s in steps if not s[1]]
    print()
    if bad:
        print(f"HASIL: {len(bad)} langkah BASI dari {len(steps)}")
        return 2
    print(f"HASIL: semua {len(steps)} langkah segar")
    return 0


if __name__ == "__main__":
    sys.exit(main())
