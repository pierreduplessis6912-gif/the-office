#!/usr/bin/env python3
"""Remembers and recalls through the REAL routes as the owner on a staging business: a note about nothing, a note about a customer, recall by other words and by a synonym, a hidden-word miss, a withdrawal, and a note about a record that does not exist. Rehearsal only; the notes it leaves are marked 'story'.
Usage: memory-story.py BASE TOKEN BUSINESS"""
import json, sys, urllib.parse, urllib.request, urllib.error

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-memory-story/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ, "Content-Type": "application/json"}

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers=H, data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=60) as r: return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except Exception: return e.code, {}

good = True
def expect(label, ok, detail=""):
    global good
    print(("ok   " if ok else "FAIL ") + label + (f"  {detail}" if detail else "")); good &= bool(ok)

def recall(q, about=None):
    s, r = call("GET", "/engine/memory?q=" + urllib.parse.quote(q) + (f"&about={about}" if about else ""))
    return s, [m["id"] for m in (r.get("result", {}).get("memories", []) if isinstance(r, dict) else [])]

st, r = call("GET", "/engine/parties")
parties = (r.get("result", {}) or {}).get("parties", []) if isinstance(r, dict) else []
pid = parties[0]["id"] if parties else None
expect("a customer exists to attach a note to", st == 200 and pid is not None, f"{st} {json.dumps(r)[:200]}")

tag = "story-grey-grout"
st, a = call("POST", "/engine/memory", {"text": f"{tag}: the customer wants the grey grout, not the white", "kind": "decision", "aboutKind": "party", "aboutId": pid, "channel": "story"}) if pid else (0, {})
mid = (a.get("result") or {}).get("memoryId") if isinstance(a, dict) else None
expect("a note about a customer is remembered", st == 200 and mid, f"{st} {json.dumps(a)[:240]}")
st, b = call("POST", "/engine/memory", {"text": "story idea: offer a skirting upgrade on large jobs", "kind": "idea", "channel": "story"})
bid = (b.get("result") or {}).get("memoryId") if isinstance(b, dict) else None
expect("a note about nothing is remembered", st == 200 and bid, f"{st} {json.dumps(b)[:200]}")

s, ids = recall("grouts for the customer")
expect("recall finds it by other words (plural, filler)", s == 200 and mid in ids, f"{s} {ids}")
s, ids = recall("client grout")
expect("recall finds it by a synonym (client for customer)", s == 200 and mid in ids, f"{s} {ids}")
s, ids = recall("grout black")
expect("a word never said finds nothing", s == 200 and mid not in ids, f"{s} {ids}")
s, ids = recall("grout", f"party:{pid}")
expect("asking within the customer finds it", s == 200 and mid in ids, f"{s} {ids}")
s, r = call("GET", f"/engine/memory?about=party:{pid}")
expect("what is remembered about the customer is listed", s == 200 and any(m["id"] == mid for m in r["result"]["memories"]), f"{s}")
s, ids = recall("skirting upgrade")
expect("the owner finds a note about nothing", s == 200 and bid in ids, f"{s} {ids}")

st, r = call("POST", "/engine/memory", {"text": "about nobody", "aboutKind": "party", "aboutId": 99999999})
expect("a note about a record that does not exist is refused", st == 404, f"{st} {json.dumps(r)[:200]}")
st, r = call("POST", "/engine/memory", {"text": "  "})
expect("an empty note is refused", st == 422, f"{st} {json.dumps(r)[:200]}")

if mid:
    st, r = call("POST", "/engine/memory/void", {"memoryId": mid, "reason": "story clean-up"})
    expect("a memory is withdrawn", st == 200, f"{st} {json.dumps(r)[:200]}")
    s, ids = recall("grey grout")
    expect("a withdrawn memory is no longer found", s == 200 and mid not in ids, f"{s} {ids}")
    st, r = call("POST", "/engine/memory/void", {"memoryId": mid})
    expect("withdrawing twice is refused", st == 409, f"{st}")
if bid: call("POST", "/engine/memory/void", {"memoryId": bid, "reason": "story clean-up"})

print("MEMORY STORY: " + ("all ok" if good else "SOMETHING FAILED"))
sys.exit(0 if good else 1)
