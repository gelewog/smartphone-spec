#!/usr/bin/env python3
"""Parse HTML hasil scraping browser (scripts/qa/browser_scrape/raw) lalu
bandingkan dengan hasil scraping urllib (scripts/phonedb_data.json).

Memakai ulang parser dari scripts/phonedb_scrape.py (parse_specs, parse_price,
find_images, parse_feature_icons, parse_detail_slug, parse_detail_name) supaya
tidak ada logika parsing ganda.

Pemakaian:
  python3 scripts/qa/browser_scrape_compare.py
"""

from __future__ import annotations

import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
PROJECT = HERE.parent.parent
sys.path.insert(0, str(PROJECT / "scripts"))

import phonedb_scrape as ps  # noqa: E402

RAW = HERE / "browser_scrape" / "raw"
OUT = HERE / "browser_scrape" / "parsed.json"
REF = PROJECT / "scripts" / "phonedb_data.json"


def parse_html(h: str) -> dict | None:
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
    files = sorted(RAW.glob("id_*.html"))
    if not files:
        print(f"TIDAK ada HTML di {RAW} — jalankan browser_scrape_1_50.py dulu.")
        return 1

    parsed = {}
    for f in files:
        did = int(f.stem.split("_")[1])
        rec = parse_html(f.read_text(encoding="utf-8"))
        if rec:
            parsed[did] = rec

    OUT.write_text(json.dumps(parsed, indent=2, ensure_ascii=False), encoding="utf-8")

    ref = {r["phonedb_id"]: r for r in json.loads(REF.read_text(encoding="utf-8"))}
    ids = sorted(parsed)
    print(f"HTML      : {len(files)} file, {len(parsed)} halaman perangkat valid")
    print(f"pembanding: {len(ref)} record di phonedb_data.json (ID {min(ref)}..{max(ref)})")

    same_slug = same_specs = same_price = same_imgs = 0
    diff = []
    for did in ids:
        a, b = parsed[did], ref.get(did)
        if not b:
            diff.append((did, "tidak ada di phonedb_data.json"))
            continue
        if a["slug"] == b.get("slug"):
            same_slug += 1
        else:
            diff.append((did, f"slug {a['slug']} != {b.get('slug')}"))
        if a["specs"] == (b.get("specs") or {}):
            same_specs += 1
        else:
            ka, kb = set(a["specs"]), set(b.get("specs") or {})
            diff.append(
                (did, f"specs beda: hanya-browser={sorted(ka - kb)[:5]} "
                      f"hanya-urllib={sorted(kb - ka)[:5]}")
            )
        if (a["price"] or None) == (b.get("price") or None):
            same_price += 1
        if a["images"] == (b.get("images") or []):
            same_imgs += 1
        else:
            diff.append((did, f"images {len(a['images'])} vs {len(b.get('images') or [])}"))

    print(f"\ncocok: slug={same_slug}/{len(ids)} specs={same_specs}/{len(ids)} "
          f"price={same_price}/{len(ids)} images={same_imgs}/{len(ids)}")
    if diff:
        print(f"\nperbedaan ({len(diff)}):")
        for did, msg in diff[:20]:
            print(f"  id={did}: {msg}")
    else:
        print("\nsemua ID 1..50 identik antara scraping browser dan urllib.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
