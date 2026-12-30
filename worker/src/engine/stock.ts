// STOCK (docs/decisions/inventory.md and inventory-integration.md). Items, locations and one immutable movement ledger (eng_item, eng_location, eng_stock_move, migration 0005). A movement's QUANTITY is in thousandths and its VALUE in minor units is the
// authoritative value moved: stock on hand is the sum of signed quantities and stock value the sum of signed values, so zero quantity is exactly zero value. Cost is WEIGHTED AVERAGE, company-wide per item, STAMPED when a movement is recorded and never
// changed after (an issue carries the average at that moment); LIFO is never offered (IAS 2 and the South African courts). Stock can never go negative, per item and per location; a mistake is corrected by a reversing movement, never an edit. Everything else
// (an item's current name and reorder level, what is on hand, its average cost) is DERIVED. This file only READS and validates; facts.ts is the one write path. All money arithmetic uses BigInt: quantity times value overflows a double.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { checkDate } from "./quotations";
import { partyProfile } from "./parties";
import { eventsAbout, once, oneOfMany } from "./once";
import { quotationSummary } from "./quotations";
import { onOrderEntries, orderLineItems, receiptLineSource, stockedByReceiptLine } from "./purchasing";
import { lineNetMinor } from "./money";
import { isEffective } from "./ledger";
import { listVsOrder } from "./supplier-prices";
import { convertCost, convertQuantity, readUnitCard, readUnitInput, resolveUnit, unitsOf, type Entered, type UnitDef } from "./units";

export const LOCATION_KINDS = ["warehouse", "vehicle", "site", "in_transit"] as const;
export const ADJUST_REASONS = ["damage", "loss", "theft", "found", "correction", "write_off"] as const;
export const ISSUE_REASONS = ["job", "sale", "use", "returned_to_supplier", "other"] as const;
export const IN_KINDS = ["receive", "transfer_in", "adjust_in", "reversal_in"] as const;
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const one = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T | null> => (await env.OFFICE_DB.prepare(sql).bind(...binds).first<T>()) ?? null;
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return isObj(v) ? v : {}; } catch { return {}; } };
const MAX_QTY = 1_000_000_000_000, MAX_COST = 1_000_000_000_000;
const SIGN_SQL = "CASE WHEN kind IN ('receive', 'transfer_in', 'adjust_in', 'reversal_in') THEN 1 ELSE -1 END";

/** round(a * b / c) half up, exactly (BigInt): a quantity (thousandths) times a value can pass 2^53. */
export function mulDiv(a: number, b: number, c: number): number {
  if (c === 0) throw new EngineError("invalid_state", "Cannot divide by zero.");
  const n = BigInt(a) * BigInt(b), d = BigInt(c);
  return Number((2n * n + d) / (2n * d));
}
/** the value of `quantityMilli` units at `unitCostMinor` each */
export const valueOf = (quantityMilli: number, unitCostMinor: number): number => {
  const v = mulDiv(quantityMilli, unitCostMinor, 1000);
  if (!Number.isSafeInteger(v)) throw new EngineError("invalid_input", "That quantity at that cost comes to more than can be recorded exactly.");
  return v;
};

// ---- validation (pure) -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const text = (v: unknown, label: string, max: number): Checked<string> => (typeof v === "string" && v.trim() && v.trim().length <= max ? { ok: true, value: v.trim().replace(/\s+/g, " ") } : { ok: false, reason: `${label} must be 1 to ${max} characters` });
const strayOf = (o: Record<string, unknown>, allowed: string[]) => Object.keys(o).find((k) => !allowed.includes(k));
const qty = (v: unknown, label: string): Checked<number> => (whole(v, 1, MAX_QTY) ? { ok: true, value: v } : { ok: false, reason: `${label} must be a whole number of thousandths, at least 1` });

/** The rest of an item's stock card: how it is described, grouped, scanned and bought. Every field is optional text kept as the owner typed it; pack sizes say how many of the item's unit one named pack holds (a box of 10 m2). */
export interface Pack { name: string; unitsMilli: number; barcode?: string }
/** A KIT is a stock item made of components: sold as one line, it issues its components from stock and costs the sum of them. [quantityMilli] is how much of the component's own unit one kit takes. */
export interface Component { itemId: number; quantityMilli: number }
const MAX_COMPONENTS = 20;
export interface ItemCard { description: string | null; category: string | null; brand: string | null; barcode: string | null; supplierCode: string | null; origin: string | null; usualMarginPercent: number | null; tracksLots: boolean; tracksSerials: boolean; components: Component[]; packs: Pack[]; unitCode: string | null; units: UnitDef[] }
export const CARD_TEXT_FIELDS = { description: 500, category: 60, brand: 60, barcode: 40, supplierCode: 60, origin: 60 } as const;
const CARD_KEYS = [...Object.keys(CARD_TEXT_FIELDS), "usualMarginPercent", "tracksLots", "tracksSerials", "components", "packs", "unitCode", "units"];
const MAX_PACKS = 6;
const cardText = (v: unknown, label: string, max: number, clearable: boolean): Checked<string | null> => {
  if (v === null && clearable) return { ok: true, value: null };
  if (typeof v !== "string" || !v.trim() || v.trim().length > max) return { ok: false, reason: `${label} must be 1 to ${max} characters${clearable ? ", or null to clear it" : ""}` };
  return { ok: true, value: v.trim().replace(/\s+/g, " ") };
};
/** Reads the card fields out of [v] into [out]; on a revision [clearable] lets null empty a field and [] empty the pack list. */
function readCard(v: Record<string, unknown>, out: Partial<{ [K in keyof ItemCard]: ItemCard[K] }>, clearable: boolean): string | null {
  for (const [k, max] of Object.entries(CARD_TEXT_FIELDS)) {
    if (v[k] === undefined) continue;
    const t = cardText(v[k], k, max, clearable); if (!t.ok) return t.reason;
    (out as Record<string, unknown>)[k] = t.value;
  }
  if (v.usualMarginPercent !== undefined) {
    // what the owner normally makes on this product, as a margin (the part of the price kept), in tenths of a percent; it marks the dial and is never applied by itself
    if (v.usualMarginPercent === null && clearable) out.usualMarginPercent = null;
    else if (typeof v.usualMarginPercent !== "number" || !Number.isFinite(v.usualMarginPercent) || v.usualMarginPercent < 0 || v.usualMarginPercent >= 100 || Math.abs(v.usualMarginPercent * 10 - Math.round(v.usualMarginPercent * 10)) > 1e-9) return `usualMarginPercent must be a margin from 0 up to, not including, 100, in tenths of a percent${clearable ? ", or null to clear it" : ""}`;
    else out.usualMarginPercent = Math.round(v.usualMarginPercent * 10) / 10;
  }
  if (v.tracksSerials !== undefined) { if (typeof v.tracksSerials !== "boolean") return "tracksSerials must be true or false"; out.tracksSerials = v.tracksSerials; }
  if (v.tracksLots !== undefined) { if (typeof v.tracksLots !== "boolean") return "tracksLots must be true or false"; out.tracksLots = v.tracksLots; }
  if (v.components !== undefined) {
    if (!Array.isArray(v.components) || v.components.length > MAX_COMPONENTS || (!clearable && v.components.length === 0)) return `components must be a list of 1 to ${MAX_COMPONENTS} parts${clearable ? " (an empty list makes it an ordinary item again)" : ""}`;
    const comps: Component[] = []; const seen = new Set<number>();
    for (const x of v.components) {
      if (!isObj(x)) return "each component must be an object {itemId, quantityMilli}";
      const bad = strayOf(x, ["itemId", "quantityMilli"]); if (bad) return `${bad} is not a field of a component`;
      if (!whole(x.itemId, 1, Number.MAX_SAFE_INTEGER)) return "a component's itemId must be a record number";
      if (!whole(x.quantityMilli, 1, MAX_QTY)) return "a component's quantityMilli must be a whole number of thousandths, at least 1 (how much one kit takes)";
      if (seen.has(x.itemId)) return "a part is listed twice: give one line with the total"; seen.add(x.itemId);
      comps.push({ itemId: x.itemId, quantityMilli: x.quantityMilli });
    }
    out.components = comps;
  }
  if (v.packs !== undefined) {
    if (!Array.isArray(v.packs) || v.packs.length > MAX_PACKS || (!clearable && v.packs.length === 0)) return `packs must be a list of 1 to ${MAX_PACKS} packs${clearable ? " (an empty list clears them)" : ""}`;
    const packs: Pack[] = []; const seen = new Set<string>();
    for (const x of v.packs) {
      if (!isObj(x)) return "each pack must be an object {name, unitsMilli, barcode?}";
      const bad = strayOf(x, ["name", "unitsMilli", "barcode"]); if (bad) return `${bad} is not a field of a pack`;
      const n = text(x.name, "a pack's name", 30); if (!n.ok) return n.reason;
      if (!whole(x.unitsMilli, 1, MAX_QTY)) return "a pack's unitsMilli must be a whole number of thousandths, at least 1 (how many of the item's unit the pack holds)";
      if (seen.has(n.value.toLowerCase())) return `there are two packs called ${n.value}`; seen.add(n.value.toLowerCase());
      const pack: Pack = { name: n.value, unitsMilli: x.unitsMilli };
      if (x.barcode !== undefined) { const b = cardText(x.barcode, "a pack's barcode", 40, false); if (!b.ok) return b.reason; pack.barcode = b.value as string; }
      packs.push(pack);
    }
    out.packs = packs;
  }
  return readUnitCard(v, out as { unitCode?: string | null; units?: UnitDef[] }, clearable, typeof v.unit === "string" ? v.unit : undefined);
}
export interface ItemInput extends Partial<Omit<ItemCard, "packs" | "units" | "components">> { components?: Component[]; sku: string; name: string; unit: string; reorderLevelMilli?: number; reorderQtyMilli?: number; preferredSupplierId?: number; packs?: Pack[]; units?: UnitDef[] }
export function checkItemInput(v: unknown): Checked<ItemInput> {
  if (!isObj(v)) return { ok: false, reason: "the item must be an object" };
  const s = strayOf(v, ["sku", "name", "unit", "reorderLevelMilli", "reorderQtyMilli", "preferredSupplierId", ...CARD_KEYS]); if (s) return { ok: false, reason: `${s} is not a field of an item` };
  const sku = text(v.sku, "sku", 40); if (!sku.ok) return sku; const name = text(v.name, "name", 120); if (!name.ok) return name; const unit = text(v.unit, "unit", 20); if (!unit.ok) return unit;
  const out: ItemInput = { sku: sku.value, name: name.value, unit: unit.value };
  if (v.reorderLevelMilli !== undefined) { if (!whole(v.reorderLevelMilli, 0, MAX_QTY)) return { ok: false, reason: "reorderLevelMilli must be a whole number of thousandths, 0 or more" }; out.reorderLevelMilli = v.reorderLevelMilli; }
  if (v.reorderQtyMilli !== undefined) { if (!whole(v.reorderQtyMilli, 1, MAX_QTY)) return { ok: false, reason: "reorderQtyMilli must be a whole number of thousandths, at least 1" }; out.reorderQtyMilli = v.reorderQtyMilli; }
  if (v.preferredSupplierId !== undefined) { if (!whole(v.preferredSupplierId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "preferredSupplierId must be a record number" }; out.preferredSupplierId = v.preferredSupplierId; }
  const bad = readCard(v, out as Partial<ItemCard>, false); if (bad) return { ok: false, reason: bad };
  return { ok: true, value: out };
}
export interface ItemRevision extends Partial<ItemCard> { itemId: number; name?: string; reorderLevelMilli?: number; reorderQtyMilli?: number; preferredSupplierId?: number | null; active?: boolean }
export function checkItemRevision(v: unknown): Checked<ItemRevision> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = strayOf(v, ["itemId", "name", "reorderLevelMilli", "reorderQtyMilli", "preferredSupplierId", "active", ...CARD_KEYS]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId must be a record number" };
  const out: ItemRevision = { itemId: v.itemId };
  if (v.name !== undefined) { const n = text(v.name, "name", 120); if (!n.ok) return n; out.name = n.value; }
  if (v.reorderLevelMilli !== undefined) { if (!whole(v.reorderLevelMilli, 0, MAX_QTY)) return { ok: false, reason: "reorderLevelMilli must be a whole number of thousandths, 0 or more" }; out.reorderLevelMilli = v.reorderLevelMilli; }
  if (v.reorderQtyMilli !== undefined) { if (!whole(v.reorderQtyMilli, 1, MAX_QTY)) return { ok: false, reason: "reorderQtyMilli must be a whole number of thousandths, at least 1" }; out.reorderQtyMilli = v.reorderQtyMilli; }
  if (v.preferredSupplierId !== undefined) { if (v.preferredSupplierId !== null && !whole(v.preferredSupplierId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "preferredSupplierId must be a record number, or null to clear it" }; out.preferredSupplierId = v.preferredSupplierId as number | null; }
  if (v.active !== undefined) { if (typeof v.active !== "boolean") return { ok: false, reason: "active must be true or false" }; out.active = v.active; }
  const bad = readCard(v, out as Partial<ItemCard>, true); if (bad) return { ok: false, reason: bad };
  if (Object.keys(out).length === 1) return { ok: false, reason: "nothing to change: say what about the item changes" };
  return { ok: true, value: out };
}
export interface LocationInput { name: string; kind: string }
export function checkLocationInput(v: unknown): Checked<LocationInput> {
  if (!isObj(v)) return { ok: false, reason: "the location must be an object" };
  const s = strayOf(v, ["name", "kind"]); if (s) return { ok: false, reason: `${s} is not a field of a location` };
  const name = text(v.name, "name", 80); if (!name.ok) return name;
  if (typeof v.kind !== "string" || !(LOCATION_KINDS as readonly string[]).includes(v.kind)) return { ok: false, reason: `kind must be one of ${LOCATION_KINDS.join(", ")}` };
  return { ok: true, value: { name: name.value, kind: v.kind } };
}
export interface ReceiveInput { inUnit?: string; entered?: Entered; valueMinor?: number; itemId: number; locationId: number; quantityMilli: number; receivedOn: string; unitCostMinor?: number; receipt?: { documentId: number; lineNo: number }; landedMinor?: number; landedKind?: string; lot?: LotInput; serials?: string[] }
/** The batch a quantity came in: a code (up to 40 characters, kept as typed) and, if it has one, the day it expires. */
export interface LotInput { code: string; expiresOn?: string }
/** Serial numbers: each is one unit, 1 to 40 characters, none twice; the quantity is exactly that many whole units. */
export function readSerials(v: unknown, quantityMilli: unknown): { ok: true; value: string[] } | { ok: false; reason: string } {
  if (!Array.isArray(v) || v.length < 1 || v.length > 200) return { ok: false, reason: "serials must be a list of 1 to 200 serial numbers" };
  const out: string[] = [];
  for (const x of v) { if (typeof x !== "string" || x.trim().length < 1 || x.trim().length > 40) return { ok: false, reason: "a serial number is 1 to 40 characters" }; if (out.some((y) => y.toLowerCase() === x.trim().toLowerCase())) return { ok: false, reason: `serial ${x.trim()} is listed twice` }; out.push(x.trim()); }
  if (quantityMilli !== out.length * 1000) return { ok: false, reason: `quantityMilli must be ${out.length * 1000}: one unit for each of the ${out.length} serial numbers` };
  return { ok: true, value: out };
}
export function readLotCode(v: unknown): { ok: true; value: string } | { ok: false; reason: string } {
  if (typeof v !== "string" || v.trim().length < 1 || v.trim().length > 40) return { ok: false, reason: "lot is the code of the lot, 1 to 40 characters" };
  return { ok: true, value: v.trim() };
}
export function readLot(v: unknown): { ok: true; value: LotInput } | { ok: false; reason: string } {
  if (!isObj(v)) return { ok: false, reason: "lot must be {code, expiresOn?}" };
  const bad = strayOf(v, ["code", "expiresOn"]); if (bad) return { ok: false, reason: `${bad} is not a field of a lot` };
  if (typeof v.code !== "string" || v.code.trim().length < 1 || v.code.trim().length > 40) return { ok: false, reason: "a lot code is 1 to 40 characters" };
  const out: LotInput = { code: v.code.trim() };
  if (v.expiresOn !== undefined) { const d = checkDate(v.expiresOn, "expiresOn"); if (!d.ok) return d; out.expiresOn = d.value; }
  return { ok: true, value: out };
}
export const LANDED_KINDS = ["freight", "duty", "clearing", "insurance", "other"] as const;
export function checkReceiveInput(v: unknown): Checked<ReceiveInput> {
  if (!isObj(v)) return { ok: false, reason: "the receipt must be an object" };
  const s = strayOf(v, ["itemId", "locationId", "quantityMilli", "receivedOn", "unitCostMinor", "receipt", "valueMinor", "inUnit", "entered", "landedMinor", "landedKind", "lot", "serials"]); if (s) return { ok: false, reason: `${s} is not a field of a stock receipt` };
  const un = readUnitInput(v); if (!un.ok) return un;
  if (!whole(v.itemId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.locationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId and locationId must be record numbers" };
  const q = qty(v.quantityMilli, "quantityMilli"); if (!q.ok) return q; const d = checkDate(v.receivedOn, "receivedOn"); if (!d.ok) return d;
  const out: ReceiveInput = { itemId: v.itemId, locationId: v.locationId, quantityMilli: q.value, receivedOn: d.value, ...un.value };
  if (v.unitCostMinor !== undefined) { if (!whole(v.unitCostMinor, 0, MAX_COST)) return { ok: false, reason: "unitCostMinor must be a whole number of cents, 0 or more" }; out.unitCostMinor = v.unitCostMinor; }
  if (v.receipt !== undefined) {
    if (!isObj(v.receipt) || strayOf(v.receipt, ["documentId", "lineNo"]) || !whole(v.receipt.documentId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.receipt.lineNo, 1, 100000)) return { ok: false, reason: "receipt must be {documentId, lineNo}: the goods receipt and the line the stock arrived on" };
    out.receipt = { documentId: v.receipt.documentId, lineNo: v.receipt.lineNo };
  }
  if (v.valueMinor !== undefined) { if (!whole(v.valueMinor, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "valueMinor must be the value the engine worked out" }; out.valueMinor = v.valueMinor; }
  if (v.serials !== undefined) {
    const sr = readSerials(v.serials, v.quantityMilli); if (!sr.ok) return sr;
    if (v.lot !== undefined || v.landedMinor !== undefined || v.receipt !== undefined || v.inUnit !== undefined || v.entered !== undefined) return { ok: false, reason: "serial numbers are received on their own: not with a lot, freight, a goods receipt or another unit" };
    out.serials = sr.value;
  }
  if (v.lot !== undefined) { const l = readLot(v.lot); if (!l.ok) return l; out.lot = l.value; }
  if (v.landedMinor !== undefined || v.landedKind !== undefined) {
    if (!whole(v.landedMinor, 1, MAX_COST)) return { ok: false, reason: "landedMinor must be the whole cents of freight, duty or the like that came with these goods, more than 0" };
    if (typeof v.landedKind !== "string" || !(LANDED_KINDS as readonly string[]).includes(v.landedKind)) return { ok: false, reason: `landedKind must say what the extra cost is: ${LANDED_KINDS.join(", ")}` };
    out.landedMinor = v.landedMinor; out.landedKind = v.landedKind;
  }
  if (out.receipt && out.unitCostMinor !== undefined) return { ok: false, reason: "a receipt from a goods receipt takes its cost from that line: do not also give a cost" };
  if (!out.receipt && out.unitCostMinor === undefined) return { ok: false, reason: "give the cost of each unit (unitCostMinor), or the goods receipt line the stock arrived on" };
  return { ok: true, value: out };
}
export interface IssueInput { inUnit?: string; entered?: Entered; valueMinor?: number; itemId: number; locationId: number; quantityMilli: number; issuedOn: string; reason: string; jobRef?: string; jobId?: number; documentId?: number; lineNo?: number; reservationId?: number; lot?: string; serials?: string[] }
export function checkIssueInput(v: unknown): Checked<IssueInput> {
  if (!isObj(v)) return { ok: false, reason: "the issue must be an object" };
  const s = strayOf(v, ["itemId", "locationId", "quantityMilli", "issuedOn", "reason", "jobRef", "jobId", "documentId", "lineNo", "valueMinor", "reservationId", "inUnit", "entered", "lot", "serials"]); if (s) return { ok: false, reason: `${s} is not a field of a stock issue` };
  const un = readUnitInput(v); if (!un.ok) return un;
  if (!whole(v.itemId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.locationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId and locationId must be record numbers" };
  const q = qty(v.quantityMilli, "quantityMilli"); if (!q.ok) return q; const d = checkDate(v.issuedOn, "issuedOn"); if (!d.ok) return d;
  if (typeof v.reason !== "string" || !(ISSUE_REASONS as readonly string[]).includes(v.reason)) return { ok: false, reason: `reason must be one of ${ISSUE_REASONS.join(", ")}` };
  const out: IssueInput = { itemId: v.itemId, locationId: v.locationId, quantityMilli: q.value, issuedOn: d.value, reason: v.reason, ...un.value };
  if (v.serials !== undefined) {
    const sr = readSerials(v.serials, q.value); if (!sr.ok) return sr;
    if (v.lot !== undefined || v.documentId !== undefined || v.reservationId !== undefined || v.inUnit !== undefined || v.entered !== undefined) return { ok: false, reason: "serial numbers are issued on their own: not with a lot, an invoice line, a reservation or another unit" };
    out.serials = sr.value;
  }
  if (v.lot !== undefined) { if (typeof v.lot !== "string" || v.lot.trim().length < 1 || v.lot.trim().length > 40) return { ok: false, reason: "lot is the code of the lot to issue from" }; out.lot = v.lot.trim(); }
  if (v.jobRef !== undefined) { const j = text(v.jobRef, "jobRef", 60); if (!j.ok) return j; out.jobRef = j.value; }
  if (v.jobId !== undefined) { if (!whole(v.jobId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "jobId must be a record number" }; out.jobId = v.jobId; }
  if (v.reason === "job" && out.jobRef === undefined && out.jobId === undefined) return { ok: false, reason: "an issue for a job names the job (jobId, or its jobRef)" };
  if (out.jobId !== undefined && v.reason !== "job") return { ok: false, reason: "a job is only named on an issue whose reason is job" };
  if (v.valueMinor !== undefined) { if (!whole(v.valueMinor, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "valueMinor must be the value the engine worked out" }; out.valueMinor = v.valueMinor; }
  if (v.reservationId !== undefined) { if (!whole(v.reservationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "reservationId must be a record number" }; out.reservationId = v.reservationId; }
  if ((v.documentId === undefined) !== (v.lineNo === undefined)) return { ok: false, reason: "name both the document and its line (documentId and lineNo), or neither" };
  if (v.documentId !== undefined) { if (!whole(v.documentId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.lineNo, 1, 100000)) return { ok: false, reason: "documentId and lineNo must be record and line numbers" }; out.documentId = v.documentId; out.lineNo = v.lineNo as number; }
  return { ok: true, value: out };
}
export interface TransferInput { inUnit?: string; entered?: Entered; itemId: number; fromLocationId: number; toLocationId: number; quantityMilli: number; movedOn: string; lot?: string }
export function checkTransferInput(v: unknown): Checked<TransferInput> {
  if (!isObj(v)) return { ok: false, reason: "the transfer must be an object" };
  const s = strayOf(v, ["itemId", "fromLocationId", "toLocationId", "quantityMilli", "movedOn", "inUnit", "entered", "lot"]); if (s) return { ok: false, reason: `${s} is not a field of a transfer` };
  const un = readUnitInput(v); if (!un.ok) return un;
  if (!whole(v.itemId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.fromLocationId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.toLocationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId, fromLocationId and toLocationId must be record numbers" };
  if (v.fromLocationId === v.toLocationId) return { ok: false, reason: "a transfer must go to a different location" };
  const q = qty(v.quantityMilli, "quantityMilli"); if (!q.ok) return q; const d = checkDate(v.movedOn, "movedOn"); if (!d.ok) return d;
  const lotCode = v.lot === undefined ? undefined : readLotCode(v.lot); if (lotCode && !lotCode.ok) return lotCode;
  return { ok: true, value: { itemId: v.itemId, fromLocationId: v.fromLocationId, toLocationId: v.toLocationId, quantityMilli: q.value, movedOn: d.value, ...(lotCode ? { lot: lotCode.value } : {}), ...un.value } };
}
export interface AdjustInput { inUnit?: string; entered?: Entered; valueMinor?: number; itemId: number; locationId: number; direction: "in" | "out"; quantityMilli: number; adjustedOn: string; reason: string; note?: string; unitCostMinor?: number; lot?: LotInput }
export function checkAdjustInput(v: unknown): Checked<AdjustInput> {
  if (!isObj(v)) return { ok: false, reason: "the adjustment must be an object" };
  const s = strayOf(v, ["itemId", "locationId", "direction", "quantityMilli", "adjustedOn", "reason", "note", "unitCostMinor", "valueMinor", "inUnit", "entered", "lot"]); if (s) return { ok: false, reason: `${s} is not a field of an adjustment` };
  const un = readUnitInput(v); if (!un.ok) return un;
  if (!whole(v.itemId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.locationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId and locationId must be record numbers" };
  if (v.direction !== "in" && v.direction !== "out") return { ok: false, reason: "direction must be in or out" };
  const q = qty(v.quantityMilli, "quantityMilli"); if (!q.ok) return q; const d = checkDate(v.adjustedOn, "adjustedOn"); if (!d.ok) return d;
  if (typeof v.reason !== "string" || !(ADJUST_REASONS as readonly string[]).includes(v.reason)) return { ok: false, reason: `reason must be one of ${ADJUST_REASONS.join(", ")} (an adjustment is always explained)` };
  const out: AdjustInput = { itemId: v.itemId, locationId: v.locationId, direction: v.direction, quantityMilli: q.value, adjustedOn: d.value, reason: v.reason, ...un.value };
  if (v.lot !== undefined) { const l = readLot(v.lot); if (!l.ok) return l; out.lot = l.value; }
  if (v.note !== undefined) { const n = text(v.note, "note", 200); if (!n.ok) return n; out.note = n.value; }
  if (v.valueMinor !== undefined) { if (!whole(v.valueMinor, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "valueMinor must be the value the engine worked out" }; out.valueMinor = v.valueMinor; }
  if (v.unitCostMinor !== undefined) { if (!whole(v.unitCostMinor, 0, MAX_COST)) return { ok: false, reason: "unitCostMinor must be a whole number of cents, 0 or more" }; if (v.direction === "out") return { ok: false, reason: "stock going out leaves at its average cost: do not give a cost" }; out.unitCostMinor = v.unitCostMinor; }
  return { ok: true, value: out };
}
export interface StockReverseInput { moveId: number; reason: string; reversedOn: string }
export function checkReverseInput(v: unknown): Checked<StockReverseInput> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = strayOf(v, ["moveId", "reason", "reversedOn"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.moveId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "moveId must be a record number" };
  const r = text(v.reason, "reason", 200); if (!r.ok) return r; const d = checkDate(v.reversedOn, "reversedOn"); if (!d.ok) return d;
  return { ok: true, value: { moveId: v.moveId, reason: r.value, reversedOn: d.value } };
}

export interface ReserveInput { inUnit?: string; entered?: Entered; itemId: number; quantityMilli: number; reservedOn: string; locationId?: number; forDocumentId?: number; forRef?: string; jobId?: number; note?: string }
export function checkReserveInput(v: unknown): Checked<ReserveInput> {
  if (!isObj(v)) return { ok: false, reason: "the reservation must be an object" };
  const s = strayOf(v, ["itemId", "quantityMilli", "reservedOn", "locationId", "forDocumentId", "forRef", "jobId", "note", "inUnit", "entered"]); if (s) return { ok: false, reason: `${s} is not a field of a reservation` };
  const un = readUnitInput(v); if (!un.ok) return un;
  if (!whole(v.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId must be a record number" };
  const q = qty(v.quantityMilli, "quantityMilli"); if (!q.ok) return q; const d = checkDate(v.reservedOn, "reservedOn"); if (!d.ok) return d;
  const out: ReserveInput = { itemId: v.itemId, quantityMilli: q.value, reservedOn: d.value, ...un.value };
  if (v.locationId !== undefined) { if (!whole(v.locationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "locationId must be a record number" }; out.locationId = v.locationId; }
  if (v.forDocumentId !== undefined) { if (!whole(v.forDocumentId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "forDocumentId must be a record number" }; out.forDocumentId = v.forDocumentId; }
  if (v.forRef !== undefined) { const r = text(v.forRef, "forRef", 60); if (!r.ok) return r; out.forRef = r.value; }
  if (v.note !== undefined) { const n = text(v.note, "note", 200); if (!n.ok) return n; out.note = n.value; }
  if (v.jobId !== undefined) { if (!whole(v.jobId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "jobId must be a record number" }; out.jobId = v.jobId; }
  if (out.forDocumentId === undefined && out.forRef === undefined && out.jobId === undefined) return { ok: false, reason: "say what the stock is held for: a quotation or invoice (forDocumentId) or a job (jobId, or a named job forRef)" };
  return { ok: true, value: out };
}
export interface ReleaseInput { reservationId: number; reason: string; releasedOn: string }
export function checkReleaseInput(v: unknown): Checked<ReleaseInput> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = strayOf(v, ["reservationId", "reason", "releasedOn"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.reservationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "reservationId must be a record number" };
  const r = text(v.reason, "reason", 200); if (!r.ok) return r; const d = checkDate(v.releasedOn, "releasedOn"); if (!d.ok) return d;
  return { ok: true, value: { reservationId: v.reservationId, reason: r.value, releasedOn: d.value } };
}
/** An item tracked by lot is counted lot by lot: a lot here that is not listed is counted as zero; a lot found that the books do not have takes its expiry from [lot] and its cost from the line's unitCostMinor. */
export interface CountLine { inUnit?: string; entered?: Entered; itemId: number; countedMilli: number; unitCostMinor?: number; lots?: Array<{ lot: LotInput; countedMilli: number }> }
export interface CountInput { locationId: number; countedOn: string; complete?: boolean; note?: string; lines: CountLine[]; variances?: unknown }
export function checkCountInput(v: unknown): Checked<CountInput> {
  if (!isObj(v)) return { ok: false, reason: "the count must be an object" };
  const s = strayOf(v, ["locationId", "countedOn", "complete", "note", "lines", "variances"]); if (s) return { ok: false, reason: `${s} is not a field of a count` };
  if (!whole(v.locationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "locationId must be a record number" };
  const d = checkDate(v.countedOn, "countedOn"); if (!d.ok) return d;
  if (v.complete !== undefined && typeof v.complete !== "boolean") return { ok: false, reason: "complete must be true or false" };
  if (!Array.isArray(v.lines) || v.lines.length === 0) return { ok: false, reason: "a count needs at least one line" };
  if (v.lines.length > 500) return { ok: false, reason: "a count may have at most 500 lines" };
  const lines: CountLine[] = [];
  for (const [i, l] of v.lines.entries()) {
    const at = `line ${i + 1}`;
    if (!isObj(l)) return { ok: false, reason: `${at} must be an object` };
    const st = strayOf(l, ["itemId", "countedMilli", "unitCostMinor", "inUnit", "entered", "lots"]); if (st) return { ok: false, reason: `${at}: ${st} is not a field of a count line` };
    const lun = readUnitInput(l, `${at}: `); if (!lun.ok) return lun;
    if (!whole(l.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: `${at}: itemId must be a record number` };
    let lotLines: CountLine["lots"]; let countedTotal: unknown = l.countedMilli;
    if (l.lots !== undefined) {
      if (lun.value.inUnit !== undefined || lun.value.entered !== undefined) return { ok: false, reason: `${at}: a count by lot is in the item's own unit` };
      if (!Array.isArray(l.lots) || l.lots.length > 100) return { ok: false, reason: `${at}: lots must be a list of up to 100 lots` };
      lotLines = []; let sum = 0;
      for (const x of l.lots) {
        if (!isObj(x)) return { ok: false, reason: `${at}: each lot must be {lot: {code, expiresOn?}, countedMilli}` };
        const bad = strayOf(x, ["lot", "countedMilli"]); if (bad) return { ok: false, reason: `${at}: ${bad} is not a field of a counted lot` };
        const lt = readLot(x.lot); if (!lt.ok) return lt;
        if (!whole(x.countedMilli, 0, MAX_QTY)) return { ok: false, reason: `${at}: a counted lot's countedMilli must be a whole number of thousandths, 0 or more` };
        if (lotLines.some((y) => y.lot.code.toLowerCase() === lt.value.code.toLowerCase())) return { ok: false, reason: `${at}: a lot is counted twice` };
        lotLines.push({ lot: lt.value, countedMilli: x.countedMilli }); sum += x.countedMilli;
      }
      if (l.countedMilli !== undefined && l.countedMilli !== sum) return { ok: false, reason: `${at}: countedMilli must be the total of the lots, or left out` };
      countedTotal = sum;
    }
    if (!whole(countedTotal, 0, MAX_QTY)) return { ok: false, reason: `${at}: countedMilli must be a whole number of thousandths, 0 or more` };
    const cl: CountLine = { itemId: l.itemId, countedMilli: countedTotal, ...(lotLines ? { lots: lotLines } : {}), ...lun.value };
    if (l.unitCostMinor !== undefined) { if (!whole(l.unitCostMinor, 0, MAX_COST)) return { ok: false, reason: `${at}: unitCostMinor must be a whole number of cents, 0 or more` }; cl.unitCostMinor = l.unitCostMinor; }
    lines.push(cl);
  }
  if (new Set(lines.map((l) => l.itemId)).size !== lines.length) return { ok: false, reason: "the same item is counted twice: one line per item" };
  const out: CountInput = { locationId: v.locationId, countedOn: d.value, lines };
  if (v.complete !== undefined) out.complete = v.complete as boolean;
  if (v.note !== undefined) { const n = text(v.note, "note", 200); if (!n.ok) return n; out.note = n.value; }
  if (v.variances !== undefined) out.variances = v.variances;   // shown to the approver, never trusted: the variance is worked out again at approval
  return { ok: true, value: out };
}

// ---- reservations (events, derived) ------------------------------------------------------------------------------------------------------------------------------------------------------------------
export type ReservationStatus = "open" | "part_consumed" | "consumed" | "released";
export interface Reservation { id: number; eventId: number; itemId: number; locationId: number | null; quantityMilli: number; reservedOn: string; forDocumentId: number | null; forRef: string | null; forJobId: number | null; note: string | null; consumedMilli: number; releasedMilli: number; remainingMilli: number; status: ReservationStatus }
/** Every reservation as it stands: what was held, what issues drew on it, what was released, what remains. A reservation's number is the id of the event that made it. */
export async function allReservations(env: Env, f: { itemId?: number; status?: string } = {}): Promise<Reservation[]> {
  const want = f.status ?? "outstanding";
  return (await once(env, "reservations", () => foldReservations(env))).filter((r) => (f.itemId === undefined || r.itemId === f.itemId) && (want === "outstanding" ? r.remainingMilli > 0 : want === "any" || want === r.status));
}
export interface Drawn { reservationId: number; quantityMilli: number }
/** What an issue used of what was kept: the one reservation a person named, or those it drew on by itself (drawFor). */
export function drawnBy(p: Record<string, unknown>): Drawn[] {
  if (p.reservationId !== undefined) return [{ reservationId: Number(p.reservationId), quantityMilli: Number(p.quantityMilli) || 0 }];
  return (Array.isArray(p.drawn) ? p.drawn : []).filter(isObj).map((d) => ({ reservationId: Number(d.reservationId), quantityMilli: Number(d.quantityMilli) || 0 }));
}
/** What is kept for the very job an issue is for (by the job, or by a quotation or invoice that belongs to it), oldest first. Material kept for a job is not in that job's own way. */
async function keptForIssue(env: Env, input: IssueInput): Promise<Reservation[]> {
  if (input.reservationId !== undefined) return [];
  if (input.jobId === undefined) return input.documentId === undefined ? [] : (await allReservations(env, { itemId: input.itemId })).filter((r) => (r.locationId === null || r.locationId === input.locationId) && r.forDocumentId === input.documentId);   // kept for the very invoice it goes out on (sale-stock.ts)
  const papers = new Set((await many<{ document_id: number }>(env, "SELECT document_id FROM eng_job_link WHERE job_id = ?", input.jobId)).map((r) => r.document_id));
  return (await allReservations(env, { itemId: input.itemId })).filter((r) => (r.locationId === null || r.locationId === input.locationId) && (r.forJobId === input.jobId || (r.forJobId === null && r.forDocumentId !== null && papers.has(r.forDocumentId))));
}
/** Which of them this issue uses up, worked out when it is written. */
export async function drawFor(env: Env, input: IssueInput): Promise<Drawn[]> {
  const out: Drawn[] = []; let left = input.quantityMilli;
  for (const r of await keptForIssue(env, input)) { if (left <= 0) break; const n = Math.min(left, r.remainingMilli); out.push({ reservationId: r.id, quantityMilli: n }); left -= n; }
  return out;
}
async function foldReservations(env: Env): Promise<Reservation[]> {
  const consumed = new Map<number, number>(), released = new Map<number, number>();
  for (const e of await many<{ payload_json: string }>(env, "SELECT payload_json FROM eng_event WHERE type = 'stock.issued' AND (json_extract(payload_json, '$.reservationId') IS NOT NULL OR json_extract(payload_json, '$.drawn') IS NOT NULL)")) for (const d of drawnBy(parse(e.payload_json))) consumed.set(d.reservationId, (consumed.get(d.reservationId) ?? 0) + d.quantityMilli);
  for (const e of await many<{ payload_json: string }>(env, "SELECT payload_json FROM eng_event WHERE type = 'stock.released'")) { const p = parse(e.payload_json); released.set(Number(p.reservationId), (released.get(Number(p.reservationId)) ?? 0) + (Number(p.quantityMilli) || 0)); }
  const out: Reservation[] = [];
  for (const e of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'stock.reserved' ORDER BY id")) {
    const p = parse(e.payload_json); const c = consumed.get(e.id) ?? 0, r = released.get(e.id) ?? 0, q = Number(p.quantityMilli) || 0, remaining = Math.max(0, q - c - r);
    const status: ReservationStatus = remaining > 0 ? (c > 0 ? "part_consumed" : "open") : r > 0 ? "released" : "consumed";
    const res: Reservation = { id: e.id, eventId: e.id, itemId: Number(p.itemId), locationId: typeof p.locationId === "number" ? p.locationId : null, quantityMilli: q, reservedOn: String(p.reservedOn ?? ""), forDocumentId: typeof p.forDocumentId === "number" ? p.forDocumentId : null, forRef: typeof p.forRef === "string" ? p.forRef : null, forJobId: typeof p.jobId === "number" ? p.jobId : null, note: typeof p.note === "string" ? p.note : null, consumedMilli: c, releasedMilli: r, remainingMilli: remaining, status };
    out.push(res);
  }
  return out;
}
export async function reservationDocument(env: Env, documentId: number): Promise<{ kind: string; status: string | null } | null> {
  const d = await one<{ kind: string }>(env, "SELECT kind FROM eng_document WHERE id = ?", documentId);
  if (!d) return null;
  if (d.kind === "quotation") return { kind: "quotation", status: (await quotationSummary(env, documentId))?.status ?? null };
  return { kind: d.kind, status: null };
}
export async function reservedFor(env: Env, itemId: number, locationId?: number): Promise<number> {
  return (await allReservations(env, { itemId })).filter((r) => locationId === undefined || r.locationId === locationId).reduce((s, r) => s + r.remainingMilli, 0);
}

export interface OrderLineItem { lineNo: number; itemId: number }
export function checkLineItems(v: unknown, lineCount: number): Checked<OrderLineItem[]> {
  if (!Array.isArray(v) || v.length === 0) return { ok: false, reason: "lineItems must be a list of {lineNo, itemId}, or left out" };
  const out: OrderLineItem[] = [];
  for (const [i, e] of v.entries()) {
    if (!isObj(e) || strayOf(e, ["lineNo", "itemId"])) return { ok: false, reason: `lineItems entry ${i + 1} must be {lineNo, itemId}` };
    if (!whole(e.lineNo, 1, lineCount)) return { ok: false, reason: `lineItems entry ${i + 1}: lineNo must be one of the order's ${lineCount} line(s)` };
    if (!whole(e.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: `lineItems entry ${i + 1}: itemId must be a record number` };
    out.push({ lineNo: e.lineNo, itemId: e.itemId });
  }
  if (new Set(out.map((x) => x.lineNo)).size !== out.length) return { ok: false, reason: "the same order line is named twice in lineItems" };
  return { ok: true, value: out };
}
/** Every named item must exist and be active, and the unit of the line it is named on must be one of the item's own units (its stock unit or one of its other units). */
export async function planLineItems(env: Env, items: OrderLineItem[], lines: Array<{ unit: string | null }>) {
  for (const e of items) {
    const item = await requireItem(env, e.itemId);
    const u = lines[e.lineNo - 1]?.unit ?? null;
    if (u !== null && resolveUnit(item, u) === null) throw new EngineError("invalid_input", `Line ${e.lineNo} is in ${u} but ${item.name} is stocked in ${item.unit}${item.card.units.length ? ` (its other units: ${unitsOf(item).split(", ").slice(1).join(", ")})` : ""}.`);
  }
}
export interface DeliveryInput { receiptId: number; locationId: number; receivedOn: string; lines?: Array<{ lineNo: number; quantityMilli: number }>; plan?: unknown; landedMinor?: number; landedKind?: string }
export function checkDeliveryInput(v: unknown): Checked<DeliveryInput> {
  if (!isObj(v)) return { ok: false, reason: "the delivery must be an object" };
  const s = strayOf(v, ["receiptId", "locationId", "receivedOn", "lines", "plan", "landedMinor", "landedKind"]); if (s) return { ok: false, reason: `${s} is not a field of a delivery` };
  if (!whole(v.receiptId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.locationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "receiptId and locationId must be record numbers" };
  const d = checkDate(v.receivedOn, "receivedOn"); if (!d.ok) return d;
  const out: DeliveryInput = { receiptId: v.receiptId, locationId: v.locationId, receivedOn: d.value };
  if (v.landedMinor !== undefined || v.landedKind !== undefined) {   // one bill for the whole delivery, spread over its lines by their value
    if (!whole(v.landedMinor, 1, MAX_COST)) return { ok: false, reason: "landedMinor must be the whole cents of freight, duty or the like for this whole delivery, more than 0" };
    if (typeof v.landedKind !== "string" || !(LANDED_KINDS as readonly string[]).includes(v.landedKind)) return { ok: false, reason: `landedKind must say what the extra cost is: ${LANDED_KINDS.join(", ")}` };
    out.landedMinor = v.landedMinor; out.landedKind = v.landedKind;
  }
  if (v.lines !== undefined) {
    if (!Array.isArray(v.lines) || v.lines.length === 0) return { ok: false, reason: "lines must be a list of {lineNo, quantityMilli}, or left out to put in everything that is left" };
    const ls: Array<{ lineNo: number; quantityMilli: number }> = [];
    for (const [i, l] of v.lines.entries()) { if (!isObj(l) || strayOf(l, ["lineNo", "quantityMilli"]) || !whole(l.lineNo, 1, 100000) || !whole(l.quantityMilli, 1, MAX_QTY)) return { ok: false, reason: `line ${i + 1} must be {lineNo, quantityMilli} with whole numbers, at least 1` }; ls.push({ lineNo: l.lineNo, quantityMilli: l.quantityMilli }); }
    if (new Set(ls.map((l) => l.lineNo)).size !== ls.length) return { ok: false, reason: "the same goods receipt line is named twice" };
    out.lines = ls;
  }
  if (v.plan !== undefined) out.plan = v.plan;   // shown to the approver, never trusted: it is worked out again at approval
  return { ok: true, value: out };
}
/** The lines of a delivery that can go into stock: those whose order line names an item, up to what the receipt line brought in less what is already stocked (or the quantities the person named). */
/** At goods received: advice when the price on the receipt line is above what the supplier lists for it (never a block). */
async function aboveListOf(env: Env, orderId: number, itemId: number, unit: string | null, unitPriceMinor: number): Promise<{ aboveList?: { listedCostMinor: number; vsListPercent: number } }> {
  const o = await one<{ party_id: number }>(env, "SELECT party_id FROM eng_document WHERE id = ?", orderId);
  const lv = o ? await listVsOrder(env, o.party_id, itemId, unit, unitPriceMinor) : null;
  return lv && lv.aboveList ? { aboveList: { listedCostMinor: lv.listedCostMinor, vsListPercent: lv.vsListPercent } } : {};
}
export async function planDelivery(env: Env, input: DeliveryInput) {
  await requireLocation(env, input.locationId);
  const d = await one<{ id: number; kind: string; issued_on: string }>(env, "SELECT id, kind, issued_on FROM eng_document WHERE id = ?", input.receiptId);
  if (!d) throw new EngineError("not_found", "There is no such goods receipt.");
  if (d.kind !== "goods_receipt") throw new EngineError("invalid_state", "That document is not a goods receipt.");
  if (input.receivedOn < d.issued_on) throw new EngineError("invalid_input", `Stock cannot be received before the goods arrived (${d.issued_on}).`);
  const rows = await many<{ line_no: number; quantity_milli: number; unit_price_minor: number; unit: string | null }>(env, "SELECT line_no, quantity_milli, unit_price_minor, unit FROM eng_document_line WHERE document_id = ? ORDER BY line_no", d.id);
  const stockedBy = await stockedByReceiptLine(env, d.id);
  if (input.lines) for (const l of input.lines) if (!rows.some((r) => r.line_no === l.lineNo)) throw new EngineError("invalid_input", `That goods receipt has no line ${l.lineNo}.`);
  const lines: Array<{ landedMinor?: number; lineNo: number; itemId: number; itemName: string; quantityMilli: number; unitCostMinor: number; valueMinor: number; entered?: Entered; aboveList?: { listedCostMinor: number; vsListPercent: number } }> = [];
  let namedAnyItem = false;
  for (const r of rows) {
    const named = input.lines?.find((l) => l.lineNo === r.line_no);
    if (input.lines && !named) continue;
    const src = await receiptLineSource(env, d.id, r.line_no);
    if (!src || src.itemId === null) { if (named) throw new EngineError("invalid_state", `Line ${r.line_no} of that goods receipt names no item on its order, so it cannot be put into stock this way: receive it as a chosen item instead.`); continue; }
    namedAnyItem = true;
    const item = await requireItem(env, src.itemId);
    const stocked = stockedBy.get(r.line_no) ?? 0;
    const left = r.quantity_milli - stocked;
    const qty1 = named ? named.quantityMilli : left;
    if (named && qty1 > left) throw new EngineError("invalid_state", `Line ${r.line_no} (${item.name}) brought in ${milli(r.quantity_milli)} and ${milli(stocked)} has already been put into stock, so only ${milli(left)} can be.`);
    if (qty1 <= 0) continue;
    // the line may be in another unit of the item (a roll, a tin): the money is the line's (quantity x price in ITS unit), the stock quantity is converted once, with the rounding recorded
    const u = r.unit === null ? "stock" : resolveUnit(item, r.unit);
    if (u === null) throw new EngineError("invalid_input", `Line ${r.line_no} is in ${r.unit}, which is not a unit of ${item.name} (${unitsOf(item)}).`);
    let stockQty = qty1, entered: Entered | undefined;
    if (u !== "stock") {
      const c = convertQuantity(qty1, u.factorMicro); if (!c.ok) throw new EngineError("invalid_input", `Line ${r.line_no} (${item.name}): ${c.reason}.`);
      const k = convertCost(r.unit_price_minor, u.factorMicro);
      stockQty = c.value.stockMilli; entered = { unit: u.unitName, quantityMilli: qty1, factorMicro: u.factorMicro, roundingMicro: c.value.roundingMicro, unitCostMinor: r.unit_price_minor, costRoundingMicro: k.costRoundingMicro };
    }
    lines.push({ lineNo: r.line_no, itemId: item.id, itemName: item.name, quantityMilli: stockQty, unitCostMinor: entered ? convertCost(r.unit_price_minor, entered.factorMicro).stockCostMinor : r.unit_price_minor, valueMinor: valueOf(qty1, r.unit_price_minor), ...(entered ? { entered } : {}), ...(await aboveListOf(env, src.orderId, item.id, r.unit, r.unit_price_minor)) });
  }
  if (lines.length === 0) throw new EngineError("invalid_state", namedAnyItem ? "Everything on that goods receipt that names an item has already been put into stock: nothing is left to put in." : "No line of that goods receipt names an item on its order, so nothing can be put into stock this way.");
  if (input.landedMinor) {   // spread by each line's value, the last line taking the rounding, so the lines add up to exactly the bill
    const total = lines.reduce((a, l) => a + l.valueMinor, 0); let given = 0;
    lines.forEach((l, i) => { const share = i === lines.length - 1 ? input.landedMinor! - given : total > 0 ? Math.floor((input.landedMinor! * l.valueMinor) / total) : Math.floor(input.landedMinor! / lines.length); given += share; l.landedMinor = share; l.valueMinor += share; });
  }
  return { lines };
}

// ---- the price list (events, derived) -----------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface PriceInput { itemId: number; unitPriceMinor: number; currency: string; effectiveFrom: string; note?: string }
export function checkPriceInput(v: unknown): Checked<PriceInput> {
  if (!isObj(v)) return { ok: false, reason: "the price must be an object" };
  const s = strayOf(v, ["itemId", "unitPriceMinor", "currency", "effectiveFrom", "note"]); if (s) return { ok: false, reason: `${s} is not a field of a price` };
  if (!whole(v.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId must be a record number" };
  if (!whole(v.unitPriceMinor, 0, MAX_COST)) return { ok: false, reason: "unitPriceMinor must be a whole number of cents, 0 or more" };
  if (typeof v.currency !== "string" || !/^[A-Z]{3}$/.test(v.currency)) return { ok: false, reason: "currency must be a 3-letter code such as ZAR" };
  const d = checkDate(v.effectiveFrom, "effectiveFrom"); if (!d.ok) return d;
  const out: PriceInput = { itemId: v.itemId, unitPriceMinor: v.unitPriceMinor, currency: v.currency, effectiveFrom: d.value };
  if (v.note !== undefined) { const n = text(v.note, "note", 200); if (!n.ok) return n; out.note = n.value; }
  return { ok: true, value: out };
}
export interface PricePoint { eventId: number; unitPriceMinor: number; currency: string; effectiveFrom: string; note: string | null }
export async function priceHistory(env: Env, itemId: number): Promise<PricePoint[]> {
  return (await eventsAbout(env, "item.priced", "itemId", itemId)).map((e) => { const p = parse(e.payload_json); return { eventId: e.id, unitPriceMinor: Number(p.unitPriceMinor), currency: String(p.currency ?? ""), effectiveFrom: String(p.effectiveFrom ?? ""), note: typeof p.note === "string" ? p.note : null }; });
}
/** The price in force: the latest effective date not after `asOf` (or the latest of all), and for the same date the later decision. */
export function priceInForce(history: PricePoint[], asOf?: string): PricePoint | null {
  const eligible = history.filter((h) => asOf === undefined || h.effectiveFrom <= asOf);
  return eligible.reduce<PricePoint | null>((best, h) => (best === null || h.effectiveFrom > best.effectiveFrom || (h.effectiveFrom === best.effectiveFrom && h.eventId > best.eventId) ? h : best), null);
}
export async function planPrice(env: Env, input: PriceInput) { await requireItem(env, input.itemId, false); }

// ---- selling: issuing against an invoice line, returns, fulfilment and margin ------------------------------------------------------------------------------------------------------------------------------
/** What has been issued against an invoice line, net of issues that were reversed. */
export async function issuedAgainst(env: Env, documentId: number, lineNo: number): Promise<number> {
  // two plain queries added in code: a real Durable Object's SQLite allows only a few terms in a compound SELECT, so the engine never uses UNION
  // counted in the unit of the invoice LINE: what was entered when the issue was made in another unit of the item (a roll), else the stock quantity
  const out = await one<{ q: number | null }>(env, "SELECT SUM(COALESCE(json_extract(e.payload_json, '$.entered.quantityMilli'), m.quantity_milli)) AS q FROM eng_stock_move m JOIN eng_event e ON e.id = m.event_id WHERE m.kind = 'issue' AND m.source_document_id = ? AND m.source_line_no = ?", documentId, lineNo);
  const back = await one<{ q: number | null }>(env, "SELECT SUM(COALESCE(json_extract(e.payload_json, '$.entered.quantityMilli'), i.quantity_milli)) AS q FROM eng_stock_move r JOIN eng_stock_move i ON i.id = r.reverses_move_id JOIN eng_event e ON e.id = i.event_id WHERE r.kind = 'reversal_in' AND i.kind = 'issue' AND i.source_document_id = ? AND i.source_line_no = ?", documentId, lineNo);
  return Number(out?.q ?? 0) - Number(back?.q ?? 0);
}
async function returnedOf(env: Env, issueMoveId: number): Promise<{ quantityMilli: number; valueMinor: number }> {
  const r = await one<{ q: number | null; v: number | null }>(env, "SELECT SUM(json_extract(payload_json, '$.quantityMilli')) AS q, SUM(json_extract(payload_json, '$.valueMinor')) AS v FROM eng_event WHERE type = 'stock.returned' AND json_extract(payload_json, '$.returnsMoveId') = ?", issueMoveId);
  return { quantityMilli: Number(r?.q ?? 0), valueMinor: Number(r?.v ?? 0) };
}
export interface ReturnInput { issueMoveId: number; quantityMilli: number; locationId: number; returnedOn: string; creditNoteId?: number; note?: string }
export function checkReturnInput(v: unknown): Checked<ReturnInput> {
  if (!isObj(v)) return { ok: false, reason: "the return must be an object" };
  const s = strayOf(v, ["issueMoveId", "quantityMilli", "locationId", "returnedOn", "creditNoteId", "note", "valueMinor"]); if (s) return { ok: false, reason: `${s} is not a field of a return` };
  if (!whole(v.issueMoveId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.locationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "issueMoveId and locationId must be record numbers" };
  const q = qty(v.quantityMilli, "quantityMilli"); if (!q.ok) return q; const d = checkDate(v.returnedOn, "returnedOn"); if (!d.ok) return d;
  const out: ReturnInput & { valueMinor?: number } = { issueMoveId: v.issueMoveId, quantityMilli: q.value, locationId: v.locationId, returnedOn: d.value };
  if (v.creditNoteId !== undefined) { if (!whole(v.creditNoteId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "creditNoteId must be a record number" }; out.creditNoteId = v.creditNoteId; }
  if (v.note !== undefined) { const n = text(v.note, "note", 200); if (!n.ok) return n; out.note = n.value; }
  if (v.valueMinor !== undefined) { if (!whole(v.valueMinor, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "valueMinor must be the value the engine worked out" }; out.valueMinor = v.valueMinor; }
  return { ok: true, value: out };
}
/** A return puts stock back at the ORIGINAL cost of the issue it reverses (never today's average), never more than was issued; returning everything restores the issue's value exactly. */
export async function planReturn(env: Env, input: ReturnInput) {
  const m = await one<{ id: number; item_id: number; kind: string; quantity_milli: number; value_minor: number; occurred_on: string }>(env, "SELECT id, item_id, kind, quantity_milli, value_minor, occurred_on FROM eng_stock_move WHERE id = ?", input.issueMoveId);
  if (!m) throw new EngineError("not_found", "There is no such stock movement.");
  if (m.kind !== "issue") throw new EngineError("invalid_state", "Only stock that was issued can be returned: that movement is not an issue.");
  if (await one(env, "SELECT id FROM eng_stock_move WHERE reverses_move_id = ?", m.id)) throw new EngineError("invalid_state", "That issue has itself been reversed, so there is nothing left to return.");
  await requireLocation(env, input.locationId);
  if (input.returnedOn < m.occurred_on) throw new EngineError("invalid_input", `A return cannot be dated before the issue (${m.occurred_on}).`);
  if (input.creditNoteId !== undefined) {
    const c = await one<{ kind: string }>(env, "SELECT kind FROM eng_document WHERE id = ?", input.creditNoteId);
    if (!c) throw new EngineError("not_found", "There is no such credit note.");
    if (c.kind !== "credit_note") throw new EngineError("invalid_state", "That document is not a credit note.");
  }
  const item = await requireItem(env, m.item_id, false);
  const back = await returnedOf(env, m.id), left = m.quantity_milli - back.quantityMilli;
  if (input.quantityMilli > left) throw new EngineError("invalid_state", `That issue was of ${milli(m.quantity_milli)} ${item.unit} of ${item.name} and ${milli(back.quantityMilli)} has already been returned, so only ${milli(left)} more can be.`);
  const valueMinor = input.quantityMilli === left ? m.value_minor - back.valueMinor : mulDiv(m.value_minor, input.quantityMilli, m.quantity_milli);
  return { item, move: m, valueMinor };
}
export interface FulfilmentLine { invoiceId: number; invoiceNumber: number | null; customerId: number; customerName: string | null; lineNo: number; description: string; itemId: number; itemName: string | null; invoicedMilli: number; issuedMilli: number; unfulfilledMilli: number; availableMilli: number; shortMilli: number }
export async function fulfilment(env: Env, f: { customerId?: number } = {}): Promise<FulfilmentLine[]> {
  const out: FulfilmentLine[] = [];
  for (const d of await many<{ id: number; party_id: number; number: number | null }>(env, "SELECT d.id, d.party_id, n.number AS number FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.kind = 'invoice' AND d.direction = 'sell' ORDER BY d.id")) {
    if (f.customerId !== undefined && d.party_id !== f.customerId) continue;
    const named = await orderLineItems(env, d.id); if (named.size === 0 || !(await isEffective(env, "document", d.id))) continue;
    const cust = await partyProfile(env, d.party_id);
    for (const l of await many<{ line_no: number; description: string; quantity_milli: number; unit: string | null }>(env, "SELECT line_no, description, quantity_milli, unit FROM eng_document_line WHERE document_id = ? ORDER BY line_no", d.id)) {
      const itemId = named.get(l.line_no); if (itemId === undefined) continue;
      const issued = await issuedAgainst(env, d.id, l.line_no), un = l.quantity_milli - issued; if (un <= 0) continue;
      const item = await itemProfile(env, itemId), avail = (await onHand(env, itemId)).quantityMilli - (await reservedFor(env, itemId));
      const lineU = item && l.unit !== null ? resolveUnit(item, l.unit) : "stock", conv = lineU !== null && lineU !== "stock" ? convertQuantity(un, lineU.factorMicro) : null;
      const unInStock = conv ? (conv.ok ? conv.value.stockMilli : un) : un;
      out.push({ invoiceId: d.id, invoiceNumber: d.number, customerId: d.party_id, customerName: cust ? cust.name : null, lineNo: l.line_no, description: l.description, itemId, itemName: item ? item.name : null, invoicedMilli: l.quantity_milli, issuedMilli: issued, unfulfilledMilli: un, availableMilli: avail, shortMilli: Math.max(0, unInStock - Math.max(0, avail)) });
    }
  }
  return out;
}
export interface MarginLine { invoiceId: number; invoiceNumber: number | null; customerId: number; issuedOn: string; lineNo: number; description: string; itemId: number | null; quantityMilli: number; netMinor: number; issuedMilli: number; costMinor: number; marginMinor: number | null; marginBp: number | null; costed: "full" | "partial" | "none" }
/** Revenue, cost of sales and margin per invoice line, for invoices that have any stock link. Cost = the value of what was issued against the line, less issues reversed and goods returned. Margin only for lines issued in full: a part-issued line would show a false one. */
export async function marginReport(env: Env, f: { from?: string; to?: string; customerId?: number; invoiceId?: number } = {}): Promise<MarginLine[]> {
  const out: MarginLine[] = [];
  for (const d of await many<{ id: number; party_id: number; number: number | null; issued_on: string }>(env, "SELECT d.id, d.party_id, n.number AS number, d.issued_on FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.kind = 'invoice' AND d.direction = 'sell' ORDER BY d.id")) {
    if ((f.customerId !== undefined && d.party_id !== f.customerId) || (f.invoiceId !== undefined && d.id !== f.invoiceId) || (f.from !== undefined && d.issued_on < f.from) || (f.to !== undefined && d.issued_on > f.to)) continue;
    if (!(await isEffective(env, "document", d.id))) continue;
    const named = await orderLineItems(env, d.id);
    const linked = await one(env, "SELECT id FROM eng_stock_move WHERE source_document_id = ? AND kind = 'issue' LIMIT 1", d.id);
    if (named.size === 0 && !linked) continue;
    for (const l of await many<{ line_no: number; description: string; quantity_milli: number; unit_price_minor: number }>(env, "SELECT line_no, description, quantity_milli, unit_price_minor FROM eng_document_line WHERE document_id = ? ORDER BY line_no", d.id)) {
      const issued = await issuedAgainst(env, d.id, l.line_no);
      const issues = await many<{ id: number; value_minor: number }>(env, "SELECT id, value_minor FROM eng_stock_move WHERE kind = 'issue' AND source_document_id = ? AND source_line_no = ?", d.id, l.line_no);
      let cost = 0;
      for (const i of issues) {
        const rev = await one<{ v: number | null }>(env, "SELECT SUM(value_minor) AS v FROM eng_stock_move WHERE reverses_move_id = ? AND kind = 'reversal_in'", i.id);
        cost += i.value_minor - Number(rev?.v ?? 0) - (await returnedOf(env, i.id)).valueMinor;
      }
      const net = lineNetMinor(l.quantity_milli, l.unit_price_minor);
      const costed = issued <= 0 ? "none" : issued >= l.quantity_milli ? "full" : "partial";
      out.push({ invoiceId: d.id, invoiceNumber: d.number, customerId: d.party_id, issuedOn: d.issued_on, lineNo: l.line_no, description: l.description, itemId: named.get(l.line_no) ?? null, quantityMilli: l.quantity_milli, netMinor: net, issuedMilli: issued, costMinor: costed === "none" ? 0 : cost, marginMinor: costed === "full" ? net - cost : null, marginBp: costed === "full" && net > 0 ? mulDiv(net - cost, 10000, net) : null, costed });
    }
  }
  return out;
}

// ---- write-downs, the valuation as at a date and the roll-forward (docs/decisions/inventory.md, increment 5) ----------------------------------------------------------------------------------------------
export const WRITE_DOWN_REASONS = ["damaged", "obsolete", "slow_moving", "market_decline", "other"] as const;
export interface WriteDownInput { itemId: number; amountMinor: number; reason: string; evidence: string; writtenDownOn: string; plan?: unknown }
export function checkWriteDownInput(v: unknown): Checked<WriteDownInput> {
  if (!isObj(v)) return { ok: false, reason: "the write-down must be an object" };
  const s = strayOf(v, ["itemId", "amountMinor", "reason", "evidence", "writtenDownOn", "plan"]); if (s) return { ok: false, reason: `${s} is not a field of a write-down (a write-down is of the whole item, at every place that holds it)` };
  if (!whole(v.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId must be a record number" };
  if (!whole(v.amountMinor, 1, MAX_COST)) return { ok: false, reason: "amountMinor must be a whole number of cents, at least 1: the amount the stock is written down BY" };
  if (typeof v.reason !== "string" || !(WRITE_DOWN_REASONS as readonly string[]).includes(v.reason)) return { ok: false, reason: `reason must be one of ${WRITE_DOWN_REASONS.join(", ")}` };
  if (typeof v.evidence !== "string" || v.evidence.trim().length < 10 || v.evidence.trim().length > 200) return { ok: false, reason: "evidence must be 10 to 200 characters: what shows the stock is worth less (a diminution without a note of the evidence is not accepted)" };
  const d = checkDate(v.writtenDownOn, "writtenDownOn"); if (!d.ok) return d;
  const out: WriteDownInput = { itemId: v.itemId, amountMinor: v.amountMinor, reason: v.reason, evidence: v.evidence.trim().replace(/\s+/g, " "), writtenDownOn: d.value };
  if (v.plan !== undefined) out.plan = v.plan;   // shown to the approver, never trusted: worked out again at approval
  return { ok: true, value: out };
}
/** A write-down lowers what ALL the stock of an item is carried at, by an amount, without moving a unit. Stock value is kept per item (one weighted average), so the diminution belongs to every unit; it is recorded as a pair of movements at each place that holds the item, the value and the amount shared by quantity in location order with the last place taking the remainder, so the parts add up to the whole to the cent. */
export interface WriteDownPart { locationId: number; quantityMilli: number; carriedFromMinor: number; shareMinor: number; carriedToMinor: number }
export async function planWriteDown(env: Env, input: WriteDownInput) {
  const item = await requireItem(env, input.itemId, false);
  const total = await onHand(env, input.itemId);
  if (total.quantityMilli <= 0) throw new EngineError("invalid_state", `There is no ${item.name} on hand to write down.`);
  const first = await one<{ d: string | null }>(env, "SELECT MIN(occurred_on) AS d FROM eng_stock_move WHERE item_id = ?", input.itemId);
  if (first?.d && input.writtenDownOn < first.d) throw new EngineError("invalid_input", `A write-down cannot be dated before the stock was received (${first.d}).`);
  if (input.amountMinor > total.valueMinor) throw new EngineError("invalid_state", `That stock is only carried at ${total.valueMinor}, so it cannot be written down by ${input.amountMinor}.`);
  const parts: WriteDownPart[] = []; let qRem = total.quantityMilli, vRem = total.valueMinor, aRem = input.amountMinor;
  for (const l of (await allLocations(env)).slice().sort((x, y) => x.id - y.id)) {
    const q = (await onHand(env, input.itemId, l.id)).quantityMilli; if (q <= 0) continue;
    const carried = mulDiv(vRem, q, qRem), share = mulDiv(aRem, q, qRem);   // monotone in the numerator, so a share can never exceed what its place is carried at
    parts.push({ locationId: l.id, quantityMilli: q, carriedFromMinor: carried, shareMinor: share, carriedToMinor: carried - share });
    qRem -= q; vRem -= carried; aRem -= share;
  }
  return { item, quantityMilli: total.quantityMilli, carriedFromMinor: total.valueMinor, carriedToMinor: total.valueMinor - input.amountMinor, parts };
}
export interface WriteDownRow { eventId: number; itemId: number; sku: string | null; name: string | null; quantityMilli: number; amountMinor: number; reason: string; evidence: string; writtenDownOn: string; carriedFromMinor: number; carriedToMinor: number; locations: Array<{ locationId: number; locationName: string | null; quantityMilli: number; carriedFromMinor: number; carriedToMinor: number; shareMinor: number }> }
/** One row per write-down (its number is the id of its first event), however many places it touched. */
export async function allWriteDowns(env: Env, f: { itemId?: number; from?: string; to?: string } = {}): Promise<WriteDownRow[]> {
  const locs = new Map((await allLocations(env)).map((l) => [l.id, l.name])); const groups = new Map<number, WriteDownRow>();
  for (const e of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'stock.written_down' AND json_extract(payload_json, '$.part') = 'in' ORDER BY id")) {
    const p = parse(e.payload_json); const itemId = Number(p.itemId), on = String(p.occurredOn ?? ""), head = Number(p.groupEventId);
    if ((f.itemId !== undefined && itemId !== f.itemId) || (f.from !== undefined && on < f.from) || (f.to !== undefined && on > f.to)) continue;
    const outEv = await one<{ payload_json: string }>(env, "SELECT payload_json FROM eng_event WHERE id = ?", Number(p.outEventId)), po = parse(outEv?.payload_json ?? "{}");
    const part = { locationId: Number(p.locationId), locationName: locs.get(Number(p.locationId)) ?? null, quantityMilli: Number(p.quantityMilli), carriedFromMinor: Number(po.valueMinor), carriedToMinor: Number(p.valueMinor), shareMinor: Number(p.amountMinor) };
    const g = groups.get(head);
    if (g) { g.quantityMilli += part.quantityMilli; g.carriedFromMinor += part.carriedFromMinor; g.carriedToMinor += part.carriedToMinor; g.locations.push(part); continue; }
    const it = await itemProfile(env, itemId);
    groups.set(head, { eventId: head, itemId, sku: it?.sku ?? null, name: it?.name ?? null, quantityMilli: part.quantityMilli, amountMinor: Number(p.totalAmountMinor), reason: String(p.reason ?? ""), evidence: String(p.evidence ?? ""), writtenDownOn: on, carriedFromMinor: part.carriedFromMinor, carriedToMinor: part.carriedToMinor, locations: [part] });
  }
  return [...groups.values()];
}
export interface ValuationRow { itemId: number; sku: string; name: string; unit: string; quantityMilli: number; valueMinor: number; averageCostMinor: number | null; writtenDownMinor: number }
/** What the stock was, as at a date: every movement dated on or before it (as we now know the books), cost less the diminution recorded. */
export async function valuationAsAt(env: Env, asOf: string, itemId?: number): Promise<ValuationRow[]> {
  const out: ValuationRow[] = []; const wds = await allWriteDowns(env, { to: asOf });
  for (const id of itemId !== undefined ? [itemId] : await allItemIds(env)) {
    const p = await itemProfile(env, id); if (!p) continue;
    const r = await one<{ q: number | null; v: number | null }>(env, `SELECT SUM(${SIGN_SQL} * quantity_milli) AS q, SUM(${SIGN_SQL} * value_minor) AS v FROM eng_stock_move WHERE item_id = ? AND occurred_on <= ?`, id, asOf);
    const q = Number(r?.q ?? 0), v = Number(r?.v ?? 0); if (q === 0 && v === 0) continue;
    out.push({ itemId: id, sku: p.sku, name: p.name, unit: p.unit, quantityMilli: q, valueMinor: v, averageCostMinor: averageCostMinor(q, v), writtenDownMinor: wds.filter((w) => w.itemId === id).reduce((a, w) => a + w.amountMinor, 0) });
  }
  return out;
}
export interface Rollforward { from: string; to: string; openingMinor: number; categories: Record<string, number>; closingMinor: number; computedClosingMinor: number; reconciles: boolean; differenceMinor: number }
/** Opening + the value of every kind of movement = closing, where closing is ALSO the valuation at the end: two derivations that must agree. */
export async function rollforward(env: Env, from: string, to: string): Promise<Rollforward> {
  const sum = async (cond: string, ...b: unknown[]) => Number((await one<{ v: number | null }>(env, `SELECT SUM(${SIGN_SQL} * value_minor) AS v FROM eng_stock_move WHERE ${cond}`, ...b))?.v ?? 0);
  const opening = await sum("occurred_on < ?", from), closing = await sum("occurred_on <= ?", to);
  const cats: Record<string, number> = { receipts: 0, issues: 0, returns: 0, counts: 0, adjustments: 0, writeDowns: 0, reversals: 0, transfers: 0 };
  for (const m of await many<{ kind: string; reason: string | null; value_minor: number; etype: string }>(env, "SELECT m.kind, m.reason, m.value_minor, e.type AS etype FROM eng_stock_move m JOIN eng_event e ON e.id = m.event_id WHERE m.occurred_on >= ? AND m.occurred_on <= ?", from, to)) {
    const signed = ((IN_KINDS as readonly string[]).includes(m.kind) ? 1 : -1) * m.value_minor;
    const k = m.kind.startsWith("transfer") ? "transfers" : m.kind === "receive" ? "receipts" : m.kind === "issue" ? "issues" : m.kind.startsWith("reversal") ? "reversals" : m.etype === "stock.written_down" ? "writeDowns" : m.etype === "stock.returned" ? "returns" : m.reason === "stocktake" ? "counts" : "adjustments";
    cats[k] += signed;
  }
  const computed = opening + Object.values(cats).reduce((a, b) => a + b, 0);
  return { from, to, openingMinor: opening, categories: cats, closingMinor: closing, computedClosingMinor: computed, reconciles: computed === closing, differenceMinor: closing - computed };
}

// ---- reading (derived) -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface ItemProfile { id: number; sku: string; name: string; unit: string; reorderLevelMilli: number | null; reorderQtyMilli: number | null; preferredSupplierId: number | null; active: boolean; eventId: number; card: ItemCard }
function applyCard(card: ItemCard, e: Record<string, unknown>) {
  if (e.unitCode === null || typeof e.unitCode === "string") card.unitCode = e.unitCode;
  if (Array.isArray(e.units)) card.units = e.units.filter((x): x is UnitDef => isObj(x) && typeof x.name === "string" && typeof x.factorMicro === "number").map((x) => ({ name: x.name, factorMicro: x.factorMicro, ...(typeof x.code === "string" ? { code: x.code } : {}) }));
  for (const k of Object.keys(CARD_TEXT_FIELDS) as Array<keyof typeof CARD_TEXT_FIELDS>) { const x = e[k]; if (x === null || typeof x === "string") card[k] = x; }
  if (e.usualMarginPercent === null || typeof e.usualMarginPercent === "number") card.usualMarginPercent = e.usualMarginPercent;
  if (typeof e.tracksLots === "boolean") card.tracksLots = e.tracksLots;
  if (typeof e.tracksSerials === "boolean") card.tracksSerials = e.tracksSerials;
  if (Array.isArray(e.components)) card.components = e.components.filter((x): x is Component => isObj(x) && typeof x.itemId === "number" && typeof x.quantityMilli === "number").map((x) => ({ itemId: x.itemId, quantityMilli: x.quantityMilli }));
  if (Array.isArray(e.packs)) card.packs = e.packs.filter((x): x is Pack => isObj(x) && typeof x.name === "string" && typeof x.unitsMilli === "number").map((x) => ({ name: x.name, unitsMilli: x.unitsMilli, ...(typeof x.barcode === "string" ? { barcode: x.barcode } : {}) }));
}
/** An item as it is NOW: the row it was created as, with its creating event's attributes, then every item.revised event in order. */
type ItemRow = { id: number; sku: string; name: string; unit: string; event_id: number };
export async function itemProfile(env: Env, itemId: number): Promise<ItemProfile | null> {
  return oneOfMany<ItemProfile | null>(env, "item", itemId, async () => {
    const row = await one<ItemRow>(env, "SELECT id, sku, name, unit, event_id FROM eng_item WHERE id = ?", itemId); if (!row) return null;
    const created = await one<{ payload_json: string }>(env, "SELECT payload_json FROM eng_event WHERE id = ?", row.event_id);
    return foldItem(row, created?.payload_json ?? "{}", await eventsAbout(env, "item.revised", "itemId", itemId));
  }, async () => new Map((await allItems(env)).map((p) => [p.id, p])), null);
}
/** Every item as it is now, out of three reads, in the order they were made. */
export function allItems(env: Env): Promise<readonly ItemProfile[]> {
  return once(env, "items", async () => {
    const rows = await many<ItemRow & { payload_json: string | null }>(env, "SELECT i.id, i.sku, i.name, i.unit, i.event_id, e.payload_json FROM eng_item i LEFT JOIN eng_event e ON e.id = i.event_id ORDER BY i.id"), later = new Map<number, Array<{ payload_json: string }>>();
    for (const e of await many<{ payload_json: string; about: number }>(env, "SELECT payload_json, json_extract(payload_json, '$.itemId') AS about FROM eng_event WHERE type = 'item.revised' ORDER BY id")) { const l = later.get(e.about); if (l) l.push(e); else later.set(e.about, [e]); }
    return rows.map((r) => foldItem(r, r.payload_json ?? "{}", later.get(r.id) ?? []));
  });
}
function foldItem(row: ItemRow, created: string, revised: ReadonlyArray<{ payload_json: string }>): ItemProfile {
  const c = parse(created);
  const p: ItemProfile = { id: row.id, sku: row.sku, name: row.name, unit: row.unit, reorderLevelMilli: typeof c.reorderLevelMilli === "number" ? c.reorderLevelMilli : null, reorderQtyMilli: typeof c.reorderQtyMilli === "number" ? c.reorderQtyMilli : null, preferredSupplierId: typeof c.preferredSupplierId === "number" ? c.preferredSupplierId : null, active: true, eventId: row.event_id, card: { usualMarginPercent: null, tracksLots: false, tracksSerials: false, components: [], description: null, category: null, brand: null, barcode: null, supplierCode: null, origin: null, packs: [], unitCode: null, units: [] } };
  applyCard(p.card, c);
  for (const e of revised) {
    const r = parse(e.payload_json);
    if (typeof r.name === "string") p.name = r.name;
    if (typeof r.reorderLevelMilli === "number") p.reorderLevelMilli = r.reorderLevelMilli;
    if (typeof r.reorderQtyMilli === "number") p.reorderQtyMilli = r.reorderQtyMilli;
    if (r.preferredSupplierId === null || typeof r.preferredSupplierId === "number") p.preferredSupplierId = r.preferredSupplierId as number | null;
    if (typeof r.active === "boolean") p.active = r.active;
    applyCard(p.card, r);
  }
  return p;
}
export async function allItemIds(env: Env): Promise<number[]> { return (await many<{ id: number }>(env, "SELECT id FROM eng_item ORDER BY id")).map((r) => r.id); }
export async function allLocations(env: Env): Promise<Array<{ id: number; name: string; kind: string }>> { return many(env, "SELECT id, name, kind FROM eng_location ORDER BY id"); }

/** Quantity and value on hand. Quantity can be asked per location; VALUE exists per item (company-wide weighted average), never per location. */
export async function onHand(env: Env, itemId: number, locationId?: number): Promise<{ quantityMilli: number; valueMinor: number }> {
  type R = { k: string | number; q: number | null; v: number | null }; const at = locationId !== undefined, value = at ? "0" : `SUM(${SIGN_SQL} * value_minor)`, sum = (r: R | null) => ({ quantityMilli: Number(r?.q ?? 0), valueMinor: Number(r?.v ?? 0) });
  return oneOfMany(env, at ? "on hand at" : "on hand", at ? `${itemId}@${locationId}` : itemId,
    async () => sum(await one<R>(env, `SELECT SUM(${SIGN_SQL} * quantity_milli) AS q, ${value} AS v FROM eng_stock_move WHERE item_id = ?${at ? " AND location_id = ?" : ""}`, ...(at ? [itemId, locationId] : [itemId]))),
    async () => new Map((await many<R>(env, `SELECT ${at ? "item_id || '@' || location_id" : "item_id"} AS k, SUM(${SIGN_SQL} * quantity_milli) AS q, ${value} AS v FROM eng_stock_move GROUP BY item_id${at ? ", location_id" : ""}`)).map((r) => [r.k, sum(r)])), { quantityMilli: 0, valueMinor: 0 });
}
export interface LotBalance { lot: string; expiresOn: string | null; quantityMilli: number; valueMinor: number }
/** What each lot of an item holds now (all places, or one place for the quantity). A lot's value is its own: issuing from it costs it at its own average. */
export async function lotBalances(env: Env, itemId: number, locationId?: number): Promise<LotBalance[]> {
  const rows = await many<{ lot: string; e: string | null; q: number | null; v: number | null }>(env, `SELECT lot, MAX(lot_expires_on) AS e, SUM(${SIGN_SQL} * quantity_milli) AS q, SUM(${SIGN_SQL} * value_minor) AS v FROM eng_stock_move WHERE item_id = ? AND lot IS NOT NULL${locationId !== undefined ? " AND location_id = ?" : ""} GROUP BY lot ORDER BY MIN(id)`, ...(locationId !== undefined ? [itemId, locationId] : [itemId]));
  return rows.map((r) => ({ lot: r.lot, expiresOn: r.e, quantityMilli: Number(r.q ?? 0), valueMinor: Number(r.v ?? 0) })).filter((r) => r.quantityMilli !== 0);
}
export const averageCostMinor = (quantityMilli: number, valueMinor: number): number | null => (quantityMilli > 0 ? mulDiv(valueMinor, 1000, quantityMilli) : null);

export interface StockRow { lots?: LotBalance[]; itemId: number; sku: string; name: string; unit: string; active: boolean; quantityMilli: number; valueMinor: number; averageCostMinor: number | null; reorderLevelMilli: number | null; reorderQtyMilli: number | null; preferredSupplierId: number | null; card: ItemCard; belowReorder: boolean; reservedMilli: number; availableMilli: number; shortfallMilli: number; locations: Array<{ locationId: number; locationName: string; quantityMilli: number }> }
export async function stockReport(env: Env, f: { itemId?: number; locationId?: number } = {}): Promise<StockRow[]> {
  const locs = await allLocations(env);
  const out: StockRow[] = [];
  for (const id of f.itemId !== undefined ? [f.itemId] : await allItemIds(env)) {
    const p = await itemProfile(env, id); if (!p) continue;
    const total = await onHand(env, id);
    const per: StockRow["locations"] = [];
    for (const l of locs) { const q = (await onHand(env, id, l.id)).quantityMilli; if (q !== 0) per.push({ locationId: l.id, locationName: l.name, quantityMilli: q }); }
    if (f.locationId !== undefined && !per.some((x) => x.locationId === f.locationId)) continue;
    const held = await reservedFor(env, id); const avail = total.quantityMilli - held;
    out.push({ ...(p.card.tracksLots ? { lots: await lotBalances(env, id, f.locationId) } : {}), itemId: id, sku: p.sku, name: p.name, unit: p.unit, active: p.active, quantityMilli: f.locationId !== undefined ? (per.find((x) => x.locationId === f.locationId)?.quantityMilli ?? 0) : total.quantityMilli, valueMinor: total.valueMinor, averageCostMinor: averageCostMinor(total.quantityMilli, total.valueMinor), reorderLevelMilli: p.reorderLevelMilli, reorderQtyMilli: p.reorderQtyMilli, preferredSupplierId: p.preferredSupplierId, card: p.card, belowReorder: p.reorderLevelMilli !== null && avail <= p.reorderLevelMilli, reservedMilli: held, availableMilli: avail, shortfallMilli: Math.max(0, held - total.quantityMilli), locations: per });
  }
  return out;
}
export interface LedgerRow { entered: Entered | null; id: number; eventId: number; kind: string; quantityMilli: number; valueMinor: number; direction: "in" | "out"; locationId: number; locationName: string; occurredOn: string; sourceDocumentId: number | null; sourceLineNo: number | null; reason: string | null; jobRef: string | null; jobId: number | null; pairId: number | null; reversesMoveId: number | null; reversedByMoveId: number | null }
function enteredOf(j: string | null): Entered | null { if (!j) return null; try { const v = readUnitInput({ entered: JSON.parse(j) }); return v.ok && v.value.entered ? v.value.entered : null; } catch { return null; } }
export async function stockLedger(env: Env, itemId: number, f: { from?: string; to?: string } = {}): Promise<LedgerRow[]> {
  const rows = await many<{ id: number; event_id: number; kind: string; quantity_milli: number; value_minor: number; location_id: number; location_name: string; occurred_on: string; source_document_id: number | null; source_line_no: number | null; reason: string | null; job_ref: string | null; pair_id: number | null; reverses_move_id: number | null; job_id: number | null; entered_json: string | null }>(env, "SELECT m.id, m.event_id, m.kind, m.quantity_milli, m.value_minor, m.location_id, l.name AS location_name, m.occurred_on, m.source_document_id, m.source_line_no, m.reason, m.job_ref, m.pair_id, m.reverses_move_id, (SELECT json_extract(ev.payload_json, '$.jobId') FROM eng_event ev WHERE ev.id = m.event_id) AS job_id, (SELECT json_extract(ev.payload_json, '$.entered') FROM eng_event ev WHERE ev.id = m.event_id) AS entered_json FROM eng_stock_move m JOIN eng_location l ON l.id = m.location_id WHERE m.item_id = ? ORDER BY m.id", itemId);
  const reversedBy = new Map<number, number>();
  for (const r of rows) if (r.reverses_move_id !== null) reversedBy.set(r.reverses_move_id, r.id);
  return rows.filter((r) => (f.from === undefined || r.occurred_on >= f.from) && (f.to === undefined || r.occurred_on <= f.to)).map((r) => ({ id: r.id, eventId: r.event_id, kind: r.kind, quantityMilli: r.quantity_milli, valueMinor: r.value_minor, direction: (IN_KINDS as readonly string[]).includes(r.kind) ? "in" as const : "out" as const, locationId: r.location_id, locationName: r.location_name, occurredOn: r.occurred_on, sourceDocumentId: r.source_document_id, sourceLineNo: r.source_line_no, reason: r.reason, jobRef: r.job_ref, jobId: typeof r.job_id === "number" ? r.job_id : null, pairId: r.pair_id, reversesMoveId: r.reverses_move_id, reversedByMoveId: reversedBy.get(r.id) ?? null, entered: enteredOf(r.entered_json) }));
}

// ---- planning (reads that decide whether a write may happen) ---------------------------------------------------------------------------------------------------------------------------------------
/** The name a job goes by on stock rows: its reference, else its description. Null when there is no such job. */
export async function jobNameOf(env: Env, jobId: number): Promise<string | null> {
  const r = await one<{ ref: string | null; descr: string | null }>(env, "SELECT json_extract(e.payload_json, '$.reference') AS ref, json_extract(e.payload_json, '$.description') AS descr FROM eng_job j JOIN eng_event e ON e.id = j.event_id WHERE j.id = ?", jobId);
  if (!r) return null;
  return (typeof r.ref === "string" && r.ref.trim() ? r.ref : typeof r.descr === "string" && r.descr.trim() ? r.descr : `Job ${jobId}`).slice(0, 60);
}
export async function requireItem(env: Env, itemId: number, mustBeActive = true): Promise<ItemProfile> {
  const p = await itemProfile(env, itemId);
  if (!p) throw new EngineError("not_found", "There is no such item.");
  if (mustBeActive && !p.active) throw new EngineError("invalid_state", `${p.name} is no longer active, so stock cannot be moved for it.`);
  return p;
}
export async function requireLocation(env: Env, locationId: number) {
  const l = await one<{ id: number; name: string; kind: string }>(env, "SELECT id, name, kind FROM eng_location WHERE id = ?", locationId);
  if (!l) throw new EngineError("not_found", "There is no such location.");
  return l;
}
const milli = (n: number) => (n / 1000).toString();
/** A barcode (the item's own or a pack's) may identify only one thing, or scanning it would be a guess. */
async function requireFreeBarcodes(env: Env, codes: string[], exceptItemId: number | null) {
  if (codes.length === 0) return;
  if (new Set(codes.map((c) => c.toLowerCase())).size !== codes.length) throw new EngineError("duplicate", "The same barcode is used twice on this item.");
  for (const id of await allItemIds(env)) {
    if (id === exceptItemId) continue;
    const p = await itemProfile(env, id); if (!p) continue;
    const mine = [p.card.barcode, ...p.card.packs.map((k) => k.barcode)].filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase());
    const hit = codes.find((c) => mine.includes(c.toLowerCase())); if (hit) throw new EngineError("duplicate", `The barcode ${hit} is already on ${p.name}.`);
  }
}
const codesOf = (c: { barcode?: string | null; packs?: Pack[] }) => [c.barcode, ...(c.packs ?? []).map((k) => k.barcode)].filter((x): x is string => typeof x === "string");
/** A kit's parts must exist, be active, be ordinary stock items (a kit inside a kit is refused) and not be the kit itself; an item that is already a part of a kit cannot become a kit. */
async function requireKitParts(env: Env, kitId: number | null, components: Component[]) {
  for (const c of components) {
    if (c.itemId === kitId) throw new EngineError("invalid_input", "A kit cannot be made of itself.");
    const p = await itemProfile(env, c.itemId);
    if (!p) throw new EngineError("not_found", `There is no item ${c.itemId} to be part of the kit.`);
    if (!p.active) throw new EngineError("invalid_state", `${p.name} is not active, so it cannot be part of a kit.`);
    if (p.card.tracksLots) throw new EngineError("invalid_state", `${p.name} is tracked by lot, so it cannot be part of a kit yet.`);
    if (p.card.components.length > 0) throw new EngineError("invalid_state", `${p.name} is itself a kit: a kit is made of ordinary items, not other kits.`);
  }
  if (kitId !== null && components.length > 0) for (const id of await allItemIds(env)) { const o = await itemProfile(env, id); if (o && o.card.components.some((x) => x.itemId === kitId)) throw new EngineError("invalid_state", `${o.name} already uses this item as a part, so it cannot become a kit.`); }
}
export async function planItem(env: Env, input: { tracksLots?: boolean; tracksSerials?: boolean; components?: Component[]; sku: string; preferredSupplierId?: number; barcode?: string | null; packs?: Pack[] }) {
  await requireFreeBarcodes(env, codesOf(input), null);
  if (input.components?.length) await requireKitParts(env, null, input.components);
  if (input.tracksSerials && !input.tracksLots) throw new EngineError("invalid_state", "Serial numbers are lots of one, so an item tracked by serial number must be tracked by lot as well.");
  if (await one(env, "SELECT id FROM eng_item WHERE sku = ?", input.sku)) throw new EngineError("duplicate", `There is already an item with the code ${input.sku}.`);
  if (input.preferredSupplierId !== undefined) { const p = await partyProfile(env, input.preferredSupplierId); if (!p) throw new EngineError("not_found", "There is no such supplier."); if (!p.roles.includes("supplier")) throw new EngineError("invalid_state", `${p.name} is not a supplier.`); }
}
export async function planItemRevision(env: Env, input: ItemRevision) {
  const current = await requireItem(env, input.itemId, false);
  if (input.units?.some((u) => u.name.toLowerCase() === current.unit.toLowerCase())) throw new EngineError("invalid_input", `${input.units.find((u) => u.name.toLowerCase() === current.unit.toLowerCase())!.name} is the stock unit itself: list only the other units.`);
  if (input.components?.length) await requireKitParts(env, input.itemId, input.components);
  if (input.tracksSerials !== undefined) { const cur = await itemProfile(env, input.itemId); const lotsAfter = input.tracksLots ?? cur?.card.tracksLots; if (cur && input.tracksSerials && !lotsAfter) throw new EngineError("invalid_state", `${cur.name}: serial numbers are lots of one, so it must be tracked by lot as well.`); if (cur && cur.card.tracksSerials !== input.tracksSerials && (await onHand(env, input.itemId)).quantityMilli !== 0) throw new EngineError("invalid_state", `${cur.name} has stock on hand: change whether it is tracked by serial number only when there is none.`); }
  if (input.tracksLots !== undefined) { const cur = await itemProfile(env, input.itemId); if (cur && input.tracksLots === false && (input.tracksSerials ?? cur.card.tracksSerials)) throw new EngineError("invalid_state", `${cur.name} is tracked by serial number, which needs lots: turn serial numbers off first.`); if (cur && cur.card.tracksLots !== input.tracksLots && (await onHand(env, input.itemId)).quantityMilli !== 0) throw new EngineError("invalid_state", `${cur.name} has stock on hand: change whether it is tracked by lot only when there is none, so every unit is in a lot or none is.`); if (input.tracksLots && cur && cur.card.components.length > 0) throw new EngineError("invalid_state", `${cur.name} is a kit: a kit holds no stock, so it has no lots.`); }
  if (input.barcode !== undefined || input.packs !== undefined) {
    const now = await itemProfile(env, input.itemId);
    const merged = { barcode: input.barcode !== undefined ? input.barcode : now?.card.barcode, packs: input.packs !== undefined ? input.packs : now?.card.packs };
    await requireFreeBarcodes(env, codesOf(merged), input.itemId);
  }
  if (input.preferredSupplierId) { const p = await partyProfile(env, input.preferredSupplierId); if (!p) throw new EngineError("not_found", "There is no such supplier."); if (!p.roles.includes("supplier")) throw new EngineError("invalid_state", `${p.name} is not a supplier.`); }
}
export async function planLocation(env: Env, input: LocationInput) {
  if (await one(env, "SELECT id FROM eng_location WHERE lower(name) = lower(?)", input.name)) throw new EngineError("duplicate", `There is already a location called ${input.name}.`);
}
/** Value of taking `quantityMilli` out of an item at its weighted average; taking ALL of it takes exactly all its value (no residue). */
function outValue(total: { quantityMilli: number; valueMinor: number }, quantityMilli: number): number {
  return quantityMilli === total.quantityMilli ? total.valueMinor : mulDiv(total.valueMinor, quantityMilli, total.quantityMilli);
}
async function requireOnHand(env: Env, item: ItemProfile, locationId: number, quantityMilli: number, verb: string) {
  const here = (await onHand(env, item.id, locationId)).quantityMilli;
  if (quantityMilli > here) throw new EngineError("invalid_state", `Only ${milli(here)} ${item.unit} of ${item.name} is at that location, so ${milli(quantityMilli)} cannot be ${verb}.`);
}
export async function planReceive(env: Env, input: ReceiveInput): Promise<any> {
  if (input.serials) {   // each serial number is a lot of one unit, received at the same cost
    const each = input.serials.map((code) => ({ ...input, serials: undefined, quantityMilli: 1000, lot: { code } }));
    const plans = []; for (const e of each) plans.push(await planReceiveOne(env, e));
    return { ...plans[0], valueMinor: plans.reduce((a, x) => a + x.valueMinor, 0), each };
  }
  return planReceiveOne(env, input);
}
async function planReceiveOne(env: Env, input: ReceiveInput) {
  const item = await requireItem(env, input.itemId); const loc = await requireLocation(env, input.locationId);
  if (item.card.tracksSerials) {
    if (input.quantityMilli !== 1000) throw new EngineError("invalid_input", `${item.name} is tracked by serial number: each unit comes in with its own serial number (serials).`);
    if (await one(env, "SELECT id FROM eng_stock_move WHERE item_id = ? AND lot = ? COLLATE NOCASE LIMIT 1", input.itemId, input.lot!.code)) throw new EngineError("invalid_state", `Serial number ${input.lot!.code} of ${item.name} has been received before: a serial number is only ever received once.`);
  } else if (input.serials) throw new EngineError("invalid_input", `${item.name} is not tracked by serial number.`);
  if (!item.card.tracksLots && input.lot) throw new EngineError("invalid_input", `${item.name} is not tracked by lot: turn lot tracking on for it first.`);
  if (item.card.tracksLots && !input.lot) throw new EngineError("invalid_input", `${item.name} is tracked by lot: say which lot this is (lot: {code, expiresOn?}).`);
  if (input.lot) { const known = (await lotBalances(env, input.itemId)).find((x) => x.lot.toLowerCase() === input.lot!.code.toLowerCase()); if (known && (known.expiresOn ?? null) !== (input.lot.expiresOn ?? null)) throw new EngineError("invalid_state", `Lot ${known.lot} already expires ${known.expiresOn ?? "never"}: a lot has one expiry.`); }
  let unitCost = input.unitCostMinor ?? 0; let source: { documentId: number; lineNo: number } | null = null;
  if (input.receipt) {
    const d = await one<{ id: number; kind: string; issued_on: string }>(env, "SELECT id, kind, issued_on FROM eng_document WHERE id = ?", input.receipt.documentId);
    if (!d) throw new EngineError("not_found", "There is no such goods receipt.");
    if (d.kind !== "goods_receipt") throw new EngineError("invalid_state", "That document is not a goods receipt.");
    const line = await one<{ quantity_milli: number; unit: string | null; unit_price_minor: number }>(env, "SELECT quantity_milli, unit, unit_price_minor FROM eng_document_line WHERE document_id = ? AND line_no = ?", d.id, input.receipt.lineNo);
    if (!line) throw new EngineError("invalid_input", `That goods receipt has no line ${input.receipt.lineNo}.`);
    if (line.unit !== null && resolveUnit(item, line.unit) !== "stock") throw new EngineError("invalid_input", `That line is in ${line.unit} but ${item.name} is stocked in ${item.unit}${resolveUnit(item, line.unit) !== null ? ": put the delivery into stock as a delivery, which converts the unit" : ""}.`);
    if (input.receivedOn < d.issued_on) throw new EngineError("invalid_input", `Stock cannot be received before the goods arrived (${d.issued_on}).`);
    const stocked = await one<{ q: number | null }>(env, "SELECT SUM(CASE WHEN kind = 'receive' THEN quantity_milli ELSE -quantity_milli END) AS q FROM eng_stock_move WHERE source_document_id = ? AND source_line_no = ? AND kind IN ('receive', 'reversal_out')", d.id, input.receipt.lineNo);
    const left = line.quantity_milli - Number(stocked?.q ?? 0);
    if (input.quantityMilli > left) throw new EngineError("invalid_state", `That goods receipt line brought in ${milli(line.quantity_milli)} and ${milli(Number(stocked?.q ?? 0))} has already been put into stock, so only ${milli(left)} can be.`);
    const src = await receiptLineSource(env, d.id, input.receipt.lineNo);
    if (src && src.itemId !== null && src.itemId !== item.id) { const named = await itemProfile(env, src.itemId); throw new EngineError("invalid_input", `That line is for ${named ? named.name : "another item"}, so it cannot be put into stock as ${item.name}.`); }
    unitCost = line.unit_price_minor; source = input.receipt;
  }
  return { item, location: loc, unitCostMinor: unitCost, landedMinor: input.landedMinor ?? 0, valueMinor: valueOf(input.quantityMilli, unitCost) + (input.landedMinor ?? 0), source };
}
/** What issuing a KIT does: each part is issued as an ordinary issue of its own, quantity times what one kit takes, so every check an issue has (on hand, reserved, job) is made for every part. */
export const kitPartIssues = (item: ItemProfile, input: IssueInput): IssueInput[] => item.card.components.map((c) => ({ itemId: c.itemId, locationId: input.locationId, quantityMilli: mulDiv(c.quantityMilli, input.quantityMilli, 1000), issuedOn: input.issuedOn, reason: input.reason, ...(input.jobRef !== undefined ? { jobRef: input.jobRef } : {}), ...(input.jobId !== undefined ? { jobId: input.jobId } : {}) }));
export async function planIssue(env: Env, input: IssueInput): Promise<{ item: ItemProfile; location: unknown; jobRef?: string | undefined; valueMinor: number; unitCostMinor?: number; parts?: Array<{ input: IssueInput; plan: { valueMinor: number; jobRef?: string } }> }> {
  const item = await requireItem(env, input.itemId); const loc = await requireLocation(env, input.locationId);
  if (input.serials) {   // each serial number is issued on its own, at its own cost
    if (!item.card.tracksSerials) throw new EngineError("invalid_input", `${item.name} is not tracked by serial number.`);
    const parts = []; for (const sr of input.serials) { const p = { ...input, serials: undefined, quantityMilli: 1000, lot: sr }; parts.push({ input: p, plan: await planIssueOne(env, p) }); }
    return { item, location: loc, jobRef: parts[0]?.plan.jobRef, unitCostMinor: 0, valueMinor: parts.reduce((a, x) => a + x.plan.valueMinor, 0), parts };
  }
  if (item.card.tracksSerials) throw new EngineError("invalid_input", `${item.name} is tracked by serial number: say which serial numbers are issued (serials).`);
  if (item.card.components.length > 0) {
    if (input.entered || input.reservationId !== undefined || input.documentId !== undefined) throw new EngineError("invalid_input", `${item.name} is a kit: issue it in ${item.unit} against a job, and its parts come out of stock one by one.`);
    const parts = []; for (const p of kitPartIssues(item, input)) parts.push({ input: p, plan: await planIssueOne(env, p) });
    return { item, location: loc, jobRef: parts[0]?.plan.jobRef, unitCostMinor: 0, valueMinor: parts.reduce((a, x) => a + x.plan.valueMinor, 0), parts };
  }
  return planIssueOne(env, input);
}
async function planIssueOne(env: Env, input: IssueInput) {
  const item = await requireItem(env, input.itemId); const loc = await requireLocation(env, input.locationId);
  let jobRef = input.jobRef;
  if (input.jobId !== undefined) { const name = await jobNameOf(env, input.jobId); if (name === null) throw new EngineError("not_found", "There is no such job."); jobRef = jobRef ?? name; }
  await requireOnHand(env, item, input.locationId, input.quantityMilli, "issued");
  if (input.reservationId !== undefined) {
    const r = (await allReservations(env, { status: "any" })).find((x) => x.id === input.reservationId);
    if (!r) throw new EngineError("not_found", "There is no such reservation.");
    if (r.itemId !== input.itemId) throw new EngineError("invalid_state", "That reservation is for a different item.");
    if (r.remainingMilli === 0) throw new EngineError("invalid_state", "That reservation has already been used or released.");
    if (r.locationId !== null && r.locationId !== input.locationId) throw new EngineError("invalid_state", "That reservation is held at a different location.");
    if (input.quantityMilli > r.remainingMilli) throw new EngineError("invalid_state", `That reservation only has ${milli(r.remainingMilli)} left, so ${milli(input.quantityMilli)} cannot be drawn on it.`);
  } else {
    const own = (await keptForIssue(env, input)).reduce((s, r) => s + r.remainingMilli, 0), held = (await reservedFor(env, input.itemId)) - own, total = (await onHand(env, input.itemId)).quantityMilli;
    if (input.quantityMilli > total - held) throw new EngineError("invalid_state", `${milli(held)} ${item.unit} of ${item.name} is reserved, so only ${milli(Math.max(0, total - held))} is free to issue: release the reservation, or draw on it.`);
  }
  if (input.documentId !== undefined) {
    const d = await one<{ kind: string }>(env, "SELECT kind FROM eng_document WHERE id = ?", input.documentId);
    if (!d) throw new EngineError("not_found", "There is no such document to issue the stock for.");
    if (d.kind !== "invoice") throw new EngineError("invalid_state", "Stock is issued for an invoice line (or a job), not for that kind of document.");
    const dl = await one<{ quantity_milli: number; unit: string | null }>(env, "SELECT quantity_milli, unit FROM eng_document_line WHERE document_id = ? AND line_no = ?", input.documentId, input.lineNo);
    if (!dl) throw new EngineError("invalid_input", `That invoice has no line ${input.lineNo}.`);
    // a line that NAMES its item is held to it: stock issued against it is that item and never more than was invoiced (a line that names none keeps the old, unchecked behaviour)
    const forItem = (await orderLineItems(env, input.documentId)).get(input.lineNo!);
    if (forItem !== undefined) {
      if (forItem !== input.itemId) { const named = await itemProfile(env, forItem); throw new EngineError("invalid_input", `That invoice line is for ${named ? named.name : "another item"}, so stock cannot be issued against it as ${item.name}.`); }
      // the line counts in ITS unit: a line in rolls is issued in rolls (so the record says how many rolls went), a line in the item's own unit as before
      const lu = dl.unit === null ? "stock" : resolveUnit(item, dl.unit);
      if (lu === null) throw new EngineError("invalid_input", `That invoice line is in ${dl.unit}, which is not a unit of ${item.name} (${unitsOf(item)}).`);
      if (lu !== "stock" && (!input.entered || input.entered.unit.toLowerCase() !== lu.unitName.toLowerCase())) throw new EngineError("invalid_input", `That invoice line is in ${lu.unitName}: issue it in ${lu.unitName} (inUnit), so what is issued can be counted against the line.`);
      if (lu === "stock" && input.entered) throw new EngineError("invalid_input", `That invoice line is in ${item.unit}: issue it in ${item.unit}, so what is issued can be counted against the line.`);
      const inLine = input.entered ? input.entered.quantityMilli : input.quantityMilli;
      const issued = await issuedAgainst(env, input.documentId, input.lineNo!), left = dl.quantity_milli - issued;
      if (inLine > left) throw new EngineError("invalid_state", `That invoice line was invoiced for ${milli(dl.quantity_milli)} and ${milli(issued)} has already been issued, so only ${milli(Math.max(0, left))} is left to issue.`);
    }
  }
  if (!item.card.tracksLots && input.lot !== undefined) throw new EngineError("invalid_input", `${item.name} is not tracked by lot, so it has no lot to issue from.`);
  if (item.card.tracksLots) {
    if (input.lot === undefined) throw new EngineError("invalid_input", `${item.name} is tracked by lot: say which lot to issue from (lot).`);
    const mine = (await lotBalances(env, input.itemId)).find((x) => x.lot.toLowerCase() === input.lot!.toLowerCase());
    const here = (await lotBalances(env, input.itemId, input.locationId)).find((x) => x.lot.toLowerCase() === input.lot!.toLowerCase());
    if (!mine || !here || here.quantityMilli < input.quantityMilli) throw new EngineError("invalid_state", `Lot ${input.lot} has ${milli(here?.quantityMilli ?? 0)} ${item.unit} of ${item.name} at that location, so ${milli(input.quantityMilli)} cannot be issued from it.`);
    return { item, location: loc, valueMinor: outValue(mine, input.quantityMilli), jobRef, lot: mine.lot };
  }
  const total = await onHand(env, input.itemId);
  return { item, location: loc, valueMinor: outValue(total, input.quantityMilli), jobRef };
}
export async function planTransfer(env: Env, input: TransferInput) {
  const item = await requireItem(env, input.itemId); const from = await requireLocation(env, input.fromLocationId); const to = await requireLocation(env, input.toLocationId);
  await requireOnHand(env, item, input.fromLocationId, input.quantityMilli, "moved");
  if (!item.card.tracksLots && input.lot !== undefined) throw new EngineError("invalid_input", `${item.name} is not tracked by lot, so it has no lot to move.`);
  if (item.card.tracksLots) {
    if (input.lot === undefined) throw new EngineError("invalid_input", `${item.name} is tracked by lot: say which lot to move (lot).`);
    const here = (await lotBalances(env, input.itemId, input.fromLocationId)).find((x) => x.lot.toLowerCase() === input.lot!.toLowerCase());
    if (!here || here.quantityMilli < input.quantityMilli) throw new EngineError("invalid_state", `Lot ${input.lot} has ${milli(here?.quantityMilli ?? 0)} ${item.unit} of ${item.name} at that location, so ${milli(input.quantityMilli)} cannot be moved.`);
    return { item, from, to, lot: { code: here.lot, expiresOn: here.expiresOn ?? undefined } };
  }
  return { item, from, to } as { item: ItemProfile; from: unknown; to: unknown; lot?: { code: string; expiresOn?: string } };
}
export async function planAdjust(env: Env, input: AdjustInput) {
  const item = await requireItem(env, input.itemId); const loc = await requireLocation(env, input.locationId);
  if (!item.card.tracksLots && input.lot) throw new EngineError("invalid_input", `${item.name} is not tracked by lot, so it has no lot to adjust.`);
  if (item.card.tracksSerials && input.direction === "in") throw new EngineError("invalid_state", `${item.name} is tracked by serial number: a unit comes in by receiving it with its serial number.`);
  if (item.card.tracksLots && !input.lot) throw new EngineError("invalid_input", `${item.name} is tracked by lot: say which lot this adjustment is in (lot: {code, expiresOn?}).`);
  const total = await onHand(env, input.itemId);
  const lots = item.card.tracksLots ? await lotBalances(env, input.itemId) : [];
  const mine = input.lot ? lots.find((x) => x.lot.toLowerCase() === input.lot!.code.toLowerCase()) : undefined;
  if (input.direction === "out") {
    if (input.lot) {
      const here = (await lotBalances(env, input.itemId, input.locationId)).find((x) => x.lot.toLowerCase() === input.lot!.code.toLowerCase());
      if (!mine || !here || here.quantityMilli < input.quantityMilli) throw new EngineError("invalid_state", `Lot ${input.lot.code} has ${milli(here?.quantityMilli ?? 0)} ${item.unit} of ${item.name} at that location, so ${milli(input.quantityMilli)} cannot be written off.`);
      return { item, location: loc, valueMinor: outValue(mine, input.quantityMilli), lot: { code: mine.lot, expiresOn: mine.expiresOn ?? undefined } };
    }
    await requireOnHand(env, item, input.locationId, input.quantityMilli, "written off"); return { item, location: loc, valueMinor: outValue(total, input.quantityMilli) };
  }
  if (input.lot && mine && (mine.expiresOn ?? null) !== (input.lot.expiresOn ?? null)) throw new EngineError("invalid_state", `Lot ${mine.lot} already expires ${mine.expiresOn ?? "never"}: a lot has one expiry.`);
  let unit = input.unitCostMinor;
  if (unit === undefined) { const base = mine ?? total; const avg = averageCostMinor(base.quantityMilli, base.valueMinor); if (avg === null) throw new EngineError("invalid_input", `${item.name}${input.lot ? ` lot ${input.lot.code}` : ""} has no stock to take a cost from: give the cost of each unit.`); unit = avg; }
  return { item, location: loc, valueMinor: valueOf(input.quantityMilli, unit), ...(input.lot ? { lot: input.lot } : {}) };
}
/** RE-LOT: some of one lot becomes (part of) another lot of the same item at the same place, with the cost it carried. An OFFCUT is exactly this: what is left of a cut roll becomes a lot of its own. Nothing is bought, sold or lost, so the item's quantity and value do not change and nothing is posted to the books. */
export interface RelotInput { itemId: number; locationId: number; fromLot: string; toLot: LotInput; quantityMilli: number; relottedOn: string; note?: string; valueMinor?: number }
export function checkRelotInput(v: unknown): Checked<RelotInput> {
  if (!isObj(v)) return { ok: false, reason: "the re-lot must be an object" };
  const s = strayOf(v, ["itemId", "locationId", "fromLot", "toLot", "quantityMilli", "relottedOn", "note", "valueMinor"]); if (s) return { ok: false, reason: `${s} is not a field of a re-lot` };
  if (!whole(v.itemId, 1, Number.MAX_SAFE_INTEGER) || !whole(v.locationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId and locationId must be record numbers" };
  const f = readLotCode(v.fromLot); if (!f.ok) return f; const t = readLot(v.toLot); if (!t.ok) return t;
  if (f.value.toLowerCase() === t.value.code.toLowerCase()) return { ok: false, reason: "a lot cannot be re-lotted into itself" };
  const q = qty(v.quantityMilli, "quantityMilli"); if (!q.ok) return q; const d = checkDate(v.relottedOn, "relottedOn"); if (!d.ok) return d;
  const out: RelotInput = { itemId: v.itemId, locationId: v.locationId, fromLot: f.value, toLot: t.value, quantityMilli: q.value, relottedOn: d.value };
  if (v.note !== undefined) { const n = text(v.note, "note", 200); if (!n.ok) return n; out.note = n.value; }
  if (v.valueMinor !== undefined) { if (!whole(v.valueMinor, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "valueMinor must be the value the engine worked out" }; out.valueMinor = v.valueMinor; }
  return { ok: true, value: out };
}
export async function planRelot(env: Env, input: RelotInput) {
  const item = await requireItem(env, input.itemId); const loc = await requireLocation(env, input.locationId);
  if (!item.card.tracksLots) throw new EngineError("invalid_input", `${item.name} is not tracked by lot, so there is nothing to re-lot.`);
  if (item.card.tracksSerials) throw new EngineError("invalid_state", `${item.name} is tracked by serial number: a serial number is one unit and cannot be split into another lot.`);
  const lots = await lotBalances(env, input.itemId);
  const from = lots.find((x) => x.lot.toLowerCase() === input.fromLot.toLowerCase());
  const here = (await lotBalances(env, input.itemId, input.locationId)).find((x) => x.lot.toLowerCase() === input.fromLot.toLowerCase());
  if (!from || !here || here.quantityMilli < input.quantityMilli) throw new EngineError("invalid_state", `Lot ${input.fromLot} has ${milli(here?.quantityMilli ?? 0)} ${item.unit} of ${item.name} at that location, so ${milli(input.quantityMilli)} cannot be re-lotted.`);
  const to = lots.find((x) => x.lot.toLowerCase() === input.toLot.code.toLowerCase());
  if (to && (to.expiresOn ?? null) !== (input.toLot.expiresOn ?? null)) throw new EngineError("invalid_state", `Lot ${to.lot} already expires ${to.expiresOn ?? "never"}: a lot has one expiry.`);
  return { item, location: loc, valueMinor: outValue(from, input.quantityMilli), from: { code: from.lot, expiresOn: from.expiresOn ?? undefined } as LotInput };
}
export async function planReverse(env: Env, input: StockReverseInput) {
  const m = await one<{ id: number; item_id: number; location_id: number; kind: string; quantity_milli: number; value_minor: number; occurred_on: string; reason: string | null }>(env, "SELECT id, item_id, location_id, kind, quantity_milli, value_minor, occurred_on, reason FROM eng_stock_move WHERE id = ?", input.moveId);
  if (!m) throw new EngineError("not_found", "There is no such stock movement.");
  if (m.reason === "relot") throw new EngineError("invalid_state", "A re-lot is corrected by re-lotting back, not reversed.");
  if (!["receive", "issue", "adjust_in", "adjust_out"].includes(m.kind)) throw new EngineError("invalid_state", m.kind.startsWith("transfer") ? "A transfer is corrected by transferring back, not reversed." : "That movement is itself a reversal, so it cannot be reversed again.");
  if (await one(env, "SELECT id FROM eng_stock_move WHERE reverses_move_id = ?", m.id)) throw new EngineError("invalid_state", "That movement has already been reversed.");
  if (input.reversedOn < m.occurred_on) throw new EngineError("invalid_input", `A reversal cannot be dated before the movement (${m.occurred_on}).`);
  const item = await requireItem(env, m.item_id, false);
  const ev = await one<{ type: string }>(env, "SELECT type FROM eng_event WHERE id = (SELECT event_id FROM eng_stock_move WHERE id = ?)", m.id);
  if (ev?.type === "stock.written_down") throw new EngineError("invalid_state", "Either half of a write-down cannot be reversed on its own (it would leave the stock carried wrongly): a write-down is changed by a later one.");
  if (m.kind === "issue" && (await returnedOf(env, m.id)).quantityMilli > 0) throw new EngineError("invalid_state", "Goods have been returned from that issue, so it cannot also be reversed.");
  const wasIn = m.kind === "receive" || m.kind === "adjust_in";
  if (wasIn) {
    if (await one(env, "SELECT id FROM eng_stock_move WHERE item_id = ? AND id > ? AND kind IN ('issue', 'adjust_out', 'reversal_in')", m.item_id, m.id)) throw new EngineError("invalid_state", `Later movements of ${item.name} (an issue or a write-off) were costed using that stock, so it cannot be reversed: correct it with an adjustment instead.`);
    const total = await onHand(env, m.item_id), here = (await onHand(env, m.item_id, m.location_id)).quantityMilli;
    if (m.quantity_milli > here || m.quantity_milli > total.quantityMilli) throw new EngineError("invalid_state", `Only ${milli(here)} ${item.unit} of ${item.name} is still at that location, so the ${milli(m.quantity_milli)} that came in cannot be taken back out: some of it has since been used or moved.`);
    if (total.valueMinor < m.value_minor || (total.quantityMilli === m.quantity_milli) !== (total.valueMinor === m.value_minor)) throw new EngineError("invalid_state", "The value of that stock has since changed (later movements used part of it), so it cannot be reversed exactly.");
  }
  return { move: m, item, kind: wasIn ? "reversal_out" : "reversal_in" };
}

export async function planReserve(env: Env, input: ReserveInput) {
  const item = await requireItem(env, input.itemId);
  let forRef = input.forRef;
  if (input.jobId !== undefined) { const name = await jobNameOf(env, input.jobId); if (name === null) throw new EngineError("not_found", "There is no such job."); forRef = forRef ?? name; }
  if (input.locationId !== undefined) await requireLocation(env, input.locationId);
  if (input.forDocumentId !== undefined) {
    const d = await reservationDocument(env, input.forDocumentId);
    if (!d) throw new EngineError("not_found", "There is no such document to hold stock for.");
    if (d.kind !== "quotation" && d.kind !== "invoice") throw new EngineError("invalid_state", "Stock is held for a quotation or an invoice (or a named job), not for that kind of document.");
  }
  const total = (await onHand(env, input.itemId)).quantityMilli, held = await reservedFor(env, input.itemId);
  if (input.quantityMilli > total - held) throw new EngineError("invalid_state", `Only ${milli(Math.max(0, total - held))} ${item.unit} of ${item.name} is available (${milli(total)} on hand, ${milli(held)} already reserved), so ${milli(input.quantityMilli)} cannot be held.`);
  if (input.locationId !== undefined) {
    const here = (await onHand(env, input.itemId, input.locationId)).quantityMilli, heldHere = await reservedFor(env, input.itemId, input.locationId);
    if (input.quantityMilli > here - heldHere) throw new EngineError("invalid_state", `Only ${milli(Math.max(0, here - heldHere))} ${item.unit} of ${item.name} is available at that location, so ${milli(input.quantityMilli)} cannot be held there.`);
  }
  return { item, forRef };
}
export async function planRelease(env: Env, input: ReleaseInput) {
  const r = (await allReservations(env, { status: "any" })).find((x) => x.id === input.reservationId);
  if (!r) throw new EngineError("not_found", "There is no such reservation.");
  if (r.remainingMilli === 0) throw new EngineError("invalid_state", r.status === "released" ? "That reservation has already been released." : "That reservation has been used in full, so there is nothing left to release.");
  return { reservation: r };
}
/** A count of ONE location: each line's variance against the book is worked out here and stamped on the proposal; a COMPLETE count counts every unlisted item that has stock there as zero. */
export async function planCount(env: Env, input: CountInput) {
  await requireLocation(env, input.locationId);
  const wanted = new Map<number, CountLine>(input.lines.map((l) => [l.itemId, l]));
  if (input.complete) for (const id of await allItemIds(env)) if (!wanted.has(id) && (await onHand(env, id, input.locationId)).quantityMilli > 0) wanted.set(id, { itemId: id, countedMilli: 0 });
  const variances: Array<{ itemId: number; sku: string; name: string; unit: string; bookMilli: number; countedMilli: number; differenceMilli: number; valueMinor: number }> = [];
  const moves: Array<{ itemId: number; direction: "in" | "out"; quantityMilli: number; valueMinor: number; lot?: LotInput }> = [];
  for (const itemId of [...wanted.keys()].sort((a, b) => a - b)) {
    const line = wanted.get(itemId)!;
    const item = await requireItem(env, itemId, false);
    const book = (await onHand(env, itemId, input.locationId)).quantityMilli, diff = line.countedMilli - book, total = await onHand(env, itemId);
    if (!item.card.tracksLots && line.lots) throw new EngineError("invalid_input", `${item.name} is not tracked by lot, so it is not counted by lot.`);
    if (item.card.tracksLots) {   // counted lot by lot: every lot the books have here, and every lot counted
      if (!line.lots && !(input.complete && line.countedMilli === 0)) throw new EngineError("invalid_input", `${item.name} is tracked by lot: count it lot by lot (lots).`);
      const allLots = await lotBalances(env, itemId); const hereLots = await lotBalances(env, itemId, input.locationId);
      const counted = new Map((line.lots ?? []).map((x) => [x.lot.code.toLowerCase(), x]));
      let itemValue = 0;
      for (const key of new Set([...hereLots.map((x) => x.lot.toLowerCase()), ...counted.keys()])) {
        const h = hereLots.find((x) => x.lot.toLowerCase() === key); const c = counted.get(key); const all = allLots.find((x) => x.lot.toLowerCase() === key);
        const d = (c?.countedMilli ?? 0) - (h?.quantityMilli ?? 0); if (d === 0) continue;
        if (d > 0 && item.card.tracksSerials) throw new EngineError("invalid_state", `${item.name} is tracked by serial number: a unit found is received with its serial number, not counted in.`);
        const code = all?.lot ?? c!.lot.code;
        if (d < 0) { const v = outValue(all!, -d); itemValue += v; moves.push({ itemId, direction: "out", quantityMilli: -d, valueMinor: v, lot: { code, expiresOn: all!.expiresOn ?? undefined } }); continue; }
        if (all && c && (all.expiresOn ?? null) !== (c.lot.expiresOn ?? null)) throw new EngineError("invalid_state", `Lot ${all.lot} already expires ${all.expiresOn ?? "never"}: a lot has one expiry.`);
        const unit = line.unitCostMinor ?? (all ? averageCostMinor(all.quantityMilli, all.valueMinor) : null);
        if (unit === null) throw new EngineError("invalid_input", `Lot ${code} of ${item.name} has no stock on the books to take a cost from, so what was found cannot be valued: give the cost of each unit on that line.`);
        const v = valueOf(d, unit); itemValue += v; moves.push({ itemId, direction: "in", quantityMilli: d, valueMinor: v, lot: c!.lot });
      }
      variances.push({ itemId, sku: item.sku, name: item.name, unit: item.unit, bookMilli: book, countedMilli: line.countedMilli, differenceMilli: diff, valueMinor: itemValue });
      continue;
    }
    let value = 0;
    if (diff < 0) { value = outValue(total, -diff); moves.push({ itemId, direction: "out", quantityMilli: -diff, valueMinor: value }); }
    else if (diff > 0) {
      const unit = line.unitCostMinor ?? averageCostMinor(total.quantityMilli, total.valueMinor);
      if (unit === null) throw new EngineError("invalid_input", `${item.name} has no stock on the books to take a cost from, so the ${milli(diff)} found cannot be valued: give the cost of each unit on that line.`);
      value = valueOf(diff, unit); moves.push({ itemId, direction: "in", quantityMilli: diff, valueMinor: value });
    }
    variances.push({ itemId, sku: item.sku, name: item.name, unit: item.unit, bookMilli: book, countedMilli: line.countedMilli, differenceMilli: diff, valueMinor: value });
  }
  return { variances, moves };
}
/** Stock still to come, by item, in the item's own (stock) unit: an order line in another unit of the item is converted (rounded half up). */
export async function onOrderByItem(env: Env): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  for (const e of await onOrderEntries(env)) {
    let q = e.expectedMilli;
    if (e.unit !== null) { const item = await itemProfile(env, e.itemId); const u = item ? resolveUnit(item, e.unit) : "stock"; if (u !== null && u !== "stock") { const c = convertQuantity(q, u.factorMicro); q = c.ok ? c.value.stockMilli : 0; } }
    if (q > 0) out.set(e.itemId, (out.get(e.itemId) ?? 0) + q);
  }
  return out;
}
export interface ReorderSuggestion { itemId: number; sku: string; name: string; unit: string; onHandMilli: number; reservedMilli: number; availableMilli: number; onOrderMilli: number; positionMilli: number; reorderLevelMilli: number; suggestedQtyMilli: number; shortfallMilli: number; preferredSupplierId: number | null; preferredSupplierName: string | null }
export async function reorderSuggestions(env: Env): Promise<ReorderSuggestion[]> {
  const out: ReorderSuggestion[] = []; const coming = await onOrderByItem(env);
  for (const id of await allItemIds(env)) {
    const p = await itemProfile(env, id); if (!p || !p.active || p.reorderLevelMilli === null) continue;
    const onh = (await onHand(env, id)).quantityMilli, held = await reservedFor(env, id), avail = onh - held, onOrder = coming.get(id) ?? 0, position = avail + onOrder;
    if (position > p.reorderLevelMilli) continue;
    const sup = p.preferredSupplierId === null ? null : await partyProfile(env, p.preferredSupplierId);
    out.push({ itemId: id, sku: p.sku, name: p.name, unit: p.unit, onHandMilli: onh, reservedMilli: held, availableMilli: avail, onOrderMilli: onOrder, positionMilli: position, reorderLevelMilli: p.reorderLevelMilli, suggestedQtyMilli: p.reorderQtyMilli ?? Math.max(1, p.reorderLevelMilli - position), shortfallMilli: p.reorderLevelMilli - position, preferredSupplierId: p.preferredSupplierId, preferredSupplierName: sup ? sup.name : null });
  }
  return out.sort((a, b) => b.shortfallMilli - a.shortfallMilli || a.itemId - b.itemId);
}

/** What stock a job has taken and what is held for it. A row is tied by the job's RECORD (its id was named when the stock was issued or held: tied "job") or, for older rows that only named it, by the job's reference (tied "name"). Issues that were reversed do not count. */
export interface JobStock { issued: Array<{ moveId: number; itemId: number; name: string; unit: string; quantityMilli: number; valueMinor: number; occurredOn: string; tied: "job" | "name" }>; held: Array<{ reservationId: number; itemId: number; name: string; unit: string; quantityMilli: number; remainingMilli: number; tied: "job" | "name" }>; costMinor: number; /** All that was ever taken, also what came back, and what was got from a shop: what the job still needs is not asked for twice. */ taken: Array<{ itemId: number; quantityMilli: number }> }
interface IssueRow { id: number; item_id: number; name: string; unit: string; quantity_milli: number; value_minor: number; occurred_on: string; job_ref: string | null; job_id: number | null }
export async function stockForJob(env: Env, jobId: number, reference: string | null): Promise<JobStock> {
  const ref = reference && reference.trim() ? reference.trim().toLowerCase() : null;
  const rows = (await once(env, "issues to jobs", async () => {   // every issue that names a job, by its record or only by its words, kept under both
    const out = new Map<string, IssueRow[]>();
    for (const r of await many<IssueRow>(env, "SELECT m.id, m.item_id, i.name, i.unit, m.quantity_milli, m.value_minor, m.occurred_on, m.job_ref, json_extract(e.payload_json, '$.jobId') AS job_id FROM eng_stock_move m JOIN eng_item i ON i.id = m.item_id JOIN eng_event e ON e.id = m.event_id WHERE m.kind = 'issue' AND NOT EXISTS (SELECT 1 FROM eng_stock_move r WHERE r.reverses_move_id = m.id) ORDER BY m.id")) {
      const k = r.job_id !== null ? `job ${r.job_id}` : r.job_ref === null ? null : `words ${r.job_ref.toLowerCase()}`; if (k === null) continue; const l = out.get(k); if (l) l.push(r); else out.set(k, [r]);
    }
    return out;
  }));
  const mine = [...(rows.get(`job ${jobId}`) ?? []), ...(ref !== null ? rows.get(`words ${ref}`) ?? [] : [])].sort((a, b) => a.id - b.id);
  // what came back is on the shelf again, and off what the job cost (docs/decisions/stock-line.md)
  const back = await once(env, "returned issues", async () => new Map((await many<{ m: number; q: number; v: number }>(env, "SELECT json_extract(payload_json, '$.returnsMoveId') AS m, SUM(json_extract(payload_json, '$.quantityMilli')) AS q, SUM(json_extract(payload_json, '$.valueMinor')) AS v FROM eng_event WHERE type = 'stock.returned' GROUP BY 1")).map((r) => [r.m, r])));
  const issued = mine.map((r) => ({ moveId: r.id, itemId: r.item_id, name: r.name, unit: r.unit, quantityMilli: r.quantity_milli - (back.get(r.id)?.q ?? 0), valueMinor: r.value_minor - (back.get(r.id)?.v ?? 0), occurredOn: r.occurred_on, tied: (r.job_id === jobId ? "job" : "name") as "job" | "name" })).filter((r) => r.quantityMilli > 0);
  const papers = (await once(env, "papers of jobs", async () => { const out = new Map<number, Set<number>>(); for (const l of await many<{ job_id: number; document_id: number }>(env, "SELECT job_id, document_id FROM eng_job_link")) out.set(l.job_id, (out.get(l.job_id) ?? new Set()).add(l.document_id)); return out; })).get(jobId);
  const held = [];
  for (const r of await allReservations(env, { status: "outstanding" })) {
    const byId = r.forJobId === jobId || (r.forJobId === null && r.forDocumentId !== null && papers?.has(r.forDocumentId) === true), byName = r.forJobId === null && ref !== null && r.forRef !== null && r.forRef.trim().toLowerCase() === ref;
    if (!byId && !byName) continue;
    const it = await itemProfile(env, r.itemId);
    held.push({ reservationId: r.id, itemId: r.itemId, name: it ? it.name : `Item ${r.itemId}`, unit: it ? it.unit : "", quantityMilli: r.quantityMilli, remainingMilli: r.remainingMilli, tied: (byId ? "job" : "name") as "job" | "name" });
  }
  const local = (await eventsAbout(env, "job.sourced", "jobId", jobId)).flatMap((e) => (JSON.parse(e.payload_json) as { lines: Array<{ itemId: number; quantityMilli: number }> }).lines);   // got from a shop close by (job-ready.ts)
  return { issued, held, costMinor: issued.reduce((sum, r) => sum + r.valueMinor, 0), taken: [...mine.map((r) => ({ itemId: r.item_id, quantityMilli: r.quantity_milli })), ...local] };
}
