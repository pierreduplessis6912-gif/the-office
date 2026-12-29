// SUPPLIER PRICES (docs/decisions/supplier-prices.md, piece A). What a supplier charges (cost) and recommends selling at (retail), per item, per unit of the item, from a date. An EVENT ONLY (supplier.priced), like the selling price list: nothing is overwritten, the price in force is the latest effective date (the later decision for the same date), and a price never expires: it holds until the supplier raises it. A list comes in as ROWS (read from Excel, a PDF or a message by the conversational side), is previewed against the items (changed, new, unchanged, not matched, big jumps) and is recorded as ONE approval. This file reads and validates; facts.ts is the one write path.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { partyProfile } from "./parties";
import { checkDate } from "./quotations";
import { allItemIds, itemProfile, type ItemProfile } from "./stock";
import { resolveUnit, unitsOf } from "./units";

type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return isObj(v) ? v : {}; } catch { return {}; } };

export const PRICE_SOURCES = ["list", "quote", "typed"] as const;
export const MAX_ROWS = 500, MAX_MONEY = 1_000_000_000_000, BIG_JUMP_PERCENT = 15;
export interface SupplierPriceRow { itemId: number; unit?: string; costMinor?: number; retailMinor?: number; supplierCode?: string; note?: string }
export interface SupplierPriceInput { supplierId: number; effectiveFrom: string; source: (typeof PRICE_SOURCES)[number]; listName?: string; currency: string; rows: SupplierPriceRow[] }
const strayOf = (v: Record<string, unknown>, ok: readonly string[]) => Object.keys(v).find((k) => !ok.includes(k));
const shortText = (v: unknown, label: string, max: number): Checked<string> => (typeof v === "string" && v.trim() && v.trim().length <= max ? { ok: true, value: v.trim().replace(/\s+/g, " ") } : { ok: false, reason: `${label} must be 1 to ${max} characters` });

export function checkSupplierPriceInput(v: unknown): Checked<SupplierPriceInput> {
  if (!isObj(v)) return { ok: false, reason: "the supplier prices must be an object" };
  const s = strayOf(v, ["supplierId", "effectiveFrom", "source", "listName", "currency", "rows"]); if (s) return { ok: false, reason: `${s} is not a field of a supplier price list` };
  if (!whole(v.supplierId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "supplierId must be a record number" };
  const d = checkDate(v.effectiveFrom, "effectiveFrom"); if (!d.ok) return d;
  const source = v.source === undefined ? "list" : v.source;
  if (typeof source !== "string" || !(PRICE_SOURCES as readonly string[]).includes(source)) return { ok: false, reason: `source must be one of ${PRICE_SOURCES.join(", ")}` };
  const currency = v.currency === undefined ? "ZAR" : v.currency;
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) return { ok: false, reason: "currency must be a 3-letter code such as ZAR" };
  const out: SupplierPriceInput = { supplierId: v.supplierId, effectiveFrom: d.value, source: source as SupplierPriceInput["source"], currency, rows: [] };
  if (v.listName !== undefined) { const n = shortText(v.listName, "listName", 120); if (!n.ok) return n; out.listName = n.value; }
  if (!Array.isArray(v.rows) || v.rows.length < 1 || v.rows.length > MAX_ROWS) return { ok: false, reason: `rows must be a list of 1 to ${MAX_ROWS} prices` };
  const seen = new Set<string>();
  for (const [i, x] of v.rows.entries()) {
    const at = `Row ${i + 1}`;
    if (!isObj(x)) return { ok: false, reason: `${at} must be an object` };
    const st = strayOf(x, ["itemId", "unit", "costMinor", "retailMinor", "supplierCode", "note"]); if (st) return { ok: false, reason: `${at}: ${st} is not a field of a price` };
    if (!whole(x.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: `${at}: itemId must be a record number` };
    if (x.costMinor === undefined && x.retailMinor === undefined) return { ok: false, reason: `${at}: give a cost (costMinor), a recommended selling price (retailMinor), or both` };
    const row: SupplierPriceRow = { itemId: x.itemId };
    for (const k of ["costMinor", "retailMinor"] as const) if (x[k] !== undefined) { if (!whole(x[k], 0, MAX_MONEY)) return { ok: false, reason: `${at}: ${k} must be a whole number of cents` }; row[k] = x[k] as number; }
    if (x.unit !== undefined) { const t = shortText(x.unit, `${at}: unit`, 30); if (!t.ok) return t; row.unit = t.value; }
    if (x.supplierCode !== undefined) { const t = shortText(x.supplierCode, `${at}: supplierCode`, 60); if (!t.ok) return t; row.supplierCode = t.value; }
    if (x.note !== undefined) { const t = shortText(x.note, `${at}: note`, 200); if (!t.ok) return t; row.note = t.value; }
    const key = `${row.itemId}|${(row.unit ?? "").toLowerCase()}`;
    if (seen.has(key)) return { ok: false, reason: `${at}: that item is in the list twice in the same unit` };
    seen.add(key); out.rows.push(row);
  }
  return { ok: true, value: out };
}

/** A row ready to record: the unit spelled as the item's own, the size of that unit (null = the item's stock unit). */
export interface PlannedPrice extends SupplierPriceRow { unitName: string; factorMicro: number | null }
export async function planSupplierPrices(env: Env, input: SupplierPriceInput): Promise<{ supplierName: string; rows: PlannedPrice[] }> {
  const sup = await partyProfile(env, input.supplierId);
  if (!sup) throw new EngineError("not_found", "There is no such supplier.");
  if (!sup.roles.includes("supplier")) throw new EngineError("invalid_state", `${sup.name} is not a supplier.`);
  const rows: PlannedPrice[] = [];
  for (const [i, r] of input.rows.entries()) {
    const item = await itemProfile(env, r.itemId);
    if (!item) throw new EngineError("not_found", `Row ${i + 1}: there is no such item.`);
    if (!item.active) throw new EngineError("invalid_state", `Row ${i + 1}: ${item.name} is no longer in use.`);
    const u = r.unit === undefined ? "stock" : resolveUnit(item, r.unit);
    if (u === null) throw new EngineError("invalid_input", `Row ${i + 1}: ${item.name} has no unit called ${r.unit}. Its units: ${unitsOf(item)}.`);
    rows.push({ ...r, unitName: u === "stock" ? item.unit : u.unitName, factorMicro: u === "stock" ? null : u.factorMicro });
  }
  const names = new Set<string>();
  for (const r of rows) { const k = `${r.itemId}|${r.unitName.toLowerCase()}`; if (names.has(k)) throw new EngineError("duplicate", "An item is in the list twice in the same unit."); names.add(k); }
  return { supplierName: sup.name, rows };
}

export interface SupplierPricePoint { eventId: number; supplierId: number; itemId: number; unit: string; costMinor: number | null; retailMinor: number | null; currency: string; effectiveFrom: string; source: string; listName: string | null; supplierCode: string | null; note: string | null }
const point = (e: { id: number; payload_json: string }): SupplierPricePoint => { const p = parse(e.payload_json); return { eventId: e.id, supplierId: Number(p.supplierId), itemId: Number(p.itemId), unit: String(p.unit ?? ""), costMinor: typeof p.costMinor === "number" ? p.costMinor : null, retailMinor: typeof p.retailMinor === "number" ? p.retailMinor : null, currency: String(p.currency ?? "ZAR"), effectiveFrom: String(p.effectiveFrom ?? ""), source: String(p.source ?? "list"), listName: typeof p.listName === "string" ? p.listName : null, supplierCode: typeof p.supplierCode === "string" ? p.supplierCode : null, note: typeof p.note === "string" ? p.note : null }; };
export async function supplierPriceHistory(env: Env, f: { supplierId?: number; itemId?: number }): Promise<SupplierPricePoint[]> {
  const where = ["type = 'supplier.priced'"], binds: unknown[] = [];
  if (f.supplierId !== undefined) { where.push("json_extract(payload_json, '$.supplierId') = ?"); binds.push(f.supplierId); }
  if (f.itemId !== undefined) { where.push("json_extract(payload_json, '$.itemId') = ?"); binds.push(f.itemId); }
  return (await many<{ id: number; payload_json: string }>(env, `SELECT id, payload_json FROM eng_event WHERE ${where.join(" AND ")} ORDER BY id`, ...binds)).map(point);
}
/** The price in force for each (supplier, item, unit): the latest effective date not after [asOf] (or of all), the later decision for the same date. */
export function inForce(history: SupplierPricePoint[], asOf?: string): SupplierPricePoint[] {
  const best = new Map<string, SupplierPricePoint>();
  const ordered = history.filter((h) => asOf === undefined || h.effectiveFrom <= asOf).sort((x, y) => (x.effectiveFrom < y.effectiveFrom ? -1 : x.effectiveFrom > y.effectiveFrom ? 1 : x.eventId - y.eventId));
  for (const h of ordered) {
    const k = `${h.supplierId}|${h.itemId}|${h.unit.toLowerCase()}`, prev = best.get(k);
    // a later line that gives only one of the two prices keeps the other (cost and retail are carried forward on their own)
    best.set(k, { ...h, costMinor: h.costMinor ?? prev?.costMinor ?? null, retailMinor: h.retailMinor ?? prev?.retailMinor ?? null });
  }
  return [...best.values()].sort((a, b) => a.itemId - b.itemId || a.supplierId - b.supplierId || a.unit.localeCompare(b.unit));
}

// ---- the preview: what a list WOULD do, recording nothing -----------------------------------------------------------------------------------------------------------------------------------------------
export interface PreviewRowIn { name?: string; sku?: string; supplierCode?: string; itemId?: number; unit?: string; costMinor?: number; retailMinor?: number }
export type PreviewStatus = "new" | "changed" | "unchanged" | "unmatched" | "invalid";
export interface PreviewRow { line: number; status: PreviewStatus; reason?: string; itemId?: number; itemName?: string; matchedBy?: "item" | "supplier_code" | "sku" | "name"; unit?: string; costMinor?: number | null; oldCostMinor?: number | null; costChangePercent?: number | null; retailMinor?: number | null; oldRetailMinor?: number | null; bigJump?: boolean; suggestions?: Array<{ itemId: number; name: string }> }
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const tokens = (s: string) => new Set(norm(s).split(" ").filter((t) => t.length > 1));
export function checkPreviewInput(v: unknown): Checked<{ supplierId: number; rows: PreviewRowIn[] }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = strayOf(v, ["supplierId", "rows"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.supplierId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "supplierId must be a record number" };
  if (!Array.isArray(v.rows) || v.rows.length < 1 || v.rows.length > MAX_ROWS) return { ok: false, reason: `rows must be a list of 1 to ${MAX_ROWS} lines` };
  const rows: PreviewRowIn[] = [];
  for (const [i, x] of v.rows.entries()) {
    if (!isObj(x)) return { ok: false, reason: `Row ${i + 1} must be an object` };
    const st = strayOf(x, ["name", "sku", "supplierCode", "itemId", "unit", "costMinor", "retailMinor"]); if (st) return { ok: false, reason: `Row ${i + 1}: ${st} is not a field of a line` };
    const r: PreviewRowIn = {};
    for (const k of ["name", "sku", "supplierCode", "unit"] as const) if (x[k] !== undefined) { const t = shortText(x[k], `Row ${i + 1}: ${k}`, 200); if (!t.ok) return t; r[k] = t.value; }
    if (x.itemId !== undefined) { if (!whole(x.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: `Row ${i + 1}: itemId must be a record number` }; r.itemId = x.itemId; }
    for (const k of ["costMinor", "retailMinor"] as const) if (x[k] !== undefined) { if (!whole(x[k], 0, MAX_MONEY)) return { ok: false, reason: `Row ${i + 1}: ${k} must be a whole number of cents` }; r[k] = x[k] as number; }
    rows.push(r);
  }
  return { ok: true, value: { supplierId: v.supplierId, rows } };
}
export async function previewSupplierPrices(env: Env, input: { supplierId: number; rows: PreviewRowIn[] }) {
  const sup = await partyProfile(env, input.supplierId);
  if (!sup) throw new EngineError("not_found", "There is no such supplier.");
  if (!sup.roles.includes("supplier")) throw new EngineError("invalid_state", `${sup.name} is not a supplier.`);
  const items: ItemProfile[] = []; for (const id of await allItemIds(env)) { const it = await itemProfile(env, id); if (it && it.active) items.push(it); }
  const history = await supplierPriceHistory(env, { supplierId: input.supplierId });
  const codes = new Map<string, number>(); for (const h of history) if (h.supplierCode) codes.set(norm(h.supplierCode), h.itemId);   // a code a person confirmed before is remembered
  const force = inForce(history);
  const out: PreviewRow[] = [];
  for (const [i, r] of input.rows.entries()) {
    const line = i + 1;
    if (r.costMinor === undefined && r.retailMinor === undefined) { out.push({ line, status: "invalid", reason: "no price on this line" }); continue; }
    let item: ItemProfile | undefined, by: PreviewRow["matchedBy"];
    if (r.itemId !== undefined) { item = items.find((x) => x.id === r.itemId); by = "item"; }
    if (!item && r.supplierCode && codes.has(norm(r.supplierCode))) { item = items.find((x) => x.id === codes.get(norm(r.supplierCode!))); by = "supplier_code"; }
    if (!item && r.sku) { item = items.find((x) => x.sku.toLowerCase() === r.sku!.toLowerCase()); by = "sku"; }
    if (!item && r.name) { const n = norm(r.name), hits = items.filter((x) => norm(x.name) === n); if (hits.length === 1) { item = hits[0]; by = "name"; } }
    if (!item) {
      const t = tokens(r.name ?? r.sku ?? r.supplierCode ?? ""), sug = items.map((x) => ({ x, s: [...tokens(x.name)].filter((w) => t.has(w)).length })).filter((m) => m.s > 0).sort((a, b) => b.s - a.s).slice(0, 3).map((m) => ({ itemId: m.x.id, name: m.x.name }));
      out.push({ line, status: "unmatched", reason: "no item matched; say which item this is", ...(sug.length ? { suggestions: sug } : {}) }); continue;
    }
    const u = r.unit === undefined ? "stock" : resolveUnit(item, r.unit);
    if (u === null) { out.push({ line, status: "invalid", itemId: item.id, itemName: item.name, reason: `${item.name} has no unit called ${r.unit} (${unitsOf(item)})` }); continue; }
    const unit = u === "stock" ? item.unit : u.unitName;
    const old = force.find((f) => f.itemId === item!.id && f.unit.toLowerCase() === unit.toLowerCase());
    const pct = r.costMinor !== undefined && old?.costMinor ? Math.round(((r.costMinor - old.costMinor) * 1000) / old.costMinor) / 10 : null;
    const same = old !== undefined && (r.costMinor === undefined || r.costMinor === old.costMinor) && (r.retailMinor === undefined || r.retailMinor === old.retailMinor);
    out.push({ line, status: old === undefined ? "new" : same ? "unchanged" : "changed", itemId: item.id, itemName: item.name, ...(by ? { matchedBy: by } : {}), unit, costMinor: r.costMinor ?? null, retailMinor: r.retailMinor ?? null, ...(old ? { oldCostMinor: old.costMinor, oldRetailMinor: old.retailMinor, costChangePercent: pct } : {}), ...(pct !== null && Math.abs(pct) >= BIG_JUMP_PERCENT ? { bigJump: true } : {}) });
  }
  const count = (s: PreviewStatus) => out.filter((x) => x.status === s).length;
  return { supplierId: input.supplierId, supplierName: sup.name, measure: "supplier_price_preview", rows: out, summary: { new: count("new"), changed: count("changed"), unchanged: count("unchanged"), unmatched: count("unmatched"), invalid: count("invalid"), bigJumps: out.filter((x) => x.bigJump).length }, bigJumpPercent: BIG_JUMP_PERCENT };
}

// ---- piece B: the price steers ordering (docs/decisions/supplier-prices.md) ----------------------------------------------------------------------------------------------------------------------------
/** Another trusted supplier is only worth a mention when it is cheaper than the preferred one by at least this percent. It is a suggestion; nothing ever switches supplier on its own. */
export const CHEAPER_MARGIN_PERCENT = 5;
const divRound = (n: bigint, d: bigint): bigint => (2n * n + d) / (2n * d);
export const factorFor = (item: ItemProfile, unit: string): number | null => { const u = resolveUnit(item, unit); return u === null ? null : u === "stock" ? 1_000_000 : u.factorMicro; };
/** A cost per unit expressed per ONE stock unit, in thousandths of a cent (so two suppliers who sell in different units compare exactly, with no rounding to whole cents). */
export function perStockMilliMinor(costMinor: number, factorMicro: number): number { return Number(divRound(BigInt(costMinor) * 1_000_000_000n, BigInt(factorMicro))); }

export interface ComparedPrice { supplierId: number; supplierName: string | null; unit: string; costMinor: number; retailMinor: number | null; costPerStockMilliMinor: number; effectiveFrom: string; preferred: boolean; percentVsPreferred: number | null; cheaperByMargin: boolean }
export async function comparePrices(env: Env, itemId: number, asOf?: string) {
  const item = await itemProfile(env, itemId);
  if (!item) throw new EngineError("not_found", "There is no such item.");
  const rows: ComparedPrice[] = [];
  for (const p of inForce(await supplierPriceHistory(env, { itemId }), asOf)) {
    if (p.costMinor === null) continue;
    const f = factorFor(item, p.unit); if (f === null) continue;
    rows.push({ supplierId: p.supplierId, supplierName: (await partyProfile(env, p.supplierId))?.name ?? null, unit: p.unit, costMinor: p.costMinor, retailMinor: p.retailMinor, costPerStockMilliMinor: perStockMilliMinor(p.costMinor, f), effectiveFrom: p.effectiveFrom, preferred: p.supplierId === item.preferredSupplierId, percentVsPreferred: null, cheaperByMargin: false });
  }
  // each supplier is compared on its cheapest unit; the preferred supplier is the yardstick
  const best = new Map<number, ComparedPrice>(); for (const r of rows) { const b = best.get(r.supplierId); if (!b || r.costPerStockMilliMinor < b.costPerStockMilliMinor) best.set(r.supplierId, r); }
  const pref = item.preferredSupplierId !== null ? best.get(item.preferredSupplierId) : undefined;
  for (const r of rows) if (pref && r.supplierId !== pref.supplierId && pref.costPerStockMilliMinor > 0) { r.percentVsPreferred = Math.round(((r.costPerStockMilliMinor - pref.costPerStockMilliMinor) * 1000) / pref.costPerStockMilliMinor) / 10; r.cheaperByMargin = r.percentVsPreferred <= -CHEAPER_MARGIN_PERCENT; }
  rows.sort((a, b) => a.costPerStockMilliMinor - b.costPerStockMilliMinor || a.supplierId - b.supplierId);
  return { itemId, itemName: item.name, stockUnit: item.unit, preferredSupplierId: item.preferredSupplierId, marginPercent: CHEAPER_MARGIN_PERCENT, prices: rows, ...(pref ? {} : { note: item.preferredSupplierId === null ? "This item has no preferred supplier." : "The preferred supplier has no listed cost for this item yet." }) };
}

/** A reorder suggestion with the preferred supplier's listed price, what the order would cost at it, and any other supplier cheaper by the margin. */
export async function priceReorder<T extends { itemId: number; suggestedQtyMilli: number; preferredSupplierId: number | null }>(env: Env, list: T[]) {
  const out = [];
  for (const s of list) {
    const cmp = await comparePrices(env, s.itemId);
    const pref = cmp.prices.filter((p) => p.preferred).sort((a, b) => a.costPerStockMilliMinor - b.costPerStockMilliMinor)[0];
    const orderValueMinor = pref ? Number(divRound(BigInt(pref.costPerStockMilliMinor) * BigInt(s.suggestedQtyMilli), 1_000_000n)) : null;   // thousandths of a cent per stock unit x thousandths of stock units
    const cheaper = cmp.prices.filter((p) => p.cheaperByMargin).map((p) => ({ supplierId: p.supplierId, supplierName: p.supplierName, unit: p.unit, costMinor: p.costMinor, percentCheaper: -(p.percentVsPreferred ?? 0) }));
    out.push({ ...s, listed: pref ? { supplierId: pref.supplierId, unit: pref.unit, costMinor: pref.costMinor, effectiveFrom: pref.effectiveFrom } : null, orderValueMinor, ...(cheaper.length ? { cheaperElsewhere: cheaper } : {}) });
  }
  return out;
}

/** How a price typed on an order line compares with what the supplier has listed for that item and unit (null when nothing is listed). */
/** The supplier's listed cost for an item in one unit (the stock unit when none is named), as in force today; null when the supplier has no listed cost for it. */
export async function listedCostFor(env: Env, supplierId: number, itemId: number, unit: string | null): Promise<{ costMinor: number; unit: string; effectiveFrom: string; currency: string } | null> {
  const item = await itemProfile(env, itemId); if (!item) return null;
  const u = unit === null ? "stock" : resolveUnit(item, unit); if (u === null) return null;
  const name = u === "stock" ? item.unit : u.unitName;
  const hit = inForce(await supplierPriceHistory(env, { supplierId, itemId })).find((p) => p.unit.toLowerCase() === name.toLowerCase() && p.costMinor !== null);
  return hit && hit.costMinor ? { costMinor: hit.costMinor, unit: name, effectiveFrom: hit.effectiveFrom, currency: hit.currency } : null;
}

export async function listVsOrder(env: Env, supplierId: number, itemId: number, unit: string | null, unitPriceMinor: number): Promise<{ listedCostMinor: number; vsListPercent: number; aboveList: boolean } | null> {
  const hit = await listedCostFor(env, supplierId, itemId, unit); if (!hit) return null;
  const pct = Math.round(((unitPriceMinor - hit.costMinor) * 1000) / hit.costMinor) / 10;
  return { listedCostMinor: hit.costMinor, vsListPercent: pct, aboveList: unitPriceMinor > hit.costMinor };
}
