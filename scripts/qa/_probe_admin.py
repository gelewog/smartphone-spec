import asyncio
import json
import os

from playwright.async_api import async_playwright

ROOT = "/home/gelewog/workspace/livechat-ai-vanilla/projects/smartphone-spec"
BASE = "http://localhost:3000"


def password():
    for line in open(os.path.join(ROOT, ".env"), encoding="utf-8"):
        line = line.strip()
        if line.startswith("ADMIN_PASSWORD="):
            return line.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


PROBE = """
() => {
  const out = {};
  const el = document.querySelector('.adminLayout');
  if (!el) return {missing: true, html: document.querySelector('main')?.innerHTML.slice(0, 500)};
  const cs = getComputedStyle(el);
  out.adminLayout = {display: cs.display, minHeight: cs.minHeight};
  const side = document.querySelector('.adminSidebar');
  if (side) {
    const s = getComputedStyle(side);
    out.sidebar = {position: s.position, width: s.width, top: s.top, box: side.getBoundingClientRect().toJSON()};
  }
  const main = document.querySelector('.adminMain');
  if (main) {
    const m = getComputedStyle(main);
    out.main = {marginLeft: m.marginLeft, box: main.getBoundingClientRect().toJSON()};
  }
  const links = [...document.querySelectorAll('.adminNavLink')].map(a => ({
    text: a.textContent.trim(), cls: a.className,
    rect: a.getBoundingClientRect().toJSON(),
    color: getComputedStyle(a).color,
    bg: getComputedStyle(a).backgroundColor,
  }));
  out.navLinks = links;
  const table = document.querySelector('table');
  out.table = table ? {
    cls: table.className,
    rect: table.getBoundingClientRect().toJSON(),
    overflow: table.scrollWidth > table.clientWidth,
  } : null;
  out.docScrollX = document.documentElement.scrollWidth > document.documentElement.clientWidth;
  return out;
}
"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await b.new_page(viewport={"width": 1360, "height": 950})
        await page.goto(f"{BASE}/admin", wait_until="networkidle")
        f = page.locator("#password")
        if await f.count():
            await f.fill(password())
            await page.get_by_role("button", name="Masuk").click()
            await page.wait_for_timeout(2500)
        print("url:", page.url)
        print(json.dumps(await page.evaluate(PROBE), indent=2)[:4000])

        # 390px mobile
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.wait_for_timeout(400)
        probe_mobile = await page.evaluate(PROBE)
        print("MOBILE docScrollX:", probe_mobile.get("docScrollX"))
        print("MOBILE table overflow:", (probe_mobile.get("table") or {}).get("overflow"))
        print("MOBILE sidebar box:", json.dumps((probe_mobile.get("sidebar") or {}).get("box")))
        await b.close()


asyncio.run(main())
