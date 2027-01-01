// THE CUSTOMER'S PAGE OF AN INVOICE (docs/decisions/paying.md): what is owed, where to pay it, and one button to say that it was paid, with a proof if they have one. Nothing is loaded from anywhere else; every word on it is escaped.
// The one script on it copies a number to the clipboard, and runs only with the page's own nonce. Without it everything still works: the numbers can be selected.
import { inkOn, readable } from "./card-page";
import { madeWithHtml } from "./made-with";
import type { PayPage } from "./engine/pay-door";

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = (v: string): string => { const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : v; };
export const MOST_BYTES = 10 * 1024 * 1024;

export function payHtml(p: PayPage, at: (part: string) => string, nonce: string, site: string | null = null, trouble: string | null = null, work: string | null = null): string {
  const ink = inkOn(p.accent), strong = readable(p.accent), us = p.from || "The business", owing = p.state === "owing", open = owing || p.state === "said";
  const row = (label: string, value: string, copy = false) => `<div class="r"><span><small>${esc(label)}</small><b>${esc(value)}</b></span>${copy ? `<button type="button" class="copy" data-copy="${esc(label === "Account number" ? value.replace(/[ -]/g, "") : value)}" aria-label="Copy ${esc(label.toLowerCase())}">Copy</button>` : ""}</div>`;
  const where = p.accounts.length ? p.accounts.map((a) => `<section><h2>${esc(a.bank)}${a.type ? ` <small>${esc(a.type)}</small>` : ""}</h2>${row("Account name", a.holder)}${row("Account number", a.number, true)}${a.branch ? row("Branch code", a.branch, true) : ""}</section>`).join("") : p.text ? `<section><h2>Bank details</h2><p class="pre">${esc(p.text)}</p></section>` : `<section><p>Ask ${esc(us)} where to pay.</p></section>`;
  const note = p.state === "paid" ? `<p class="note good"><b>This is paid in full. Thank you.</b></p>`
    : p.state === "said" ? `<p class="note good"><b>Thank you. You said this is paid${p.saidOn ? ` on ${esc(day(p.saidOn))}` : ""}${p.withProof ? ", with your proof" : ""}.</b><br>${esc(us)} will confirm once the money is in their bank.</p>`
    : p.state === "over" ? `<p class="note"><b>This invoice no longer stands.</b><br>Please ask ${esc(us)} about it.</p>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(p.title)}</title><meta name="theme-color" content="${p.accent}">
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1c1917;background:#f3f1ed}main{max-width:560px;margin:0 auto;padding:0 16px 40px}header{background:${p.accent};color:${ink};margin:0 -16px 16px;padding:26px 20px 22px}header p{margin:0}h1{margin:4px 0;font-size:26px;line-height:1.2;overflow-wrap:anywhere}
section,.note{background:#fff;border-radius:16px;box-shadow:0 1px 3px #0002;padding:16px 18px;margin:0 0 14px}.owed small{display:block;color:#57534e}.owed>b{font-size:32px;line-height:1.2;font-variant-numeric:tabular-nums}h2{margin:0 0 6px;font-size:18px}h2 small{font-weight:400;color:#57534e;font-size:15px}h3{margin:22px 0 8px;font-size:18px}.good{border-left:5px solid #2f6b46}
.r{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid #e7e5e4}.r small{display:block;color:#57534e;font-size:14px}.r b{font-weight:600;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.copy{min-height:44px;padding:0 16px;border:1px solid ${strong};border-radius:22px;background:#fff;color:${strong};font:600 15px system-ui,sans-serif;cursor:pointer}
.pre{white-space:pre-line;margin:0}.file{display:block;margin:0 0 12px}.file span{display:block;margin-bottom:6px}.file input{width:100%;font-size:16px;padding:12px;border:1px dashed #a8a29e;border-radius:12px;background:#fafaf9}.send{width:100%;min-height:54px;border:0;border-radius:27px;font:600 17px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:${p.accent};color:${ink};cursor:pointer}
.trouble{color:#b3261e;font-weight:600;margin:0 0 10px}dl{margin:0}dl div{display:flex;justify-content:space-between;gap:16px;padding:8px 0;border-top:1px solid #e7e5e4}dl div:first-child{border-top:0}dt{overflow-wrap:anywhere}dd{margin:0;white-space:nowrap;font-variant-numeric:tabular-nums}.t{font-weight:700}.pdf{display:block;text-align:center;padding:14px;color:${strong};font-weight:600}.foot{font-size:14px;color:#57534e;margin:8px 0}</style></head>
<body><main><header><p>${esc(p.from)}</p><h1>${esc(p.title)}</h1><p>${esc([p.to ? `For ${p.to}` : "", ...p.meta.map(([k, v]) => `${k} ${day(v)}`)].filter(Boolean).join(" · "))}</p></header>
${work ? finishedHtml(work, p.accent) : ""}${note}${open ? `<section class="owed"><small>To pay</small><b>${esc(p.owed)}</b>${p.paid ? `<small>${esc(p.paid)} was paid before</small>` : ""}${row("Use this reference", p.reference, true)}</section>` : ""}
${owing ? `${p.accounts.length > 1 ? "<h3>Pay into any one of these</h3>" : "<h3>Where to pay</h3>"}${where}
<section><h2>Paid it?</h2>${trouble ? `<p class="trouble" role="alert">${esc(trouble)}</p>` : ""}<form method="post" action="${esc(at("paid"))}" enctype="multipart/form-data"><label class="file"><span>Add your proof of payment, if you have it</span><input type="file" name="proof" accept="image/*,application/pdf"></label><button class="send">I’ve paid this</button></form><p class="foot">This lets ${esc(us)} know. They confirm once the money is in their bank.</p></section>` : ""}
<section><h2>What it is for</h2><dl>${p.lines.map((l) => `<div><dt>${esc(l.what)}</dt><dd>${esc(l.amount)}</dd></div>`).join("")}${p.tax ? `<div><dt>VAT</dt><dd>${esc(p.tax)}</dd></div>` : ""}<div class="t"><dt>Total</dt><dd>${esc(p.total)}</dd></div></dl></section>
<a class="pdf" href="${esc(at("pdf"))}">Open it as a PDF to keep or print</a>${owing ? `<p class="foot">Were you told by message or email to pay into another account? Phone ${esc(us)} on a number you already have before you pay.</p>` : ""}${p.terms ? `<p class="foot">${esc(p.terms)}</p>` : ""}${p.contact ? `<p class="foot">${esc(p.contact)}</p>` : ""}${madeWithHtml(site)}</main>
<script nonce="${esc(nonce)}">document.querySelectorAll("[data-copy]").forEach(function(b){b.addEventListener("click",function(){navigator.clipboard.writeText(b.dataset.copy).then(function(){b.textContent="Copied";setTimeout(function(){b.textContent="Copy"},1600)})})})</script></body></html>`;
}

/** On the page of an invoice or a quotation whose work is done: the way to its photos and the sign-off (work-page.ts). [href] is the address of that page. */
export const finishedHtml = (href: string, accent: string): string => `<a href="${esc(href)}" style="display:flex;align-items:center;justify-content:space-between;gap:14px;background:#fff;border-radius:16px;box-shadow:0 1px 3px #0002;border-left:5px solid #2f6b46;padding:16px 18px;margin:0 0 14px;color:inherit;text-decoration:none"><span><b style="display:block;font-size:18px">Your work is finished</b>See the photos, and tell us if you are happy with it.</span><b aria-hidden="true" style="font-size:24px;color:${readable(accent)}">&#8250;</b></a>`;

/** What a file really is, by its first bytes; null when it is neither a picture nor a PDF. What the sender calls it is not believed. */
export function proofKind(b: Uint8Array): "jpg" | "png" | "webp" | "pdf" | null {
  const s = (at: number, ...x: number[]) => x.every((v, i) => b[at + i] === v);
  return s(0, 0xff, 0xd8, 0xff) ? "jpg" : s(0, 0x89, 0x50, 0x4e, 0x47) ? "png" : s(0, 0x52, 0x49, 0x46, 0x46) && s(8, 0x57, 0x45, 0x42, 0x50) ? "webp" : s(0, 0x25, 0x50, 0x44, 0x46) ? "pdf" : null;
}
