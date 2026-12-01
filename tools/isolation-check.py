#!/usr/bin/env python3
"""BLOCK 1 (docs/BLOCKS.md), tenant isolation on the REAL platform: one business must never read, or be made to answer from, another. Read only.
 1. a login for ANOTHER business, signed with the real secret for someone who is not a member there, is refused;
 2. a login whose business was changed after signing is refused (signature);
 3. this business's own login with a different business named in X-Target-Business still answers THIS business (the header is not a door);
 4. the other business's data is never in what this one reads.
Usage: isolation-check.py BASE TOKEN BUSINESS OTHER   (STAGING_SESSION_SECRET in the environment)"""
import json, os, sys, hmac, hashlib, base64, time, urllib.request, urllib.error
BASE, TOKEN, BIZ, OTHER = sys.argv[1:5]
SECRET = os.environ["STAGING_SESSION_SECRET"]
b64 = lambda x: base64.urlsafe_b64encode(x).rstrip(b"=").decode()
def mint(email, biz):
    p = b64(json.dumps({"email": email, "exp": int(time.time() * 1000) + 3600000, "b": biz}, separators=(",", ":")).encode())
    return p + "." + b64(hmac.new(SECRET.encode(), p.encode(), hashlib.sha256).digest())
def get(path, token, extra=None):
    h = {"User-Agent": "the-office-isolation/1", "Authorization": f"Bearer {token}"}; h.update(extra or {})
    try:
        r = urllib.request.urlopen(urllib.request.Request(BASE + path, headers=h), timeout=90); code, txt = r.status, r.read()
    except urllib.error.HTTPError as e: code, txt = e.code, e.read()
    except Exception: code, txt = 0, b""
    try: return code, json.loads(txt)
    except Exception: return code, {}
fails = []
def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name + ("" if ok else "  -> " + str(detail)[:200]))
    if not ok: fails.append(name)
def names(o, out=None):
    out = [] if out is None else out
    if isinstance(o, dict):
        for k, v in o.items():
            if k in ("partyName", "name") and isinstance(v, str): out.append(v)
            names(v, out)
    elif isinstance(o, list):
        for v in o: names(v, out)
    return out
code, mine = get("/engine/reports/aged-receivables", TOKEN)
mine_names = set(names(mine)); check("this business answers its own member", code == 200 and len(mine_names) > 0, (code, len(mine_names)))
stranger = mint("not-a-member@example.com", OTHER)
c, _ = get("/engine/reports/aged-receivables", stranger)
check("a login for another business, for someone who is not a member there, is refused", c in (401, 403), c)
c, me = get("/auth/me", stranger)
check("that login carries no role in the business (signed, but a member of nothing)", isinstance(me, dict) and me.get("role") in (None, ""), (c, me))
body, sig = TOKEN.split(".")
try: claim = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
except Exception: claim = {}
claim["b"] = OTHER
forged = b64(json.dumps(claim, separators=(",", ":")).encode()) + "." + sig
c, _ = get("/engine/reports/aged-receivables", forged)
check("a login changed after it was signed is refused", c in (401, 403), c)
c, other = get("/engine/reports/aged-receivables", TOKEN, {"X-Target-Business": OTHER})
check("naming another business in a header does not open it (still this business's own answer)", c == 200 and set(names(other)) == mine_names, (c, sorted(set(names(other)))[:5]))
c, adm = get("/admin/engine/status", TOKEN)
check("a member's login is not an admin door", c in (401, 403, 404), c)
print("ISOLATION CHECK: all ok" if not fails else "ISOLATION CHECK: FAILED: " + "; ".join(fails))
sys.exit(1 if fails else 0)
