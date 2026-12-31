#!/usr/bin/env python3
"""Bangun ulang record ID 1..50 dari HTML hasil scraping browser.

Latar belakang: `phonedb_scrape.find_images()` versi lama memakai regex global
`src="img/..."` sehingga ikut mengambil thumbnail blok sidebar "Recently
viewed" / "Related" milik perangkat LAIN. Akibatnya gallery tiap perangkat
berisi ~10 foto perangkat lain (506 dari 573 URL).

Skrip ini mem-parse ulang HTML yang sudah tersimpan (scripts/qa/browser_scrape/raw)
dengan parser yang sudah diperbaiki (og:image + img/gallery/ hanya), lalu:
  1. menulis ulang record terkait di scripts/phonedb_data.json
  2. mengunduh ulang gambar utama + gallery ke public/uploads (<slug>.jpg, <slug>_N.jpg)
  3. menghapus file gambar lama milik slug tersebut yang sudah tidak dipakai

Pemakaian:
  python3 scripts/qa/rebuild_records_from_html.py --apply
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
PROJECT = HERE.parent.parent
sys.path.insert(0, str(PROJECT / "scripts"))

import phonedb_scrape as ps  # noqa: E402

RAW = HERE / "browser_scrape" / "raw"
DATA_FILE = PROJECT / "scripts" / "phonedb_data.json"
IMGDIR = PROJECT / "public" / "uploads"


def parse_html(h: str):
    if not ps.is_device_page(h):
        return None
    name = ps.parse_detail_name(h)
    if not name:
        return None
    specs = ps.parse_specs(h)
    return {
        "name": name,
        "slug": ps.parse_detail_slug(h) or ps.slugify(name),
        "brand": specs.get("Brand") or name.split(" ")[0],
        "specs": specs,
        "features": ps.parse_feature_icons(h),
        "price": ps.parse_price(h),
        "images": ps.find_images(h),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="tulis file + unduh gambar")
    args = ap.parse_args()

    records = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    by_id = {r.get("phonedb_id"): r for r in records}

    files = sorted(RAW.glob("id_*.html"))
    if not files:
        print(f"tidak ada HTML di {RAW}")
        return 1

    changed = 0
    removed = 0
    downloaded = 0
    for f in files:
        did = int(f.stem.split("_")[1])
        rec_old = by_id.get(did)
        if not rec_old:
            continue
        parsed = parse_html(f.read_text(encoding="utf-8"))
        if not parsed:
            print(f"SKIP id={did}: bukan halaman perangkat")
            continue

        slug = parsed["slug"]
        imgs = parsed["images"]
        new_files = []
        for i, url in enumerate(imgs):
            ext = os.path.splitext(url)[1] or ".jpg"
            new_files.append(str(IMGDIR / (slug + ("" if i == 0 else f"_{i}") + ext)))

        removed_here = 0
        if args.apply:
            for i, url in enumerate(imgs):
                try:
                    data = ps.fetch(url)
                except Exception as e:
                    print(f"  ERR unduh id={did} {url}: {e!r}")
                    continue
                p = new_files[i]
                os.makedirs(os.path.dirname(p), exist_ok=True)
                with open(p, "wb") as fh:
                    fh.write(data)
                downloaded += 1

            # Hapus file lama milik slug ini yang tidak lagi dipakai (.jpg & .webp).
            keep = {os.path.basename(x) for x in new_files}
            keep |= {os.path.splitext(k)[0] + ".webp" for k in keep}
            for old in IMGDIR.iterdir():
                n = old.name
                if not n.startswith(slug + ".") and not n.startswith(slug + "_"):
                    continue
                if not n.endswith((".jpg", ".jpeg", ".png", ".webp")):
                    continue
                if n in keep:
                    continue
                old.unlink()
                removed_here += 1
        removed += removed_here

        rec_old.update(
            {
                "slug": slug,
                "brand": parsed["brand"],
                "model": parsed["name"],
                "title": parsed["name"],
                "specs": parsed["specs"],
                "features": parsed["features"],
                "price": parsed["price"],
                "images": imgs,
                "gallery_files": new_files,
                "gallery_count": len(new_files),
            }
        )
        if new_files and args.apply:
            rec_old["image_file"] = new_files[0]
            rec_old["image_bytes"] = os.path.getsize(new_files[0])
        changed += 1
        print(
            f"id={did} slug={slug} specs={len(parsed['specs'])} "
            f"imgs={len(imgs)} (dihapus={removed_here})"
        )

    print(
        f"\n{'DIAPPLY' if args.apply else 'DRY-RUN'}: records={changed} "
        f"unduhan={downloaded} file_dihapus={removed}"
    )
    if args.apply:
        DATA_FILE.write_text(
            json.dumps(
                sorted(records, key=lambda r: (r.get("phonedb_id") or 0)),
                indent=2,
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        print(f"WROTE {DATA_FILE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
