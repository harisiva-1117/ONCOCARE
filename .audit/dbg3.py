import time
from playwright.sync_api import sync_playwright

def wait_for_path(pg, needle, timeout=45000):
    end = time.time() + timeout/1000
    while time.time() < end:
        if needle in pg.url: return True
        pg.wait_for_timeout(250)
    return False

def attempt(b, role, email, password, click_patient):
    ctx = b.new_context(viewport={"width":1440,"height":900})
    pg = ctx.new_page()
    net = []
    pg.on("response", lambda r: net.append((r.status, r.request.method, r.url)) if "/api/" in r.url else None)
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    if click_patient: pg.click("#lg-role-patient")
    pg.fill("input[name=email]", email)
    pg.fill("input[name=password]", password)
    pg.click(".lg__submit")
    ok = wait_for_path(pg, f"/{role}/dashboard")
    alerts = [a.inner_text()[:160] for a in pg.locator(".lg__alert").all()]
    print(f"[{role}] nav={ok} url={pg.url}")
    print(f"    alerts={alerts}")
    for n in net: print("    api:", n)
    ctx.close()
    return ok

with sync_playwright() as p:
    b = p.chromium.launch()
    print("=== doctor first ===")
    attempt(b, "doctor", "anita.rao@demo.clinic", "Demo@12345", False)
    print("=== patient immediately after ===")
    attempt(b, "patient", "ravi.kumar@demo-healthance.org", "Demo@12345", True)
    print("=== patient alone (fresh browser context, no doctor before) ===")
    attempt(b, "patient", "ravi.kumar@demo-healthcare.org", "Demo@12345", True)
    b.close()
