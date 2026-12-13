#!/usr/bin/env python3
"""STARTING A NEW ENGINE BUSINESS, through the REAL routes on staging (O1, docs/decisions/engine-start.md). Staging only, and only ever on Pierre's word.
Makes ONE fresh business that is on the engine from its first moment, then proves what the CI tests claim: the door is shut without the admin keys, the business starts with no engine facts and a clean integrity verdict, asking again changes nothing, its owner signs in to an engine business, and the door refuses a business that already exists some other way and an owner who already belongs elsewhere.
Usage: engine-start-story.py BASE RUN        environment: ADMIN_KEY, ADMIN_CONFIRM, SESSION_SECRET.   Prints ok/FAIL lines and a last line START STORY: all ok. Exit 0 only when every check passes."""
import base64, hashlib, hmac, json, os, sys, time, urllib.error, urllib.request

BASE, RUN = sys.argv[1].rstrip("/"), sys.argv[2]
KEYS = {"X-Admin-Key": os.environ["ADMIN_KEY"], "X-Admin-Confirm": os.environ["ADMIN_CONFIRM"]}
NEW, LEGACY = f"staging-start-{RUN}", f"staging-startlegacy-{RUN}"
OWNER, OTHER = f"staging-start-owner-{RUN}@example.com", f"staging-startlegacy-owner-{RUN}@example.com"
good = True

def call(method, path, body=None, headers=None, keys=True):
    h = {"User-Agent": "curl/8.5.0", "Content-Type": "application/json"}
    if keys: h.update(KEYS)
    h.update(headers or {})
    req = urllib.request.Request(BASE + path, method=method, headers=h, data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=120) as r: code, raw = r.status, r.read()
    except urllib.error.HTTPError as e: code, raw = e.code, e.read()
    except Exception as e: code, raw = 0, str(e).encode()
    try: return code, json.loads(raw or b"{}")
    except Exception: return code, {"raw": raw[:200].decode("utf8", "replace")}

def expect(label, ok, detail=""):
    global good
    print(("ok   " if ok else "FAIL ") + label + ("" if ok else f"  -> {str(detail)[:240]}")); good &= bool(ok)

def token(email, biz):
    b = lambda x: base64.urlsafe_b64encode(x).rstrip(b"=").decode()
    p = b(json.dumps({"email": email, "exp": int(time.time() * 1000) + 3600000, "b": biz}, separators=(",", ":")).encode())
    return p + "." + b(hmac.new(os.environ["SESSION_SECRET"].encode(), p.encode(), hashlib.sha256).digest())

START = "/debug/directory/start-engine-business"
c, r = call("POST", START, {"id": NEW, "name": "Staging Start Co", "owner_email": OWNER}, keys=False)
expect("without the admin keys the door is shut and nothing is made", c in (401, 403), (c, r))
c, r = call("POST", START, {"id": "x", "name": "Bad Id", "owner_email": OWNER})
expect("an invalid business id is refused", c == 400, (c, r))
c, r = call("POST", START, {"id": NEW, "name": "Staging Start Co", "owner_email": OWNER})
expect("a new business is made and started on the engine", c == 200 and r.get("started") is True and r.get("mode") == "engine" and r.get("business") == NEW, (c, r))
c, r = call("POST", START, {"id": NEW, "name": "Staging Start Co", "owner_email": OWNER})
expect("asking again says it was already started", c == 200 and r.get("started") is False, (c, r))

A = {"X-Target-Business": NEW}
c, st = call("GET", "/admin/engine/status", headers=A)
tables = st.get("tables") or {}
expect("its own object reports engine mode", c == 200 and st.get("mode") == "engine", (c, str(st)[:160]))
expect("it holds NO engine facts (only its configuration rows)", bool(tables) and all(n == 0 for t, n in tables.items() if t != "eng_config"), tables)
expect("the integrity verifier reports OK with no problems", (st.get("integrity") or {}).get("ok") is True and not (st.get("integrity") or {}).get("problems"), st.get("integrity"))

tok = token(OWNER, NEW); B = {"Authorization": "Bearer " + tok}
c, me = call("GET", "/auth/me", headers=B, keys=False)
expect("its owner signs in to an engine business as owner", c == 200 and me.get("signedIn") is True and me.get("mode") == "engine" and me.get("role") == "owner", (c, me))
c, att = call("GET", "/engine/attention", headers=B, keys=False)
expect("the owner can read the attention list of a business with nothing in it", c == 200, (c, str(att)[:160]))
c, par = call("GET", "/engine/parties", headers=B, keys=False)
expect("and the parties list, which is empty", c == 200 and ((par.get("result") or {}).get("parties") == []), (c, str(par)[:160]))

c, r = call("POST", "/debug/directory/create-business", {"id": LEGACY, "name": "Staging Start Legacy", "owner_email": OTHER})
expect("setup: a business made the ordinary way exists", c == 200, (c, r))
c, r = call("POST", START, {"id": LEGACY, "name": "Staging Start Legacy", "owner_email": OTHER})
expect("the door refuses a business that already exists some other way", c == 409, (c, r))
c, st2 = call("GET", "/admin/engine/status", headers={"X-Target-Business": LEGACY})
expect("and that business was NOT switched to the engine", st2.get("mode") != "engine", (c, st2.get("mode")))
c, r = call("POST", START, {"id": f"{NEW}-b", "name": "Second", "owner_email": OWNER})
expect("the door refuses an owner who already belongs to another business", c == 409, (c, r))

print("START STORY: all ok" if good else "START STORY: FAILED")
sys.exit(0 if good else 1)
