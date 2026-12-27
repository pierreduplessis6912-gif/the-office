// A QUOTE FROM ONE SENTENCE (docs/decisions/one-sentence-quote.md): "Quote Mrs Naidoo for forty square metres of vinyl at R385 a metre, plus fitting at R95". The customer may be new, several lines are taken, and a quantity keeps its rate. Nothing dead-ends: what the sentence did not say is asked ON
// the approval card and must be answered before it can be approved. It never assumes VAT and never takes a sound for a customer. facts.ts writes: the customer and the quote in one step, or neither.
import type { Env } from "../types";
import { businessProfile, STANDARD_RATE_BP } from "./business";
import type { CardField } from "./card-edit";
import { depositOf } from "./deposit";
import { EngineError } from "./errors";
import { documentTotals, type Totals } from "./money";
import { nearParties } from "./names";
import { allProfiles, checkContact, checkName, partyProfile, sameName, squash } from "./parties";
import type { QuoteLine } from "./quotations";
import { says } from "./said-numbers";

/** [on]: "" (still to say), "new", or "party:5" for somebody already on the books. */
export interface NewCustomer { on: string; name: string; phone: string; email: string }
export type PricesAre = "" | "plus_vat" | "incl_vat" | "no_vat";
/** A line as it was said: the price before or with VAT, as [pricesAre] says. A price of 0 was not said. */
export interface SaidLine { description: string; quantityMilli: number; unit: string | null; unitPriceMinor: number }
export interface SpokenQuote { newCustomer?: NewCustomer; pricesAre?: PricesAre }

export const PRICES_ARE: Record<string, string> = { "": "Not said yet", plus_vat: "Before VAT: it is added on top", incl_vat: "VAT is already in them", no_vat: "No VAT on this quote" };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const partyOf = (on: string): number | null => { const m = /^party:([1-9]\d{0,11})$/.exec(on); return m ? Number(m[1]) : null; };

export function checkNewCustomer(v: unknown): { ok: true; value: NewCustomer } | { ok: false; reason: string } {
  if (!isObj(v)) return { ok: false, reason: "newCustomer must be an object" };
  const stray = Object.keys(v).find((k) => !["on", "name", "phone", "email"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of a new customer` };
  if (typeof v.on !== "string" || (v.on !== "" && v.on !== "new" && partyOf(v.on) === null)) return { ok: false, reason: "on must be empty, new or party:<number>" };
  const name = checkName(v.name); if (!name.ok) return name;
  const phone = typeof v.phone === "string" ? squash(v.phone) : "", email = typeof v.email === "string" ? squash(v.email) : "";
  const contact = checkContact({ ...(phone ? { phone } : {}), ...(email ? { email } : {}) }, false); if (!contact.ok) return contact;
  return { ok: true, value: { on: v.on, name: name.value, phone, email } };
}
export const checkPricesAre = (v: unknown): v is PricesAre => typeof v === "string" && Object.hasOwn(PRICES_ARE, v);

/** The lines the quote will hold: every price before VAT, each with its own rate. Null while it is not known how the prices were meant. */
export function quoteLines(lines: readonly SaidLine[], are: PricesAre): QuoteLine[] | null {
  if (are === "") return null;
  const taxBp = are === "no_vat" ? 0 : STANDARD_RATE_BP;
  return lines.map((l) => ({ ...l, unitPriceMinor: are === "incl_vat" ? Math.round((l.unitPriceMinor * 10000) / (10000 + taxBp)) : l.unitPriceMinor, taxBp }));
}
export const quoteTotals = (lines: readonly SaidLine[], are: PricesAre): Totals | null => { const q = quoteLines(lines, are); return q ? documentTotals(q) : null; };
/** What still has to be said before it can be approved, in words. */
export function stillToSay(q: SpokenQuote, lines: readonly SaidLine[]): string[] {
  return [...(q.newCustomer?.on === "" ? [`Whether ${q.newCustomer.name} is new or already on your books`] : []), ...lines.filter((l) => l.unitPriceMinor === 0).map((l) => `The price of ${l.description}`), ...(q.pricesAre === "" ? ["Whether the prices include VAT"] : [])];
}
export async function checkCustomer(env: Env, w: NewCustomer): Promise<void> {
  const id = partyOf(w.on);
  if (id !== null) { if (!(await partyProfile(env, id))) throw new EngineError("not_found", "That customer is not on your books. Choose again."); return; }
  const same = (await allProfiles(env)).find((p) => sameName(p.name, w.name));
  if (w.on === "new" && same) throw new EngineError("duplicate", `${same.name} is already on your books. Choose them, or give the new customer another name.`);
}

// ---- from the sentence ----
const TITLE = /^(?:mr|mrs|ms|miss|dr|prof|oom|tannie|uncle|aunty)\b\.?/i;
export const kindOfName = (name: string): "person" | "organisation" => (TITLE.test(name) ? "person" : "organisation");
const UNITS: Array<[RegExp, string]> = [[/^(?:m2|m²|sqm|sq\.? ?m|squares?|square met(?:er|re)s?)$/i, "m²"], [/^(?:m|met(?:er|re)s?|running met(?:er|re)s?|linear met(?:er|re)s?|lm)$/i, "m"], [/^(?:h|hr|hrs|hours?)$/i, "hour"], [/^days?$/i, "day"], [/^(?:each|pcs?|pieces?|units?|items?|ea)$/i, "each"], [/^(?:m3|m³|cubic met(?:er|re)s?|cubes?)$/i, "m³"]];
function unitOf(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim() || v.trim().length > 20) return null;
  const s = v.trim(); return UNITS.find(([re]) => re.test(s))?.[1] ?? s.toLowerCase();
}
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const SMALL = new Set(["and", "the", "for", "of", "van", "der", "den", "de", "du", "le", "la", "von", "da"]);
const MAX_LINES = 12, MAX_CENTS = 1_000_000_000;

/** The things with their own price, as a model read them, held against the sentence. A price the sentence does not hold counts as not said (it is asked on the card); a quantity it does not hold is asked for at once, because a guess there changes the whole quote. */
export function readLines(v: unknown, text: string): { ok: true; lines: SaidLine[] } | { ok: false; ask?: string } {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_LINES) return { ok: false };
  const lines: SaidLine[] = [];
  for (const l of v as unknown[]) {
    if (!isObj(l) || Object.keys(l).some((k) => !["what", "quantity", "unit", "priceCents", "priceIs"].includes(k))) return { ok: false };
    if (typeof l.what !== "string" || !l.what.trim() || l.what.trim().length > 120) return { ok: false };
    const what = capital(squash(l.what)), q = l.quantity ?? undefined, p = l.priceCents ?? undefined;
    if (q !== undefined && (typeof q !== "number" || !Number.isFinite(q) || q <= 0 || q > 1_000_000 || Math.abs(q * 1000 - Math.round(q * 1000)) > 1e-6)) return { ok: false };
    if (p !== undefined && (typeof p !== "number" || !Number.isInteger(p) || p < 0 || p > MAX_CENTS)) return { ok: false };
    if (l.priceIs !== undefined && l.priceIs !== "each" && l.priceIs !== "total") return { ok: false };
    if (q !== undefined && q !== 1 && !says(text, q)) return { ok: false, ask: `How much ${what.toLowerCase()} is it? Say the quote again with the number, for example "40 square metres".` };
    const milli = q === undefined ? 1000 : Math.round(q * 1000), unit = q === undefined ? null : unitOf(l.unit), price = p !== undefined && says(text, p / 100) ? p : 0;
    if (l.priceIs === "total" && price > 0 && milli !== 1000) {
      const each = (price * 1000) / milli;
      // a price for the whole of it that does not divide to the cent stays one price, with the quantity in its words
      if (Number.isInteger(each)) lines.push({ description: what, quantityMilli: milli, unit, unitPriceMinor: each });
      else lines.push({ description: `${what}, ${milli / 1000}${unit ? ` ${unit}` : ""}`, quantityMilli: 1000, unit: null, unitPriceMinor: price });
      continue;
    }
    lines.push({ description: what, quantityMilli: milli, unit, unitPriceMinor: price });
  }
  return { ok: true, lines };
}
/** How the prices were meant: only when the sentence speaks of VAT. A business that is not registered may not charge it, so there it needs no saying. */
export async function pricesAreFrom(env: Env, vat: unknown, text: string): Promise<PricesAre> {
  if ((await businessProfile(env)).vatRegistered === false) return "no_vat";
  return typeof vat === "string" && vat !== "" && checkPricesAre(vat) && /\b(?:vat|v\.a\.t|tax|incl|inclusive|including|excl|exclusive|excluding)\b/i.test(text) ? vat : "";
}
/** Somebody nobody on the books is called: the name must be in the sentence. Already there under another role: chosen. One that sounds like a customer: asked. */
export async function newCustomerFrom(env: Env, named: string, text: string, phone?: string, email?: string): Promise<NewCustomer | null> {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  // a phone may write a name without capitals; one that has any is left exactly as it is ("Johan van Wyk")
  const given = squash(named), name = given !== given.toLowerCase() ? given : given.split(" ").map((w, i) => (i > 0 && SMALL.has(w) ? w : capital(w))).join(" ");
  if (!plain(name) || !plain(text).includes(plain(name)) || !checkName(name).ok) return null;
  const there = (await allProfiles(env)).find((p) => sameName(p.name, name)), near = there ? null : await nearParties(env, name, "customer");
  const close = near ? (near.sure.length ? near.sure : near.maybe) : [];
  const fine = (v: string | undefined, key: string) => (v && checkContact({ [key]: v }, false).ok ? squash(v) : "");
  return { on: there ? `party:${there.id}` : close.length > 0 ? "" : "new", name, phone: fine(phone, "phone"), email: fine(email, "email") };
}

// ---- the card ----
export async function spokenChoices(env: Env, q: SpokenQuote, fields: CardField[]): Promise<CardField[]> {
  const who: Array<{ value: string; label: string }> = [];
  if (q.newCustomer) {
    const near = await nearParties(env, q.newCustomer.name, "customer"), on = partyOf(q.newCustomer.on);
    const all = [...near.sure, ...near.maybe], held = on !== null && !all.some((p) => p.id === on) ? await partyProfile(env, on) : null;
    if (q.newCustomer.on === "") who.push({ value: "", label: "Not said yet" });
    who.push({ value: "new", label: `New: ${q.newCustomer.name}` }, ...[...(held ? [held] : []), ...all].slice(0, 8).map((p) => ({ value: `party:${p.id}`, label: `${p.name}, on your books` })));
  }
  return fields.map((f) => (f.kind !== "choice" ? f : { ...f, options: f.path === "newCustomer.on" ? who : Object.entries(PRICES_ARE).filter(([v]) => v !== "" || q.pricesAre === "").map(([value, label]) => ({ value, label })) }));
}
/** "40 m²", "8 hours", and just "3" for things that are counted. */
const unitWords = (l: SaidLine): string => {
  if (!l.unit || l.unit === "each") return "";
  if (/^m[23]$/.test(l.unit)) return ` m${l.unit === "m2" ? "²" : "³"}`;
  if (!/^[a-z]{3,}$/i.test(l.unit) || l.quantityMilli === 1000 || /s$/i.test(l.unit)) return ` ${/^[a-z]{3,}$/i.test(l.unit) ? l.unit.toLowerCase() : l.unit}`;
  return ` ${l.unit.toLowerCase()}${/(?:x|ch|sh)$/i.test(l.unit) ? "es" : "s"}`;
};
/** "44 m² at R391.48", "3 rolls at R747.59", or only the price of a single thing. */
export function lineWords(l: SaidLine, price: string | null): string {
  const q = l.quantityMilli === 1000 && (!l.unit || l.unit === "each") ? "" : `${l.quantityMilli / 1000}${unitWords(l)}`, said = price ?? "price not said yet";
  return q ? (price === null ? `${q}, ${said}` : `${q} at ${said}`) : said;
}
interface Line { label: string; value: string; at?: string }
/** The lines of the card. [money] and [day] are the card's own way of writing them. */
export async function spokenCard(env: Env, p: SpokenQuote & { lines: SaidLine[]; issuedOn: string; validUntil?: string; reference?: string; depositPercent?: number; totals?: Totals }, customer: string, money: (minor: number) => string, day: (iso: string) => string): Promise<Line[]> {
  const out: Line[] = [], w = p.newCustomer, are = p.pricesAre;
  if (w) {
    const id = partyOf(w.on), there = id === null ? null : await partyProfile(env, id);
    out.push({ label: "Customer", value: there ? `${there.name}, on your books` : w.on === "new" ? `${w.name}, new on your books` : `${w.name}: new, or somebody you have?`, at: "newCustomer" });
    if (w.phone) out.push({ label: "Phone", value: w.phone });
    if (w.email) out.push({ label: "Email", value: w.email });
  } else out.push({ label: "Customer", value: customer });
  out.push({ label: "Date", value: day(p.issuedOn), at: "issuedOn" });
  if (p.validUntil) out.push({ label: "Valid until", value: day(p.validUntil), at: "validUntil" });
  if (p.reference) out.push({ label: "Reference", value: p.reference, at: "reference" });
  p.lines.forEach((l, i) => {
    out.push({ label: l.description, value: lineWords(l, l.unitPriceMinor === 0 ? null : money(l.unitPriceMinor)), at: `lines.${i}` });
  });
  if (p.depositPercent !== undefined) { const d = p.totals && are !== undefined && are !== "" ? depositOf(quoteLines(p.lines, are)!, p.depositPercent) : null; out.push({ label: "Deposit", value: p.depositPercent === 0 ? "None" : `${p.depositPercent}%${d ? `, ${money(d.grossMinor)}` : ""} to start` }); }
  if (are !== undefined) out.push({ label: "The prices", value: PRICES_ARE[are], at: "pricesAre" });
  const t = p.totals;
  if (t) {
    out.push({ label: "Before VAT", value: money(t.netMinor) }, { label: "VAT", value: money(t.taxMinor) }, { label: "Total", value: money(t.grossMinor) });
    const said = p.lines.reduce((n, l) => n + Math.round((l.quantityMilli * l.unitPriceMinor) / 1000), 0);
    if (are === "incl_vat" && said !== t.grossMinor) out.push({ label: "Rounding", value: `As said it comes to ${money(said)}. A price before VAT is a whole number of cents, so the quote is ${money(Math.abs(said - t.grossMinor))} ${t.grossMinor < said ? "less" : "more"}` });
  }
  const needs = stillToSay(p, p.lines);
  if (needs.length) out.push({ label: "Still to say", value: needs.join("; ") });
  return out;
}
