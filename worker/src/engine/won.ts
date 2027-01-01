// AFTER THE YES (docs/decisions/after-the-yes.md). Pierre, 2026-12-27: "What happens after approval", and of the deposit: "I normally take 80% deposit upfront, this should be editable". What an accepted quotation still has to become: a deposit invoice (or the whole of it at once), the job, and the
// balance. Everything is worked out here from the quotation the customer took; nothing is typed again. Nothing is stored about how far it is: that is DERIVED from the invoices that name the quotation and the job it is tied to.
//  - An invoice for PART of a quotation has one line for each VAT rate ("Deposit of 80% on quotation #13: ..."), and keeps in its terms which quotation, which part, and what of each product it stands for (`share`), so that sales by product still know what was sold.
//  - The parts of a quotation come to the quotation, to the cent. VAT is rounded on each line, so the split is chosen such that the deposit and the balance add up again (deposit.ts).
//  - A credited or reversed invoice no longer counts, so what it was for can be invoiced again.
import type { Env } from "../types";
import { lastDay, nextDay } from "./job-days";
import { once } from "./once";
import { planMaterial } from "./quote-order";
import { oneOfMany } from "./once";
import { atomically } from "../atomic";
import { requireOpenTaxPeriod } from "./business";
import { creditsOf } from "./credits";
import { addLines, partOf, USUAL_DEPOSIT, type Group } from "./deposit";
import { EngineError } from "./errors";
import { linkToJob, recordDocument, type Ctx } from "./facts";
import { jobOrThrow } from "./jobs";
import { isEffective, outstandingForDocument } from "./ledger";
import { documentTotals, lineNetMinor, type Totals } from "./money";
import { partyProfile } from "./parties";
import { checkDate, quotationLineItems, quotationLines, quotationSummary, type QuotationSummary, type QuoteLine } from "./quotations";
import { offerOf, optionName } from "./quote-other";
import { madeOf } from "./quote-reopen";
import type { OrderLineItem } from "./stock";

export type InvoicePart = "deposit" | "balance" | "full";
/** What of one quoted line an invoice for part of the quotation stands for. */
export interface Share { description: string; itemId: number | null; quantityMilli: number; netMinor: number }
export interface QuoteInvoiceInput { quotationId: number; part: InvoicePart; percent?: number; amountMinor?: number; issuedOn: string; dueOn?: string; lines?: QuoteLine[]; lineItems?: OrderLineItem[]; totals?: Totals; basedOn?: { invoicedMinor: number } }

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
  type Made = { id: number; number: number | null; issued_on: string; terms_json: string; q: number };
  const read = (one: boolean) => many<Made>(env, `SELECT d.id, n.number, d.issued_on, d.terms_json, json_extract(d.terms_json, '$.quotation.id') AS q FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.kind = 'invoice' AND json_extract(d.terms_json, '$.quotation.id') ${one ? "= ?" : "IS NOT NULL"} ORDER BY d.id`, ...(one ? [quotationId] : []));
  const docs = await oneOfMany<readonly Made[]>(env, "invoices of a quotation", quotationId, () => read(true), async () => { const out = new Map<number, Made[]>(); for (const d of await read(false)) { const l = out.get(d.q); if (l) l.push(d); else out.set(d.q, [d]); } return out; }, []);
  for (const d of docs) {
    if (!(await isEffective(env, "document", d.id))) continue;
    const q = parse(d.terms_json).quotation as { part: InvoicePart; percent?: number }, lines = await quotationLines(env, d.id);
    let credited = 0; for (const c of await creditsOf(env, d.id)) credited += documentTotals(await quotationLines(env, c.documentId)).grossMinor;
    out.push({ id: d.id, number: d.number, part: q.part, percent: q.percent ?? null, issuedOn: d.issued_on, grossMinor: documentTotals(lines).grossMinor, creditedMinor: credited, outstandingMinor: await outstandingForDocument(env, d.id) });
  }
  return out;
}
/** What of the quotation is still to be invoiced, for each VAT rate on it. */
async function stillOpen(env: Env, lines: readonly QuoteLine[], invoices: readonly QuoteInvoice[]): Promise<Group[]> {
  const m = new Map<number, Group>(); addLines(m, lines, 1);
  for (const i of invoices) { addLines(m, await quotationLines(env, i.id), -1); for (const c of await creditsOf(env, i.id)) addLines(m, await quotationLines(env, c.documentId), 1); }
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
/** The day they said yes. */
export const acceptedOn = async (env: Env, id: number): Promise<string | null> => (await many<{ on_day: string }>(env, "SELECT substr(occurred_at, 1, 10) AS on_day FROM eng_event WHERE type = 'quotation.accepted' AND json_extract(payload_json, '$.documentId') = ? ORDER BY id DESC LIMIT 1", id))[0]?.on_day ?? null;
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
/** The percentage to start from on an invoice: the one asked for last, or the usual one. */
export async function usualDeposit(env: Env): Promise<number> {
  const last = (await many<{ p: number | null }>(env, "SELECT json_extract(terms_json, '$.quotation.percent') AS p FROM eng_document WHERE kind = 'invoice' AND json_extract(terms_json, '$.quotation.percent') IS NOT NULL ORDER BY id DESC LIMIT 1"))[0]?.p;
  return whole(last, 1, 99) ? last : USUAL_DEPOSIT;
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
  for (const { group: g, netMinor: net, roundingMinor } of partOf(open, target, v.amountMinor !== undefined)) {
    const words = v.part === "deposit" ? `Deposit${v.percent !== undefined ? ` of ${v.percent}%` : ""} on quotation #${no}` : `Balance of quotation #${no}`;
    lines.push({ description: `${words}: ${what}${rates ? (g.taxBp === 0 ? " (the part without VAT)" : ` (the part with ${g.taxBp / 100}% VAT)`) : ""}`, quantityMilli: 1000, unit: null, unitPriceMinor: net, taxBp: g.taxBp });
    if (roundingMinor) lines.push({ description: "Rounding", quantityMilli: 1000, unit: null, unitPriceMinor: 1, taxBp: g.taxBp });
    // what of each quoted line this is, so that it adds up to the line exactly: each takes its part of the running total
    const of = quoted.map((l, k) => ({ l, itemId: items.find((x) => x.lineNo === k + 1)?.itemId ?? null, net: lineNetMinor(l.quantityMilli, l.unitPriceMinor) })).filter((x) => x.l.taxBp === g.taxBp), sum = of.reduce((t, x) => t + x.net, 0);
    let run = 0, given = 0;
    for (const x of of) { run += x.net; const upTo = sum > 0 ? Math.round((net * run) / sum) : 0; share.push({ description: x.l.description, itemId: x.itemId, quantityMilli: sum > 0 ? Math.round((x.l.quantityMilli * net) / sum) : 0, netMinor: upTo - given }); given = upTo; }
  }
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
const FRESH_DAYS = 21, ARRIVE_DAYS = 2, FORGOTTEN_DAYS = 60;
/** Quotations that wait for somebody: the customer said yes on their page and nobody approved it, accepted with nothing made from them yet, or the job marked done with part still to be invoiced. */
export type Waiting = "said_yes" | "nothing_yet" | "material" | "job" | "days" | "arrive" | "finish" | "planned" | "balance";
export interface WonItem { what: Waiting; taken: string | null; id: number; number: number; customer: string; grossMinor: number; leftMinor: number; /** The deposit, or all of it, is in. */ paid: boolean; /** The job made of it, and its days. */ jobId?: number; from?: string; to?: string }
/** Every quotation a customer said yes to that still needs somebody, and for what. One that is on its way is never left out because a step was done: it stays until the work is planned, the material is dealt with and all of it is invoiced (Pierre, 2026-12-28: "after the 80% deposit request was sent, the path went dead"). */
export const wonWaiting = (env: Env, today: string): Promise<WonItem[]> => once(env, `won waiting ${today}`, () => readWaiting(env, today));
async function readWaiting(env: Env, today: string): Promise<WonItem[]> {
  const out: WonItem[] = [], since = new Date(Date.parse(`${today}T00:00:00Z`) - FRESH_DAYS * 86_400_000).toISOString().slice(0, 10);
  // the customer pressed yes on their page and nobody has approved it: the newest first
  for (const e of await many<{ id: number; option: number }>(env, "SELECT json_extract(payload_json, '$.documentId') AS id, json_extract(payload_json, '$.option') AS option FROM eng_event WHERE type = 'quotation.chosen' AND substr(occurred_at, 1, 10) >= ? ORDER BY id DESC", since)) {
    const q = await quotationSummary(env, e.id); if (!q || q.status !== "open") continue;
    const { other } = await offerOf(env, q.id), lines = await quotationLines(env, q.id), took = other && e.option === 2 ? other.lines : lines;
    out.push({ what: "said_yes", paid: false, taken: other ? optionName({ lines: took }, { lines: took === lines ? other.lines : lines }) : null, id: q.id, number: q.number ?? q.id, customer: (await partyProfile(env, q.partyId))?.name ?? "A customer", grossMinor: documentTotals(took).grossMinor, leftMinor: 0 });
  }
  for (const e of await many<{ id: number; at: string }>(env, "SELECT json_extract(payload_json, '$.documentId') AS id, substr(occurred_at, 1, 10) AS at FROM eng_event WHERE type = 'quotation.accepted' ORDER BY id")) {
    const q = await quotationSummary(env, e.id); if (!q || !(await isEffective(env, "document", q.id))) continue;
    const made = await invoicesOf(env, q.id), left = q.grossMinor - made.reduce((t, i) => t + i.grossMinor - i.creditedMinor, 0), step = await nextStep(env, q, e.at, since, today, made, left);
    if (step) out.push({ ...step, taken: null, id: q.id, number: await knownNumber(env, q), customer: (await partyProfile(env, q.partyId))?.name ?? "A customer", grossMinor: q.grossMinor, leftMinor: left });
  }
  return out;
}
async function nextStep(env: Env, q: QuotationSummary, acceptedOn: string, since: string, today: string, made: Awaited<ReturnType<typeof invoicesOf>>, left: number): Promise<Pick<WonItem, "what" | "paid" | "jobId" | "from" | "to"> | null> {
  const jobId = await jobOf(env, q.id), job = jobId === null ? null : await jobOrThrow(env, jobId), first = made.find((i) => i.part !== "balance" && i.creditedMinor < i.grossMinor), paid = first !== undefined && first.outstandingMinor === 0;
  // an invoice typed by hand for the same customer since: it may well be for this, so nothing is said about invoicing it again
  const byHand = async () => (await many(env, "SELECT 1 AS x FROM eng_document WHERE kind = 'invoice' AND party_id = ? AND issued_on >= ? AND json_extract(terms_json, '$.quotation.id') IS NULL LIMIT 1", q.partyId, acceptedOn)).length > 0;
  if (job?.completed) return left > 0 && (made.length > 0 || !(await byHand())) ? { what: "balance", paid } : null;
  if (!made.length && job === null) return acceptedOn >= since && !(await byHand()) ? { what: "nothing_yet", paid } : null;
  if (job?.cancelled) return null;
  // paid, and the material was never dealt with. A job planned after the money came in means that somebody passed that step by.
  const ids = made.map((i) => i.id), pays = ids.length ? (await many<{ d: string | null; m: number | null }>(env, `SELECT MAX(mm.occurred_on) AS d, MAX(a.event_id) AS m FROM eng_allocation a JOIN eng_money_movement mm ON mm.id = a.movement_id WHERE a.document_id IN (${ids.map(() => "?").join(",")})`, ...ids))[0] : null;
  const fresh = [...made.map((i) => i.issuedOn), pays?.d ?? ""].sort().pop()! >= since, planned = jobId === null ? null : (await many<{ e: number }>(env, "SELECT event_id AS e FROM eng_job_link WHERE document_id = ?", q.id))[0]?.e ?? null;
  if (fresh && paid && (planned === null || (pays?.m ?? 0) > planned)) { const m = await planMaterial(env, { quotationId: q.id }); if (!m.made.length && m.rows.some((r) => r.toBuyMilli > 0 && r.asks !== "price" && !r.local)) return { what: "material", paid }; }
  if (job === null) return fresh && !(paid && left <= 0) ? { what: "job", paid } : null;   // all of it paid and never a job: it was only supplied
  // the job is planned: it comes back when it has no days, when material is still on its way as it starts, and on its last day (Pierre, 2026-12-28: "the job itself goes nowhere")
  const on = { paid, jobId: jobId!, ...(job.scheduledOn ? { from: job.scheduledOn, to: lastDay(job)! } : {}) };
  if (job.scheduledOn === null) return { what: "days", ...on };
  if (today > nextDay(lastDay(job)!, FORGOTTEN_DAYS)) return null;   // it is only an overdue job now, and said as one
  if (today >= lastDay(job)!) return { what: "finish", ...on };
  if (today >= nextDay(job.scheduledOn, -ARRIVE_DAYS) && (await planMaterial(env, { quotationId: q.id })).rows.some((r) => r.comingMilli > 0)) return { what: "arrive", ...on };
  return { what: "planned", ...on };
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
