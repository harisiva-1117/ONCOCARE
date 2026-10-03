import json
from playwright.sync_api import sync_playwright

def show(pg, email, click_patient):
    if click_patient:
        pg.click("#lg-role-patient"); pg.wait_for_timeout(600)
    captured = []
    def on_req(r):
        if "/api/auth/login" in r.url:
            captured.append({"headers": dict(r.headers), "body": r.post_data})
    def on_res(r):
        if "/api/auth/login" in r.url:
            captured.append({"status": r.status, "body": r.text()[:120]})
    pg.on("request", on_req); pg.on("response", on_res)
    pg.fill("input[name=email]", email)
    pg.fill("input[name=password]", "Demo@12345")
    pg.click(".lg__submit")
    pg.wait_for_timeout(6000)
    return captured, pg.evaluate("() => Object.keys(localStorage).join(',') || '(empty)'")

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width":1440,"height":900})
    pg = ctx.new_page()
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    cap, store = show(pg, "ravi.kumar@demo-healthcare.org", True)
    print("localStorage keys BEFORE any login:", store)
    print("=== login request/response detail ===")
    for c in cap:
        if "headers" in c:
            interesting = {k: v for k, v in c["headers"].items()
                           if k.lower() in ("authorization","content-type","accept","origin","referer","content-length","user-agent")}
            print("  REQ headers:", json.dumps(interesting, indent=2)[:600])
            print("  REQ body   :", c["body"])
        else:
            print("  RES status :", c["status"], c["body"])
    b.close()
