import time
from playwright.sync_api import sync_playwright

def wait_for_path(pg, needle, timeout=40000):
    end = time.time() + timeout/1000
    while time.time() < end:
        if needle in pg.url: return True
        pg.wait_for_timeout(250)
    return False

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width":1440,"height":900}); pg = ctx.new_page()
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg.wait_for_selector(".lg__card"); pg.wait_for_timeout(700)
    page.click("#lg-role-patient") if False else pg.click("#lg-role-patient")
    pg.wait_for_timeout(600)
    pg.fill("input[name=email]", "ravi.kumar@demo-healthcare.org")
    pg.fill("input[name=password]", "Demo@12345")
    codes = []
    pg.on("response", lambda r: codes.append((r.status, r.url.split('/api/')[-1])) if "/api/auth/" in r.url else None)
    pg.click(".lg__submit")
    pg.wait_for_timeout(7000)
    print("axios calls            :", codes)
    print("in-page fetch (same URL):", pg.evaluate("""async () => {
        const r = await fetch('http://localhost:8000/api/auth/login', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({email:'ravi.kumar@demo-healthcare.org', password:'Demo@12345'})});
        return r.status; }"""))
    b.close()
