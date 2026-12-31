"""Ukur kontras dari piksel nyata (ground truth) pada header.

Latar diambil dari strip atas kotak (area padding, bebas teks/ikon),
teks diambil dari piksel yang paling kontras terhadap latar itu.
Ini menangani latar bergradien (tombol CTA) yang tidak terbaca lewat
getComputedStyle().backgroundColor.
"""

import asyncio
import os
from collections import Counter

from PIL import Image
from playwright.async_api import async_playwright

BASE = "http://localhost:3124"
TMP = "/tmp/hdr_px"
os.makedirs(TMP, exist_ok=True)
SCALE = 2


def rel_lum(rgb):
    def f(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = rgb[:3]
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def ratio(c1, c2):
    l1, l2 = rel_lum(c1), rel_lum(c2)
    return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)


def analyse(path, box, label):
    img = Image.open(path).convert("RGB")
    x, y, w, h = (int(round(v * SCALE)) for v in box)

    # --- latar: strip 2px di bagian atas, diinset 30% agar bebas sudut bulat
    inset = int(w * 0.3)
    top = img.crop((x + inset, y + 1, x + w - inset, y + 3))
    bg = Counter(top.getdata()).most_common(1)[0][0]

    # --- teks: piksel paling kontras di seluruh kotak
    crop = img.crop((x, y, x + w, y + h))
    counts = Counter(crop.getdata())
    text = max(counts, key=lambda c: ratio(c, bg))
    r = ratio(text, bg)

    print(f"  {label:22s} teks={text} latar={bg} rasio={r:5.2f}:1")
    return r


BOXES_JS = """
() => {
  const b = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  return {
    'nav-link': b('.nav-link'),
    'kbd /': b('.header-search-kbd'),
    'CTA admin': b('.header-actions > .nav-cta'),
    'logo teks': b('.header-inner .logo-text'),
    'placeholder': b('.header-search input'),
  };
}
"""


async def main():
    results = []
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        for theme in ("light", "dark"):
            page = await browser.new_page(
                viewport={"width": 1360, "height": 300}, device_scale_factor=SCALE
            )
            await page.goto(BASE + "/", wait_until="networkidle")
            await page.evaluate(
                "(t) => { localStorage.setItem('smartspec-theme', t);"
                "document.documentElement.setAttribute('data-theme', t); }",
                theme,
            )
            await page.wait_for_timeout(500)
            shot = f"{TMP}/hdr-{theme}.png"
            await page.screenshot(path=shot, clip={"x": 0, "y": 0, "width": 1360, "height": 63})
            boxes = await page.evaluate(BOXES_JS)
            print(f"\n=== {theme} @1360 (piksel nyata) ===")
            for key, bx in boxes.items():
                if not bx:
                    continue
                results.append(
                    (theme, key, analyse(shot, (bx["x"], bx["y"], bx["w"], bx["h"]), key))
                )
            await page.close()

        for theme in ("light", "dark"):
            page = await browser.new_page(
                viewport={"width": 390, "height": 760}, device_scale_factor=SCALE
            )
            await page.goto(BASE + "/", wait_until="networkidle")
            await page.evaluate(
                "(t) => { localStorage.setItem('smartspec-theme', t);"
                "document.documentElement.setAttribute('data-theme', t); }",
                theme,
            )
            await page.locator(".nav-toggle").click()
            await page.wait_for_timeout(600)
            shot = f"{TMP}/drawer-{theme}.png"
            await page.screenshot(path=shot)
            boxes = await page.evaluate(
                """() => {
                  const b = (sel) => {
                    const el = document.querySelector(sel);
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    return { x: r.x, y: r.y, w: r.width, h: r.height };
                  };
                  return {
                    'drawer label': b('.drawer-nav-label'),
                    'drawer hint': b('.drawer-nav-hint'),
                    'drawer judul': b('.nav-drawer-title'),
                  };
                }"""
            )
            print(f"\n=== drawer {theme} @390 (piksel nyata) ===")
            for key, bx in boxes.items():
                if not bx:
                    continue
                results.append(
                    (theme, key, analyse(shot, (bx["x"], bx["y"], bx["w"], bx["h"]), key))
                )
            await page.close()

        await browser.close()

    print()
    bad = [(t, k, r) for t, k, r in results if r < 4.5]
    if bad:
        print("GAGAL (<4.5:1):", bad)
        raise SystemExit(1)
    print(f"SEMUA {len(results)} PENGUKURAN KONTRAS LULUS (≥4.5:1)")


asyncio.run(main())
