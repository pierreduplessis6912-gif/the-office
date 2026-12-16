#!/usr/bin/env python3
"""THE JOURNEY WITH A REAL MODEL, through the REAL routes on STAGING (docs/decisions/engine-onboarding.md, O6). Staging only, on a business made EMPTY by the start door (O1), only on Pierre's word.
It is tools/engine-journey.test.js again, but the sentences are read by a real model: welcome (first run), the business details, a customer list and a supplier list (each ONE held proposal), a first quotation, an invoice drafted, issued and paid, the examples
growing with the records, the books balancing, and one orb question scoped to the invoice. Every held action is approved by the run itself (it is the owner's own business made for this proof). It always prints ONE JSON record: each step ok or FAIL, never the business's words.
Usage: environment BASE, BIZ, OWNER_C (the owner's session cookie). Exit 0 only when every step passes."""
import os, json, sys, urllib.request, urllib.error
BASE, COOKIE = os.environ["BASE"].rstrip("/"), os.environ["OWNER_C"]
steps = []

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", "User-Agent": "curl/8.5.0", "Cookie": COOKIE})
    try:
        with urllib.request.urlopen(req, timeout=120) as r: code, raw = r.status, r.read()
    except urllib.error.HTTPError as e: code, raw = e.code, e.read()
    except Exception: code, raw = 0, b""
    try: return code, json.loads(raw or b"{}")
    except Exception: return code, {}

def step(name, ok): steps.append({"step": name, "ok": bool(ok)}); return bool(ok)
result = lambda d: d.get("result") or {}

def hold_and_approve(name, method, path, body):
    c, d = call(method, path, body)
    held = c == 200 and d.get("status") == "held" and isinstance(d.get("actionId"), int)
    if not step(name + " is held", held): return False
    c2, d2 = call("POST", f"/actions/{d['actionId']}/confirm", {})
    return step(name + " is recorded once approved", c2 == 200 and d2.get("status") == "confirmed")

def run():
    c, d = call("GET", "/engine/setup")
    step("a new business is on its first run", c == 200 and result(d).get("firstRun") is True and (result(d).get("next") or {}).get("id") == "profile")
    c, d = call("GET", "/engine/try-it")
    step("day-one examples are offered", c == 200 and len(result(d).get("items") or []) > 0 and all(not i.get("milestone") for i in result(d)["items"]))
    hold_and_approve("the business details", "POST", "/engine/interpret", {"text": "My business is Zulu Interiors, 12 Main Road Empangeni"})
    c, d = call("GET", "/engine/setup")
    step("the welcome is over and customers are next", c == 200 and result(d).get("firstRun") is False and (result(d).get("next") or {}).get("id") == "customers")
    hold_and_approve("a bank account", "POST", "/engine/interpret", {"text": "Add a bank account called FNB Business"})
    c, d = call("GET", "/engine/setup")
    step("the opening balances item is offered once a bank account exists", c == 200 and any(i.get("id") == "opening" and not i.get("done") for i in result(d).get("items") or []))
    hold_and_approve("the opening balances", "POST", "/engine/interpret", {"text": "We start with R42,000 in the bank and R1,500 cash"})
    c, d = call("GET", "/engine/ledger/trial-balance")
    rows = {r.get("code"): r.get("balanceMinor") for r in (result(d).get("rows") or [])}
    step("the opening is in the books: bank R42,000, cash R1,500, equity R43,500", c == 200 and rows.get("1000") == 4200000 and rows.get("1010") == 150000 and rows.get("3000") == -4350000 and result(d).get("balanced") is True)
    c, d = call("GET", "/engine/setup")
    step("the opening balances item is done", c == 200 and any(i.get("id") == "opening" and i.get("done") for i in result(d).get("items") or []))
    c, d = call("POST", "/engine/glossary", {"term": "grippers", "meaning": "the smooth-edge strips at the wall"})
    c2, d2 = call("GET", "/engine/glossary")
    terms = result(d2).get("terms") or []
    step("a word typed on the glossary screen is saved and listed", c == 200 and c2 == 200 and any(t.get("term") == "grippers" for t in terms))
    wid = next((t.get("id") for t in terms if t.get("term") == "grippers"), None)
    c, d = call("POST", "/engine/memory/void", {"memoryId": wid, "reason": "removed from your words"})
    c2, d2 = call("GET", "/engine/glossary")
    step("a removed word leaves the list", c == 200 and not any(t.get("term") == "grippers" for t in (result(d2).get("terms") or [])))
    for role, csv in (("customer", "Name,Phone\nNaidoo Interiors,0821110000\nDube Builders,0832220000\n"), ("supplier", "Name\nTile Co\n")):
        c, d = call("POST", "/engine/import/parties/preview", {"role": role, "csv": csv})
        rows = [r["row"] for r in (result(d).get("rows") or []) if r.get("ok")]
        step(f"the {role} list is previewed", c == 200 and len(rows) == (2 if role == "customer" else 1))
        hold_and_approve(f"the {role} list", "POST", "/engine/proposals", {"capability": "parties.import", "payload": {"role": role, "rows": rows}, "transcript": "journey"})
    c, d = call("GET", "/engine/try-it")
    step("a first customer unlocks the quotation example", c == 200 and any(i["id"] == "quotation.create" for i in result(d).get("items") or []))
    hold_and_approve("a quotation", "POST", "/engine/interpret", {"text": "Quote Naidoo Interiors R10000 plus VAT for the lounge floor"})
    c, d = call("POST", "/engine/interpret", {"text": "Invoice Naidoo Interiors R10000 plus VAT for the lounge floor"})
    step("an invoice is drafted as a working copy", c == 200 and d.get("status") != "held")
    hold_and_approve("the invoice", "POST", "/engine/interpret", {"text": "Issue Naidoo Interiors' invoice"})
    c, d = call("GET", "/engine/try-it")
    step("a first invoice unlocks the payment example", c == 200 and any(i["id"] == "payment.record" for i in result(d).get("items") or []))
    hold_and_approve("the payment", "POST", "/engine/interpret", {"text": "Naidoo Interiors paid R11500"})
    c, d = call("GET", "/engine/receivables?party=Naidoo%20Interiors")
    step("the customer owes nothing after paying", c == 200 and result(d).get("totalMinor") == 0)
    c, d = call("GET", "/engine/ledger/trial-balance")
    step("the books balance", c == 200 and result(d).get("balanced") is True)
    inv = next((x["ref"]["id"] for x in (result(call("GET", "/engine/receivables?party=Naidoo%20Interiors")[1]).get("documents") or []) if x.get("kind") == "invoice"), None)
    c, d = call("POST", "/engine/converse", {"text": "What is the margin on this?", "scope": {"kind": "invoice", "id": inv}})
    step("one orb question on the invoice is answered and records nothing", inv is not None and c == 200 and d.get("status") != "held")

try: run()
except Exception as e: steps.append({"step": "the run itself", "ok": False})
passed = bool(steps) and all(s["ok"] for s in steps)
print(json.dumps({"when": __import__("datetime").datetime.utcnow().isoformat() + "Z", "passed": passed, "steps": steps}))
sys.exit(0 if passed else 1)
