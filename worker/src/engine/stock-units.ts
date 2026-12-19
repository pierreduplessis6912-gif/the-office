// UNITS AT THE DOOR (docs/decisions/inventory-units.md). A stock request may name one of the item's units (`inUnit`) for its quantity (and, where it carries one, its cost per unit). At the proposal this converts the request to the item's stock unit and puts the engine's record of the conversion (`entered`) beside it; at approval the same record is checked against the item as it is NOW, so a factor changed in between makes the proposal stale instead of being approved at a different quantity than the one shown.
import type { Env } from "../types";
import type { CapabilityContract } from "../capability-contract";
import { EngineError } from "./errors";
import { itemProfile } from "./stock";
import { convertCost, convertQuantity, type Entered } from "./units";

/** Where a request keeps its quantity and cost: on the request itself, or on each of its lines. */
export type UnitKeys = { qty: string; cost?: string } | { lines: string; qty: string; cost?: string };
type Rec = Record<string, unknown>;

const milliText = (m: number) => `${Math.floor(m / 1000)}${m % 1000 ? "." + String(m % 1000).padStart(3, "0").replace(/0+$/, "") : ""}`;

async function factorOf(env: Env, itemId: unknown, unit: string): Promise<{ factorMicro: number; unitName: string } | "stock"> {
  const item = typeof itemId === "number" ? await itemProfile(env, itemId) : null;
  if (!item) throw new EngineError("not_found", "There is no such item.");
  const want = unit.toLowerCase();
  if (want === item.unit.toLowerCase() || (item.card.unitCode !== null && want === item.card.unitCode.toLowerCase())) return "stock";
  const hit = item.card.units.find((u) => u.name.toLowerCase() === want || (u.code !== undefined && u.code.toLowerCase() === want && item.card.units.filter((x) => x.code === u.code).length === 1));
  if (!hit) throw new EngineError("invalid_input", `${item.name} has no unit called ${unit}. Its units: ${[item.unit, ...item.card.units.map((u) => u.name)].join(", ")}.`);
  return { factorMicro: hit.factorMicro, unitName: hit.name };
}

async function convertOne(env: Env, holder: Rec, itemId: unknown, keys: { qty: string; cost?: string }, at: string): Promise<Rec> {
  const unit = holder.inUnit;
  if (typeof unit !== "string") return holder;
  const f = await factorOf(env, itemId, unit);
  const { inUnit: _named, ...rest } = holder;
  if (f === "stock") return rest;
  const q = holder[keys.qty] as number;
  const c = convertQuantity(q, f.factorMicro); if (!c.ok) throw new EngineError("invalid_input", `${at}${c.reason}.`);
  const out: Rec = { ...rest, [keys.qty]: c.value.stockMilli };
  const entered: Entered = { unit: f.unitName, quantityMilli: q, factorMicro: f.factorMicro, roundingMicro: c.value.roundingMicro };
  const cost = keys.cost ? holder[keys.cost] : undefined;
  if (keys.cost && typeof cost === "number") { const k = convertCost(cost, f.factorMicro); out[keys.cost] = k.stockCostMinor; entered.unitCostMinor = cost; entered.costRoundingMicro = k.costRoundingMicro; }
  out.entered = entered;
  return out;
}

/** The request with every named unit converted (at the door). */
export async function applyEntered<P extends object>(env: Env, value: P, how: UnitKeys): Promise<P> {
  const v = value as Rec;
  if ("lines" in how) {
    const lines = v[how.lines]; if (!Array.isArray(lines) || !lines.some((l) => (l as Rec).inUnit !== undefined)) return value;
    const out: Rec[] = [];
    for (const [i, l] of (lines as Rec[]).entries()) out.push(await convertOne(env, l, l.itemId, how, `Line ${i + 1}: `));
    return { ...v, [how.lines]: out } as P;
  }
  if (v.inUnit === undefined) return value;
  return (await convertOne(env, v, v.itemId, how, "")) as P;
}

/** Refuses a request whose record of a conversion no longer matches the item (a factor changed, or a record made up by hand). */
export async function verifyEntered(env: Env, value: object, how: UnitKeys): Promise<void> {
  const v = value as Rec;
  const holders: Array<{ at: string; h: Rec }> = "lines" in how ? (Array.isArray(v[how.lines]) ? (v[how.lines] as Rec[]).map((h, i) => ({ at: `Line ${i + 1}: `, h })) : []) : [{ at: "", h: v }];
  for (const { at, h } of holders) {
    const e = h.entered as Entered | undefined;
    if (e === undefined) continue;
    const f = await factorOf(env, h.itemId, e.unit);
    const stale = (why: string) => new EngineError("stale", `${at}${why}, so it needs to be proposed again.`);
    if (f === "stock") throw stale("The record of a unit conversion on this does not match the item");
    const c = convertQuantity(e.quantityMilli, f.factorMicro);
    if (!c.ok || c.value.stockMilli !== h[how.qty] || c.value.roundingMicro !== e.roundingMicro) throw stale(f.factorMicro !== e.factorMicro ? `The size of ${f.unitName} has changed since this was proposed` : `The quantity does not agree with ${milliText(e.quantityMilli)} ${f.unitName}`);
    if (how.cost && e.unitCostMinor !== undefined) { const k = convertCost(e.unitCostMinor, f.factorMicro); if (k.stockCostMinor !== h[how.cost] || k.costRoundingMicro !== e.costRoundingMicro) throw stale("The cost does not agree with the cost entered"); }
  }
}

/** A contract that accepts units: the conversion at the door, the record checked at the door and again at approval, everything else as the contract was. */
export function withUnits<P extends object>(c: CapabilityContract<P>, how: UnitKeys): CapabilityContract<P> {
  return {
    ...c,
    async stamp(env, v) { const w = await applyEntered(env, v, how); return c.stamp ? c.stamp(env, w) : w; },
    async check(env, v) { await verifyEntered(env, v, how); if (c.check) await c.check(env, v); },
  };
}
