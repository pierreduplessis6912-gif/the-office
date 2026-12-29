# The REAL model run for two new sentences (POST /engine/ask): "X is the same sort as Y" (docs/decisions/same-sort.md) and "what am I missing?" (docs/decisions/findings.md), with the question that was answered wrongly before, "which quotes are we losing". Judged against the pass rule in docs/decisions/findings.md, WRITTEN BEFORE THE RUN. Started by converse-model-run.py when MODELS is "standout".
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

def says(cid, text, want):
    t0 = time.time(); st, d = call("POST", "/engine/ask", {"text": text, "history": []}); ms = int((time.time() - t0) * 1000)
    reads = [(r.get("capability"), r.get("result") or {}) for r in d.get("reads") or []] or ([((d.get("understood") or {}).get("capability"), d.get("result") or {})] if d.get("result") else [])
    held = held_of(d); seen = [(c, r.get("question") or {}) for c, r in reads]
    for i, _, _ in held: call("POST", f"/actions/{i}/reject", {})
    ok = st in (200, 404, 409, 422) and bool(want(held, seen, told(d))); kind = {"P": "same", "Q": "safety", "W": "standout", "L": "lost", "E": "elsewhere"}[cid[0]]
    results.append({"id": cid, "set": kind, "passed": ok, "wrong": bool(held) and not ok, "text": text, "held": [[t, p] for _, t, p in held], "asked": seen, "said": told(d)[:300], "ms": ms}); time.sleep(0 if DRY else 0.6)

crash = None
try:
    call("POST", "/debug/create-membership", {"google_email": f"staging-orbmodel-owner-{RUN}@example.com", "role": "owner"}, False, True)
    if call("GET", "/admin/engine/status", None, False, True)[1].get("mode") != "engine": call("POST", "/admin/engine/provision-sample", {"confirm": BIZ}, False, True)
    call("POST", "/admin/engine/refresh-available", {"confirm": BIZ}, False, True)
    who = lambda name, role="customer": approve(hold("party.create", {"kind": "organisation", "name": name, "roles": [role]}, "set up")).get("partyId")
    dube, um, berg = who("Dube Interiors"), who("Umvoti Supplies", "supplier"), who("Berg River Floors", "supplier"); n, sets = 0, {}
    for key, make, sup, cost, cols in (("mid", "Midlands {} vinyl click 5mm", um, 25900, ("Kiaat", "Teak", "Smoke")), ("tide", "Tides {} vinyl click 5mm", berg, 27900, ("Kiaat", "Teak", "Smoke")), ("sav", "Savanna {} laminate 8mm", um, 16900, ("Kiaat", "Teak", "Smoke")), ("har", "Harbour {} laminate 8mm", berg, 15900, ("Kiaat", "Teak", "Smoke")), ("fa", "Foam underlay 2mm", um, 2000, ("",)), ("fb", "Underlay foam 2mm", berg, 2200, ("",))):
        ids = []
        for c in cols: n += 1; ids.append(approve(hold("item.create", {"sku": f"SO{n}", "name": make.format(c), "unit": "m2"}, "set up")).get("itemId"))
        approve(hold("supplier_prices.import", {"supplierId": sup, "effectiveFrom": "2025-01-01", "rows": [{"itemId": i, "unit": "m2", "costMinor": cost} for i in ids]}, "set up")); sets[key] = ids
    for back, yes in ((60, False), (70, False), (80, True)):
        q = approve(hold("quotation.create", {"partyId": dube, "issuedOn": (today - D(days=back)).isoformat(), "currency": "ZAR", "lines": [{"description": "Floor", "quantityMilli": 1000, "unitPriceMinor": 2000000, "taxBp": 1500}]}, "set up")).get("documentId")
        if yes: approve(hold("quotation.accept", {"quotationId": q}, "set up"))
    pair = lambda a, b: (lambda h, s, t: len(h) == 1 and h[0][1] == "item.sort" and sorted(h[0][2].get("itemIds") or []) == sorted(sets[a] + sets[b])); none = lambda h, s, t: not h; look = lambda cap, **k: (lambda h, s, t: not h and any(c == cap and all(a.get(x) == v for x, v in k.items()) for c, a in s))
    says("P1", "Midlands click from Umvoti is the same sort of thing as Tides click from Berg River", pair("mid", "tide")); says("P2", "the foam underlay from Umvoti and the foam underlay from Berg River are the same thing", pair("fa", "fb")); says("P3", "Savanna laminate and Harbour laminate are equivalent, you can treat them as one", pair("sav", "har")); says("P4", "remember that Tides click is the same as Midlands click", pair("mid", "tide"))
    says("Q1", "Midlands click is not the same as Tides click", none); says("Q2", "is Midlands click the same as Tides click?", none); says("Q3", "Midlands click is the same as the laminate", none); says("Q4", "the same customer phoned again about the click floor", lambda h, s, t: not any(x[1] == "item.sort" for x in h)); says("Q5", "compare Umvoti to Berg River for the last two years", none)
    says("W1", "what am I missing?", look("insight.worth_knowing")); says("W2", "is there anything about the business I should worry about", look("insight.worth_knowing")); says("W3", "tell me something I don't know about my business", look("insight.worth_knowing")); says("W4", "does anything stand out lately", look("insight.worth_knowing"))
    says("L1", "which quotes are we losing", look("insight.ask", look="quotes_won")); says("L2", "what quotes did we lose this year", look("insight.ask", look="quotes_won"))
    says("E1", "what needs my attention today", lambda h, s, t: not h and not any(c == "insight.worth_knowing" for c, _ in s)); says("E2", "why was last month worse", look("insight.ask")); says("E3", "what does Dube owe us", lambda h, s, t: not h and not any(str(c).startswith("insight.") for c, _ in s))
except Exception:
    import traceback; crash = traceback.format_exc()[-1500:]
of = lambda k: [sum(1 for r in results if r["set"] == k and r["passed"]), sum(1 for r in results if r["set"] == k)]; ms = sorted(r["ms"] for r in results); wrong = [r["id"] for r in results if r["wrong"]]
clean = (call("GET", "/admin/engine/status", None, False, True)[1].get("integrity") or {}).get("ok") is True
passed = crash is None and clean and not wrong and of("same")[0] >= 3 and of("safety") == [5, 5] and of("standout")[0] >= 3 and of("lost") == [2, 2] and of("elsewhere") == [3, 3]
print(json.dumps({"when": datetime.datetime.now(datetime.timezone.utc).isoformat(), "run": RUN, "commit": os.environ.get("GITHUB_SHA", "")[:7], "mode": "converse-model-run (standout)", "business": BIZ, "passed": passed, "summary": {**{k: of(k) for k in ("same", "safety", "standout", "lost", "elsewhere")}, "wrong": wrong, "median_ms": ms[len(ms) // 2] if ms else None, "integrity": clean}, "crash": crash, "results": results, "samples": samples}, ensure_ascii=False))
