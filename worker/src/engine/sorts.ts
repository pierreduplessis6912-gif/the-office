// THE SAME SORT OF THING (docs/decisions/same-sort.md). Pierre, 2026-12-29: "compare supplier A to Supplier B on like for like items". Two suppliers never call a thing by one name, so a person says once that Umvoti's 0.3 mm click vinyl and Berg River's are the same sort, and it is remembered: a name and the products in it.
// Two events, no table: `item.sort` (the latest per sort stands; `off` ends it) and `item.sort_no` (a pair that was asked and is not the same: never asked again). A product is in one sort at most. The Office only ever ASKS (ranges.ts); nothing counts as the same until a person said so. It says nothing about stock, prices or what is quoted: those stay per product.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { stockReceipts } from "./measures";
import { allProfiles } from "./parties";
import { alike, rangesOf, sizesDiffer, tokensOf, type Alike, type Offer, type Range } from "./ranges";
import { allItems, itemProfile, type ItemProfile } from "./stock";
import { soldLines } from "./story";
import { CHEAPER_MARGIN_PERCENT, factorFor, inForce, supplierPriceHistory } from "./supplier-prices";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v), whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
export const MOST_IN_SORT = 400;

// ---- what is remembered ----
export interface Sort { id: number; name: string; unit: string; itemIds: number[] }
export interface SortInput { sortId?: number; name?: string; itemIds?: number[]; off?: true }
export interface NotAlike { a: number[]; b: number[] }
const idList = (v: unknown, least: number): number[] | null => (Array.isArray(v) && v.length >= least && v.length <= MOST_IN_SORT && v.every(whole) && new Set(v).size === v.length ? (v as number[]) : null);
export function checkSortInput(v: unknown): { ok: true; value: SortInput } | { ok: false; reason: string } {
  const bad = (reason: string) => ({ ok: false as const, reason }); if (!isObj(v)) return bad("the request must be an object");
  const s = Object.keys(v).find((k) => !["sortId", "name", "itemIds", "off"].includes(k)); if (s) return bad(`${s} is not a field of this request`);
  if (v.sortId !== undefined && !whole(v.sortId)) return bad("sortId must be a record number");
  if (v.off !== undefined) return v.off === true && whole(v.sortId) && v.name === undefined && v.itemIds === undefined ? { ok: true, value: { sortId: v.sortId, off: true } } : bad("off is true, with the sort it ends and nothing else");
  if (typeof v.name !== "string" || !v.name.trim() || v.name.trim().length > 80) return bad("Give the sort a name of 1 to 80 characters.");
  const ids = idList(v.itemIds, 2); if (!ids) return bad(`itemIds must be 2 to ${MOST_IN_SORT} different products`);
  return { ok: true, value: { ...(v.sortId !== undefined ? { sortId: v.sortId as number } : {}), name: v.name.trim().replace(/\s+/g, " "), itemIds: ids } };
}
export function checkNotAlike(v: unknown): { ok: true; value: NotAlike } | { ok: false; reason: string } {
  const a = isObj(v) ? idList(v.a, 1) : null, b = isObj(v) ? idList(v.b, 1) : null, stray = isObj(v) && Object.keys(v).some((k) => k !== "a" && k !== "b");
  return !a || !b || stray || a.some((x) => b.includes(x)) ? { ok: false, reason: "a and b must be two lists of products with nothing in both" } : { ok: true, value: { a, b } };
}
const events = async (env: Env, type: string): Promise<Array<{ id: number; p: Record<string, unknown> }>> => (await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = ? ORDER BY id", type)).map((e) => { let p: unknown; try { p = JSON.parse(e.payload_json); } catch { p = {}; } return { id: e.id, p: isObj(p) ? p : {} }; });
export async function allSorts(env: Env): Promise<Sort[]> {
  const out = new Map<number, Sort>();
  for (const { id, p } of await events(env, "item.sort")) { const k = whole(p.sortId) ? p.sortId : id; if (p.off === true) out.delete(k); else out.set(k, { id: k, name: String(p.name ?? ""), unit: String(p.unit ?? ""), itemIds: Array.isArray(p.itemIds) ? p.itemIds.filter(whole) : [] }); }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const MEASURED = new Set(["m2", "m", "litre", "kg"]);
/** Checked against the books: real products in one unit, none of them in another sort, and nothing counted by the piece whose pieces are not the same size. */
export async function planSort(env: Env, v: SortInput): Promise<{ was: Sort | null; name: string; unit: string; items: ItemProfile[] }> {
  const sorts = await allSorts(env), was = v.sortId === undefined ? null : sorts.find((s) => s.id === v.sortId) ?? null; if (v.sortId !== undefined && !was) throw new EngineError("not_found", "There is no such sort any more.");
  if (v.off) return { was, name: was!.name, unit: was!.unit, items: [] };
  const items: ItemProfile[] = []; for (const id of v.itemIds!) { const it = await itemProfile(env, id); if (!it) throw new EngineError("not_found", "One of those products is not on the books."); items.push(it); }
  const unit = items[0].unit, odd = items.find((i) => i.unit !== unit); if (odd) throw new EngineError("invalid_state", `${items[0].name} is kept in ${unit} and ${odd.name} in ${odd.unit}, so their prices cannot be held against each other.`);
  for (const s of sorts) if (s.id !== was?.id) { const both = items.find((i) => s.itemIds.includes(i.id)); if (both) throw new EngineError("duplicate", `${both.name} is already in "${s.name}". Add to that one, or take it out there first.`); if (s.name.toLowerCase() === v.name!.toLowerCase()) throw new EngineError("duplicate", `There is already a sort called "${s.name}". Give this one another name.`); }
  if (!MEASURED.has(unit)) { const size = (i: ItemProfile) => tokensOf(i.name).flatMap((t) => (t.size && ["l", "ml", "kg", "g", "m"].includes(t.size.u) ? [t.size] : [])), first = items.find((i) => size(i).length), other = first && items.find((i) => sizesDiffer(size(first), size(i))); if (first && other) throw new EngineError("invalid_state", `${first.name} and ${other.name} are not the same size, so a price for one ${unit} says nothing about the other.`); }
  return { was, name: v.name!, unit, items };
}

// ---- who sells what, and for how much ----
/** Every product of every supplier with what one stock unit costs today (or on [asOf]): their list price in force, or what the last delivery came to when they gave no list. */
export async function offersOf(env: Env, asOf?: string): Promise<Offer[]> {
  const items = new Map((await allItems(env)).filter((i) => i.active).map((i) => [i.id, i])), out = new Map<string, Offer>();
  for (const r of await stockReceipts(env)) { const it = items.get(r.item_id); if (it && r.sid !== null && r.q > 0 && (asOf === undefined || r.on <= asOf)) out.set(`${r.sid}|${it.id}`, { itemId: it.id, name: it.name, unit: it.unit, supplierId: r.sid, costMinor: (r.v * 1000) / r.q }); }
  const best = new Map<string, Offer>();
  for (const p of inForce(await supplierPriceHistory(env, {}), asOf)) { const it = items.get(p.itemId), f = it && p.costMinor ? factorFor(it, p.unit) : null; if (!it || !f) continue; const k = `${p.supplierId}|${it.id}`, c = (p.costMinor! * 1_000_000) / f, b = best.get(k); if (!b || c < b.costMinor) best.set(k, { itemId: it.id, name: it.name, unit: it.unit, supplierId: p.supplierId, costMinor: c }); }
  for (const [k, o] of best) out.set(k, o);
  return [...out.values()].filter((o) => o.costMinor > 0);
}

export interface Side { supplierId: number; supplier: string; label: string; items: Array<{ id: number; name: string }>; fromMinor: number; toMinor: number }
export interface Ask { name: string; unit: string; sides: [Side, Side]; /** The sort one side is in already: a yes adds the other to it. */ into: { id: number; name: string } | null; itemIds: number[]; sizeUnsaid: boolean; /** What was sold and bought of them in two years, so that what matters is asked first. */ worthMinor: number }
/** What to ask: ranges of two suppliers that look alike, are not in a sort together, and were not said to be different. */
export async function sortAsks(env: Env, today: string, between?: readonly [number, number]): Promise<Ask[]> {
  const offers = await offersOf(env), sorts = await allSorts(env), of = new Map(sorts.flatMap((s) => s.itemIds.map((i) => [i, s] as const))), names = new Map((await allProfiles(env)).map((p) => [p.id, p.name]));
  const no = (await events(env, "item.sort_no")).map((e) => ({ a: new Set(Array.isArray(e.p.a) ? (e.p.a as number[]) : []), b: new Set(Array.isArray(e.p.b) ? (e.p.b as number[]) : []) })), most = (r: Range, s: ReadonlySet<number>): boolean => r.offers.filter((o) => s.has(o.itemId)).length * 2 > r.offers.length;
  const from = `${Number(today.slice(0, 4)) - 2}${today.slice(4)}`.replace("-02-29", "-02-28"), worth = new Map<number, number>(), add = (i: number, n: number): void => { worth.set(i, (worth.get(i) ?? 0) + n); };
  const inOf = (r: Range): Sort | null => { const s = of.get(r.offers[0].itemId); return s && r.offers.every((o) => of.get(o.itemId) === s) ? s : null; }, mixed = (r: Range): boolean => !inOf(r) && r.offers.some((o) => of.has(o.itemId));
  const found: Alike[] = alike(rangesOf(offers), between ? new Set(between) : undefined).filter(({ a, b }) => {
    const x = inOf(a), y = inOf(b); if ((x && y) || mixed(a) || mixed(b)) return false;   // together already, or in two sorts a person made: theirs to change
    if (a.offers.some((o) => b.offers.some((p) => p.itemId === o.itemId))) return false;   // one product both of them list needs no telling
    return !no.some((n) => (most(a, n.a) && most(b, n.b)) || (most(a, n.b) && most(b, n.a)));
  });
  if (!found.length) return [];
  for (const l of await soldLines(env, { from, to: today })) if (l.itemId !== null && l.netMinor > 0) add(l.itemId, l.netMinor); for (const r of await stockReceipts(env)) if (r.on >= from) add(r.item_id, r.v);
  const side = (r: Range): Side => { const c = r.offers.map((o) => Math.round(o.costMinor)); return { supplierId: r.supplierId, supplier: names.get(r.supplierId) ?? `Supplier ${r.supplierId}`, label: r.label, items: r.offers.map((o) => ({ id: o.itemId, name: o.name })), fromMinor: Math.min(...c), toMinor: Math.max(...c) }; };
  const taken = new Set(sorts.map((s) => s.name.toLowerCase())), asks = found.map((f): Ask & { score: number } => {
    const into = inOf(f.a) ?? inOf(f.b), ids = [...new Set([...(into?.itemIds ?? []), ...f.a.offers, ...f.b.offers].map((x) => (typeof x === "number" ? x : x.itemId)))], base = f.name || f.a.label;
    return { name: into?.name ?? (taken.has(base.toLowerCase()) ? f.a.label : base).slice(0, 80), unit: f.a.unit, sides: [side(f.a), side(f.b)], into: into ? { id: into.id, name: into.name } : null, itemIds: ids, sizeUnsaid: f.sizeUnsaid, worthMinor: [...f.a.offers, ...f.b.offers].reduce((n, o) => n + (worth.get(o.itemId) ?? 0), 0), score: f.score };
  }).filter((x) => x.itemIds.length <= MOST_IN_SORT);
  // the closest match of either range first, then what most money goes through: the herringbone at R389 waits behind the plain click at R319
  const top = new Map<string, number>(), key = (s: Side): string => `${s.supplierId}|${s.items[0].id}`; for (const x of asks) for (const s of x.sides) top.set(key(s), Math.max(top.get(key(s)) ?? -9, x.score)); const first = (x: Ask & { score: number }): number => (x.sides.every((s) => top.get(key(s)) === x.score) ? 1 : 0);
  return asks.sort((p, q) => first(q) - first(p) || q.worthMinor - p.worthMinor || q.score - p.score).map(({ score: _s, ...x }) => x);
}

/** Another supplier's product of the same sort that costs less by enough to mention: the one whose name is nearest (the same colour, if they have it). It is said, never chosen. */
export interface Cheaper { itemId: number; name: string; supplierId: number; supplier: string; percent: number; sort: string }
export async function cheaperAlike(env: Env, itemId: number, supplierId: number, costMinor: number): Promise<Cheaper | null> {
  const sort = (await allSorts(env)).find((s) => s.itemIds.includes(itemId)); if (!sort || costMinor <= 0) return null;
  const mine = new Set(tokensOf((await itemProfile(env, itemId))?.name ?? "").map((t) => t.word)), near = (n: string): number => tokensOf(n).filter((t) => mine.has(t.word)).length;
  const l = (await offersOf(env)).filter((o) => o.itemId !== itemId && o.supplierId !== supplierId && sort.itemIds.includes(o.itemId) && o.costMinor <= costMinor * (1 - CHEAPER_MARGIN_PERCENT / 100)).sort((a, b) => near(b.name) - near(a.name) || a.costMinor - b.costMinor)[0]; if (!l) return null;
  return { itemId: l.itemId, name: l.name, supplierId: l.supplierId, supplier: (await allProfiles(env)).find((p) => p.id === l.supplierId)?.name ?? "", percent: Math.round(((costMinor - l.costMinor) * 100) / costMinor), sort: sort.name };
}
