import os
import sys

from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "projects-proof")
os.makedirs(OUT, exist_ok=True)
BASE = "http://localhost:3000"


def read_env():
    env = {}
    for line in open(os.path.join(ROOT, ".env"), encoding="utf-8"):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


async def login(page, password):
    await page.goto(f"{BASE}/admin", wait_until="networkidle")
    field = page.locator("#password")
    if await field.count():
        await field.fill(password)
        await page.get_by_role("button", name="Masuk").click()
        await page.wait_for_url(f"{BASE}/admin**", timeout=20000)
        await page.wait_for_timeout(1200)


async def main():
    env = read_env()
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(device_scale_factor=1)
        page = await ctx.new_page()
        await login(page, env["ADMIN_PASSWORD"])
        print("logged in at", page.url)
        for theme in ("light", "dark"):
            await page.set_viewport_size({"width": 1360, "height": 950})
            await page.evaluate(
                """(t) => { localStorage.setItem('smartspec-theme', t);
                            document.documentElement.setAttribute('data-theme', t); }""",
                theme,
            )
            await page.goto(f"{BASE}/admin", wait_until="networkidle")
            await page.wait_for_timeout(500)
            await page.screenshot(path=os.path.join(OUT, f"admin-dash-{theme}.png"))
            await page.goto(f"{BASE}/admin/new", wait_until="networkidle")
            await page.wait_for_timeout(500)
            await page.screenshot(path=os.path.join(OUT, f"admin-new-{theme}.png"), full_page=False)
        # mobile
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.goto(f"{BASE}/admin", wait_until="networkidle")
        await page.wait_for_timeout(500)
        await page.screenshot(path=os.path.join(OUT, "admin-dash-mobile.png"))
        await page.goto(f"{BASE}/admin/new", wait_until="networkidle")
        await page.wait_for_timeout(500)
        await page.screenshot(path=os.path.join(OUT, "admin-new-mobile.png"))
        # logout view
        await page.evaluate("fetch('/admin').then(()=>0)")
        print("shots done")
        await browser.close()


if __name__ == "__main__":
    import asyncio

    asyncio.run(main())
