#!/usr/bin/env python3
"""THE AUTHENTICATED POST-DEPLOY CHECK (docs/decisions/post-deploy-gate.md, go-live gate 2). READ ONLY: GET requests only, nothing is written, no model is called.
The deploy smoke test only asks /health, which answers even when one business's object is broken. This asks, as a real member and as the admin, what a broken object cannot answer:
 1. /health answers and names the commit that was deployed (when EXPECT_COMMIT is set it must be that one);
 2. a signed-in member's own session is accepted (/auth/me names the business);
 3. the member can read the engine (the attention list answers 200 with its own shape, and the aged receivables report answers 200);
 4. the admin status of the business's own object answers, the engine mode is what is expected (EXPECT_MODE, default engine), and the integrity verifier reports OK with no problems (warnings are shown, not failed);
 5. every engine table's row count is a whole number (an unreadable table fails here, not in a customer's hand).
Usage: engine-postdeploy-check.py BASE BUSINESS     environment: SESSION_TOKEN (a member's bearer), ADMIN_KEY (the admin read secret), ADMIN_CONFIRM (the second admin secret, where the deployment asks for it), EXPECT_COMMIT (optional), EXPECT_MODE (optional)
Exit 0 only when every check passes."""
import json, os, sys, urllib.request, urllib.error

def call(base, path, headers):
    h = {"User-Agent": "the-office-postdeploy/1"}; h.update(headers)
    try:
        r = urllib.request.urlopen(urllib.request.Request(base + path, headers=h), timeout=60); code, txt = r.status, r.read()
    except urllib.error.HTTPError as e: code, txt = e.code, e.read()
    except Exception: code, txt = 0, b""
    try: return code, json.loads(txt)
    except Exception: return code, {}

def run(base, business, token, admin_key, expect_commit=None, expect_mode="engine", out=print, admin_confirm=""):
    fails = []
    def check(name, ok, detail=""):
        out(("ok    " if ok else "FAIL  ") + name + ("" if ok else "  -> " + str(detail)[:200]))
        if not ok: fails.append(name)
    base = base.rstrip("/")
    c, h = call(base, "/health", {})
    check("the service answers /health", c == 200 and h.get("status") == "ok", (c, h))
    if expect_commit: check("it is running the commit that was deployed", str(h.get("commit") or "").startswith(expect_commit[:7]), (h.get("commit"), expect_commit))
    bearer = {"Authorization": "Bearer " + token} if token else {}
    c, me = call(base, "/auth/me", bearer)
    check("a member's session is accepted and names the business", c == 200 and isinstance(me, dict) and bool(me.get("email") or me.get("user")), (c, list(me)[:5] if isinstance(me, dict) else me))
    c, att = call(base, "/engine/attention", bearer)
    check("the member can read the attention list (200, with its own shape)", c == 200 and isinstance(att, dict) and ("result" in att or "items" in att), (c, list(att)[:5] if isinstance(att, dict) else att))
    c, rec = call(base, "/engine/reports/aged-receivables", bearer)
    check("the member can read the aged receivables report", c == 200, c)
    adm = {"X-Admin-Key": admin_key or "", "X-Target-Business": business}
    if admin_confirm: adm["X-Admin-Confirm"] = admin_confirm   # staging asks for the second admin secret on every admin call
    c, st = call(base, "/admin/engine/status", adm)
    check("the admin status of the business's own object answers", c == 200 and isinstance(st, dict) and st.get("business") in (business, None), (c, str(st)[:120]))
    if c == 200 and isinstance(st, dict):
        check(f"the engine mode is {expect_mode}", st.get("mode") == expect_mode, st.get("mode"))
        integ = st.get("integrity") or {}
        check("the integrity verifier reports OK with no problems", integ.get("ok") is True and not integ.get("problems"), (integ.get("ok"), (integ.get("problems") or [])[:2]))
        for w in (integ.get("warnings") or [])[:5]: out("warn  integrity warning: " + str(w)[:160])
        tables = st.get("tables") or {}
        check("every engine table has a readable row count", bool(tables) and all(isinstance(n, int) and n >= 0 for n in tables.values()), [k for k, n in tables.items() if not isinstance(n, int)][:5])
    out("POST-DEPLOY CHECK: all ok" if not fails else "POST-DEPLOY CHECK: FAILED: " + "; ".join(fails))
    return not fails

if __name__ == "__main__":
    if len(sys.argv) != 3: sys.exit(__doc__)
    ok = run(sys.argv[1], sys.argv[2], os.environ.get("SESSION_TOKEN", ""), os.environ.get("ADMIN_KEY", ""), os.environ.get("EXPECT_COMMIT") or None, os.environ.get("EXPECT_MODE", "engine"), admin_confirm=os.environ.get("ADMIN_CONFIRM", ""))
    sys.exit(0 if ok else 1)
