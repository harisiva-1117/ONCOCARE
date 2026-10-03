import time
from playwright.sync_api import sync_playwright

def wait_for_path(pg, needle, timeout=40000):
    end = time.time() + timeout/1000
    while time.time() < end:
        if needle in pg.url: return True
        pg.wait_for_timeout(250)
    return False

def login(b, portal, email, click_patient):
    ctx = b.new_context(viewport={"width":1440,"height":900}); pg = ctx.new_page()
    codes = []
    pg.on("response", lambda r: codes.append((r.status, r.url.split('/api/')[-1]))
          if "/api/auth/" in r.url else None)
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg.wait_for_timeout(700)
    if click_patient: pg.click("#lg-role-patient"); pg.wait_for_timeout(600)
    pg.fill("input[name=email]", email); pg.fill("input[name=password]", "Demo@12345")
    pg.click(".lg__submit")
    ok = wait_for_path(pg, f"/{portal}/dashboard")
    print(f"  {portal:8} nav={ok}  auth-calls={codes}")
    ctx.close(); return ok

with sync_playwright() as p:
    b = p.chromium.launch()
    print("=== minimal: patient FIRST ===")
    login(b, "patient", "ravi.kumar@demo-healthcare.org", True)
    print("=== then doctor ===")
    login(b, "doctor", "anita.rao@demo.clinic", False)
    print("=== then patient again ===")
    login(b, "patient", "ravi.kumar@demo-healthcare.org", True)
    print("=== and doctor again ===")
    login(b, "doctor", "anita.rao@demo.clinic", False)
    b.close()
