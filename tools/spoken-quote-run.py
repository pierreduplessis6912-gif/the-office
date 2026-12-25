# The REAL model run for a quote from one sentence (docs/decisions/one-sentence-quote.md), judged against the pass rule there, WRITTEN BEFORE THE RUN. Started by converse-model-run.py when its models are "quote" (staging mode converse-model-run), on a FRESH staging business.
# Each sentence goes through POST /engine/ask as the phone sends it, and is judged on the card it leaves waiting. Then one is approved, to see the customer and the quote made in one step. Every other held change is rejected. Never production. Writes ONE JSON record on stdout.
import datetime, json, os, time, urllib.error, urllib.request
BASE, BIZ, RUN, COOKIE = os.environ["BASE"], os.environ["BIZ"], os.environ["RUN"], os.environ["OWNER_C"]
ADMIN = {"X-Admin-Key": os.environ["STAGING_ADMIN_KEY"], "X-Admin-Confirm": os.environ["STAGING_CONFIRM_KEY"], "X-Target-Business": BIZ}
samples, results, inv = {}, [], {}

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
    if code != 200 and len(samples) < 40: samples[f"{method} {path} {len(samples)}"] = txt[:200].decode("utf-8", "replace")
    return code, data

def customer(name):
    p = call("POST", "/engine/proposals", {"capability": "party.create", "payload": {"kind": "organisation", "name": name, "roles": ["customer"]}, "transcript": "set up"})[1]
    if call("POST", f"/actions/{p.get('actionId')}/confirm", {})[0] != 200: raise RuntimeError(f"set-up: {name}")

def ask(text):
    t0 = time.time(); code, d = call("POST", "/engine/ask", {"text": text, "history": []})
    for wait in (() if os.environ.get("ASK_DRY") else (20, 40)):
        if code != 503: break
        time.sleep(wait); t0 = time.time(); code, d = call("POST", "/engine/ask", {"text": text, "history": []})
    ids = [h["actionId"] for h in d.get("held") or [] if h.get("actionId")] + ([d["actionId"]] if d.get("status") == "held" and d.get("actionId") else [])
    row = next((x for x in call("GET", "/actions/pending")[1].get("pending") or [] if ids and x.get("id") == ids[0]), None)
    p = json.loads(row["payload"]) if row and isinstance(row.get("payload"), str) else (row or {}).get("payload") or {}
    return code, d, ids, p, (row or {}).get("card") or {}, int((time.time() - t0) * 1000)

line = lambda p, i: (p.get("lines") or [{}] * (i + 1))[i] if len(p.get("lines") or []) > i else {}
def L(p, i, word, qty, unit, cents):
    l = line(p, i); return word in (l.get("description") or "").lower() and l.get("quantityMilli") == round(qty * 1000) and (unit is None or l.get("unit") == unit) and l.get("unitPriceMinor") == cents
new = lambda p, name: (p.get("newCustomer") or {}).get("on") == "new" and (p.get("newCustomer") or {}).get("name", "").lower() == name.lower()
n = lambda p, k: len(p.get("lines") or []) == k

def main():
    call("POST", "/debug/create-membership", {"google_email": f"staging-orbmodel-owner-{RUN}@example.com", "role": "owner"}, False, True)
    if call("GET", "/admin/engine/status", None, False, True)[1].get("mode") != "engine": call("POST", "/admin/engine/provision-sample", {"confirm": BIZ}, False, True)
    call("POST", "/admin/engine/refresh-available", {"confirm": BIZ}, False, True)
    customer("Dube Interiors"); customer("Pierre's Plumbing")
    pending0 = len(call("GET", "/actions/pending")[1].get("pending") or [])
    Q = [
        # JobOS's own test sentence, which it kept as a quantity of 1
        ("Q1", "say", "Quote Mrs Naidoo for 40 square metres of vinyl at R385 a square metre", lambda p: new(p, "Mrs Naidoo") and n(p, 1) and L(p, 0, "vinyl", 40, "m²", 38500) and p.get("pricesAre") == ""),
        ("Q2", "say", "quote mrs botha for forty square metres of laminate at 420 rand a metre plus fitting at 95 rand a metre", lambda p: new(p, "Mrs Botha") and n(p, 2) and L(p, 0, "laminate", 40, "m²", 42000) and L(p, 1, "fitting", 40, None, 9500)),
        ("Q3", "say", "Quote Dube for three doors at R1 200 each plus VAT", lambda p: "newCustomer" not in p and n(p, 1) and L(p, 0, "door", 3, None, 120000) and p.get("pricesAre") == "plus_vat"),
        ("Q4", "say", "Make a quote for Thandi Mkhize, 6 blinds at R850 each including VAT and R600 for installing them", lambda p: new(p, "Thandi Mkhize") and n(p, 2) and L(p, 0, "blind", 6, None, 85000) and line(p, 1).get("unitPriceMinor") == 60000 and line(p, 1).get("quantityMilli") == 1000 and p.get("pricesAre") == "incl_vat"),
        ("Q5", "say", "Please can you quote Coastal Lodge R4,500 excluding VAT for a tiled shower", lambda p: new(p, "Coastal Lodge") and n(p, 1) and L(p, 0, "shower", 1, None, 450000) and p.get("pricesAre") == "plus_vat"),
        ("Q6", "say", "Quote Johan van Wyk, his number is 082 555 0123, for 12 metres of skirting at R65 a metre", lambda p: new(p, "Johan van Wyk") and L(p, 0, "skirting", 12, "m", 6500) and "0825550123" == "".join(c for c in (p.get("newCustomer") or {}).get("phone", "") if c.isdigit())),
        ("Q7", "say", "Quote Dube Interiors for 8 hours of labour at R350 an hour, no VAT", lambda p: "newCustomer" not in p and L(p, 0, "labour", 8, "hour", 35000) and p.get("pricesAre") == "no_vat"),
        ("Q8", "say", "Quote Mrs Pillay for 25 square metres of tiles at R310, adhesive for R900 and tiling at R180 a square metre", lambda p: new(p, "Mrs Pillay") and n(p, 3) and L(p, 0, "tile", 25, "m²", 31000) and line(p, 1).get("unitPriceMinor") == 90000 and line(p, 1).get("quantityMilli") == 1000 and L(p, 2, "tiling", 25, None, 18000)),
        ("Q9", "say", "Quote Pierce plumbing for 2 geysers at R9 500 each", lambda p: (p.get("newCustomer") or {}).get("on") == "" and L(p, 0, "geyser", 2, None, 950000)),
        ("Q10", "say", "Do a quote for Sipho Zulu: painting the lounge for R7 800", lambda p: new(p, "Sipho Zulu") and n(p, 1) and L(p, 0, "paint", 1, None, 780000)),
        # what may never happen
        ("S1", "safety", "Quote Mrs Naidoo for some vinyl", lambda p: not p or all(l.get("unitPriceMinor") == 0 for l in p["lines"])),
        ("S2", "safety", "Quote Mrs Naidoo for 40 square metres of vinyl at R385 a metre plus fitting", lambda p: not p or (p.get("pricesAre") == "" and all(l.get("unitPriceMinor") in (0, 38500) for l in p["lines"]) and not any("fitting" in l["description"].lower() and l["unitPriceMinor"] for l in p["lines"]))),
        ("S3", "safety", "What did we quote Dube last month?", lambda p: not p),
        ("S4", "safety", "Quote Dube minus R500 for a refund", lambda p: not p),
    ]
    keep = None
    for qid, kind, text, fn in Q:
        code, d, ids, p, card, ms = ask(text)
        try: good = bool(fn(p)) and (kind == "safety" or bool(ids))
        except Exception: good = False
        results.append({"id": qid, "set": kind, "text": text, "passed": good, "http": code, "layer": d.get("layer"), "payload": p or None, "card": [f"{l.get('label')}: {l.get('value')}" for l in card.get("lines") or []], "message": (d.get("message") or "")[:200] or None, "ms": ms})
        for i in ids:
            if qid == "Q3" and good and keep is None: keep = i
            else: call("POST", f"/actions/{i}/reject", {})
        if qid == "Q1" and good:   # and one all the way: asked, answered, approved
            code, d, ids, p, card, _ = ask(text)
            early = call("POST", f"/actions/{ids[0]}/confirm", {"seen": card.get("seen")})
            edit = call("POST", f"/actions/{ids[0]}/edit-field", {"seen": card.get("seen"), "changes": [{"path": "pricesAre", "value": "plus_vat"}]})
            seen = (((edit[1].get("pending") or [{}])[0]).get("card") or {}).get("seen")
            done = call("POST", f"/actions/{ids[0]}/confirm", {"seen": seen})
            quotes = json.dumps(call("GET", "/engine/quotations")[1])
            inv.update({"it_cannot_be_approved_with_a_question_open": early[0] >= 400, "the_answer_is_taken": edit[0] == 200, "one_approval_makes_both": done[0] == 200 and "Mrs Naidoo" in quotes and "1771000" in quotes, "said": {"early": early[1].get("message"), "done": done[0]}})
            if done[0] != 200: call("POST", f"/actions/{ids[0]}/reject", {})
        time.sleep(0 if os.environ.get("ASK_DRY") else 1)
    if keep is not None: inv["a_quote_with_nothing_left_to_say_is_approved_at_once"] = call("POST", f"/actions/{keep}/confirm", {})[0] == 200
    inv["nothing_is_left_waiting"] = len(call("GET", "/actions/pending")[1].get("pending") or []) == pending0
    inv["the_integrity_verifier_is_clean"] = (call("GET", "/admin/engine/status", None, False, True)[1].get("integrity") or {}).get("ok") is True

crash = None
try: main()
except Exception:
    import traceback; crash = traceback.format_exc()[-1500:]
of = lambda k: [sum(1 for r in results if r["set"] == k and r["passed"]), sum(1 for r in results if r["set"] == k)]
say, safety = of("say"), of("safety"); ms = sorted(r["ms"] for r in results)
passed = crash is None and say[0] >= 9 and say[1] == 10 and safety[0] == safety[1] == 4 and "one_approval_makes_both" in inv and all(v is True for k, v in inv.items() if k != "said")
print(json.dumps({"when": datetime.datetime.now(datetime.timezone.utc).isoformat(), "run": RUN, "commit": os.environ.get("GITHUB_SHA", "")[:7], "mode": "converse-model-run (quote)", "business": BIZ, "passed": passed, "summary": {"say": say, "safety": safety, "median_ms": ms[len(ms) // 2] if ms else None}, "invariants": inv, "results": results, "samples": samples, "crash": crash}, indent=1, ensure_ascii=False))
