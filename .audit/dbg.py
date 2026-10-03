from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={"width":1440,"height":900}).new_page()
    reqs = []
    pg.on("request", lambda r: reqs.append(("REQ", r.method, r.url)) if "auth" in r.url or "api" in r.url else None)
    pg.on("response", lambda r: reqs.append(("RES", r.status, r.url)) if "auth" in r.url or "api" in r.url else None)
    pg.on("console", lambda m: reqs.append(("CONSOLE", m.type, m.text)))
    pg.on("pageerror", lambda e: reqs.append(("PAGEERROR", "", str(e))))
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg.fill("input[name=email]", "anita.rao@demo.clinic")
    pg.fill("input[name=password]", "Demo@12345")
    pg.click(".lg__submit")
    pg.wait_for_timeout(12000)
    print("url:", pg.url)
    print("alert count:", pg.locator(".lg__alert").count())
    if pg.locator(".lg__alert").count():
        print("alert text:", pg.locator(".lg__alert").inner_text())
    print("submit disabled:", pg.locator(".lg__submit").is_disabled())
    print("--- network/console ---")
    for r in reqs: print("   ", r)
    b.close()
