// THE DAY OF THE JOB (docs/decisions/stock-line.md, "Assumed on the day"). Pierre, 2026-12-30, asked whether a person should say that a job is loaded: "assume on the day with reports whats outstanding or to be sourced local"; and whether opened boxes are counted: "no".
//  - From its first day a job is taken to have what is kept for it, and what its quotation needs that lies free on the shelf. That is DERIVED: nobody is asked to say so, and nothing is written. The books follow when a person says that the work is done: that card names the material, and an amount can be put right on it.
//  - What it still lacks is said before the day comes: still on the way, or to be got from a shop close by because it cannot be here in time. "Got it" (job.sourced) records only that somebody has it; what it cost comes with the slip.
import type { Env } from "../types";
import { EngineError } from "./errors";
import type { Ctx } from "./facts";
import { lastDay, nextDay, todayHere } from "./job-days";
import { keptForJob, loadJob, type JobMaterialInput, type MaterialLine } from "./job-material";
import { allJobs, jobOrThrow } from "./jobs";
import { isEffective } from "./ledger";
import { partyProfile } from "./parties";
import { orderProgress, orderSummary } from "./purchasing";
import { quotationSummary } from "./quotations";
import { packOf, soldWhole } from "./quote-draft";
import { forQuotation, inStockUnit, planMaterial, type Material } from "./quote-order";
import { itemProfile, type ItemProfile } from "./stock";

const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
const LATE_DAYS = 7;
export type Boxed = { name: string; holdsMilli: number } | null;
/** What one box or roll holds, when it is only sold whole. */
export const boxOf = (i: ItemProfile): Boxed => { const p = packOf(i); return p && soldWhole(p.name) ? { name: p.name, holdsMilli: Math.round(p.factorMicro / 1000) } : null; };
export const hasStarted = (j: { scheduledOn: string | null }, today: string): boolean => j.scheduledOn !== null && j.scheduledOn <= today;
/** Until when a job is looked ahead to: two days, and always the next working day, so that Friday sees Monday. */
export function aheadTo(today: string): string { let d = nextDay(today); while ([0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())) d = nextDay(d); const two = nextDay(today, 2); return d > two ? d : two; }
/** The next day a shop and a crew are at work. */
function nextWorking(today: string): string { let d = nextDay(today); while ([0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())) d = nextDay(d); return d; }

/** The accepted quotation a job was made from, with what it needs; null when there is none. */
async function materialOf(env: Env, jobId: number): Promise<Material | null> {
  const id = (await many<{ id: number }>(env, "SELECT l.document_id AS id FROM eng_job_link l JOIN eng_document d ON d.id = l.document_id WHERE l.job_id = ? AND d.kind = 'quotation' ORDER BY l.id DESC LIMIT 1", jobId))[0]?.id;
  if (id === undefined || !(await isEffective(env, "document", id)) || (await quotationSummary(env, id))?.status !== "accepted") return null;
  return planMaterial(env, { quotationId: id });
}
/** What a job is taken to have: kept for it, and free on the shelf up to what its quotation needs. What is tracked by its own number is never assumed: which one must be said. */
export async function assumedFor(env: Env, jobId: number): Promise<MaterialLine[]> {
  const out = new Map((await keptForJob(env, jobId)).lines.map((l) => [l.itemId, l.quantityMilli]));
  for (const r of (await materialOf(env, jobId))?.keep ?? []) { const i = (await itemProfile(env, r.itemId))!; if (!i.card.tracksLots && !i.card.tracksSerials) out.set(r.itemId, (out.get(r.itemId) ?? 0) + r.quantityMilli); }
  return [...out].map(([itemId, quantityMilli]) => ({ itemId, quantityMilli }));
}
/** The day it goes in the books: the job's last day, or today when some of it only came after that. */
async function takenOn(env: Env, jobId: number, lines: readonly MaterialLine[]): Promise<string> {
  const today = todayHere(), last = lastDay(await jobOrThrow(env, jobId)); if (last === null || last >= today) return today;
  for (const l of lines) if (((await many<{ d: string | null }>(env, "SELECT MAX(occurred_on) AS d FROM eng_stock_move WHERE item_id = ?", l.itemId))[0]?.d ?? "") > last) return today;
  return last;
}
/** What the card says would be taken still has to be there for it when it is approved. */
export async function checkTaken(env: Env, v: { jobId: number; material?: MaterialLine[] }): Promise<void> {
  if (!v.material?.some((l) => l.quantityMilli > 0)) return; const now = new Set((await assumedFor(env, v.jobId)).map((l) => l.itemId));
  if (v.material.some((l) => l.quantityMilli > 0 && !now.has(l.itemId))) throw new EngineError("stale", "The material for that job changed after this was asked for, so ask for it again.");
}
/** Books what a job was taken to have: when it is marked done, or before something comes back from it. */
export async function takeAssumed(tx: Env, jobId: number, material: MaterialLine[] | undefined, ctx: Ctx): Promise<void> {
  const lines = (material ?? await assumedFor(tx, jobId)).filter((l) => l.quantityMilli > 0); if (lines.length) await loadJob(tx, { jobId, on: await takenOn(tx, jobId, lines), lines }, ctx);
}
/** What came back goes off what the job took, so a job that was only taken to have its material has it booked first. */
export async function bookBeforeBack(tx: Env, jobId: number, ctx: Ctx): Promise<void> { const j = await jobOrThrow(tx, jobId); if (!j.completed && hasStarted(j, todayHere())) await takeAssumed(tx, jobId, undefined, ctx); }

// ---- what is not here ----
export interface ShortLine { itemId: number; name: string; unit: string; quantityMilli: number; pack: Boxed; why: "order" | "way"; supplier: string | null; orderId: number | null; number: number | null; expectedOn: string | null; /** It cannot be here in time from the supplier, or somebody chose it: get it from a shop close by. */ local: boolean; /** Somebody chose it. */ chosen: boolean }
export interface ShortJob { jobId: number; quotationId: number; customer: string; what: string; /** Its first day, or null while it has none. */ from: string | null; started: boolean; /** Within the days that are looked ahead to. */ soon: boolean; lines: ShortLine[] }
/** Whole boxes: nobody sells half of one. */
export const boxed = (n: number, p: Boxed): number => (p ? Math.ceil(n / p.holdsMilli - 0.0005) * p.holdsMilli : n);
async function lacks(env: Env, jobId: number, from: string, today: string): Promise<{ quotationId: number; lines: ShortLine[] } | null> {
  const m = await materialOf(env, jobId); if (!m) return null; const lines: ShortLine[] = [], soon = from <= nextWorking(today);
  for (const r of m.rows) {
    let left = r.neededMilli - r.usedMilli - r.keptMilli - r.keepMilli; if (left <= 0) continue; const i = (await itemProfile(env, r.itemId))!, pack = boxOf(i), base = { itemId: r.itemId, name: r.name, unit: r.unit, pack };
    if (r.comingMilli > 0) for (const o of m.made) for (const l of await orderProgress(env, o.id)) {
      if (left <= 0 || l.itemId !== r.itemId || l.remainingMilli <= 0 || o.status === "cancelled" || o.status === "closed" || (await forQuotation(env, o.id, l.lineNo)) !== m.quotation.id) continue;
      const n = Math.min(left, inStockUnit(i, l.unit, l.remainingMilli)), due = (await orderSummary(env, o.id))?.expectedOn ?? null; left -= n;
      lines.push({ ...base, quantityMilli: boxed(n, pack), why: "way", supplier: (await partyProfile(env, o.supplierId))?.name ?? null, orderId: o.id, number: o.number, expectedOn: due, chosen: r.local, local: r.local || (due === null ? from <= today : due < today || due > from) });
    }
    const buy = Math.min(left, r.toBuyMilli); if (buy > 0) lines.push({ ...base, quantityMilli: boxed(buy, pack), why: "order", supplier: r.buy?.supplier ?? null, orderId: null, number: null, expectedOn: null, chosen: r.local, local: r.local || soon });
  }
  return { quotationId: m.quotation.id, lines };
}
/** Every job that starts soon, or has started, and lacks something its quotation needs. */
export async function shortJobs(env: Env, today: string): Promise<ShortJob[]> {
  const out: ShortJob[] = [], until = aheadTo(today), since = nextDay(today, -LATE_DAYS), picked = new Set((await many<{ j: number }>(env, "SELECT DISTINCT l.job_id AS j FROM eng_event e JOIN eng_job_link l ON l.document_id = json_extract(e.payload_json, '$.quotationId') WHERE e.type = 'material.local'")).map((r) => r.j));   // what somebody chose to get is said however far off the job is
  for (const j of await allJobs(env, { status: "open" }, today)) {
    if (j.markedDone || (j.scheduledOn !== null && lastDay(j)! < since)) continue; const soon = j.scheduledOn !== null && j.scheduledOn <= until; if (!soon && !picked.has(j.id)) continue;
    const s = await lacks(env, j.id, j.scheduledOn ?? "9999-12-31", today), lines = (s?.lines ?? []).filter((l) => soon || l.chosen); if (s && lines.length) out.push({ jobId: j.id, quotationId: s.quotationId, customer: j.partyName, what: j.description, from: j.scheduledOn, started: j.scheduledOn !== null && j.scheduledOn <= today, soon, lines });
  }
  return out.sort((a, b) => (a.from ?? "9999").localeCompare(b.from ?? "9999") || a.jobId - b.jobId);
}

/** What nobody has said anything about: still on an order, or never ordered. */
export async function unaccounted(env: Env, jobId: number): Promise<ShortLine[]> { return (await lacks(env, jobId, (await jobOrThrow(env, jobId)).scheduledOn ?? "9999-12-31", todayHere()))?.lines ?? []; }
/** Work cannot be done with material that never came, so what became of it is said first; otherwise the delivery, the loading and what came back are all passed by (Pierre, 2026-12-30). */
export async function checkAccounted(env: Env, v: { jobId: number; without?: number[] }): Promise<void> {
  const open = (await unaccounted(env, v.jobId)).filter((l) => !v.without?.includes(l.itemId)); if (!open.length) return;
  const say = open.slice(0, 3).map((l) => `${l.name} (${l.why === "way" ? `${l.supplier ?? "the supplier"}${l.number === null ? "" : `, order ${l.number}`}` : "not ordered"})`).join(", "), more = open.length > 3 ? ` and ${open.length - 3} more` : "";
  throw new EngineError("material_open", `Nobody has said that this got to the job: ${say}${more}. Say that it came, that you got it elsewhere, or that the job did without it.`);
}

// ---- got from a shop close by ----
export async function planSourced(env: Env, v: JobMaterialInput): Promise<MaterialLine[]> {
  const j = await jobOrThrow(env, v.jobId); if (j.cancelled) throw new EngineError("invalid_state", "That job is cancelled."); if (j.completed) throw new EngineError("invalid_state", "That job is already marked done.");
  const missing = new Map<number, number>(); for (const l of (await lacks(env, v.jobId, j.scheduledOn ?? "9999-12-31", todayHere()))?.lines ?? []) missing.set(l.itemId, (missing.get(l.itemId) ?? 0) + l.quantityMilli);
  const lines = v.lines ?? [...missing].map(([itemId, quantityMilli]) => ({ itemId, quantityMilli })), odd = lines.find((l) => !missing.has(l.itemId));
  if (odd) throw new EngineError("invalid_state", `${(await itemProfile(env, odd.itemId))?.name ?? "That product"} is not something this job still lacks.`);
  if (!lines.some((l) => l.quantityMilli > 0)) throw new EngineError("invalid_state", "Nothing is missing for that job.");
  return lines;
}

// ---- straight to the customer ----
/** Which lines of an order are for a job that is planned. Suppliers "mostly" do not deliver to the customer, "but there are exceptions" (Pierre, 2026-12-30). */
export async function jobLines(env: Env, orderId: number): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  for (const l of await orderProgress(env, orderId)) { const q = l.itemId === null ? null : await forQuotation(env, orderId, l.lineNo); if (q === null) continue; const j = (await many<{ j: number }>(env, "SELECT job_id AS j FROM eng_job_link WHERE document_id = ?", q))[0]?.j; if (j !== undefined) { const f = await jobOrThrow(env, j); if (!f.cancelled && !f.completed) out.set(l.lineNo, j); } }
  return out;
}
/** What went straight to a job is on it at once: received like any delivery, then taken. */
export async function takeStraight(tx: Env, orderId: number, came: ReadonlyArray<{ lineNo: number; quantityMilli: number }>, on: string, ctx: Ctx): Promise<void> {
  const to = await jobLines(tx, orderId), lines = await orderProgress(tx, orderId), by = new Map<number, Map<number, number>>();
  for (const c of came) { const jobId = to.get(c.lineNo), l = lines.find((x) => x.lineNo === c.lineNo); if (jobId === undefined || !l || l.itemId === null) continue; const m = by.get(jobId) ?? new Map<number, number>(); by.set(jobId, m); m.set(l.itemId, (m.get(l.itemId) ?? 0) + inStockUnit((await itemProfile(tx, l.itemId))!, l.unit, c.quantityMilli)); }
  for (const [jobId, m] of by) await loadJob(tx, { jobId, on, lines: [...m].map(([itemId, quantityMilli]) => ({ itemId, quantityMilli })) }, ctx);
}
