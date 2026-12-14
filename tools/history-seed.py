#!/usr/bin/env python3
"""A longer TRADING HISTORY for a staging business, through the REAL routes as the owner (every step proposed, then approved), so the business reads have something meaningful to chew on (run after stock-story, sell-story and insights-story):
four more customers; flooring bought from two suppliers across July to November at changing prices (so price change has a history: one supplier rising, one easing); five FINISHED jobs for the same two products at different sale prices and
different cost (one with no time logged, so labour is stated as not factored in); invoices of different ages, some paid, some part-paid, some left late. Then it checks what the engine now says, from the books alone.
Safe to repeat: it stops if Naidoo Properties exists. Usage: history-seed.py BASE TOKEN BUSINESS"""
import json, sys, urllib.request, urllib.error

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-history-seed/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ, "Content-Type": "application/json"}
bad = []

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers=H, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except Exception: return e.code, {"raw": "non-JSON body"}

def find(o, keys):
    if isinstance(o, dict):
        for k in keys:
            if isinstance(o.get(k), int) and not isinstance(o.get(k), bool): return o[k]
        for v in o.values():
            f = find(v, keys)
            if f is not None: return f
    elif isinstance(o, list):
        for v in o:
            f = find(v, keys)
            if f is not None: return f
    return None

def named(o, key, value):
    if isinstance(o, dict):
        if o.get(key) == value: return o
        for v in o.values():
            f = named(v, key, value)
            if f is not None: return f
    elif isinstance(o, list):
        for v in o:
            f = named(v, key, value)
            if f is not None: return f
    return None

def step(label, capability, payload, keys=None):
    st, p = call("POST", "/engine/proposals", {"capability": capability, "payload": payload, "transcript": label})
    if st != 200 or p.get("status") != "held": sys.exit(f"STOP {label}: proposal answered {st} {json.dumps(p)[:300]}")
    st, c = call("POST", f"/actions/{p['actionId']}/confirm", {})
    if st != 200: sys.exit(f"STOP {label}: approval answered {st} {json.dumps(c)[:300]}")
    got = find(c, keys) if keys else None
    print(f"ok  {label} -> {got}")
    return got

def check(ok, label):
    print(("ok  " if ok else "BAD ") + label)
    if not ok: bad.append(label)

def result(b): return b.get("result") if isinstance(b, dict) and isinstance(b.get("result"), dict) else b

M = 1000
if named(call("GET", "/engine/parties?name=Naidoo")[1], "name", "Naidoo Properties") is not None:
    print("Naidoo Properties already exists, so nothing was done"); sys.exit(0)

fs = find(named(call("GET", "/engine/parties?name=Floor")[1], "name", "Floor Supplies SA") or {}, ["id", "partyId"])
tt = find(named(call("GET", "/engine/parties?name=Tile")[1], "name", "Tile & Trim Wholesale") or {}, ["id", "partyId"])
items = call("GET", "/engine/items")[1]
vp = find(named(items, "sku", "VP-4") or {}, ["id"]); ad = find(named(items, "sku", "ADH-5") or {}, ["id"])
wh = find(named(call("GET", "/engine/stock")[1], "name", "Warehouse") or {}, ["id", "locationId"])
if None in (fs, tt, vp, ad, wh): sys.exit(f"STOP the earlier stories have not all run: floor={fs} tile={tt} vp={vp} ad={ad} wh={wh}")

def customer(name, kind="organisation"):
    return step(f"Customer: {name}", "party.create", {"kind": kind, "name": name, "roles": ["customer"]}, ["id", "partyId"])

naidoo = customer("Naidoo Properties"); pillay = customer("Pillay Interiors"); khumalo = customer("Khumalo Guest Lodge"); vanwyk = customer("Van Wyk", "person")

def buy(supplier, on, vinyl, adhesive, per_vinyl, per_adhesive, ref):
    """one purchase order, its goods receipt and the stock received, for vinyl (m2) and adhesive (each); prices are cents per unit before VAT"""
    lines, links = [], []
    if vinyl: lines.append({"description": "Vinyl plank 4mm", "quantityMilli": vinyl * M, "unit": "m2", "unitPriceMinor": per_vinyl, "taxBp": 1500}); links.append({"lineNo": len(lines), "itemId": vp})
    if adhesive: lines.append({"description": "Floor adhesive 5L", "quantityMilli": adhesive * M, "unit": "each", "unitPriceMinor": per_adhesive, "taxBp": 1500}); links.append({"lineNo": len(lines), "itemId": ad})
    po = step(f"Purchase order {on}: {ref}", "purchase_order.create", {"supplierId": supplier, "orderedOn": on, "expectedOn": on, "currency": "ZAR", "reference": ref, "lines": lines, "lineItems": links}, ["documentId", "orderId", "id"])
    grn = step(f"Goods received {on}", "goods.receive", {"orderId": po, "receivedOn": on, "deliveryNote": f"DN-{po}", "lines": [{"lineNo": i + 1, "quantityMilli": l["quantityMilli"]} for i, l in enumerate(lines)]}, ["documentId", "id"])
    for i, (l, k) in enumerate(zip(lines, links)):
        step(f"Into stock {on}: {l['description']}", "stock.receive", {"itemId": k["itemId"], "locationId": wh, "quantityMilli": l["quantityMilli"], "receivedOn": on, "receipt": {"documentId": grn, "lineNo": i + 1}})

# Floor Supplies' vinyl keeps rising (R240, R255, R268 here and R280 in the first story); Tile & Trim's eases (R262, then R258).
buy(fs, "2026-07-08", 120, 30, 24000, 3800, "July stock")
buy(tt, "2026-08-19", 60, 0, 26200, 0, "August top-up")
buy(fs, "2026-09-02", 120, 30, 25500, 4100, "September stock")
buy(fs, "2026-10-14", 100, 20, 26800, 4400, "October stock")
buy(tt, "2026-10-28", 60, 0, 25800, 0, "October top-up")

def draft_invoice(party, on, lines, reference):
    st, d = call("POST", "/engine/drafts", {"kind": "invoice", "direction": "sell", "partyId": party})
    if st != 200: sys.exit(f"STOP draft: {st} {json.dumps(d)[:200]}")
    st, s = call("PUT", f"/engine/drafts/{d['id']}", {"expectedVersion": d["version"], "partyId": party, "payload": {"currency": "ZAR", "issuedOn": on, "reference": reference, "lines": lines}})
    if st != 200: sys.exit(f"STOP draft save: {st} {json.dumps(s)[:300]}")
    return step(f"Invoice {on}: {reference}", "invoice.issue", {"draftId": d["id"], "expectedVersion": s["version"]}, ["documentId", "id"])

def job_sale(party, ref, site, started, vinyl, per_vinyl, adhesive, labour_charge, minutes, paid_on=None, paid_share=None):
    """a whole job from start to finish: the job, the stock used, the invoice, the hours (if any), done, and what the customer paid (a share of the invoice, if any); returns the invoice's gross in cents"""
    day = lambda n: f"2026-{started[5:7]}-{int(started[8:]) + n:02d}"
    job = step(f"Job: {ref}", "job.create", {"partyId": party, "description": f"Fit vinyl plank, {ref}", "siteAddress": site, "scheduledOn": started, "reference": ref}, ["jobId", "id"])
    step(f"Vinyl used on {ref}", "stock.issue", {"itemId": vp, "locationId": wh, "quantityMilli": vinyl * M, "issuedOn": day(1), "reason": "job", "jobId": job})
    step(f"Adhesive used on {ref}", "stock.issue", {"itemId": ad, "locationId": wh, "quantityMilli": adhesive * M, "issuedOn": day(1), "reason": "job", "jobId": job})
    lines = [{"description": "Vinyl plank 4mm, supplied", "quantityMilli": vinyl * M, "unit": "m2", "unitPriceMinor": per_vinyl, "taxBp": 1500},
             {"description": "Floor adhesive 5L", "quantityMilli": adhesive * M, "unit": "each", "unitPriceMinor": 68000, "taxBp": 1500},
             {"description": "Fitting labour", "quantityMilli": 1 * M, "unitPriceMinor": labour_charge, "taxBp": 1500}]
    inv = draft_invoice(party, day(2), lines, ref)
    gross = sum(l["quantityMilli"] * l["unitPriceMinor"] // M for l in lines) * 115 // 100
    step(f"Link the invoice to {ref}", "job.link", {"jobId": job, "documentId": inv})
    if minutes: step(f"Hours worked on {ref}", "job.log_time", {"jobId": job, "workedOn": day(1), "minutes": minutes, "rateMinor": 12000, "note": "fitting"})
    step(f"{ref} is finished", "job.complete", {"jobId": job})
    if paid_share: step(f"Payment for {ref}", "payment.record", {"partyId": party, "amountMinor": gross * paid_share // 100, "currency": "ZAR", "occurredOn": paid_on, "allocate": "oldest_first"})
    return inv

job_sale(naidoo, "Naidoo kitchen", "7 Protea Lane", "2026-07-20", 30, 52000, 5, 350000, 240, "2026-08-10", 100)     # a good job, paid
job_sale(pillay, "Pillay lounge", "22 Marula Drive", "2026-08-25", 40, 48000, 6, 400000, 360)                       # a decent job, never paid: late
job_sale(khumalo, "Khumalo lodge rooms", "Ridge Road Lodge", "2026-09-18", 25, 54000, 4, 300000, 0, "2026-10-05", 50)   # no hours logged, half paid
job_sale(vanwyk, "Van Wyk bedroom", "3 Coral Street", "2026-10-22", 18, 45000, 3, 180000, 300)                    # priced low: a thin margin, unpaid
job_sale(naidoo, "Naidoo study", "7 Protea Lane", "2026-11-05", 12, 50000, 2, 150000, 180, "2026-11-20", 100)       # paid

# ---- what the engine now says, from the books alone ----------------------------------------------------------------------------------------------------------------------------------------------------------
st, jp = call("GET", "/engine/reports/job-profit"); rows = result(jp).get("rows") or []
dl = next((r for r in rows if r.get("description") and "dlamini" in r["description"].lower() and any(d.get("kind") == "invoice" for d in r.get("documents", []))), None)
done = [r for r in rows if r.get("status") == "done"]
check(len(done) >= 5, f"at least five finished jobs are on record ({len(done)})")
if dl:
    inv = next(d["id"] for d in dl["documents"] if d.get("kind") == "invoice")
    st, h = call("GET", f"/engine/reports/margin-history?documentId={inv}"); h = result(h)
    vinyl = next((p for p in h.get("products", []) if "Vinyl" in p.get("name", "")), None)
    check(st == 200 and vinyl is not None and vinyl.get("count", 0) >= 5, f"the open lounge job is compared with at least five finished jobs for vinyl ({vinyl and vinyl.get('count')})")
    check(vinyl is not None and vinyl.get("overallMaterialsOnlyPercent") is not None, "and an overall figure from its own history is given")
    st, s = call("GET", f"/engine/reports/margin-suggestions?documentId={inv}"); s = result(s)
    rules = [x.get("rule") for x in s.get("suggestions", [])]
    check(st == 200 and "supplier_price_rose" in rules, f"the rising vinyl price from Floor Supplies is suggested ({rules})")
    check(all(x.get("evidence") for x in s.get("suggestions", [])), "every suggestion carries its evidence")
st, pc = call("GET", f"/engine/reports/price-change?itemId={vp}"); pc = result(pc)
by = {r.get("supplierName"): r for r in pc.get("rows", [])}
check(by.get("Floor Supplies SA", {}).get("direction") == "up" and by.get("Floor Supplies SA", {}).get("receipts", 0) >= 4, f"Floor Supplies' vinyl price is rising over four receipts ({by.get('Floor Supplies SA', {}).get('changePercent')}%)")
check(by.get("Tile & Trim Wholesale", {}).get("direction") == "down", f"Tile & Trim's vinyl price eased ({by.get('Tile & Trim Wholesale', {}).get('changePercent')}%)")
st, ar = call("GET", "/engine/reports/aged-receivables?asOf=2026-12-14"); ar = result(ar); b = ar.get("buckets") or {}
check(st == 200 and sum(1 for k in ("notDue", "d1to30", "d31to60", "d61to90", "over90") if b.get(k)) >= 3, f"what customers owe is spread over at least three ages ({json.dumps(b)})")
if bad: sys.exit("STOP " + "; ".join(bad))
print("DONE history seed")
