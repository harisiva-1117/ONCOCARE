from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={"width":1440,"height":900}).new_page()
    log = []
    pg.on("response", lambda r: log.append(("RES", r.status, r.url)) if ("auth" in r.url or "login" in r.url) else None)
    pg.on("console", lambda m: log.append(("CONSOLE", m.type, m.text[:160])))
    pg.on("pageerror", lambda e: log.append(("PAGEERROR", "", str(e)[:200])))
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    pg.click("#lg-role-patient")
    pg.fill("input[name=email]", "ravi.kumar@demo-healthcare.org")
    pg.fill("input[name=password]", "Demo@12345")
    pg.click(".lg__submit")
    pg.wait_for_timeout(15000)
    print("url:", pg.url)
    print("alerts:", pg.locator(".lg__alert").count())
    for a in pg.locator(".lg__alert").all():
        print("   alert:", a.inner_text()[:200])
    print("field errors:", [e.inner_text() for e in pg.locator(".lg__error").all()])
    print("--- log ---")
    for r in log: print("   ", r)
    b.close()
