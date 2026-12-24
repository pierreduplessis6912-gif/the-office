# A TEST CUSTOMER with something of everything, in the staging business the phone app opens ("staging-preview", made-up data only). Asked for by Pierre (2026-12-24) to try the payment reminder on his own phone. Started by converse-model-run.py when its models are
# "test-customer" (staging mode converse-model-run). Everything goes through the real routes and is approved by that business's own staging owner. Safe to repeat: it stops if the customer is there. NO PHONE NUMBER HERE: this repository is public, so the number is typed in the
# app (the customer's page, Change details). Never production. Writes ONE JSON record on stdout.
import base64, datetime, hashlib, hmac, json, os, time, urllib.error, urllib.request
BASE, BIZ, NAME = os.environ["BASE"], os.environ.get("SEED_BIZ", "staging-preview"), "Pierre's Plumbing"
b64 = lambda x: base64.urlsafe_b64encode(x).rstrip(b"=").decode()

def session():   # the same staging-only sign-in the workflow makes for this business (mode live-apk), for ten minutes
    p = b64(json.dumps({"email": "staging-preview-owner@example.com", "exp": int(time.time() * 1000) + 600_000, "b": BIZ}, separators=(",", ":")).encode())
    return p + "." + b64(hmac.new(os.environ.get("STAGING_SESSION_SECRET", "local").encode(), p.encode(), hashlib.sha256).digest())

HEAD = {"Content-Type": "application/json", "User-Agent": "curl/8.5.0", "Authorization": "Bearer " + session()}
done = []

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(), headers=HEAD, method=method)
    try:
        with urllib.request.urlopen(req, timeout=90) as r: return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except Exception: return e.code, {}

def find(o, keys):
    if isinstance(o, dict):
        for k in keys:
            if isinstance(o.get(k), int) and not isinstance(o.get(k), bool): return o[k]
        o = list(o.values())
    if isinstance(o, list):
        for v in o:
            f = find(v, keys)
            if f is not None: return f
    return None

def step(what, cap, payload, keys=("id",)):
    st, p = call("POST", "/engine/proposals", {"capability": cap, "payload": payload, "transcript": "(test customer) " + what})
    if st != 200 or p.get("status") != "held": raise RuntimeError(f"{what}: {st} {json.dumps(p)[:300]}")
    st, c = call("POST", f"/actions/{p['actionId']}/confirm", {})
    if st != 200: raise RuntimeError(f"{what}, approval: {st} {json.dumps(c)[:300]}")
    done.append(what); return find(c, keys)

today = datetime.date.fromisoformat(os.environ["SEED_TODAY"]) if os.environ.get("SEED_TODAY") else (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=2)).date()   # SEED_TODAY: the local copy runs on a fixed day
day = lambda n: (today + datetime.timedelta(days=n)).isoformat()
line = lambda d, q, u, p: {"description": d, "quantityMilli": int(q * 1000), "unit": u, "unitPriceMinor": p, "taxBp": 1500}
gross = lambda lines: sum(round(x["quantityMilli"] * x["unitPriceMinor"] / 1000) + round(round(x["quantityMilli"] * x["unitPriceMinor"] / 1000) * 0.15) for x in lines)

def invoice(who, what, on, due, lines):
    st, d = call("POST", "/engine/drafts", {"kind": "invoice", "direction": "sell", "partyId": who})
    if st != 200: raise RuntimeError(f"{what}, draft: {st} {json.dumps(d)[:300]}")
    st, s = call("PUT", f"/engine/drafts/{d['id']}", {"expectedVersion": d["version"], "partyId": who, "payload": {"currency": "ZAR", "issuedOn": on, "reference": what, "terms": {"dueOn": due}, "lines": lines}})
    if st != 200: raise RuntimeError(f"{what}, draft: {st} {json.dumps(s)[:300]}")
    return step(f"Invoice: {what}", "invoice.issue", {"draftId": d["id"], "expectedVersion": s["version"]}, ("documentId",))

def main():
    # the sample business had no name of its own, so its invoices and messages said nothing about who they were from
    _, prof = call("GET", "/engine/business"); p0 = (prof.get("result") or {}); p0 = p0.get("profile") or p0
    if not (p0.get("legalName") or p0.get("tradingName")): step("The sample business's own name", "business.profile.set", {"legalName": "Sample Floors and Blinds (Pty) Ltd", "tradingName": "Sample Floors and Blinds", "address": "1 Example Street, Richards Bay, 3900", "vatRegistered": True, "vatNumber": "4000000000"})
    st, who = call("GET", "/engine/find?kind=people&text=pierre&limit=20")
    there = [x for x in ((who.get("result") or {}).get("records") or []) if "plumb" in x["title"].lower()]
    if there: return {"already": True, "partyId": there[0]["ref"]["id"]}
    p = step("Customer: " + NAME, "party.create", {"kind": "organisation", "name": NAME, "roles": ["customer"], "contact": {"address": "14 Marina Drive, Richards Bay"}}, ("partyId", "id"))
    job = lambda what, on: step(f"Job: {what}", "job.create", {"partyId": p, "description": what, "siteAddress": "14 Marina Drive, Richards Bay", **({"scheduledOn": on} if on else {})}, ("jobId", "id"))
    # one of each kind of invoice: long overdue, part paid and late, not due yet, paid, and one with a credit note
    a = [line("Vinyl plank, supplied", 32, "m2", 38500), line("Fitting labour", 32, "m2", 9500), line("Skirting", 28, "m", 6500)]
    b = [line("Laminate, supplied", 45, "m2", 32000), line("Underlay", 45, "m2", 4500), line("Fitting labour", 45, "m2", 9000)]
    c = [line("Roller blinds, block-out", 4, "each", 145000)]
    e = [line("Repair two boards and re-seal", 1, "job", 185000)]
    f = [line("Carpet tiles, storeroom", 18, "m2", 27500), line("Adhesive", 2, "tub", 35000)]
    showroom, office = job("Vinyl floor in the showroom", day(-80)), job("Laminate in the front office", day(-55))
    ia, ib = invoice(p, "Showroom floor", day(-76), day(-46), a), invoice(p, "Front office floor", day(-50), day(-20), b)
    ic, ie, if_ = invoice(p, "Office blinds", day(-9), day(21), c), invoice(p, "Floor repair", day(-120), day(-90), e), invoice(p, "Storeroom carpet tiles", day(-35), day(-5), f)
    for j, i, n in ((showroom, ia, "showroom"), (office, ib, "front office")):
        step(f"The {n} invoice is tied to its job", "job.link", {"jobId": j, "documentId": i}); step(f"The {n} job is done", "job.complete", {"jobId": j})
    pay = lambda what, amount, on, doc: step(f"Payment: {what}", "payment.record", {"partyId": p, "amountMinor": amount, "currency": "ZAR", "occurredOn": on, "method": "eft", "allocations": [{"documentId": doc, "amountMinor": amount}]})
    pay("half of the front office", 1_000_000, day(-22), ib); pay("the floor repair, in full", gross(e), day(-100), ie)
    step("Credit note: carpet tiles sent back", "credit_note.issue", {"invoiceId": if_, "reason": "Three square metres were not needed", "issuedOn": day(-30), "lines": [{"invoiceLineNo": 1, "quantityMilli": 3000, "unitPriceMinor": 27500}]})
    # work to come, and work with something wrong
    job("Fit the office blinds", day(5)); kitchen = job("Vinyl in the staff kitchen", day(-3)); job("Measure the upstairs passage", None)
    step("Snag: edge strip lifting", "job.snag_raise", {"jobId": kitchen, "note": "The edge strip at the back door is lifting"})
    step("Quote: upstairs passage", "quotation.create", {"partyId": p, "issuedOn": day(-4), "currency": "ZAR", "lines": [line("Vinyl plank, supplied", 22, "m2", 38500), line("Fitting labour", 22, "m2", 9500), line("Stair nosing", 6, "each", 24000)]})
    step("Quote: reception counter", "quotation.create", {"partyId": p, "issuedOn": day(-40), "currency": "ZAR", "lines": [line("Laminate cladding", 9, "m2", 41000)]})
    step("Service case: blind sticking", "case.open", {"partyId": p, "description": "One of the old blinds sticks halfway"})
    for path, body, what in (("/engine/memory", {"text": f"{NAME} pays faster after a WhatsApp than after an email", "kind": "note"}, "Note"), ("/engine/reminders", {"items": [{"text": "Call Pierre about the upstairs passage", "dueOn": day(1), "about": {"kind": "party", "id": p}}]}, "Reminder")):
        st, r = call("POST", path, body); done.append(what if st == 200 else f"{what} NOT added: {st} {json.dumps(r)[:160]}")
    owes = gross(a) + gross(b) - 1_000_000 + gross(c) + gross(f) - round(3 * 27500 * 1.15)
    st, r = call("GET", f"/engine/find?party={p}&limit=50"); seen = (r.get("result") or {}).get("records") or []
    st, aged = call("GET", "/engine/reports/aged-receivables"); row = next((x for x in ((aged.get("result") or {}).get("rows") or []) if x["partyId"] == p), None)
    return {"already": False, "partyId": p, "records_found": len(seen), "owes_expected_minor": owes, "owes_minor": row and row["totalMinor"], "late_days": row and max(x["daysLate"] for x in row["items"])}

crash = None; out = {}
try: out = main()
except Exception as x: crash = str(x)[:600]
print(json.dumps({"what": "test-customer-seed", "business": BIZ, "commit": os.environ.get("GITHUB_SHA", "")[:7], "passed": crash is None and (out.get("already") is True or (out.get("owes_minor") or 0) > 0) and not any("NOT added" in d for d in done), "crash": crash, **out, "done": done}, indent=1))
