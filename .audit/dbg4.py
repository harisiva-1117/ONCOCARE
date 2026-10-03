import time
from playwright.sync_api import sync_playwright

def wait_for_path(pg, needle, timeout=40000):
    end = time.time() + timeout/1000
    while time.time() < end:
        if needle in pg.url: return True
        pg.wait_for_timeout(250)
    return False

def attempt(b, role, email, password, click_patient, dump_fields=False):
    ctx = b.new_context(viewport={"width":1440,"height":900})
    pg = ctx.new_page()
    posts = []
    def on_req(r):
        if "/api/auth/login" in r.url:
            posts.append((r.method, r.url, r.post_data))
    pg.on("request", on_req)
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    if click_patient:
        pg.click("#lg-role-patient")
        pg.wait_for_timeout(600)
    if dump_fields:
        print("    email field value:", repr(pg.input_value("input[name=email]")))
        print("    password field len:", len(pg.input_value("input[name=password]")))
    pg.fill("input[name=email]", email)
    pg.fill("input[name=password]", password)
    if dump_fields:
        print("    AFTER FILL email:", repr(pg.input_value("input[name=email]")))
        print("    AFTER FILL pass :", repr(pg.input_value("input[name=password]")))
    pg.click(".lg__submit")
    ok = wait_for_path(pg, f"/{role}/dashboard")
    print(f"[{role}] nav={ok} url={pg.url}")
    for p_ in posts: print("    POST ->", p_)
    ctx.close()

with sync_playwright() as p:
    b = p.chromium.launch()
    print("=== 1. doctor ===")
    attempt(b, "doctor", "anita.rao@demo.clinic", "Demo@12345", False)
    print("=== 2. patient right after doctor (dumping field values) ===")
    attempt(b, "patient", "ravi.kumar@demo-healthcare.org", "Demo@12345", True, dump_fields=True)
    b.close()
