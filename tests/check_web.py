"""Checks the web page: its files are served to anyone, the data behind it only with a login, and
every API call the page makes answers.

Usage: python3 tests/check_web.py [base url]
"""
import base64
import re
import sys
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:52773"
AUTH = "Basic " + base64.b64encode(b"SuperUser:SYS").decode()
failures = []


def fetch(path, auth=True, method="GET"):
    req = urllib.request.Request(BASE + path, method=method, headers={"Authorization": AUTH} if auth else {})
    try:
        with urllib.request.urlopen(req) as resp:
            return resp.status, resp.headers.get("Content-Type", ""), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Content-Type", ""), e.read()


def check(name, got, want):
    ok = got == want
    print(f"{'PASS' if ok else 'FAIL'}  {name}: {got}" + ("" if ok else f" (expected {want})"))
    if not ok:
        failures.append(name)


status, ctype, page = fetch("/openorders/index.html", auth=False)
check("page served without a login", status, 200)
check("page is HTML", ctype.startswith("text/html"), True)
check("page is plain ASCII", all(b < 128 for b in page), True)
for asset in re.findall(rb'(?:src|href)="([a-z]+\.(?:js|css))"', page):
    status, _, body = fetch("/openorders/" + asset.decode(), auth=False)
    check(f"{asset.decode()} served", (status, len(body) > 1000), (200, True))
    check(f"{asset.decode()} is plain ASCII", all(b < 128 for b in body), True)
check("PO review refused without a login", fetch("/api/openorders/v1/po-review", auth=False)[0], 401)
check("supplier notice refused without a login", fetch("/api/openorders/v1/suppliers", auth=False)[0], 401)
check("SCO Issues refused without a login", fetch("/api/SC/scdata/v1/issues", auth=False)[0], 401)

script = fetch("/openorders/app.js", auth=False)[2].decode()
kpis = re.search(r"var KPIS = \[([^\]]*)\]", script).group(1)
calls = ["/api/openorders/v1/po-review", "/api/openorders/v1/suppliers", "/api/openorders/v1/humidity",
         "/api/openorders/v1/lots/next/PART008?shipDate=2026-12-11&minDays=21",
         "/api/openorders/v1/lots/next/PART008?shipDate=2026-12-11&minDays=21&quantity=200",
         "/api/SC/scdata/v1/issues", "/api/SC/scdata/v1/products",
         "/api/SC/scbi/v1/kpi/values/SupplierOnTimeDelivery?expandDimension=supplier",
         "/api/SC/scbi/v1/kpi/values/SupplierOnTimeDelivery?expandDimension=notice"]
for name in re.findall(r'"(\w+)"', kpis):
    calls += [f"/api/SC/scbi/v1/kpi/definitions/{name}", f"/api/SC/scbi/v1/kpi/values/{name}"]
bad = [c for c in calls if fetch(c)[0] != 200]
check(f"API calls the page makes ({len(calls)})", bad, [])
for sections in ("", "?sections=dock,calls,summary"):
    status, ctype, body = fetch("/api/openorders/v1/review/sheet" + sections)
    check(f"call sheet PDF{' (' + sections[10:] + ')' if sections else ''}",
          (status, ctype, body[:4]), (200, "application/pdf", b"%PDF"))
check("call sheet refuses an unknown section", fetch("/api/openorders/v1/review/sheet?sections=summary,weather")[0], 400)
check("review again answers", fetch("/api/openorders/v1/po-review/refresh", method="POST")[0], 200)

print()
print("All checks passed" if not failures else f"{len(failures)} check(s) failed: {', '.join(failures)}")
sys.exit(1 if failures else 0)
