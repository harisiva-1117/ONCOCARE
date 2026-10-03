import time
from playwright.sync_api import sync_playwright

def wait_for_path(pg, needle, timeout=40000):
    end = time.time() + timeout/1000
    while time.time() < end:
        if needle in pg.url: return True
        pg.wait_for_timeout(250)
    return False

def login(pg, email):
    pg.fill("input[name=email]", email)
    pg.fill("input[name=password]", "Demo@12345")
    pg.click(".lg__submit")
    pg.wait_for_timeout(6000)
    al = pg.locator(".lg__alert")
    return pg.url, (al.inner_text()[:80] if al.count() else None)

with sync_playwright() as p:
    b = p.chromium.launch()

    print("=== A: patient FIRST, nothing else ===")
    c1 = b.new_context(viewport={"width":1440,"height":900}); pg = c1.new_page()
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg.click("#lg-role-patient"); pg.wait_for_timeout(600)
    print("   ", login(pg, "ravi.kumar@demo-healthcare.org")); c1.close()

    print("=== B: doctor login, LET DASHBOARD FULLY SETTLE, then patient ===")
    c2 = b.new_context(viewport={"width":1440,"height":900}); pg2 = c2.new_page()
    pg2.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg2.fill("input[name=email]", "anita.rao@demo.clinic")
    pg2.fill("input[name=password]", "Demo@12345")
    pg2.click(".lg__submit")
    ok = wait_for_path(pg2, "/doctor/dashboard")
    print("    doctor nav:", ok, "-> letting dashboard settle 10s")
    try: pg2.wait_for_load_state("networkidle", timeout=20000)
    except Exception as e: print("    (networkidle timeout)")
    pg2.wait_for_timeout(10000)
    c2.close()

    c3 = b.new_context(viewport={"width":1440,"height":900}); pg3 = c3.new_page()
    pg3.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg3.click("#lg-role-patient"); pg3.wait_for_timeout(600)
    print("   ", login(pg3, "ravi.kumar@demo-healthcare.org")); c3.close()

    print("=== C: patient again after everything ===")
    c4 = b.new_context(viewport={"width":1440,"height":900}); pg4 = c4.new_page()
    pg4.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg4.click("#lg-role-patient"); pg4.wait_for_timeout(600)
    print("   ", login(pg4, "ravi.kumar@demo-healthcare.org")); c4.close()
    b.close()
