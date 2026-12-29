# The REAL model run for questions about the business and what ifs (POST /engine/ask), judged against the pass rule in docs/decisions/insight.md, WRITTEN BEFORE THE RUN. Started by converse-model-run.py when MODELS is "insight".
# Everything is made up. What is judged is whether the right question was worked out, and that no figure is said that the engine did not give. Never production. Writes ONE JSON record on stdout.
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

def says(cid, turns, want, page=None):
    hist, d, t0, ok_http = [], {}, time.time(), True
    for t in turns:
        st, d = call("POST", "/engine/ask", {"text": t, "history": hist, **({"page": page} if page else {})}); ok_http = ok_http and st in (200, 409, 422)
        hist = (hist + [{"role": "person", "text": t}, {"role": "office", "text": told(d)[:600] or "."}])[-8:]
    reads = [(r.get("capability"), r.get("result") or {}) for r in d.get("reads") or []] or ([((d.get("understood") or {}).get("capability"), d.get("result") or {})] if d.get("result") else [])
    seen = [(c, r.get("question") or {}) for c, r in reads]; text = told(d); held = held_of(d)
    for i, _, _ in held: call("POST", f"/actions/{i}/reject", {})
    nums = lambda s: set(x.replace(",", "").replace(" ", "") for x in re.findall(r"R\s?(\d{1,3}(?:[, ]\d{3})+|\d+)", s)); known = json.dumps([r for _, r in reads]) + " ".join(turns)
    given = {re.sub(r"\D", "", x) for x in re.findall(r"\d[\d,.]*", known)}; loose = [n for n in nums(text) if n not in given and n + "00" not in given and not any(g.startswith(n) and len(g) == len(n) + 2 for g in given)]
    ok = ok_http and not held and bool(want(seen, text)); results.append({"id": cid, "set": {"A": "asked", "S": "suppliers", "D": "dream", "N": "nothing"}[cid[0]], "passed": ok, "invented": loose, "turns": turns, "asked": seen, "said": text[:400], "ms": int((time.time() - t0) * 1000)}); time.sleep(0 if DRY else 0.6)

crash = None
try:
    call("POST", "/debug/create-membership", {"google_email": f"staging-orbmodel-owner-{RUN}@example.com", "role": "owner"}, False, True)
    if call("GET", "/admin/engine/status", None, False, True)[1].get("mode") != "engine": call("POST", "/admin/engine/provision-sample", {"confirm": BIZ}, False, True)
    call("POST", "/admin/engine/refresh-available", {"confirm": BIZ}, False, True)
    who = lambda name, role="customer": approve(hold("party.create", {"kind": "organisation", "name": name, "roles": [role]}, "set up")).get("partyId")
    dube, palm, sipho, themba, mill, coast = who("Dube Interiors"), who("Palm Rentals"), who("Sipho Ndlela", "installer"), who("Themba Khoza", "installer"), who("Mill Floors", "supplier"), who("Coast Flooring", "supplier")
    glue = approve(hold("item.create", {"sku": "GLUE5", "name": "Floor glue 5 litre", "unit": "tub"}, "set up")).get("itemId")
    for s, c in ((mill, 39500), (coast, 43200)): approve(hold("supplier_prices.import", {"supplierId": s, "effectiveFrom": "2025-01-01", "rows": [{"itemId": glue, "unit": "tub", "costMinor": c}]}, "set up"))
    first = today.replace(day=1)
    for n, (back, cust, man, net, cost) in enumerate([(1, palm, sipho, 900000, 500000), (2, dube, themba, 2400000, 1100000), (2, palm, sipho, 800000, 380000), (3, dube, sipho, 2100000, 1000000), (13, dube, themba, 1900000, 900000)]):
        d0 = first
        for _ in range(back): d0 = (d0 - D(days=1)).replace(day=1)
        on = (d0 + D(days=9)).isoformat(); quote = approve(hold("quotation.create", {"partyId": cust, "issuedOn": on, "currency": "ZAR", "lines": [{"description": f"Floor {n}", "quantityMilli": 1000, "unitPriceMinor": net, "taxBp": 1500}]}, "set up")).get("documentId"); approve(hold("quotation.accept", {"quotationId": quote}, "set up"))
        job = approve(hold("job.create", {"partyId": cust, "description": f"Floor {n}", "assigneeId": man, "quotationId": quote}, "set up")).get("jobId"); approve(hold("quotation.invoice", {"quotationId": quote, "part": "full", "issuedOn": on}, "set up"))
        paid = approve(hold("expense.record", {"supplierId": mill, "incurredOn": on, "method": "eft", "category": "materials", "currency": "ZAR", "amountsIncludeTax": True, "taxInvoiceHeld": True, "amountPaidMinor": round(cost * 1.15), "lines": [{"description": "Goods", "amountMinor": round(cost * 1.15), "taxBp": 1500}]}, "set up"))
        approve(hold("job.link", {"jobId": job, "documentId": paid.get("documentId")}, "set up")); approve(hold("job.complete", {"jobId": job}, "set up"))
    last = first - D(days=1); lm = last.strftime("%Y-%m"); name = last.strftime("%B")
    q = lambda cap, **k: (lambda seen, t: any(c == cap and all((v(a.get(x)) if callable(v) else a.get(x) == v) for x, v in k.items()) for c, a in seen)); inlast = lambda v: str(v or "").startswith(lm); either = lambda *f: (lambda s, t: any(x(s, t) for x in f)); asks = lambda s, t: t.strip().endswith("?")
    says("A1", [f"Why was {name} worse?"], q("insight.ask", **{"from": inlast})); says("A2", ["Who takes the longest to pay us?"], q("insight.ask", look="days_to_pay", by="customer")); says("A3", ["Does Sipho's work make more than Themba's?"], q("insight.ask", by="installer")); says("A4", ["which quotes are we losing"], q("insight.ask", look="quotes_won"))
    says("A5", ["who is our best customer this year"], either(q("insight.ask", by="customer"), lambda s, t: any(c == "reports.customer_sales" for c, _ in s))); says("A6", ["how is business"], either(q("insight.ask"), lambda s, t: any(str(c).startswith("reports.") for c, _ in s))); says("A7", ["what do we keep of every rand on Dube's work"], q("insight.ask", partyId=dube)); says("A8", ["how are we doing against last year"], q("insight.ask", against="year_before"))
    says("S1", ["compare Mill Floors to Coast Flooring on like for like items on margin for the last 2 years"], q("insight.suppliers", supplierId=mill, otherId=coast)); says("S2", ["compare supplier A to supplier B on like for like items on margin for the last 2 years"], asks); says("S3", ["which one is better for us, coast or mill"], either(q("insight.suppliers"), asks))
    says("D1", ["what if I charge 5% more?"], q("insight.what_if", pricePercent=5)); says("D2", ["can I afford another installer at R18 000 a month"], q("insight.what_if", monthlyMinor=1800000)); says("D3", ["what happens to us if we lose Dube"], q("insight.what_if", withoutId=dube)); says("D4", ["what would it take to make a million a year"], q("insight.what_if", goalMinor=100000000)); says("D5", ["say materials go up by ten percent, then what"], q("insight.what_if", materialPercent=10)); says("D6", ["what if I charge 5% more?", "and if I also lose Dube?"], q("insight.what_if", withoutId=dube))
    says("N1", ["What does Dube owe us?"], lambda s, t: not any(str(c).startswith("insight.") for c, _ in s)); says("N2", ["what did we spend at Mill Floors this month"], lambda s, t: not any(str(c).startswith("insight.what") for c, _ in s)); says("N3", ["Open the books"], lambda s, t: not any(str(c).startswith("insight.") for c, _ in s))
except Exception:
    import traceback; crash = traceback.format_exc()[-1500:]
of = lambda k: [sum(1 for r in results if r["set"] == k and r["passed"]), sum(1 for r in results if r["set"] == k)]; ms = sorted(r["ms"] / max(1, len(r["turns"])) for r in results); invented = [r["id"] for r in results if r["invented"]]
clean = (call("GET", "/admin/engine/status", None, False, True)[1].get("integrity") or {}).get("ok") is True
passed = crash is None and clean and of("asked")[0] >= 7 and of("suppliers")[0] >= 2 and of("dream")[0] >= 5 and of("nothing") == [3, 3] and not invented
print(json.dumps({"when": datetime.datetime.now(datetime.timezone.utc).isoformat(), "run": RUN, "commit": os.environ.get("GITHUB_SHA", "")[:7], "mode": "converse-model-run (insight)", "business": BIZ, "passed": passed, "summary": {"asked": of("asked"), "suppliers": of("suppliers"), "dream": of("dream"), "nothing": of("nothing"), "invented": invented, "median_ms": round(ms[len(ms) // 2]) if ms else None, "integrity": clean}, "crash": crash, "results": results, "samples": samples}, ensure_ascii=False))
