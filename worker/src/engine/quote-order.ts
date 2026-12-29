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
import { oneOfMany } from "./once";
import { orderProgress, orderSummary, type OrderStatus } from "./purchasing";
import { quotationLineItems, quotationLines, quotationSummary, type QuotationSummary, type QuoteLine } from "./quotations";
import { packOf, soldWhole } from "./quote-draft";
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
  toBuyMilli: number; off: boolean; buy: Buy | null; /** Why it cannot be ordered as it stands. */ asks: "who" | "price" | null; from: Array<{ supplierId: number; supplier: string; netMinor: number }>;
  /** The same sort from somebody else for less (sorts.ts): only ever said. */ alike: Cheaper | null;
}
export interface OrderFor { id: number; number: number | null; supplierId: number; status: OrderStatus; grossMinor: number }
export interface SupplierOrder { supplierId: number; supplier: string; lines: QuoteLine[]; lineItems: OrderLineItem[]; totals: Totals }
export interface Material { quotation: QuotationSummary; number: number; currency: string; jobId: number | null; rows: MaterialRow[]; notStock: string[]; vat: boolean | null; keep: Array<{ itemId: number; name: string; unit: string; quantityMilli: number }>; orders: SupplierOrder[]; made: OrderFor[] }

/** The quotation an order was made for, or null. */
export async function forQuotation(env: Env, orderId: number): Promise<number | null> {
  const q = (await many<{ q: number | null }>(env, "SELECT json_extract(terms_json, '$.forQuotation') AS q FROM eng_document WHERE id = ? AND kind = 'purchase_order'", orderId))[0]?.q;
  return whole(q, 1) ? q : null;
}
/** The orders made for a quotation that still stand, oldest first. */
async function ordersFor(env: Env, quotationId: number): Promise<OrderFor[]> {
  type Row = { id: number; q: number };
  const read = (one: boolean) => many<Row>(env, `SELECT id, json_extract(terms_json, '$.forQuotation') AS q FROM eng_document WHERE kind = 'purchase_order' AND json_extract(terms_json, '$.forQuotation') ${one ? "= ?" : "IS NOT NULL"} ORDER BY id`, ...(one ? [quotationId] : []));
  const rows = await oneOfMany<readonly Row[]>(env, "orders for a quotation", quotationId, () => read(true), async () => { const out = new Map<number, Row[]>(); for (const r of await read(false)) out.set(r.q, [...(out.get(r.q) ?? []), r]); return out; }, []);
  const out: OrderFor[] = [];
  for (const { id } of rows) { const s = await orderSummary(env, id); if (s && await isEffective(env, "document", id)) out.push({ id, number: s.number, supplierId: s.supplierId, status: s.status, grossMinor: s.grossMinor }); }
  return out;
}
/** Whether VAT came on top the last time something was ordered; null when nothing ever was, and then it is asked. */
async function lastVat(env: Env): Promise<boolean | null> {
  const r = (await many<{ t: number | null }>(env, "SELECT MAX(l.tax_bp) AS t FROM eng_document_line l WHERE l.document_id = (SELECT MAX(id) FROM eng_document WHERE kind = 'purchase_order')"))[0];
  return r?.t === null || r?.t === undefined ? null : r.t > 0;
}
const inStockUnit = (item: ItemProfile, unit: string | null, quantityMilli: number): number => {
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

export async function planMaterial(env: Env, v: MaterialAsk): Promise<Material> {
  const q = await quotationSummary(env, v.quotationId); if (!q) throw new EngineError("not_found", "There is no such quotation.");
  if (q.status !== "accepted") throw new EngineError("invalid_state", q.status === "superseded" ? "That quotation was replaced by a newer one, so order from the one the customer accepted." : "The customer has not accepted that quotation yet, so nothing is ordered for it.");
  const { need, words } = await needed(env, q.id), jobId = await jobOf(env, q.id), made = await ordersFor(env, q.id), kept = new Map<number, number>(), used = new Map<number, number>(), coming = new Map<number, number>(), add = (m: Map<number, number>, id: number, n: number) => m.set(id, (m.get(id) ?? 0) + n);
  for (const r of await allReservations(env, { status: "outstanding" })) if (r.forDocumentId === q.id || (jobId !== null && r.forJobId === jobId)) add(kept, r.itemId, r.remainingMilli);
  if (jobId !== null) for (const i of (await stockForJob(env, jobId, null)).issued) add(used, i.itemId, i.quantityMilli);
  for (const o of made) for (const l of await orderProgress(env, o.id)) {
    if (l.itemId === null) continue; const left = (o.status === "cancelled" || o.status === "closed" ? l.receivedMilli : l.orderedMilli) - l.stockedMilli, item = await itemProfile(env, l.itemId);
    if (left > 0 && item) add(coming, l.itemId, inStockUnit(item, l.unit, left));
  }
  const rows: MaterialRow[] = [], notStock = [...words], choice = new Map((v.choose ?? []).map((c) => [c.itemId, c])), stranger = (v.choose ?? []).find((c) => !need.has(c.itemId));
  if (stranger) throw new EngineError("invalid_input", "One of those products is not on that quotation.");
  for (const [itemId, neededMilli] of need) {
    const item = (await itemProfile(env, itemId))!, c = choice.get(itemId), all = (await onHand(env, itemId)).quantityMilli, freeMilli = Math.max(0, all - await reservedFor(env, itemId));
    const usedMilli = used.get(itemId) ?? 0, keptMilli = kept.get(itemId) ?? 0, comingMilli = coming.get(itemId) ?? 0, open = Math.max(0, neededMilli - usedMilli - keptMilli - comingMilli);
    const prices = (await comparePrices(env, itemId)).prices, best = [...new Map([...prices].reverse().map((p) => [p.supplierId, p])).values()].reverse();   // cheapest first; of one supplier's units the cheapest
    if (!best.length && item.preferredSupplierId === null && all === 0 && !usedMilli && !keptMilli && !comingMilli) { notStock.push(item.name); continue; }   // labour: nobody sells it to us and it was never on a shelf
    const off = c?.off === true, keepMilli = off ? 0 : Math.min(open, freeMilli), toBuyMilli = off ? 0 : open - keepMilli;
    const buyFrom = (p: (typeof best)[number]): Buy => { const a = amount(item, p.unit, toBuyMilli, c?.quantityMilli); return { supplierId: p.supplierId, supplier: p.supplierName ?? `Supplier ${p.supplierId}`, unit: p.unit, ...a, unitPriceMinor: p.costMinor, netMinor: documentTotals([{ quantityMilli: a.quantityMilli, unitPriceMinor: p.costMinor, taxBp: 0 }]).netMinor }; };
    let from: (typeof best)[number] | undefined;
    if (c?.supplierId !== undefined) { from = best.find((p) => p.supplierId === c.supplierId); if (!from) throw new EngineError("invalid_input", `That supplier does not list ${item.name}.`); }
    else from = best.find((p) => p.supplierId === item.preferredSupplierId) ?? (best.length === 1 && item.preferredSupplierId === null ? best[0] : undefined);
    const alike = toBuyMilli > 0 && from ? await cheaperAlike(env, itemId, from.supplierId, from.costPerStockMilliMinor / 1000) : null;
    rows.push({ alike, itemId, name: item.name, unit: item.unit, neededMilli, usedMilli, keptMilli, comingMilli, freeMilli, keepMilli, toBuyMilli, off, buy: toBuyMilli > 0 && from ? buyFrom(from) : null, asks: toBuyMilli > 0 && !from ? (best.length ? "who" : "price") : null, from: toBuyMilli > 0 && best.length > 1 ? best.map((p) => { const b = buyFrom(p); return { supplierId: b.supplierId, supplier: b.supplier, netMinor: b.netMinor }; }) : [] });
  }
  const vat = v.vat ?? await lastVat(env), orders: SupplierOrder[] = [];
  for (const r of rows) {
    if (!r.buy) continue; let o = orders.find((x) => x.supplierId === r.buy!.supplierId); if (!o) { o = { supplierId: r.buy.supplierId, supplier: r.buy.supplier, lines: [], lineItems: [], totals: { netMinor: 0, taxMinor: 0, grossMinor: 0 } }; orders.push(o); }
    const p = r.buy.pack, boxes = p && p.holdsMilli !== 1000 ? ` (${p.count} ${p.count === 1 ? p.name.toLowerCase() : manyOf(p.name.toLowerCase())})` : "";
    o.lines.push({ description: `${r.name.slice(0, 200 - boxes.length)}${boxes}`, quantityMilli: r.buy.quantityMilli, unit: r.buy.unit, unitPriceMinor: r.buy.unitPriceMinor, taxBp: vat ? STANDARD_RATE_BP : 0 }); o.lineItems.push({ lineNo: o.lines.length, itemId: r.itemId });
  }
  for (const o of orders) o.totals = documentTotals(o.lines);
  return { quotation: q, number: await knownNumber(env, q), currency: q.currency, jobId, rows, notStock, vat, keep: rows.filter((r) => r.keepMilli > 0).map((r) => ({ itemId: r.itemId, name: r.name, unit: r.unit, quantityMilli: r.keepMilli })), orders, made };
}
/** Boxes, not boxs. */
export const manyOf = (name: string): string => (/(s|x|ch|sh)$/.test(name) ? `${name}es` : `${name}s`);

export interface OrderAllInput extends MaterialAsk { orderedOn: string; currency?: string; keep?: Material["keep"]; orders?: SupplierOrder[] }
/** What would be kept and ordered, or why it cannot be yet: when it is asked for, and again when it is approved. */
export async function planOrderAll(env: Env, v: MaterialAsk): Promise<Material> {
  const m = await planMaterial(env, v), who = m.rows.find((r) => r.asks === "who"), price = m.rows.find((r) => r.asks === "price");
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

/** What arrived and went into stock on an order made for a quotation is kept for it, up to what it still needs. Called inside the transaction that put it there. */
export async function keepArrived(env: Env, orderId: number, came: ReadonlyArray<{ itemId: number; quantityMilli: number }>, on: string, ctx: Ctx): Promise<void> {
  const id = await forQuotation(env, orderId); if (id === null) return;
  const q = await quotationSummary(env, id); if (!q || q.status !== "accepted") return;
  const { jobId, rows } = await planMaterial(env, { quotationId: id }); if (jobId !== null && (await jobOrThrow(env, jobId)).cancelled) return;
  for (const itemId of new Set(came.map((c) => c.itemId))) {
    const r = rows.find((x) => x.itemId === itemId); if (!r) continue;
    const n = Math.min(r.keepMilli, came.filter((c) => c.itemId === itemId).reduce((t, c) => t + c.quantityMilli, 0));
    if (n > 0) await reserveStock(env, { itemId, quantityMilli: n, reservedOn: on, forDocumentId: id, ...(jobId !== null ? { jobId } : {}) }, ctx);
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
