"""Audit tab order header — murni keyboard, tanpa blur() yang mengacaukan
sequential focus navigation starting point milik browser.
"""

import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3124"
FAILS = []


def check(name, ok, detail=""):
    print(("  PASS " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))
    if not ok:
        FAILS.append(name)


async def current(page):
    return await page.evaluate(
        """() => {
          const el = document.activeElement;
          if (!el) return { tag: 'null' };
          return {
            tag: el.tagName,
            id: el.id || '',
            label: (el.getAttribute('aria-label') || '').trim(),
            inHeader: !!el.closest('.site-header'),
            inRow: !!el.closest('#header-search-row'),
            inDrawer: !!el.closest('.nav-drawer'),
          };
        }"""
    )


async def tab_until(page, predicate, limit=15):
    """Tab sampai predicate(current) benar; kembalikan daftar yang dilewati."""
    seen = []
    for _ in range(limit):
        await page.keyboard.press("Tab")
        await page.wait_for_timeout(60)
        cur = await current(page)
        seen.append(cur)
        if predicate(cur):
            return cur, seen
    return None, seen


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        # ---------- 1024: tombol cari tampil, baris tertutup ----------
        page = await browser.new_page(viewport={"width": 1024, "height": 800})
        await page.goto(BASE + "/", wait_until="networkidle")
        print("--- 1024px: tab order (baris cari tertutup) ---")

        cur, seen = await tab_until(page, lambda c: c.get("label") == "Buka pencarian")
        order = [
            f"{c['tag']}#{c['id']}{'[' + c['label'] + ']' if c['label'] else ''}" for c in seen
        ]
        for i, o in enumerate(order, 1):
            print(f"   {i:2d}. {o}")

        check("tombol cari tercapai via Tab", cur is not None)
        check("baris cari tertutup tidak pernah difokus", not any(c.get("inRow") for c in seen))
        check(
            "logo & nav lebih dulu dari tombol cari",
            any(c.get("label", "").startswith("SmartSpec") for c in seen),
        )

        # ---------- buka baris cari lewat Enter ----------
        print("--- 1024px: buka baris cari via Enter ---")
        await page.keyboard.press("Enter")
        await page.wait_for_timeout(450)
        cur = await current(page)
        check(
            "fokus otomatis masuk ke input cari", cur.get("id") == "header-search-mobile", str(cur)
        )
        check("input berada di dalam baris cari", cur.get("inRow"))

        # Tab berikutnya harus keluar dari header (baris cari elemen terakhir)
        await page.keyboard.press("Tab")
        await page.wait_for_timeout(80)
        nxt = await current(page)
        check("Tab dari input keluar header ke konten", not nxt.get("inHeader"), str(nxt))

        # Shift+Tab kembali ke dalam baris cari
        await page.keyboard.press("Shift+Tab")
        await page.wait_for_timeout(80)
        back = await current(page)
        check("Shift+Tab kembali ke input cari", back.get("inRow"), str(back))
        await page.close()

        # ---------- 1360: hanya satu input header terlihat ----------
        page = await browser.new_page(viewport={"width": 1360, "height": 900})
        await page.goto(BASE + "/", wait_until="networkidle")
        print("--- 1360px ---")
        visible = await page.evaluate(
            """() => Array.from(document.querySelectorAll('.site-header input'))
                 .filter(el => el.getBoundingClientRect().width > 0)
                 .map(el => el.id)"""
        )
        check("tepat 1 input header terlihat", len(visible) == 1, str(visible))

        cur, seen = await tab_until(page, lambda c: c.get("id") == "header-q")
        check("input cari inline tercapai via Tab", cur is not None)
        await page.close()

        # ---------- 390: drawer ----------
        page = await browser.new_page(viewport={"width": 390, "height": 844})
        await page.goto(BASE + "/", wait_until="networkidle")
        print("--- 390px: drawer ---")
        cur, seen = await tab_until(page, lambda c: c.get("label") == "Buka menu")
        check("hamburger tercapai via Tab", cur is not None)
        await page.keyboard.press("Enter")
        await page.wait_for_timeout(450)
        cur = await current(page)
        check("fokus pindah ke dalam drawer", cur.get("inDrawer"), str(cur))

        # Tab 10x harus tetap di drawer
        stayed = True
        for _ in range(10):
            await page.keyboard.press("Tab")
            await page.wait_for_timeout(50)
            c = await current(page)
            if not c.get("inDrawer"):
                stayed = False
                break
        check("fokus terperangkap di drawer (10x Tab)", stayed)
        await page.close()

        await browser.close()

    print()
    if FAILS:
        print(f"{len(FAILS)} GAGAL: {FAILS}")
        raise SystemExit(1)
    print("SEMUA PEMERIKSAAN TAB ORDER LULUS")


asyncio.run(main())
