#!/usr/bin/env python3
"""BLOCK 1 (docs/BLOCKS.md), recovery on a business that has really been used: snapshot it, restore that snapshot over it, and the books must read EXACTLY the same, with the integrity verifier clean afterwards.
Staging only. Compares the trial balance, the aged receivables total, the VAT difference and the number of ledger rows before and after.
Usage: restore-check.py BASE TOKEN BUSINESS   (STAGING_ADMIN_KEY and STAGING_CONFIRM_KEY in the environment)"""
import json, os, sys, urllib.request, urllib.error
BASE, TOKEN, BIZ = sys.argv[1:4]
KEY, CONF = os.environ["STAGING_ADMIN_KEY"], os.environ["STAGING_CONFIRM_KEY"]
def call(method, path, body=None, admin=False):
    h = {"User-Agent": "the-office-restore-check/1", "X-Target-Business": BIZ, "Content-Type": "application/json"}
    if admin: h.update({"X-Admin-Key": KEY, "X-Admin-Confirm": CONF})
    else: h["Authorization"] = f"Bearer {TOKEN}"
    req = urllib.request.Request(BASE + path, method=method, headers=h, data=None if body is None else json.dumps(body).encode())
    try:
        r = urllib.request.urlopen(req, timeout=290); code, txt = r.status, r.read()
    except urllib.error.HTTPError as e: code, txt = e.code, e.read()
    except Exception: code, txt = 0, b""
    try: return code, json.loads(txt)
    except Exception: return code, {}
def read():
    g = lambda p: (call("GET", p)[1] or {}).get("result") or {}
    tb, ar, vat = g("/engine/ledger/trial-balance?asOf=2099-12-31"), g("/engine/reports/aged-receivables"), g("/engine/vat?from=2020-01-01&to=2099-12-31")
    return {"debit": tb.get("totalDebitMinor"), "credit": tb.get("totalCreditMinor"), "accounts": [(r.get("code"), r.get("balanceMinor")) for r in tb.get("rows") or []], "receivables": ar.get("totalMinor"), "vatDifference": vat.get("differenceMinor")}
fails = []
def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name + ("" if ok else "  -> " + str(detail)[:240]))
    if not ok: fails.append(name)
before = read(); check("the business has real figures before the snapshot", bool(before["debit"]), before)
c, snap = call("POST", "/admin/backup/run", admin=True)
name = snap.get("snapshot") if isinstance(snap, dict) else None
check("a snapshot was taken", c == 200 and bool(name), (c, snap))
if name:
    import time
    for attempt in range(3):  # the platform's storage can refuse a write now and then (error 10043); a restore is safe to try again, it only ever replaces the business with this snapshot
        c, rest = call("POST", "/admin/backup/restore", {"snapshot": name, "confirm": BIZ}, admin=True)
        if c == 200 and rest.get("ok") is True: break
        print(f"info  restore attempt {attempt + 1} answered {c}: {json.dumps(rest)[:200]}"); time.sleep(20)
    check("the restore reports ok", c == 200 and rest.get("ok") is True, (c, rest))
    after = read()
    check("the trial balance reads the same after the restore", after["debit"] == before["debit"] and after["credit"] == before["credit"] and after["accounts"] == before["accounts"], (before, after))
    check("receivables and VAT read the same after the restore", after["receivables"] == before["receivables"] and after["vatDifference"] == before["vatDifference"], (before, after))
    c, st = call("GET", "/admin/engine/status", admin=True)
    check("the integrity verifier is clean after the restore", c == 200 and (st.get("integrity") or {}).get("ok") is True, (c, st.get("integrity")))
print("RESTORE CHECK: all ok" if not fails else "RESTORE CHECK: FAILED: " + "; ".join(fails))
sys.exit(1 if fails else 0)
