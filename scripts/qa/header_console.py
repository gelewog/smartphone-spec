"""Cek error/warning konsol + hidrasi React di semua halaman publik."""

import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3124"
PAGES = ["/", "/katalog", "/banding", "/tentang", "/tidak-ada-halaman-ini"]
FAILS = []


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for path in PAGES:
            for width in (1360, 390):
                page = await browser.new_page(viewport={"width": width, "height": 800})
                msgs = []
                page.on("console", lambda m: msgs.append((m.type, m.text)))
                page.on("pageerror", lambda e: msgs.append(("pageerror", str(e))))
                resp = await page.goto(BASE + path, wait_until="networkidle")
                await page.wait_for_timeout(600)

                # interaksi singkat untuk memicu error runtime
                # (halaman 404 berada di luar route group (site) → tanpa header)
                if width < 900 and await page.locator(".nav-toggle").count():
                    await page.locator(".nav-toggle").click()
                    await page.wait_for_timeout(300)
                    await page.keyboard.press("Escape")
                    await page.wait_for_timeout(300)
                    await page.locator(".header-search-toggle").click()
                    await page.wait_for_timeout(300)

                errs = [m for m in msgs if m[0] in ("error", "pageerror")]
                warns = [m for m in msgs if m[0] == "warning"]
                status = resp.status if resp else "?"
                tag = f"{path:24s} @{width:5d} [{status}]"
                if errs:
                    print(f"  FAIL {tag}")
                    for t, x in errs[:4]:
                        print(f"        {t}: {x[:160]}")
                    FAILS.append((path, width, errs))
                else:
                    extra = f" ({len(warns)} warning)" if warns else ""
                    print(f"  OK   {tag}{extra}")
                    for t, x in warns[:2]:
                        print(f"        warn: {x[:140]}")
                await page.close()
        await browser.close()

    print()
    if FAILS:
        print(f"{len(FAILS)} HALAMAN BERMASALAH")
        raise SystemExit(1)
    print("TIDAK ADA ERROR KONSOL DI SEMUA HALAMAN & VIEWPORT")


asyncio.run(main())
