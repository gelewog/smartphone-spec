"""Asap terakhir setelah DB dibersihkan: semua halaman artikel harus sehat.

Kondisi "0 artikel" adalah keadaan paling rawan: halaman indeks jadi kosong,
chip kategori hilang (semua kategori ber-count 0), sitemap artikel kosong, dan
halaman kategori bisa ikut 404. Probe ini memastikan tidak ada yang pecah.
"""

from __future__ import annotations

import sys
import urllib.error
import urllib.request

BASE = "http://localhost:3100"
PATHS = [
    "/",
    "/artikel",
    "/artikel/kategori/news",
    "/artikel/kategori/guide",
    "/sitemap.xml",
    "/sitemap-articles.xml",
    "/admin",
]


def get(path: str):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "qa"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


bad = 0
for path in PATHS:
    status, body = get(path)
    ok = status in (200, 307, 302)
    print(f"{'PASS' if ok else 'FAIL'} {path} -> {status} ({len(body)} byte)")
    if not ok:
        bad += 1

status, body = get("/artikel")
print()
print("indeks /artikel menampilkan pesan kosong:", "Belum ada artikel" in body)
print("indeks /artikel masih memuat chip    :", "/artikel/kategori/" in body)

status, body = get("/sitemap-articles.xml")
print("sitemap artikel valid (ada <urlset)  :", "<urlset" in body)

sys.exit(1 if bad else 0)
