# WHAT BROKE LATELY on the staging phones or on the staging server (docs/decisions/reliability.md, section 3). Started by tools/converse-model-run.py with models "problems" (staging mode converse-model-run). It only reads.
# Nothing in it names a business, a customer or an amount: the phone and the server never send any. Never production. Writes ONE JSON record on stdout.
import json, os, urllib.request
req = urllib.request.Request(os.environ["BASE"] + "/debug/app-problems", headers={"X-Admin-Key": os.environ["STAGING_ADMIN_KEY"], "X-Target-Business": os.environ.get("SEED_BIZ", "staging-preview"), "User-Agent": "curl/8.5.0"})
with urllib.request.urlopen(req, timeout=60) as r: found = json.loads(r.read() or b"{}").get("problems", [])
print(json.dumps({"what": "app-problems", "passed": True, "kinds": len(found), "problems": found}, indent=1))
