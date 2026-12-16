"""Checks the web page as IRIS serves it: the home page and every desk page are served to anyone at their
own address, every file they load and every link in them answers, the data behind them only with a login,
and every API call the pages make answers.

Usage: python3 tests/check_web.py [base url]
The login for the API calls comes from IRIS_USER and IRIS_PASSWORD (default: the image's SuperUser).
"""
import base64
import os
import pathlib
import re
import sys
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:52773"
LOGIN = f"{os.environ.get('IRIS_USER', 'SuperUser')}:{os.environ.get('IRIS_PASSWORD', 'SYS')}"
AUTH = "Basic " + base64.b64encode(LOGIN.encode()).decode()
SITE = pathlib.Path(__file__).resolve().parent.parent / "site"
failures = []


def fetch(path, auth=True, method="GET", headers=None):
    h = {"Authorization": AUTH} if auth else {}
    h.update(headers or {})
    req = urllib.request.Request(BASE + path, method=method, headers=h)
    try:
        with urllib.request.urlopen(req) as resp:
            return resp.status, resp.headers, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def check(name, got, want):
    ok = got == want
    print(f"{'PASS' if ok else 'FAIL'}  {name}: {got}" + ("" if ok else f" (expected {want})"))
    if not ok:
        failures.append(name)


# The desk's pages and KPIs, read from the site's own source so this list cannot drift from it.
ui = (SITE / "components/ui.tsx").read_text()
DESK = re.findall(r'\["(\w+)", "[^"]+"\]', re.search(r"PAGES[^=]*= \[(.*?)\];", ui, re.S).group(1))
review = (SITE / "components/desk/Review.tsx").read_text()
KPIS = re.findall(r'name: "(\w+)"', re.search(r"const KPIS\b.*?= \[(.*?)\n\];", review, re.S).group(1))

# Pages: each at its own address, as UTF-8, checked again on every visit.
assets, links = set(), set()
for name in [""] + DESK:
    status, headers, page = fetch(f"/openorders/{name}/" if name else "/openorders/", auth=False)
    label = name or "home"
    check(f"{label} page served without a login", (status, headers.get("Content-Type")), (200, "text/html; charset=utf-8"))
    check(f"{label} page is checked again on each visit", headers.get("Cache-Control"), "no-cache")
    page.decode("utf-8")  # raises if a page is not valid UTF-8
    assets.update(a.decode() for a in re.findall(rb'(?:src|href)="(/openorders/_next/static/[^"?]+)', page))
    links.update(l.decode() for l in re.findall(rb'href="(/openorders/(?:[a-z]+/)?)[#"]', page))
check("the desk has nine pages", len(DESK), 9)
check("the tabs and links point at pages that exist", sorted(l for l in links if fetch(l, auth=False)[0] != 200), [])

# Files the pages load: all there, and cached for a year since their names change with their content.
bad = []
for asset in sorted(assets):
    status, headers, body = fetch(asset, auth=False)
    if status != 200 or not body or "immutable" not in headers.get("Cache-Control", ""):
        bad.append(asset)
check(f"files the pages load ({len(assets)}) served and cached", bad, [])

# The rest of what the server does.
status, headers, body = fetch("/openorders/no-such-page", auth=False)
check("an unknown address answers 404 with the site's page", (status, headers.get("Content-Type"), b"<html" in body[:200].lower()),
      (404, "text/html; charset=utf-8", True))
etag = fetch("/openorders/review/", auth=False)[1].get("ETag")
check("an unchanged page answers 304", fetch("/openorders/review/", auth=False, headers={"If-None-Match": etag})[0], 304)
# Addresses that climb out of the site folder: the web server folds "../" away before IRIS sees the
# request, and the site's own check refuses any name holding "..", so both layers are tried.
check("addresses cannot leave the site folder",
      [fetch(p, auth=False)[0] for p in ("/openorders/_next/../../cls", "/openorders/%2e%2e/%2e%2e/csp/sc/",
                                         "/openorders/_next/..%2F..%2Fcls", "/openorders/review%5c..%5c..%5cindex.html")],
      [404, 400, 404, 404])
status, headers, body = fetch("/openorders/a..b", auth=False)
check("the site refuses a name holding '..' itself", (status, b"<html" in body[:200].lower()), (404, True))
check("hidden files are not served", fetch("/openorders/.gitignore", auth=False)[0], 404)
check("the page cannot be changed", fetch("/openorders/review/", auth=False, method="POST")[0] in (404, 405), True)

# The data: only with a login.
check("PO review refused without a login", fetch("/api/openorders/v1/po-review", auth=False)[0], 401)
check("supplier notice refused without a login", fetch("/api/openorders/v1/suppliers", auth=False)[0], 401)
check("SCO Issues refused without a login", fetch("/api/SC/scdata/v1/issues", auth=False)[0], 401)

calls = ["/api/openorders/v1/po-review", "/api/openorders/v1/suppliers", "/api/openorders/v1/humidity",
         "/api/openorders/v1/lots/next/PART008?shipDate=2026-12-11&minDays=21",
         "/api/openorders/v1/lots/next/PART008?shipDate=2026-12-11&minDays=21&quantity=200",
         "/api/SC/scdata/v1/issues", "/api/SC/scdata/v1/products",
         "/api/openorders/v1/kpi/SupplierOnTimeDelivery?expandDimension=supplier",
         "/api/openorders/v1/kpi/SupplierOnTimeDelivery?expandDimension=notice",
         "/api/openorders/v1/ubl", "/api/openorders/v1/ubl/samples/despatch-advice"]
calls += [f"/api/openorders/v1/kpi/{name}" for name in KPIS]
bad = [c for c in calls if fetch(c)[0] != 200]
check(f"API calls the pages make ({len(calls)})", bad, [])
for sections in ("", "?sections=dock,calls,summary"):
    status, headers, body = fetch("/api/openorders/v1/review/sheet" + sections)
    check(f"call sheet PDF{' (' + sections[10:] + ')' if sections else ''}",
          (status, headers.get("Content-Type"), body[:4]), (200, "application/pdf", b"%PDF"))
check("call sheet refuses an unknown section", fetch("/api/openorders/v1/review/sheet?sections=summary,weather")[0], 400)
check("review again answers", fetch("/api/openorders/v1/po-review/refresh", method="POST")[0], 200)

print()
print("All checks passed" if not failures else f"{len(failures)} check(s) failed: {', '.join(failures)}")
sys.exit(1 if failures else 0)
