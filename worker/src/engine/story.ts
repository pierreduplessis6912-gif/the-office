// WHAT THE ORB ANSWERS OPEN QUESTIONS FROM (docs/decisions/orb-ask.md): what was spent and where, a customer's statement, what sold and what it earned against an earlier period, and the story with one customer or supplier. Each reads the facts, works its
// figures out here and nowhere else, names the dates it covers and the records behind it, and says what it could not know. None of them says WHY something happened: they give what was written down and what the records show, and say when no reason is on record.
import type { Share } from "./won";
import type { Env } from "../types";
import { allBills } from "./bills";
import { openProblems } from "./deliveries";
import { EngineError } from "./errors";
import { allExpenses } from "./expenses";
import { findMessages } from "./inbox";
import { documentTotals, outstandingForParty, unappliedCreditForParty } from "./ledger";
import { memoriesAbout, MOMENT_CHANNEL, recall } from "./memory";
import { priceChange } from "./measures";
import { lineNetMinor } from "./money";
import { dayOf, sinceThen } from "./since";
import { partyProfile } from "./parties";
import { quotationLines } from "./quotations";
import type { ViewerContext } from "./records";
import { itemProfile, marginReport } from "./stock";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const doc = (id: number) => ({ kind: "document" as const, id });
const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const percent = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part * 1000) / whole) / 10 : null);

// ---- the words for a stretch of time ----
export const PERIOD_WORDS = ["today", "yesterday", "this_week", "last_week", "this_month", "last_month", "last_three_months", "last_six_months", "last_twelve_months", "last_two_years", "this_year", "last_year"] as const;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const iso = (d: Date): string => d.toISOString().slice(0, 10);
const at = (y: number, m: number, d: number): Date => new Date(Date.UTC(y, m, d));
/** A period word as dates, worked out from the business's today: a period that is still running ends today. Null for a word that is not one. */
export function periodOf(word: string, today: string): { from: string; to: string } | null {
  const [y, m, d] = today.split("-").map(Number), mo = m - 1, monday = d - ((at(y, mo, d).getUTCDay() + 6) % 7);
  switch (word) {
    case "today": return { from: today, to: today };
    case "yesterday": return { from: iso(at(y, mo, d - 1)), to: iso(at(y, mo, d - 1)) };
    case "this_week": return { from: iso(at(y, mo, monday)), to: today };
    case "last_week": return { from: iso(at(y, mo, monday - 7)), to: iso(at(y, mo, monday - 1)) };
    case "this_month": return { from: iso(at(y, mo, 1)), to: today };
    case "last_month": return { from: iso(at(y, mo - 1, 1)), to: iso(at(y, mo, 0)) };
    case "last_three_months": return { from: iso(at(y, mo - 2, 1)), to: today };
    case "this_year": return { from: `${y}-01-01`, to: today };
    case "last_year": return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    // whole months, the one that is running counted as one of them
    case "last_six_months": return { from: iso(at(y, mo - 5, 1)), to: today };
    case "last_twelve_months": return { from: iso(at(y, mo - 11, 1)), to: today };
    case "last_two_years": return { from: iso(at(y, mo - 23, 1)), to: today };
    default: {   // a month by its name is the last one of that name that has begun
      const k = MONTHS.indexOf(word); if (k < 0) return null;
      const year = k <= mo ? y : y - 1; return { from: iso(at(year, k, 1)), to: k === mo ? today : iso(at(year, k + 1, 0)) };
    }
  }
}
/** The same days one year earlier (29 February becomes the 28th), so part of a year is never held against a whole one. */
export function yearBefore(r: { from: string; to: string }): { from: string; to: string } {
  const back = (s: string) => { const [y, m, d] = s.split("-").map(Number), last = at(y - 1, m, 0).getUTCDate(); return iso(at(y - 1, m - 1, Math.min(d, last))); };
  return { from: back(r.from), to: back(r.to) };
}

// ---- what was spent, and with whom ----
export interface SpendRow { ref: { kind: "party"; id: number }; supplierName: string; totalMinor: number; billsMinor: number; expensesMinor: number; count: number; lastOn: string; records: Array<{ ref: { kind: "document"; id: number }; what: "bill" | "expense"; number: number | null; on: string; category: string; totalMinor: number }>; recordsShown: number }
export async function spend(env: Env, f: { from: string; to: string; supplierId?: number }) {
  const by = new Map<number, SpendRow>(), only = f.supplierId !== undefined ? { supplierId: f.supplierId } : {};
  const add = (supplierId: number, name: string | null, r: SpendRow["records"][number]) => {
    const row = by.get(supplierId) ?? { ref: { kind: "party", id: supplierId }, supplierName: name ?? `Supplier #${supplierId}`, totalMinor: 0, billsMinor: 0, expensesMinor: 0, count: 0, lastOn: r.on, records: [], recordsShown: 0 };
    row.totalMinor += r.totalMinor; row[r.what === "bill" ? "billsMinor" : "expensesMinor"] += r.totalMinor; row.count += 1; if (r.on > row.lastOn) row.lastOn = r.on;
    row.records.push(r); by.set(supplierId, row);
  };
  for (const b of await allBills(env, only)) if (b.status !== "voided" && b.invoicedOn >= f.from && b.invoicedOn <= f.to) add(b.supplierId, b.supplierName, { ref: doc(b.id), what: "bill", number: b.number, on: b.invoicedOn, category: b.category, totalMinor: b.grossMinor });
  for (const x of await allExpenses(env, { ...only, from: f.from, to: f.to, status: "recorded" })) add(x.supplierId, x.supplierName, { ref: doc(x.id), what: "expense", number: x.number, on: x.incurredOn, category: x.category, totalMinor: x.amountPaidMinor });
  const rows = [...by.values()].sort((a, b) => b.totalMinor - a.totalMinor || a.supplierName.localeCompare(b.supplierName));
  for (const r of rows) { r.records.sort((a, b) => b.on.localeCompare(a.on) || b.ref.id - a.ref.id); r.records = r.records.slice(0, f.supplierId !== undefined ? 30 : 5); r.recordsShown = r.records.length; }
  return { from: f.from, to: f.to, supplier: f.supplierId !== undefined ? (await partyProfile(env, f.supplierId))?.name ?? null : null, totalMinor: rows.reduce((t, r) => t + r.totalMinor, 0), supplierCount: rows.length, rows: rows.slice(0, 20), truncated: rows.length > 20, notes: ["Amounts include VAT. A bill counts on the day it is dated, paid or not."], measure: "spend" };
}

// ---- a customer's statement ----
export interface StatementLine { on: string; what: "invoice" | "debit_note" | "payment" | "credit" | "refund"; number: number | null; ref: { kind: "document" | "movement"; id: number }; chargeMinor: number; paidMinor: number; balanceMinor: number }
/** Every invoice, debit note, credit, payment and refund of one customer in date order with the balance after each. The closing balance is what they owe less any credit they still hold, the same figure the ledger gives. */
export async function statement(env: Env, partyId: number, range: { from: string; to: string }) {
  const p = await partyProfile(env, partyId); if (!p || !p.roles.includes("customer")) throw new EngineError("not_found", "There is no such customer, so there is no statement to give.");
  const all: Array<Omit<StatementLine, "balanceMinor"> & { eventId: number }> = [];
  for (const d of (await outstandingForParty(env, partyId)).documents) {
    const e = (await many<{ event_id: number }>(env, "SELECT event_id FROM eng_document WHERE id = ?", d.id))[0];
    all.push({ on: d.issuedOn, what: d.kind === "debit_note" ? "debit_note" : "invoice", number: d.number, ref: doc(d.id), chargeMinor: d.grossMinor, paidMinor: 0, eventId: e?.event_id ?? 0 });
  }
  // money out to a customer is only ever a refund, and the refund's own event says so (the same person may also be a supplier who was paid)
  const refunds = new Set((await many<{ id: number }>(env, "SELECT json_extract(payload_json, '$.refundMovementId') AS id FROM eng_event WHERE type IN ('credit.refunded', 'overpayment.refunded')")).map((r) => Number(r.id)));
  for (const m of await many<{ id: number; direction: string; amount_minor: number; occurred_on: string; method: string | null; event_id: number }>(env, "SELECT m.id, m.direction, m.amount_minor, m.occurred_on, m.method, m.event_id FROM eng_money_movement m WHERE m.party_id = ? AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.movement_id = m.id) ORDER BY m.id", partyId)) {
    if (m.direction === "in") all.push({ on: m.occurred_on, what: m.method === "credit" ? "credit" : "payment", number: m.id, ref: { kind: "movement", id: m.id }, chargeMinor: 0, paidMinor: m.amount_minor, eventId: m.event_id });
    else if (refunds.has(m.id)) all.push({ on: m.occurred_on, what: "refund", number: m.id, ref: { kind: "movement", id: m.id }, chargeMinor: m.amount_minor, paidMinor: 0, eventId: m.event_id });
  }
  all.sort((a, b) => a.on.localeCompare(b.on) || a.eventId - b.eventId);
  let balance = 0, openingMinor = 0; const lines: StatementLine[] = [];
  for (const { eventId: _e, ...l } of all) {
    if (l.on > range.to) continue;
    balance += l.chargeMinor - l.paidMinor;
    if (l.on < range.from) openingMinor = balance; else lines.push({ ...l, balanceMinor: balance });
  }
  const contact = p.contact;
  return { ref: { kind: "party" as const, id: partyId }, customer: p.name, address: contact.address ?? null, email: contact.email ?? null, phone: contact.phone ?? null, vatNumber: contact.vatNumber ?? null, from: range.from, to: range.to, openingMinor, lines, invoicedMinor: lines.reduce((t, l) => t + l.chargeMinor, 0), paidMinor: lines.reduce((t, l) => t + l.paidMinor, 0), closingMinor: balance, measure: "customer_statement" };
}
/** What the ledger says the same customer owes now, less the credit they hold: the statement's closing balance must equal it (tools/engine-story.test.js). */
export async function owedNow(env: Env, partyId: number): Promise<number> { return (await outstandingForParty(env, partyId)).totalMinor - (await unappliedCreditForParty(env, partyId)); }

// ---- what sold, and what it earned ----
export const SALES_SORTS = ["margin", "margin_percent", "sales", "quantity"] as const;
export type SalesSort = (typeof SALES_SORTS)[number];
interface Sold { key: string; name: string; itemId: number | null; quantityMilli: number; netMinor: number; costedNetMinor: number; costMinor: number; invoices: Set<number> }
/** One thing that was sold: a line of an invoice still in force, before VAT, with what it cost where that is known in full. */
export interface SoldLine { invoiceId: number; on: string; partyId: number; itemId: number | null; name: string; hay: string; quantityMilli: number; /** What the quantity is counted in, as it was written; null when nothing was. */ unit: string | null; netMinor: number; costMinor: number | null }
export async function soldLines(env: Env, r: { from: string; to: string }): Promise<SoldLine[]> {
  const cost = new Map((await marginReport(env, r)).map((l) => [`${l.invoiceId}/${l.lineNo}`, l])), out: SoldLine[] = [], names = new Map<number, { name: string; sku: string }>();
  const lines = await many<{ id: number; issued_on: string; party_id: number; quote: number | null; unit: string | null; line_no: number; description: string; quantity_milli: number; unit_price_minor: number; share: string | null }>(env, "SELECT d.id, d.issued_on, d.party_id, json_extract(d.terms_json, '$.quotation.share') AS share, json_extract(d.terms_json, '$.quotation.id') AS quote, l.unit, l.line_no, l.description, l.quantity_milli, l.unit_price_minor FROM eng_document d JOIN eng_document_line l ON l.document_id = d.id WHERE d.kind = 'invoice' AND d.direction = 'sell' AND d.issued_on >= ? AND d.issued_on <= ? AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.document_id = d.id) ORDER BY d.id, l.line_no", r.from, r.to);
  // a deposit or a balance says "Deposit on quotation #13"; what of each product it stands for is kept with it (won.ts), and that is what was sold
  const each = lines.flatMap((l) => (l.share === null ? [{ ...l, itemId: undefined as number | null | undefined, net: lineNetMinor(l.quantity_milli, l.unit_price_minor) }] : l.line_no !== 1 ? [] : (JSON.parse(l.share) as Share[]).map((s) => ({ ...l, description: s.description, quantity_milli: s.quantityMilli, itemId: s.itemId as number | null | undefined, net: s.netMinor }))));
  for (const l of each) {
    const unit = l.share !== null && l.quote !== null ? (await quotationLines(env, l.quote)).find((x) => x.description === l.description)?.unit ?? null : l.unit;
    const m = l.itemId === undefined ? cost.get(`${l.id}/${l.line_no}`) : undefined, itemId = l.itemId === undefined ? m?.itemId ?? null : l.itemId;
    if (itemId !== null && !names.has(itemId)) { const i = await itemProfile(env, itemId); names.set(itemId, { name: i?.name ?? l.description, sku: i?.sku ?? "" }); }
    const item = itemId === null ? null : names.get(itemId)!, name = item?.name ?? l.description.trim().replace(/\s+/g, " ");
    out.push({ invoiceId: l.id, on: l.issued_on, partyId: l.party_id, itemId, name, hay: `${name} ${item?.sku ?? ""} ${l.description}`.toLowerCase(), quantityMilli: l.quantity_milli, unit, netMinor: l.net, costMinor: m && m.costed === "full" ? m.costMinor : null });
  }
  return out;
}
async function sold(env: Env, r: { from: string; to: string }, words: string[]): Promise<Map<string, Sold>> {
  const out = new Map<string, Sold>();
  for (const l of await soldLines(env, r)) {
    if (!words.every((w) => l.hay.includes(w))) continue;
    const key = l.itemId !== null ? `i${l.itemId}` : `d${l.name.toLowerCase()}`;
    const s = out.get(key) ?? { key, name: l.name, itemId: l.itemId, quantityMilli: 0, netMinor: 0, costedNetMinor: 0, costMinor: 0, invoices: new Set<number>() };
    s.quantityMilli += l.quantityMilli; s.netMinor += l.netMinor; s.invoices.add(l.invoiceId);
    if (l.costMinor !== null) { s.costedNetMinor += l.netMinor; s.costMinor += l.costMinor; }
    out.set(key, s);
  }
  return out;
}
/** Sales by product for a period, before VAT, with the margin where the cost of what was sold is known, beside the same figures for the period it is compared with. */
export async function productSales(env: Env, f: { from: string; to: string; words: string; compare?: { from: string; to: string }; sort: SalesSort }, showCost: boolean) {
  const words = f.words.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6).map((w) => (w.length > 3 && !w.endsWith("ss") ? w.replace(/s$/, "") : w)), now = await sold(env, f, words), then = f.compare ? await sold(env, f.compare, words) : null;
  const side = (s: Sold | undefined) => (s ? { quantityMilli: s.quantityMilli, netMinor: s.netMinor, invoiceCount: s.invoices.size, marginMinor: showCost && s.costedNetMinor > 0 ? s.costedNetMinor - s.costMinor : null, marginPercent: showCost ? percent(s.costedNetMinor - s.costMinor, s.costedNetMinor) : null, costNotKnownMinor: showCost ? s.netMinor - s.costedNetMinor : null } : { quantityMilli: 0, netMinor: 0, invoiceCount: 0, marginMinor: null, marginPercent: null, costNotKnownMinor: showCost ? 0 : null });
  const keys = [...new Set([...now.keys(), ...(then ? then.keys() : [])])];
  const rows = keys.map((k) => {
    const a = now.get(k), b = then?.get(k), n = side(a), p = then ? side(b) : null, itemId = (a ?? b)!.itemId;
    return { ref: itemId === null ? null : { kind: "item" as const, id: itemId }, name: (a ?? b)!.name, ...n, before: p, salesChangeMinor: p ? n.netMinor - p.netMinor : null, salesChangePercent: p ? percent(n.netMinor - p.netMinor, p.netMinor) : null };
  });
  const by: SalesSort = showCost || f.sort === "sales" || f.sort === "quantity" ? f.sort : "sales", of = (r: (typeof rows)[number]): number => (by === "margin" ? r.marginMinor : by === "margin_percent" ? r.marginPercent : by === "quantity" ? r.quantityMilli : r.netMinor) ?? Number.NEGATIVE_INFINITY;
  rows.sort((a, b) => (of(b) === of(a) ? b.netMinor - a.netMinor : of(b) > of(a) ? 1 : -1) || a.name.localeCompare(b.name));
  const sum = (m: Map<string, Sold> | null) => { if (!m) return null; const t = { key: "", name: "", itemId: null, quantityMilli: 0, netMinor: 0, costedNetMinor: 0, costMinor: 0, invoices: new Set<number>() } as Sold; for (const s of m.values()) { t.netMinor += s.netMinor; t.costedNetMinor += s.costedNetMinor; t.costMinor += s.costMinor; s.invoices.forEach((i) => t.invoices.add(i)); } const { quantityMilli: _q, ...rest } = side(t); return rest; };
  const total = sum(now)!, before = sum(then), notes = ["Sales are what was invoiced, before VAT. Credit notes are not taken off."];
  if (!showCost) notes.push("Margins are left out: this member may not see what things cost.");
  else if ((total.costNotKnownMinor ?? 0) > 0) notes.push("Some of these sales have no stock issued against them, so their cost is not known and they are left out of the margin.");
  return { words: f.words, from: f.from, to: f.to, compared: f.compare ?? null, sortedBy: by, rows: rows.slice(0, 15), productCount: rows.length, truncated: rows.length > 15, total, totalBefore: before, salesChangeMinor: before ? total.netMinor - before.netMinor : null, salesChangePercent: before ? percent(total.netMinor - before.netMinor, before.netMinor) : null, notes, measure: "product_sales" };
}

// ---- the story with one customer or supplier ----
/** What was bought from them or sold to them and when it stopped, what was written down about them, and what else changed around then. Never a cause: "reasonsOnRecord" holds only words somebody wrote. */
export async function partyStory(env: Env, viewer: ViewerContext, partyId: number, today: string) {
  const p = await partyProfile(env, partyId); if (!p) throw new EngineError("not_found", "There is no such customer or supplier.");
  const has = (x: Parameters<typeof viewer.perms.has>[0]) => viewer.perms.has(x), cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  // a slip is what was paid, to the cent; its lines are worked back from it and can be a cent out
  const paidFor = new Map(has("expense.read") ? (await allExpenses(env, { supplierId: partyId, status: "recorded" })).map((x) => [x.id, x.amountPaidMinor]) : []);
  const dealings = async (kinds: string[]) => {
    const rows: Array<{ id: number; kind: string; number: number | null; on: string; totalMinor: number }> = [];
    for (const d of await many<{ id: number; kind: string; number: number | null; issued_on: string }>(env, "SELECT d.id, d.kind, n.number, d.issued_on FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.party_id = ? AND d.kind IN (SELECT value FROM json_each(?)) AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.document_id = d.id) ORDER BY d.issued_on, d.id", partyId, JSON.stringify(kinds))) rows.push({ id: d.id, kind: d.kind, number: d.number, on: d.issued_on, totalMinor: paidFor.get(d.id) ?? (await documentTotals(env, d.id)).grossMinor });
    if (rows.length === 0) return null;
    const gaps = rows.slice(1).map((r, i) => daysBetween(rows[i].on, r.on)).filter((g) => g > 0).sort((a, b) => a - b), last = rows[rows.length - 1], usual = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null, since = daysBetween(last.on, today);
    const years = new Map<string, number>(); for (const r of rows) years.set(r.on.slice(0, 4), (years.get(r.on.slice(0, 4)) ?? 0) + r.totalMinor);
    return { firstOn: rows[0].on, lastOn: last.on, count: rows.length, daysSinceLast: since, usualDaysBetween: usual, goneQuiet: usual !== null && rows.length >= 3 && since > Math.max(60, usual * 3), byYear: [...years].map(([year, totalMinor]) => ({ year, totalMinor })), latest: rows.slice(-5).reverse().map((r) => ({ ref: doc(r.id), kind: r.kind, number: r.number, on: r.on, totalMinor: r.totalMinor })) };
  };
  const bought = has("bill.read") && has("expense.read") ? await dealings(["supplier_invoice", "expense"]) : null, soldTo = has("receivables.read") ? await dealings(["invoice"]) : null;
  // what somebody wrote: notes about them, notes that name them, and their messages
  const about = await memoriesAbout(env, viewer, viewer.email ?? null, { kind: "party", id: partyId }), first = p.name.split(/\s+/).find((w) => w.length >= 5);
  // people write the short name ("Builders"), not the whole one
  const named = [...(await recall(env, viewer, viewer.email ?? null, p.name)).matches, ...(first ? (await recall(env, viewer, viewer.email ?? null, first)).matches : [])].filter((m, i, l) => !about.some((a) => a.id === m.id) && l.findIndex((x) => x.id === m.id) === i);
  const written = [...about, ...named].filter((m) => m.channel !== "glossary").slice(0, 8), notes: Array<Record<string, unknown>> = [];
  for (const m of written) { const on = dayOf(m.at); notes.push({ on, kind: m.kind, text: cut(m.text, 500), ...(m.channel === MOMENT_CHANNEL ? { inTheMoment: true, sinceThen: await sinceThen(env, partyId, on) } : {}) }); }
  const messages = (await findMessages(env, viewer, { partyId, limit: 6 })).messages.map((m) => ({ ref: { kind: "message" as const, id: m.id }, on: m.receivedAt.slice(0, 10), from: m.direction === "in" ? p.name : "us", text: cut(m.subject ? `${m.subject}: ${m.body}` : m.body, 240) }));
  // around the time it stopped: their prices, goods that arrived wrong, and who supplies the same things now
  let priceMoves: unknown[] = [], suppliedSince: unknown[] = [], problems: unknown[] = [];
  if (p.roles.includes("supplier") && has("purchase.read")) {
    problems = (await openProblems(env)).filter((x) => x.supplierName === p.name).slice(0, 5).map((x) => ({ ref: doc(x.orderId), on: x.receivedOn, what: x.description, note: x.note }));
    if (has("stock.value")) {
      const all = (await priceChange(env, true, {})).rows, theirs = all.filter((r) => r.supplierId === partyId);
      priceMoves = theirs.filter((r) => r.direction === "up" || r.direction === "down").slice(0, 6).map((r) => ({ item: r.itemName, direction: r.direction, percent: r.changePercent, fromMinor: r.baseline?.unitCostMinor ?? null, toMinor: r.latest.unitCostMinor, on: r.latest.on }));
      suppliedSince = theirs.flatMap((r) => all.filter((o) => o.itemId === r.itemId && o.supplierId !== null && o.supplierId !== partyId && o.latest.on > r.latest.on).map((o) => ({ item: r.itemName, now: o.supplierName, on: o.latest.on, theirLastPriceMinor: r.latest.unitCostMinor, newPriceMinor: o.latest.unitCostMinor }))).slice(0, 6);
    }
  }
  const says = [notes.length + messages.length === 0 ? `Nothing is written down about ${p.name}, so no reason is on record.` : `These notes and messages are all that is written down about ${p.name}. If none of them gives a reason, no reason is on record.`];
  return { ref: { kind: "party" as const, id: partyId }, name: p.name, roles: p.roles, asOf: today, boughtFromThem: bought, soldToThem: soldTo, writtenDown: { notes, messages }, problemsWithDeliveries: problems, priceMoves, suppliedSince, says, measure: "party_story" };
}
