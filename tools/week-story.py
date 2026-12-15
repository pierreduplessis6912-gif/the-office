#!/usr/bin/env python3
"""BLOCK 1 (docs/BLOCKS.md), the hard cases: a credit note against an invoice, a customer payment, a supplier bill and its payment, a bank statement imported and matched, a year close PREVIEWED (never approved). Real routes, as the owner. Rehearsal only. Usage: week-story.py BASE TOKEN BUSINESS"""
import json, sys, time, urllib.request, urllib.error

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


def invoice(party, on, desc, price):
    st, d = call("POST", "/engine/drafts", {"kind": "invoice", "direction": "sell", "partyId": party})
    if st != 200: sys.exit(f"STOP draft: {st} {json.dumps(d)[:200]}")
    payload = {"currency": "ZAR", "issuedOn": on, "lines": [{"description": desc, "quantityMilli": 1000, "unit": "job", "unitPriceMinor": price, "taxBp": 1500}]}
    st, s = call("PUT", f"/engine/drafts/{d['id']}", {"expectedVersion": d["version"], "partyId": party, "payload": payload})
    if st != 200: sys.exit(f"STOP draft save: {st} {json.dumps(s)[:300]}")
    return step(f"Invoice {on}: {desc}", "invoice.issue", {"draftId": d["id"], "expectedVersion": s["version"]}, ["documentId", "id"])

def pairs(o, out=None):
    """every object anywhere in the answer that names a bank line and the ledger entries that settle it"""
    out = [] if out is None else out
    if isinstance(o, dict):
        if isinstance(o.get("bankLineId"), int) and isinstance(o.get("journalLineIds"), list) and o["journalLineIds"]:
            out.append({"bankLineId": o["bankLineId"], "journalLineIds": o["journalLineIds"]})
        for k, v in o.items():
            if k in ("ambiguous", "weak"): continue   # never confirm a match the books are unsure of: an ambiguous line shares its ledger entry with another bank line, and the engine rightly refuses a list that uses one entry twice (the 2026-12 'ledger entry used twice' warning was this script's, not the engine's)
            pairs(v, out)
    elif isinstance(o, list):
        for v in o: pairs(v, out)
    return out

RUN = time.strftime("%m%d%H%M")  # a second run on the same business must not collide with the first
zu = step("Customer: Zulu Interiors", "party.create", {"kind": "organisation", "name": f"Zulu Interiors {RUN}", "roles": ["customer"]}, ["id", "partyId"])
ca = step("Supplier: Cape Adhesives", "party.create", {"kind": "organisation", "name": f"Cape Adhesives {RUN}", "roles": ["supplier"]}, ["id", "partyId"])
inv = invoice(zu, "2026-11-24", "Showroom floor, supply and fit", 2000000)
step("Credit note: half the floor was not fitted", "credit_note.issue", {"invoiceId": inv, "reason": "Half of the floor was not fitted", "issuedOn": "2026-11-26", "lines": [{"invoiceLineNo": 1, "quantityMilli": 500, "unitPriceMinor": 2000000}]})
step("Zulu Interiors pays what is left", "payment.record", {"partyId": zu, "amountMinor": 1150000, "currency": "ZAR", "occurredOn": "2026-11-28", "allocate": "oldest_first"})
step("Bill from Cape Adhesives", "supplier_invoice.record", {"supplierId": ca, "invoicedOn": "2026-11-25", "dueOn": "2026-12-05", "currency": "ZAR", "supplierInvoiceNumber": f"CA-{RUN}", "category": "materials", "taxInvoiceHeld": True, "lines": [{"description": "Adhesive, 20 tins", "quantityMilli": 1000, "unitPriceMinor": 500000, "taxBp": 1500}]})
step("Pay Cape Adhesives", "supplier_payment.record", {"supplierId": ca, "amountMinor": 575000, "currency": "ZAR", "paidOn": "2026-11-29", "method": "eft", "allocate": "oldest_first"})

st, accts = call("GET", "/engine/ledger/bank-accounts")
acct = find(accts, ["id", "bankAccountId"])
if acct is None: sys.exit(f"STOP no bank account: {st} {json.dumps(accts)[:200]}")
step("Bank statement: the two transfers", "bank_statement.import", {"bankAccountId": acct, "periodFrom": "2026-11-28", "periodTo": "2026-11-29", "openingMinor": 0, "closingMinor": 575000, "sourceName": "week-story",
    "lines": [{"date": "2026-11-28", "description": f"ZULU INTERIORS EFT {RUN}", "amountMinor": 1150000}, {"date": "2026-11-29", "description": f"CAPE ADHESIVES EFT {RUN}", "amountMinor": -575000}]})
st, sug = call("GET", f"/engine/ledger/bank-suggestions?bankAccountId={acct}")
found = pairs(sug)
print(f"info  the books suggested {len(found)} bank match(es)")
if found: step("Confirm the suggested bank matches", "bank_match.confirm", {"matches": found[:20]})
st, rec = call("GET", f"/engine/ledger/bank-reconciliation?asOf=2026-11-30&bankAccountId={acct}")
print(f"info  bank reconciliation answered {st}: {json.dumps(rec)[:300]}")

# year close: only ever PREVIEWED. The proposal is checked by the engine; it is then rejected, never approved.
st, p = call("POST", "/engine/proposals", {"capability": "year.close", "payload": {"yearEnd": "2026-02-28", "reason": "week-story preview"}, "transcript": "Close the year (preview only)"})
print(f"info  year close preview: {st} {json.dumps(p)[:300]}")
if st == 200 and p.get("status") == "held":
    st, r = call("POST", f"/actions/{p['actionId']}/reject", {})
    print(f"info  preview rejected: {st}")
print("WEEK STORY: done")
