// ORDERING WHAT AN ACCEPTED QUOTE NEEDS (docs/decisions/order-from-quote.md). Pierre, 2026-12-28: "a gap I found was the ordering in the workflow path". What the quote needs, less what was already taken, kept or ordered for it, less what is in stock and promised to nobody, is ordered: one order for each supplier, at their
// list price, in whole boxes. Nothing is stored about how far it is: it is DERIVED from the reservations that name the quotation or its job, the orders that name the quotation, and what the job has taken.
//  - An order made here says which quotation it is for (`forQuotation` in its terms), so what arrives on it is kept for that quotation (keepArrived), up to what is still needed; what a whole box holds beyond that is free stock.
//  - Never guessed: who it comes from when several list it and none was chosen, and whether VAT comes on top. Both are asked. What no supplier lists (labour) is said, not ordered.
import type { Env } from "../types";
import { atomically } from "../atomic";
import { STANDARD_RATE_BP } from "./business";
import { EngineError } from "./errors";
import { recordPurchaseOrder, reserveStock, type Ctx } from "./facts";
import { jobOrThrow } from "./jobs";
import { isEffective } from "./ledger";
import { documentTotals, type Totals } from "./money";
import { chosenLocal } from "./local-choice";
import { once } from "./once";
import { orderProgress, orderSummary, type OrderStatus } from "./purchasing";
import { quotationLineItems, quotationLines, quotationSummary, type QuotationSummary, type QuoteLine } from "./quotations";
import { packOf, soldWhole } from "./quote-draft";
import { owedSales, forInvoice } from "./sale-stock";
import { keepForSnag } from "./snag-needs";
import { allReservations, itemProfile, onHand, reservedFor, stockForJob, type ItemProfile, type OrderLineItem } from "./stock";
import { cheaperAlike, type Cheaper } from "./sorts";
import { comparePrices } from "./supplier-prices";
import { convertQuantity, resolveUnit } from "./units";
import { lineWords } from "./spoken-quote";
import { invoicesOf, jobOf, knownNumber } from "./won";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const upTo = (n: bigint, d: bigint): bigint => (n + d - 1n) / d;

/** What a person says about one product: leave it out, get it from this supplier, order this much (in the unit it is ordered in). */
export interface Choice { itemId: number; off?: true; supplierId?: number; quantityMilli?: number }
export interface MaterialAsk { quotationId: number; vat?: boolean; choose?: Choice[] }
export function checkMaterialAsk(v: unknown, more: readonly string[] = []): { ok: true; value: MaterialAsk } | { ok: false; reason: string } {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = Object.keys(v).find((k) => !["quotationId", "vat", "choose", ...more].includes(k)); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.quotationId, 1)) return { ok: false, reason: "quotationId must be a record number" };
  if (v.vat !== undefined && typeof v.vat !== "boolean") return { ok: false, reason: "vat must be true or false" };
  const out: MaterialAsk = { quotationId: v.quotationId, ...(v.vat !== undefined ? { vat: v.vat } : {}) };
  if (v.choose !== undefined) {
    if (!Array.isArray(v.choose) || v.choose.length > 100) return { ok: false, reason: "choose must be a list of at most 100 products" };
    const list: Choice[] = [];
    for (const c of v.choose) {
      if (!isObj(c) || Object.keys(c).some((k) => !["itemId", "off", "supplierId", "quantityMilli"].includes(k)) || !whole(c.itemId, 1)) return { ok: false, reason: "each choice must be {itemId, off?, supplierId?, quantityMilli?}" };
      if (c.off !== undefined && c.off !== true) return { ok: false, reason: "off is true or left out" };
      if (c.supplierId !== undefined && !whole(c.supplierId, 1)) return { ok: false, reason: "supplierId must be a record number" };
      if (c.quantityMilli !== undefined && !whole(c.quantityMilli, 1, 1_000_000_000)) return { ok: false, reason: "quantityMilli must be a whole number of thousandths, at least 1" };
      list.push({ itemId: c.itemId, ...(c.off ? { off: true as const } : {}), ...(c.supplierId !== undefined ? { supplierId: c.supplierId } : {}), ...(c.quantityMilli !== undefined ? { quantityMilli: c.quantityMilli } : {}) });
    }
    if (new Set(list.map((c) => c.itemId)).size !== list.length) return { ok: false, reason: "the same product is named twice" };
    if (list.length) out.choose = list;
  }
  return { ok: true, value: out };
}

export interface Buy { supplierId: number; supplier: string; unit: string; quantityMilli: number; /** Whole packs: how many, of what, and how much of [unit] one is. */ pack: { name: string; count: number; holdsMilli: number } | null; unitPriceMinor: number; netMinor: number }
export interface MaterialRow {
  itemId: number; name: string; unit: string; neededMilli: number;
  /** Already dealt with: taken by the job, kept for it, and still to come on an order made for it. */ usedMilli: number; keptMilli: number; comingMilli: number;
  /** In stock and promised to nobody, and how much of it this would keep. */ freeMilli: number; keepMilli: number;
  toBuyMilli: number; off: boolean; /** Somebody chose to get it from a shop close by: it is still missing, and on no order. */ local: boolean; buy: Buy | null; /** Why it cannot be ordered as it stands. */ asks: "who" | "price" | null; from: Array<{ supplierId: number; supplier: string; netMinor: number }>;
  /** The same sort from somebody else for less (sorts.ts): only ever said. */ alike: Cheaper | null;
}
export interface OrderFor { id: number; number: number | null; supplierId: number; status: OrderStatus; grossMinor: number }
export interface SupplierOrder { supplierId: number; supplier: string; lines: QuoteLine[]; lineItems: OrderLineItem[]; totals: Totals }
export interface Material { quotation: QuotationSummary; number: number; currency: string; jobId: number | null; rows: MaterialRow[]; notStock: string[]; vat: boolean | null; keep: Array<{ itemId: number; name: string; unit: string; quantityMilli: number }>; orders: SupplierOrder[]; made: OrderFor[] }

/** Which quotation each line of an order is for: all of them (`forQuotation`), or line by line where one order carries several customers' material and the shelf's (`forLines`, stock-order.ts). */
function linesFor(termsJson: string | null): { all: number | null; lines: Map<number, number> } {
  let t: Record<string, unknown> = {}; try { const p = JSON.parse(termsJson ?? "{}"); if (isObj(p)) t = p; } catch { /* no terms */ }
  return { all: whole(t.forQuotation, 1) ? t.forQuotation : null, lines: new Map((Array.isArray(t.forLines) ? t.forLines : []).filter(isObj).filter((l) => whole(l.lineNo, 1) && whole(l.quotationId, 1)).map((l) => [l.lineNo as number, l.quotationId as number])) };
}
/** The quotation a line of an order is for, or null. */
export async function forQuotation(env: Env, orderId: number, lineNo: number): Promise<number | null> {
  const t = linesFor((await many<{ terms_json: string | null }>(env, "SELECT terms_json FROM eng_document WHERE id = ? AND kind = 'purchase_order'", orderId))[0]?.terms_json ?? null); return t.all ?? t.lines.get(lineNo) ?? null;
}
/** The orders with something for a quotation that still stand, oldest first. [lines]: which of its lines, null for all. */
async function ordersFor(env: Env, quotationId: number): Promise<Array<OrderFor & { lines: Set<number> | null }>> {
  type Row = { id: number; terms_json: string };
  const rows = await once(env, "orders for quotations", async () => { const out = new Map<number, Array<{ id: number; lines: Set<number> | null }>>(), put = (q: number, x: { id: number; lines: Set<number> | null }) => out.set(q, [...(out.get(q) ?? []), x]);
    for (const r of await many<Row>(env, "SELECT id, terms_json FROM eng_document WHERE kind = 'purchase_order' AND (json_extract(terms_json, '$.forQuotation') IS NOT NULL OR json_extract(terms_json, '$.forLines') IS NOT NULL) ORDER BY id")) { const t = linesFor(r.terms_json); if (t.all !== null) put(t.all, { id: r.id, lines: null }); else for (const q of new Set(t.lines.values())) put(q, { id: r.id, lines: new Set([...t.lines].filter((l) => l[1] === q).map((l) => l[0])) }); }
    return out; });
  const out: Array<OrderFor & { lines: Set<number> | null }> = [];
  for (const { id, lines } of rows.get(quotationId) ?? []) { const s = await orderSummary(env, id); if (s && await isEffective(env, "document", id)) out.push({ id, number: s.number, supplierId: s.supplierId, status: s.status, grossMinor: s.grossMinor, lines }); }
  return out;
}
/** Whether VAT came on top the last time something was ordered; null when nothing ever was, and then it is asked. */
export async function lastVat(env: Env): Promise<boolean | null> {
  const r = (await many<{ t: number | null }>(env, "SELECT MAX(l.tax_bp) AS t FROM eng_document_line l WHERE l.document_id = (SELECT MAX(id) FROM eng_document WHERE kind = 'purchase_order')"))[0];
  return r?.t === null || r?.t === undefined ? null : r.t > 0;
}
export const inStockUnit = (item: ItemProfile, unit: string | null, quantityMilli: number): number => {
  const u = unit === null ? "stock" : resolveUnit(item, unit); if (u === "stock" || u === null) return quantityMilli;
  const c = convertQuantity(quantityMilli, u.factorMicro); return c.ok ? c.value.stockMilli : 0;
};
/** What each product on the quotation comes to in its own stock unit, a kit as its parts, in the order of the quote; and the lines that are no product at all. */
async function needed(env: Env, quotationId: number): Promise<{ need: Map<number, number>; words: string[] }> {
  const lines = await quotationLines(env, quotationId), items = await quotationLineItems(env, quotationId), need = new Map<number, number>(), words: string[] = [];
  const add = async (itemId: number, milli: number, deep: number): Promise<void> => {
    const item = await itemProfile(env, itemId); if (!item) return;
    if (item.card.components.length && deep < 5) { for (const c of item.card.components) await add(c.itemId, Number(upTo(BigInt(milli) * BigInt(c.quantityMilli), 1000n)), deep + 1); return; }
    need.set(itemId, (need.get(itemId) ?? 0) + milli);
  };
  for (const [i, l] of lines.entries()) {
    const named = items.find((x) => x.lineNo === i + 1), item = named ? await itemProfile(env, named.itemId) : null;
    if (item) await add(item.id, inStockUnit(item, l.unit, l.quantityMilli), 0); else words.push(l.description);
  }
  return { need, words };
}
/** The amount to order in the unit it is priced in: no less than [stockMilli], in whole packs where it is sold that way. */
function amount(item: ItemProfile, unit: string, stockMilli: number, asked: number | undefined): Pick<Buy, "quantityMilli" | "pack"> {
  const u = resolveUnit(item, unit), factor = u === "stock" || u === null ? 1_000_000n : BigInt(u.factorMicro), box = packOf(item);
  if (u !== "stock" && u !== null) { const n = asked ?? Number(upTo(BigInt(stockMilli) * 1_000_000n, factor * 1000n)) * 1000; return { quantityMilli: n, pack: { name: u.unitName, count: Math.ceil(n / 1000), holdsMilli: 1000 } }; }   // priced by the roll or the box: whole ones
  if (box && soldWhole(box.name)) {
    const count = upTo(BigInt(asked ?? stockMilli) * 1000n, BigInt(box.factorMicro));
    return { quantityMilli: Number((count * BigInt(box.factorMicro) + 500n) / 1000n), pack: { name: box.name, count: Number(count), holdsMilli: Math.round(box.factorMicro / 1000) } };
  }
  return { quantityMilli: asked ?? stockMilli, pack: null };
}

/** Who sells it and what [toBuyMilli] of it would cost there: the one that was chosen, the preferred one, or the only one; asked when it cannot be known. */
export async function offersFor(env: Env, item: ItemProfile, toBuyMilli: number, c: { supplierId?: number; quantityMilli?: number } | undefined) {
  const prices = (await comparePrices(env, item.id)).prices, best = [...new Map([...prices].reverse().map((p) => [p.supplierId, p])).values()].reverse();   // cheapest first; of one supplier's units the cheapest
  const buyFrom = (p: (typeof best)[number]): Buy => { const a = amount(item, p.unit, toBuyMilli, c?.quantityMilli); return { supplierId: p.supplierId, supplier: p.supplierName ?? `Supplier ${p.supplierId}`, unit: p.unit, ...a, unitPriceMinor: p.costMinor, netMinor: documentTotals([{ quantityMilli: a.quantityMilli, unitPriceMinor: p.costMinor, taxBp: 0 }]).netMinor }; };
  let from: (typeof best)[number] | undefined;
  if (c?.supplierId !== undefined) { from = best.find((p) => p.supplierId === c.supplierId); if (!from) throw new EngineError("invalid_input", `That supplier does not list ${item.name}.`); }
  else from = best.find((p) => p.supplierId === item.preferredSupplierId) ?? (best.length === 1 && item.preferredSupplierId === null ? best[0] : undefined);
  const wants = toBuyMilli > 0;
  return { listed: best.length > 0, from, buy: wants && from ? buyFrom(from) : null, asks: (wants && !from ? (best.length ? "who" : "price") : null) as "who" | "price" | null, choice: wants && best.length > 1 ? best.map((p) => { const b = buyFrom(p); return { supplierId: b.supplierId, supplier: b.supplier, netMinor: b.netMinor }; }) : [] };
}
/** One line of an order to a supplier, saying how many boxes the metres are. */
export const orderLine = (name: string, b: Buy, vat: boolean): QuoteLine => {
  const p = b.pack, boxes = p && p.holdsMilli !== 1000 ? ` (${p.count} ${p.count === 1 ? p.name.toLowerCase() : manyOf(p.name.toLowerCase())})` : "";
  return { description: `${name.slice(0, 200 - boxes.length)}${boxes}`, quantityMilli: b.quantityMilli, unit: b.unit, unitPriceMinor: b.unitPriceMinor, taxBp: vat ? STANDARD_RATE_BP : 0 };
};

/** [claimed]: free stock that something else in the same breath already takes (stock-order.ts). */
export async function planMaterial(env: Env, v: MaterialAsk, claimed?: ReadonlyMap<number, number>): Promise<Material> {
  const q = await quotationSummary(env, v.quotationId); if (!q) throw new EngineError("not_found", "There is no such quotation.");
  if (q.status !== "accepted") throw new EngineError("invalid_state", q.status === "superseded" ? "That quotation was replaced by a newer one, so order from the one the customer accepted." : "The customer has not accepted that quotation yet, so nothing is ordered for it.");
  const { need, words } = await needed(env, q.id), jobId = await jobOf(env, q.id), made = await ordersFor(env, q.id), kept = new Map<number, number>(), used = new Map<number, number>(), coming = new Map<number, number>(), add = (m: Map<number, number>, id: number, n: number) => m.set(id, (m.get(id) ?? 0) + n);
  for (const r of await allReservations(env, { status: "outstanding" })) if (r.forDocumentId === q.id || (jobId !== null && r.forJobId === jobId)) add(kept, r.itemId, r.remainingMilli);
  if (jobId !== null) for (const i of (await stockForJob(env, jobId, null)).taken) add(used, i.itemId, i.quantityMilli);
  for (const o of made) for (const l of await orderProgress(env, o.id)) {
    if (l.itemId === null || (o.lines && !o.lines.has(l.lineNo))) continue; const left = (o.status === "cancelled" || o.status === "closed" ? l.receivedMilli : l.orderedMilli) - l.stockedMilli, item = await itemProfile(env, l.itemId);
    if (left > 0 && item) add(coming, l.itemId, inStockUnit(item, l.unit, left));
  }
  const rows: MaterialRow[] = [], notStock = [...words], choice = new Map((v.choose ?? []).map((c) => [c.itemId, c])), local = await chosenLocal(env, q.id), stranger = (v.choose ?? []).find((c) => !need.has(c.itemId));
  if (stranger) throw new EngineError("invalid_input", "One of those products is not on that quotation.");
  for (const [itemId, neededMilli] of need) {
    const item = (await itemProfile(env, itemId))!, c = choice.get(itemId), all = (await onHand(env, itemId)).quantityMilli, freeMilli = Math.max(0, all - await reservedFor(env, itemId) - (claimed?.get(itemId) ?? 0));
    const usedMilli = used.get(itemId) ?? 0, keptMilli = kept.get(itemId) ?? 0, comingMilli = coming.get(itemId) ?? 0, open = Math.max(0, neededMilli - usedMilli - keptMilli - comingMilli);
    const off = c?.off === true, keepMilli = off ? 0 : Math.min(open, freeMilli), toBuyMilli = off ? 0 : open - keepMilli, near = local.has(itemId), o = await offersFor(env, item, near ? 0 : toBuyMilli, c);
    if (!near && !o.listed && item.preferredSupplierId === null && all === 0 && !usedMilli && !keptMilli && !comingMilli) { notStock.push(item.name); continue; }   // labour: nobody sells it to us and it was never on a shelf
    const alike = !near && toBuyMilli > 0 && o.from ? await cheaperAlike(env, itemId, o.from.supplierId, o.from.costPerStockMilliMinor / 1000) : null;
    rows.push({ alike, itemId, name: item.name, unit: item.unit, neededMilli, usedMilli, keptMilli, comingMilli, freeMilli, keepMilli, toBuyMilli, off, local: near, buy: o.buy, asks: o.asks, from: o.choice });
  }
  const vat = v.vat ?? await lastVat(env), orders: SupplierOrder[] = [];
  for (const r of rows) {
    if (!r.buy) continue; let o = orders.find((x) => x.supplierId === r.buy!.supplierId); if (!o) { o = { supplierId: r.buy.supplierId, supplier: r.buy.supplier, lines: [], lineItems: [], totals: { netMinor: 0, taxMinor: 0, grossMinor: 0 } }; orders.push(o); }
    o.lines.push(orderLine(r.name, r.buy, vat === true)); o.lineItems.push({ lineNo: o.lines.length, itemId: r.itemId });
  }
  for (const o of orders) o.totals = documentTotals(o.lines);
  return { quotation: q, number: await knownNumber(env, q), currency: q.currency, jobId, rows, notStock, vat, keep: rows.filter((r) => r.keepMilli > 0).map((r) => ({ itemId: r.itemId, name: r.name, unit: r.unit, quantityMilli: r.keepMilli })), orders, made };
}
/** Boxes, not boxs. */
export const manyOf = (name: string): string => (/(s|x|ch|sh)$/.test(name) ? `${name}es` : `${name}s`);

export interface OrderAllInput extends MaterialAsk { orderedOn: string; currency?: string; keep?: Material["keep"]; orders?: SupplierOrder[] }
/** What would be kept and ordered, or why it cannot be yet: when it is asked for, and again when it is approved. */
export async function planOrderAll(env: Env, v: MaterialAsk, claimed?: ReadonlyMap<number, number>): Promise<Material> {
  const m = await planMaterial(env, v, claimed), who = m.rows.find((r) => r.asks === "who"), price = m.rows.find((r) => r.asks === "price");
  if (who) throw new EngineError("invalid_input", `More than one supplier lists ${who.name}. Say who it comes from, or leave it out.`);
  if (price) throw new EngineError("invalid_input", `No supplier has a price for ${price.name}. Leave it out here and order it by hand, or load a price list.`);
  if (!m.orders.length && !m.keep.length) throw new EngineError("invalid_state", "There is nothing left to order or keep for that quotation.");
  if (m.orders.length && m.vat === null) throw new EngineError("invalid_input", "Say whether VAT comes on top of these prices.");
  return m;
}
export async function orderAll(env: Env, v: OrderAllInput, ctx: Ctx): Promise<{ orders: Array<{ documentId: number; number: number }>; eventId: number }> {
  const body = async (tx: Env) => {
    const m = await planOrderAll(tx, v), orders: Array<{ documentId: number; number: number }> = []; let eventId = 0;
    for (const k of m.keep) eventId = (await reserveStock(tx, { itemId: k.itemId, quantityMilli: k.quantityMilli, reservedOn: v.orderedOn, forDocumentId: m.quotation.id, ...(m.jobId !== null ? { jobId: m.jobId } : {}) }, ctx)).eventId;
    for (const o of m.orders) { const r = await recordPurchaseOrder(tx, { supplierId: o.supplierId, orderedOn: v.orderedOn, currency: m.currency, reference: `Quotation #${m.number}`, lines: o.lines, lineItems: o.lineItems, forQuotation: m.quotation.id }, ctx); orders.push({ documentId: r.documentId, number: r.number }); eventId = r.eventId; }
    return { orders, eventId };
  };
  return (env as unknown as { __atomic?: boolean }).__atomic ? body(env) : atomically(env, body);
}

/** What arrived and went into stock on a line that was ordered for a quotation is kept for it, up to what it still needs (what is still to come does not count: this is here). Called inside the transaction that put it there. */
export async function keepArrived(env: Env, orderId: number, came: ReadonlyArray<{ lineNo: number; itemId: number; quantityMilli: number }>, on: string, ctx: Ctx): Promise<void> {
  await keepForSale(env, orderId, came, on, ctx); await keepForSnag(env, orderId, came, on, ctx);
  const by = new Map<number, Array<(typeof came)[number]>>(); for (const c of came) { const q = await forQuotation(env, orderId, c.lineNo); if (q !== null) by.set(q, [...(by.get(q) ?? []), c]); }
  for (const [id, mine] of by) {
    const q = await quotationSummary(env, id); if (!q || q.status !== "accepted") continue;
    const { jobId, rows } = await planMaterial(env, { quotationId: id }); const job = jobId === null ? null : await jobOrThrow(env, jobId); if (job?.cancelled || job?.completed) continue;   // a job that is over needs nothing more
    for (const itemId of new Set(mine.map((c) => c.itemId))) {
      const r = rows.find((x) => x.itemId === itemId); if (!r) continue;
      const n = Math.min(Math.max(0, r.neededMilli - r.usedMilli - r.keptMilli), r.freeMilli, mine.filter((c) => c.itemId === itemId).reduce((t, c) => t + c.quantityMilli, 0));
      if (n > 0) await reserveStock(env, { itemId, quantityMilli: n, reservedOn: on, forDocumentId: id, ...(jobId !== null ? { jobId } : {}) }, ctx);
    }
  }
}

/** The same for a line that was ordered for a straight invoice: kept for it until it is handed over. */
async function keepForSale(env: Env, orderId: number, came: ReadonlyArray<{ lineNo: number; itemId: number; quantityMilli: number }>, on: string, ctx: Ctx): Promise<void> {
  for (const c of came) {
    const id = await forInvoice(env, orderId, c.lineNo); if (id === null) continue; let left = c.quantityMilli;
    for (const l of (await owedSales(env, id))[0]?.lines ?? []) { if (l.itemId !== c.itemId) continue; const free = Math.max(0, (await onHand(env, l.itemId)).quantityMilli - await reservedFor(env, l.itemId)), n = Math.min(left, l.owedMilli - l.keptMilli, free); if (n > 0) { await reserveStock(env, { itemId: l.itemId, quantityMilli: n, reservedOn: on, forDocumentId: id }, ctx); left -= n; } }
  }
}

/** The approval card: what is kept from stock, then each supplier's order with its lines and what it comes to. */
export async function orderCard(env: Env, v: OrderAllInput, money: (minor: number) => string, day: (iso: string) => string): Promise<Array<{ label: string; value: string }>> {
  const q = await quotationSummary(env, v.quotationId), out = [{ label: "For", value: q ? `Quotation #${await knownNumber(env, q)}` : `#${v.quotationId}` }, { label: "Date", value: day(v.orderedOn) }];
  const asked = (await invoicesOf(env, v.quotationId)).find((i) => i.part !== "balance" && i.creditedMinor < i.grossMinor);
  if (asked && asked.outstandingMinor > 0) out.push({ label: asked.part === "deposit" ? "The deposit" : "The invoice", value: `Not paid yet: ${money(asked.outstandingMinor)} is still owed` });
  for (const k of v.keep ?? []) out.push({ label: "Kept from your stock", value: `${k.name}, ${k.quantityMilli / 1000} ${k.unit === "m2" ? "m²" : k.unit}` });
  for (const o of v.orders ?? []) {
    out.push({ label: "Order from", value: o.supplier }, ...o.lines.map((l) => ({ label: l.description, value: lineWords({ description: l.description, quantityMilli: l.quantityMilli, ...(l.unit ? { unit: l.unit } : {}) } as Parameters<typeof lineWords>[0], money(l.unitPriceMinor)) })));
    out.push({ label: `${o.supplier} comes to`, value: v.vat ? `${money(o.totals.grossMinor)}, which is ${money(o.totals.netMinor)} and ${money(o.totals.taxMinor)} VAT` : `${money(o.totals.grossMinor)}, no VAT on top` });
  }
  return out;
}
