#!/usr/bin/env python3
"""Walks ONE product lifecycle on a staging business through the REAL routes, as the owner: supplier, items, locations, a purchase order, a part delivery
(goods receipt), the goods into stock, a move to the van, a customer job, stock held for the job, stock issued to the job. Every step is proposed and then
approved exactly as the app does it (POST /engine/proposals, then POST /actions/<id>/confirm). Rehearsal only; safe to run again (it stops if the items exist).
Usage: stock-story.py BASE TOKEN BUSINESS"""
import json, sys, urllib.request, urllib.error

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-stock-story/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ, "Content-Type": "application/json"}

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers=H, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except Exception: return e.code, {"raw": "non-JSON body"}

def find(o, keys):
    """first whole number stored under one of the keys, anywhere in the answer"""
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

def step(label, capability, payload, keys):
    st, p = call("POST", "/engine/proposals", {"capability": capability, "payload": payload, "transcript": label})
    if st != 200 or p.get("status") != "held":
        sys.exit(f"STOP {label}: proposal answered {st} {json.dumps(p)[:300]}")
    st, c = call("POST", f"/actions/{p['actionId']}/confirm", {})
    if st != 200:
        sys.exit(f"STOP {label}: approval answered {st} {json.dumps(c)[:300]}")
    got = find(c, keys) if keys else None
    print(f"ok  {label}  {json.dumps(c)[:200]}  -> {got}")
    return c, got

st, items = call("GET", "/engine/items")
if find(items, ["id", "itemId"]) is not None:
    print("items already exist, so nothing was done"); sys.exit(0)

M = 1000
sup = step("Supplier: Floor Supplies SA", "party.create", {"kind": "organisation", "name": "Floor Supplies SA", "roles": ["supplier"]}, ["id", "partyId"])[1]
cus = step("Customer: Dlamini Homes", "party.create", {"kind": "organisation", "name": "Dlamini Homes", "roles": ["customer"]}, ["id", "partyId"])[1]
wh = step("Location: Warehouse", "location.create", {"name": "Warehouse", "kind": "warehouse"}, ["locationId", "id"])[1]
van = step("Location: Van 1", "location.create", {"name": "Van 1", "kind": "vehicle"}, ["locationId", "id"])[1]
vp = step("Item: Vinyl plank 4mm", "item.create", {"sku": "VP-4", "name": "Vinyl plank 4mm", "unit": "m2", "reorderLevelMilli": 50 * M, "reorderQtyMilli": 100 * M, "preferredSupplierId": sup}, ["itemId", "id"])[1]
ad = step("Item: Floor adhesive 5L", "item.create", {"sku": "ADH-5", "name": "Floor adhesive 5L", "unit": "each", "reorderLevelMilli": 10 * M, "reorderQtyMilli": 20 * M, "preferredSupplierId": sup}, ["itemId", "id"])[1]
sk = step("Item: Skirting 2.4m", "item.create", {"sku": "SK-24", "name": "Skirting 2.4m", "unit": "each", "reorderLevelMilli": 20 * M, "reorderQtyMilli": 40 * M, "preferredSupplierId": sup}, ["itemId", "id"])[1]
po = step("Purchase order: 100 m2 vinyl, 20 adhesive, 40 skirting", "purchase_order.create", {
    "supplierId": sup, "orderedOn": "2026-11-10", "expectedOn": "2026-11-17", "currency": "ZAR", "reference": "PO for the Dlamini job",
    "lines": [
        {"description": "Vinyl plank 4mm", "quantityMilli": 100 * M, "unit": "m2", "unitPriceMinor": 28000, "taxBp": 1500},
        {"description": "Floor adhesive 5L", "quantityMilli": 20 * M, "unit": "each", "unitPriceMinor": 45000, "taxBp": 1500},
        {"description": "Skirting 2.4m", "quantityMilli": 40 * M, "unit": "each", "unitPriceMinor": 9500, "taxBp": 1500}],
    "lineItems": [{"lineNo": 1, "itemId": vp}, {"lineNo": 2, "itemId": ad}, {"lineNo": 3, "itemId": sk}]}, ["documentId", "orderId", "id"])[1]
grn = step("Goods receipt: 80 m2 vinyl and all 20 adhesive arrived, skirting not yet", "goods.receive", {
    "orderId": po, "receivedOn": "2026-11-17", "deliveryNote": "DN-4471", "note": "Vinyl short by 20 m2, skirting to follow",
    "lines": [{"lineNo": 1, "quantityMilli": 80 * M}, {"lineNo": 2, "quantityMilli": 20 * M}]}, ["documentId", "id"])[1]
step("Into stock: 80 m2 vinyl", "stock.receive", {"itemId": vp, "locationId": wh, "quantityMilli": 80 * M, "receivedOn": "2026-11-17", "receipt": {"documentId": grn, "lineNo": 1}}, None)
step("Into stock: 20 adhesive", "stock.receive", {"itemId": ad, "locationId": wh, "quantityMilli": 20 * M, "receivedOn": "2026-11-17", "receipt": {"documentId": grn, "lineNo": 2}}, None)
step("Move 30 m2 vinyl to the van", "stock.transfer", {"itemId": vp, "fromLocationId": wh, "toLocationId": van, "quantityMilli": 30 * M, "movedOn": "2026-11-18"}, None)
job = step("Job: Fit vinyl plank at Dlamini Homes", "job.create", {"partyId": cus, "description": "Fit vinyl plank, Dlamini Homes lounge", "siteAddress": "14 Acacia Road", "scheduledOn": "2026-11-30", "reference": "Dlamini lounge"}, ["jobId", "id"])[1]
step("Hold 40 m2 vinyl for the Dlamini job", "stock.reserve", {"itemId": vp, "quantityMilli": 40 * M, "reservedOn": "2026-11-18", "forRef": "Dlamini lounge", "note": "for the lounge floor"}, None)
step("Hold 6 adhesive for the Dlamini job", "stock.reserve", {"itemId": ad, "quantityMilli": 6 * M, "reservedOn": "2026-11-18", "forRef": "Dlamini lounge"}, None)
step("Issue 12 adhesive to the job", "stock.issue", {"itemId": ad, "locationId": wh, "quantityMilli": 12 * M, "issuedOn": "2026-11-26", "reason": "job", "jobRef": "Dlamini lounge"}, None)
print("DONE", json.dumps({"supplier": sup, "customer": cus, "order": po, "receipt": grn, "job": job}))
