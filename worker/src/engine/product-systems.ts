// Product systems (docs/decisions/quote-cost.md, piece C2): what ONE main product needs around it, recorded once per main item: a wastage allowance and its companions, each with a rule. EVENT-ONLY (`item.system`, the latest per item stands; no schema change). A product with no system recorded is said so and nothing is assumed; a system may list no companions on purpose (laminate needs underlay and no adhesive; stick-down vinyl needs adhesive and no underlay). Companion quantities round UP to whole units (you buy whole tubs and rolls); wastage is added to the main quantity BEFORE the companions are worked out. The build is a derived read with each line's listed cost from quote-cost.ts.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { costOfLine, isIsoDay, wantedFor, type NoCostReason } from "./quote-cost";
import { itemProfile, type ItemProfile } from "./stock";
import { resolveUnit, unitsOf } from "./units";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const ceilDiv = (n: bigint, d: bigint): bigint => (n + d - 1n) / d;
const MAX_COMPANIONS = 12, MAX_MILLI = 1_000_000_000_000;

export type CompanionRule = { kind: "per_main"; perMainMilli: number } | { kind: "coverage"; coverageMilli: number } | { kind: "per_job"; quantityMilli: number };
export interface CompanionIn { itemId: number; unit?: string; rule: CompanionRule }
export interface SystemInput { itemId: number; wastagePercent?: number; companions: CompanionIn[] }
export interface Companion { itemId: number; unit: string; rule: CompanionRule }
export interface ProductSystem { itemId: number; wastageBp: number; companions: Companion[]; eventId: number }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const wholeIn = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;

export function checkSystemInput(v: unknown): { ok: true; value: SystemInput } | { ok: false; reason: string } {
  if (!isObj(v)) return { ok: false, reason: "the system must be an object" };
  const stray = Object.keys(v).find((k) => !["itemId", "wastagePercent", "companions"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of a product system` };
  if (!wholeIn(v.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId must be a record number" };
  const out: SystemInput = { itemId: v.itemId, companions: [] };
  if (v.wastagePercent !== undefined) { const w = v.wastagePercent; if (typeof w !== "number" || !Number.isFinite(w) || w < 0 || w > 100 || Math.round(w * 100) !== w * 100) return { ok: false, reason: "wastagePercent must be from 0 to 100 with at most 2 decimals" }; out.wastagePercent = w; }
  if (!Array.isArray(v.companions)) return { ok: false, reason: "companions must be a list (an empty list says the product needs nothing around it)" };
  if (v.companions.length > MAX_COMPANIONS) return { ok: false, reason: `a product system lists at most ${MAX_COMPANIONS} companions` };
  const seen = new Set<number>();
  for (const [i, c] of v.companions.entries()) {
    const at = `companions[${i}]`;
    if (!isObj(c)) return { ok: false, reason: `${at} must be an object` };
    const s = Object.keys(c).find((k) => !["itemId", "unit", "rule"].includes(k)); if (s) return { ok: false, reason: `${at}: ${s} is not a field of a companion` };
    if (!wholeIn(c.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: `${at}: itemId must be a record number` };
    if (c.itemId === v.itemId) return { ok: false, reason: `${at}: a product cannot be its own companion` };
    if (seen.has(c.itemId)) return { ok: false, reason: `${at}: item ${c.itemId} is listed twice` }; seen.add(c.itemId);
    if (c.unit !== undefined && (typeof c.unit !== "string" || c.unit.trim() === "" || c.unit.length > 20)) return { ok: false, reason: `${at}: unit must be a unit name of at most 20 characters` };
    if (!isObj(c.rule)) return { ok: false, reason: `${at}: rule must be {kind: "per_main" | "coverage" | "per_job", ...}` };
    const r = c.rule, k = r.kind;
    const only = (keys: string[]) => Object.keys(r).find((x) => !keys.includes(x));
    let rule: CompanionRule;
    if (k === "per_main") { const x = only(["kind", "perMainMilli"]); if (x) return { ok: false, reason: `${at}: ${x} is not a field of a per_main rule` }; if (!wholeIn(r.perMainMilli, 1, MAX_MILLI)) return { ok: false, reason: `${at}: perMainMilli must be a whole number of thousandths, 1 or more` }; rule = { kind: "per_main", perMainMilli: r.perMainMilli }; }
    else if (k === "coverage") { const x = only(["kind", "coverageMilli"]); if (x) return { ok: false, reason: `${at}: ${x} is not a field of a coverage rule` }; if (!wholeIn(r.coverageMilli, 1, MAX_MILLI)) return { ok: false, reason: `${at}: coverageMilli must be a whole number of thousandths, 1 or more` }; rule = { kind: "coverage", coverageMilli: r.coverageMilli }; }
    else if (k === "per_job") { const x = only(["kind", "quantityMilli"]); if (x) return { ok: false, reason: `${at}: ${x} is not a field of a per_job rule` }; if (!wholeIn(r.quantityMilli, 1, MAX_MILLI)) return { ok: false, reason: `${at}: quantityMilli must be a whole number of thousandths, 1 or more` }; rule = { kind: "per_job", quantityMilli: r.quantityMilli }; }
    else return { ok: false, reason: `${at}: the rule must be per_main, coverage or per_job` };
    out.companions.push({ itemId: c.itemId, ...(c.unit !== undefined ? { unit: c.unit.trim() } : {}), rule });
  }
  return { ok: true, value: out };
}

/** Checked against the real items: every item exists and is active, every unit is one of that item's units. Returns the companions with their unit names settled. */
export async function planSystem(env: Env, input: SystemInput): Promise<{ main: ItemProfile; wastageBp: number; companions: Companion[] }> {
  const main = await itemProfile(env, input.itemId);
  if (!main) throw new EngineError("not_found", "There is no such item.");
  if (!main.active) throw new EngineError("invalid_state", `${main.name} is not active, so a system cannot be recorded for it.`);
  const companions: Companion[] = [];
  for (const c of input.companions) {
    const it = await itemProfile(env, c.itemId);
    if (!it) throw new EngineError("not_found", `There is no item ${c.itemId} to list as a companion.`);
    if (!it.active) throw new EngineError("invalid_state", `${it.name} is not active, so it cannot be a companion.`);
    const u = c.unit === undefined ? "stock" : resolveUnit(it, c.unit);
    if (u === null) throw new EngineError("invalid_input", `${it.name} has no unit called ${c.unit} (${unitsOf(it)}).`);
    companions.push({ itemId: it.id, unit: u === "stock" ? it.unit : u.unitName, rule: c.rule });
  }
  return { main, wastageBp: Math.round((input.wastagePercent ?? 0) * 100), companions };
}

const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return isObj(v) ? v : {}; } catch { return {}; } };
const systemOfEvent = (e: { id: number; payload_json: string }): ProductSystem => {
  const p = parse(e.payload_json);
  return { itemId: Number(p.itemId), wastageBp: typeof p.wastageBp === "number" ? p.wastageBp : 0, companions: Array.isArray(p.companions) ? (p.companions as Companion[]) : [], eventId: e.id };
};
/** The system in force for an item: the latest recorded; null when none was ever recorded (which is different from a system with no companions). */
export async function systemOf(env: Env, itemId: number): Promise<ProductSystem | null> {
  const e = (await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'item.system' AND json_extract(payload_json, '$.itemId') = ? ORDER BY id DESC LIMIT 1", itemId))[0];
  return e ? systemOfEvent(e) : null;
}
export async function allSystems(env: Env): Promise<ProductSystem[]> {
  const best = new Map<number, ProductSystem>();
  for (const e of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'item.system' ORDER BY id")) { const s = systemOfEvent(e); best.set(s.itemId, s); }
  return [...best.values()].sort((a, b) => a.itemId - b.itemId);
}
/** A system shown with the names of its items. */
export async function describeSystem(env: Env, s: ProductSystem) {
  const name = async (id: number) => (await itemProfile(env, id))?.name ?? null;
  return { itemId: s.itemId, itemName: await name(s.itemId), wastagePercent: s.wastageBp / 100, companions: await Promise.all(s.companions.map(async (c) => ({ ...c, itemName: await name(c.itemId) }))), recorded: true as const };
}

export interface BuildInput { itemId: number; quantityMilli: number; unit?: string; marginPercent?: number; asOf?: string }
export function checkBuildInput(v: unknown): { ok: true; value: BuildInput } | { ok: false; reason: string } {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["itemId", "quantityMilli", "unit", "marginPercent", "asOf"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!wholeIn(v.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "itemId must be a record number" };
  if (!wholeIn(v.quantityMilli, 1, MAX_MILLI)) return { ok: false, reason: "quantityMilli must be a whole number of thousandths, 1 or more" };
  const out: BuildInput = { itemId: v.itemId, quantityMilli: v.quantityMilli };
  if (v.asOf !== undefined) { if (!isIsoDay(v.asOf)) return { ok: false, reason: "asOf must be a real date (YYYY-MM-DD)" }; out.asOf = v.asOf; }
  if (v.unit !== undefined) { if (typeof v.unit !== "string" || v.unit.trim() === "" || v.unit.length > 20) return { ok: false, reason: "unit must be a unit name of at most 20 characters" }; out.unit = v.unit.trim(); }
  if (v.marginPercent !== undefined) { const m = v.marginPercent; if (typeof m !== "number" || !Number.isFinite(m) || m < 0 || m >= 100 || Math.round(m * 100) !== m * 100) return { ok: false, reason: "marginPercent must be a percent from 0 up to (not including) 100, with at most 2 decimals" }; out.marginPercent = m; }
  return { ok: true, value: out };
}

export interface BuildLine {
  role: "main" | "companion"; itemId: number; itemName: string; unit: string; quantityMilli: number; why?: string; rule?: CompanionRule;
  costed: boolean; costWhy?: string; supplierId?: number; supplierName?: string | null; costMinor?: number; wanted?: { unitPriceMinor: number; netMinor: number; profitMinor: number };
}
const COST_WHY: Record<NoCostReason, string> = { no_item: "no item", item_missing: "the item no longer exists", unit_unknown: "a unit the item does not have", no_preferred_supplier: "the item has no preferred supplier", no_listed_cost: "the preferred supplier has no listed cost for it" };

/** How much of a companion goes with so much of the main product (thousandths of its own unit), rounded UP to whole units: you buy whole tubs and rolls. */
export function companionMilli(rule: CompanionRule, mainStockMilli: bigint): number {
  const raw = rule.kind === "per_main" ? ceilDiv(mainStockMilli * BigInt(rule.perMainMilli), 1000n) : rule.kind === "coverage" ? ceilDiv(mainStockMilli * 1000n, BigInt(rule.coverageMilli)) : BigInt(rule.quantityMilli);
  return Number(ceilDiv(raw, 1000n) * 1000n);
}

/** Everything it takes to do `quantity` of a main product: the main product with its wastage (whole packs when asked for in a pack), then each companion worked out from that and rounded up to whole units, each with its listed cost; and, with a margin, the price that keeps it. */
export async function buildSystem(env: Env, input: BuildInput) {
  const main = await itemProfile(env, input.itemId);
  if (!main) throw new EngineError("not_found", "There is no such item.");
  const mu = input.unit === undefined ? "stock" : resolveUnit(main, input.unit);
  if (mu === null) throw new EngineError("invalid_input", `${main.name} has no unit called ${input.unit} (${unitsOf(main)}).`);
  const sys = await systemOf(env, input.itemId);
  const wastageBp = sys?.wastageBp ?? 0;
  // the main product: asked for in a pack (a box, a roll) it is bought in whole packs; in its own unit (m2) the allowance is added exactly
  let mainQty = Number(ceilDiv(BigInt(input.quantityMilli) * BigInt(10_000 + wastageBp), 10_000n));
  if (mu !== "stock") mainQty = Number(ceilDiv(BigInt(mainQty), 1000n) * 1000n);
  const mainStockMilli = mu === "stock" ? BigInt(mainQty) : ceilDiv(BigInt(mainQty) * BigInt(mu.factorMicro), 1_000_000n);
  const lines: BuildLine[] = [];
  const cache: Parameters<typeof costOfLine>[4] = new Map();
  const perUnit = new Map<number, bigint>();
  const addLine = async (l: Omit<BuildLine, "costed">, itemId: number, unitName: string, qty: number) => {
    const c = await costOfLine(env, itemId, unitName, qty, cache, input.asOf);
    const line: BuildLine = { ...l, costed: c.ok };
    if (c.ok) { line.supplierId = c.supplierId; line.supplierName = c.supplierName; line.costMinor = c.costMinor; perUnit.set(lines.length, c.perLineUnitMilli); } else line.costWhy = COST_WHY[c.reason];
    lines.push(line);
  };
  await addLine({ role: "main", itemId: main.id, itemName: main.name, unit: mu === "stock" ? main.unit : mu.unitName, quantityMilli: mainQty, ...(wastageBp > 0 ? { why: `${input.quantityMilli / 1000} asked for plus ${wastageBp / 100}% wastage` } : {}) }, main.id, mu === "stock" ? main.unit : mu.unitName, mainQty);
  for (const c of sys?.companions ?? []) {
    const it = await itemProfile(env, c.itemId);
    if (!it) { lines.push({ role: "companion", itemId: c.itemId, itemName: `item ${c.itemId}`, unit: c.unit, quantityMilli: 0, rule: c.rule, costed: false, costWhy: "the item no longer exists" }); continue; }
    const qty = companionMilli(c.rule, mainStockMilli);
    await addLine({ role: "companion", itemId: it.id, itemName: it.name, unit: c.unit, quantityMilli: qty, rule: c.rule }, it.id, c.unit, qty);
  }
  if (input.marginPercent !== undefined) for (const [i, l] of lines.entries()) if (l.costed && l.costMinor !== undefined) { const w = wantedFor(perUnit.get(i)!, l.quantityMilli, input.marginPercent); l.wanted = { unitPriceMinor: w.unitPriceMinor, netMinor: w.netMinor, profitMinor: w.netMinor - l.costMinor }; }
  const costed = lines.filter((l) => l.costed), wanted = costed.filter((l) => l.wanted);
  const wNet = wanted.reduce((a, l) => a + (l.wanted?.netMinor ?? 0), 0), wProfit = wanted.reduce((a, l) => a + (l.wanted?.profitMinor ?? 0), 0);
  return {
    measure: "product_system_build", itemId: main.id, itemName: main.name, systemRecorded: sys !== null, wastagePercent: wastageBp / 100, lines,
    totals: { lines: lines.length, costedLines: costed.length, uncostedLines: lines.length - costed.length, costMinor: costed.reduce((a, l) => a + (l.costMinor ?? 0), 0), ...(wanted.length ? { wantedNetMinor: wNet, wantedProfitMinor: wProfit, wantedMarginPercent: wNet > 0 ? Math.round((wProfit * 1000) / wNet) / 10 : null } : {}) },
    ...(sys === null ? { note: `No system is recorded for ${main.name}: only the product itself is listed, and nothing is assumed about what goes with it.` } : lines.some((l) => !l.costed) ? { note: "Lines with no listed cost have no cost and no price here; the totals cover the costed lines." } : {}),
  };
}
