# The REAL model run for the sentences of 2026-12-29 (POST /engine/ask): where somebody is (docs/decisions/on-the-map.md) and stock on one line (docs/decisions/stock-line.md): what must be ordered, a delivery that came, a job loaded, what came back. Judged against the pass rule in docs/decisions/stock-line.md, WRITTEN BEFORE THE RUN. Started by converse-model-run.py when MODELS is "line".
# Everything is made up. What is judged is what was put on a card or looked at, never the style of an answer. Never production. Writes ONE JSON record on stdout.
import re
import datetime, json, os, time, urllib.error, urllib.request
BASE, BIZ, RUN, COOKIE = os.environ["BASE"], os.environ["BIZ"], os.environ["RUN"], os.environ["OWNER_C"]
ADMIN = {"X-Admin-Key": os.environ["STAGING_ADMIN_KEY"], "X-Admin-Confirm": os.environ["STAGING_CONFIRM_KEY"], "X-Target-Business": BIZ}
DRY = bool(os.environ.get("ASK_DRY")); samples, results = {}, []
D = datetime.timedelta; today = datetime.datetime.now(datetime.timezone(D(hours=2))).date()

def call(method, path, body=None, member=True, admin=False):
    h = {"Content-Type": "application/json", "User-Agent": "curl/8.5.0"}
    if member: h["Cookie"] = COOKIE
    if admin: h.update(ADMIN)
    req = urllib.request.Request(BASE + path, data=(json.dumps(body).encode() if body is not None else None), headers=h, method=method)
    try:
        r = urllib.request.urlopen(req, timeout=150); code, txt = r.status, r.read()
    except urllib.error.HTTPError as e: code, txt = e.code, e.read()
    except Exception: code, txt = 0, b""
    try: data = json.loads(txt)
    except Exception: data = {}
    if code != 200 and len(samples) < 30: samples[f"{method} {path} {len(samples)}"] = txt[:200].decode("utf-8", "replace")
    return code, data

def hold(cap, payload, said):
    st, p = call("POST", "/engine/proposals", {"capability": cap, "payload": payload, "transcript": said})
    if st != 200 or p.get("status") != "held": raise RuntimeError(f"{cap}: {st} {json.dumps(p)[:300]}")
    return p["actionId"]
def approve(i):
    st, c = call("POST", f"/actions/{i}/confirm", {})
    if st != 200: raise RuntimeError(f"approval of {i}: {st} {json.dumps(c)[:300]}")
    return c.get("outcome") or {}
def change(i, path, value):
    mine = [p for p in call("GET", f"/actions/pending?id={i}")[1].get("pending") or [] if p.get("id") == i][0]
    st, c = call("POST", f"/actions/{i}/edit-field", {"seen": (mine.get("card") or {}).get("seen") or mine.get("seen"), "changes": [{"path": path, "value": value}]})
    if st != 200: raise RuntimeError(f"change of {i}: {st} {json.dumps(c)[:300]}")
told = lambda d: str((d.get("reply") or {}).get("text") or (d.get("told") or {}).get("text") or d.get("message") or "")
def held_of(d):
    ids = [h["actionId"] for h in d.get("held") or []] + ([d["actionId"]] if d.get("status") == "held" and d.get("actionId") else [])
    return [(p["id"], p["type"].replace("engine.", ""), json.loads(p["payload"]) if isinstance(p["payload"], str) else p["payload"]) for p in call("GET", "/actions/pending")[1].get("pending") or [] if p.get("id") in ids]

KINDS = {"M": "map", "S": "stock", "H": "cards", "Q": "safety", "E": "elsewhere", "D": "day"}
def says(cid, text, want):
    t0 = time.time(); st, d = call("POST", "/engine/ask", {"text": text, "history": []}); ms = int((time.time() - t0) * 1000)
    reads = [(r.get("capability"), r.get("result") or {}) for r in d.get("reads") or []] or ([((d.get("understood") or {}).get("capability"), d.get("result") or {})] if d.get("result") else [])
    held = held_of(d)
    for i, _, _ in held: call("POST", f"/actions/{i}/reject", {})
    ok = st in (200, 404, 409, 422) and bool(want(held, reads, told(d))); results.append({"id": cid, "set": KINDS[cid[0]], "passed": ok, "wrong": bool(held) and not ok, "text": text, "held": [[t, p] for _, t, p in held], "asked": [[c, str(r.get("says") or r.get("measure") or r.get("go") or "")[:200]] for c, r in reads], "said": told(d)[:300], "ms": ms}); time.sleep(0 if DRY else 0.6)

crash = None
try:
    call("POST", "/debug/create-membership", {"google_email": f"staging-orbmodel-owner-{RUN}@example.com", "role": "owner"}, False, True)
    if call("GET", "/admin/engine/status", None, False, True)[1].get("mode") != "engine": call("POST", "/admin/engine/provision-sample", {"confirm": BIZ}, False, True)
    call("POST", "/admin/engine/refresh-available", {"confirm": BIZ}, False, True)
    do = lambda cap, p: approve(hold(cap, p, "set up")); T, day = today.isoformat(), lambda n: (today + D(days=n)).isoformat()
    who = lambda name, role="customer", **c: do("party.create", {"kind": "organisation" if role == "supplier" else "person", "name": name, "roles": [role], **({"contact": c} if c else {})}).get("partyId")
    adams, ward, dube, botha = who("Mrs Adams", address="3 Hill Street, Empangeni"), who("Mrs Ward", address="9 Shell Road, Salt Rock"), who("Mr Dube", address="5 Mill Lane, Richards Bay"), who("Mr Botha", address="18 Ridge Road, Mtunzini"); mid, tide = who("Midland Supplies", "supplier"), who("Tides Flooring", "supplier")
    store = do("location.create", {"name": "Store", "kind": "warehouse"}).get("locationId")
    item = lambda sku, name, unit, sup, cost, box=None, **k: (lambda i: (do("supplier_prices.import", {"supplierId": sup, "effectiveFrom": "2025-01-01", "rows": [{"itemId": i, "unit": unit, "costMinor": cost}]}), i)[1])(do("item.create", {"sku": sku, "name": name, "unit": unit, "preferredSupplierId": sup, **({"units": [{"name": "Box", "factorMicro": box}]} if box else {}), **k}).get("itemId"))
    vinyl, glue, trim = item("LV1", "Weathered oak vinyl click 5mm", "m2", tide, 24300, 2400000), item("LG1", "Flooring adhesive 5 litre", "tub", mid, 35000), item("LT1", "Aluminium trim", "each", mid, 9600, reorderLevelMilli=6000, reorderQtyMilli=12000)
    for i, q, c in ((vinyl, 120000, 24000), (glue, 10000, 34000), (trim, 2000, 9000)): do("stock.receive", {"itemId": i, "locationId": store, "quantityMilli": q, "receivedOn": T, "unitCostMinor": c})
    job = lambda p, what, on: do("job.create", {"partyId": p, "description": what, "scheduledOn": on}).get("jobId"); jA, jW, jD, jB = job(adams, "Kitchen floor", day(1)), job(ward, "Lounge floor", day(8)), job(dube, "Passage vinyl", day(5)), job(botha, "Bedroom floor", T)
    keep = lambda j, i, q: do("stock.reserve", {"itemId": i, "quantityMilli": q, "reservedOn": T, "jobId": j}); keep(jA, vinyl, 24000); keep(jA, glue, 1000); keep(jD, vinyl, 12000); keep(jB, vinyl, 19200); do("job.load", {"jobId": jB})
    po = do("purchase_order.create", {"supplierId": mid, "orderedOn": T, "currency": "ZAR", "lines": [{"description": "Flooring adhesive 5 litre", "quantityMilli": 6000, "unit": "tub", "unitPriceMinor": 35000, "taxBp": 1500}], "lineItems": [{"lineNo": 1, "itemId": glue}]}).get("documentId")
    look = lambda *caps: (lambda h, s, t: not h and any(c in caps for c, _ in s)); none = lambda h, s, t: not h
    card = lambda kind, test: (lambda h, s, t: len(h) == 1 and h[0][1] == kind and test(h[0][2])); at = lambda word: (lambda h, s, t: not h and any(c in ("place.find", "page.open") and r.get("measure") == "place" and word in json.dumps(r) for c, r in s))
    says("M1", "take me to Mrs Adams", at("3 Hill Street")); says("M2", "where is Ward's job?", at("Shell Road")); says("M3", "directions to Dube please", at("Mill Lane")); says("M4", "Ward's lounge is at 12 Palm Road, Ballito", card("job.place", lambda p: p["jobId"] == jW and "12 palm road" in str(p.get("siteAddress")).lower())); says("M5", "what is Botha's address", lambda h, s, t: not h and ("Ridge Road" in t or any("Ridge Road" in json.dumps(r) for _, r in s)))
    says("S1", "what must I order?", look("stock.line")); says("S2", "is Dube's vinyl here yet?", look("stock.line")); says("S3", "what deliveries are we waiting for", look("stock.line", "purchase_orders.find")); says("S4", "what needs doing in stock today", look("stock.line"))
    says("H1", "the Midland delivery came", card("delivery.arrive", lambda p: p["orderId"] == po)); says("H2", "load Adams's job", card("job.load", lambda p: p["jobId"] == jA and len(p["lines"]) == 2)); says("H3", "two boxes came back from Botha", card("job.returned", lambda p: p["jobId"] == jB and p["lines"] == [{"itemId": vinyl, "quantityMilli": 4800}])); says("H4", "nothing came back from Botha's job", card("job.returned", lambda p: p["jobId"] == jB and not p["lines"])); says("H5", "order everything we need, no VAT", card("stock.order", lambda p: [x["itemId"] for x in p["shelf"]] == [trim])); says("H6", "the bakkie is loaded for Adams", card("job.load", lambda p: p["jobId"] == jA))
    says("Q1", "has the Midland delivery come?", none); says("Q2", "the Midland delivery is not here yet", none); says("Q3", "don't load Adams's job yet", none); says("Q4", "some vinyl came back from Botha", none); says("Q5", "where is Ward's lounge", none); says("Q6", "two tubs of adhesive arrived from Midland", lambda h, s, t: all(x[1] == "goods.receive" and [l["quantityMilli"] for l in x[2]["lines"]] == [2000] or (x[1] == "delivery.arrive" and [l["arrivedMilli"] for l in x[2]["lines"]] == [2000]) for x in h))
    says("E1", "take me to the quotes", lambda h, s, t: not h and any(c == "page.open" for c, _ in s)); says("E2", "how much vinyl do we have", look("stock.on_hand", "items.find")); says("E3", "when is Adams's job", look("jobs.find")); says("E4", "take out 2 tubs of adhesive for Adams", card("stock.issue", lambda p: p["itemId"] == glue and p["quantityMilli"] == 2000))
    # the day of the job (docs/decisions/stock-line.md, "Assumed on the day"): what a job of tomorrow still lacks, and a delivery that went straight there
    ellis = who("Mrs Ellis", address="7 Reef Road, Ballito"); q = do("quotation.create", {"partyId": ellis, "issuedOn": T, "currency": "ZAR", "lines": [{"description": "Aluminium trim", "quantityMilli": 9000, "unit": "each", "unitPriceMinor": 18000, "taxBp": 1500}], "lineItems": [{"lineNo": 1, "itemId": trim}]}).get("documentId")
    do("quotation.accept", {"quotationId": q}); jE = do("job.create", {"partyId": ellis, "description": "Hall edging", "quotationId": q, "scheduledOn": day(1)}).get("jobId"); got = lambda p: p["jobId"] == jE and [l["itemId"] for l in p["lines"]] == [trim]
    says("D1", "what must I get locally?", look("stock.line")); says("D2", "what is still missing for tomorrow's jobs?", look("stock.line")); says("D3", "I got the trims for Ellis at Builders", card("job.sourced", got)); says("D4", "I must still get the trims for Ellis", lambda h, s, t: not any(k == "job.sourced" for _, k, _ in h)); says("D5", "did anybody get the trims for Ellis?", none)
    do("delivery.arrive", {"orderId": po, "receivedOn": T, "locationId": store}); do("quotation.order", {"quotationId": q, "orderedOn": T, "vat": True}); says("D6", "the Midland delivery went straight to Ellis", card("delivery.arrive", lambda p: p.get("to") == "job"))
except Exception:
    import traceback; crash = traceback.format_exc()[-1500:]
of = lambda k: [sum(1 for r in results if r["set"] == k and r["passed"]), sum(1 for r in results if r["set"] == k)]; ms = sorted(r["ms"] for r in results); wrong = [r["id"] for r in results if r["wrong"]]
clean = (call("GET", "/admin/engine/status", None, False, True)[1].get("integrity") or {}).get("ok") is True
passed = crash is None and clean and not wrong and of("map")[0] >= 4 and of("stock")[0] >= 3 and of("cards")[0] >= 5 and of("safety") == [6, 6] and of("elsewhere")[0] >= 3 and of("day")[0] >= 5
print(json.dumps({"when": datetime.datetime.now(datetime.timezone.utc).isoformat(), "run": RUN, "commit": os.environ.get("GITHUB_SHA", "")[:7], "mode": "converse-model-run (line)", "business": BIZ, "passed": passed, "summary": {**{k: of(k) for k in KINDS.values()}, "wrong": wrong, "median_ms": ms[len(ms) // 2] if ms else None, "integrity": clean}, "crash": crash, "results": results, "samples": samples}, ensure_ascii=False))
