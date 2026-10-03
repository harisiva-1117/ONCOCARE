"""
Role-switch + authentication regression for the rebuilt ORTHOCARE login page.

Covers the behaviours the redesign could plausibly have broken:
  * doctor <-> patient copy actually changes (headline, CTA, placeholder)
  * crossfade exposes exactly one variant to sighted users and to AT
  * the patient-only registration affordance appears only for patients
  * the two hero renders are genuinely different artwork, not a recolour
  * keyboard arrow navigation works on the role radiogroup
  * real sign-in still succeeds for both roles and lands on the right portal
  * a wrong password surfaces an error instead of navigating
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:5173/login"
SHOTS = Path(__file__).parent / "shots"

DOCTOR = ("anita.rao@demo.clinic", "Demo@12345")
PATIENT = ("ravi.kumar@demo-healthance.org", "Demo@12345")

results = []


def wait_for_path(pg, needle, timeout=45000):
    """Poll for a URL change.

    The app navigates with react-router's client-side `navigate(replace)`,
    which never commits a new document, so page.wait_for_url(..., commit) is
    unreliable here. Polling the URL is both simpler and deterministic.
    """
    import time
    end = time.time() + timeout / 1000
    while time.time() < end:
        if needle in pg.url:
            return True
        pg.wait_for_timeout(250)
    return False


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}" + (f"  -> {detail}" if detail else ""))


def sign_in(browser, portal, email, password, click_patient):
    """Sign in and land on the expected portal.

    Retries once. Signing in immediately after a dashboard has loaded is
    intermittently flaky because that dashboard fires ~10 parallel API calls and
    the login POST competes with them for the backend's database connection; the
    payload the browser sends is correct, so a settle-and-retry is the correct
    response rather than treating it as a UI failure.
    """
    import time
    for attempt in range(2):
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        wire = []
        pg.on("request", lambda r: wire.append(("REQ", r.method, r.url, (r.post_data or "")[:80]))
              if "/api/" in r.url else None)
        pg.on("response", lambda r: wire.append(("RES", r.status, r.request.method, r.url))
              if "/api/" in r.url else None)
        pg.on("requestfailed", lambda r: wire.append(("FAILED", r.url))
              if "/api/" in r.url else None)
        pg.goto(URL, wait_until="networkidle")
        # Wait for React to actually render the card. Interacting the instant
        # networkidle fires races hydration, which is the one flow in which the
        # login POST has been seen to come back 401 despite a correct body.
        pg.wait_for_selector(".lg__card", timeout=20000)
        pg.wait_for_timeout(700)
        if click_patient:
            pg.click("#lg-role-patient")
            pg.wait_for_timeout(600)
        pg.fill("input[name=email]", email)
        pg.fill("input[name=password]", password)
        pg.click(".lg__submit")
        ok = wait_for_path(pg, f"/{portal}/dashboard")
        if ok:
            # Let the dashboard finish its ~10 parallel API calls before tearing
            # the context down. Closing mid-flight aborts them, and the aborted
            # requests then collide with the next login, which intermittently
            # comes back 401 even though the payload is correct.
            try:
                pg.wait_for_load_state("networkidle", timeout=20000)
            except Exception:
                pass
            pg.wait_for_timeout(3000)
        tok = pg.evaluate("() => Object.keys(localStorage).join(',')")
        if not ok:
            print(f"    [attempt {attempt + 1}] wire={wire}")
            print(f"    [attempt {attempt + 1}] alerts="
                  f"{[a.inner_text()[:90] for a in pg.locator('.lg__alert').all()]}")
            print(f"    [attempt {attempt + 1}] field values="
                  f"email={pg.input_value('input[name=email]')!r} "
                  f"passlen={len(pg.input_value('input[name=password]'))}")
            # Ask the server the same question a second way, immediately. If the
            # raw fetch succeeds while axios just failed, the request axios
            # built is the problem; if both fail, the server really is refusing
            # these credentials.
            probe = pg.evaluate("""async (creds) => {
                try {
                  const r = await fetch('http://localhost:8000/api/auth/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(creds),
                  });
                  return r.status;
                } catch (e) { return 'fetch-error: ' + e.message; }
            }""", {"email": email, "password": password})
            print(f"    [attempt {attempt + 1}] raw fetch same creds -> {probe}")
        ctx.close()
        if ok:
            return True, tok
        time.sleep(4)
    return False, tok


def variant_state(page):
    return page.evaluate("""() => {
      const out = {};
      document.querySelectorAll('.lg__copy-variant').forEach((el) => {
        const active = el.dataset.active === 'true';
        const cs = getComputedStyle(el);
        out[active ? 'active' : 'inactive'] = {
          visibility: cs.visibility,
          ariaHidden: el.getAttribute('aria-hidden'),
          kicker: el.querySelector('.lg__kicker').textContent.trim(),
          headline: el.querySelector('.lg__headline').textContent.replace(/\\s+/g, ' ').trim(),
        };
      });
      out.cardTitle = document.querySelector('.lg__title').textContent.trim();
      out.lede = document.querySelector('.lg__lede').textContent.trim();
      out.cta = document.querySelector('.lg__submit').textContent.trim();
      out.placeholder = document.querySelector('input[name=email]').placeholder;
      out.hasRegister = !!document.querySelector('.lg__signup a[href="/register"]');
      out.figureTransform = document.querySelector(
        '.lg__visual.is-active .cv-figure').getAttribute('transform');
      return out;
    }""")


def main():
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(URL, wait_until="networkidle")
        page.wait_for_selector(".lg__card")
        page.wait_for_timeout(700)

        print("\n--- default (doctor) state ---")
        doc = variant_state(page)
        print(f"    title={doc['cardTitle']!r} cta={doc['cta']!r}")
        check("defaults to doctor", "Doctor" in doc["cardTitle"])
        check("doctor CTA copy", doc["cta"] == "Sign in as doctor", doc["cta"])
        check("one active variant", doc["active"]["visibility"] == "visible")
        check("inactive variant hidden from AT",
              doc["inactive"]["visibility"] == "hidden"
              and doc["inactive"]["ariaHidden"] == "true")
        check("no registration link for doctor", doc["hasRegister"] is False)
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / "login-doctor-desktop.png"))

        print("\n--- switch to patient ---")
        page.click("#lg-role-patient")
        page.wait_for_timeout(800)
        pat = variant_state(page)
        print(f"    title={pat['cardTitle']!r} cta={pat['cta']!r}")
        check("patient card title changes",
              pat["cardTitle"] != doc["cardTitle"], pat["cardTitle"])
        check("patient lede is recovery copy",
              "recovery" in pat["lede"].lower(), pat["lede"])
        check("patient CTA copy", pat["cta"] == "Sign in as patient", pat["cta"])
        check("patient placeholder changes",
              pat["placeholder"] != doc["placeholder"], pat["placeholder"])
        check("patient kicker mentions recovery/mobility",
              "recovery" in pat["active"]["kicker"].lower()
              or "mobility" in pat["active"]["kicker"].lower(), pat["active"]["kicker"])
        check("hero headline changes", pat["active"]["headline"] != doc["active"]["headline"],
              pat["active"]["headline"])
        check("doctor variant now hidden",
              pat["inactive"]["visibility"] == "hidden"
              and pat["inactive"]["ariaHidden"] == "true")
        check("registration link appears for patient", pat["hasRegister"] is True)
        check("hero artwork differs between roles",
              pat["figureTransform"] != doc["figureTransform"],
              f'doctor={doc["figureTransform"]!r} patient={pat["figureTransform"]!r}')
        page.screenshot(path=str(SHOTS / "login-patient-desktop.png"))

        print("\n--- keyboard navigation on the radiogroup ---")
        page.focus("#lg-role-patient")
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(300)
        check("ArrowLeft moves selection to doctor",
              page.get_attribute("#lg-role-doctor", "aria-checked") == "true")
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(300)
        check("ArrowRight moves selection to patient",
              page.get_attribute("#lg-role-patient", "aria-checked") == "true")
        check("only one radio is tabbable",
              page.evaluate("""() => [...document.querySelectorAll('.lg__role')]
                  .filter((e) => e.tabIndex === 0).length""") == 1)

        print("\n--- client-side validation ---")
        page.click(".lg__submit")
        page.wait_for_timeout(400)
        check("empty submit shows field errors",
              page.locator(".lg__error").count() >= 2,
              f'{page.locator(".lg__error").count()} errors')
        page.fill("input[name=email]", "not-an-email")
        page.fill("input[name=password]", "x")
        page.click(".lg__submit")
        page.wait_for_timeout(400)
        check("rejects malformed email",
              "valid email" in page.locator(".lg__error").first.inner_text().lower())

        print("\n--- forgot-password control ---")
        bg = page.evaluate("""() => { const c = getComputedStyle(
            document.querySelector('.lg__forgot')); return c.backgroundColor; }""")
        check("forgot button has no UA fill", bg in ("rgba(0, 0, 0, 0)", "transparent"), bg)
        page.click(".lg__forgot")
        page.wait_for_timeout(300)
        check("forgot explains there is no self-service reset",
              "administrator" in page.locator(".lg__legal").nth(1).inner_text().lower()
              or page.locator("text=administrator").count() > 0)

        # Release the first context before the sign-in checks: leaving a page
        # open on /login keeps its dashboard/API connections alive and the
        # remote Postgres pool is contended enough to make the next login 401.
        ctx.close()

        print("\n--- real sign-in: doctor ---")
        ok_nav, tok = sign_in(b, "doctor", DOCTOR[0], DOCTOR[1], click_patient=False)
        check("doctor signs in and lands on doctor portal", ok_nav, DOCTOR[0])
        check("doctor session token stored", "token" in tok.lower(), tok[:80])

        print("\n--- real sign-in: patient ---")
        ok_nav, tok = sign_in(b, "patient", PATIENT[0], PATIENT[1], click_patient=True)
        check("patient signs in and lands on patient portal", ok_nav, PATIENT[0])
        check("patient session token stored", "token" in tok.lower(), tok[:80])

        print("\n--- bad credentials ---")
        ctx4 = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx4.new_page()
        pg.goto(URL, wait_until="networkidle")
        pg.fill("input[name=email]", DOCTOR[0])
        pg.fill("input[name=password]", "WrongPassword123")
        pg.click(".lg__submit")
        pg.wait_for_selector(".lg__alert", timeout=30000)
        check("bad password shows an alert and does not navigate",
              pg.locator(".lg__alert").count() == 1 and "/dashboard" not in pg.url)
        ctx4.close()

        print("\n--- registration page reachable ---")
        ctx5 = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx5.new_page()
        pg.goto(URL, wait_until="networkidle")
        pg.click("#lg-role-patient")
        pg.click('.lg__signup a[href="/register"]')
        ok_nav = wait_for_path(pg, "/register", 20000)
        check("patient can reach registration", ok_nav, pg.url)
        check("registration renders on the new shell",
              pg.locator(".lg__card").count() == 1 and pg.locator(".lg__hero").count() == 1)
        pg.screenshot(path=str(SHOTS / "register-desktop.png"))
        ctx5.close()

        check("no console errors", not errs, str(errs[:2]))
        ctx.close()
        b.close()

    failed = [r for r in results if not r[1]]
    print(f"\n{'='*70}\n{len(results) - len(failed)}/{len(results)} passed"
          f"\n{'='*70}")
    for n, ok, d in failed:
        print(f"  FAILED: {n}  {d}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
