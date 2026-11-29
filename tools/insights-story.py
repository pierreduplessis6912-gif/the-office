#!/usr/bin/env python3
"""Adds a few months of ordinary trading to a staging business, through the REAL routes as the owner (every step proposed, then approved), so the Insights room has something to show:
two more customers with invoices from August to November (some paid, some late), a supplier with one overdue and one coming bill, expenses each month, and a second job with time logged on it,
materials bought for it AND stock issued to it (so the double-count warning shows). Rehearsal only; safe to run again (it stops if Nkosi Properties exists).
Usage: insights-story.py BASE TOKEN BUSINESS"""
import json, sys, urllib.request, urllib.error

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-insights-story/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ, "Content-Type": "application/json"}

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
    """the first row (anywhere in the answer) whose [key] equals [value]"""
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
    if st != 200 or p.get("status") != "held":
        sys.exit(f"STOP {label}: proposal answered {st} {json.dumps(p)[:300]}")
    st, c = call("POST", f"/actions/{p['actionId']}/confirm", {})
    if st != 200:
        sys.exit(f"STOP {label}: approval answered {st} {json.dumps(c)[:300]}")
    got = find(c, keys) if keys else None
    print(f"ok  {label}  {json.dumps(c)[:160]}  -> {got}")
    return got

def finish(job):
    """the last part of the story: the time and the stock on the lobby job (kept apart so an interrupted run can pick up here)"""
    step("Log 12 hours of fitting", "job.log_time", {"jobId": job, "workedOn": "2026-11-24", "minutes": 720, "rateMinor": 12000, "note": "Prep and fit, two days"})
    step("Log 6 hours of finishing", "job.log_time", {"jobId": job, "workedOn": "2026-11-26", "minutes": 360, "rateMinor": 12000, "note": "Trims and clean-up"})
    items = call("GET", "/engine/items")[1]
    vp = find(named(items, "sku", "VP-4") or {}, ["id"])
    stock = call("GET", "/engine/stock")[1]
    wh = find(named(stock, "name", "Warehouse") or {}, ["id", "locationId"])
    if vp and wh:
        step("Issue 10 m2 of vinyl to the lobby job", "stock.issue", {"itemId": vp, "locationId": wh, "quantityMilli": 10000, "issuedOn": "2026-11-24", "reason": "job", "jobId": job})
    else:
        print("no vinyl stock found, so no stock was issued to the lobby job")
    print("done")

def staff():
    """a person on staff with an hourly rate on their card, and time logged on the lobby job by name alone (the rate comes from the card)"""
    if named(call("GET", "/engine/parties?name=Sipho")[1], "name", "Sipho") is not None:
        print("Sipho already exists, so no staff step was done"); return
    job = named(call("GET", "/engine/jobs?status=any")[1], "reference", "Nkosi lobby")
    if job is None:
        print("no lobby job yet, so no staff step was done"); return
    sipho = step("Staff: Sipho at R95 an hour", "party.create", {"kind": "person", "name": "Sipho", "roles": ["worker"], "contact": {"hourlyRateMinor": "9500"}}, ["id", "partyId"])
    step("Log 4 hours by Sipho, by name only", "job.log_time", {"jobId": job["id"], "workedOn": "2026-11-27", "minutes": 240, "workerId": sipho, "note": "Skirting and thresholds"})

if named(call("GET", "/engine/parties?name=Nkosi")[1], "name", "Nkosi Properties") is not None:
    lobby_job = named(call("GET", "/engine/jobs?status=any")[1], "reference", "Nkosi lobby")
    if lobby_job is not None and (lobby_job.get("labour") or {}).get("minutes", 0) == 0:
        print("the story stopped part way last time: finishing it"); finish(lobby_job["id"]); staff(); sys.exit(0)
    staff(); print("Nkosi Properties already exists, so nothing more was done"); sys.exit(0)

nk = step("Customer: Nkosi Properties", "party.create", {"kind": "organisation", "name": "Nkosi Properties", "roles": ["customer"]}, ["id", "partyId"])
mk = step("Customer: Mokoena Interiors", "party.create", {"kind": "organisation", "name": "Mokoena Interiors", "roles": ["customer"]}, ["id", "partyId"])
tt = step("Supplier: Tile & Trim Wholesale", "party.create", {"kind": "organisation", "name": "Tile & Trim Wholesale", "roles": ["supplier"]}, ["id", "partyId"])

def invoice(party, on, desc, price, due=None, reference=None):
    st, d = call("POST", "/engine/drafts", {"kind": "invoice", "direction": "sell", "partyId": party})
    if st != 200: sys.exit(f"STOP draft: {st} {json.dumps(d)[:200]}")
    payload = {"currency": "ZAR", "issuedOn": on, "lines": [{"description": desc, "quantityMilli": 1000, "unit": "job", "unitPriceMinor": price, "taxBp": 1500}]}
    if due: payload["dueOn"] = due
    if reference: payload["reference"] = reference
    st, s = call("PUT", f"/engine/drafts/{d['id']}", {"expectedVersion": d["version"], "partyId": party, "payload": payload})
    if st != 200: sys.exit(f"STOP draft save: {st} {json.dumps(s)[:300]}")
    return step(f"Invoice {on}: {desc}", "invoice.issue", {"draftId": d["id"], "expectedVersion": s["version"]}, ["documentId", "id"])

invoice(nk, "2026-08-12", "Boardroom carpet tiles", 1600000)
invoice(mk, "2026-09-05", "Showroom blinds", 950000)
invoice(nk, "2026-10-03", "Reception vinyl", 1250000)
invoice(mk, "2026-10-21", "Office blinds, floor 2", 780000)
invoice(nk, "2026-11-09", "Passage flooring", 880000)
lobby = invoice(nk, "2026-11-21", "Lobby floor, supply and fit", 2200000, reference="Nkosi lobby")
step("Nkosi pays the August invoice", "payment.record", {"partyId": nk, "amountMinor": 1840000, "currency": "ZAR", "occurredOn": "2026-09-02", "allocate": "oldest_first"})
step("Mokoena pays the September invoice", "payment.record", {"partyId": mk, "amountMinor": 1092500, "currency": "ZAR", "occurredOn": "2026-10-04", "allocate": "oldest_first"})

def spend(on, category, desc, gross, link=None):
    got = step(f"Expense {on}: {desc}", "expense.record", {"supplierId": tt, "incurredOn": on, "method": "eft", "category": category, "currency": "ZAR", "amountsIncludeTax": True, "lines": [{"description": desc, "amountMinor": gross, "taxBp": 1500}], "amountPaidMinor": gross, "taxInvoiceHeld": True}, ["documentId", "id"])
    return got

spend("2026-08-15", "fuel", "Fuel", 184000)
spend("2026-09-12", "materials", "Underlay and trims", 420000)
spend("2026-09-28", "fuel", "Fuel", 205000)
spend("2026-10-09", "materials", "Carpet tile adhesive", 380000)
spend("2026-10-25", "fuel", "Fuel", 221000)
spend("2026-11-12", "materials", "Blind brackets", 260000)
lobby_mat = spend("2026-11-22", "materials", "Lobby trims and thresholds", 345000)

step("Bill from Tile & Trim, overdue", "supplier_invoice.record", {"supplierId": tt, "invoicedOn": "2026-10-01", "dueOn": "2026-10-31", "currency": "ZAR", "supplierInvoiceNumber": "TT-2291", "category": "materials", "taxInvoiceHeld": True, "lines": [{"description": "Vinyl planks, pallet", "quantityMilli": 1000, "unitPriceMinor": 1450000, "taxBp": 1500}]})
step("Bill from Tile & Trim, due in December", "supplier_invoice.record", {"supplierId": tt, "invoicedOn": "2026-11-20", "dueOn": "2026-12-15", "currency": "ZAR", "supplierInvoiceNumber": "TT-2418", "category": "materials", "taxInvoiceHeld": True, "lines": [{"description": "Skirting, bundles", "quantityMilli": 1000, "unitPriceMinor": 640000, "taxBp": 1500}]})

job = step("Job: Nkosi lobby floor", "job.create", {"partyId": nk, "description": "Lobby floor, Nkosi Properties", "siteAddress": "2 Anchor Street", "scheduledOn": "2026-11-23", "reference": "Nkosi lobby"}, ["jobId", "id"])
step("Link the lobby invoice to the job", "job.link", {"jobId": job, "documentId": lobby})
step("Link the lobby materials to the job", "job.link", {"jobId": job, "documentId": lobby_mat})
finish(job)
staff()
