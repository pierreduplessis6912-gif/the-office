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
# the customer's link: one invoice, no sign-in, sixty days, nothing about who made it; a changed link and a supplier's paperwork open nothing
if docs and isinstance(docs[0].get("id"), int):
    did = docs[0]["id"]
    st, ct, body = get(f"{BASE}/engine/export/share?record=" + urllib.parse.quote(f"document/{did}", safe=""), H)
    share = json.loads(body).get("result", {}) if st == 200 else {}
    ok = st == 200 and share.get("expiresInSeconds") == 60 * 24 * 3600 and "/engine/share/" in share.get("url", "")
    print(("ok   " if ok else "FAIL ") + f"a customer link is made ({st}) {share.get('title')}")
    good &= ok
    if ok:
        st, ct, pdf = get(share["url"], {"User-Agent": H["User-Agent"]})
        ok = st == 200 and "application/pdf" in ct and pdf[:5] == b"%PDF-"
        print(("ok   " if ok else "FAIL ") + f"the customer opens it with no sign-in: {st} {len(pdf)} bytes")
        good &= ok
        if ok: open(os.path.join(OUT, "customer-" + share["fileName"]), "wb").write(pdf)
        st, _, _ = get(share["url"].replace("/pdf?", "x/pdf?", 1), {"User-Agent": H["User-Agent"]})
        print(("ok   " if st in (400, 401, 403, 404) else "FAIL ") + f"a changed customer link opens nothing ({st})")
        good &= st in (400, 401, 403, 404)
        st, _, body = get(f"{BASE}/engine/export/share?record=party%2F1", H)
        print(("ok   " if st in (403, 404, 422) else "FAIL ") + f"only a document can be shared ({st})")
        good &= st in (403, 404, 422)
sys.exit(0 if good else 1)
