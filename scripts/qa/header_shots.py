"""Screenshot header baru di beberapa lebar & tema."""

import asyncio
import os

from playwright.async_api import async_playwright

OUT = os.path.abspath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "projects-proof")
)
os.makedirs(OUT, exist_ok=True)

BASE = "http://localhost:3124"


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        for theme in ("light", "dark"):
            for width, height, tag in (
                (1360, 420, "desktop"),
                (1024, 420, "laptop"),
                (768, 420, "tablet"),
                (390, 500, "mobile"),
            ):
                page = await browser.new_page(viewport={"width": width, "height": height})
                await page.goto(BASE + "/", wait_until="networkidle")
                await page.evaluate(
                    "(t) => { localStorage.setItem('smartspec-theme', t);"
                    "document.documentElement.setAttribute('data-theme', t); }",
                    theme,
                )
                await page.wait_for_timeout(400)
                path = os.path.join(OUT, f"header-{tag}-{theme}.png")
                await page.screenshot(path=path)
                print(f"{tag:8s} {theme:5s} {width}px -> {path}")
                await page.close()

        # drawer terbuka (mobile, light)
        page = await browser.new_page(viewport={"width": 390, "height": 760})
        await page.goto(BASE + "/", wait_until="networkidle")
        await page.evaluate(
            "document.documentElement.setAttribute('data-theme','light')"
        )
        await page.locator(".nav-toggle").click()
        await page.wait_for_timeout(500)
        path = os.path.join(OUT, "header-drawer-open-light.png")
        await page.screenshot(path=path)
        print("drawer open light ->", path)
        await page.close()

        # search row terbuka (mobile, dark)
        page = await browser.new_page(viewport={"width": 390, "height": 420})
        await page.goto(BASE + "/", wait_until="networkidle")
        await page.evaluate(
            "document.documentElement.setAttribute('data-theme','dark')"
        )
        await page.locator(".header-search-toggle").click()
        await page.wait_for_timeout(450)
        path = os.path.join(OUT, "header-search-open-dark.png")
        await page.screenshot(path=path)
        print("search open dark ->", path)
        await page.close()

        await browser.close()


asyncio.run(main())
