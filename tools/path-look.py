# WHERE ACCEPTED QUOTES AND THEIR JOBS STAND in the staging business the phone app opens ("staging-preview"), read only: for finding out why a job that a quote leads to is not in the list of jobs. Started by converse-model-run.py when its models input is exactly "path-look".
# The record is public, so it holds NO names, words or amounts: numbers of records, dates, states and yes or no. Never production. Prints ONE JSON record.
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

def get(path):
    st, b = call("GET", path); return b.get("result") if st == 200 else {"error": st}
def lst(r, k): return (r or {}).get(k) or [] if isinstance(r, dict) else r or []
def main():
    quotes = lst(get("/engine/quotations?status=accepted"), "quotations"); people = lst(get("/engine/parties?name="+ "".join(chr(c) for c in (107, 111, 111, 115))), "parties")
    asked = {p["id"] for p in people}; mine = lst(get("/engine/quotations"), "quotations")
    for p in asked: mine += lst(get(f"/engine/quotations?partyId={p}"), "quotations")
    opened, done = get("/engine/jobs"), get("/engine/jobs?status=done"); order = [j["id"] for j in lst(opened, "jobs")]; undated = [j["id"] for j in lst(opened, "jobs") if not j.get("scheduledOn")]; over = [j["id"] for j in lst(opened, "jobs") if j.get("overdue")]
    out, seen = [], set()
    for q in sorted(quotes + mine, key=lambda q: -q["id"]):
        if q["id"] in seen: continue
        seen.add(q["id"]); hit = q.get("partyId") in asked
        if not hit and len([o for o in out if not o["asked"]]) >= 12: continue
        st, n = call("POST", "/engine/quotes/next", {"quotationId": q["id"]}); n = (n.get("result") or {}) if st == 200 else {}
        ref = n.get("job") or {}; jid = ref.get("id") or ref.get("jobId"); row = {"quote": q["id"], "number": q.get("number"), "state": q.get("status"), "asked": hit, "next": st, "nextKeys": sorted(n)[:30], "job": jid}
        if jid:
            js = lst(get(f"/engine/jobs?id={jid}&status=any"), "jobs"); j = js[0] if js else {}
            if str(j.get("description", "")).startswith("Sample "): continue
            m = j.get("money") or {}; row.update({"jobState": j.get("status"), "from": j.get("scheduledOn"), "to": j.get("endsOn"), "markedDone": j.get("markedDone"), "overdue": j.get("overdue"), "snags": j.get("openSnags"), "papers": [d.get("kind") for d in j.get("documents") or []], "allPaid": m.get("invoicedMinor", 0) > 0 and m.get("paidMinor", 0) >= m.get("invoicedMinor", 0), "aheadOfWork": m.get("aheadOfWork", False), "placeInOpenList": order.index(jid) + 1 if jid in order else None, "sameCustomer": j.get("partyId") == q.get("partyId")})
        out.append(row)
    return {"open": len(order), "openCount": (opened or {}).get("count"), "undated": len(undated), "overdue": len(over), "done": (done or {}).get("count"), "acceptedQuotes": len(quotes), "askedPeople": len(asked), "rows": out}

crash, out, t0 = None, {}, time.time()
try: out = main()
except Exception as x: crash = f"{type(x).__name__}: {str(x)[:200]}"
print(json.dumps({"what": "path-look", "business": BIZ, "commit": os.environ.get("GITHUB_SHA", "")[:7], "passed": crash is None, "crash": crash, "seconds": round(time.time() - t0), **out}, ensure_ascii=False))
