import asyncio
import os

from playwright.async_api import async_playwright

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "projects-proof")
OUT = os.path.abspath(OUT)
os.makedirs(OUT, exist_ok=True)

BASE = "http://localhost:3123"


async def shoot(page, name, url, theme, width=1360, height=950):
    await page.set_viewport_size({"width": width, "height": height})
    await page.goto(BASE + url, wait_until="networkidle")
    await page.evaluate(
        """(t) => { localStorage.setItem('smartspec-theme', t);
                    document.documentElement.setAttribute('data-theme', t); }""",
        theme,
    )
    await page.wait_for_timeout(400)
    path = os.path.join(OUT, f"ui-{name}-{theme}.png")
    await page.screenshot(path=path, full_page=False)
    bg = await page.evaluate(
        "getComputedStyle(document.body).backgroundColor"
    )
    fg = await page.evaluate("getComputedStyle(document.body).color")
    print(f"{name:10s} {theme:5s} body bg={bg} color={fg} -> {path}")


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(device_scale_factor=1)
        page = await ctx.new_page()

        # find a device slug
        await page.goto(BASE + "/katalog", wait_until="networkidle")
        slug = await page.evaluate(
            """() => { const a = document.querySelector('a[href^="/perangkat/"]');
                       return a ? a.getAttribute('href') : null; }"""
        )
        print("slug:", slug)

        targets = [
            ("home", "/"),
            ("katalog", "/katalog"),
            ("banding", "/banding"),
            ("tentang", "/tentang"),
        ]
        if slug:
            targets.append(("detail", slug))

        for theme in ("light", "dark"):
            for name, url in targets:
                await shoot(page, name, url, theme)

        # mobile check
        await shoot(page, "home-mobile", "/", "light", width=390, height=844)
        await shoot(page, "home-mobile", "/", "dark", width=390, height=844)

        await browser.close()


asyncio.run(main())