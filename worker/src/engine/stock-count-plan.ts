// THE DAILY COUNT PLAN (docs/decisions/inventory.md, Increment 6): which items at which locations are worth counting on a day. A READ ONLY: it records nothing and moves nothing; counting itself is the existing stock.count, held for approval. Items are put in value classes from the books (A, B, C), each class has a counting interval, and an item whose last count found a difference comes back sooner. The plan never shows the quantity the books expect: a counter who sees it counts towards it.
import type { Env } from "../types";
import { allLocations, stockReport } from "./stock";

/** Days between counts of an item, by value class. One place to change them. */
export const COUNT_INTERVAL_DAYS = { A: 30, B: 90, C: 180 } as const;
/** An item whose last count found a difference is counted again after this many days, whatever its class. */
export const RECOUNT_DAYS = 14;
export const DEFAULT_PLAN_SIZE = 10, MAX_PLAN_SIZE = 50;
export type ValueClass = "A" | "B" | "C";
export type CountReason = "never_counted" | "recount" | "due";
export interface LastCount { countedOn: string; difference: boolean }
export interface CountPlanRow { itemId: number; sku: string; name: string; unit: string; locationId: number; locationName: string; valueClass: ValueClass; reason: CountReason; lastCountedOn: string | null; daysSinceCount: number | null; overdueDays: number }

const RANK: Record<ValueClass, number> = { A: 0, B: 1, C: 2 };
const dayNumber = (d: string) => Math.floor(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86_400_000);

/** A is the smallest top group of items (by stock value) that makes up 80% of the total, B the next 15%, C the rest; an item with no value is C. Exact integer arithmetic. */
export function valueClasses(values: ReadonlyMap<number, number>): Map<number, ValueClass> {
  const ranked = [...values].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const total = ranked.reduce((s, [, v]) => s + BigInt(v), 0n);
  const out = new Map<number, ValueClass>();
  let before = 0n;
  for (const [id, v] of ranked) {
    out.set(id, before * 100n < total * 80n ? "A" : before * 100n < total * 95n ? "B" : "C");
    before += BigInt(v);
  }
  for (const id of values.keys()) if (!out.has(id)) out.set(id, "C");
  return out;
}

/** Whether one item at one location is due on a day, and why. Null when it is not due. */
export function dueFor(valueClass: ValueClass, last: LastCount | undefined, on: string): { reason: CountReason; overdueDays: number; daysSinceCount: number | null } | null {
  const interval = COUNT_INTERVAL_DAYS[valueClass];
  if (!last) return { reason: "never_counted", overdueDays: interval, daysSinceCount: null };
  const days = dayNumber(on) - dayNumber(last.countedOn);
  if (last.difference && days >= RECOUNT_DAYS) return { reason: "recount", overdueDays: days - RECOUNT_DAYS, daysSinceCount: days };
  if (days >= interval) return { reason: "due", overdueDays: days - interval, daysSinceCount: days };
  return null;
}

/** The latest count of each (item, location): its date and whether it found a difference. A later date wins, and for the same date the later count. */
export async function lastCounts(env: Env): Promise<Map<string, LastCount>> {
  const rows = (await env.OFFICE_DB.prepare("SELECT id, payload_json FROM eng_event WHERE type = 'stock.counted' ORDER BY id").all<{ id: number; payload_json: string }>()).results ?? [];
  const out = new Map<string, LastCount>();
  for (const r of rows) {
    let p: { locationId?: unknown; countedOn?: unknown; lines?: unknown };
    try { p = JSON.parse(r.payload_json); } catch { continue; }
    if (typeof p.locationId !== "number" || typeof p.countedOn !== "string" || !Array.isArray(p.lines)) continue;
    for (const l of p.lines as Array<{ itemId?: unknown; differenceMilli?: unknown }>) {
      if (typeof l.itemId !== "number") continue;
      const key = `${l.itemId}:${p.locationId}`, before = out.get(key);
      if (!before || p.countedOn >= before.countedOn) out.set(key, { countedOn: p.countedOn, difference: l.differenceMilli !== 0 });
    }
  }
  return out;
}

export interface CountPlan { on: string; rows: CountPlanRow[]; dueTotal: number; countedToday: number; size: number }
export async function countPlan(env: Env, f: { on: string; locationId?: number; limit?: number }): Promise<CountPlan> {
  const size = Math.min(Math.max(f.limit ?? DEFAULT_PLAN_SIZE, 1), MAX_PLAN_SIZE);
  const report = await stockReport(env);
  const classes = valueClasses(new Map(report.filter((r) => r.active).map((r) => [r.itemId, r.valueMinor])));
  const last = await lastCounts(env);
  const places = new Map((await allLocations(env)).map((l) => [l.id, l.name]));
  const due: CountPlanRow[] = [];
  let countedToday = 0;
  for (const r of report) {
    if (!r.active) continue;
    for (const loc of r.locations) {
      if (f.locationId !== undefined && loc.locationId !== f.locationId) continue;
      const seen = last.get(`${r.itemId}:${loc.locationId}`);
      if (seen?.countedOn === f.on) countedToday += 1;
      const valueClass = classes.get(r.itemId) ?? "C", d = dueFor(valueClass, seen, f.on);
      if (d) due.push({ itemId: r.itemId, sku: r.sku, name: r.name, unit: r.unit, locationId: loc.locationId, locationName: places.get(loc.locationId) ?? loc.locationName, valueClass, reason: d.reason, lastCountedOn: seen?.countedOn ?? null, daysSinceCount: d.daysSinceCount, overdueDays: d.overdueDays });
    }
  }
  due.sort((a, b) => RANK[a.valueClass] - RANK[b.valueClass] || b.overdueDays - a.overdueDays || a.itemId - b.itemId || a.locationId - b.locationId);
  return { on: f.on, rows: due.slice(0, size), dueTotal: due.length, countedToday, size };
}
