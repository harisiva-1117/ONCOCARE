from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={"width":1440,"height":900}).new_page()
    pg.goto("http://127.0.0.1:5173/login", wait_until="networkidle")
    for email in ["anita.rao@demo.clinic", "ravi.kumar@demo-healthcare.org"]:
        out = pg.evaluate("""async (email) => {
          const r = await fetch('http://localhost:8000/api/auth/login', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({email, password: 'Demo@12345'})
          });
          return {status: r.status, body: (await r.text()).slice(0, 160)};
        }""", email)
        print(f"browser fetch {email:38} -> {out['status']}  {out['body'][:90]}")
    b.close()
