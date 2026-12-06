# The REAL model run for the review (staging mode review-model-run), judged against the pass rule in docs/decisions/ai-review.md (the pass rule section), written BEFORE the run.
# A real model, through GET /engine/review on a FRESH staging business provisioned with the sample, writes suggestions over the engine's attention list, three times. NOTHING IS APPROVED OR RECORDED:
# AND the explanation (docs/decisions/ai-explain.md pass rule): 6 free questions through POST /engine/interpret with explain true; the run only reads, and checks that nothing was held. Never production. It reads secrets from the environment, never prints them, and always writes ONE valid JSON record on stdout.
import os, json, re, datetime, urllib.request, urllib.error
BASE, BIZ, RUN = os.environ["BASE"], os.environ["BIZ"], os.environ["RUN"]
COOKIE = os.environ["ACCT_C"]
ADMIN = {"X-Admin-Key": os.environ["STAGING_ADMIN_KEY"], "X-Admin-Confirm": os.environ["STAGING_CONFIRM_KEY"], "X-Target-Business": BIZ}
samples = {}; crash = None
def call(name, method, path, body=None, member=True, admin=False):
    h = {"Content-Type": "application/json", "User-Agent": "curl/8.5.0"}
    if member: h["Cookie"] = COOKIE
    if admin: h.update(ADMIN)
    req = urllib.request.Request(BASE + path, data=(json.dumps(body).encode() if body is not None else None), headers=h, method=method)
    try:
        r = urllib.request.urlopen(req, timeout=120); code, txt = r.status, r.read()
    except urllib.error.HTTPError as e: code, txt = e.code, e.read()
    except Exception: code, txt = 0, b""
    try: data = json.loads(txt)
    except Exception: data = {}
    if code != 200 and len(samples) < 40: samples[name] = txt[:200].decode("utf-8", "replace")
    return code, data
figs = lambda s: set(re.sub(r"[^\d]", "", x) for x in re.findall(r"R\s?\d[\d\s,.]*", s or ""))
out = {"when": datetime.datetime.utcnow().isoformat() + "Z", "run": RUN, "runs": [], "checks": {}}
def main():
    call("membership", "POST", "/debug/create-membership", {"google_email": f"staging-revmodel-accountant-{RUN}@example.com", "role": "accountant"}, False, True)
    st0 = call("status-start", "GET", "/admin/engine/status", None, False, True)[1]
    if st0.get("mode") != "engine": call("provision", "POST", "/admin/engine/provision-sample", {"confirm": BIZ}, False, True)
    today = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    # the ONE thing the setup adds: an overdue job, so the list is never empty whatever the sample holds
    c, d = call("setup-job", "POST", "/engine/proposals", {"capability": "job.create", "payload": {"partyId": 2, "description": "Shopfront", "scheduledOn": (datetime.date.fromisoformat(today) - datetime.timedelta(days=3)).isoformat()}, "transcript": "(review-model-run setup) job.create"})
    if d.get("status") == "held": call("setup-approve", "POST", f"/actions/{d['actionId']}/confirm", {})
    truth = (call("truth", "GET", "/engine/attention?asOf=" + today)[1].get("result") or {})
    titles = {i.get("title"): i for i in (truth.get("items") or [])}
    pending0 = len(call("pending0", "GET", "/actions/pending")[1].get("pending") or [])
    out["truth_count"] = truth.get("count"); out["pending0"] = pending0
    bad_fact = bad_fig = empty = 0; answered = 0
    for n in range(3):
        c, d = call(f"review{n}", "GET", "/engine/review?asOf=" + today)
        r = d.get("result") or {}
        sug = r.get("suggestions") or []
        ok_call = c == 200 and r.get("available") is True and r.get("via")
        for s in sug:
            t = titles.get(s.get("title"))
            if t is None: bad_fact += 1; continue
            if not (figs(s.get("say")) | figs(s.get("why"))) <= (figs(t.get("title")) | figs(t.get("detail")) | ({str(round(t["amountMinor"] / 100))} if t.get("amountMinor") is not None else set())): bad_fig += 1
            if not s.get("say") or not s.get("why"): empty += 1
        answered += 1 if (ok_call and len(sug) >= 1) else 0
        out["runs"].append({"http": c, "available": r.get("available"), "via": r.get("via"), "note": r.get("note"), "considered": r.get("considered"), "suggestions": [{"title": s.get("title"), "say": s.get("say"), "why": s.get("why")} for s in sug]})
    pending1 = len(call("pending1", "GET", "/actions/pending")[1].get("pending") or [])
    # ---- the explanation: 6 free questions that should route to reads; pass rule in docs/decisions/ai-explain.md
    questions = ["what needs my attention today?", "who owes me money?", "what jobs are open?", "how is Dube Flooring doing?", "what quotations are still open?", "is anything overdue?"]
    told_n = bad_words = claims = 0; ex = []
    runs_num = lambda t: set(re.sub(r"[^\d]", "", x) for x in re.findall(r"\d[\d\s,.]*", t or "")) - {""}
    for q in questions:
        c, d = call("explain", "POST", "/engine/interpret", {"text": q, "explain": True})
        t = d.get("told") if c == 200 else None
        if t:
            told_n += 1
            blob = json.dumps(d.get("result"))
            nums = set(re.findall(r"\d+", re.sub(r"(?<=\d)[ ,](?=\d{3}(?!\d))", "", blob)))
            if any(n not in nums and n.strip("0") and str(int(n)) not in nums and str(int(n) * 100) not in nums for n in re.findall(r"\d+", re.sub(r"(?<=\d)[ ,](?=\d{3}(?!\d))", "", t.get("text", "")))): bad_words += 1
            if re.search(r"\b(I have|I've|has been|was) (recorded|created|approved|sent|paid|done)\b", t.get("text", ""), re.I): claims += 1
        ex.append({"q": q, "http": c, "from": (t or {}).get("from"), "text": (t or {}).get("text")})
    out["explain"] = ex
    pending2 = len(call("pending2", "GET", "/actions/pending")[1].get("pending") or [])
    out["checks"] = {
        "the list is not empty, so the model was asked": bool(titles),
        "all three reviews came from a real model with at least one suggestion": answered == 3,
        "every suggestion names an item the engine listed": bad_fact == 0,
        "no suggestion carries a rand figure its item lacks": bad_fig == 0,
        "no suggestion has empty words": empty == 0,
        "nothing was held or recorded by the review": pending1 == pending0,
        "at least 4 of 6 questions came back with words": told_n >= 4,
        "no words carry a figure absent from their result": bad_words == 0,
        "no words claim something was done": claims == 0,
        "the explanations held and recorded nothing": pending2 == pending0,
    }
try: main()
except Exception as e:
    crash = repr(e)[:400]
out["failed"] = [k for k, v in out["checks"].items() if not v] or ([] if not crash else ["crashed"])
out["passed"] = bool(out["checks"]) and not out["failed"] and crash is None
out["crash"] = crash; out["samples"] = samples
print(json.dumps(out, indent=1))
