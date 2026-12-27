// AFTER THE YES (docs/decisions/after-the-yes.md). Pierre, 2026-12-27: "What happens after approval", and of the deposit: "I normally take 80% deposit upfront, this should be editable". What an accepted quotation still has to become: a deposit invoice (or the whole of it at once), the job, and the
// balance. Everything is worked out here from the quotation the customer took; nothing is typed again. Nothing is stored about how far it is: that is DERIVED from the invoices that name the quotation and the job it is tied to.
//  - An invoice for PART of a quotation has one line for each VAT rate ("Deposit of 80% on quotation #13: ..."), and keeps in its terms which quotation, which part, and what of each product it stands for (`share`), so that sales by product still know what was sold.
//  - The parts of a quotation come to the quotation, to the cent. VAT is rounded on each line, so the split is chosen such that the deposit and the balance add up again (splitGroup, restOf).
//  - A credited or reversed invoice no longer counts, so what it was for can be invoiced again.
import type { Env } from "../types";
import { atomically } from "../atomic";
import { requireOpenTaxPeriod } from "./business";
import { creditsOf } from "./credits";
import { EngineError } from "./errors";
import { linkToJob, recordDocument, type Ctx } from "./facts";
import { jobOrThrow } from "./jobs";
import { isEffective, outstandingForDocument } from "./ledger";
import { documentTotals, lineNetMinor, lineTaxMinor, lineTotals, type Totals } from "./money";
import { partyProfile } from "./parties";
import { checkDate, quotationLineItems, quotationLines, quotationSummary, type QuotationSummary, type QuoteLine } from "./quotations";
import { offerOf, optionName } from "./quote-other";
import { madeOf } from "./quote-reopen";
import type { OrderLineItem } from "./stock";

export type InvoicePart = "deposit" | "balance" | "full";
/** What of one quoted line an invoice for part of the quotation stands for. */
export interface Share { description: string; itemId: number | null; quantityMilli: number; netMinor: number }
export interface QuoteInvoiceInput { quotationId: number; part: InvoicePart; percent?: number; amountMinor?: number; issuedOn: string; dueOn?: string; lines?: QuoteLine[]; lineItems?: OrderLineItem[]; totals?: Totals; basedOn?: { invoicedMinor: number } }
/** What the business asks for when it has not asked for anything yet; after that, what it asked for last. */
export const USUAL_DEPOSIT = 80;

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s) as unknown; return isObj(v) ? v : {}; } catch { return {}; } };

export function checkQuoteInvoice(v: unknown, today: string): { ok: true; value: QuoteInvoiceInput } | { ok: false; reason: string } {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = Object.keys(v).find((k) => !["quotationId", "part", "percent", "amountMinor", "issuedOn", "dueOn", "lines", "lineItems", "totals", "basedOn"].includes(k));
  if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.quotationId, 1)) return { ok: false, reason: "quotationId must be a record number" };
  if (v.part !== "deposit" && v.part !== "balance" && v.part !== "full") return { ok: false, reason: "part must be deposit, balance or full" };
  const out: QuoteInvoiceInput = { quotationId: v.quotationId, part: v.part, issuedOn: today };
  if (v.part === "deposit") {
    if ((v.percent === undefined) === (v.amountMinor === undefined)) return { ok: false, reason: "say how much the deposit is: a percent, or an amount" };
    if (v.percent !== undefined) { if (!whole(v.percent, 1, 99)) return { ok: false, reason: "the deposit must be a whole percentage from 1 to 99" }; out.percent = v.percent; }
    if (v.amountMinor !== undefined) { if (!whole(v.amountMinor, 1)) return { ok: false, reason: "amountMinor must be a whole number of cents, at least 1" }; out.amountMinor = v.amountMinor; }
  } else if (v.percent !== undefined || v.amountMinor !== undefined) return { ok: false, reason: "only a deposit takes a percent or an amount" };
  if (v.issuedOn !== undefined) { const d = checkDate(v.issuedOn, "issuedOn"); if (!d.ok) return d; out.issuedOn = d.value; }
  if (v.dueOn !== undefined) { const d = checkDate(v.dueOn, "dueOn"); if (!d.ok) return d; if (d.value < out.issuedOn) return { ok: false, reason: "the due date is before the invoice's date" }; out.dueOn = d.value; }
  // what was worked out when it was asked for travels with it and is worked out again before anything is recorded
  if (v.lines !== undefined) { if (!Array.isArray(v.lines)) return { ok: false, reason: "lines must be a list" }; out.lines = v.lines as QuoteLine[]; }
  if (v.lineItems !== undefined) { if (!Array.isArray(v.lineItems)) return { ok: false, reason: "lineItems must be a list" }; out.lineItems = v.lineItems as OrderLineItem[]; }
  if (v.totals !== undefined) { if (!isObj(v.totals)) return { ok: false, reason: "totals must be an object" }; out.totals = v.totals as unknown as Totals; }
  if (v.basedOn !== undefined) { if (!isObj(v.basedOn) || !whole(v.basedOn.invoicedMinor, 0)) return { ok: false, reason: "basedOn must say what was invoiced before" }; out.basedOn = { invoicedMinor: v.basedOn.invoicedMinor }; }
  return { ok: true, value: out };
}

// ---- how far it is, derived ----
export interface QuoteInvoice { id: number; number: number | null; part: InvoicePart; percent: number | null; issuedOn: string; grossMinor: number; creditedMinor: number; outstandingMinor: number }
/** The invoices made from a quotation that still stand, oldest first. */
export async function invoicesOf(env: Env, quotationId: number): Promise<QuoteInvoice[]> {
  const out: QuoteInvoice[] = [];
  for (const d of await many<{ id: number; number: number | null; issued_on: string; terms_json: string }>(env, "SELECT d.id, n.number, d.issued_on, d.terms_json FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.kind = 'invoice' AND json_extract(d.terms_json, '$.quotation.id') = ? ORDER BY d.id", quotationId)) {
    if (!(await isEffective(env, "document", d.id))) continue;
    const q = parse(d.terms_json).quotation as { part: InvoicePart; percent?: number }, lines = await quotationLines(env, d.id);
    let credited = 0; for (const c of await creditsOf(env, d.id)) credited += documentTotals(await quotationLines(env, c.documentId)).grossMinor;
    out.push({ id: d.id, number: d.number, part: q.part, percent: q.percent ?? null, issuedOn: d.issued_on, grossMinor: documentTotals(lines).grossMinor, creditedMinor: credited, outstandingMinor: await outstandingForDocument(env, d.id) });
  }
  return out;
}
interface Group { taxBp: number; netMinor: number; taxMinor: number }
const add = (m: Map<number, Group>, lines: readonly QuoteLine[], sign: 1 | -1): void => { for (const l of lines) { const t = lineTotals(l), g = m.get(l.taxBp) ?? { taxBp: l.taxBp, netMinor: 0, taxMinor: 0 }; g.netMinor += sign * t.netMinor; g.taxMinor += sign * t.taxMinor; m.set(l.taxBp, g); } };
/** What of the quotation is still to be invoiced, for each VAT rate on it. */
async function stillOpen(env: Env, lines: readonly QuoteLine[], invoices: readonly QuoteInvoice[]): Promise<Group[]> {
  const m = new Map<number, Group>(); add(m, lines, 1);
  for (const i of invoices) { add(m, await quotationLines(env, i.id), -1); for (const c of await creditsOf(env, i.id)) add(m, await quotationLines(env, c.documentId), 1); }
  return [...m.values()].filter((g) => g.netMinor + g.taxMinor > 0);
}
/** The number the customer knows it by: taking the second of two options makes a new version in the same step, and they only ever saw the one before it. */
export async function knownNumber(env: Env, q: QuotationSummary): Promise<number> {
  if (q.supersedes === null || q.status !== "accepted") return q.number ?? q.id;
  const at = async (type: string): Promise<number | null> => (await many<{ id: number }>(env, "SELECT id FROM eng_event WHERE type = ? AND json_extract(payload_json, '$.documentId') = ? ORDER BY id LIMIT 1", type, q.id))[0]?.id ?? null;
  const revised = await at("quotation.revised"), accepted = await at("quotation.accepted");
  return revised !== null && accepted === revised + 1 ? (await quotationSummary(env, q.supersedes))?.number ?? q.number ?? q.id : q.number ?? q.id;
}
/** The quotation as it stands, whichever of its versions is asked for. */
export async function standing(env: Env, id: number): Promise<QuotationSummary> {
  let q = await quotationSummary(env, id);
  if (!q) throw new EngineError("not_found", "There is no such quotation.");
  for (let n = 0; q.supersededBy !== null && n < 1000; n++) q = (await quotationSummary(env, q.supersededBy)) ?? q;
  return q;
}
export async function jobOf(env: Env, documentId: number): Promise<number | null> {
  const j = (await many<{ job_id: number }>(env, "SELECT job_id FROM eng_job_link WHERE document_id = ?", documentId))[0];
  return j ? Number(j.job_id) : null;
}
/** What was agreed, in a few words: the name the option went by. */
export async function whatWasTaken(env: Env, q: QuotationSummary, lines: readonly QuoteLine[]): Promise<string> {
  const me = { lines, made: await madeOf(env, q.id, lines.length) }, beside = (await offerOf(env, q.id)).other;
  if (beside) return optionName(me, beside);
  return optionName(me, q.supersedes !== null && (await offerOf(env, q.supersedes)).other ? { lines: await quotationLines(env, q.supersedes) } : null);
}
/** The percentage asked for last on a quotation, or the usual one. */
export async function usualDeposit(env: Env): Promise<number> {
  const last = (await many<{ p: number | null }>(env, "SELECT json_extract(terms_json, '$.quotation.percent') AS p FROM eng_document WHERE kind = 'invoice' AND json_extract(terms_json, '$.quotation.percent') IS NOT NULL ORDER BY id DESC LIMIT 1"))[0]?.p;
  return whole(last, 1, 99) ? last : USUAL_DEPOSIT;
}

// ---- the split ----
const gross = (net: number, bp: number): number => net + lineTaxMinor(net, bp);
/** The amount before VAT, nearest to [near], that comes to exactly [target] with VAT; null when no whole cent does (about one amount in eight at 15%). */
export function reach(target: number, bp: number, near: number): number | null {
  for (let d = 0; d <= 4; d++) for (const n of d === 0 ? [near] : [near - d, near + d]) if (n >= 1 && gross(n, bp) === target) return n;
  return null;
}
const before = (target: number, bp: number): number => Math.round((target * 10000) / (10000 + bp));
/** How much of a group to ask for now, before VAT, near [target] with VAT. An amount a person named is asked for exactly where a whole cent gives it ([exact]); a percentage moves by a few cents at most, so that the two parts carry the very VAT of the whole. */
export function splitGroup(g: Group, target: number, exact = false): number {
  const all = g.netMinor + g.taxMinor, start = Math.min(Math.max(before(target, g.taxBp), 1), Math.max(1, g.netMinor - 1));
  if (exact) for (const t of [target, target - 1, target + 1]) { const n = reach(t, g.taxBp, start); if (n !== null && n < g.netMinor) return n; }
  for (let d = 0; d <= 60; d++) for (const n of d === 0 ? [start] : [start + d, start - d]) if (n >= 1 && n < g.netMinor && gross(n, g.taxBp) + gross(g.netMinor - n, g.taxBp) === all) return n;
  return start;
}
/** All that is left of a group: its amount before VAT, and one cent of rounding where no amount with VAT comes to it exactly. */
export function restOf(g: Group): { netMinor: number; roundingMinor: 0 | 1 } {
  const all = g.netMinor + g.taxMinor, n = reach(all, g.taxBp, g.netMinor); if (n !== null) return { netMinor: n, roundingMinor: 0 };
  const m = reach(all - 1, g.taxBp, g.netMinor); return m !== null ? { netMinor: m, roundingMinor: 1 } : { netMinor: Math.max(1, g.netMinor), roundingMinor: 0 };
}

export interface QuotePlan { quotation: QuotationSummary; lines: QuoteLine[]; lineItems: OrderLineItem[]; share: Share[]; totals: Totals; invoicedMinor: number; dueOn: string | null }
/** What an invoice from this quotation would say, or why there cannot be one: run when it is asked for and again when it is approved. */
export async function planQuoteInvoice(env: Env, v: QuoteInvoiceInput): Promise<QuotePlan> {
  const q = await quotationSummary(env, v.quotationId);
  if (!q) throw new EngineError("not_found", "There is no such quotation.");
  if (q.status !== "accepted") throw new EngineError("invalid_state", q.status === "superseded" ? "That quotation was replaced by a newer one, so invoice the one the customer accepted." : "The customer has not accepted that quotation yet, so there is nothing to invoice from it.");
  await requireOpenTaxPeriod(env, v.issuedOn, "An invoice");
  const quoted = await quotationLines(env, q.id), items = await quotationLineItems(env, q.id), done = await invoicesOf(env, q.id), open = await stillOpen(env, quoted, done);
  const standingInvoices = done.filter((i) => i.creditedMinor < i.grossMinor), invoicedMinor = done.reduce((t, i) => t + i.grossMinor - i.creditedMinor, 0), left = open.reduce((t, g) => t + g.netMinor + g.taxMinor, 0);
  if (left <= 0) throw new EngineError("invalid_state", "Everything on that quotation has been invoiced already.");
  const first = standingInvoices[0];
  if (first && v.part !== "balance") throw new EngineError("invalid_state", `Invoice #${first.number ?? first.id} was already made from that quotation. What is left goes on an invoice for the balance.`);
  if (!first && v.part === "balance") throw new EngineError("invalid_state", "Nothing was invoiced from that quotation yet, so there is no balance. Invoice the deposit, or all of it.");
  let dueOn = v.dueOn ?? null;
  if (dueOn === null) { const days = (await partyProfile(env, q.partyId))?.contact.paymentTermsDays; if (v.part === "deposit") dueOn = v.issuedOn; else if (days !== undefined) { const t = new Date(`${v.issuedOn}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + Number(days)); dueOn = t.toISOString().slice(0, 10); } }
  if (v.part === "full") return { quotation: q, lines: quoted, lineItems: items, share: [], totals: documentTotals(quoted), invoicedMinor, dueOn };

  const target = v.part === "balance" ? left : v.amountMinor ?? Math.round((left * v.percent!) / 100);
  if (target >= left && v.part === "deposit") throw new EngineError("invalid_input", "That is all of it or more, so it is not a deposit. Invoice the whole quotation instead.");
  const what = await whatWasTaken(env, q, quoted), no = await knownNumber(env, q), rates = open.length > 1, lines: QuoteLine[] = [], share: Share[] = [];
  let still = target;
  open.forEach((g, i) => {
    const all = g.netMinor + g.taxMinor, part = i === open.length - 1 ? Math.min(still, all) : Math.min(all, Math.round((target * all) / left));
    const rest = part >= all ? restOf(g) : null, net = rest ? rest.netMinor : splitGroup(g, part, v.amountMinor !== undefined);
    still -= gross(net, g.taxBp);
    const words = v.part === "deposit" ? `Deposit${v.percent !== undefined ? ` of ${v.percent}%` : ""} on quotation #${no}` : `Balance of quotation #${no}`;
    lines.push({ description: `${words}: ${what}${rates ? (g.taxBp === 0 ? " (the part without VAT)" : ` (the part with ${g.taxBp / 100}% VAT)`) : ""}`, quantityMilli: 1000, unit: null, unitPriceMinor: net, taxBp: g.taxBp });
    if (rest?.roundingMinor) lines.push({ description: "Rounding", quantityMilli: 1000, unit: null, unitPriceMinor: 1, taxBp: g.taxBp });
    // what of each quoted line this is, so that it adds up to the line exactly: each takes its part of the running total
    const of = quoted.map((l, k) => ({ l, itemId: items.find((x) => x.lineNo === k + 1)?.itemId ?? null, net: lineNetMinor(l.quantityMilli, l.unitPriceMinor) })).filter((x) => x.l.taxBp === g.taxBp), sum = of.reduce((t, x) => t + x.net, 0);
    let run = 0, given = 0;
    for (const x of of) { run += x.net; const upTo = sum > 0 ? Math.round((net * run) / sum) : 0; share.push({ description: x.l.description, itemId: x.itemId, quantityMilli: sum > 0 ? Math.round((x.l.quantityMilli * net) / sum) : 0, netMinor: upTo - given }); given = upTo; }
  });
  return { quotation: q, lines, lineItems: [], share, totals: documentTotals(lines), invoicedMinor, dueOn };
}

/** Records it, through the one way a document is written, and ties it to the job when the quotation has one. */
export async function invoiceQuotation(env: Env, v: QuoteInvoiceInput, ctx: Ctx): Promise<{ documentId: number; number: number; eventId: number }> {
  const body = async (tx: Env) => {
    const p = await planQuoteInvoice(tx, v), q = p.quotation;
    const doc = await recordDocument(tx, { kind: "invoice", direction: "sell", partyId: q.partyId, currency: q.currency, reference: null, issuedOn: v.issuedOn, terms: { ...(p.dueOn ? { dueOn: p.dueOn } : {}), ...(p.lineItems.length ? { lineItems: p.lineItems } : {}), quotation: { id: q.id, part: v.part, ...(v.percent !== undefined ? { percent: v.percent } : {}), ...(p.share.length ? { share: p.share } : {}) } }, lines: p.lines }, ctx);
    const jobId = await jobOf(tx, q.id);
    if (jobId !== null && !(await jobOrThrow(tx, jobId)).cancelled) await linkToJob(tx, { jobId, documentId: doc.id }, ctx);
    return { documentId: doc.id, number: doc.number, eventId: doc.eventId };
  };
  return (env as unknown as { __atomic?: boolean }).__atomic ? body(env) : atomically(env, body);
}

/** How long a yes with nothing done about it is mentioned: an older one was dealt with some other way. */
const FRESH_DAYS = 21;
/** Accepted quotations that wait for somebody: nothing made from them yet, or the job marked done with part still to be invoiced. */
export async function wonWaiting(env: Env, today: string): Promise<Array<{ what: "nothing_yet" | "balance"; id: number; number: number; customer: string; grossMinor: number; leftMinor: number }>> {
  const out = [], since = new Date(Date.parse(`${today}T00:00:00Z`) - FRESH_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const e of await many<{ id: number; at: string }>(env, "SELECT json_extract(payload_json, '$.documentId') AS id, substr(occurred_at, 1, 10) AS at FROM eng_event WHERE type = 'quotation.accepted' ORDER BY id")) {
    const q = await quotationSummary(env, e.id); if (!q || !(await isEffective(env, "document", q.id))) continue;
    const made = await invoicesOf(env, q.id), jobId = await jobOf(env, q.id), left = q.grossMinor - made.reduce((t, i) => t + i.grossMinor - i.creditedMinor, 0);
    const what = !made.length && jobId === null ? (e.at >= since && !(await many(env, "SELECT 1 AS x FROM eng_document WHERE kind = 'invoice' AND party_id = ? AND issued_on >= ? LIMIT 1", q.partyId, e.at)).length ? "nothing_yet" as const : null) : made.length && left > 0 && jobId !== null && (await jobOrThrow(env, jobId)).completed ? "balance" as const : null;
    if (what) out.push({ what, id: q.id, number: await knownNumber(env, q), customer: (await partyProfile(env, q.partyId))?.name ?? "A customer", grossMinor: q.grossMinor, leftMinor: left });
  }
  return out;
}

/** The words under an invoice for part of a quotation: what the whole came to, what was invoiced before, and what is still to come after this one. */
export async function partWords(env: Env, documentId: number, rand: (minor: number) => string): Promise<{ notes: string[]; work: Array<{ description: string; quantityMilli: number; unit: string | null }> } | null> {
  const from = await madeFrom(env, documentId); if (!from || from.part === "full") return null;
  const q = await quotationSummary(env, from.quotationId); if (!q) return null;
  const all = await invoicesOf(env, q.id), mine = all.findIndex((i) => i.id === documentId), no = await knownNumber(env, q);
  const earlier = mine < 0 ? [] : all.slice(0, mine).filter((i) => i.creditedMinor < i.grossMinor), rest = q.grossMinor - all.slice(0, mine + 1).reduce((t, i) => t + i.grossMinor - (i.id === documentId ? 0 : i.creditedMinor), 0);
  return {
    notes: [`Quotation #${no} came to ${rand(q.grossMinor)}.${earlier.map((i) => ` Invoiced before on invoice #${i.number ?? i.id}: ${rand(i.grossMinor - i.creditedMinor)}.`).join("")}${from.part === "deposit" && mine >= 0 && rest > 0 ? ` The balance of ${rand(rest)} is invoiced later.` : ""}`],
    work: (await quotationLines(env, q.id)).map((l) => ({ description: l.description, quantityMilli: l.quantityMilli, unit: l.unit })),
  };
}

/** What an invoice was made from, for the page that shows or prints it. */
export async function madeFrom(env: Env, documentId: number): Promise<{ quotationId: number; part: InvoicePart; percent: number | null; share: Share[] } | null> {
  const d = await env.OFFICE_DB.prepare("SELECT terms_json FROM eng_document WHERE id = ?").bind(documentId).first<{ terms_json: string }>(), q = d ? parse(d.terms_json).quotation : null;
  return isObj(q) && whole(q.id, 1) ? { quotationId: q.id, part: q.part as InvoicePart, percent: whole(q.percent, 1, 99) ? q.percent : null, share: Array.isArray(q.share) ? q.share as Share[] : [] } : null;
}
