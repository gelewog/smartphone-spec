"""Audit geometri header: gap antar elemen, keselarasan vertikal, tinggi target sentuh."""

import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3124"

PROBE = """
() => {
  const sel = {
    logo: '.header-inner .logo',
    nav: '.site-nav',
    search: '.header-search-slot .header-search',
    searchBtn: '.header-search-toggle',
    theme: '.theme-toggle',
    cta: '.header-actions > .nav-cta',
    menu: '.nav-toggle',
  };
  const out = {};
  for (const [k, s] of Object.entries(sel)) {
    const el = document.querySelector(s);
    if (!el) { out[k] = null; continue; }
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    // elemen tersembunyi (atau di dalam induk display:none) punya rect 0×0
    if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) {
      out[k] = null;
      continue;
    }
    out[k] = {
      x: +r.x.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
      cy: +(r.y + r.height / 2).toFixed(1),
      right: +(r.x + r.width).toFixed(1),
    };
  }
  const inner = document.querySelector('.header-inner').getBoundingClientRect();
  const header = document.querySelector('.site-header').getBoundingClientRect();
  const items = Object.entries(out).filter(([, v]) => v)
    .sort((a, b) => a[1].x - b[1].x);
  const gaps = [];
  for (let i = 1; i < items.length; i++) {
    gaps.push([items[i - 1][0] + '→' + items[i][0],
               +(items[i][1].x - items[i - 1][1].right).toFixed(1)]);
  }
  const centers = items.map(([k, v]) => [k, v.cy]);
  return {
    headerH: +header.height.toFixed(1),
    innerPadL: +(inner.x).toFixed(1),
    innerRight: +(inner.right).toFixed(1),
    items: out, gaps, centers,
    docW: document.documentElement.clientWidth,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}
"""


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for width in (1440, 1360, 1120, 1024, 900, 768, 559, 390, 320):
            page = await browser.new_page(viewport={"width": width, "height": 800})
            await page.goto(BASE + "/", wait_until="networkidle")
            await page.wait_for_timeout(200)
            r = await page.evaluate(PROBE)
            print(f"\n=== {width}px (header {r['headerH']}px, overflow {r['overflow']}) ===")
            for k, v in r["items"].items():
                if v:
                    print(
                        f"  {k:10s} x={v['x']:7.1f} w={v['w']:6.1f} h={v['h']:5.1f} cy={v['cy']:6.1f}"
                    )
            print("  gaps:", ", ".join(f"{a}={b}" for a, b in r["gaps"]))
            cys = [c for _, c in r["centers"]]
            if cys:
                spread = max(cys) - min(cys)
                flag = "OK" if spread <= 1.5 else "MISALIGNED"
                print(f"  vertical center spread = {spread:.1f}px  [{flag}]")
            # target sentuh
            small = await page.evaluate(
                """() => Array.from(document.querySelectorAll(
                     '.header-inner a, .header-inner button'))
                   .filter(el => { const cs = getComputedStyle(el);
                     return cs.display !== 'none' && cs.visibility !== 'hidden'; })
                   .map(el => [el.className, Math.round(el.getBoundingClientRect().height)])
                   .filter(([, h]) => h < 34)"""
            )
            print("  target < 34px:", small if small else "none")
            await page.close()
        await browser.close()


asyncio.run(main())
