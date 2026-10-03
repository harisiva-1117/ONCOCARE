import time, sys
from playwright.sync_api import sync_playwright

def wait_for_path(pg, needle, timeout=40000):
    end = time.time() + timeout/1000
    while time.time() < end:
        if needle in pg.url: return True
        pg.wait_for_timeout(250)
    return False

def login(b, email, click_patient, label):
    ctx = b.new_context(viewport={"width":1440,"height":900}); pg = ctx.new_page()
    codes = []
    pg.on("response", lambda r: codes.append((r.status, r.url.split('/api/')[-1]))
          if "/api/auth/" in r.url else None)
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg.wait_for_timeout(700)
    if click_patient: pg.click("#lg-role-patient"); pg.wait_for_timeout(600)
    pg.fill("input[name=email]", email); pg.fill("input[name=password]", "Demo@12345")
    pg.click(".lg__submit")
    ok = wait_for_path(pg, "/dashboard")
    print(f"  {label:28} nav={ok} auth={codes}")
    ctx.close(); return ok

PAT = "ravi.kumar@demo-healthcare.org"
steps = sys.argv[1:] or ["all"]

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width":1440,"height":900}); page = ctx.new_page()
    page.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    page.wait_for_selector(".lg__card"); page.wait_for_timeout(700)

    if "all" in steps or "variant" in steps:
        page.evaluate("() => document.querySelectorAll('.lg__copy-variant').length")
    if "all" in steps or "shot" in steps:
        page.screenshot(path="shots/_bisect.png")
    if "all" in steps or "switch" in steps:
        page.click("#lg-role-patient"); page.wait_for_timeout(800)
    if "all" in steps or "keys" in steps:
        page.focus("#lg-role-patient"); page.keyboard.press("ArrowLeft"); page.wait_for_timeout(300)
        page.keyboard.press("ArrowRight"); page.wait_for_timeout(300)
    if "all" in steps or "validate" in steps:
        page.click(".lg__submit"); page.wait_for_timeout(400)
        page.fill("input[name=email]", "not-an-email"); page.fill("input[name=password]", "x")
        page.click(".lg__submit"); page.wait_for_timeout(400)
    if "all" in steps or "forgot" in steps:
        page.click(".lg__forgot"); page.wait_for_timeout(300)
    ctx.close()

    print(f"preamble steps: {steps}")
    login(b, PAT, True, "patient after preamble")
    b.close()
