#!/usr/bin/env python3
"""The SELLING half of the stock story (run after tools/stock-story.py), through the real routes as the owner: a quotation for the Dlamini job that names the stock each line is for, the customer accepts it, it is linked to the job, an invoice
is issued from a draft with the same stock lines, the stock the job used is issued AGAINST the invoice lines (drawing on what was held), the invoice is linked to the job, and the customer part-pays. Safe to repeat: it stops if the quotation exists.
Usage: sell-story.py BASE TOKEN BUSINESS"""
import json, sys, urllib.request, urllib.error

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-sell-story/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ, "Content-Type": "application/json"}

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers=H, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except Exception: return e.code, {"raw": "non-JSON body"}

def rows(o, key, value):
    """every dict anywhere in the answer whose key equals the value"""
    out = []
    if isinstance(o, dict):
        if o.get(key) == value: out.append(o)
        for v in o.values(): out += rows(v, key, value)
    elif isinstance(o, list):
        for v in o: out += rows(v, key, value)
    return out

def first_int(o, keys):
    if isinstance(o, dict):
        for k in keys:
            if isinstance(o.get(k), int) and not isinstance(o.get(k), bool): return o[k]
        for v in o.values():
            f = first_int(v, keys)
            if f is not None: return f
    elif isinstance(o, list):
        for v in o:
            f = first_int(v, keys)
            if f is not None: return f
    return None

def step(label, capability, payload, keys=None):
    st, p = call("POST", "/engine/proposals", {"capability": capability, "payload": payload, "transcript": label})
    if st != 200 or p.get("status") != "held": sys.exit(f"STOP {label}: proposal answered {st} {json.dumps(p)[:300]}")
    st, c = call("POST", f"/actions/{p['actionId']}/confirm", {})
    if st != 200: sys.exit(f"STOP {label}: approval answered {st} {json.dumps(c)[:300]}")
    got = first_int(c, keys) if keys else None
    print(f"ok  {label}  {json.dumps(c)[:180]}  -> {got}")
    return got

M = 1000
customer = (rows(call("GET", "/engine/parties?name=Dlamini")[1], "name", "Dlamini Homes") or [None])[0]
if not customer: sys.exit("STOP the stock story has not run yet (no Dlamini Homes)")
cus = first_int(customer, ["id", "partyId"])
if first_int(call("GET", f"/engine/quotations?partyId={cus}&status=any")[1], ["id"]) is not None:
    print("the quotation already exists, so nothing was done"); sys.exit(0)
items = call("GET", "/engine/items")[1]
vp = first_int((rows(items, "sku", "VP-4") or [{}])[0], ["id"]); ad = first_int((rows(items, "sku", "ADH-5") or [{}])[0], ["id"])
job = first_int((rows(call("GET", "/engine/jobs")[1], "reference", "Dlamini lounge") or [{}])[0], ["id"])
locs = call("GET", "/engine/stock")[1]
van = first_int((rows(locs, "name", "Van 1") or [{}])[0], ["id", "locationId"]); wh = first_int((rows(locs, "name", "Warehouse") or [{}])[0], ["id", "locationId"])
if None in (vp, ad, job, van, wh): sys.exit(f"STOP could not find the story's records: vp={vp} ad={ad} job={job} van={van} wh={wh}")

lines = [
    {"description": "Vinyl plank 4mm, supplied", "quantityMilli": 40 * M, "unit": "m2", "unitPriceMinor": 52000, "taxBp": 1500},
    {"description": "Floor adhesive 5L", "quantityMilli": 6 * M, "unit": "each", "unitPriceMinor": 68000, "taxBp": 1500},
    {"description": "Fitting labour, lounge", "quantityMilli": 1 * M, "unitPriceMinor": 450000, "taxBp": 1500}]
quote = step("Quotation for the Dlamini lounge, naming the stock", "quotation.create", {"partyId": cus, "issuedOn": "2026-11-12", "currency": "ZAR", "validUntil": "2026-12-12", "reference": "Dlamini lounge", "lines": lines, "lineItems": [{"lineNo": 1, "itemId": vp}, {"lineNo": 2, "itemId": ad}]}, ["documentId", "quotationId", "id"])
step("The customer accepts the quotation", "quotation.accept", {"quotationId": quote})
step("Link the quotation to the job", "job.link", {"jobId": job, "documentId": quote})

st, d = call("POST", "/engine/drafts", {"kind": "invoice", "direction": "sell", "partyId": cus})
if st != 200: sys.exit(f"STOP draft: {st} {json.dumps(d)[:200]}")
draft = d["id"]
inv_lines = [dict(lines[0], itemId=vp), dict(lines[1], itemId=ad), lines[2]]
st, s = call("PUT", f"/engine/drafts/{draft}", {"expectedVersion": d["version"], "partyId": cus, "payload": {"currency": "ZAR", "issuedOn": "2026-11-27", "reference": "Dlamini lounge", "lines": inv_lines}})
if st != 200: sys.exit(f"STOP draft save: {st} {json.dumps(s)[:300]}")
invoice = step("Issue the invoice from the draft", "invoice.issue", {"draftId": draft, "expectedVersion": s["version"]}, ["documentId", "id"])
step("Link the invoice to the job", "job.link", {"jobId": job, "documentId": invoice})

held = call("GET", "/engine/stock/reservations?status=outstanding")[1]
res_vp = first_int((rows(held, "itemId", vp) or [{}])[0], ["id"]); res_ad = first_int((rows(held, "itemId", ad) or [{}])[0], ["id"])
step("Issue 30 m2 vinyl from the van against the invoice line, drawing on what was held", "stock.issue", {"itemId": vp, "locationId": van, "quantityMilli": 30 * M, "issuedOn": "2026-11-28", "reason": "job", "jobRef": "Dlamini lounge", "documentId": invoice, "lineNo": 1, **({"reservationId": res_vp} if res_vp else {})})
step("Issue 6 adhesive against the invoice line, drawing on what was held", "stock.issue", {"itemId": ad, "locationId": wh, "quantityMilli": 6 * M, "issuedOn": "2026-11-28", "reason": "job", "jobRef": "Dlamini lounge", "documentId": invoice, "lineNo": 2, **({"reservationId": res_ad} if res_ad else {})})
step("The customer pays R20,000.00 on account", "payment.record", {"partyId": cus, "amountMinor": 2000000, "currency": "ZAR", "occurredOn": "2026-11-28", "allocate": "oldest_first"})
print("DONE", json.dumps({"customer": cus, "quotation": quote, "invoice": invoice, "job": job}))
