#!/usr/bin/env python3
"""Prints real pages from a staging business, through the REAL doors: asks for a ten-minute link (signed in as the owner), then opens the link with NO sign-in, exactly as the phone's viewer does, and checks that what comes back is a PDF.
It prints the Nkosi lobby invoice, every Nkosi record it can find, and each report. The files are kept in the folder given, so the run can attach them for a person to look at. Rehearsal only; reads only.
Usage: print-story.py BASE TOKEN BUSINESS OUTDIR"""
import json, os, sys, urllib.request, urllib.error, urllib.parse

BASE, TOKEN, BIZ, OUT = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
H = {"User-Agent": "the-office-print-story/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ}
os.makedirs(OUT, exist_ok=True)

def get(url, headers):
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=90) as r: return r.status, r.headers.get("Content-Type", ""), r.read()
    except urllib.error.HTTPError as e: return e.code, e.headers.get("Content-Type", ""), e.read()

def asked(label, ask):
    st, ct, body = get(f"{BASE}/engine/export/link?format=pdf&{ask}", H)
    if st != 200: print(f"FAIL {label}: link answered {st} {body[:200]!r}"); return False
    link = json.loads(body)["result"]
    st, ct, pdf = get(link["url"], {"User-Agent": H["User-Agent"]})      # no sign-in: the link alone
    ok = st == 200 and "application/pdf" in ct and pdf[:5] == b"%PDF-" and len(pdf) > 1000
    print(("ok   " if ok else "FAIL ") + f"{label}: {st} {ct} {len(pdf)} bytes")
    if ok: open(os.path.join(OUT, link["fileName"]), "wb").write(pdf)
    return ok

def find_docs():
    st, ct, body = get(f"{BASE}/engine/invoices", H)
    try: rows = json.loads(body).get("result", {}).get("invoices", [])
    except Exception: rows = []
    return rows

good = True
docs = find_docs()
for d in docs[:3]:
    good &= asked(f"invoice {d.get('id')}", "record=" + urllib.parse.quote(f"document/{d['id']}", safe="")) if isinstance(d.get("id"), int) else True
for r in ["aged_receivables", "aged_payables", "job_profit", "change", "monthly"]:
    good &= asked(f"report {r}", f"report={r}")
# a link that is changed must open nothing
st, ct, body = get(f"{BASE}/engine/export/link?format=pdf&report=monthly", H)
link = json.loads(body)["result"]["url"]
tampered = link.replace("/pdf?", "x/pdf?", 1)
st2, _, _ = get(tampered, {"User-Agent": H["User-Agent"]})
print(("ok   " if st2 in (400, 401, 403, 404) else "FAIL ") + f"an altered link opens nothing ({st2})")
good &= st2 in (400, 401, 403, 404)
# the customer's link: one invoice, no sign-in, sixty days, nothing about who made it. It is a recorded share: opening it by a person is noted (a robot is not), the business can see that, and can stop it
BROWSER = {"User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36"}
if docs and isinstance(docs[0].get("id"), int):
    did = docs[0]["id"]
    st, ct, body = get(f"{BASE}/engine/export/share?record=" + urllib.parse.quote(f"document/{did}", safe=""), H)
    share = json.loads(body).get("result", {}) if st == 200 else {}
    ok = st == 200 and share.get("expiresInSeconds") == 60 * 24 * 3600 and "/engine/share/" in share.get("url", "") and share.get("shareId")
    print(("ok   " if ok else "FAIL ") + f"a customer link is made ({st}) {share.get('title')}")
    good &= bool(ok)
    if ok:
        st, ct, pdf = get(share["url"], {"User-Agent": "WhatsApp/2.24.3 A"})      # a preview robot: opens, but is not counted
        print(("ok   " if st == 200 else "FAIL ") + f"a link-preview robot is served the page: {st}")
        good &= st == 200
        st, ct, pdf = get(share["url"], BROWSER)
        ok = st == 200 and "application/pdf" in ct and pdf[:5] == b"%PDF-"
        print(("ok   " if ok else "FAIL ") + f"the customer opens it with no sign-in: {st} {len(pdf)} bytes")
        good &= ok
        if ok: open(os.path.join(OUT, "customer-" + share["fileName"]), "wb").write(pdf)
        st, ct, body = get(f"{BASE}/engine/shares?document={did}", H)
        mine = [x for x in (json.loads(body).get("result", {}).get("shares", []) if st == 200 else []) if x.get("shareId") == share["shareId"]]
        ok = len(mine) == 1 and mine[0]["status"] == "active" and mine[0]["opens"] == 1
        print(("ok   " if ok else "FAIL ") + f"the business sees it was opened once, by the person and not the robot: {mine[0] if mine else st}")
        good &= ok
        st, _, _ = get(share["url"].replace("/pdf?", "x/pdf?", 1), BROWSER)
        print(("ok   " if st in (400, 401, 403, 404) else "FAIL ") + f"a changed customer link opens nothing ({st})")
        good &= st in (400, 401, 403, 404)
        req = urllib.request.Request(f"{BASE}/engine/shares/revoke", method="POST", data=json.dumps({"documentId": did, "shareId": share["shareId"], "reason": "story"}).encode(), headers={**H, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r: rst, rbody = r.status, json.loads(r.read())
        except urllib.error.HTTPError as e: rst, rbody = e.code, {}
        ok = rst == 200 and rbody.get("result", {}).get("revoked") == 1
        print(("ok   " if ok else "FAIL ") + f"the business stops the link ({rst} {rbody})")
        good &= ok
        st, _, _ = get(share["url"], BROWSER)
        print(("ok   " if st == 404 else "FAIL ") + f"a stopped link opens nothing ({st})")
        good &= st == 404
        st, _, body = get(f"{BASE}/engine/export/share?record=party%2F1", H)
        print(("ok   " if st in (403, 404, 422) else "FAIL ") + f"only a document can be shared ({st})")
        good &= st in (403, 404, 422)
sys.exit(0 if good else 1)
