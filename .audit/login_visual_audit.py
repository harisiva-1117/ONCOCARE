"""
Programmatic visual audit for the ORTHOCARE login page.

This exists because the design reference and any screenshot cannot be inspected
as an image here, so visual defects are found by measuring the live DOM:

  * real WCAG contrast ratios for every visible text node
  * grid column split vs the intended 60/40
  * horizontal AND vertical overflow (a laptop must not scroll)
  * bounding-box overlap between layers that must never touch
  * computed font-size, so a clamp() that silently collapses is caught
  * stacking order + occlusion of the decorative glyph
  * role-switch state: which copy variant is actually visible/announced

Note: this lives in the project (not %TEMP%) because the temp directory was
being cleaned mid-session and deleting the harness.
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:5173/login"
SHOTS = Path(__file__).parent / "shots"

CONTRAST_JS = r"""
() => {
  const lum = (c) => {
    const [r, g, b] = c.map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const parse = (s) => {
    if (!s) return null;
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(',').map((x) => parseFloat(x));
    return { rgb: [p[0], p[1], p[2]], a: p.length > 3 ? p[3] : 1 };
  };

  // Composite every ancestor background down to the canvas: the login card is
  // deliberately translucent, so trusting the first "opaque" ancestor yields
  // the wrong backdrop and bogus ratios.
  const bgOf = (el) => {
    const stack = [];
    let n = el;
    while (n) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) stack.push(c);
      n = n.parentElement;
    }
    let base = [255, 255, 255];
    for (let i = stack.length - 1; i >= 0; i--) {
      const c = stack[i];
      base = base.map((v, k) => Math.round(c.rgb[k] * c.a + v * (1 - c.a)));
    }
    return base;
  };

  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let t;
  while ((t = walker.nextNode())) {
    const text = t.textContent.trim();
    if (!text) continue;
    const el = t.parentElement;
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (parseFloat(cs.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;

    const bg = bgOf(el);
    const fg = parse(cs.color);
    if (!fg) continue;

    // Gradient-clipped text reports color:transparent, so the colour keyword is
    // meaningless; sample the gradient's own first stop instead.
    const clip = cs.webkitBackgroundClip || cs.backgroundClip;
    const isGradientText = clip === 'text';
    const size = parseFloat(cs.fontSize);
    const bold = parseInt(cs.fontWeight, 10) >= 700;
    const need = (size >= 24 || (size >= 18.66 && bold)) ? 3 : 4.5;

    let sample = fg.rgb;
    if (isGradientText) {
      const bi = cs.backgroundImage.match(/rgba?\([^)]+\)/);
      const stop = bi && parse(bi[0]);
      sample = stop ? stop.rgb : [94, 234, 212];
    }
    const mix = (fg.a < 1 && !isGradientText)
      ? fg.rgb.map((v, i) => Math.round(v * fg.a + bg[i] * (1 - fg.a)))
      : sample;
    const l1 = lum(mix), l2 = lum(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

    out.push({
      text: text.slice(0, 60),
      sel: el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/).join('.') : ''),
      color: cs.color,
      bg: `rgb(${bg.join(',')})`,
      gradientText: isGradientText,
      size, ratio: Math.round(ratio * 100) / 100, need, pass: ratio >= need,
    });
  }
  return out;
}
"""

LAYOUT_JS = r"""
() => {
  const box = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
             bottom: Math.round(r.bottom), right: Math.round(r.right) };
  };
  const overlap = (a, b) => {
    if (!a || !b) return null;
    const ox = Math.min(a.right, b.right) - Math.max(a.x, b.x);
    const oy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
    return (ox > 1 && oy > 1) ? { ox, oy } : null;
  };
  const root = document.querySelector('.lg');
  const cs = root ? getComputedStyle(root) : null;
  return {
    vw: innerWidth, vh: innerHeight,
    docScrollH: document.documentElement.scrollHeight,
    hScroll: document.documentElement.scrollWidth > innerWidth + 1,
    vScroll: document.documentElement.scrollHeight > innerHeight + 1,
    columns: cs ? cs.gridTemplateColumns : null,
    hero: box('.lg__hero'), panel: box('.lg__panel'), card: box('.lg__card'),
    copy: box('.lg__copy'), foot: box('.lg__foot'), float: box('.lg__float'),
    panelScroll: (() => {
      const p = document.querySelector('.lg__panel');
      return p ? { scrollH: p.scrollHeight, clientH: p.clientHeight,
                   overflows: p.scrollHeight > p.clientHeight + 1 } : null;
    })(),
    headlineSize: (() => {
      const h = document.querySelector('.lg__copy-variant[data-active="true"] .lg__headline');
      return h ? getComputedStyle(h).fontSize : null;
    })(),
    variant: [...document.querySelectorAll('.lg__copy-variant')].map((el) => {
      const s = getComputedStyle(el);
      return { active: el.dataset.active, visibility: s.visibility, opacity: s.opacity,
               ariaHidden: el.getAttribute('aria-hidden') };
    }),
    overlaps: {
      copyVsCard: overlap(box('.lg__copy'), box('.lg__card')),
      copyVsFoot: overlap(box('.lg__copy'), box('.lg__foot')),
      floatVsCard: overlap(box('.lg__float'), box('.lg__card')),
      heroVsPanel: overlap(box('.lg__hero'), box('.lg__panel')),
    },
  };
}
"""

OCCLUSION_JS = r"""
() => {
  const float = document.querySelector('.lg__float');
  const card = document.querySelector('.lg__card');
  if (!float || !card) return { skipped: true };
  const r = float.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return {
    w: Math.round(r.width), h: Math.round(r.height),
    topElementAtCentre: hit ? (hit.className || hit.tagName) : null,
    coversInteractive: !!(hit && hit.closest('input, button, a, label, select')),
    zFloat: getComputedStyle(float).zIndex,
    zCard: getComputedStyle(card).zIndex,
  };
}
"""

# Bare <button>s keep the UA's light grey fill unless the reset is explicit,
# which is the single most likely thing to look broken on a dark card.
NATIVE_BTN_JS = r"""
() => {
  const bad = [];
  document.querySelectorAll('.lg button').forEach((el) => {
    const c = getComputedStyle(el);
    const bg = c.backgroundColor;
    const m = bg.match(/rgba?\(([^)]+)\)/);
    const p = m ? m[1].split(',').map(Number) : [];
    const opaqueLight = m && (p[3] === undefined || p[3] > 0.9) && p[0] > 180 && p[1] > 180 && p[2] > 180;
    if (opaqueLight) {
      bad.push({ cls: el.className, bg, color: c.color,
                 border: c.borderTopWidth + ' ' + c.borderTopStyle + ' ' + c.borderTopColor,
                 text: el.textContent.trim().slice(0, 30) });
    }
  });
  return bad;
}
"""


def run(page, label, shot_name):
    page.goto(URL, wait_until="networkidle")
    page.wait_for_selector(".lg__card", timeout=20000)
    page.wait_for_timeout(900)
    layout = page.evaluate(LAYOUT_JS)
    fails = []
    print(f"\n{'='*70}\n{label}  ({layout['vw']}x{layout['vh']})\n{'='*70}")
    print(f"columns            : {layout['columns']}")
    print(f"h-scroll / v-scroll: {layout['hScroll']} / {layout['vScroll']}"
          f"   (doc {layout['docScrollH']} vs {layout['vh']})")
    if layout["panelScroll"]:
        print(f"panel scrolls      : {layout['panelScroll']['overflows']}")
    print(f"headline font-size : {layout['headlineSize']}")
    print(f"copy/card overlap  : {layout['overlaps']['copyVsCard']}")
    print(f"copy/foot overlap  : {layout['overlaps']['copyVsFoot']}")
    if layout["hero"] and layout["panel"]:
        total = layout["hero"]["w"] + layout["panel"]["w"]
        print(f"split              : {round(layout['hero']['w']/total*100)}% / "
              f"{round(layout['panel']['w']/total*100)}%")
    print(f"variants           : {layout['variant']}")

    if layout["hScroll"]:
        fails.append("horizontal overflow")
    if layout["vScroll"] and layout["vw"] >= 901:
        fails.append(f"vertical overflow ({layout['docScrollH']} > {layout['vh']})")
    if layout["panelScroll"] and layout["panelScroll"]["overflows"]:
        fails.append("right panel scrolls (visible scrollbar)")
    for k, v in layout["overlaps"].items():
        # The decorative glyph is meant to tuck behind the card, so overlap there
        # is layering, not a defect; OCCLUSION_JS decides if it is a problem.
        if v and k != "floatVsCard":
            fails.append(f"overlap {k}: {v['ox']}x{v['oy']}px")
    if len([v for v in layout["variant"] if v["active"] == "true"]) != 1:
        fails.append("expected exactly one active copy variant")
    for v in layout["variant"]:
        if v["active"] != "true" and v["visibility"] != "hidden":
            fails.append("inactive copy variant still visible")

    occ = page.evaluate(OCCLUSION_JS)
    if not occ.get("skipped"):
        print(f"float glyph        : {occ['w']}x{occ['h']} z={occ['zFloat']} "
              f"(card z={occ['zCard']}) top={occ['topElementAtCentre']}")
        if occ["zFloat"] != "auto" and occ["zCard"] != "auto" \
                and float(occ["zFloat"]) > float(occ["zCard"]):
            fails.append("decorative glyph paints above the card")
        if occ["coversInteractive"]:
            fails.append("decorative glyph covers an interactive element")

    for bad in page.evaluate(NATIVE_BTN_JS):
        print(f"  !! unreset button : {bad['cls']} bg={bad['bg']} color={bad['color']} "
              f"border={bad['border']} '{bad['text']}'")
        fails.append(f"button kept UA light background: {bad['cls']}")

    text = page.evaluate(CONTRAST_JS)
    bad_text = [t for t in text if not t["pass"]]
    print(f"contrast           : {len(text)} nodes, {len(bad_text)} below AA")
    for t in sorted(text, key=lambda t: t["ratio"])[:5]:
        g = " [gradient]" if t["gradientText"] else ""
        print(f"   {'FAIL' if not t['pass'] else 'ok  '} {t['ratio']:>5} (need {t['need']}) "
              f"{t['color']:<20} on {t['bg']:<18} {t['size']}px {t['sel'][:26]}{g}")
    for t in bad_text:
        fails.append(f"contrast {t['ratio']}<{t['need']} {t['sel']} '{t['text'][:34]}' on {t['bg']}")

    SHOTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS / shot_name), full_page=False)
    print(f"screenshot         : {SHOTS / shot_name}")

    print(f"RESULT {label}: {'PASS' if not fails else 'FAIL'}")
    for f in fails:
        print(f"  - {f}")
    return fails


def main():
    with sync_playwright() as p:
        b = p.chromium.launch()
        total = []
        for label, w, h, shot in [
            ("desktop", 1440, 900, "login-doctor-desktop.png"),
            ("laptop", 1280, 720, "login-doctor-laptop.png"),
            ("mobile", 390, 844, "login-doctor-mobile.png"),
        ]:
            ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
            page = ctx.new_page()
            errs = []
            page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errs.append(str(e)))
            f = run(page, label, shot)
            if errs:
                print(f"  console errors: {errs[:3]}")
                f.append(f"console errors: {errs[:2]}")
            total += f
            ctx.close()
        b.close()
    print(f"\n{'='*70}\nTOTAL ISSUES: {len(total)}\n{'='*70}")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
