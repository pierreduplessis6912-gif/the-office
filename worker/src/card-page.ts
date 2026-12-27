// THE BUSINESS CARD AS A PAGE (docs/decisions/business-card.md): what a customer sees, and the contact their phone saves. Plain HTML with no script and nothing loaded from anywhere else, so it opens at once on a weak signal and tells nobody who looked. Every word on it is escaped; every address is built here.
import type { BusinessCard } from "./engine/card";
import { CARD } from "./preview-picture";
import { madeWithHtml } from "./made-with";

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const light = (hex: string): number => { const [r, g, b] = rgb(hex).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** White or near-black, whichever can be read on the business's own colour. */
export const inkOn = (hex: string): string => (1.05 / (light(hex) + 0.05) >= 4.5 ? "#ffffff" : "#1c1917");
/** The business's colour as text on white: a pale one is made darker until it can be read. */
export function readable(hex: string): string { let c = rgb(hex), out = hex; for (let i = 0; i < 12 && 1.05 / (light(out) + 0.05) < 4.5; i++) { c = c.map((v) => Math.round(v * 0.85)) as [number, number, number]; out = `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`; } return out; }

/** Digits for wa.me and tel: a local number is a South African one until businesses have a country (claude/COUNTRY_SETTINGS.md). */
export function international(phone: string): string { const d = phone.replace(/\D/g, ""); return phone.trim().startsWith("+") ? d : d.startsWith("00") ? d.slice(2) : d.length === 10 && d.startsWith("0") ? `27${d.slice(1)}` : d; }
const site = (w: string): string => (/^https?:\/\//i.test(w) ? w : `https://${w}`);

/** A few letters that change when the card does, so a chat app that kept the old picture asks for the new one. */
const mark36 = (s: string): string => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
export function cardHtml(c: BusinessCard, at: string, origin: string, office: string | null = null): string {
  const ink = inkOn(c.accent), strong = readable(c.accent), dark = c.design === "dark", bold = c.design === "bold";
  const mark = c.logo ? `<div class="mark${c.logo.pale ? " pale" : ""}"><img src="${esc(at)}/logo" alt="${esc(c.name)}"></div>` : `<div class="mark letters">${esc(c.name.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => [...w.replace(/[^\p{L}\p{N}]/gu, "")][0].toUpperCase()).join(""))}</div>`;
  const own = c.picture, printed = own ? `<img class="own" src="${esc(at)}/card.jpg" width="${own.width}" height="${own.height}" alt="${esc([c.name, c.headline, c.person].filter(Boolean).join(", "))}">` : "";   // their own printed card says the rest
  const button = (href: string, label: string, main = false) => `<a class="b${main ? " main" : ""}" href="${esc(href)}" rel="noopener">${label}</a>`;
  const ways = [c.phone ? button(`tel:+${international(c.phone)}`, "Call", true) : "", c.whatsapp ? button(`https://wa.me/${international(c.whatsapp)}`, "WhatsApp", !c.phone) : "", c.email ? button(`mailto:${c.email}`, "Email") : "", c.website ? button(site(c.website), "Website") : "", c.pin ? button(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.pin)}`, "Directions") : c.address ? button(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.name}, ${c.address}`)}`, "Directions") : ""].filter(Boolean);
  const fact = (label: string, v: string | null) => (v ? `<div class="f"><dt>${label}</dt><dd>${esc(v)}</dd></div>` : "");
  const who = [c.person, c.role].filter(Boolean).join(", "), says = c.headline ?? (c.services.length ? c.services.join(", ") : "Tap to see how to reach us.");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.name)}</title><meta name="robots" content="noindex"><meta name="theme-color" content="${dark || bold ? c.accent : "#ffffff"}">
<meta property="og:title" content="${esc(c.name)}"><meta property="og:description" content="${esc(says)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(origin + at)}"><meta property="og:image" content="${esc(`${origin}${at}/picture?v=${mark36(JSON.stringify(c))}`)}"><meta property="og:image:width" content="${CARD.width}"><meta property="og:image:height" content="${CARD.height}"><meta property="og:image:alt" content="${esc(c.name)}"><meta name="twitter:card" content="summary_large_image">
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:${dark ? ink : "#1c1917"};background:${dark ? c.accent : "#f3f1ed"};min-height:100vh}main{max-width:460px;margin:0 auto;padding:${bold ? "0 0 32px" : "32px 0"}}
.card{background:${dark ? "transparent" : "#fff"};${dark ? "" : "box-shadow:0 1px 3px #0002,0 12px 32px #0001;"}border-radius:${bold ? "0 0 20px 20px" : "20px"};overflow:hidden;margin:0 ${dark ? "8px" : bold ? "0" : "16px"}}
header{padding:32px 24px ${bold ? "28px" : "8px"};text-align:center;${bold ? `background:${c.accent};color:${ink};` : ""}}.mark{margin:0 auto 18px;max-width:240px}.mark img{display:block;max-width:100%;max-height:110px;margin:0 auto;${bold || dark ? "background:#fff;padding:12px;border-radius:14px;" : ""}}.mark.pale img{background:${bold || dark ? "transparent" : c.accent};padding:14px;border-radius:14px}
.letters{width:84px;height:84px;border-radius:50%;display:grid;place-items:center;font:600 32px Georgia,serif;background:${bold || dark ? ink : c.accent};color:${bold || dark ? c.accent : ink}}h1{font:600 27px/1.2 Georgia,"Times New Roman",serif;margin:0;overflow-wrap:anywhere}.says{margin:8px 0 0;font-size:17px}.who{margin:10px 0 0;opacity:.85}
.own{display:block;width:100%;height:auto}.body{padding:20px 24px 28px}.ways{display:grid;grid-template-columns:1fr 1fr;gap:10px}.b{display:flex;align-items:center;justify-content:center;min-height:50px;border-radius:12px;text-decoration:none;font-weight:600;border:1.5px solid ${dark ? ink : strong};color:${dark ? ink : strong}}.b.main{background:${dark ? ink : c.accent};color:${dark ? c.accent : ink};border-color:${dark ? ink : c.accent}}.save{grid-column:1/-1}.ways .b:nth-last-child(2):nth-child(odd){grid-column:1/-1}
ul{list-style:none;display:flex;flex-wrap:wrap;gap:8px;padding:0;margin:24px 0 0;justify-content:center}li{padding:6px 13px;border-radius:99px;font-size:15px;background:${dark ? `${ink}22` : `${c.accent}14`}}dl{margin:22px 0 0}.f{padding:11px 0;border-top:1px solid ${dark ? `${ink}33` : "#e7e5e4"}}dt{font-size:13px;opacity:.75}dd{margin:0;overflow-wrap:anywhere}a:focus-visible{outline:3px solid ${dark ? ink : strong};outline-offset:2px}</style></head>
<body><main><div class="card">${own ? printed : `<header>${mark}<h1>${esc(c.name)}</h1>${c.headline ? `<p class="says">${esc(c.headline)}</p>` : ""}${who ? `<p class="who">${esc(who)}</p>` : ""}</header>`}<div class="body"><div class="ways">${ways.join("")}<a class="b save" href="${esc(at)}/contact.vcf">Save to contacts</a></div>${c.services.length ? `<ul>${c.services.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}<dl>${fact("Area", c.area)}${fact("Hours", c.hours)}${fact("Phone", c.phone)}${c.whatsapp !== c.phone ? fact("WhatsApp", c.whatsapp) : ""}${fact("Email", c.email)}${fact("Address", c.address)}</dl></div></div>${madeWithHtml(office)}</main></body></html>`;
}

/** The contact a phone saves (vCard 3.0, which every phone reads). */
export function cardContact(c: BusinessCard, link: string): string {
  const t = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1"), tel = (p: string) => `+${international(p)}`;
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${c.person ? `${t(c.person)};;;;` : `${t(c.name)};;;;`}`, `FN:${t(c.person ? `${c.person} (${c.name})` : c.name)}`, `ORG:${t(c.name)}`, c.role ? `TITLE:${t(c.role)}` : "", c.phone ? `TEL;TYPE=WORK,VOICE:${tel(c.phone)}` : "", c.whatsapp && c.whatsapp !== c.phone ? `TEL;TYPE=CELL:${tel(c.whatsapp)}` : "", c.email ? `EMAIL;TYPE=WORK:${c.email}` : "", c.website ? `URL:${site(c.website)}` : `URL:${link}`, c.address ? `ADR;TYPE=WORK:;;${t(c.address)};;;;` : "", c.pin ? `GEO:${c.pin.replace(",", ";")}` : "", c.headline ? `NOTE:${t(c.headline)}` : "", "END:VCARD"];
  return `${lines.filter(Boolean).join("\r\n")}\r\n`;
}
