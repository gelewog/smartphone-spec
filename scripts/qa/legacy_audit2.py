import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3112"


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
    parts = [p.strip() for p in nums.split(",")]
    vals = [float(x) for x in parts]
    alpha = vals[3] if len(vals) > 3 else 1.0
    return tuple(vals[:3]), alpha


AUDIT = """
() => {
  const eff = (el) => {
    let node = el;
    while (node && node !== document.documentElement) {
      const cs = getComputedStyle(node);
      const bg = cs.backgroundColor;
      const m = bg.match(/rgba?\\(([^)]+)\\)/);
      if (m) {
        const parts = m[1].split(',').map(Number);
        const a = parts.length > 3 ? parts[3] : 1;
        if (a > 0.9) return bg;
      }
      node = node.parentElement;
    }
    return getComputedStyle(document.body).backgroundColor;
  };
  const rows = [];
  const sels = [
    ['h1', 'h1 hero'],
    ['h2', 'section title'],
    ['.lead', 'hero lead'],
    ['.eyebrow', 'eyebrow pill'],
    ['.nav-link', 'nav link'],
    ['.nav-link[aria-current="page"]', 'nav active'],
    ['.nav-cta', 'nav cta'],
    ['.theme-toggle', 'theme toggle'],
    ['.searchBtn', 'search button'],
    ['.chip', 'filter chip'],
    ['.cardPrice', 'card price'],
    ['.cardModel', 'card model'],
    ['.cardBrand', 'card brand'],
    ['.cardSpecs li', 'spec chip'],
    ['.flag', 'flag 5G'],
    ['.flagMuted', 'flag muted'],
    ['.brandName', 'brand name'],
    ['.brandCount', 'brand count'],
    ['.primaryBtn', 'primary btn'],
    ['.ghostBtn', 'ghost btn'],
    ['.footer-brand p', 'footer text'],
    ['.footer-links a', 'footer link'],
    ['.footer-meta', 'footer meta'],
    ['.stats dt', 'stat label'],
    ['.stats dd', 'stat value'],
    ['.heroCardCta', 'hero cta'],
    ['.heroCardPrice', 'hero price'],
    ['.displayAccent', 'hero accent'],
  ];
  for (const [sel, label] of sels) {
    const el = document.querySelector(sel);
    if (!el) { rows.push([label, null, null, null, null]); continue; }
    const cs = getComputedStyle(el);
    rows.push([label, cs.color, eff(el), cs.fontSize, cs.fontWeight]);
  }
  return { rows, bodyBg: getComputedStyle(document.body).backgroundColor };
}
"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await (await b.new_context()).new_page()
        await page.set_viewport_size({"width": 1360, "height": 950})

        problems = []
        for theme in ("light", "dark"):
            await page.goto(BASE + "/", wait_until="networkidle")
            await page.evaluate(
                "(t)=>{localStorage.setItem('smartspec-theme',t);document.documentElement.setAttribute('data-theme',t);}",
                theme,
            )
            await page.wait_for_timeout(350)
            data = await page.evaluate(AUDIT)
            print("=" * 74)
            print(f"THEME {theme}  bodyBg={data['bodyBg']}")
            for label, fg, bg, size, weight in data["rows"]:
                if fg is None:
                    print(f"  --   {label:16s} (not on page)")
                    continue
                try:
                    fc, fa = parse(fg)
                    bc, ba = parse(bg)
                    r = ratio(fc, bc)
                    big = size and float(size.replace("px", "")) >= 24
                    need = 3.0 if big else 4.5
                    tag = "OK " if r >= need else "LOW"
                    if r < need:
                        problems.append((theme, label, round(r, 2), fg, bg))
                    print(
                        f"  {tag} {label:16s} {r:5.2f} (need {need}) {size:>6s} w{weight:<4s} {fg} on {bg}"
                    )
                except Exception as e:
                    print("  ??", label, fg, bg, e)

        print("=" * 74)
        print("PROBLEMS:", len(problems))
        for pr in problems:
            print("  ", pr)
        await b.close()


asyncio.run(main())
