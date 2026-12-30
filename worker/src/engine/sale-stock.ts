// A STRAIGHT INVOICE AND THE STOCK (docs/decisions/straight-invoice.md). Pierre, 2026-12-30: "lets say its a straight invoice bypassing the whole quote, order, job system, in my mind it will be invoiced out and whatever is in stock gets booked out, if the quantity is zero it will go into a negative and flag to order?"
//  - The yes that issues the invoice takes what is on the shelf for it. What is not there is OWED to the customer: "0 here, 4 owed to Mrs Naidoo", never a minus, because what was not bought yet has no cost and a minus says nothing about why.
//  - What is owed is to be ordered (stock-line.ts, stock-order.ts), kept for that invoice when it comes (quote-order.ts keepArrived), and taken out when it is handed over (sale.handover). "They have it all" puts the count right first.
//  - Only an invoice whose stock was taken care of here (event sale.stock) owes anything: one from a quote goes through its job, and older ones stay as they were. Labour and plain words are never stock; a kit or what is tracked by its own number is taken out on its own page, and the card says so.
import type { Env } from "../types";
import { creditedGross, creditsOf } from "./credits";
import { EngineError } from "./errors";
import { adjustStock, issueStock, type Ctx } from "./facts";
import { todayHere } from "./job-days";
import { boxOf, type Boxed } from "./job-ready";
import { documentTotals, isEffective } from "./ledger";
import { once } from "./once";
import { partyProfile } from "./parties";
import { orderProgress } from "./purchasing";
import { inStockUnit, manyOf } from "./quote-order";
import { checkDate } from "./quotations";
import { allLocations, allReservations, issuedAgainst, itemProfile, onHand, reservedFor, type ItemProfile } from "./stock";
import { comparePrices } from "./supplier-prices";
import { convertQuantity, resolveUnit } from "./units";

const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v), whole = (v: unknown, min: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= 1_000_000_000_000;

/** One line that names a product: what is wanted, in the unit of the LINE (a box, or the product's own unit). */
export interface Wanted { lineNo: number; itemId: number; unit: string | null; quantityMilli: number }
export interface Part { lineNo: number; itemId: number; locationId: number; /** In the product's own unit. */ quantityMilli: number; entered?: { unit: string; quantityMilli: number; factorMicro: number; roundingMicro: number } }
export interface SalePlan { parts: Part[]; out: Array<{ lineNo: number; item: ItemProfile; goMilli: number }>; short: Array<{ lineNo: number; item: ItemProfile; shortMilli: number }>; /** Taken out on its own page. */ apart: ItemProfile[]; lines: Array<{ lineNo: number; itemId: number }> }

/** Labour is an item too, but nobody sells it to us and it was never on a shelf. */
async function isStock(env: Env, i: ItemProfile): Promise<boolean> {
  if (i.preferredSupplierId !== null || (await many(env, "SELECT id FROM eng_stock_move WHERE item_id = ? LIMIT 1", i.id)).length) return true; return (await comparePrices(env, i.id)).prices.length > 0;
}
export const ownNumber = (i: ItemProfile): boolean => i.card.tracksLots || i.card.tracksSerials || i.card.components.length > 0;
/** "6 boxes", or "14.4 m²" when it is not whole boxes. */
export function much(i: ItemProfile, milli: number, pack: Boxed = boxOf(i)): string {
  const n = pack ? milli / pack.holdsMilli : 0, u = i.unit === "m2" ? "m²" : i.unit;
  return pack && pack.holdsMilli !== 1000 && Math.abs(n - Math.round(n)) < 0.001 ? `${Math.round(n)} ${Math.round(n) === 1 ? pack.name.toLowerCase() : manyOf(pack.name.toLowerCase())}` : u === "each" ? String(milli / 1000) : `${milli / 1000} ${u}`;
}
async function mineOf(env: Env, itemId: number, invoiceId: number | null): Promise<number> { return invoiceId === null ? 0 : (await allReservations(env, { itemId })).filter((r) => r.forDocumentId === invoiceId).reduce((t, r) => t + r.remainingMilli, 0); }

/** What would go out for these lines now, from where, and what is not there. Free stock and what is kept for this very invoice; never what is kept for somebody else. A line in boxes goes by the whole box. */
export async function planSale(env: Env, wanted: readonly Wanted[], invoiceId: number | null = null): Promise<SalePlan> {
  const p: SalePlan = { parts: [], out: [], short: [], apart: [], lines: [] }, used = new Map<number, number>(), usedAt = new Map<string, number>();
  for (const w of wanted) {
    const item = await itemProfile(env, w.itemId); if (!item || w.quantityMilli <= 0 || !(await isStock(env, item))) continue;
    if (ownNumber(item)) { if (!p.apart.some((x) => x.id === item.id)) p.apart.push(item); continue; }
    const u = w.unit === null ? "stock" : resolveUnit(item, w.unit), named = u !== null && u !== "stock" ? u : null; p.lines.push({ lineNo: w.lineNo, itemId: item.id });
    let free = Math.max(0, (await onHand(env, item.id)).quantityMilli - await reservedFor(env, item.id) + await mineOf(env, item.id, invoiceId) - (used.get(item.id) ?? 0)), left = w.quantityMilli, gone = 0;
    const at: Array<{ id: number; there: number }> = []; for (const l of await allLocations(env)) { const there = (await onHand(env, item.id, l.id)).quantityMilli - (usedAt.get(`${item.id}@${l.id}`) ?? 0); if (there > 0) at.push({ id: l.id, there }); }
    for (const l of at.sort((a, b) => b.there - a.there || a.id - b.id)) {
      const can = Math.min(l.there, free); let n = Math.min(left, can), entered: Part["entered"], stock = n;
      if (named) {   // whole ones of the unit it was sold in; the last part of one only when that is all that is wanted
        n = Math.min(left, Math.floor((can * 1_000_000) / named.factorMicro / 1000) * 1000); if (left < 1000 && inStockUnit(item, w.unit, left) <= can) n = left;
        const c = n > 0 ? convertQuantity(n, named.factorMicro) : null; if (!c?.ok || c.value.stockMilli > can) continue; stock = c.value.stockMilli; entered = { unit: named.unitName, quantityMilli: n, factorMicro: named.factorMicro, roundingMicro: c.value.roundingMicro };
      }
      if (n <= 0) continue; p.parts.push({ lineNo: w.lineNo, itemId: item.id, locationId: l.id, quantityMilli: stock, ...(entered ? { entered } : {}) });
      left -= n; free -= stock; gone += stock; used.set(item.id, (used.get(item.id) ?? 0) + stock); usedAt.set(`${item.id}@${l.id}`, (usedAt.get(`${item.id}@${l.id}`) ?? 0) + stock);
    }
    if (gone > 0) p.out.push({ lineNo: w.lineNo, item, goMilli: gone }); if (left > 0) p.short.push({ lineNo: w.lineNo, item, shortMilli: inStockUnit(item, w.unit, left) });
  }
  return p;
}
async function takeOut(tx: Env, invoiceId: number, parts: readonly Part[], on: string, ctx: Ctx): Promise<number> {
  let eventId = 0; for (const x of parts) eventId = (await issueStock(tx, { itemId: x.itemId, locationId: x.locationId, quantityMilli: x.quantityMilli, issuedOn: on, reason: "sale", documentId: invoiceId, lineNo: x.lineNo, ...(x.entered ? { entered: x.entered } : {}) }, ctx)).eventId; return eventId;
}
const linesOf = async (env: Env, invoiceId: number): Promise<Wanted[]> => {
  const d = (await many<{ terms_json: string | null }>(env, "SELECT terms_json FROM eng_document WHERE id = ? AND kind = 'invoice' AND direction = 'sell'", invoiceId))[0]; let named = new Map<number, number>();
  try { const t = JSON.parse(d?.terms_json ?? "{}") as { lineItems?: Array<{ lineNo: number; itemId: number }> }; named = new Map((t.lineItems ?? []).map((x) => [x.lineNo, x.itemId])); } catch { /* names no product */ }
  return (await many<{ line_no: number; quantity_milli: number; unit: string | null }>(env, "SELECT line_no, quantity_milli, unit FROM eng_document_line WHERE document_id = ? ORDER BY line_no", invoiceId)).flatMap((l) => (named.has(l.line_no) ? [{ lineNo: l.line_no, itemId: named.get(l.line_no)!, unit: l.unit, quantityMilli: l.quantity_milli }] : []));
};
/** With the invoice itself: what is here goes out on its date. Answers with the lines that are looked after from now on, or none. */
export async function takeSale(tx: Env, invoiceId: number, on: string, ctx: Ctx): Promise<SalePlan["lines"]> {
  const p = await planSale(tx, await linesOf(tx, invoiceId), invoiceId), today = todayHere(); await takeOut(tx, invoiceId, p.parts, on > today ? today : on, ctx); return p.lines;
}

// ---- what is still owed ----
export interface OwedLine { lineNo: number; itemId: number; name: string; unit: string; lineUnit: string | null; /** Still to hand over, in the unit of the line. */ leftMilli: number; /** The same in the product's own unit, and where it stands. */ owedMilli: number; keptMilli: number; hereMilli: number; coming: Array<{ orderId: number; quantityMilli: number }>; toBuyMilli: number; pack: Boxed }
export interface Owed { invoiceId: number; number: number | null; partyId: number; customer: string; issuedOn: string; lines: OwedLine[] }
/** The invoice a line of an order is for, or null. */
export async function forInvoice(env: Env, orderId: number, lineNo: number): Promise<number | null> { return (await saleOrders(env)).find((x) => x.orderId === orderId && x.lineNo === lineNo)?.invoiceId ?? null; }
const saleOrders = (env: Env): Promise<Array<{ orderId: number; lineNo: number; invoiceId: number }>> => once(env, "orders for invoices", () => many(env, "SELECT d.id AS orderId, json_extract(l.value, '$.lineNo') AS lineNo, json_extract(l.value, '$.invoiceId') AS invoiceId FROM eng_document d, json_each(d.terms_json, '$.forLines') l WHERE d.kind = 'purchase_order' AND json_extract(l.value, '$.invoiceId') IS NOT NULL ORDER BY d.id"));

/** How much of [there] can go out on a line in this unit: a line in boxes goes by the whole box, and a box lies in one place. An opened one on the shelf is not here for them. */
async function byTheUnit(env: Env, i: ItemProfile, unit: string | null, there: number, left: number): Promise<number> {
  const u = unit === null ? "stock" : resolveUnit(i, unit); if (u === null || u === "stock" || left < 1000) return there; const one = u.factorMicro / 1000; let boxes = 0;
  for (const l of await allLocations(env)) boxes += Math.max(0, Math.floor((await onHand(env, i.id, l.id)).quantityMilli / one + 0.0005)); return Math.min(boxes, Math.floor(there / one + 0.0005)) * one;
}
/** What straight invoices still owe, the oldest first: free stock goes to the one that waited longest. */
export async function owedSales(env: Env, only?: number): Promise<Owed[]> {
  const out: Owed[] = [], free = new Map<number, number>();
  const rows = await once(env, "sales with stock", () => many<{ id: number; party_id: number; issued_on: string; number: number | null; lines: string }>(env, "SELECT d.id, d.party_id, d.issued_on, n.number, json_extract(e.payload_json, '$.lines') AS lines FROM eng_event e JOIN eng_document d ON d.id = json_extract(e.payload_json, '$.documentId') LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE e.type = 'sale.stock' ORDER BY d.id"));
  for (const d of rows) {
    if (!(await isEffective(env, "document", d.id))) continue; const mine = new Set((JSON.parse(d.lines) as Array<{ lineNo: number }>).map((l) => l.lineNo)), waits: Array<{ w: Wanted; left: number }> = [];
    for (const w of await linesOf(env, d.id)) if (mine.has(w.lineNo)) { const left = w.quantityMilli - await issuedAgainst(env, d.id, w.lineNo); if (left > 0) waits.push({ w, left }); }
    if (!waits.length) continue;
    // what was credited is not owed any more: the amount on each line, or all of it once the invoice is credited in full
    const credits = await creditsOf(env, d.id); if (credits.length && await creditedGross(env, d.id) >= (await documentTotals(env, d.id)).grossMinor) continue;
    const lines: OwedLine[] = [];
    for (const { w, left: whole } of waits) {
      const left = whole - credits.flatMap((c) => c.lines).filter((c) => c.invoiceLineNo === w.lineNo).reduce((t, c) => t + c.quantityMilli, 0); if (left <= 0) continue;
      const i = (await itemProfile(env, w.itemId))!, owedMilli = inStockUnit(i, w.unit, left), had = lines.filter((x) => x.itemId === i.id);
      if (!free.has(i.id)) free.set(i.id, Math.max(0, (await onHand(env, i.id)).quantityMilli - await reservedFor(env, i.id)));
      const keptMilli = Math.min(owedMilli, Math.max(0, await mineOf(env, i.id, d.id) - had.reduce((t, x) => t + x.keptMilli, 0))), can = await byTheUnit(env, i, w.unit, keptMilli + free.get(i.id)!, left), fromFree = Math.min(owedMilli - keptMilli, Math.max(0, can - keptMilli)); free.set(i.id, free.get(i.id)! - fromFree);
      const coming: OwedLine["coming"] = []; let open = owedMilli - keptMilli - fromFree;
      for (const o of await saleOrders(env)) {
        if (open <= 0 || o.invoiceId !== d.id || !(await isEffective(env, "document", o.orderId))) continue; const l = (await orderProgress(env, o.orderId)).find((x) => x.lineNo === o.lineNo); if (!l || l.itemId !== i.id || l.remainingMilli <= 0) continue;
        const n = Math.min(open, inStockUnit(i, l.unit, l.remainingMilli) - had.flatMap((x) => x.coming).filter((x) => x.orderId === o.orderId).reduce((t, x) => t + x.quantityMilli, 0)); if (n > 0) { coming.push({ orderId: o.orderId, quantityMilli: n }); open -= n; }
      }
      lines.push({ lineNo: w.lineNo, itemId: i.id, name: i.name, unit: i.unit, lineUnit: w.unit, leftMilli: left, owedMilli, keptMilli, hereMilli: keptMilli + fromFree, coming, toBuyMilli: open, pack: boxOf(i) });
    }
    if (lines.length && (only === undefined || only === d.id)) out.push({ invoiceId: d.id, number: d.number, partyId: d.party_id, customer: (await partyProfile(env, d.party_id))?.name ?? "A customer", issuedOn: d.issued_on, lines });
  }
  return out;
}

// ---- handing it over ----
/** [lines]: how much of each line, in the unit of the line. [all]: the customer has all of it already, so the count is put right first. */
export interface HandoverInput { invoiceId: number; on: string; all?: true; lines?: Array<{ lineNo: number; quantityMilli: number }> }
export function checkHandover(v: unknown): { ok: true; value: HandoverInput } | { ok: false; reason: string } {
  const bad = (reason: string) => ({ ok: false as const, reason }); if (!isObj(v)) return bad("the request must be an object"); const s = Object.keys(v).find((k) => !["invoiceId", "on", "all", "lines"].includes(k)); if (s) return bad(`${s} is not a field of this request`);
  if (!whole(v.invoiceId, 1)) return bad("invoiceId must be a record number"); const out: HandoverInput = { invoiceId: v.invoiceId, on: todayHere() };
  if (v.on !== undefined) { const d = checkDate(v.on, "on"); if (!d.ok) return d; if (d.value > todayHere()) return bad("That day has not come yet."); out.on = d.value; }
  if (v.all !== undefined) { if (v.all !== true) return bad("all is true or left out"); out.all = true; }
  if (v.lines !== undefined) { if (!Array.isArray(v.lines) || v.lines.length > 200 || !v.lines.every((l) => isObj(l) && Object.keys(l).every((k) => k === "lineNo" || k === "quantityMilli") && whole(l.lineNo, 1) && whole(l.quantityMilli, 0)) || new Set(v.lines.map((l) => (l as { lineNo: number }).lineNo)).size !== v.lines.length) return bad("lines must be a list of {lineNo, quantityMilli}, one for each line"); out.lines = v.lines as HandoverInput["lines"]; }
  return { ok: true, value: out };
}
/** What one of it cost: the average on the shelf, or what the last of it cost, or the supplier's price. Never a guess. */
async function costOf(env: Env, i: ItemProfile): Promise<number> {
  const h = await onHand(env, i.id); if (h.quantityMilli > 0 && h.valueMinor > 0) return Math.round((h.valueMinor * 1000) / h.quantityMilli);
  const l = (await many<{ q: number; v: number }>(env, "SELECT quantity_milli AS q, value_minor AS v FROM eng_stock_move WHERE item_id = ? AND value_minor > 0 ORDER BY id DESC LIMIT 1", i.id))[0]; if (l) return Math.round((l.v * 1000) / l.q);
  const listed = (await comparePrices(env, i.id)).prices[0]; if (listed) return Math.round(listed.costPerStockMilliMinor / 1000);
  throw new EngineError("invalid_state", `Nothing says what ${i.name} cost, so it cannot be put right here. Put it into stock with its cost first.`);
}
export interface HandPlan { sale: Owed; lines: Array<{ lineNo: number; quantityMilli: number }>; found: Array<{ item: ItemProfile; quantityMilli: number; unitCostMinor: number; locationId: number }> }
export async function planHandover(env: Env, v: HandoverInput): Promise<HandPlan> {
  const sale = (await owedSales(env, v.invoiceId))[0]; if (!sale) throw new EngineError("invalid_state", "Nothing is still to be handed over on that invoice."); if (v.on < sale.issuedOn) throw new EngineError("invalid_input", `That is before the invoice (${sale.issuedOn}).`);
  const could = v.all ? null : await planSale(env, sale.lines.map((l) => ({ lineNo: l.lineNo, itemId: l.itemId, unit: l.lineUnit, quantityMilli: l.leftMilli })), v.invoiceId);
  const lines = v.lines ?? sale.lines.map((l) => ({ lineNo: l.lineNo, quantityMilli: could ? could.parts.filter((x) => x.lineNo === l.lineNo).reduce((t, x) => t + (x.entered?.quantityMilli ?? x.quantityMilli), 0) : l.leftMilli })).filter((l) => l.quantityMilli > 0);
  if (!lines.some((l) => l.quantityMilli > 0)) throw new EngineError("invalid_state", "None of it is here yet, so there is nothing to hand over.");
  const need = new Map<number, number>();
  for (const l of lines) { const s = sale.lines.find((x) => x.lineNo === l.lineNo); if (!s) throw new EngineError("invalid_state", "That line has nothing left to hand over."); if (l.quantityMilli > s.leftMilli) throw new EngineError("invalid_state", `Only ${s.leftMilli / 1000} of ${s.name} is still owed.`); need.set(s.itemId, (need.get(s.itemId) ?? 0) + inStockUnit((await itemProfile(env, s.itemId))!, s.lineUnit, l.quantityMilli)); }
  const found: HandPlan["found"] = [], first = v.all ? (await allLocations(env))[0] : undefined;
  for (const [itemId, n] of need) {
    const i = (await itemProfile(env, itemId))!, can = Math.max(0, (await onHand(env, itemId)).quantityMilli - await reservedFor(env, itemId) + await mineOf(env, itemId, v.invoiceId)); if (n <= can) continue;
    if (!v.all) throw new EngineError("invalid_state", `Only ${much(i, can)} of ${i.name} is here for them.`); if (!first) throw new EngineError("invalid_state", "Make a place where stock is kept first.");
    found.push({ item: i, quantityMilli: n - can, unitCostMinor: await costOf(env, i), locationId: (await many<{ l: number }>(env, "SELECT location_id AS l FROM eng_stock_move WHERE item_id = ? ORDER BY id DESC LIMIT 1", itemId))[0]?.l ?? first.id });
  }
  return { sale, lines, found };
}
/** The count is put right where it was wrong, then all of it goes out against the invoice. */
export async function handOver(tx: Env, v: HandoverInput, ctx: Ctx): Promise<{ eventId: number }> {
  const p = await planHandover(tx, v); for (const f of p.found) await adjustStock(tx, { itemId: f.item.id, locationId: f.locationId, direction: "in", quantityMilli: f.quantityMilli, unitCostMinor: f.unitCostMinor, reason: "correction", adjustedOn: v.on, note: `They have it already, invoice #${p.sale.number ?? p.sale.invoiceId}` }, ctx);
  const want = p.lines.filter((l) => l.quantityMilli > 0).map((l) => { const s = p.sale.lines.find((x) => x.lineNo === l.lineNo)!; return { lineNo: l.lineNo, itemId: s.itemId, unit: s.lineUnit, quantityMilli: l.quantityMilli }; }), out = await planSale(tx, want, v.invoiceId);
  if (out.short.length) throw new EngineError("invalid_state", `${out.short[0].item.name} lies in more than one place, so it cannot be handed over by the ${want.find((w) => w.lineNo === out.short[0].lineNo)?.unit ?? "whole"}. Move it together first.`);
  return { eventId: await takeOut(tx, v.invoiceId, out.parts, v.on, ctx) };
}
export async function handoverCard(env: Env, v: HandoverInput, day: (iso: string) => string): Promise<Array<{ label: string; value: string; at?: string }>> {
  const p = await planHandover(env, v), out: Array<{ label: string; value: string; at?: string }> = [{ label: "Customer", value: p.sale.customer }, { label: "Invoice", value: `#${p.sale.number ?? p.sale.invoiceId}` }, { label: "Date", value: day(v.on), at: "on" }];
  for (const [n, l] of (v.lines ?? p.lines).entries()) { const s = p.sale.lines.find((x) => x.lineNo === l.lineNo)!, i = (await itemProfile(env, s.itemId))!; out.push({ label: s.name, at: `lines.${n}`, value: `${l.quantityMilli ? much(i, inStockUnit(i, s.lineUnit, l.quantityMilli)) : "None"} of the ${much(i, s.owedMilli)} they still get` }); }
  for (const f of p.found) out.push({ label: "The count was wrong", value: `${much(f.item, f.quantityMilli)} more of ${f.item.name} than the books said. It is put right first` }); return out;
}

// ---- on the invoice's own card ----
const STOCK_WORDS: Record<string, string> = { out: "Goes out with this invoice", none: "Leave my stock alone" };
export const STOCK_ANSWERS = Object.entries(STOCK_WORDS).map(([value, label]) => ({ value, label }));
export interface InvoiceStock { lines: Array<{ label: string; value: string; at?: string }>; /** The same as a quote, for the page it is worked on (quote-said.ts), when that road may fit better. */ instead?: { words: string; quote: { changes: unknown[]; ask: null } } }
type Body = { lines?: unknown; currency?: unknown };
export const wantedIn = (b: Body): Wanted[] => (Array.isArray(b.lines) ? b.lines : []).flatMap((l, n) => (isObj(l) && typeof l.itemId === "number" && typeof l.quantityMilli === "number" ? [{ lineNo: n + 1, itemId: l.itemId, unit: typeof l.unit === "string" ? l.unit : null, quantityMilli: l.quantityMilli }] : []));
/** What the yes does to the stock, in words, and whether it is better made a quote: something has to be ordered, or there is work on it. It is only offered. */
export async function invoiceStock(env: Env, b: Body, partyId: number | null, stock: unknown, mayQuote: boolean): Promise<InvoiceStock> {
  const wanted = wantedIn(b), p = await planSale(env, wanted), out: InvoiceStock = { lines: [] };
  if (p.lines.length && stock !== undefined) out.lines.push({ label: "Your stock", value: STOCK_WORDS[String(stock)] ?? "", at: "stock" });
  if (stock === "out") {
    for (const x of p.out) out.lines.push({ label: "Out of your stock", value: `${x.item.name}, ${much(x.item, x.goMilli)}` });
    for (const x of p.short) out.lines.push({ label: "Not here, to order", value: `${x.item.name}, ${much(x.item, x.shortMilli)}` });
    const twice = partyId === null ? null : await alreadyQuoted(env, partyId, p.lines.map((l) => l.itemId)); if (twice !== null) out.lines.push({ label: "Look at this", value: `They said yes to quotation #${twice} with the same product. If this invoice is for that, make it from the quote, or the stock goes out twice` });
  }
  for (const i of p.apart) out.lines.push({ label: "Take it out yourself", value: `${i.name} is ${i.card.components.length ? "a kit" : "tracked by its own number"}, so it is taken out on its own page` });
  const all = (Array.isArray(b.lines) ? b.lines : []).filter(isObj), rates = new Set(all.map((l) => l.taxBp)), work = all.some((_l, n) => { const w = wanted.find((x) => x.lineNo === n + 1); return w === undefined || (!p.lines.some((x) => x.lineNo === n + 1) && !p.apart.some((a) => a.id === w.itemId)); });
  if (mayQuote && partyId !== null && all.length && rates.size === 1 && ((stock === "out" && p.short.length) || work)) {
    const who = (await partyProfile(env, partyId))?.name ?? "", changes: unknown[] = [{ do: "customer", id: partyId, name: who }, { do: "vat", on: Number([...rates][0]) > 0 }];
    for (const l of all) { const i = typeof l.itemId === "number" ? await itemProfile(env, l.itemId) : null; changes.push({ do: "add", ...(i ? { itemId: i.id } : {}), name: i?.name ?? String(l.description ?? ""), ...(typeof l.unit === "string" ? { unit: l.unit } : {}), quantityMilli: l.quantityMilli, unitPriceMinor: l.unitPriceMinor }); }
    out.instead = { words: "Make it a quote instead", quote: { changes, ask: null } };
  }
  return out;
}
/** An accepted quotation of theirs with one of these products that nothing was taken for yet: its number. */
async function alreadyQuoted(env: Env, partyId: number, items: readonly number[]): Promise<number | null> {
  if (!items.length) return null;
  const r = await many<{ id: number; n: number | null }>(env, `SELECT d.id, n.number AS n FROM eng_document d JOIN eng_event e ON e.type = 'quotation.accepted' AND json_extract(e.payload_json, '$.documentId') = d.id LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.kind = 'quotation' AND d.party_id = ? AND EXISTS (SELECT 1 FROM json_each(d.terms_json, '$.lineItems') l WHERE json_extract(l.value, '$.itemId') IN (${items.map(() => "?").join(", ")})) AND NOT EXISTS (SELECT 1 FROM eng_job_link k JOIN eng_event s ON s.type IN ('stock.issued', 'job.completed') AND json_extract(s.payload_json, '$.jobId') = k.job_id WHERE k.document_id = d.id) ORDER BY d.id DESC LIMIT 1`, partyId, ...items);
  return r[0] ? r[0].n ?? r[0].id : null;
}
