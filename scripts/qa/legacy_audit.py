import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3111"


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
    return tuple(float(x) for x in parts[:3])


AUDIT = """
() => {
  const q = (s) => document.querySelector(s);
  const info = {};
  const pick = (sel, label) => {
    const el = q(sel);
    if (!el) { info[label] = null; return; }
    const cs = getComputedStyle(el);
    info[label] = {
      color: cs.color,
      bg: cs.backgroundColor,
      size: cs.fontSize,
      weight: cs.fontWeight,
      border: cs.borderColor,
    };
  };
  pick('body', 'body');
  pick('.site-header', 'header');
  pick('.logo-text', 'logoText');
  pick('.nav-link', 'navLink');
  pick('.nav-link[aria-current="page"]', 'navActive');
  pick('.theme-toggle', 'toggle');
  pick('.nav-cta', 'navCta');
  pick('h1', 'h1');
  pick('h2', 'h2');
  pick('p', 'p');
  pick('.eyebrow', 'eyebrow');
  pick('.site-footer', 'footer');

  // horizontal overflow check
  const de = document.documentElement;
  info.overflowX = de.scrollWidth - de.clientWidth;

  // any element wider than viewport
  const wide = [];
  document.querySelectorAll('*').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > de.clientWidth + 2 && r.height > 0) {
      wide.push((el.tagName + '.' + (el.className || '')).slice(0, 80));
    }
  });
  info.wide = wide.slice(0, 6);

  // theme toggle visibility of icons
  const sun = q('.theme-toggle .icon-sun');
  const moon = q('.theme-toggle .icon-moon');
  info.icons = {
    sun: sun ? getComputedStyle(sun).display : null,
    moon: moon ? getComputedStyle(moon).display : null,
  };
  return info;
}
"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await (await b.new_context()).new_page()
        await page.set_viewport_size({"width": 1360, "height": 950})

        for theme in ("light", "dark"):
            await page.goto(BASE + "/", wait_until="networkidle")
            await page.evaluate(
                "(t)=>{localStorage.setItem('smartspec-theme',t);document.documentElement.setAttribute('data-theme',t);}",
                theme,
            )
            await page.wait_for_timeout(250)
            info = await page.evaluate(AUDIT)
            print("=" * 62)
            print("THEME:", theme, "| overflowX:", info["overflowX"], "| icons:", info["icons"])
            body_bg = parse(info["body"]["bg"])
            for k in ("body", "logoText", "navLink", "navActive", "h1", "p", "eyebrow", "navCta"):
                v = info.get(k)
                if not v:
                    continue
                try:
                    c = ratio(parse(v["color"]), body_bg)
                    tag = "OK " if c >= 4.5 else "LOW"
                    print(f"  {tag} {k:10s} {v['color']:22s} vs bg -> {c:5.2f}  ({v['size']})")
                except Exception as e:
                    print("  ??", k, e)
            if info["wide"]:
                print("  WIDE ELEMENTS:", info["wide"])

        # mobile overflow
        await page.set_viewport_size({"width": 390, "height": 844})
        for theme in ("light", "dark"):
            await page.goto(BASE + "/", wait_until="networkidle")
            await page.evaluate(
                "(t)=>{localStorage.setItem('smartspec-theme',t);document.documentElement.setAttribute('data-theme',t);}",
                theme,
            )
            await page.wait_for_timeout(200)
            inf = await page.evaluate(AUDIT)
            print(f"MOBILE {theme}: overflowX={inf['overflowX']} wide={inf['wide']}")

        await b.close()


asyncio.run(main())
