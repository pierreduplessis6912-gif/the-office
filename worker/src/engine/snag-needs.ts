// WHAT A SNAG NEEDS (docs/decisions/snags.md). Pierre, 2026-12-31: "more often than not a snag needs an order of some kind, a trim , a box or whatever".
//  - A snag may name what it takes: products from the list, or a few words for what is not on it. One yes notes the snag and keeps what is free on the shelf for it. The rest is to be ordered (stock-order.ts), or got from a shop close by.
//  - It is kept for the SNAG, never mixed with what the job itself was quoted: a job can be done and invoiced while its snag still waits for a trim. What arrives on a line that was ordered for it is kept for it too.
//  - Where it stands (to order, on the way, here) is worked out from the orders and what is kept; nothing about that is stored.
//  - The yes that says it is put right takes the material out of stock, onto that job, so the job shows what it really cost.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { issueStock, releaseReservation, reserveStock, type Ctx } from "./facts";
import { nextDay, todayHere } from "./job-days";
import { boxOf, type Boxed } from "./job-ready";
import { jobOrThrow, openSnagJobs, type Snag, type SnagNeed } from "./jobs";
import { isEffective } from "./ledger";
import { once } from "./once";
import { allProfiles, partyProfile } from "./parties";
import { orderProgress, orderSummary } from "./purchasing";
import { inStockUnit } from "./quote-order";
import { much } from "./sale-stock";
import { allReservations, itemProfile, onHand, reservedFor, type ItemProfile, type Reservation } from "./stock";

const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
/** An order with no day on it is taken to be late after this many. */
const LATE_DAYS = 7;
export const needKey = (n: SnagNeed): string => (n.itemId !== undefined ? `item:${n.itemId}` : `words:${(n.words ?? "").toLowerCase()}`);
/** What is kept for a snag carries its number, and not the job's: the job's own material is another matter. */
const refOf = (snagId: number): string => `Snag ${snagId}`;
const keptFor = async (env: Env, snagId: number, itemId?: number): Promise<Reservation[]> => (await allReservations(env, itemId === undefined ? {} : { itemId })).filter((r) => r.forRef === refOf(snagId) && r.forJobId === null && r.forDocumentId === null);
const freeOf = async (env: Env, itemId: number): Promise<number> => Math.max(0, (await onHand(env, itemId)).quantityMilli - await reservedFor(env, itemId));
const ownNumber = (i: ItemProfile): boolean => i.card.tracksLots || i.card.tracksSerials || i.card.components.length > 0;

const snagOrders = (env: Env): Promise<Array<{ orderId: number; lineNo: number; snagId: number; jobId: number }>> => once(env, "orders for snags", () => many(env, "SELECT d.id AS orderId, json_extract(l.value, '$.lineNo') AS lineNo, json_extract(l.value, '$.snagId') AS snagId, json_extract(l.value, '$.jobId') AS jobId FROM eng_document d, json_each(d.terms_json, '$.forLines') l WHERE d.kind = 'purchase_order' AND json_extract(l.value, '$.snagId') IS NOT NULL ORDER BY d.id"));
/** The snag a line of an order is for, or null. */
export async function forSnag(env: Env, orderId: number, lineNo: number): Promise<{ snagId: number; jobId: number } | null> { return (await snagOrders(env)).find((x) => x.orderId === orderId && x.lineNo === lineNo) ?? null; }

export interface NeedNow { key: string; itemId: number | null; name: string; unit: string; quantityMilli: number; pack: Boxed; stands: "order" | "local" | "way" | "here"; /** Here, on the way and still to be bought, in its own unit. */ hereMilli: number; wayMilli: number; toBuyMilli: number; orderId: number | null; number: number | null; /** That order holds nothing else: it can be cancelled for this alone. */ alone: boolean; supplierId: number | null; supplier: string | null; expectedOn: string | null; late: boolean; got: boolean }
export interface SnagNow { jobId: number; partyId: number; customer: string; what: string; snagId: number; note: string; on: string; fixOn: string | null; fixBy: number | null; fixer: string | null; needs: NeedNow[]; /** Where all of it stands together: none is a snag that needs nothing. */ stands: "none" | "order" | "way" | "here"; late: boolean }

/** Every open snag with what it needs, the oldest first. */
export const snagsNow = (env: Env, today = todayHere()): Promise<SnagNow[]> => once(env, `snags now ${today}`, () => readSnags(env, today));
async function readSnags(env: Env, today: string): Promise<SnagNow[]> {
  const out: SnagNow[] = [], people = new Map((await allProfiles(env)).map((p) => [p.id, p.name])), free = new Map<number, number>();
  for (const { job, snag } of await openSnagJobs(env)) {
    const needs: NeedNow[] = [];
    for (const n of snag.needs) needs.push(await needNow(env, snag, n, free, today));
    const has = (s: NeedNow["stands"]): boolean => needs.some((n) => n.stands === s);
    out.push({ jobId: job.id, partyId: job.partyId, customer: people.get(job.partyId) ?? `Customer #${job.partyId}`, what: job.description, snagId: snag.id, note: snag.note, on: snag.on, fixOn: snag.fixOn, fixBy: snag.fixBy, fixer: snag.fixBy === null ? null : people.get(snag.fixBy) ?? null, needs, stands: !needs.length ? "none" : has("order") || has("local") ? "order" : has("way") ? "way" : "here", late: needs.some((n) => n.late) });
  }
  return out;
}
async function needNow(env: Env, snag: Snag, n: SnagNeed, free: Map<number, number>, today: string): Promise<NeedNow> {
  const key = needKey(n), got = snag.got.includes(key), i = n.itemId === undefined ? null : await itemProfile(env, n.itemId), base = { key, itemId: i?.id ?? null, name: i?.name ?? n.words ?? "", unit: i?.unit ?? "", quantityMilli: n.quantityMilli, pack: i ? boxOf(i) : null, hereMilli: 0, wayMilli: 0, toBuyMilli: 0, orderId: null as number | null, number: null as number | null, alone: false, supplierId: null as number | null, supplier: null as string | null, expectedOn: null as string | null, late: false, got };
  if (got) return { ...base, stands: "here", hereMilli: n.quantityMilli }; if (!i) return { ...base, stands: "local", toBuyMilli: n.quantityMilli };
  const kept = Math.min(n.quantityMilli, (await keptFor(env, snag.id, i.id)).reduce((t, r) => t + r.remainingMilli, 0)); if (!free.has(i.id)) free.set(i.id, await freeOf(env, i.id));
  const more = Math.min(n.quantityMilli - kept, free.get(i.id)!); free.set(i.id, free.get(i.id)! - more); base.hereMilli = kept + more; let open = n.quantityMilli - base.hereMilli;
  for (const o of await snagOrders(env)) {
    if (open <= 0 || o.snagId !== snag.id || !(await isEffective(env, "document", o.orderId))) continue; const l = (await orderProgress(env, o.orderId)).find((x) => x.lineNo === o.lineNo); if (!l || l.itemId !== i.id || l.remainingMilli <= 0) continue;
    const s = await orderSummary(env, o.orderId); if (!s || s.status === "cancelled" || s.status === "closed") continue; const c = Math.min(open, inStockUnit(i, l.unit, l.remainingMilli)); open -= c; base.wayMilli += c;
    if (base.orderId === null) Object.assign(base, { orderId: o.orderId, number: s.number, alone: (await orderProgress(env, o.orderId)).length === 1, supplierId: s.supplierId, expectedOn: s.expectedOn, supplier: (await partyProfile(env, s.supplierId))?.name ?? null, late: s.expectedOn !== null ? s.expectedOn < today : s.orderedOn < nextDay(today, -LATE_DAYS) });
  }
  return { ...base, toBuyMilli: open, stands: open > 0 ? (n.local ? "local" : "order") : base.wayMilli > 0 ? "way" : "here" };
}

/** Every product it names is one we have, and not one that is only taken out by its own number. */
export async function checkNeedsExist(env: Env, needs: readonly SnagNeed[]): Promise<void> {
  for (const n of needs) if (n.itemId !== undefined) { const i = await itemProfile(env, n.itemId); if (!i || !i.active) throw new EngineError("not_found", "One of those products is not on the books."); if (ownNumber(i)) throw new EngineError("invalid_input", `${i.name} is taken out by its own number, on its own page. Say it in a few words here instead.`); }
}
/** Keeps what is free for what the snag names, and lets go of what it no longer needs. Called inside the write that changed the snag. */
export async function keepWhatIsHere(tx: Env, snagId: number, needs: readonly SnagNeed[], on: string, ctx: Ctx): Promise<void> {
  for (const r of await keptFor(tx, snagId)) { const n = needs.find((x) => x.itemId === r.itemId); if (!n || n.quantityMilli < r.remainingMilli) await releaseReservation(tx, { reservationId: r.id, reason: "The snag needs something else now", releasedOn: on }, ctx); }
  for (const n of needs) { if (n.itemId === undefined) continue; const kept = (await keptFor(tx, snagId, n.itemId)).reduce((t, r) => t + r.remainingMilli, 0), more = Math.min(n.quantityMilli - kept, await freeOf(tx, n.itemId)); if (more > 0) await reserveStock(tx, { itemId: n.itemId, quantityMilli: more, reservedOn: on, forRef: refOf(snagId) }, ctx); }
}
export async function letGo(tx: Env, snagId: number, on: string, why: string, ctx: Ctx): Promise<void> { for (const r of await keptFor(tx, snagId)) await releaseReservation(tx, { reservationId: r.id, reason: why, releasedOn: on }, ctx); }

/** What arrived on a line that was ordered for a snag is kept for it, up to what it still needs. */
export async function keepForSnag(tx: Env, orderId: number, came: ReadonlyArray<{ lineNo: number; itemId: number; quantityMilli: number }>, on: string, ctx: Ctx): Promise<void> {
  for (const c of came) {
    const f = await forSnag(tx, orderId, c.lineNo); if (f === null) continue; const s = (await jobOrThrow(tx, f.jobId)).snags.find((x) => x.id === f.snagId), n = s?.open ? s.needs.find((x) => x.itemId === c.itemId) : undefined; if (!n || s!.got.includes(needKey(n))) continue;
    const more = Math.min(c.quantityMilli, n.quantityMilli - (await keptFor(tx, f.snagId, c.itemId)).reduce((t, r) => t + r.remainingMilli, 0), await freeOf(tx, c.itemId)); if (more > 0) await reserveStock(tx, { itemId: c.itemId, quantityMilli: more, reservedOn: on, forRef: refOf(f.snagId) }, ctx);
  }
}

// ---- put right: the material goes with it ----
export interface Took { itemId: number; quantityMilli: number }
/** What is here for it, as the card first says it. */
export async function hereFor(env: Env, snagId: number): Promise<Took[]> { return ((await snagsNow(env)).find((s) => s.snagId === snagId)?.needs ?? []).filter((n) => n.itemId !== null && !n.got && n.hereMilli > 0).map((n) => ({ itemId: n.itemId!, quantityMilli: n.hereMilli })); }
export async function checkTook(env: Env, snagId: number, material: readonly Took[]): Promise<void> {
  const here = await hereFor(env, snagId);
  for (const m of material) { const h = here.find((x) => x.itemId === m.itemId), i = await itemProfile(env, m.itemId); if (m.quantityMilli > (h?.quantityMilli ?? 0)) throw new EngineError(h ? "invalid_state" : "stale", `There is ${h && i ? much(i, h.quantityMilli) : "none"} of ${i?.name ?? "that product"} here for this snag now. Ask for it again.`); }
}
export async function takeForSnag(tx: Env, jobId: number, snagId: number, material: readonly Took[], on: string, ctx: Ctx): Promise<void> {
  for (const m of material) {
    if (m.quantityMilli <= 0) continue; const kept = (await keptFor(tx, snagId, m.itemId)).reduce((t, r) => t + r.remainingMilli, 0); if (kept < m.quantityMilli) await reserveStock(tx, { itemId: m.itemId, quantityMilli: m.quantityMilli - kept, reservedOn: on, forRef: refOf(snagId) }, ctx);
    let left = m.quantityMilli;
    for (const r of await keptFor(tx, snagId, m.itemId)) {
      let mine = Math.min(left, r.remainingMilli); left -= mine; const at: Array<{ id: number; there: number }> = [];
      for (const { id } of await many<{ id: number }>(tx, "SELECT DISTINCT location_id AS id FROM eng_stock_move WHERE item_id = ?", m.itemId)) at.push({ id, there: (await onHand(tx, m.itemId, id)).quantityMilli });
      for (const p of at.sort((a, b) => b.there - a.there || a.id - b.id)) { const q = Math.min(mine, p.there); if (q <= 0) continue; await issueStock(tx, { itemId: m.itemId, locationId: p.id, quantityMilli: q, issuedOn: on, reason: "job", jobId, reservationId: r.id }, ctx); mine -= q; }
    }
  }
  await letGo(tx, snagId, on, "The snag is put right", ctx);
}

// ---- the cards ----
type Line = { label: string; value: string; at?: string };
const amount = async (env: Env, n: SnagNeed): Promise<{ name: string; words: string; item: ItemProfile | null }> => { const item = n.itemId === undefined ? null : await itemProfile(env, n.itemId); return { name: item?.name ?? n.words ?? "", words: item ? much(item, n.quantityMilli) : n.quantityMilli === 1000 ? "" : `${n.quantityMilli / 1000}`, item }; };
/** Each thing it needs, and what the yes does about it. */
export async function needLines(env: Env, needs: readonly SnagNeed[], snagId: number | null): Promise<Line[]> {
  const out: Line[] = [];
  for (const n of needs) {
    const a = await amount(env, n); if (!a.item) { out.push({ label: a.name, value: [a.words, "to be got locally: it is not on your list"].filter(Boolean).join(", ") }); continue; }
    const kept = snagId === null ? 0 : (await keptFor(env, snagId, a.item.id)).reduce((t, r) => t + r.remainingMilli, 0), here = Math.min(n.quantityMilli, kept + await freeOf(env, a.item.id)), rest = n.quantityMilli - here;
    out.push({ label: a.name, value: `${a.words}, ${rest === 0 ? "kept from your stock" : `${here > 0 ? `${much(a.item, here)} kept from your stock and ` : ""}${here > 0 ? `${much(a.item, rest)} ` : ""}${n.local ? "to be got locally" : "to order"}`}` });
  }
  return out;
}
export async function closeLines(env: Env, snagId: number, material: readonly Took[]): Promise<Line[]> {
  const s = (await snagsNow(env)).find((x) => x.snagId === snagId), out: Line[] = [];
  for (const [n, m] of material.entries()) { const i = await itemProfile(env, m.itemId); if (i) out.push({ label: i.name, value: m.quantityMilli ? `${much(i, m.quantityMilli)} goes to the job from your stock` : "Not used: it stays in stock", at: `material.${n}` }); }
  for (const n of s?.needs ?? []) if (n.stands === "way") out.push({ label: n.name, value: `Still on the way${n.supplier ? ` from ${n.supplier}` : ""}. It will come in as free stock` }); return out;
}
/** One line on where it stands, for lists. */
export function standsSays(s: SnagNow): string {
  const names = (k: readonly NeedNow["stands"][]): string => { const l = s.needs.filter((n) => k.includes(n.stands)).map((n) => n.name); return l.length > 2 ? `${l.slice(0, 2).join(", ")} and ${l.length - 2} more` : l.join(" and "); };
  if (s.stands === "none") return ""; if (s.stands === "here") return "Everything for it is here."; if (s.stands === "way") return `${s.late ? "Late" : "On the way"}: ${names(["way"])}.`;
  return [names(["order"]) ? `To order: ${names(["order"])}.` : "", names(["local"]) ? `Get locally: ${names(["local"])}.` : ""].filter(Boolean).join(" ");
}
