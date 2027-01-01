"""E2E CRUD admin: artikel, kategori, berita.

Semua langkah lewat UI sungguhan; status akhir juga dibandingkan langsung
dengan DB. Kalau UI dan DB berbeda, itu bug yang harus kelihatan.

Alur:
  1. login admin
  2. ARTIKEL
     - buat draf          -> publik 404
     - edit judul         -> admin menampilkan judul baru, publik tetap 404
     - terbitkan          -> publik 200 (termasuk kasus 404 ter-cache = bug lama)
     - tampil di /artikel dan /artikel/kategori/<slug>
     - "Jadikan draf"     -> publik 404
     - "Terbitkan" lagi   -> publik 200 (siklus kedua tidak macet)
     - hapus              -> hilang dari admin, publik 404, baris DB hilang
  3. KATEGORI
     - buat, pasang artikel -> chip muncul di /artikel, halaman kategori 200
     - edit nama          -> label baru tampil
     - hapus saat dipakai -> DITOLAK (err=inuse), kategori tetap ada
     - pindahkan artikel, hapus -> berhasil
  4. BERITA
     - /admin/berita bisa dibuka
     - terbit -> muncul di /artikel/kategori/news, tidak di /rumor
     - hapus

TIGA JEBAKAN yang dulu membuat versi awal skrip ini memberi hasil palsu:

  a. Halaman admin TIDAK punya pencarian `?q=`. Daftar diurutkan
     `publishedAt desc, updatedAt desc`, jadi `?q=<slug>` diam-diam
     mengembalikan SEMUA baris. Skrip lama mengklik "Edit" pada baris PERTAMA
     (artikel orang lain) lalu menyimpulkan "unpublish gagal". Karena itu
     setiap baris kini dicari lewat `tr` yang memuat judul uniknya.

  b. `wait_for_url` TIDAK menunggu bila URL saat ini sudah cocok dengan pola.
     Setelah submit pertama URL berisi `?ok=created`, sehingga submit kedua
     "lolos" dalam 0.00 detik — dan skrip membaca DOM SEBELUM Next menambal
     halaman. Semua pembacaan sekarang menunggu hasil yang terlihat
     (baris muncul/hilang, banner muncul), bukan URL.

  c. Klik `a:has-text("Edit")` memicu navigasi client-side. Tanpa menunggu
     form benar-benar terisi, `select_option` berikutnya dijalankan pada
     halaman LAMA. `open_edit` menunggu nilai input `title` sama dengan judul
     yang dituju.

Dijalankan manual: scripts/qa/run.sh e2e-admin-article.py
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

from playwright.sync_api import Locator, sync_playwright

BASE = os.environ.get("SMARTSPEC_BASE", "http://localhost:3100")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENV_PATH = os.path.join(ROOT, ".env")

STAMP = int(time.time())
TITLE = f"Artikel Uji E2E {STAMP}"
TITLE_EDIT = f"Artikel Uji E2E {STAMP} revisi"
TITLE_NEWS = f"Berita Uji E2E {STAMP}"
SLUG = f"e2e-artikel-{STAMP}"
SLUG_NEWS = f"e2e-berita-{STAMP}"
CAT_NAME = f"Kategori Uji {STAMP}"
CAT_NAME_EDIT = f"Kategori Ubah {STAMP}"
CAT_SLUG = f"e2e-kategori-{STAMP}"

ARTICLE_SUBMIT = 'form:has(input[name="title"]) button[type="submit"]'
CATEGORY_SUBMIT = 'form:has(input[name="name"]) button[type="submit"]'
EDIT_URL = re.compile(r"/admin/artikel/(?!new)[a-z0-9]+")

TIMEOUT = 30000
POLL = 250

steps: list[tuple[str, bool, str]] = []


def admin_password() -> str:
    for line in open(ENV_PATH, encoding="utf-8").read().splitlines():
        if line.startswith("ADMIN_PASSWORD="):
            value = line.split("=", 1)[1].strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            return value
    raise SystemExit("ADMIN_PASSWORD tidak ditemukan di .env")


def fetch(path: str) -> int:
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "qa"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            r.read()
            return r.status
    except urllib.error.HTTPError as e:
        e.read()
        return e.code


def db_field(slug: str, field: str = "status") -> str:
    """Baca satu kolom langsung dari DB. `null` = baris tidak ada."""
    script = (
        "const {PrismaClient}=require('@prisma/client');"
        "const p=new PrismaClient();"
        f"p.article.findUnique({{where:{{slug:'{slug}'}},select:{{{field}:true}}}})"
        ".then(r=>{console.log('ROW='+JSON.stringify(r));return p.$disconnect()})"
    )
    out = subprocess.run(
        ["bash", os.path.join(ROOT, "scripts/qa/npm.sh"), "node", "-e", script],
        capture_output=True,
        text=True,
        timeout=120,
    )
    rows = [l for l in out.stdout.splitlines() if l.startswith("ROW=")]
    if not rows:
        raise SystemExit(f"query DB gagal: {out.stderr.strip()[:300]}")
    raw = rows[-1][4:]
    if raw == "null":
        return "TIDAK_ADA"
    match = re.search(rf'"{field}":("?)([^",}}]*)\1', raw)
    return match.group(2) if match else "TIDAK_ADA"


def check(label: str, ok: bool, detail: str = "") -> None:
    steps.append((label, ok, detail))
    print(("PASS " if ok else "FAIL ") + label + (f" — {detail}" if detail else ""), flush=True)


def main() -> int:
    pwd = admin_password()
    print(f"artikel={SLUG}\nberita={SLUG_NEWS}\nkategori={CAT_SLUG}\n", flush=True)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
        page = ctx.new_page()
        pub = ctx.new_page()
        page.on("dialog", lambda d: d.accept())

        # ---------------- primitif tunggu (berbasis hasil yang terlihat) ----------------
        def poll_until(describe: str, predicate) -> None:
            final = None
            deadline = time.time() + TIMEOUT / 1000
            while time.time() < deadline:
                final = predicate()
                if final:
                    return
                page.wait_for_timeout(POLL)
            raise SystemExit(f"timeout menunggu {describe}; url={page.url}")

        def row_of(title: str, path: str | None = None) -> Locator:
            if path:
                page.goto(BASE + path, wait_until="networkidle")
            return page.locator("tr", has_text=title).first

        def wait_row(title: str, present: bool, path: str | None = None) -> None:
            def probe() -> bool:
                row = row_of(title, path) if path else page.locator("tr", has_text=title).first
                exists = row.count() == 1 and row.is_visible()
                return exists if present else not exists

            poll_until(f"baris '{title}' {'muncul' if present else 'hilang'}", probe)

        def wait_text(needle: str, present: bool = True) -> None:
            poll_until(
                f"teks '{needle}' {'muncul' if present else 'hilang'}",
                lambda: (needle in page.inner_text("body")) == present,
            )

        def wait_row_changed(title: str, previous: str) -> None:
            poll_until(
                f"baris '{title}' berubah isi",
                lambda: (
                    (lambda r: r.count() == 1 and r.inner_text() != previous)(
                        page.locator("tr", has_text=title).first
                    )
                ),
            )

        def go(path: str) -> None:
            page.goto(BASE + path, wait_until="networkidle")

        def open_edit(title: str, path: str = "/admin/artikel") -> None:
            row = row_of(title, path)
            if row.count() != 1:
                raise SystemExit(f"baris '{title}' tidak ditemukan di {path}")
            row.locator('a:has-text("Edit")').first.click()
            page.wait_for_url(EDIT_URL, timeout=TIMEOUT)
            page.wait_for_selector('input[name="title"]', state="visible", timeout=TIMEOUT)
            page.wait_for_function(
                "(t) => document.querySelector('input[name=\"title\"]')?.value === t",
                arg=title,
                timeout=TIMEOUT,
            )

        def submit_article() -> None:
            page.click(ARTICLE_SUBMIT)
            page.wait_for_load_state("networkidle")

        def create_article(title: str, slug: str, category: str, status: str) -> None:
            go("/admin/artikel/new")
            page.wait_for_selector('input[name="title"]', state="visible", timeout=TIMEOUT)
            page.fill('input[name="title"]', title)
            page.fill('input[name="slug"]', slug)
            page.fill('textarea[name="excerpt"]', "Ringkasan uji otomatis.")
            page.fill('textarea[name="body"]', "Paragraf satu.\n\nParagraf dua.")
            page.select_option('select[name="category"]', category)
            page.fill('input[name="author"]', "Tim Uji")
            page.select_option('select[name="status"]', status)
            if status == "published":
                dt = page.query_selector('input[name="publishedAt"]')
                if dt and not dt.input_value():
                    dt.fill("2027-01-01T09:00")
            submit_article()
            wait_row(title, present=True)

        def click_row_action(title: str, selector: str, path: str = "/admin/artikel") -> str:
            """Klik aksi pada baris `title`, kembalikan isi baris sebelumnya."""
            row = row_of(title, path)
            if row.count() != 1:
                raise SystemExit(f"baris '{title}' tidak ditemukan di {path}")
            before = row.inner_text()
            row.locator(selector).first.click()
            page.wait_for_load_state("networkidle")
            return before

        # ---------------- 1. login ----------------
        page.goto(f"{BASE}/admin?login=1", wait_until="networkidle")
        page.fill('input[name="password"]', pwd)
        page.click('button[type="submit"]')
        page.wait_for_timeout(2500)
        check("1 login admin", page.url.rstrip("/").endswith("/admin"), page.url)

        # ---------------- 2. ARTIKEL ----------------
        create_article(TITLE, SLUG, "guide", "draft")
        check("2a draf tersimpan di DB", db_field(SLUG) == "draft", db_field(SLUG))
        check("2a draf 404 di publik", fetch(f"/artikel/{SLUG}") == 404)

        open_edit(TITLE)
        page.fill('input[name="title"]', TITLE_EDIT)
        submit_article()
        wait_row(TITLE_EDIT, present=True)
        check("2b judul baru tampil di admin", True)
        check("2b draf hasil edit tetap 404", fetch(f"/artikel/{SLUG}") == 404)

        before = click_row_action(TITLE_EDIT, 'button:has-text("Terbitkan")')
        wait_row_changed(TITLE_EDIT, before)
        check("2c status di DB published", db_field(SLUG) == "published", db_field(SLUG))
        check("2c terbit -> 200 di publik", fetch(f"/artikel/{SLUG}") == 200)

        pub.goto(f"{BASE}/artikel/{SLUG}", wait_until="networkidle")
        body = pub.inner_text("body")
        check("2c judul revisi tampil publik", "revisi" in body)
        check("2c body dirender", "Paragraf dua." in body)
        check("2c JSON-LD Article ada", '"@type":"Article"' in pub.content().replace(" ", ""))

        pub.goto(f"{BASE}/artikel", wait_until="networkidle")
        check("2c muncul di indeks /artikel", "revisi" in pub.inner_text("body"))
        pub.goto(f"{BASE}/artikel/kategori/guide", wait_until="networkidle")
        check("2c muncul di halaman kategori guide", "revisi" in pub.inner_text("body"))

        before = click_row_action(TITLE_EDIT, 'button:has-text("Jadikan draf")')
        wait_row_changed(TITLE_EDIT, before)
        check("2d status di DB draft", db_field(SLUG) == "draft", db_field(SLUG))
        check("2d tarik ke draf -> publik 404", fetch(f"/artikel/{SLUG}") == 404)

        before = click_row_action(TITLE_EDIT, 'button:has-text("Terbitkan")')
        wait_row_changed(TITLE_EDIT, before)
        check("2e terbit ulang -> 200", fetch(f"/artikel/{SLUG}") == 200)

        # ---------------- 3. KATEGORI ----------------
        go("/admin/kategori")
        page.fill('input[name="name"]', CAT_NAME)
        page.fill('input[name="slug"]', CAT_SLUG)
        page.click(CATEGORY_SUBMIT)
        wait_row(CAT_NAME, present=True)
        check("3a kategori tersimpan", True)
        check("3a halaman kategori baru 200", fetch(f"/artikel/kategori/{CAT_SLUG}") == 200)

        # Kategori kosong memang disembunyikan dari chip /artikel (tautan ke
        # halaman kosong dianggap rusak), jadi artikelnya dipindah dulu.
        open_edit(TITLE_EDIT)
        page.select_option('select[name="category"]', CAT_SLUG)
        submit_article()
        poll_until(
            "chip kategori baru muncul di /artikel",
            lambda: (lambda s: CAT_NAME in s)(_get("/artikel")),
        )
        check("3a chip kategori muncul di /artikel", True)
        pub.goto(f"{BASE}/artikel/kategori/{CAT_SLUG}", wait_until="networkidle")
        check("3a artikel tampil di kategori baru", "revisi" in pub.inner_text("body"))

        # 3b. edit nama kategori
        go("/admin/kategori")
        cat_row = page.locator("tr", has_text=CAT_NAME).first
        check("3b baris kategori ada", cat_row.count() == 1)
        cat_row.locator('button:has-text("Edit")').first.click()
        page.wait_for_function(
            "(n) => document.querySelector('input[name=\"name\"]')?.value === n",
            arg=CAT_NAME,
            timeout=TIMEOUT,
        )
        page.fill('input[name="name"]', CAT_NAME_EDIT)
        page.click(CATEGORY_SUBMIT)
        wait_row(CAT_NAME_EDIT, present=True)
        check("3b nama kategori berubah", True)

        # 3c. hapus ditolak selagi dipakai artikel
        row = page.locator("tr", has_text=CAT_NAME_EDIT).first
        row.locator('button:has-text("Hapus")').first.click()
        wait_text("masih dipakai", present=True)
        check("3c hapus ditolak saat dipakai", True, page.url)
        check("3c kategori masih ada", CAT_NAME_EDIT in page.content())

        # 3d. pindahkan artikel ke guide, lalu hapus kategori
        open_edit(TITLE_EDIT)
        page.select_option('select[name="category"]', "guide")
        submit_article()

        go("/admin/kategori")
        cat_row = page.locator("tr", has_text=CAT_NAME_EDIT).first
        cat_row.locator('button:has-text("Hapus")').first.click()
        wait_row(CAT_NAME_EDIT, present=False)
        check("3d kategori terhapus setelah kosong", True)
        check("3d halaman kategori lama 404", fetch(f"/artikel/kategori/{CAT_SLUG}") == 404)

        # 3e. hapus artikel uji
        row = row_of(TITLE_EDIT, "/admin/artikel")
        check("3e baris artikel siap dihapus", row.count() == 1)
        row.locator('button:has-text("Hapus")').first.click()
        wait_row(TITLE_EDIT, present=False)
        check("3e hilang dari admin", True)
        check("3e publik 404 setelah hapus", fetch(f"/artikel/{SLUG}") == 404)
        check("3e DB tidak ada baris", db_field(SLUG) == "TIDAK_ADA", db_field(SLUG))

        # ---------------- 4. BERITA ----------------
        go("/admin/berita")
        check("4a /admin/berita bisa dibuka", page.url.endswith("/admin/berita"), page.url)

        create_article(TITLE_NEWS, SLUG_NEWS, "news", "published")
        check("4b berita terbit 200", fetch(f"/artikel/{SLUG_NEWS}") == 200)

        pub.goto(f"{BASE}/artikel/kategori/news", wait_until="networkidle")
        check("4b muncul di kategori news", TITLE_NEWS in pub.inner_text("body"))
        pub.goto(f"{BASE}/artikel/kategori/rumor", wait_until="networkidle")
        check("4b TIDAK muncul di kategori rumor", TITLE_NEWS not in pub.inner_text("body"))

        go("/admin/berita")
        check("4b berita tampil di /admin/berita", TITLE_NEWS in page.inner_text("body"))

        row = row_of(TITLE_NEWS, "/admin/berita")
        row.locator('button:has-text("Hapus")').first.click()
        wait_row(TITLE_NEWS, present=False)
        check("4c berita terhapus dari publik", fetch(f"/artikel/{SLUG_NEWS}") == 404)
        check("4c DB tidak ada baris", db_field(SLUG_NEWS) == "TIDAK_ADA", db_field(SLUG_NEWS))

        browser.close()

    bad = [s for s in steps if not s[1]]
    print()
    if bad:
        print(f"HASIL: {len(bad)} GAGAL dari {len(steps)} asersi")
        for label, _, detail in bad:
            print(f"  - {label} {detail}")
        return 1
    print(f"HASIL: semua {len(steps)} asersi LULUS")
    return 0


def _get(path: str) -> str:
    """HTML halaman publik — dipakai untuk memeriksa chip filter."""
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "qa"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.read().decode("utf-8", "replace")


if __name__ == "__main__":
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001 - laporkan, jangan telan
        print(f"\nGAGAL TEKNIS: {type(exc).__name__}: {exc}")
        for label, ok, detail in steps:
            if not ok:
                print(f"  sebelumnya gagal: {label} {detail}")
        sys.exit(3)
