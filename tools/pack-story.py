#!/usr/bin/env python3
"""BLOCKS 4 and 5 (docs/BLOCKS.md) on the REAL platform, as the owner, through the real routes: a lead is made, moved along and won as a customer; two jobs and time off for an installer give a clash that Needs attention
raises; a customer's report becomes a case that is assigned and resolved; a van is registered, serviced and retired; then the customer is asked about as a whole (the overview, each figure naming its records) and the
best customers are ranked from the real invoices. Safe to run again (names carry the run's stamp; the dates are relative to today). Rehearsal only. Usage: pack-story.py BASE TOKEN BUSINESS"""
import datetime, json, sys, time, urllib.request, urllib.error

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-pack-story/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ, "Content-Type": "application/json"}

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers=H, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=90) as r: return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except Exception: return e.code, {}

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

fails = []
def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name + ("" if ok else "  -> " + str(detail)[:300]))
    if not ok: fails.append(name)

def step(label, capability, payload, keys=None):
    st, p = call("POST", "/engine/proposals", {"capability": capability, "payload": payload, "transcript": label})
    if st != 200 or p.get("status") != "held": sys.exit(f"STOP {label}: proposal answered {st} {json.dumps(p)[:300]}")
    st, c = call("POST", f"/actions/{p['actionId']}/confirm", {})
    if st != 200: sys.exit(f"STOP {label}: approval answered {st} {json.dumps(c)[:300]}")
    return find(c, keys) if keys else None

def get(path):
    st, o = call("GET", path)
    return st, (o or {}).get("result") or {}

RUN = time.strftime("%m%d%H%M")
today = datetime.date.today()
iso = lambda d: d.isoformat()
soon, later = iso(today + datetime.timedelta(days=3)), iso(today + datetime.timedelta(days=4))

# ---- leads and the pipeline
lead = step("Lead", "lead.create", {"name": f"Nomsa Dlamini {RUN}", "phone": "083 555 0199", "source": "referral", "description": "Vinyl in a flat", "estimateMinor": 3800000}, ["leadId", "id"])
step("Lead contacted", "lead.advance", {"leadId": lead, "stage": "contacted"})
step("Lead quoted", "lead.advance", {"leadId": lead, "stage": "quoted"})
st, r = get(f"/engine/leads?q=Nomsa%20Dlamini%20{RUN}")
check("the lead is in the pipeline at quoted", st == 200 and len(r.get("leads", [])) == 1 and r["leads"][0]["stage"] == "quoted" and r["pipeline"]["quoted"]["count"] >= 1, (st, r))
cust = step("Customer", "party.create", {"kind": "organisation", "name": f"Dlamini Flats {RUN}", "roles": ["customer"]}, ["partyId", "id"])
step("Lead won", "lead.win", {"leadId": lead, "partyId": cust})
st, r = get(f"/engine/leads?status=won&q=Nomsa%20Dlamini%20{RUN}")
check("the won lead names the customer and has left the open pipeline", st == 200 and len(r.get("leads", [])) == 1 and r["leads"][0]["partyId"] == cust and not get(f"/engine/leads?q=Nomsa%20Dlamini%20{RUN}")[1].get("leads"), (st, r))
c1, _ = call("POST", "/engine/proposals", {"capability": "lead.advance", "payload": {"leadId": lead, "stage": "quoted"}, "transcript": "a closed lead must refuse"})
check("a closed lead cannot be moved again", c1 in (400, 409, 422), c1)

# ---- jobs, an installer and time off: a clash is shown, nothing moves
fitter = step("Installer", "party.create", {"kind": "person", "name": f"Themba Fitter {RUN}", "roles": ["installer"]}, ["partyId", "id"])
j1 = step("Job 1", "job.create", {"partyId": cust, "description": "Flat vinyl", "scheduledOn": soon, "assigneeId": fitter}, ["jobId", "id"])
j2 = step("Job 2", "job.create", {"partyId": cust, "description": "Balcony tiles", "scheduledOn": soon, "assigneeId": fitter}, ["jobId", "id"])
st, cap = get(f"/engine/capacity?from={soon}&to={later}&assignee={fitter}")
inst = (cap.get("installers") or [{}])[0]
day = next((d for d in inst.get("days", []) if d["date"] == soon), {})
check("two jobs on one day for one installer is double-booked", st == 200 and day.get("state") == "double_booked" and len(day.get("jobs", [])) == 2 and any(c["kind"] == "double_booked" for c in cap.get("conflicts", [])), (st, day))
step("Time off", "timeoff.record", {"partyId": fitter, "from": later, "to": later, "note": "Doctor"})
step("A job on the day off", "job.create", {"partyId": cust, "description": "Stairs", "scheduledOn": later, "assigneeId": fitter}, ["jobId", "id"])
st, cap = get(f"/engine/capacity?from={soon}&to={later}&assignee={fitter}")
check("a job on a day off is a clash", any(c["kind"] == "off_but_booked" for c in cap.get("conflicts", [])), (st, cap.get("conflicts")))
st, att = get("/engine/attention")
mine = [i for i in att.get("items", []) if i["kind"] == "capacity_clash" and f"Themba Fitter {RUN}" in i["title"]]
check("Needs attention raises both clashes, and moved nothing", st == 200 and len(mine) == 2, (st, [i["title"] for i in att.get("items", [])][:6]))
st, jobs = get(f"/engine/jobs?partyId={cust}")
check("both jobs are still where they were", st == 200 and sorted(j.get("scheduledOn") for j in jobs.get("jobs", [])) == sorted([soon, soon, later]), (st, jobs))
check("a range running backwards or too long is refused", call("GET", f"/engine/capacity?from={later}&to={soon}")[0] in (400, 422) and call("GET", f"/engine/capacity?from={soon}&to=2099-01-01")[0] in (400, 422))

# ---- a case
case = step("Case", "case.open", {"partyId": cust, "description": f"Vinyl lifting at the door {RUN}", "jobId": j1}, ["caseId", "id"])
st, att = get("/engine/attention")
check("the case is in Needs attention with nobody on it", any(i["kind"] == "case_open" and RUN in i["title"] and "nobody is on it" in i["detail"] for i in att.get("items", [])), (st,))
step("Case assigned", "case.assign", {"caseId": case, "assigneeId": fitter})
st, cs = get(f"/engine/cases?party={cust}")
check("the case shows who is on it", st == 200 and len(cs.get("cases", [])) == 1 and cs["cases"][0]["assigneeId"] == fitter, (st, cs))
step("Case resolved", "case.resolve", {"caseId": case, "resolution": "Re-glued the edge"})
check("a resolved case leaves the open list", not get(f"/engine/cases?party={cust}")[1].get("cases") and len(get(f"/engine/cases?party={cust}&status=resolved")[1].get("cases", [])) == 1)

# ---- an asset
asset = step("Asset", "asset.register", {"name": f"Hilux {RUN}", "kind": "vehicle", "identifier": "ND 123-456", "serviceEveryDays": 180, "since": "2026-01-02"}, ["assetId", "id"])
st, a = get(f"/engine/assets?q=Hilux%20{RUN}")
row = (a.get("assets") or [{}])[0]
check("the van's next service is worked out from the day it was got", st == 200 and row.get("nextServiceDue") == "2026-07-01" and row.get("serviceState") == "overdue", (st, row))
st, att = get("/engine/attention")
check("an overdue service is in Needs attention", any(i["kind"] == "asset_service_due" and f"Hilux {RUN}" in i["title"] for i in att.get("items", [])), st)
step("Service done", "asset.service", {"assetId": asset, "on": iso(today), "note": "Oil and filters"})
row = (get(f"/engine/assets?q=Hilux%20{RUN}")[1].get("assets") or [{}])[0]
check("after the service it is no longer due", row.get("lastServicedOn") == iso(today) and row.get("serviceState") == "ok", row)
step("Asset retired", "asset.retire", {"assetId": asset, "reason": "Rehearsal over"})
check("a retired asset leaves the active list", not get(f"/engine/assets?q=Hilux%20{RUN}")[1].get("assets"))

# ---- the customer as a whole, and the best customers
def invoice(party, on, desc, price):
    st, d = call("POST", "/engine/drafts", {"kind": "invoice", "direction": "sell", "partyId": party})
    if st != 200: sys.exit(f"STOP draft: {st} {json.dumps(d)[:200]}")
    payload = {"currency": "ZAR", "issuedOn": on, "lines": [{"description": desc, "quantityMilli": 1000, "unit": "job", "unitPriceMinor": price, "taxBp": 1500}]}
    st, s = call("PUT", f"/engine/drafts/{d['id']}", {"expectedVersion": d["version"], "partyId": party, "payload": payload})
    if st != 200: sys.exit(f"STOP draft save: {st} {json.dumps(s)[:300]}")
    return step(f"Invoice: {desc}", "invoice.issue", {"draftId": d["id"], "expectedVersion": s["version"]}, ["documentId", "id"])
inv = invoice(cust, iso(today), "Flat vinyl", 3000000)
st, o = get(f"/engine/overview?party={cust}")
check("the overview answers with every section", st == 200 and o.get("party", {}).get("id") == cust and {"money", "jobs", "cases", "leads"} <= set(o.get("sections", [])), (st, o.get("sections")))
check("what is owed names the invoice behind it", o.get("money", {}).get("owing", {}).get("minor") == 3450000 and [r["id"] for r in o["money"]["owing"]["from"]] == [inv], o.get("money"))
check("the lead they came from, their open jobs and no open case are shown", len(o.get("leads", {}).get("wonFrom", [])) == 1 and o.get("jobs", {}).get("openCount") == 3 and o.get("cases", {}).get("openCount") == 0, (o.get("leads"), o.get("jobs", {}).get("openCount"), o.get("cases")))
st, rec = call("GET", f"/engine/records/document/{inv}")
check("the record behind the figure opens", st == 200, st)
st, by = call("GET", f"/engine/overview?name=Dlamini%20Flats%20{RUN}")
check("it can be asked by exact name too", st == 200 and by["result"]["party"]["id"] == cust, (st, by))
check("an unknown name is refused, never guessed", call("GET", "/engine/overview?name=Nobody%20Known%20Here")[0] in (404, 422, 409))
st, bs = get("/engine/reports/customer-sales?limit=50")
rows = bs.get("rows", [])
mine = next((r for r in rows if r["partyId"] == cust), None)
check("the best customers are ranked, biggest first", st == 200 and [r["invoicedMinor"] for r in rows] == sorted((r["invoicedMinor"] for r in rows), reverse=True) and len(rows) >= 1, (st, len(rows)))
check("this customer's row names its invoice and adds up", mine is not None and mine["invoicedMinor"] == 3450000 and mine["paidMinor"] == 0 and [i["ref"]["id"] for i in mine["invoices"]] == [inv], mine)
check("every row's invoices add up to its figure", all(sum(i["grossMinor"] for i in r["invoices"]) == r["invoicedMinor"] for r in rows if r["invoiceCount"] <= 20))
st, ms = call("GET", "/engine/measures")
check("the best customers measure is defined in plain words", st == 200 and any(m["id"] == "customer_sales" and len(m["definition"]) > 20 for m in ms["result"]["measures"]), st)

print("PACK STORY: all ok" if not fails else "PACK STORY: FAILED: " + "; ".join(fails))
sys.exit(1 if fails else 0)
