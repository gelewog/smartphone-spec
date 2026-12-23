"""Audit aksesibilitas keyboard: urutan Tab, focus ring, skip link, drawer trap."""

import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3124"
FAILS = []


def check(name, ok, detail=""):
    print(("  PASS " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))
    if not ok:
        FAILS.append(name)


async def tab_order(page, n=8):
    seq = []
    for _ in range(n):
        await page.keyboard.press("Tab")
        await page.wait_for_timeout(60)
        info = await page.evaluate(
            """() => {
              const el = document.activeElement;
              if (!el) return null;
              const cs = getComputedStyle(el);
              return {
                tag: el.tagName,
                cls: String(el.className).slice(0, 30),
                label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 26),
                ring: cs.boxShadow !== 'none',
              };
            }"""
        )
        seq.append(info)
    return seq


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        # ---------- desktop ----------
        page = await browser.new_page(viewport={"width": 1360, "height": 900})
        await page.goto(BASE + "/", wait_until="networkidle")
        print("--- desktop: skip link ---")
        await page.keyboard.press("Tab")
        await page.wait_for_timeout(120)
        first = await page.evaluate(
            """() => {
              const el = document.activeElement;
              const cs = getComputedStyle(el);
              return { cls: el.className, text: el.textContent.trim(),
                       y: Math.round(el.getBoundingClientRect().y),
                       visible: cs.transform };
            }"""
        )
        check("Tab pertama = skip link", "skip-link" in first["cls"], str(first["cls"]))
        check("skip link terlihat saat fokus", first["y"] >= 0, f"y={first['y']}")

        print("--- desktop: urutan tab header ---")
        await page.evaluate("document.activeElement.blur()")
        seq = await tab_order(page, 9)
        names = [f"{s['tag']}:{s['label']}" for s in seq if s]
        for n in names:
            print("   ", n)
        joined = " | ".join(names)
        check("logo ada di urutan tab", "SmartSpec" in joined or "beranda" in joined, "")
        check("nav Katalog ada", "Katalog" in joined, "")
        check("kolom cari ada", "INPUT" in joined, "")
        check("semua fokus punya ring", all(s["ring"] for s in seq if s), "")

        print("--- desktop: focus ring pada nav ---")
        await page.locator(".nav-link").first.focus()
        ring = await page.evaluate(
            "getComputedStyle(document.activeElement).boxShadow"
        )
        check("nav-link punya focus ring", ring != "none", ring[:40])

        await page.close()

        # ---------- mobile: focus trap ----------
        page = await browser.new_page(viewport={"width": 390, "height": 844})
        await page.goto(BASE + "/", wait_until="networkidle")
        await page.locator(".nav-toggle").click()
        await page.wait_for_timeout(400)
        print("--- mobile: focus trap di drawer ---")

        # Tab keliling 12x, fokus harus tetap di dalam drawer
        escaped = False
        for _ in range(12):
            await page.keyboard.press("Tab")
            await page.wait_for_timeout(50)
            inside = await page.evaluate(
                "document.querySelector('.nav-drawer').contains(document.activeElement)"
            )
            if not inside:
                escaped = True
                break
        check("fokus tidak keluar dari drawer (12x Tab)", not escaped)

        # Shift+Tab dari elemen pertama harus membungkus ke terakhir
        await page.evaluate(
            """() => {
              const d = document.querySelector('.nav-drawer');
              const f = d.querySelectorAll('a[href], button');
              f[0].focus();
            }"""
        )
        await page.keyboard.press("Shift+Tab")
        await page.wait_for_timeout(80)
        wrapped = await page.evaluate(
            """() => {
              const d = document.querySelector('.nav-drawer');
              const f = Array.from(d.querySelectorAll('a[href], button'));
              return document.activeElement === f[f.length - 1];
            }"""
        )
        check("Shift+Tab membungkus ke elemen terakhir", wrapped)

        # aria-hidden konsisten saat tertutup
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(400)
        state = await page.evaluate(
            """() => {
              const d = document.querySelector('.nav-drawer');
              return { hidden: d.getAttribute('aria-hidden'), inert: d.hasAttribute('inert') };
            }"""
        )
        check("drawer tertutup: aria-hidden=true", state["hidden"] == "true", str(state))
        check("drawer tertutup: inert", state["inert"], str(state))

        await page.close()
        await browser.close()

    print()
    if FAILS:
        print(f"{len(FAILS)} GAGAL: {FAILS}")
        raise SystemExit(1)
    print("SEMUA PEMERIKSAAN A11Y KEYBOARD LULUS")


asyncio.run(main())
