#!/usr/bin/env python3
"""BLOCK 1 (docs/BLOCKS.md), the coherence check: after every story has run on a staging business (stock, selling, trading history, memory, print), the books must still agree with themselves, read through the REAL routes as the owner.
The engine already derives these from the same records; this proves they AGREE after a realistic spread of activity, not one at a time:
 trial balance balanced; balance sheet balanced; the ledger's receivables, payables and inventory control accounts equal what the records say (no difference); the aged receivables and payables reports equal those control totals;
 the VAT return equals the sum of the documents' tax; stock valuation equals the ledger's inventory; the integrity verifier (admin status) is clean. Read only. Prints one line per check and "BOOKS CHECK: all ok" or the failures; exit 1 on any failure.
Usage: books-check.py BASE TOKEN BUSINESS   (STAGING_ADMIN_KEY and STAGING_CONFIRM_KEY in the environment add the integrity check)"""
import json, os, sys, datetime, urllib.request, urllib.error

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-books-check/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ}
TODAY = datetime.datetime.now(datetime.timezone.utc).date().isoformat()

def get(path, extra=None):
    h = dict(H); h.update(extra or {})
    req = urllib.request.Request(BASE + path, headers=h)
    try:
        r = urllib.request.urlopen(req, timeout=120); code, txt = r.status, r.read()
    except urllib.error.HTTPError as e: code, txt = e.code, e.read()
    except Exception: code, txt = 0, b""
    try: return code, json.loads(txt)
    except Exception: return code, {}

fails = []
def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name + ("" if ok or not detail else "  -> " + str(detail)[:200]))
    if not ok: fails.append(name)
def result(path):
    code, body = get(path)
    return (body.get("result") if code == 200 and isinstance(body, dict) else None), code

tb, c = result(f"/engine/ledger/trial-balance?asOf={TODAY}")
check("the trial balance is balanced", bool(tb) and tb.get("balanced") is True and tb.get("totalDebitMinor") == tb.get("totalCreditMinor"), (c, tb and (tb.get("totalDebitMinor"), tb.get("totalCreditMinor"))))
check("the trial balance has real activity (not an empty business)", bool(tb) and (tb.get("totalDebitMinor") or 0) > 0, tb and tb.get("totalDebitMinor"))
bs, c = result(f"/engine/ledger/balance-sheet?asOf={TODAY}")
check("the balance sheet is balanced", bool(bs) and bs.get("balanced") is True, (c, bs and bs.get("totals")))
rec, c = result("/engine/ledger/reconciliation")
lines = (rec or {}).get("lines") or []
check("every ledger control account equals what the records say", bool(rec) and rec.get("agrees") is True and all(l.get("differenceMinor") == 0 for l in lines) and len(lines) >= 3, (c, [(l.get("account"), l.get("differenceMinor")) for l in lines]))
by = {l.get("account"): l for l in lines}
ar, c = result("/engine/reports/aged-receivables")
check("the aged receivables report equals the ledger's receivables", bool(ar) and "receivables_control" in by and ar.get("totalMinor") == by["receivables_control"].get("recordsMinor"), (c, ar and ar.get("totalMinor"), by.get("receivables_control")))
ap, c = result("/engine/reports/aged-payables")
check("the aged payables report equals the ledger's payables", bool(ap) and "payables_control" in by and ap.get("totalMinor") == by["payables_control"].get("recordsMinor"), (c, ap and ap.get("totalMinor"), by.get("payables_control")))
sv, c = result(f"/engine/stock/valuation?asOf={TODAY}")
total = ((sv or {}).get("totals") or {}).get("valueMinor") if isinstance(sv, dict) else None
check("stock valuation equals the ledger's inventory", total is not None and "inventory" in by and total == by["inventory"].get("recordsMinor"), (c, total, by.get("inventory")))
vat, c = result("/engine/vat?from=2020-01-01&to=2099-12-31")
check("the VAT return equals the tax on the documents", bool(vat) and vat.get("differenceMinor") == 0, (c, vat and vat.get("differenceMinor")))
sus, c = result("/engine/ledger/suspense")
check("nothing sits unexplained in suspense", bool(sus) and sus.get("balanceMinor") == 0, (c, sus and sus.get("balanceMinor")))
key, conf = os.environ.get("STAGING_ADMIN_KEY"), os.environ.get("STAGING_CONFIRM_KEY")
if key and conf:
    code, st = get("/admin/engine/status", {"X-Admin-Key": key, "X-Admin-Confirm": conf})
    check("the integrity verifier is clean", code == 200 and (st.get("integrity") or {}).get("ok") is True, (code, st.get("integrity")))
print("BOOKS CHECK: all ok" if not fails else "BOOKS CHECK: FAILED: " + "; ".join(fails))
sys.exit(1 if fails else 0)
