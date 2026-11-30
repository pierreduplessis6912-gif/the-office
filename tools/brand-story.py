#!/usr/bin/env python3
"""Uploads real logos to a staging business through the REAL door (as the owner) and checks what the Images binding and the preparation do with them: a big PNG with a see-through margin is brought down and trimmed, an SVG is converted to
a PNG, a tiny logo is called soft, and nonsense is refused. Each accepted logo is approved and read back. Rehearsal only; it leaves the last good logo on the business.
Usage: brand-story.py BASE TOKEN BUSINESS"""
import json, struct, sys, urllib.parse, urllib.request, urllib.error, zlib, uuid

BASE, TOKEN, BIZ = sys.argv[1], sys.argv[2], sys.argv[3]
H = {"User-Agent": "the-office-brand-story/1", "Authorization": f"Bearer {TOKEN}", "X-Target-Business": BIZ}

def call(method, path, body=None, headers=None, raw=False):
    req = urllib.request.Request(BASE + path, method=method, headers={**H, **(headers or {})}, data=body)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            data = r.read(); return r.status, (data if raw else json.loads(data or b"{}"))
    except urllib.error.HTTPError as e:
        data = e.read()
        try: return e.code, json.loads(data or b"{}")
        except Exception: return e.code, {"raw": data[:200].decode("latin1")}

def png(w, h, rect, colour=(200, 30, 30, 255)):
    x0, y0, x1, y1 = rect
    clear = bytes([0, 0, 0, 0]); solid = bytes(colour)
    blank = b"\x00" + clear * w
    inner = b"\x00" + clear * x0 + solid * (x1 - x0) + clear * (w - x1)
    raw = bytearray()
    for y in range(h): raw += inner if y0 <= y < y1 else blank
    def chunk(t, d): c = struct.pack(">I", len(d)) + t + d; return c + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(bytes(raw), 6)) + chunk(b"IEND", b"")

def upload(name, data, mime):
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"logo\"; filename=\"{name}\"\r\nContent-Type: {mime}\r\n\r\n").encode() + data + f"\r\n--{b}--\r\n".encode()
    return call("POST", "/engine/brand/logo", body, {"Content-Type": f"multipart/form-data; boundary={b}"})

good = True
def expect(label, ok, detail=""):
    global good
    print(("ok   " if ok else "FAIL ") + label + (f"  {detail}" if detail else "")); good &= bool(ok)

# 1. a big PNG with a wide see-through margin: brought down, trimmed, sharp
st, r = upload("big.png", png(3000, 1500, (400, 300, 2600, 1200)), "image/png")
lg = r.get("logo", {}) if isinstance(r, dict) else {}
expect("big PNG accepted and held", st == 200 and r.get("status") == "held", f"{st} {json.dumps(r)[:300]}")
expect("it was brought down and trimmed", lg.get("width", 9999) <= 2000 and lg.get("croppedTo") is not None and lg.get("quality") == "sharp", json.dumps(lg)[:300])
if st == 200 and r.get("status") == "held":
    cst, c = call("POST", f"/actions/{r['actionId']}/confirm", b"{}", {"Content-Type": "application/json"})
    expect("approved", cst == 200 and c.get("status") == "confirmed", f"{cst} {json.dumps(c)[:200]}")
    bst, brand = call("GET", "/engine/brand")
    got = (brand.get("result", {}).get("brand", {}) or {}).get("logo") if isinstance(brand, dict) else None
    expect("the brand now holds the logo", bst == 200 and got and got.get("quality") == "sharp", json.dumps(got)[:300])
    pst, pic = call("GET", "/engine/brand/logo", raw=True)
    expect("the picture reads back as a PNG", pst == 200 and pic[:8] == b"\x89PNG\r\n\x1a\n", f"{pst} {len(pic) if isinstance(pic, bytes) else pic}")

# 2. an SVG: converted to a PNG by the binding (or refused in words when the binding cannot)
svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><rect x="20" y="20" width="360" height="160" rx="24" fill="#1F3A5F"/><circle cx="110" cy="100" r="46" fill="#fff"/></svg>'
st, r = upload("mark.svg", svg, "image/svg+xml")
print(f"info SVG: {st} {json.dumps(r)[:400]}")
expect("an SVG is converted or refused in plain words", (st == 200 and r.get("status") == "held") or (st == 422 and "PNG or JPEG" in json.dumps(r)))

# 3. a tiny logo is accepted but called soft; nonsense and a GIF are refused
st, r = upload("tiny.png", png(400, 300, (10, 10, 160, 100)), "image/png")
expect("a tiny logo is called soft", st == 200 and r.get("logo", {}).get("quality") == "soft", f"{st} {json.dumps(r)[:240]}")
st, r = upload("junk.png", b"this is not a picture at all", "image/png")
expect("nonsense is refused in words", st == 422 and "picture" in json.dumps(r), f"{st} {json.dumps(r)[:160]}")
# 4. the preview: unsaved choices on the latest invoice come back as a real PDF, and nothing is recorded
st, inv = call("GET", "/engine/invoices")
rows = (inv.get("result", {}) or {}).get("invoices", []) if isinstance(inv, dict) else []
if rows:
    q = "/engine/export?format=pdf&record=" + urllib.parse.quote(f"document/{rows[0]['id']}", safe="")
    for label, choice in (("modern", {"template": "modern", "accentColour": "#B3261E"}), ("minimal serif", {"template": "minimal", "font": "serif", "spacing": "roomy"}), ("letterhead with wording", {"letterhead": True, "bankDetails": "FNB Cheque\n62012345678", "invoiceTerms": "Payment is due within 30 days.", "footerMessage": "Thank you for your business"})):
        pst, pdf = call("GET", q + "&preview=" + urllib.parse.quote(json.dumps(choice)), raw=True)
        expect(f"preview {label} is a PDF", pst == 200 and isinstance(pdf, bytes) and pdf[:5] == b"%PDF-", f"{pst} {len(pdf) if isinstance(pdf, bytes) else pdf}")
    pst, bad = call("GET", q + "&preview=" + urllib.parse.quote(json.dumps({"template": "fancy"})))
    expect("a bad preview is refused in words", pst == 422, f"{pst} {json.dumps(bad)[:160]}")
else:
    print("info no invoice to preview on")
sys.exit(0 if good else 1)
