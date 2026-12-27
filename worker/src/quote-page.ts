// THE CUSTOMER'S PAGE OF A QUOTATION (docs/decisions/quote-page.md): what they are offered, the photos, and a button to say which one they would like. Plain HTML with no script and nothing loaded from anywhere else, like the business card's page; every word on it is escaped and every address is built here.
import { inkOn, readable } from "./card-page";
import { madeWithHtml } from "./made-with";
import type { OfferOption, OfferPage } from "./engine/quote-door";

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = (v: string): string => { const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : v; };

/** [at] makes the address of a part of this page: "pdf", "photo/2" or "choose". */
export function quoteHtml(p: OfferPage, at: (part: string) => string, site: string | null = null): string {
  const ink = inkOn(p.accent), strong = readable(p.accent), two = p.options.length > 1, us = p.from || "The business";
  const photo = (o: OfferOption, kind: "sample" | "work") => o.photos.filter((x) => x.kind === kind);
  const img = (n: number, alt: string, cls = "") => `<a href="${esc(at(`photo/${n}`))}"${cls ? ` class="${cls}"` : ""}><img src="${esc(at(`photo/${n}`))}" alt="${esc(alt)}" loading="lazy"></a>`;
  const said = p.chosen === null ? "" : two ? `Option ${p.chosen}: ${p.options[p.chosen - 1]?.name ?? ""}` : "";
  const note = p.state === "chosen" ? `<p class="note good"><b>Thank you${said ? `. You chose ${esc(said)}` : ""}.</b><br>${esc(us)} will confirm with you.</p>`
    : p.state === "accepted" ? `<p class="note good"><b>This quote is accepted${said ? `: ${esc(said)}` : ""}.</b></p>`
    : p.state === "replaced" ? `<p class="note"><b>There is a newer version of this quote.</b><br>Please ask ${esc(us)} to send it to you.</p>`
    : p.state === "over" ? `<p class="note"><b>This quote has passed its last day.</b><br>Ask ${esc(us)} if you would still like it.</p>` : "";
  const top = two ? `<p class="lead">Two options. Choose the one you like.</p><div class="duo">${p.options.map((o, i) => `<a class="tile" href="#option-${i + 1}">${photo(o, "sample")[0] ? `<img src="${esc(at(`photo/${photo(o, "sample")[0].n}`))}" alt="">` : ""}<span>Option ${i + 1}</span><b>${esc(o.name)}</b><strong>${esc(o.total)}</strong></a>`).join("")}</div>` : "";
  const option = (o: OfferOption, i: number) => `<section id="option-${i + 1}"${p.chosen === i + 1 ? ' class="taken"' : ""}>${two ? `<h2>Option ${i + 1}: ${esc(o.name)}</h2>` : ""}
${photo(o, "sample").map((x) => `<figure>${img(x.n, x.caption || o.name)}<figcaption>${esc(x.caption || "The sample")}. The real one can look a little lighter or darker.</figcaption></figure>`).join("")}
<dl>${o.lines.map((l) => `<div><dt>${esc(l.what)}<small>${esc(l.much)}</small></dt><dd>${esc(l.amount)}</dd></div>`).join("")}${o.tax ? `<div class="q"><dt>Before VAT</dt><dd>${esc(o.net)}</dd></div><div class="q"><dt>VAT</dt><dd>${esc(o.tax)}</dd></div>` : ""}<div class="t"><dt>Total${o.tax ? " with VAT" : ""}</dt><dd>${esc(o.total)}</dd></div></dl>
${photo(o, "work").length ? `<h3>Work we have done</h3><div class="work">${photo(o, "work").map((x) => `<figure>${img(x.n, x.caption || "Our work")}<figcaption>${esc(x.caption)}</figcaption></figure>`).join("")}</div>` : ""}
${p.state === "open" ? `<form method="post" action="${esc(at("choose"))}"><button name="option" value="${i + 1}">${two ? "I would like this one" : "Yes, please go ahead"}</button></form>` : ""}</section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(p.title)}</title><meta name="theme-color" content="${p.accent}">
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1c1917;background:#f3f1ed}main{max-width:560px;margin:0 auto;padding:0 16px 40px}header{background:${p.accent};color:${ink};margin:0 -16px 16px;padding:26px 20px 22px}header p{margin:0;opacity:.9}h1{font:600 26px/1.2 Georgia,"Times New Roman",serif;margin:2px 0 6px;overflow-wrap:anywhere}h2{font:600 21px/1.25 Georgia,"Times New Roman",serif;margin:0 0 10px;overflow-wrap:anywhere}h3{font-size:16px;margin:20px 0 8px}
.lead{margin:0 0 10px;font-size:17px}.duo{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-bottom:16px}.tile,section{background:#fff;border-radius:16px;box-shadow:0 1px 3px #0002}.tile{padding:10px;text-decoration:none;color:inherit;display:flex;flex-direction:column}.tile img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px;margin-bottom:8px}.tile span{font-size:14px;color:#57534e}.tile b{overflow-wrap:anywhere}.tile strong{font-size:19px;margin-top:auto;padding-top:4px}
section{padding:18px;margin-bottom:16px;scroll-margin-top:12px}section.taken{outline:3px solid ${strong}}figure{margin:0 0 12px}figure img{display:block;width:100%;border-radius:12px;max-height:420px;object-fit:cover}figcaption{font-size:14px;color:#57534e;margin-top:5px}.work{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}.work figure{margin:0}.work img{aspect-ratio:4/3}
dl{margin:0}dl div{display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-top:1px solid #e7e5e4}dl div:first-child{border-top:0}dt{overflow-wrap:anywhere}dt small{display:block;font-size:14px;color:#57534e}dd{margin:0;white-space:nowrap;font-variant-numeric:tabular-nums}.q{color:#57534e}.t{font-weight:700;font-size:19px}
button{width:100%;min-height:54px;margin-top:14px;border:0;border-radius:27px;font:600 17px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:${p.accent};color:${ink};cursor:pointer}.note{background:#fff;border-left:0;border-radius:14px;padding:14px 16px;margin:0 0 16px}.good{background:#e4f2e7}.foot{font-size:14px;color:#57534e;white-space:pre-line;overflow-wrap:anywhere}.pdf{display:block;text-align:center;padding:14px;color:${strong};font-weight:600}a:focus-visible,button:focus-visible{outline:3px solid ${strong};outline-offset:2px}</style></head>
<body><main><header><p>${esc(p.from)}</p><h1>${esc(p.title)}</h1><p>${esc([p.to ? `For ${p.to}` : "", ...p.meta.map(([k, v]) => `${k} ${day(v)}`)].filter(Boolean).join(" · "))}</p></header>
${note}${top}${p.options.map(option).join("")}${p.state === "open" ? `<p class="foot">Choosing here lets ${esc(us)} know. They confirm with you before anything starts.</p>` : ""}<a class="pdf" href="${esc(at("pdf"))}">Open it as a PDF to keep or print</a>${p.terms ? `<p class="foot">${esc(p.terms)}</p>` : ""}${p.contact ? `<p class="foot">${esc(p.contact)}</p>` : ""}${madeWithHtml(site)}</main></body></html>`;
}
