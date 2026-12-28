# THE EIGHT MADE-UP SUPPLIER LISTS (tools/heavy/catalogue.js, 950 products, invented names) and the labour beside them, in the staging business the phone app opens ("staging-preview", made-up data only), so that picking a product by voice and ordering it from a quote can be tried against full lists (Pierre, 2026-12-28).
# Started by converse-model-run.py when its models input is exactly "supplier-lists" (staging mode converse-model-run). Everything goes through the real routes and is approved by that business's own staging owner. Safe to repeat: what is there already is passed over. Never production. Writes ONE JSON record on stdout.
import base64, hashlib, hmac, json, os, subprocess, time, urllib.error, urllib.parse, urllib.request
BASE, BIZ, HERE = os.environ["BASE"], os.environ.get("SEED_BIZ", "staging-preview"), os.path.dirname(os.path.abspath(__file__))
b64 = lambda x: base64.urlsafe_b64encode(x).rstrip(b"=").decode()

def session():   # the same staging-only sign-in the workflow makes for this business (mode live-apk), for twenty minutes
    p = b64(json.dumps({"email": "staging-preview-owner@example.com", "exp": int(time.time() * 1000) + 1_200_000, "b": BIZ}, separators=(",", ":")).encode())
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
    st, p = call("POST", "/engine/proposals", {"capability": cap, "payload": payload, "transcript": "(supplier lists) " + what})
    if st != 200 or p.get("status") != "held": raise RuntimeError(f"{what}: {st} {json.dumps(p)[:300]}")
    st, c = call("POST", f"/actions/{p['actionId']}/confirm", {})
    if st != 200: raise RuntimeError(f"{what}, approval: {st} {json.dumps(c)[:300]}")
    done.append(what); return c.get("outcome") or c

def rows(path):
    st, b = call("GET", path); r = b.get("result")
    if st != 200: raise RuntimeError(f"{path}: {st} {json.dumps(b)[:200]}")
    return r if isinstance(r, list) else next((v for v in (r or {}).values() if isinstance(v, list)), [])

items = lambda name: {i["name"]: i for i in rows("/engine/items?active=true&name=" + urllib.parse.quote(name))}   # by name: the whole list is given 200 at a time
item = lambda name: items(name).get(name)

def main():
    c = json.loads(subprocess.check_output(["node", "-e", "const c=require('./heavy/catalogue.js');console.log(JSON.stringify({lists:c.lists(),labour:c.LABOUR}))"], cwd=HERE))
    fresh = item("Foam underlay 3mm") is None; total = sum(len(l["lines"]) for l in c["lists"])
    for l in c["lists"]:
        name = l["supplier"]
        if item(l["lines"][-1]["name"]): there.append(name); continue
        find = lambda: next((p["id"] for p in rows("/engine/parties?role=supplier") if p["name"] == name), None)
        if find() is None: step("Supplier: " + name, "party.create", {"kind": "organisation", "name": name, "roles": ["supplier"]})
        step(f"Price list: {name}, {len(l['lines'])} products", "price_list.load", {"supplierId": find(), "effectiveFrom": "2026-12-01", "listName": name + " 2026", "lines": l["lines"]})
    for name, unit, price in c["labour"]:
        if item(name): continue
        step("Labour: " + name, "item.create", {"sku": name.upper().replace(" ", "-"), "name": name, "unit": unit})
        step("Its price", "item.price", {"itemId": item(name)["id"], "unitPriceMinor": price, "currency": "ZAR", "effectiveFrom": "2026-12-01"})
    foam, glue = "Foam underlay 3mm", "Vinyl adhesive 20L"
    if fresh:   # what goes with two of the ranges, and a little stock, so a quote brings them along and an order takes the stock off
        for n, i in {**items("Savanna"), **items("Midlands")}.items():
            if n.startswith("Savanna ") and n.endswith("8mm AC4"): step("Goes with: " + n, "item.system.set", {"itemId": i["id"], "wastagePercent": 10, "companions": [{"itemId": item(foam)["id"], "unit": "Roll", "rule": {"kind": "coverage", "coverageMilli": 15000}}]})
            if n.startswith("Midlands ") and "stick-down" in n and "Plus" not in n: step("Goes with: " + n, "item.system.set", {"itemId": i["id"], "wastagePercent": 5, "companions": [{"itemId": item(glue)["id"], "rule": {"kind": "coverage", "coverageMilli": 60000}}]})
        st, stock = call("GET", "/engine/stock"); text = json.dumps(stock); at = text.find('"locationId": ')
        place = int(text[at + 14:].split(",")[0].split("}")[0]) if at >= 0 else step("Stock place", "location.create", {"name": "Shop", "kind": "warehouse"})["locationId"]
        for n, q, cost in (("Savanna Honey Oak laminate 8mm AC4", 18336, 16900), (foam, 15000, 2067)): step("In stock: " + n, "stock.receive", {"itemId": item(n)["id"], "locationId": place, "quantityMilli": q, "receivedOn": "2026-12-01", "unitCostMinor": cost})
    return {"products": total}

crash, out = None, {}
try: out = main()
except Exception as x: crash = str(x)[:600]
print(json.dumps({"what": "supplier-lists-seed", "business": BIZ, "commit": os.environ.get("GITHUB_SHA", "")[:7], "passed": crash is None and out.get("products", 0) >= 950, "crash": crash, "already_there": there, "steps": len(done), "done": [d for d in done if not d.startswith(("Goes with", "Its price"))], **out}, ensure_ascii=False))
