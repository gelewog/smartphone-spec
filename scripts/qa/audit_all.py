import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3123"


def lum(rgb):
    def f(c):
        c = c / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = rgb
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def ratio(a, b):
    la, lb = lum(a), lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def parse(s):
    nums = s.replace("rgba(", "").replace("rgb(", "").replace(")", "")
    vals = [float(x) for x in nums.split(",")]
    alpha = vals[3] if len(vals) > 3 else 1.0
    return tuple(vals[:3]), alpha


# For each text node, take the *worst-case* ratio across the colours actually
# painted behind it: solid background-color, or every stop of a gradient.
AUDIT = """
() => {
  const stops = (img) => {
    const out = [];
    const re = /rgba?\\([^)]+\\)/g;
    let m;
    while ((m = re.exec(img))) {
      const p = m[0].replace(/rgba?\\(|\\)/g, '').split(',').map(Number);
      const a = p.length > 3 ? p[3] : 1;
      if (a > 0.85) out.push('rgb(' + p[0] + ',' + p[1] + ',' + p[2] + ')');
    }
    return out;
  };
  const behind = (el) => {
    let node = el;
    while (node && node !== document.documentElement) {
      const cs = getComputedStyle(node);
      const m = cs.backgroundColor.match(/rgba?\\(([^)]+)\\)/);
      if (m) {
        const p = m[1].split(',').map(Number);
        const a = p.length > 3 ? p[3] : 1;
        if (a > 0.85) return [cs.backgroundColor];
      }
      const g = cs.backgroundImage;
      if (g && g.includes('gradient')) {
        const s = stops(g);
        if (s.length) return s;
      }
      node = node.parentElement;
    }
    return [getComputedStyle(document.body).backgroundColor];
  };
  const out = [];
  const seen = new Set();
  document.querySelectorAll('body *').forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    const own = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
      .map((n) => n.textContent.trim()).join(' ');
    if (!own) return;
    const key = el.tagName + '|' + (el.className || '') + '|' + own.slice(0, 24);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      tag: el.tagName.toLowerCase(),
      cls: String(el.className || '').split(' ')[0].slice(0, 40),
      text: own.slice(0, 44),
      color: cs.color,
      bgs: behind(el),
      size: parseFloat(cs.fontSize),
      weight: cs.fontWeight,
    });
  });
  return out;
}
"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await (await b.new_context()).new_page()
        await page.set_viewport_size({"width": 1360, "height": 1000})

        await page.goto(BASE + "/katalog", wait_until="networkidle")
        slug = await page.evaluate(
            """() => { const a=document.querySelector('a[href^="/perangkat/"]');
                       return a?a.getAttribute('href'):null; }"""
        )

        pages = [
            ("/", "home"),
            ("/katalog", "katalog"),
            ("/banding", "banding"),
            ("/tentang", "tentang"),
            ("/admin", "admin"),
        ]
        if slug:
            pages.append((slug, "detail"))

        total = 0
        for url, name in pages:
            for theme in ("light", "dark"):
                await page.goto(BASE + url, wait_until="networkidle")
                await page.evaluate(
                    "(t)=>{localStorage.setItem('smartspec-theme',t);document.documentElement.setAttribute('data-theme',t);}",
                    theme,
                )
                await page.wait_for_timeout(260)
                rows = await page.evaluate(AUDIT)
                bad = []
                for r in rows:
                    fc, fa = parse(r["color"])
                    if fa < 0.5:
                        continue
                    worst = None
                    for bg in r["bgs"]:
                        bc, _ = parse(bg)
                        v = ratio(fc, bc)
                        if worst is None or v < worst[0]:
                            worst = (v, bg)
                    big = r["size"] >= 24 or (r["size"] >= 18.66 and int(r["weight"]) >= 700)
                    need = 3.0 if big else 4.5
                    if worst and worst[0] < need:
                        bad.append(
                            (
                                round(worst[0], 2),
                                need,
                                r["tag"],
                                r["cls"],
                                r["text"],
                                r["color"],
                                worst[1],
                            )
                        )
                total += len(bad)
                flag = "CLEAN" if not bad else f"{len(bad)} ISSUE(S)"
                print(f"{name:9s} {theme:5s} {len(rows):4d} nodes  {flag}")
                for v in bad[:10]:
                    print(
                        f"    {v[0]:5.2f} < {v[1]}  <{v[2]} '{v[3]}'>  \"{v[4][:30]}\"  {v[5]} on {v[6]}"
                    )

        print("\nTOTAL REAL ISSUES:", total)
        await b.close()


asyncio.run(main())
