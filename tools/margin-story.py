#!/usr/bin/env python3
"""The MARGIN question (reports.margin, docs/decisions/orb-conversational-bi.md slice 1) through the real routes as the owner, run after tools/sell-story.py: the Dlamini lounge invoice is asked about by its invoice number, the answer must show materials only and say labour is not factored in while no time is logged; 90 minutes are then logged through a normal held proposal and approved, and the answer must show the with-labour figure that agrees with the job profit report. Asking records nothing. Safe to repeat.
Usage: margin-story.py BASE TOKEN BUSINESS"""
import json, sys, urllib.request, urllib.error

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-margin-story/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ, "Content-Type": "application/json"}
bad = []

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers=H, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except Exception: return e.code, {"raw": "non-JSON body"}

def check(ok, label):
    print(("ok  " if ok else "BAD ") + label)
    if not ok: bad.append(label)

def margin(q):
    st, b = call("GET", "/engine/reports/margin?" + q)
    return st, (b.get("result") if isinstance(b, dict) and isinstance(b.get("result"), dict) else b)

st, jp = call("GET", "/engine/reports/job-profit")
rows = ((jp.get("result") or jp) if isinstance(jp, dict) else {}).get("rows") or []
row = next((r for r in rows if r.get("description") and "lounge" in r["description"].lower() and any(d.get("kind") == "invoice" for d in r.get("documents", []))), None)
if not row: sys.exit("STOP the selling story has not run yet (no Dlamini lounge job with an invoice)")
job = row["jobId"]; inv = next(d["id"] for d in row["documents"] if d["kind"] == "invoice")

st, m = margin(f"documentId={inv}")
check(st == 200 and m.get("found") is True and m.get("jobId") == job, f"the invoice resolves to its job ({st})")
mo = m.get("materialsOnly") or {}
check(mo.get("costMinor") == (row.get("expensesMinor") or 0) + (row.get("stockCostMinor") or 0) and m.get("incomeMinor") == row.get("incomeMinor") and mo.get("costMinor", 0) > 0, "materials only is the job's expenses plus the stock issued to it, from the same income as the job profit report")
check(len(m.get("sources", {}).get("stock", [])) >= 1 and any(d.get("id") == inv for d in m.get("documents", [])), "the stock issued and the invoice are named as the records behind it")

if not m.get("labourLogged"):
    check(m.get("withLabour") is None and m.get("notFactored") == ["labour"], "with no time logged there is no with-labour figure and labour is named as not factored in")
    st, p = call("POST", "/engine/proposals", {"capability": "job.log_time", "payload": {"jobId": job, "workedOn": "2026-11-28", "minutes": 90, "rateMinor": 12000, "note": "margin story"}, "transcript": "Log 90 minutes on the lounge job"})
    check(st == 200 and p.get("status") == "held", f"logging time is held for approval ({st})")
    st, m2 = margin(f"documentId={inv}")
    check(m2.get("withLabour") is None, "a held proposal changes nothing: the answer is the same before approval")
    st, c = call("POST", f"/actions/{p.get('actionId')}/confirm", {})
    check(st == 200, f"the time is approved ({st})")
    st, m = margin(f"documentId={inv}")

wl = m.get("withLabour") or {}
check(m.get("labourLogged") is True and m.get("notFactored") == [] and wl.get("labourMinutes", 0) >= 90, f"after approval the with-labour figure appears and nothing is left unfactored ({json.dumps(wl)[:160]})")
check(wl.get("costMinor") == (m.get("materialsOnly") or {}).get("costMinor", 0) + wl.get("labourMinor", -1) and wl.get("profitMinor") == m.get("incomeMinor", 0) - wl.get("costMinor", 0), "with labour is materials plus the labour cost, from the same income")
check(len(m.get("sources", {}).get("time", [])) >= 1, "the time entries are named as the records behind the labour figure")
st, jp2 = call("GET", "/engine/reports/job-profit")
row2 = next(r for r in ((jp2.get("result") or jp2).get("rows") or []) if r["jobId"] == job)
check(row2.get("costMinor") == wl.get("costMinor") and row2.get("profitMinor") == wl.get("profitMinor"), "with labour agrees with the job profit report")
st, byjob = margin(f"jobId={job}")
check(json.dumps(byjob, sort_keys=True) == json.dumps(m, sort_keys=True), "asking by the job gives the same answer as asking by its invoice")
st, again = margin(f"documentId={inv}")
check(json.dumps(again, sort_keys=True) == json.dumps(m, sort_keys=True), "asking again changes nothing and records nothing")
# slice 2: the comparison with the business's own earlier finished jobs, by product (reports.margin_history)
st, h = call("GET", f"/engine/reports/margin-history?documentId={inv}")
h = h.get("result") if isinstance(h, dict) and isinstance(h.get("result"), dict) else h
prods = h.get("products") or []
check(st == 200 and h.get("found") is True and h.get("jobId") == job and len(prods) >= 1, f"the history answer names the products issued to the job ({st}, {[p.get('name') for p in prods]})")
check(all(p.get("count") == len(p.get("otherJobs", [])) and all(o.get("jobId") != job for o in p.get("otherJobs", [])) for p in prods), "a job is never compared with itself, and the count is the jobs shown")
check(all(((p.get("count", 0) >= 2) == (p.get("overallMaterialsOnlyPercent") is not None)) for p in prods), "an overall figure appears only with at least two earlier jobs")
check(all(p.get("count", 0) >= 2 or (isinstance(p.get("note"), str) and len(p["note"]) > 20) for p in prods), "with too little history the answer says so in words")
check((h.get("thisJob") or {}).get("materialsOnlyPercent") == (m.get("materialsOnly") or {}).get("marginPercent"), "this job's figure in the history answer is the same as in its own margin answer")
st, h2 = call("GET", "/engine/reports/margin-history?documentId=999999")
h2 = h2.get("result") if isinstance(h2, dict) and isinstance(h2.get("result"), dict) else h2
check(st == 200 and h2.get("found") is False, f"an invoice with no job has no history to compare ({st})")
# slice 3: how supplier prices have changed (reports.price_change), whatever receipts this business has
st, pc = call("GET", "/engine/reports/price-change")
pc = pc.get("result") if isinstance(pc, dict) and isinstance(pc.get("result"), dict) else pc
prs = pc.get("rows")
check(st == 200 and pc.get("costShown") is True and isinstance(prs, list), f"the price change answer is readable ({st}, {len(prs) if isinstance(prs, list) else '-'} rows)")
check(all(r.get("receipts", 0) >= 1 and r["latest"].get("unitCostMinor", 0) > 0 for r in prs), "every row has at least one receipt behind it and a real latest price")
check(all((r.get("baseline") is None) == (r.get("direction") is None) and (r.get("baseline") is not None or isinstance(r.get("note"), str)) for r in prs), "a row with nothing earlier to compare with says so in words and gives no change")
check(all(r.get("direction") is None or (r["direction"] == "up") == (r["changeMinor"] > 0) and (r["direction"] == "down") == (r["changeMinor"] < 0) for r in prs), "up and down agree with the sign of the change")
check(len({(r["itemId"], r["supplierId"]) for r in prs}) == len(prs), "each product and supplier appears once, so two suppliers' prices are never mixed")
st, bad = call("GET", "/engine/reports/price-change?since=soon")
check(400 <= st < 500, f"a date that is not a date is refused ({st})")
# slice 4: suggestions from named rules (reports.margin_suggestions): advice, each with its rule and evidence, and recording nothing
st, sgb = call("GET", f"/engine/reports/margin-suggestions?documentId={inv}")
sgb = sgb.get("result") if isinstance(sgb, dict) and isinstance(sgb.get("result"), dict) else sgb
sug = sgb.get("suggestions")
check(st == 200 and sgb.get("found") is True and sgb.get("jobId") == job and isinstance(sug, list), f"the suggestions answer is readable ({st}, {len(sug) if isinstance(sug, list) else '-'} suggestions)")
check(all(x.get("rule") and x.get("text") and len(x.get("evidence", [])) >= 1 and x.get("kind") in ("suggestion", "observation") for x in sug), "every suggestion names its rule, says what it rests on, and carries evidence")
check(len(sug) > 0 or (isinstance(sgb.get("noneBecause"), str) and len(sgb["noneBecause"]) > 20), "with nothing to suggest the answer says why instead of staying silent")
check(any(x["rule"] == "labour_not_logged" for x in sug) == (not m.get("labourLogged")) , "the hours-not-logged suggestion appears exactly when no time is logged")
st, ev0 = call("GET", "/engine/reports/margin-suggestions?documentId=999999")
ev0 = ev0.get("result") if isinstance(ev0, dict) and isinstance(ev0.get("result"), dict) else ev0
check(st == 200 and ev0.get("found") is False, f"an invoice with no job has nothing to suggest ({st})")
st, none = margin("documentId=999999")
check(st == 200 and none.get("found") is False, f"an invoice that is not tied to a job has no margin and says so ({st})")
st, _ = margin("documentId=1&jobId=1")
check(st >= 400 and st < 500, f"naming both, or neither, is refused ({st})")
st, _ = margin("")
check(st >= 400 and st < 500, f"naming neither is refused ({st})")
if bad: sys.exit("STOP " + "; ".join(bad))
print("DONE margin story")
