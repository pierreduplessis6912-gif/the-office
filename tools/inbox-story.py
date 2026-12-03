#!/usr/bin/env python3
"""BLOCK 3 (docs/BLOCKS.md), the inbox on the REAL platform, as the owner, through the real routes: a customer with a phone number and an email on file, messages arriving on three channels, the matches the engine makes by itself (only when certain), a message left for a person, a person's decision, finding by customer, by words and by what is still unmatched, and the same questions asked by sentence is covered by the model runs, not here.
Safe to run again (names carry the run's stamp). Rehearsal only. Usage: inbox-story.py BASE TOKEN BUSINESS"""
import json, sys, time, urllib.request, urllib.error

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-inbox-story/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ, "Content-Type": "application/json"}

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers=H, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=90) as r: return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except Exception: return e.code, {}

def find(o, keys):
    if isinstance(o, dict):
        for k in keys:
            if isinstance(o.get(k), int) and not isinstance(o.get(k), bool): return o[k]
        for v in o.values():
            f = find(v, keys)
            if f is not None: return f
    elif isinstance(o, list):
        for v in o:
            f = find(v, keys)
            if f is not None: return f
    return None

fails = []
def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name + ("" if ok else "  -> " + str(detail)[:240]))
    if not ok: fails.append(name)

def step(label, capability, payload, keys=None):
    st, p = call("POST", "/engine/proposals", {"capability": capability, "payload": payload, "transcript": label})
    if st != 200 or p.get("status") != "held": sys.exit(f"STOP {label}: proposal answered {st} {json.dumps(p)[:300]}")
    st, c = call("POST", f"/actions/{p['actionId']}/confirm", {})
    if st != 200: sys.exit(f"STOP {label}: approval answered {st} {json.dumps(c)[:300]}")
    return find(c, keys) if keys else None

RUN = time.strftime("%m%d%H%M")
last4 = RUN[-4:]
phone = f"082 555 {last4}"
cust = step("Customer: Dube Flooring", "party.create", {"kind": "organisation", "name": f"Dube Flooring {RUN}", "roles": ["customer"], "contact": {"email": f"orders{RUN}@dube.example.com", "phone": phone}}, ["id", "partyId"])
other = step("Customer: Dube's neighbour", "party.create", {"kind": "organisation", "name": f"Neighbour Blinds {RUN}", "roles": ["customer"]}, ["id", "partyId"])
job = step("Job: Dube showroom", "job.create", {"partyId": cust, "description": "Showroom floor"}, ["jobId", "id"])

def post(body): return call("POST", "/engine/inbox", body)
st, a = post({"channel": "whatsapp", "fromName": "Sipho", "fromAddress": f"+27 82 555 {last4}", "body": "Hi, can we start Monday?"})
r = (a or {}).get("result", {})
check("a WhatsApp from the number on file (written another way) is matched to the customer", st == 200 and (r.get("matched") or {}).get("partyId") == cust, (st, a))
st, b = post({"channel": "email", "fromAddress": f"ORDERS{RUN}@dube.example.com", "subject": f"Job {job}", "body": f"About job #{job}: please add skirting."})
r = (b or {}).get("result", {})
check("an email from the address on file that names the customer's own job is matched to the job too", st == 200 and (r.get("matched") or {}).get("jobId") == job, (st, b))
st, c = post({"channel": "sms", "fromName": f"Neighbour Blinds {RUN}", "fromAddress": "071 000 1111", "body": "Do you do blinds as well?"})
r = (c or {}).get("result", {})
check("a sender known only by name is NOT matched, and is suggested", st == 200 and r.get("matched") is None and any(s.get("partyId") == other for s in r.get("suggestions", [])), (st, c))
cid = r.get("messageId")
st, d = post({"channel": "photo", "body": "Photo: cracked tile at the entrance"})
check("a photo with no sender waits for a person", st == 200 and (d.get("result") or {}).get("matched") is None, (st, d))
st, e = post({"channel": "carrier-pigeon", "body": "x"})
check("an unknown channel is refused", st == 422 or st == 400, (st, e))

st, mine = call("GET", f"/engine/inbox?party={cust}")
msgs = ((mine or {}).get("result") or {}).get("messages", [])
check("the customer's messages are found by customer, newest first", st == 200 and len(msgs) == 2 and msgs[0]["id"] > msgs[1]["id"], (st, len(msgs)))
st, onjob = call("GET", f"/engine/inbox?job={job}")
check("and by job", st == 200 and len(((onjob or {}).get("result") or {}).get("messages", [])) == 1, st)
st, words = call("GET", "/engine/inbox?q=cracked%20tile")
check("and by words", st == 200 and any("cracked tile" in m["body"] for m in ((words or {}).get("result") or {}).get("messages", [])), st)
st, wait = call("GET", "/engine/inbox?status=unmatched")
w = (wait or {}).get("result") or {}
check("what is still waiting for a person is findable, with its count", st == 200 and any(m["id"] == cid for m in w.get("messages", [])) and w.get("unmatchedCount", 0) >= 2, (st, w.get("unmatchedCount")))
st, m = call("POST", "/engine/inbox/match", {"messageId": cid, "partyId": other})
check("a person says where the text belongs", st == 200, (st, m))
st, after = call("GET", f"/engine/inbox?party={other}")
got = ((after or {}).get("result") or {}).get("messages", [])
check("it is then that customer's, decided by a person", st == 200 and len(got) == 1 and got[0]["match"]["basis"] == "person", (st, got))
st, bad = call("POST", "/engine/inbox/match", {"messageId": cid, "partyId": other, "jobId": job})
check("a job that is not the customer's is refused", st in (400, 409, 422), (st, bad))
# the WhatsApp door (docs/decisions/whatsapp-adapter.md): no session, no signature. Until the owner connects a number it answers "not set up" (503); once connected it refuses what Meta did not sign (403). Never 200, never a session error.
def bare(method, path, body=b""):
    req = urllib.request.Request(BASE + path, method=method, headers={"User-Agent": "the-office-inbox-story/1", "X-Target-Business": BIZ, "Content-Type": "application/json"}, data=body if method == "POST" else None)
    try:
        with urllib.request.urlopen(req, timeout=60) as r: return r.status
    except urllib.error.HTTPError as e: return e.code
check("the WhatsApp door refuses an unsigned delivery, whoever asks", bare("POST", "/channels/whatsapp", b'{"entry":[]}') in (403, 503), bare("POST", "/channels/whatsapp", b'{"entry":[]}'))
check("and refuses Meta's one-off check without the shared word", bare("GET", "/channels/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1") in (403, 503))
print("INBOX STORY: all ok" if not fails else "INBOX STORY: FAILED: " + "; ".join(fails))
sys.exit(1 if fails else 0)
