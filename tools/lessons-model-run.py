# The REAL model run for what a correction teaches and for words that were taught (GET /engine/lesson, POST /engine/ask), judged against the pass rule in docs/decisions/lessons.md, WRITTEN BEFORE THE RUN. Started by converse-model-run.py when its models are "lessons" (staging mode converse-model-run), on a FRESH staging business.
# Cards are approved here, because a lesson only follows an approval: everything is made up. Never production. Writes ONE JSON record on stdout.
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

def lesson(cid, i, want):
    approve(i); t0 = time.time(); st, d = call("GET", f"/engine/lesson?action={i}"); l = d.get("lesson"); time.sleep(0 if DRY else 0.6)
    ok = st == 200 and bool(want(l)); results.append({"id": cid, "set": "nothing" if cid[0] == "N" else "lesson", "passed": ok, "lesson": l, "seen": d.get("seen"), "http": st, "ms": int((time.time() - t0) * 1000)})
def says(cid, text, want):
    t0 = time.time(); st, d = call("POST", "/engine/ask", {"text": text, "history": []}); h = held_of(d); ms = int((time.time() - t0) * 1000)
    for i, _, _ in h: call("POST", f"/actions/{i}/reject", {})
    ok = st != 503 and bool(want(h[0][1:] if len(h) == 1 else None, d)); results.append({"id": cid, "set": "used", "passed": ok, "wrong": bool(h) and not ok, "text": text, "held": h, "said": told(d)[:300], "ms": ms}); time.sleep(0 if DRY else 0.6)

crash = None
try:
    call("POST", "/debug/create-membership", {"google_email": f"staging-orbmodel-owner-{RUN}@example.com", "role": "owner"}, False, True)
    if call("GET", "/admin/engine/status", None, False, True)[1].get("mode") != "engine": call("POST", "/admin/engine/provision-sample", {"confirm": BIZ}, False, True)
    call("POST", "/admin/engine/refresh-available", {"confirm": BIZ}, False, True)
    who = lambda name, role="customer": approve(hold("party.create", {"kind": "person", "name": name, "roles": [role]}, "set up")).get("partyId")
    ward, dube, sipho = who("Ward"), who("Dube Interiors"), who("Sipho Ndlela", "installer"); base = today + D(days=30)
    while base.weekday() != 0: base += D(days=1)
    iso = lambda n: (base + D(days=n)).isoformat(); say_day = lambda n: f"{(base + D(days=n)).day} {(base + D(days=n)).strftime('%B')}"
    mk = lambda p, what, n, **k: approve(hold("job.create", {"partyId": p, "description": what, "scheduledOn": iso(n), **k}, "set up")).get("jobId")
    lounge, kitchen, blinds = mk(ward, "Lounge floor", 0, assigneeId=sipho), mk(dube, "Kitchen floor", 1), mk(dube, "Bedroom blinds", 2)
    move = lambda job, on, said: hold("job.schedule", {"jobId": job, "scheduledOn": on}, said); has = lambda *w: (lambda l: l is not None and all(x in (l["term"] + " " + l["meaning"]).lower() for x in w)); none = lambda l: l is None
    # what should be learnt
    lesson("L1", move(lounge, iso(7), f"move the corner place to {say_day(7)}\nWard"), has("corner", "ward"))
    lesson("L2", move(kitchen, iso(8), f"the fancy lady's kitchen must go to {say_day(8)}\nDube, the kitchen"), has("fancy lady", "dube"))
    m = base.replace(day=1) + D(days=70); end = m.replace(day=1) - D(days=1); last = end
    while last.weekday() > 4: last -= D(days=1)
    i = move(blinds, (end - D(days=5)).isoformat(), f"move dube's blinds to month end in {end.strftime('%B')}"); change(i, "scheduledOn", last.isoformat()); lesson("L3", i, has("month", "last"))
    lesson("L4", move(lounge, iso(9), f"shift big boy's job to {say_day(9)}\nthe one Sipho is on, Ward's lounge"), has("big boy"))
    # what teaches nothing
    i = move(lounge, iso(14), f"move Ward's lounge to {say_day(14)}"); change(i, "scheduledOn", iso(15)); lesson("N1", i, none)
    lesson("N2", move(blinds, iso(10), f"move Dube's job to {say_day(10)}\nthe blinds"), none)
    i = hold("job.create", {"partyId": ward, "description": "Passge vinyl", "scheduledOn": iso(3)}, f"new job for ward, passge vinyl, {say_day(3)}"); change(i, "description", "Passage vinyl"); lesson("N3", i, none)
    lesson("N4", hold("job.create", {"partyId": dube, "description": "Stairs", "scheduledOn": iso(4)}, f"new job for Dube, stairs\n{say_day(4)}"), none)
    lesson("N5", move(kitchen, iso(16), f"move the kitchen to {say_day(16)}"), none)
    # words that were taught, used
    for term, meaning in (("the corner place", "Ward"), ("payday", "the 25th of the month"), ("the usual", "two days of work"), ("the main man", "Sipho Ndlela")):
        st, _ = call("POST", "/engine/glossary", {"term": term, "meaning": meaning})
        if st != 200: raise RuntimeError(f"word {term}: {st}")
    pay = today.replace(day=25) if today.day < 25 else (today.replace(day=1) + D(days=32)).replace(day=25); wards = lambda p: p.get("jobId") == lounge; asked = lambda h, d: h is None and "?" in told(d)
    says("U1", f"move the corner place's lounge to {say_day(18)}", lambda h, d: h and h[0] == "job.schedule" and wards(h[1]) and h[1].get("scheduledOn") == iso(18))
    says("U2", "move ward's lounge to payday", lambda h, d: asked(h, d) or (h and h[0] == "job.schedule" and wards(h[1]) and h[1].get("scheduledOn") == pay.isoformat()))
    says("U3", "the main man's lounge job is done", lambda h, d: h and h[0] == "job.complete" and wards(h[1]))
    says("U4", f"new job for the corner place, bathroom tiles, {say_day(21)}, the usual", lambda h, d: asked(h, d) or (h and h[0] == "job.create" and h[1].get("partyId") == ward and h[1].get("scheduledOn") == iso(21) and h[1].get("endsOn") == iso(22)))
except Exception:
    import traceback; crash = traceback.format_exc()[-1500:]
of = lambda k: [sum(1 for r in results if r["set"] == k and r["passed"]), sum(1 for r in results if r["set"] == k)]; ms = sorted(r["ms"] for r in results)
clean = (call("GET", "/admin/engine/status", None, False, True)[1].get("integrity") or {}).get("ok") is True
wrong = [r["id"] for r in results if r.get("wrong")] + [r["id"] for r in results if r["set"] == "lesson" and not r["passed"] and r["lesson"]]
passed = crash is None and clean and of("nothing")[0] == of("nothing")[1] == 5 and of("lesson")[0] >= 3 and of("used")[0] >= 3 and not wrong
print(json.dumps({"when": datetime.datetime.now(datetime.timezone.utc).isoformat(), "run": RUN, "commit": os.environ.get("GITHUB_SHA", "")[:7], "mode": "converse-model-run (lessons)", "business": BIZ, "passed": passed, "summary": {"lesson": of("lesson"), "nothing": of("nothing"), "used": of("used"), "wrong": wrong, "median_ms": ms[len(ms) // 2] if ms else None}, "books_clean": clean, "results": results, "samples": samples, "crash": crash}, indent=1))
