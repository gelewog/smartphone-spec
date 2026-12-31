import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3124"

PROBE = """
() => {
  const cs = (el) => (el ? getComputedStyle(el) : null);
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const header = document.querySelector('.site-header');
  const inner = document.querySelector('.header-inner');
  const logo = document.querySelector('.logo');
  const search = document.querySelector('.header-search');
  const nav = document.querySelector('.site-nav');
  const toggle = document.querySelector('.theme-toggle');
  const cta = document.querySelector('.nav-cta');
  const grid = document.querySelector('[class*="grid"]');
  const h1 = document.querySelector('h1');

  const de = document.documentElement;
  const wide = [];
  document.querySelectorAll('body *').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > de.clientWidth + 2 && r.height > 0) {
      wide.push(el.tagName + '.' + String(el.className).slice(0, 30));
    }
  });

  // overlaps between header items
  const items = [['logo', logo], ['search', search], ['nav', nav], ['toggle', toggle], ['cta', cta]]
    .filter(([, el]) => el && getComputedStyle(el).display !== 'none')
    .map(([n, el]) => [n, el.getBoundingClientRect()]);
  const overlaps = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const [an, a] = items[i], [bn, b] = items[j];
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) {
        overlaps.push(an + '/' + bn);
      }
    }
  }

  return {
    header: box(header),
    inner: box(inner),
    headerBg: cs(header).backgroundColor,
    headerShadow: cs(header).boxShadow.slice(0, 60),
    accentBar: getComputedStyle(header, '::before').height,
    logo: box(logo),
    search: box(search),
    nav: box(nav),
    toggle: box(toggle),
    cta: box(cta),
    toggleRadius: cs(toggle) ? cs(toggle).borderRadius : null,
    h1: box(h1),
    h1Size: cs(h1) ? cs(h1).fontSize : null,
    gridCols: grid ? cs(grid).gridTemplateColumns.split(' ').length : null,
    overflowX: de.scrollWidth - de.clientWidth,
    wide: wide.slice(0, 5),
    overlaps,
    bodyBg: cs(document.body).backgroundColor,
    mainBg: cs(document.querySelector('.site-main')).backgroundColor,
  };
}
"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await (await b.new_context()).new_page()

        for w, label in [(1360, "desktop"), (900, "tablet"), (390, "mobile")]:
            await page.set_viewport_size({"width": w, "height": 900})
            await page.goto(BASE + "/", wait_until="networkidle")
            await page.wait_for_timeout(220)
            d = await page.evaluate(PROBE)
            print(f"--- {label} ({w}px) ---")
            print(f"  header   h={d['header']['h']}  accent={d['accentBar']}  bg={d['headerBg']}")
            print(f"  logo     {d['logo']}")
            print(f"  search   {d['search']}")
            print(f"  nav      {d['nav']}")
            print(f"  toggle   {d['toggle']} r={d['toggleRadius']}")
            print(f"  cta      {d['cta']}")
            print(f"  h1       size={d['h1Size']} h={d['h1']['h']}")
            print(
                f"  gridCols={d['gridCols']}  overflowX={d['overflowX']}  overlaps={d['overlaps']}"
            )
            if d["wide"]:
                print(f"  WIDE: {d['wide']}")

        # tap target check on mobile
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.goto(BASE + "/", wait_until="networkidle")
        small = await page.evaluate(
            """() => {
              const bad = [];
              document.querySelectorAll('a, button').forEach((el) => {
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') return;
                const r = el.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) return;
                if (r.height < 30 || r.width < 24) {
                  bad.push([el.tagName, String(el.className).slice(0, 26),
                            Math.round(r.width) + 'x' + Math.round(r.height),
                            (el.textContent || '').trim().slice(0, 18)]);
                }
              });
              return bad.slice(0, 12);
            }"""
        )
        print(f"--- mobile tap targets < 30px high: {len(small)} ---")
        for s in small:
            print("   ", s)

        await b.close()


asyncio.run(main())
