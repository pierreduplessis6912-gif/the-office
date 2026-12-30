// A JOB'S MATERIAL, ALL AT ONCE (docs/decisions/stock-line.md). Pierre, 2026-12-29: "the ordering of stock, the receiving of stock the issuing of stock, all of it feels disjointed". What is kept for a job is loaded in one approval, and what comes back goes on the shelf in one. Each product is still an ordinary issue or return with its own cost; nothing new is worked out here.
//  - Loading takes what is kept for the job first, then free stock, from wherever it lies, the fullest place first. It never takes what is kept for somebody else.
//  - What comes back goes to the place it was taken from, at the cost it went out at, the last taken first. Saying that nothing came back is recorded too, so that it is asked once.
//  - Only whole boxes come back: an opened one is not counted as stock (Pierre, 2026-12-30).
//  - A product tracked by lot or serial number is taken out on its own page: which one it is must be said.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { issueStock, returnStock, type Ctx } from "./facts";
import { todayHere } from "./job-days";
import { jobOrThrow } from "./jobs";
import { partyProfile } from "./parties";
import { assumedFor, boxOf, hasStarted } from "./job-ready";
import { itemProfile, onHand, reservedFor, stockForJob, type ItemProfile } from "./stock";
import { checkDate } from "./quotations";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v), whole = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
export interface MaterialLine { itemId: number; quantityMilli: number }
export interface JobMaterialInput { jobId: number; on: string; lines?: MaterialLine[] }
export function checkJobMaterial(v: unknown): { ok: true; value: JobMaterialInput } | { ok: false; reason: string } {
  const bad = (reason: string) => ({ ok: false as const, reason }); if (!isObj(v)) return bad("the request must be an object");
  const s = Object.keys(v).find((k) => !["jobId", "on", "lines"].includes(k)); if (s) return bad(`${s} is not a field of this request`);
  if (!whole(v.jobId, 1)) return bad("jobId must be a record number"); const out: JobMaterialInput = { jobId: v.jobId, on: todayHere() };
  if (v.on !== undefined) { const d = checkDate(v.on, "on"); if (!d.ok) return d; if (d.value > todayHere()) return bad("That day has not come yet."); out.on = d.value; }
  if (v.lines !== undefined) {
    if (!Array.isArray(v.lines) || v.lines.length > 100) return bad("lines must be a list of at most 100 products"); const lines: MaterialLine[] = [];
    for (const l of v.lines) { if (!isObj(l) || Object.keys(l).some((k) => k !== "itemId" && k !== "quantityMilli") || !whole(l.itemId, 1) || !whole(l.quantityMilli, 0, 1_000_000_000)) return bad("each line must be {itemId, quantityMilli}"); lines.push({ itemId: l.itemId, quantityMilli: l.quantityMilli }); }
    if (new Set(lines.map((l) => l.itemId)).size !== lines.length) return bad("the same product is named twice"); out.lines = lines;
  }
  return { ok: true, value: out };
}
const own = (i: ItemProfile): boolean => i.card.tracksLots || i.card.tracksSerials, q = (milli: number, i: ItemProfile): string => `${milli / 1000} ${i.unit === "m2" ? "m²" : i.unit}`;
const sums = (rows: ReadonlyArray<{ itemId: number; quantityMilli: number }>): Map<number, number> => { const m = new Map<number, number>(); for (const r of rows) m.set(r.itemId, (m.get(r.itemId) ?? 0) + r.quantityMilli); return m; };
/** What is kept for a job, by product; [apart]: what has to be taken out on its own page. */
export async function keptForJob(env: Env, jobId: number): Promise<{ lines: MaterialLine[]; apart: string[] }> {
  const lines: MaterialLine[] = [], apart: string[] = [];
  for (const [itemId, quantityMilli] of sums((await stockForJob(env, jobId, null)).held.map((h) => ({ itemId: h.itemId, quantityMilli: h.remainingMilli })))) { const i = (await itemProfile(env, itemId))!; if (own(i)) apart.push(i.name); else lines.push({ itemId, quantityMilli }); }
  return { lines, apart };
}
async function openJob(env: Env, id: number): Promise<void> { if ((await jobOrThrow(env, id)).cancelled) throw new EngineError("invalid_state", "That job is cancelled."); }

export interface Part { itemId: number; locationId: number; quantityMilli: number }
/** What would be taken, and from where. */
export async function planLoad(env: Env, v: JobMaterialInput): Promise<{ lines: MaterialLine[]; parts: Part[] }> {
  await openJob(env, v.jobId); const kept = await keptForJob(env, v.jobId), lines = v.lines ?? kept.lines, parts: Part[] = [];
  if (!lines.some((l) => l.quantityMilli > 0)) throw new EngineError("invalid_state", kept.apart.length ? `${kept.apart[0]} is tracked by its own number: take it out on its own page.` : v.lines?.length ? "Nothing is left on it to load." : "Nothing is kept for that job, so there is nothing to load.");
  for (const l of lines) {
    if (l.quantityMilli === 0) continue; const i = await itemProfile(env, l.itemId); if (!i) throw new EngineError("not_found", "One of those products is not on the books.");
    if (own(i) || i.card.components.length) throw new EngineError("invalid_input", `${i.name} is taken out on its own page.`);
    const mine = kept.lines.find((k) => k.itemId === l.itemId)?.quantityMilli ?? 0, free = Math.max(0, (await onHand(env, l.itemId)).quantityMilli - await reservedFor(env, l.itemId));
    if (l.quantityMilli > mine + free) throw new EngineError("invalid_state", `There is ${q(mine + free, i)} of ${i.name} for this job, so ${q(l.quantityMilli, i)} cannot be loaded.`);
    const at = []; for (const { id } of await many<{ id: number }>(env, "SELECT DISTINCT location_id AS id FROM eng_stock_move WHERE item_id = ?", l.itemId)) at.push({ id, there: (await onHand(env, l.itemId, id)).quantityMilli });
    let left = l.quantityMilli; for (const p of at.sort((a, b) => b.there - a.there || a.id - b.id)) { const n = Math.min(left, p.there); if (n > 0) { parts.push({ itemId: l.itemId, locationId: p.id, quantityMilli: n }); left -= n; } }
  }
  return { lines, parts };
}
export async function loadJob(tx: Env, v: JobMaterialInput, ctx: Ctx): Promise<{ eventId: number }> {
  let eventId = 0; for (const p of (await planLoad(tx, v)).parts) eventId = (await issueStock(tx, { ...p, issuedOn: v.on, reason: "job", jobId: v.jobId }, ctx)).eventId;
  return { eventId };
}

/** Which issues what came back is taken off, the last first, each back to its own place. */
export async function planBack(env: Env, v: JobMaterialInput): Promise<{ lines: MaterialLine[]; parts: Array<{ issueMoveId: number; quantityMilli: number; locationId: number }> }> {
  await openJob(env, v.jobId); const j = await jobOrThrow(env, v.jobId), out: Array<{ moveId: number; itemId: number; quantityMilli: number }> = [...(await stockForJob(env, v.jobId, null)).issued, ...(!j.completed && hasStarted(j, todayHere()) ? (await assumedFor(env, v.jobId)).map((l) => ({ moveId: 0, ...l })) : [])], lines = v.lines ?? [], parts: Array<{ issueMoveId: number; quantityMilli: number; locationId: number }> = [];
  if (!out.length) throw new EngineError("invalid_state", "No stock is out on that job, so nothing can come back.");
  for (const l of lines) {
    if (l.quantityMilli === 0) continue; const i = await itemProfile(env, l.itemId), mine = out.filter((o) => o.itemId === l.itemId).sort((a, b) => b.moveId - a.moveId), all = mine.reduce((t, o) => t + o.quantityMilli, 0);
    if (!i || !mine.length) throw new EngineError("invalid_state", `${i?.name ?? "That product"} was not taken to that job.`); if (own(i)) throw new EngineError("invalid_input", `${i.name} is tracked by its own number, so it is put back on its own page.`);
    const box = boxOf(i); if (box && l.quantityMilli % box.holdsMilli !== 0) throw new EngineError("invalid_input", `${i.name} goes back by the full ${box.name.toLowerCase()} of ${q(box.holdsMilli, i)}: what was opened is not counted as stock.`);
    if (l.quantityMilli > all) throw new EngineError("invalid_state", `Only ${q(all, i)} of ${i.name} is out on that job, so ${q(l.quantityMilli, i)} cannot come back.`);
    let left = l.quantityMilli; for (const o of mine) { const n = Math.min(left, o.quantityMilli); if (n <= 0) break; if (o.moveId !== 0) parts.push({ issueMoveId: o.moveId, quantityMilli: n, locationId: (await many<{ l: number }>(env, "SELECT location_id AS l FROM eng_stock_move WHERE id = ?", o.moveId))[0].l }); left -= n; }
  }
  return { lines, parts };
}
/** The returns themselves; that it was asked and answered is written by the caller (facts.ts). */
export async function backFromJob(tx: Env, v: JobMaterialInput, ctx: Ctx): Promise<MaterialLine[]> {
  const p = await planBack(tx, v); for (const x of p.parts) await returnStock(tx, { ...x, returnedOn: v.on, note: "back from the job" }, ctx);
  return p.lines.filter((l) => l.quantityMilli > 0);
}
/** The card: each product with how much, and what it leaves. */
export async function materialCard(env: Env, v: JobMaterialInput, back: boolean, day: (iso: string) => string): Promise<Array<{ label: string; value: string; at?: string }>> {
  const f = await jobOrThrow(env, v.jobId), who = (await partyProfile(env, f.partyId))?.name, out: Array<{ label: string; value: string; at?: string }> = [{ label: "Job", value: `${f.description}${who ? ` for ${who}` : ""}` }, { label: "Date", value: day(v.on), at: "on" }], s = await stockForJob(env, v.jobId, null), kept = sums(s.held.map((h) => ({ itemId: h.itemId, quantityMilli: h.remainingMilli }))), gone = sums([...s.issued, ...(back && !f.completed && hasStarted(f, todayHere()) ? await assumedFor(env, v.jobId) : [])]);
  for (const [n, l] of (v.lines ?? []).entries()) { const i = await itemProfile(env, l.itemId); if (!i) continue; const k = kept.get(l.itemId) ?? 0, g = gone.get(l.itemId) ?? 0; out.push({ label: i.name, at: `lines.${n}`, value: back ? `${l.quantityMilli === 0 ? "None" : q(l.quantityMilli, i)} of the ${q(g, i)} that is out` : `${q(l.quantityMilli, i)}${l.quantityMilli > k ? `, of which ${q(l.quantityMilli - k, i)} was not kept for it` : l.quantityMilli < k ? `, and ${q(k - l.quantityMilli, i)} stays behind` : ""}` }); }
  if (back && !(v.lines ?? []).some((l) => l.quantityMilli > 0)) out.push({ label: "Came back", value: "Nothing: all of it was used" });
  return out;
}
/** The card for what was got from a shop close by. */
export async function sourcedCard(env: Env, v: JobMaterialInput, day: (iso: string) => string): Promise<Array<{ label: string; value: string; at?: string }>> {
  const f = await jobOrThrow(env, v.jobId), who = (await partyProfile(env, f.partyId))?.name, out: Array<{ label: string; value: string; at?: string }> = [{ label: "Job", value: `${f.description}${who ? ` for ${who}` : ""}` }, { label: "Date", value: day(v.on), at: "on" }];
  for (const [n, l] of (v.lines ?? []).entries()) { const i = await itemProfile(env, l.itemId); if (i) out.push({ label: i.name, at: `lines.${n}`, value: q(l.quantityMilli, i) }); }
  out.push({ label: "What it cost", value: "Not on this card. Photograph the slip on the job, so that it counts" }); return out;
}
