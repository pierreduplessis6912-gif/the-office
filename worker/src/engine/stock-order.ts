// ORDERING IN ONE GO (docs/decisions/stock-line.md): what accepted quotes need and what the shelf runs short of, together: one order for each supplier. Which line is for whose quote is kept on the order (`forLines`), so what arrives is kept for that customer and the rest is free stock. The sums are the same as for one quote (quote-order.ts): list prices, whole boxes, and what is not known is asked.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { recordPurchaseOrder, reserveStock, type Ctx } from "./facts";
import { todayHere } from "./job-days";
import { documentTotals } from "./money";
import { checkMaterialAsk, lastVat, offersFor, orderLine, planMaterial, planOrderAll, type Buy, type MaterialAsk, type SupplierOrder } from "./quote-order";
import { partyProfile } from "./parties";
import { checkDate, quotationSummary } from "./quotations";
import { itemProfile, onHand, reservedFor } from "./stock";
import { snagsNow, type SnagNow } from "./snag-needs";
import { lineWords } from "./spoken-quote";
import { invoicesOf } from "./won";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v), whole = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
/** [quantityMilli] is in the unit it is ordered in when the supplier is known, as on a quote; [stockMilli]: how much is wanted, in the product's own unit. */
export interface ShelfAsk { itemId: number; stockMilli: number; supplierId?: number; quantityMilli?: number; /** For what a straight invoice still owes, not for the shelf (sale-stock.ts). */ invoiceId?: number; /** For what a snag needs (snag-needs.ts). */ snagId?: number }
export interface OneOrder extends SupplierOrder { forLines: Array<{ lineNo: number; quotationId?: number; invoiceId?: number; snagId?: number; jobId?: number }>; reference: string }
export interface StockOrderInput { orderedOn: string; vat?: boolean; quotes: MaterialAsk[]; shelf: ShelfAsk[]; keep?: Kept[]; orders?: OneOrder[]; currency?: string }
export interface Kept { quotationId: number; jobId: number | null; who: string; itemId: number; name: string; unit: string; quantityMilli: number }
export function checkStockOrder(v: unknown): { ok: true; value: StockOrderInput } | { ok: false; reason: string } {
  const bad = (reason: string) => ({ ok: false as const, reason }); if (!isObj(v)) return bad("the request must be an object");
  const s = Object.keys(v).find((k) => !["orderedOn", "vat", "quotes", "shelf", "keep", "orders", "currency"].includes(k)); if (s) return bad(`${s} is not a field of this request`);
  const out: StockOrderInput = { orderedOn: todayHere(), quotes: [], shelf: [] };
  if (v.orderedOn !== undefined) { const d = checkDate(v.orderedOn, "orderedOn"); if (!d.ok) return d; out.orderedOn = d.value; }
  if (v.vat !== undefined) { if (typeof v.vat !== "boolean") return bad("vat must be true or false"); out.vat = v.vat; }
  for (const x of Array.isArray(v.quotes) ? v.quotes : v.quotes === undefined ? [] : [null]) { const a = checkMaterialAsk(x); if (!a.ok) return a; if (a.value.vat !== undefined) return bad("vat is said once, for all of it"); out.quotes.push(a.value); }
  for (const x of Array.isArray(v.shelf) ? v.shelf : v.shelf === undefined ? [] : [null]) {
    if (!isObj(x) || Object.keys(x).some((k) => !["itemId", "stockMilli", "supplierId", "quantityMilli", "invoiceId", "snagId"].includes(k)) || !whole(x.itemId, 1) || !whole(x.stockMilli, 1, 1_000_000_000)) return bad("each shelf line must be {itemId, stockMilli, supplierId?, quantityMilli?, invoiceId?, snagId?}");
    if ((x.supplierId !== undefined && !whole(x.supplierId, 1)) || (x.invoiceId !== undefined && !whole(x.invoiceId, 1)) || (x.snagId !== undefined && (!whole(x.snagId, 1) || x.invoiceId !== undefined)) || (x.quantityMilli !== undefined && !whole(x.quantityMilli, 1, 1_000_000_000))) return bad("supplierId, invoiceId, snagId and quantityMilli must be whole numbers, at least 1");
    out.shelf.push({ itemId: x.itemId, stockMilli: x.stockMilli, ...(x.supplierId !== undefined ? { supplierId: x.supplierId } : {}), ...(x.quantityMilli !== undefined ? { quantityMilli: x.quantityMilli } : {}), ...(x.invoiceId !== undefined ? { invoiceId: x.invoiceId } : {}), ...(x.snagId !== undefined ? { snagId: x.snagId } : {}) });
  }
  if (out.quotes.length > 30 || out.shelf.length > 100) return bad("that is more than fits in one go"); if (!out.quotes.length && !out.shelf.length) return bad("Say what to order.");
  if (new Set(out.quotes.map((q) => q.quotationId)).size !== out.quotes.length || new Set(out.shelf.map((q) => `${q.itemId} ${q.invoiceId ?? ""} ${q.snagId ?? ""}`)).size !== out.shelf.length) return bad("the same thing is named twice");
  if (v.keep !== undefined) { if (!Array.isArray(v.keep)) return bad("keep must be a list"); out.keep = v.keep as Kept[]; } if (v.orders !== undefined) { if (!Array.isArray(v.orders)) return bad("orders must be a list"); out.orders = v.orders as OneOrder[]; } if (v.currency !== undefined) { if (typeof v.currency !== "string" || !/^[A-Z]{3}$/.test(v.currency)) return bad("currency must be a 3-letter code such as ZAR"); out.currency = v.currency; }
  return { ok: true, value: out };
}
export interface StockOrderPlan { keep: Kept[]; orders: OneOrder[]; vat: boolean | null; currency: string }
export async function planStockOrder(env: Env, v: StockOrderInput): Promise<StockOrderPlan> {
  const keep: Kept[] = [], claimed = new Map<number, number>(), vat = v.vat ?? await lastVat(env), wants: Array<{ name: string; buy: Buy; itemId: number; quote: { id: number; number: number } | null; sale?: { id: number; number: number }; snag?: SnagNow }> = []; let currency: string | null = null;
  for (const ask of v.quotes) {
    const m = await planOrderAll(env, { ...ask, ...(vat !== null ? { vat } : {}) }, claimed); if (currency !== null && currency !== m.currency) throw new EngineError("invalid_input", "Those quotes are in different currencies, so order them one at a time."); currency = m.currency;
    const who = (await partyProfile(env, m.quotation.partyId))?.name ?? "A customer"; for (const k of m.keep) { keep.push({ quotationId: m.quotation.id, jobId: m.jobId, who, ...k }); claimed.set(k.itemId, (claimed.get(k.itemId) ?? 0) + k.quantityMilli); }
    for (const r of m.rows) if (r.buy) wants.push({ name: r.name, buy: r.buy, itemId: r.itemId, quote: { id: m.quotation.id, number: m.number } });
  }
  for (const s of v.shelf) {
    const item = await itemProfile(env, s.itemId); if (!item || !item.active) throw new EngineError("not_found", "One of those products is not on the books."); const o = await offersFor(env, item, s.stockMilli, s);
    if (o.asks === "who") throw new EngineError("invalid_input", `More than one supplier lists ${item.name}. Say who it comes from, or leave it out.`); if (!o.buy) throw new EngineError("invalid_input", `No supplier has a price for ${item.name}. Leave it out here and order it by hand, or load a price list.`);
    const sale = s.invoiceId === undefined ? undefined : await saleOf(env, s.invoiceId); const snag = s.snagId === undefined ? undefined : await snagOf(env, s.snagId); wants.push({ name: item.name, buy: o.buy, itemId: item.id, quote: null, ...(sale ? { sale } : {}), ...(snag ? { snag } : {}) });
  }
  if (wants.length && vat === null) throw new EngineError("invalid_input", "Say whether VAT comes on top of these prices.");
  const orders: OneOrder[] = [], numbers = new Map<OneOrder, { quotes: Set<number>; sales: Set<number>; snags: Set<string>; shelf: boolean }>();
  for (const w of wants) {
    let o = orders.find((x) => x.supplierId === w.buy.supplierId); if (!o) { o = { supplierId: w.buy.supplierId, supplier: w.buy.supplier, lines: [], lineItems: [], totals: { netMinor: 0, taxMinor: 0, grossMinor: 0 }, forLines: [], reference: "" }; orders.push(o); numbers.set(o, { quotes: new Set(), sales: new Set(), snags: new Set(), shelf: false }); }
    o.lines.push(orderLine(w.name, w.buy, vat === true)); const lineNo = o.lines.length; o.lineItems.push({ lineNo, itemId: w.itemId }); const n = numbers.get(o)!; if (w.quote) { o.forLines.push({ lineNo, quotationId: w.quote.id }); n.quotes.add(w.quote.number); } else if (w.sale) { o.forLines.push({ lineNo, invoiceId: w.sale.id }); n.sales.add(w.sale.number); } else if (w.snag) { o.forLines.push({ lineNo, snagId: w.snag.snagId, jobId: w.snag.jobId }); n.snags.add(w.snag.customer); } else n.shelf = true;
  }
  for (const o of orders) { o.totals = documentTotals(o.lines); const n = numbers.get(o)!, no = (s: Set<number>) => [...s].map((x) => `#${x}`).join(", "); o.reference = [n.quotes.size ? `Quotation ${no(n.quotes)}` : "", n.sales.size ? `Invoice ${no(n.sales)}` : "", n.snags.size ? `Snag for ${[...n.snags].join(", ")}` : "", n.shelf ? "Stock" : ""].filter(Boolean).join(" and ").slice(0, 60); }
  return { keep, orders, vat, currency: currency ?? "ZAR" };
}
/** The snag something is ordered for, while it is open. */
async function snagOf(env: Env, id: number): Promise<SnagNow> { const s = (await snagsNow(env)).find((x) => x.snagId === id); if (!s) throw new EngineError("invalid_state", "That snag is not open any more, so nothing is ordered for it."); return s; }
/** The invoice something is ordered for, by its number. */
async function saleOf(env: Env, id: number): Promise<{ id: number; number: number }> { const r = (await env.OFFICE_DB.prepare("SELECT d.id, n.number FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.id = ? AND d.kind = 'invoice' AND d.direction = 'sell'").bind(id).first<{ id: number; number: number | null }>()); if (!r) throw new EngineError("not_found", "There is no such invoice."); return { id, number: r.number ?? id }; }
const whoseSale = async (env: Env, id: number): Promise<string> => (await env.OFFICE_DB.prepare("SELECT p.name FROM eng_document d JOIN eng_party p ON p.id = d.party_id WHERE d.id = ?").bind(id).first<{ name: string }>())?.name ?? "a customer";
export interface PlanRow { itemId: number; quotationId: number | null; invoiceId?: number; snagId?: number; customer: string | null; paid: boolean; name: string; unit: string; /** Wanted, in its own unit. */ stockMilli: number; keepMilli: number; leftMilli: number; off: boolean; buy: Buy | null; asks: "who" | "price" | null; from: Array<{ supplierId: number; supplier: string; netMinor: number }> }
/** The same, line by line, for the page it is chosen on: nothing is refused, and what has to be answered is on its line. */
export async function draftStockOrder(env: Env, v: StockOrderInput): Promise<{ rows: PlanRow[]; vat: boolean | null; orders: Array<{ supplierId: number; supplier: string } & ReturnType<typeof documentTotals>> }> {
  const rows: PlanRow[] = [], claimed = new Map<number, number>(), vat = v.vat ?? await lastVat(env);
  for (const ask of v.quotes) {
    const m = await planMaterial(env, ask, claimed), customer = (await partyProfile(env, m.quotation.partyId))?.name ?? "A customer", first = (await invoicesOf(env, ask.quotationId)).find((i) => i.part !== "balance" && i.creditedMinor < i.grossMinor), paid = first !== undefined && first.outstandingMinor === 0;
    for (const k of m.keep) claimed.set(k.itemId, (claimed.get(k.itemId) ?? 0) + k.quantityMilli);
    for (const r of m.rows) if ((r.toBuyMilli > 0 && !r.local) || r.keepMilli > 0 || r.off) rows.push({ itemId: r.itemId, quotationId: m.quotation.id, customer, paid, name: r.name, unit: r.unit, stockMilli: r.local ? 0 : r.toBuyMilli, keepMilli: r.keepMilli, leftMilli: r.freeMilli, off: r.off, buy: r.buy, asks: r.asks, from: r.from });
  }
  for (const s of v.shelf) { const i = await itemProfile(env, s.itemId); if (!i) continue; const o = await offersFor(env, i, s.stockMilli, s), left = Math.max(0, (await onHand(env, i.id)).quantityMilli - await reservedFor(env, i.id)); rows.push({ itemId: i.id, quotationId: null, ...(s.invoiceId !== undefined ? { invoiceId: s.invoiceId } : {}), ...(s.snagId !== undefined ? { snagId: s.snagId } : {}), customer: s.snagId !== undefined ? (await snagOf(env, s.snagId)).customer : s.invoiceId === undefined ? null : await whoseSale(env, s.invoiceId), paid: true, name: i.name, unit: i.unit, stockMilli: s.stockMilli, keepMilli: 0, leftMilli: left, off: false, buy: o.buy, asks: o.asks, from: o.choice }); }
  const by = new Map<number, { supplier: string; lines: ReturnType<typeof orderLine>[] }>(); for (const r of rows) if (r.buy) { const b = by.get(r.buy.supplierId) ?? { supplier: r.buy.supplier, lines: [] }; b.lines.push(orderLine(r.name, r.buy, vat === true)); by.set(r.buy.supplierId, b); }
  return { rows, vat, orders: [...by].map(([supplierId, b]) => ({ supplierId, supplier: b.supplier, ...documentTotals(b.lines) })) };
}
export async function makeStockOrder(tx: Env, v: StockOrderInput, ctx: Ctx): Promise<{ orders: Array<{ documentId: number; number: number }>; eventId: number }> {
  const p = await planStockOrder(tx, v), orders: Array<{ documentId: number; number: number }> = []; let eventId = 0;
  for (const k of p.keep) eventId = (await reserveStock(tx, { itemId: k.itemId, quantityMilli: k.quantityMilli, reservedOn: v.orderedOn, forDocumentId: k.quotationId, ...(k.jobId !== null ? { jobId: k.jobId } : {}) }, ctx)).eventId;
  for (const o of p.orders) { const r = await recordPurchaseOrder(tx, { supplierId: o.supplierId, orderedOn: v.orderedOn, currency: p.currency, reference: o.reference, lines: o.lines, lineItems: o.lineItems, forLines: o.forLines }, ctx); orders.push({ documentId: r.documentId, number: r.number }); eventId = r.eventId; }
  return { orders, eventId };
}
/** The card: what is kept, then each supplier's order, line by line, with who it is for. */
export async function stockOrderCard(env: Env, v: StockOrderInput, money: (minor: number) => string, day: (iso: string) => string): Promise<Array<{ label: string; value: string }>> {
  const whose = async (id: number) => { const q = await quotationSummary(env, id); return (q && (await partyProfile(env, q.partyId))?.name) ?? "a customer"; }, out = [{ label: "Date", value: day(v.orderedOn) }];
  for (const k of v.keep ?? []) out.push({ label: `Kept for ${k.who}`, value: `${k.name}, ${k.quantityMilli / 1000} ${k.unit === "m2" ? "m²" : k.unit}` });
  for (const o of v.orders ?? []) {
    out.push({ label: "Order from", value: o.supplier }, { label: "On it as", value: o.reference });
    for (const [n, l] of o.lines.entries()) { const f = o.forLines.find((x) => x.lineNo === n + 1); out.push({ label: l.description, value: `${lineWords({ description: l.description, quantityMilli: l.quantityMilli, ...(l.unit ? { unit: l.unit } : {}) } as Parameters<typeof lineWords>[0], money(l.unitPriceMinor))}, for ${f?.quotationId !== undefined ? await whose(f.quotationId) : f?.invoiceId !== undefined ? await whoseSale(env, f.invoiceId) : f?.snagId !== undefined ? `the snag at ${(await snagsNow(env)).find((s) => s.snagId === f.snagId)?.customer ?? "a customer"}` : "your shelf"}` }); }
    out.push({ label: `${o.supplier} comes to`, value: v.vat ? `${money(o.totals.grossMinor)}, which is ${money(o.totals.netMinor)} and ${money(o.totals.taxMinor)} VAT` : `${money(o.totals.grossMinor)}, no VAT on top` });
  }
  return out;
}
