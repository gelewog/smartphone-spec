"""Uji perilaku header baru: drawer, search toggle, Escape, focus trap, pintasan '/'."""

import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3124"
FAILS = []


def check(name, ok, detail=""):
    print(("  PASS " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))
    if not ok:
        FAILS.append(name)


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        # ---------------- mobile 390 ----------------
        page = await browser.new_page(viewport={"width": 390, "height": 844})
        await page.goto(BASE + "/", wait_until="networkidle")
        print("--- mobile 390 ---")

        check(
            "nav desktop disembunyikan",
            await page.locator(".site-nav").is_hidden(),
        )
        check(
            "hamburger terlihat",
            await page.locator(".nav-toggle").is_visible(),
        )
        check(
            "drawer tertutup awalnya",
            await page.locator(".nav-drawer").get_attribute("aria-hidden") == "true",
        )

        # buka drawer
        await page.locator(".nav-toggle").click()
        await page.wait_for_timeout(350)
        check(
            "drawer terbuka",
            await page.locator(".nav-drawer").get_attribute("aria-hidden") == "false",
        )
        check("scrim aktif", await page.locator(".nav-scrim.is-open").count() == 1)
        check(
            "aria-expanded=true",
            await page.locator(".nav-toggle").get_attribute("aria-expanded") == "true",
        )
        check(
            "body scroll terkunci",
            await page.evaluate("getComputedStyle(document.body).overflow") == "hidden",
        )
        # fokus pindah ke dalam drawer
        await page.wait_for_timeout(200)
        inbox = await page.evaluate(
            "document.querySelector('.nav-drawer').contains(document.activeElement)"
        )
        check("fokus masuk ke drawer", inbox)

        # link drawer terlihat & tinggi ≥ 44
        heights = await page.evaluate(
            "Array.from(document.querySelectorAll('.drawer-nav-link'))"
            ".map(el => Math.round(el.getBoundingClientRect().height))"
        )
        check("tinggi link drawer ≥ 44px", all(h >= 44 for h in heights), str(heights))

        # Escape menutup
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(350)
        check(
            "Escape menutup drawer",
            await page.locator(".nav-drawer").get_attribute("aria-hidden") == "true",
        )
        focused = await page.evaluate(
            "document.activeElement && document.activeElement.className"
        )
        check("fokus kembali ke hamburger", "nav-toggle" in str(focused), str(focused))

        # toggle pencarian mobile
        await page.locator(".header-search-toggle").click()
        await page.wait_for_timeout(300)
        check(
            "baris cari terbuka",
            await page.locator("#header-search-row.is-open").count() == 1,
        )
        check(
            "input cari mobile terlihat",
            await page.locator("#header-search-mobile").is_visible(),
        )
        focused_id = await page.evaluate("document.activeElement && document.activeElement.id")
        check("fokus ke input cari", focused_id == "header-search-mobile", str(focused_id))

        # tutup lagi
        await page.locator(".header-search-toggle").click()
        await page.wait_for_timeout(300)
        check(
            "baris cari tertutup",
            await page.locator("#header-search-row.is-open").count() == 0,
        )
        check(
            "input tersembunyi dari tab order (inert)",
            await page.locator("#header-search-row").get_attribute("inert") is not None,
        )

        # tidak ada overflow horizontal
        overflow = await page.evaluate(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth"
        )
        check("tanpa overflow horizontal", overflow <= 0, f"delta={overflow}")

        await page.close()

        # ---------------- desktop 1360 ----------------
        page = await browser.new_page(viewport={"width": 1360, "height": 900})
        await page.goto(BASE + "/katalog", wait_until="networkidle")
        print("--- desktop 1360 ---")

        check("nav terlihat", await page.locator(".site-nav").is_visible())
        check("hamburger tersembunyi", await page.locator(".nav-toggle").is_hidden())
        check(
            "pencarian inline terlihat",
            await page.locator(".header-search-slot .header-search").is_visible(),
        )
        check(
            "tombol cari disembunyikan",
            await page.locator(".header-search-toggle").is_hidden(),
        )
        check(
            "petunjuk '/' tampil",
            await page.locator(".header-search-kbd").first.is_visible(),
        )

        # pintasan '/'
        await page.locator("h1").first.click()
        await page.keyboard.press("/")
        await page.wait_for_timeout(150)
        focused = await page.evaluate(
            "document.activeElement && document.activeElement.id"
        )
        check("pintasan '/' fokus ke cari", focused == "header-q", str(focused))

        # elevasi saat scroll
        before = await page.evaluate(
            "document.querySelector('.site-header').className"
        )
        await page.evaluate("window.scrollTo(0, 400)")
        await page.wait_for_timeout(250)
        after = await page.evaluate(
            "document.querySelector('.site-header').className"
        )
        check("kelas is-scrolled muncul", "is-scrolled" in after, f"{before} -> {after}")

        # active state katalog
        cur = await page.locator(".nav-list a[aria-current='page']").inner_text()
        check("nav aktif = Katalog", cur.strip() == "Katalog", cur)

        await page.close()

        # ---------------- tablet 900 (batas drawer) ----------------
        page = await browser.new_page(viewport={"width": 900, "height": 800})
        await page.goto(BASE + "/", wait_until="networkidle")
        print("--- tablet 900 ---")
        check("nav terlihat di 900", await page.locator(".site-nav").is_visible())
        check("hamburger tersembunyi di 900", await page.locator(".nav-toggle").is_hidden())
        check(
            "tombol cari tampil (inline belum)",
            await page.locator(".header-search-toggle").is_visible(),
        )
        await page.close()

        # ---------------- dark mode ----------------
        page = await browser.new_page(viewport={"width": 390, "height": 844})
        await page.goto(BASE + "/", wait_until="networkidle")
        await page.evaluate(
            "document.documentElement.setAttribute('data-theme','dark')"
        )
        await page.locator(".nav-toggle").click()
        await page.wait_for_timeout(350)
        print("--- dark mode ---")
        bg = await page.evaluate(
            "getComputedStyle(document.querySelector('.nav-drawer')).backgroundColor"
        )
        fg = await page.evaluate(
            "getComputedStyle(document.querySelector('.drawer-nav-label')).color"
        )
        check("drawer pakai surface gelap", bg == "rgb(17, 26, 38)", bg)
        check("teks drawer terang", fg == "rgb(231, 238, 248)", fg)
        await page.screenshot(path="projects-proof/header-drawer-dark.png")
        await page.close()

        await browser.close()

    print()
    if FAILS:
        print(f"{len(FAILS)} GAGAL: {FAILS}")
        raise SystemExit(1)
    print("SEMUA PEMERIKSAAN LULUS")


asyncio.run(main())
