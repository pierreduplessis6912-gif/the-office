# TWO YEARS OF MADE-UP WORK in the staging business the phone app opens ("staging-preview", made-up data only), so that "How is business" (docs/decisions/insight.md) has something to say there: four customers, two installers and two suppliers with invented names, finished and paid jobs with their materials and time, quotes that were lost, and three products both suppliers have, one of whom put prices up.
# Started by converse-model-run.py when its models input is exactly "years". Everything goes through the real routes and is approved by that business's own staging owner. Safe to repeat: a job that is there already is passed over. Never production. Prints ONE JSON record.
import base64, datetime, hashlib, hmac, json, os, time, urllib.error, urllib.parse, urllib.request
BASE, BIZ, HERE = os.environ["BASE"], os.environ.get("SEED_BIZ", "staging-preview"), os.path.dirname(os.path.abspath(__file__))
b64 = lambda x: base64.urlsafe_b64encode(x).rstrip(b"=").decode()

def session():   # the same staging-only sign-in the workflow makes for this business (mode live-apk), for an hour
    p = b64(json.dumps({"email": "staging-preview-owner@example.com", "exp": int(time.time() * 1000) + 3_600_000, "b": BIZ}, separators=(",", ":")).encode())
    return p + "." + b64(hmac.new(os.environ.get("STAGING_SESSION_SECRET", "local").encode(), p.encode(), hashlib.sha256).digest())

HEAD = {"Content-Type": "application/json", "User-Agent": "curl/8.5.0", "Authorization": "Bearer " + session()}
done, there = [], []

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(), headers=HEAD, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as r: return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except Exception: return e.code, {}

def step(what, cap, payload):
    st, p = call("POST", "/engine/proposals", {"capability": cap, "payload": payload, "transcript": "(made-up years) " + what})
    if st != 200 or p.get("status") != "held": raise RuntimeError(f"{what}: {st} {json.dumps(p)[:300]}")
    st, c = call("POST", f"/actions/{p['actionId']}/confirm", {})
    if st != 200: raise RuntimeError(f"{what}, approval: {st} {json.dumps(c)[:300]}")
    done.append(what); return c.get("outcome") or c

def rows(path):
    st, b = call("GET", path); r = b.get("result")
    if st != 200: raise RuntimeError(f"{path}: {st} {json.dumps(b)[:200]}")
    return r if isinstance(r, list) else next((v for v in (r or {}).values() if isinstance(v, list)), [])

def main():
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2))).date(); seed = [11]
    def rnd(n): seed[0] = (seed[0] * 16807) % 2147483647; return seed[0] % n
    def person(name, role, kind="organisation"):
        find = lambda: next((p["id"] for p in rows("/engine/parties?role=" + role + "&name=" + urllib.parse.quote(name)) if p["name"] == name), None)
        if find() is None: step(name, "party.create", {"kind": kind, "name": name, "roles": [role]})
        if find() is None: raise RuntimeError(name + " was added but cannot be found again")
        return find()
    dubula, palm, lodge, estate = person("Dubula Interiors", "customer"), person("Palm Row Rentals", "customer"), person("Lala Lodge", "customer"), person("Umdloti Estates", "customer")
    men = [person("Sipho Ndlela", "installer", "person"), person("Themba Khoza", "installer", "person")]; mill, coast = person("Millside Floors", "supplier"), person("Coastline Flooring", "supplier")
    product = {}
    for sku, name, unit, sell, a, b, up in (("YR-GLUE", "Stick-down adhesive 5 litre (sample)", "tub", 69000, 39500, 43200, 1.17), ("YR-FOAM", "Foam underlay 3 mm (sample)", "m2", 6200, 3400, 3800, 1.16), ("YR-TRIM", "Aluminium trim 2.7 m (sample)", "length", 29500, 17200, 18100, 1.1)):
        find = lambda: next((i["id"] for i in rows("/engine/items?active=true&name=" + urllib.parse.quote(name)) if i["name"] == name), None)
        if find() is None: step(name, "item.create", {"sku": sku, "name": name, "unit": unit})
        product[sku] = (find(), name, unit, sell, a, b, up)
    st, stock = call("GET", "/engine/stock"); text = json.dumps(stock); at = text.find('"locationId": ')
    place = int(text[at + 14:].split(",")[0].split("}")[0]) if at >= 0 else step("Stock place", "location.create", {"name": "Shop", "kind": "warehouse"})["locationId"]
    def month(back, day): m = today.year * 12 + today.month - 1 - back; return datetime.date(m // 12, m % 12 + 1, day).isoformat()
    held = {j["description"] for c in (dubula, palm, lodge, estate) for s in ("done", "open") for j in rows(f"/engine/jobs?status={s}&partyId={c}")}   # by customer: a list is cut at 100
    # what both suppliers charged, three times over the two years; Millside put its prices up in the last eight months
    if not any(d.startswith("Sample ") for d in held):
        had = {(w, o["orderedOn"]) for w in (mill, coast) for o in rows(f"/engine/purchase-orders?status=any&supplierId={w}")}   # a run that was cut short made some already
        for back, who in ((23, mill), (23, coast), (14, mill), (13, coast), (7, mill), (6, coast), (3, mill)):
            if (who, month(back, 1)) in had: continue
            lines = [(p, q, round(p[4] * (p[6] if back < 9 else 1)) if who == mill else p[5]) for p, q in zip(product.values(), (20, 400, 30))]
            order = step("An order", "purchase_order.create", {"supplierId": who, "orderedOn": month(back, 1), "currency": "ZAR", "lines": [{"description": p[1], "quantityMilli": q * 1000, "unit": p[2], "unitPriceMinor": c, "taxBp": 1500} for p, q, c in lines], "lineItems": [{"lineNo": n + 1, "itemId": x[0][0]} for n, x in enumerate(lines)]})
            came = step("It came", "goods.receive", {"orderId": order.get("documentId") or order.get("orderId"), "receivedOn": month(back, 2), "lines": [{"lineNo": n + 1, "quantityMilli": x[1] * 1000} for n, x in enumerate(lines)]})
            for n, (p, q, c) in enumerate(lines): step("Into stock", "stock.receive", {"itemId": p[0], "locationId": place, "quantityMilli": q * 1000, "receivedOn": month(back, 2), "receipt": {"documentId": came.get("documentId") or came.get("receiptId"), "lineNo": n + 1}})
    works, made, passed = ("lounge vinyl", "passage laminate", "bedroom carpet", "office floor", "stairs in walnut"), 0, 0
    for back in range(23, 0, -1):
        for i in range(4):
            cust = dubula if i < 2 and back > 1 else (palm, lodge, estate)[rnd(3)]; net, big, what, man, pick = (1800000 if cust == dubula else 700000) + rnd(900) * 1000, rnd(100), works[rnd(5)], men[0 if rnd(3) else 1], list(product.values())[rnd(3)]
            on, hours, wear, lost = month(back, 3 + i * 6), 300 + rnd(400), 40 + rnd(8), rnd(100); name = f"Sample {what}, unit {(24 - back) * 4 + i}"; q = {"tub": 2, "m2": 30, "length": 3}[pick[2]]
            if i == 1 and back == 1: continue   # the quiet month
            if any(name == d for d in held): passed += 1; continue
            if sum(d.startswith("Sample ") for d in held) >= 50: continue   # they are all there: a quote that was lost is not made again
            lines = [{"description": what[0].upper() + what[1:], "quantityMilli": 1000, "unitPriceMinor": net, "taxBp": 1500}, {"description": pick[1], "quantityMilli": q * 1000, "unit": pick[2], "unitPriceMinor": pick[3], "taxBp": 1500}]
            quote = step("Quote", "quotation.create", {"partyId": cust, "issuedOn": on, "currency": "ZAR", "lines": lines, "lineItems": [{"lineNo": 2, "itemId": pick[0]}]}).get("documentId")
            if lost < (65 if net > 2300000 and back < 6 else 22): continue
            step("Yes", "quotation.accept", {"quotationId": quote}); job = step("Job", "job.create", {"partyId": cust, "description": name, "assigneeId": man, "quotationId": quote}).get("jobId")
            inv = step("Invoice", "quotation.invoice", {"quotationId": quote, "part": "full", "issuedOn": on}).get("documentId"); cost = round(net * (wear + (9 if back < 4 else 0)) / 100) // 100 * 115
            paid = step("Materials", "expense.record", {"supplierId": mill, "incurredOn": on, "method": "eft", "category": "materials", "currency": "ZAR", "amountsIncludeTax": True, "taxInvoiceHeld": True, "amountPaidMinor": cost, "lines": [{"description": "Goods for the job", "amountMinor": cost, "taxBp": 1500}]}).get("documentId")
            step("Tied", "job.link", {"jobId": job, "documentId": paid}); step("Used", "stock.issue", {"itemId": pick[0], "locationId": place, "quantityMilli": q * 1000, "issuedOn": on, "reason": "job", "jobId": job}); step("Time", "job.log_time", {"jobId": job, "workedOn": on, "minutes": hours, "rateMinor": 25000}); step("Done", "job.complete", {"jobId": job})
            net2 = net + round(q * pick[3]); gross = net2 + round(net2 * 0.15); slow = {dubula: 44, palm: 58}.get(cust, 12); when = min(datetime.date.fromisoformat(on) + datetime.timedelta(days=slow + rnd(9)), today).isoformat()
            step("Paid", "payment.record", {"partyId": cust, "amountMinor": gross, "currency": "ZAR", "occurredOn": when, "method": "eft", "allocations": [{"documentId": inv, "amountMinor": gross}]}); made += 1
    st, year = call("GET", "/engine/insight/ask?period=last_twelve_months"); st2, two = call("GET", f"/engine/insight/suppliers?supplierId={mill}&otherId={coast}&period=last_two_years")
    st3, stands = call("GET", "/engine/insight/worth-knowing")
    return {"jobs": made, "there_already": passed, "held": sum(d.startswith("Sample ") for d in held), "says": [(year.get("result") or year).get("says"), (two.get("result") or two).get("says")], "stands": (stands.get("result") or stands), "codes": [st, st2], **({} if st == 200 == st2 else {"refused": [json.dumps(year)[:300], json.dumps(two)[:300]]})}

crash, out, t0 = None, {}, time.time()
try: out = main()
except Exception as x: crash = str(x)[:600]
print(json.dumps({"what": "years-seed", "business": BIZ, "commit": os.environ.get("GITHUB_SHA", "")[:7], "passed": crash is None and out.get("codes") == [200, 200] and (out.get("jobs", 0) >= 50 or out.get("held", 0) >= 50), "crash": crash, "steps": len(done), "seconds": round(time.time() - t0), **out}, ensure_ascii=False))
