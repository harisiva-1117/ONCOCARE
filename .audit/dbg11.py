import time
from playwright.sync_api import sync_playwright

def wait_for_path(pg, needle, timeout=40000):
    end = time.time() + timeout/1000
    while time.time() < end:
        if needle in pg.url: return True
        pg.wait_for_timeout(250)
    return False

def sign_in(b, portal, email, click_patient, settle):
    ctx = b.new_context(viewport={"width":1440,"height":900}); pg = ctx.new_page()
    codes = []
    pg.on("response", lambda r: codes.append((r.status, r.url.split('/api/')[-1])) if "/api/auth/" in r.url else None)
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg.wait_for_selector(".lg__card"); pg.wait_for_timeout(700)
    if click_patient: pg.click("#lg-role-patient"); pg.wait_for_timeout(600)
    pg.fill("input[name=email]", email); pg.fill("input[name=password]", "Demo@12345")
    pg.click(".lg__submit")
    ok = wait_for_path(pg, f"/{portal}/dashboard")
    if ok and settle:
        try: pg.wait_for_load_state("networkidle", timeout=20000)
        except Exception: pass
        pg.wait_for_timeout(3000)
    print(f"  {portal:8} settle={settle} nav={ok} auth={codes}")
    ctx.close(); return ok

DOC = "anita.rao@demo.clinic"; PAT = "ravi.kumar@demo-healthcare.org"
with sync_playwright() as p:
    b = p.chromium.launch()
    print("=== doctor WITH settle, then patient WITH settle (mirrors harness) ===")
    sign_in(b, "doctor", DOC, False, True)
    sign_in(b, "patient", PAT, True, True)
    print("=== doctor NO settle, then patient NO settle ===")
    sign_in(b, "doctor", DOC, False, False)
    sign_in(b, "patient", PAT, True, False)
    b.close()
