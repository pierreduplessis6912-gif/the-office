# Asks staging's street search (GET /engine/business/place?typing=..., map-suggest.ts) for ten well-known kinds of South African address, as somebody would be typing them, and says what came back. Public streets only, nobody's address. It records nothing. Writes ONE JSON record on stdout.
import datetime, json, os, time, urllib.parse, urllib.request
BASE, BIZ, RUN, COOKIE = os.environ["BASE"], os.environ["BIZ"], os.environ["RUN"], os.environ["OWNER_C"]
ADMIN = {"X-Admin-Key": os.environ["STAGING_ADMIN_KEY"], "X-Admin-Confirm": os.environ["STAGING_CONFIRM_KEY"], "X-Target-Business": BIZ, "Content-Type": "application/json", "User-Agent": "curl/8.5.0"}
# what is typed, and what has to be in one of the answers
ASK = [("sea view sez", "sezela"), ("umhlanga rocks dri", "umhlanga"), ("12 commercial road empang", "empangeni"), ("ballito dri", "ballito"), ("long street cape t", "long street"), ("jan smuts avenue johan", "jan smuts"), ("florida road durb", "florida"), ("john ross highw", "john ross"), ("church street pieterm", "church"), ("main road mtun", "mtunzini")]
results, crash = [], None
try:
    urllib.request.urlopen(urllib.request.Request(BASE + "/debug/create-membership", data=json.dumps({"google_email": f"staging-orbmodel-owner-{RUN}@example.com", "role": "owner"}).encode(), headers=ADMIN, method="POST"), timeout=60).read()
    for path in ("/admin/engine/provision-sample", "/admin/engine/refresh-available"):   # the street search belongs to the engine, so the fresh business has to be on it first
        urllib.request.urlopen(urllib.request.Request(BASE + path, data=json.dumps({"confirm": BIZ}).encode(), headers=ADMIN, method="POST"), timeout=120).read()
    for typed, want in ASK:
        t0 = time.time(); r = urllib.request.urlopen(urllib.request.Request(BASE + "/engine/business/place?typing=" + urllib.parse.quote(typed), headers={"Cookie": COOKIE, "User-Agent": "curl/8.5.0"}), timeout=60); found = json.loads(r.read())["result"]["found"]
        results.append({"id": typed, "typed": typed, "found": [f["address"] for f in found], "passed": any(want in f["address"].lower() for f in found), "wrong": False, "ms": int((time.time() - t0) * 1000)}); time.sleep(1.2)   # the service asks for no more than about one a second
except Exception as e: crash = f"{type(e).__name__}: {e}"[:300]
good = sum(1 for r in results if r["passed"])
print(json.dumps({"when": datetime.datetime.now(datetime.timezone.utc).isoformat(), "run": RUN, "commit": os.environ.get("GITHUB_SHA", "")[:7], "mode": "converse-model-run (places)", "business": BIZ, "passed": crash is None and good >= 7, "summary": {"found": [good, len(ASK)]}, "results": results, "crash": crash}))
