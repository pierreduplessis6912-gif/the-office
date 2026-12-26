// What a quote costs and what it keeps (docs/decisions/quote-cost.md, piece C1). READ ONLY, derived, never stored: each quote line that names a stock item is costed at the PREFERRED supplier's listed cost in force (supplier-prices.ts), in the line's own unit, and the profit and margin are worked out from the line's price. Margin is the part of the selling price kept, not a markup. A line with no listed cost says so and carries no margin: it is never guessed. In-house only: the read needs stock.value.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { lineNetMinor } from "./money";
import { quotationLineItems, quotationLines, quotationSummary } from "./quotations";
import { itemProfile } from "./stock";
import { comparePrices } from "./supplier-prices";
import { resolveUnit } from "./units";

export const isIsoDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const halfUp = (n: bigint, d: bigint): bigint => (2n * n + d) / (2n * d);

export type NoCostReason = "no_item" | "item_missing" | "unit_unknown" | "no_preferred_supplier" | "no_listed_cost";
const WHY: Record<NoCostReason, string> = {
  no_item: "this line does not name a stock item",
  item_missing: "the item on this line no longer exists",
  unit_unknown: "this line is in a unit the item does not have",
  no_preferred_supplier: "the item has no preferred supplier",
  no_listed_cost: "the preferred supplier has no listed cost for it",
};
/** The cost of `quantityMilli` of an item in one of its units, at the PREFERRED supplier's listed cost in force; or why it cannot be costed. Shared by a quote's lines and a product system's lines. */
export async function costOfLine(env: Env, itemId: number, unit: string | null, quantityMilli: number, cache: Map<number, Awaited<ReturnType<typeof comparePrices>> | null>, asOf?: string): Promise<
  { ok: true; costMinor: number; perLineUnitMilli: bigint; supplierId: number; supplierName: string | null } | { ok: false; reason: NoCostReason }> {
  const item = await itemProfile(env, itemId); if (!item) return { ok: false, reason: "item_missing" };
  const u = unit === null ? "stock" : resolveUnit(item, unit); if (u === null) return { ok: false, reason: "unit_unknown" };
  if (item.card.components.length > 0) {   // a KIT costs the sum of its parts, each at its own preferred supplier's listed cost; one part with no cost means the kit has none
    let per = 0n;
    for (const c of item.card.components) {
      const part = await costOfLine(env, c.itemId, null, 1000, cache, asOf); if (!part.ok) return part;
      per += (part.perLineUnitMilli * BigInt(c.quantityMilli)) / 1000n;
    }
    const perKit = u === "stock" ? per : (per * BigInt(u.factorMicro)) / 1_000_000n;
    return { ok: true, costMinor: Number(halfUp(perKit * BigInt(quantityMilli), 1_000_000_000_000n)), perLineUnitMilli: perKit, supplierId: 0, supplierName: "the parts' suppliers" };
  }
  if (!cache.has(itemId)) cache.set(itemId, await comparePrices(env, itemId, asOf));
  const listed = cache.get(itemId)!.prices;
  // nobody was chosen, but only one supplier lists it: there is nothing to choose between, so that is what it costs. With two or more it is never guessed.
  const only = item.preferredSupplierId === null && new Set(listed.map((p) => p.supplierId)).size === 1;
  if (item.preferredSupplierId === null && !only) return { ok: false, reason: "no_preferred_supplier" };
  const pref = listed.find((p) => only || (p.supplierId === item.preferredSupplierId && p.preferred));
  if (!pref) return { ok: false, reason: "no_listed_cost" };
  const factor = BigInt(u === "stock" ? 1_000_000 : u.factorMicro);
  const perLineUnitMilli = BigInt(pref.costPerStockMilliMinor) * factor;                    // thousandths of a cent per ONE line unit, scaled by 1e6
  return { ok: true, costMinor: Number(halfUp(perLineUnitMilli * BigInt(quantityMilli), 1_000_000_000_000n)), perLineUnitMilli, supplierId: pref.supplierId, supplierName: pref.supplierName };
}
/** The price per unit that keeps a wanted margin (cost per unit / (1 - margin), whole cents), and the net of the quantity at it. */
export function wantedFor(perLineUnitMilli: bigint, quantityMilli: number, marginPercent: number): { unitPriceMinor: number; netMinor: number } {
  const bp = BigInt(Math.round(marginPercent * 100));
  const unitPriceMinor = Number(halfUp(perLineUnitMilli * 10_000n, (10_000n - bp) * 1_000_000_000n));
  return { unitPriceMinor, netMinor: lineNetMinor(quantityMilli, unitPriceMinor) };
}

export interface WantedMargin { marginPercent: number; unitPriceMinor: number; netMinor: number; profitMinor: number }
export interface QuoteCostLine {
  lineNo: number; description: string; quantityMilli: number; unit: string | null; unitPriceMinor: number; netMinor: number; itemId: number | null;
  costed: boolean; why?: string; supplierId?: number; supplierName?: string | null; costMinor?: number; profitMinor?: number; marginPercent?: number | null; wanted?: WantedMargin;
}
export interface QuoteCostInput { quotationId: number; asOf?: string; marginPercent?: number; lines?: Array<{ lineNo: number; marginPercent: number }> }

export function checkQuoteCostInput(v: unknown): { ok: true; value: QuoteCostInput } | { ok: false; reason: string } {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { ok: false, reason: "the request must be an object" };
  const o = v as Record<string, unknown>;
  const stray = Object.keys(o).find((k) => !["quotationId", "asOf", "marginPercent", "lines"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!Number.isInteger(o.quotationId) || (o.quotationId as number) < 1) return { ok: false, reason: "quotationId must be a record number" };
  const pct = (x: unknown, label: string): string | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 100 && Math.round(x * 100) === x * 100 ? null : `${label} must be a percent from 0 up to (not including) 100, with at most 2 decimals`);
  const out: QuoteCostInput = { quotationId: o.quotationId as number };
  if (o.asOf !== undefined) { if (!isIsoDay(o.asOf)) return { ok: false, reason: "asOf must be a real date (YYYY-MM-DD)" }; out.asOf = o.asOf; }
  if (o.marginPercent !== undefined) { const e = pct(o.marginPercent, "marginPercent"); if (e) return { ok: false, reason: e }; out.marginPercent = o.marginPercent as number; }
  if (o.lines !== undefined) {
    if (!Array.isArray(o.lines) || o.lines.length > 200) return { ok: false, reason: "lines must be a list of at most 200 {lineNo, marginPercent}" };
    const seen = new Set<number>(); out.lines = [];
    for (const [i, l] of o.lines.entries()) {
      if (typeof l !== "object" || l === null) return { ok: false, reason: `lines[${i}] must be an object` };
      const r = l as Record<string, unknown>; const s = Object.keys(r).find((k) => !["lineNo", "marginPercent"].includes(k)); if (s) return { ok: false, reason: `lines[${i}]: ${s} is not a field of a line` };
      if (!Number.isInteger(r.lineNo) || (r.lineNo as number) < 1) return { ok: false, reason: `lines[${i}]: lineNo must be a line number` };
      if (seen.has(r.lineNo as number)) return { ok: false, reason: `lines[${i}]: line ${r.lineNo} is given twice` }; seen.add(r.lineNo as number);
      const e = pct(r.marginPercent, `lines[${i}].marginPercent`); if (e) return { ok: false, reason: e };
      out.lines.push({ lineNo: r.lineNo as number, marginPercent: r.marginPercent as number });
    }
  }
  return { ok: true, value: out };
}

/** The cost, profit and margin of each line of a quote, and of the quote as far as it can be costed; with `marginPercent` (or per line) also the price that keeps that margin. */
export async function quoteCost(env: Env, input: QuoteCostInput) {
  const q = await quotationSummary(env, input.quotationId);
  if (!q) throw new EngineError("not_found", "There is no such quotation.");
  const lines = await quotationLines(env, input.quotationId), items = new Map((await quotationLineItems(env, input.quotationId)).map((x) => [x.lineNo, x.itemId]));
  for (const w of input.lines ?? []) if (w.lineNo > lines.length) throw new EngineError("invalid_input", `The quotation has no line ${w.lineNo}.`);
  const cache = new Map<number, Awaited<ReturnType<typeof comparePrices>> | null>();
  const out: QuoteCostLine[] = [];
  for (const [i, l] of lines.entries()) {
    const lineNo = i + 1, netMinor = lineNetMinor(l.quantityMilli, l.unitPriceMinor), itemId = items.get(lineNo) ?? null;
    const row: QuoteCostLine = { lineNo, description: l.description, quantityMilli: l.quantityMilli, unit: l.unit, unitPriceMinor: l.unitPriceMinor, netMinor, itemId, costed: false };
    const no = (r: NoCostReason) => { row.why = WHY[r]; out.push(row); };
    if (itemId === null) { no("no_item"); continue; }
    const c = await costOfLine(env, itemId, l.unit, l.quantityMilli, cache, input.asOf);
    if (!c.ok) { no(c.reason); continue; }
    const { costMinor, perLineUnitMilli } = c;
    row.costed = true; row.supplierId = c.supplierId; row.supplierName = c.supplierName; row.costMinor = costMinor; row.profitMinor = netMinor - costMinor;
    row.marginPercent = netMinor > 0 ? Math.round(((netMinor - costMinor) * 1000) / netMinor) / 10 : null;
    const want = input.lines?.find((x) => x.lineNo === lineNo)?.marginPercent ?? input.marginPercent;
    if (want !== undefined) {
      const w = wantedFor(perLineUnitMilli, l.quantityMilli, want);
      row.wanted = { marginPercent: want, unitPriceMinor: w.unitPriceMinor, netMinor: w.netMinor, profitMinor: w.netMinor - costMinor };
    }
    out.push(row);
  }
  const costed = out.filter((x) => x.costed);
  const sum = (f: (x: QuoteCostLine) => number) => costed.reduce((a, x) => a + f(x), 0);
  const net = sum((x) => x.netMinor), cost = sum((x) => x.costMinor ?? 0);
  const wanted = costed.filter((x) => x.wanted);
  return {
    measure: "quote_cost", quotationId: q.id, lines: out,
    totals: {
      costedLines: costed.length, uncostedLines: out.length - costed.length, netMinor: out.reduce((a, x) => a + x.netMinor, 0), costedNetMinor: net, costMinor: cost, profitMinor: net - cost,
      marginPercent: net > 0 ? Math.round(((net - cost) * 1000) / net) / 10 : null, uncostedNetMinor: out.filter((x) => !x.costed).reduce((a, x) => a + x.netMinor, 0),
      ...(wanted.length ? { wantedNetMinor: wanted.reduce((a, x) => a + (x.wanted?.netMinor ?? 0), 0), wantedProfitMinor: wanted.reduce((a, x) => a + (x.wanted?.profitMinor ?? 0), 0) } : {}),
    },
    note: out.some((x) => !x.costed) ? "Lines with no listed cost are shown at their price only; the margin covers the costed lines." : undefined,
  };
}
