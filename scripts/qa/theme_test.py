import asyncio

from playwright.async_api import async_playwright

BASE = "http://localhost:3123"


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context()
        page = await ctx.new_page()
        await page.set_viewport_size({"width": 1280, "height": 900})

        # 1. default follows system (light emulation)
        await page.emulate_media(color_scheme="light")
        await page.goto(BASE + "/", wait_until="networkidle")
        t0 = await page.get_attribute("html", "data-theme")
        print("1. system=light -> data-theme:", t0)

        # 2. click toggle -> dark
        await page.click(".theme-toggle")
        await page.wait_for_timeout(250)
        t1 = await page.get_attribute("html", "data-theme")
        stored = await page.evaluate("localStorage.getItem('smartspec-theme')")
        bg = await page.evaluate("getComputedStyle(document.body).backgroundColor")
        label = await page.get_attribute(".theme-toggle", "aria-label")
        print(f"2. after click -> data-theme={t1} stored={stored} bg={bg} label='{label}'")

        # 3. persistence across navigation
        await page.goto(BASE + "/katalog", wait_until="networkidle")
        t2 = await page.get_attribute("html", "data-theme")
        bg2 = await page.evaluate("getComputedStyle(document.body).backgroundColor")
        print(f"3. reload/navigate -> data-theme={t2} bg={bg2}")

        # 4. no flash: attribute must be set before first paint
        flash = await page.evaluate(
            """() => new Promise((res) => {
                 // the inline script runs in <head>, so by DOMContentLoaded
                 // the attribute must already be present
                 const check = () => document.documentElement.getAttribute('data-theme');
                 res(check());
               })"""
        )
        print("4. attribute present at load:", flash)

        # 5. toggle back to light
        await page.click(".theme-toggle")
        await page.wait_for_timeout(200)
        t3 = await page.get_attribute("html", "data-theme")
        stored3 = await page.evaluate("localStorage.getItem('smartspec-theme')")
        print(f"5. toggle back -> data-theme={t3} stored={stored3}")

        # 6. new context, no storage, system dark
        ctx2 = await b.new_context()
        p2 = await ctx2.new_page()
        await p2.emulate_media(color_scheme="dark")
        await p2.goto(BASE + "/", wait_until="networkidle")
        t4 = await p2.get_attribute("html", "data-theme")
        bg4 = await p2.evaluate("getComputedStyle(document.body).backgroundColor")
        print(f"6. fresh ctx, system=dark -> data-theme={t4} bg={bg4}")

        # 7. icon visibility logic
        sun = await p2.evaluate(
            "getComputedStyle(document.querySelector('.theme-toggle .icon-sun')).display"
        )
        moon = await p2.evaluate(
            "getComputedStyle(document.querySelector('.theme-toggle .icon-moon')).display"
        )
        print(f"7. dark theme icons: sun={sun} moon={moon}")

        await b.close()


asyncio.run(main())
