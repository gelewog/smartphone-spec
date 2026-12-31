#!/usr/bin/env python3
"""Scrape live phonedb.net ID 1..50 memakai BROWSER (Playwright/Chromium).

Tujuan: verifikasi bahwa scraping lewat browser menghasilkan data yang sama
dengan scraping via urllib (scripts/phonedb_scrape.py), sekaligus menyimpan
HTML mentah per-ID sebagai bukti/arsip.

Output:
  scripts/qa/browser_scrape/raw/id_<NNN>.html  — HTML halaman detail
  scripts/qa/browser_scrape/index.json         — status per ID (http, title, bytes)

Pemakaian:
  python3 scripts/qa/browser_scrape_1_50.py [--start 1] [--end 50]
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import time

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "browser_scrape"
RAW = OUT / "raw"
RAW.mkdir(parents=True, exist_ok=True)

BASE = "https://phonedb.net/index.php?m=device&id={id}"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", type=int, default=1)
    ap.add_argument("--end", type=int, default=50)
    ap.add_argument("--delay", type=float, default=0.6)
    args = ap.parse_args()

    index = []
    t0 = time.time()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(
            user_agent=(
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            ),
            viewport={"width": 1280, "height": 900},
        )
        page = ctx.new_page()
        page.set_default_timeout(45000)

        for did in range(args.start, args.end + 1):
            rec = {"id": did, "ok": False}
            try:
                resp = page.goto(BASE.format(id=did), wait_until="domcontentloaded")
                rec["http"] = resp.status if resp else None
                rec["url"] = page.url
                rec["title"] = page.title()
                html = page.content()
                rec["bytes"] = len(html)
                path = RAW / f"id_{did:03d}.html"
                path.write_text(html, encoding="utf-8")
                rec["ok"] = "Device Specs" in (rec["title"] or "")
                rec["file"] = str(path.name)
            except Exception as e:  # satu ID gagal tidak menghentikan rentang
                rec["error"] = repr(e)
            index.append(rec)
            print(
                f"{'OK ' if rec['ok'] else 'MISS'} id={did} "
                f"http={rec.get('http')} bytes={rec.get('bytes')} "
                f"{rec.get('title','')[:60]}"
            )
            time.sleep(args.delay)

        ctx.close()
        browser.close()

    (OUT / "index.json").write_text(
        json.dumps(index, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    ok = sum(1 for r in index if r["ok"])
    print(
        f"\nDONE ids={args.start}-{args.end} ok={ok}/{len(index)} "
        f"in {time.time() - t0:.1f}s -> {OUT}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
