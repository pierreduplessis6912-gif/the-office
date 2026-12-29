// ONE SUPPLIER AGAINST ANOTHER, LIKE FOR LIKE (docs/decisions/insight.md). Pierre, 2026-12-29: "compare supplier A to Supplier B on like for like items on margin for the last 2 years". Only products that both have; the same quantities for both, namely what was sold, so a big order from one does not tilt it.
// Stock is held at average cost, so nobody can say whose goods went out on a sale. What CAN be said: what it was sold for, against what each of them charged at the time. The answer says that that is what it is.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { during, rand, sayDay } from "./insight";
import { stockReceipts } from "./measures";
import { allSorts, sortAsks, type Sort } from "./sorts";
import { allProfiles } from "./parties";
import { itemProfile, type ItemProfile } from "./stock";
import { soldLines } from "./story";
import { factorFor, supplierPriceHistory, type SupplierPricePoint } from "./supplier-prices";
import { convertQuantity } from "./units";

interface Paid { on: string; perUnit: number; minor: number; milli: number }
/** What one supplier charged for one product, in cents for one stock unit. */
interface Charged { paid: Paid[]; listed: Array<{ on: string; perUnit: number }> }
type From = "bills" | "list";
const last = <T extends { on: string }>(l: readonly T[], on: string): T | null => l.reduce<T | null>((b, x) => (x.on <= on && (b === null || x.on >= b.on) ? x : b), null);
/** In force on a day: the last goods that came in by then, or the list price of that day when nothing had come in yet. */
function costOn(c: Charged, on: string): { perUnit: number; from: From } | null { const p = last(c.paid, on), l = last(c.listed, on); return p ? { perUnit: p.perUnit, from: "bills" } : l ? { perUnit: l.perUnit, from: "list" } : null; }
/** Over a stretch: what was really paid in it, by quantity; with nothing bought in it, the price in force at its end. */
function costOver(c: Charged, r: { from: string; to: string }): { perUnit: number; from: From } | null {
  const p = c.paid.filter((x) => x.on >= r.from && x.on <= r.to), q = p.reduce((n, x) => n + x.milli, 0); return q > 0 ? { perUnit: (p.reduce((n, x) => n + x.minor, 0) * 1000) / q, from: "bills" } : costOn(c, r.to);
}
/** What one supplier charged for a whole sort: everything bought of it, and on a day with nothing bought the middle of their list prices then. */
function together(l: readonly Charged[]): Charged {
  if (l.length === 1) return l[0]; const days = [...new Set(l.flatMap((c) => c.listed.map((x) => x.on)))].sort();
  return { paid: l.flatMap((c) => c.paid), listed: days.map((on) => { const p = l.flatMap((c) => last(c.listed, on)?.perUnit ?? []).sort((a, b) => a - b); return { on, perUnit: p[Math.floor(p.length / 2)] }; }) };
}
const share = (net: number, cost: number): number => Math.round(((net - cost) * 1000) / net) / 10, monthsOn = (d: string, n: number): string => { const [y, m] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 0)).toISOString().slice(0, 10); };

export interface SupplierQuestion { supplierId: number; otherId: number; from: string; to: string; words?: string }
export async function compareSuppliers(env: Env, q: SupplierQuestion, today: string) {
  if (q.supplierId === q.otherId) throw new EngineError("invalid_input", "That is the same supplier twice. Which other one should it be held against?");
  const profiles = await allProfiles(env), names = [q.supplierId, q.otherId].map((id) => { const p = profiles.find((x) => x.id === id); if (!p) throw new EngineError("not_found", "There is no such supplier."); if (!p.roles.includes("supplier")) throw new EngineError("invalid_state", `${p.name} is not a supplier.`); return p.name; });
  const items = new Map<number, ItemProfile | null>(), item = async (id: number): Promise<ItemProfile | null> => { if (!items.has(id)) items.set(id, await itemProfile(env, id)); return items.get(id)!; };
  const charged: Array<Map<number, Charged>> = [new Map(), new Map()], of = (i: number, id: number): Charged => { const c = charged[i].get(id) ?? { paid: [], listed: [] }; charged[i].set(id, c); return c; };
  for (const r of await stockReceipts(env)) { const i = r.sid === q.supplierId ? 0 : r.sid === q.otherId ? 1 : -1; if (i >= 0 && r.q > 0) of(i, r.item_id).paid.push({ on: r.on, perUnit: (r.v * 1000) / r.q, minor: r.v, milli: r.q }); }
  for (const [i, supplierId] of [q.supplierId, q.otherId].entries()) for (const p of (await supplierPriceHistory(env, { supplierId })) as SupplierPricePoint[]) { if (p.costMinor === null) continue; const it = await item(p.itemId), f = it ? factorFor(it, p.unit) : null; if (f) of(i, p.itemId).listed.push({ on: p.effectiveFrom, perUnit: (p.costMinor * 1_000_000) / f }); }
  // like for like is the same product, or products a person said are the same sort (sorts.ts)
  interface Thing { ids: number[]; name: string; hay: string; sort: Sort | null; charged: [Charged, Charged] }
  const things: Thing[] = [], inSort = new Set<number>();
  for (const s of await allSorts(env)) { const mine = [0, 1].map((i) => s.itemIds.filter((id) => charged[i].has(id))); if (!mine[0].length || !mine[1].length) continue; const ids = [...new Set(mine.flat())]; for (const id of ids) inSort.add(id); things.push({ ids, name: s.name, hay: [s.name, ...await Promise.all(ids.map(async (id) => (await item(id))?.name ?? ""))].join(" "), sort: s, charged: [0, 1].map((i) => together(mine[i].map((id) => charged[i].get(id)!))) as [Charged, Charged] }); }
  for (const id of charged[0].keys()) if (charged[1].has(id) && !inSort.has(id)) { const it = (await item(id))!; things.push({ ids: [id], name: it.name, hay: `${it.name} ${it.sku}`, sort: null, charged: [charged[0].get(id)!, charged[1].get(id)!] }); }
  const sold = new Map<number, { net: number; milli: number }>(), words = (q.words ?? "").toLowerCase().split(/\s+/).filter(Boolean), odd = new Set<string>();
  for (const l of await soldLines(env, q)) {
    if (l.itemId === null || !charged[0].has(l.itemId) && !charged[1].has(l.itemId) || l.quantityMilli <= 0 || l.netMinor <= 0) continue; const it = await item(l.itemId); if (!it) continue;
    let milli: number | null = l.quantityMilli; const f = l.unit === null ? 1_000_000 : factorFor(it, l.unit); if (f === null) milli = null; else if (f !== 1_000_000) { const c = convertQuantity(l.quantityMilli, f); milli = c.ok ? c.value.stockMilli : null; }
    if (milli === null) { odd.add(it.name); continue; } const s = sold.get(l.itemId) ?? { net: 0, milli: 0 }; s.net += l.netMinor; s.milli += milli; sold.set(l.itemId, s);
  }
  const rows: Array<{ ref: { kind: "item"; id: number }; name: string; soldForMinor: number; costMinor: [number, number]; percent: [number, number]; from: [From, From]; better: number | null; byMinor: number; sort?: { id: number; products: [number, number] } }> = [], shown = new Map<number, { t: Thing; milli: number }>(); const unsold: string[] = [], late: string[] = [];
  for (const t of things) {
    const id = t.ids[0], s = t.ids.reduce((n, x) => { const y = sold.get(x); return y ? { net: n.net + y.net, milli: n.milli + y.milli } : n; }, { net: 0, milli: 0 }); if (words.length && !words.every((w) => t.hay.toLowerCase().includes(w))) continue; if (s.milli === 0) { unsold.push(t.name); continue; }
    const c = [0, 1].map((i) => costOver(t.charged[i], q)); if (!c[0] || !c[1]) { late.push(t.name); continue; }
    const cost = c.map((x) => Math.round((x!.perUnit * s.milli) / 1000)) as [number, number], by = Math.abs(cost[0] - cost[1]);
    shown.set(id, { t, milli: s.milli });
    rows.push({ ref: { kind: "item", id }, ...(t.sort ? { sort: { id: t.sort.id, products: [0, 1].map((i) => t.ids.filter((x) => charged[i].has(x)).length) as [number, number] } } : {}), name: t.name, soldForMinor: s.net, costMinor: cost, percent: [share(s.net, cost[0]), share(s.net, cost[1])], from: [c[0].from, c[1].from], better: by === 0 ? null : cost[0] < cost[1] ? 0 : 1, byMinor: by });
  }
  rows.sort((a, b) => b.byMinor - a.byMinor || a.name.localeCompare(b.name));
  const one = [...sold.keys()].filter((id) => !things.some((t) => t.ids.includes(id))).length, notes = ["What each product was sold for, against what each supplier charged for it at the time, on the same quantities: what you sold. It is not whose goods went out on a job, because stock is held at one average cost."];
  for (const r of rows) if (r.sort) notes.push(`${r.name} is held together because you said it is the same sort: ${r.sort.products[0]} from ${names[0]} and ${r.sort.products[1]} from ${names[1]}.`);
  const alike = (await sortAsks(env, today, [q.supplierId, q.otherId])).length; if (alike) notes.push(`${alike === 1 ? "One more thing looks" : `${alike} more things look`} alike between the two, but nobody has said so yet, so ${alike === 1 ? "it is" : "they are"} not in this.`);
  if (rows.some((r) => r.from.includes("list"))) notes.push("Where nothing was bought from one of them, their list price is used.");
  if (one) notes.push(`${one} ${one === 1 ? "product you sold comes" : "products you sold come"} from only one of the two and ${one === 1 ? "is" : "are"} left out.`); if (unsold.length) notes.push(`Both have ${unsold.slice(0, 3).join(", ")}${unsold.length > 3 ? ` and ${unsold.length - 3} more` : ""}, but none was sold in this time.`);
  if (late.length) notes.push(`${late.slice(0, 3).join(", ")}: one of them had no price yet in this time.`); if (odd.size) notes.push(`${[...odd].slice(0, 3).join(", ")}: sold in a unit that cannot be turned into the stock unit.`);
  const suppliers = names.map((name, i) => ({ ref: { kind: "party" as const, id: [q.supplierId, q.otherId][i] }, name })), base = { question: { ...q }, suppliers, rowCount: rows.length, alike, notes, measure: "insight_suppliers" };
  if (rows.length === 0) return { ...base, says: `There is no product${q.words ? ` like ${q.words}` : ""} that both ${names[0]} and ${names[1]} charge for and that you sold ${during(q, today)}, so there is nothing to compare like for like.${alike ? ` ${alike === 1 ? "One thing looks" : `${alike} things look`} alike under other names: say whether they are the same sort, and I can.` : ""}`, soldForMinor: 0, percent: null, better: null, byMinor: 0, now: null, turned: null, rows: [], over: [] };
  const net = rows.reduce((n, r) => n + r.soldForMinor, 0), cost = [0, 1].map((i) => rows.reduce((n, r) => n + r.costMinor[i], 0)), percent = cost.map((c) => share(net, c)), better = cost[0] === cost[1] ? null : cost[0] < cost[1] ? 0 : 1;
  // the same basket at what each charged on a day: where it stands now, and how it got there
  const onDay = (d: string): [number, number] | null => { const c: [number, number] = [0, 0]; for (const r of rows) for (const i of [0, 1]) { const x = costOn(shown.get(r.ref.id)!.t.charged[i], d); if (!x) return null; c[i] += (x.perUnit * shown.get(r.ref.id)!.milli) / 1000; } return [share(net, c[0]), share(net, c[1])]; };
  const over: Array<{ on: string; percent: [number, number] }> = []; for (let d = monthsOn(q.from, 3); ; d = monthsOn(d, 4)) { const at = d < q.to ? d : q.to, p = onDay(at); if (p) over.push({ on: at, percent: p }); if (d >= q.to) break; }
  const now = onDay(q.to), nowBetter = now && now[0] !== now[1] ? (now[0] > now[1] ? 0 : 1) : null; let turned: { better: number; since: string } | null = null;
  if (better !== null && nowBetter !== null && nowBetter !== better) { let since = q.to; for (const o of [...over].reverse()) { if ((o.percent[nowBetter] ?? 0) <= o.percent[better]) break; since = o.on; } turned = { better: nowBetter, since }; }
  const c = (n: number): string => `${Math.round(n)}c`, n = rows.length, kinds = rows.some((r) => r.sort) ? "things" : "products", says = [better === null ? `${names[0]} and ${names[1]} leave you the same, ${c(percent[0])} of every rand.` : `${names[better]} leaves you ${c(percent[better])} of every rand, ${names[1 - better]} ${c(percent[1 - better])}.`];
  says.push(`That is on the ${n === 1 ? `one ${rows[0].sort ? "sort" : "product"} (${rows[0].name})` : `${n} ${kinds}`} you can get from both and sold ${during(q, today)}${better === null ? "." : `: ${rand(Math.abs(cost[0] - cost[1]))} on what you sold.`}`);
  if (turned && now) says.push(`But not any more: by ${sayDay(turned.since)} it had turned, and at today's prices ${names[turned.better]} leaves you ${c(now[turned.better])} and ${names[1 - turned.better]} ${c(now[1 - turned.better])}.`);
  return { ...base, says: says.join(" "), soldForMinor: net, percent, better, byMinor: Math.abs(cost[0] - cost[1]), now, turned, rows: rows.slice(0, 20), over };
}
