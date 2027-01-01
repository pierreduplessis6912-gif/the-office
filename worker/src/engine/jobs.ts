// JOBS (docs/decisions/jobs-and-scheduling.md, J1): work for a customer, and the calendar. RULES and READS live here; the INSERTS live in facts.ts (the one write path).
// A job is a row in eng_job (who it is for) made by one job.created event. Its description, site, reference, date and person assigned start in that event; the date and the person can be changed by later
// job.scheduled and job.assigned events, and a job.cancelled event closes it. Nothing is ever edited: the current state is DERIVED by folding the events in order, so a job's history is its provenance.
// Decision 50 (the same work said twice makes no new job): an open job for the same customer with the same description is refused. A completion certificate is never required (J3 derives "done").
import type { Env } from "../types";
import { EngineError } from "./errors";
import { jobDocuments, sharesOf, verifyShares } from "./job-shares";
import { allProfiles, partyProfile } from "./parties";
import { daysTrouble, endFor, lastDay, workDays, todayHere } from "./job-days";
import { mapPin } from "./map-pin";
import { once, rowsOf } from "./once";
import { allQuotations, checkDate, quotationSummary } from "./quotations";
import { allocatedToDocument, documentTotals, isEffective } from "./ledger";

const one = <T>(env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).first<T>();
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

export interface JobInput { partyId: number; description: string; siteAddress?: string; /** The exact spot (map-pin.ts). */ mapPin?: string; scheduledOn?: string; /** Its last day, when it takes more than one (job-days.ts). */ endsOn?: string; weekends?: true; assigneeId?: number; reference?: string; /** The accepted quotation this job is the work of: it and the invoices made from it are tied to the job in the same step. */ quotationId?: number }
export const JOB_EVENTS = ["job.created", "job.scheduled", "job.assigned", "job.cancelled", "job.linked", "job.completed", "job.snag_raised", "job.snag_changed", "job.snag_closed", "job.time_logged", "job.time_voided", "job.placed"] as const;

const text = (v: unknown, label: string, max: number): Checked<string> => {
  if (typeof v !== "string" || !v.trim()) return { ok: false, reason: `${label} must be text` };
  const t = v.trim().replace(/\s+/g, " ");
  return t.length > max ? { ok: false, reason: `${label} must be at most ${max} characters` } : { ok: true, value: t };
};

/** The last day and the weekends as somebody said them. The same day twice is a job of one day. */
function endOf(v: Record<string, unknown>, from: string | undefined): Checked<{ endsOn: string | null; weekends: boolean }> {
  if (v.weekends !== undefined && typeof v.weekends !== "boolean") return { ok: false, reason: "weekends must be true or false" };
  if (v.endsOn === undefined || v.endsOn === null) return { ok: true, value: { endsOn: null, weekends: false } };
  const d = checkDate(v.endsOn, "endsOn"); if (!d.ok) return d;
  const why = daysTrouble(from, d.value); if (why) return { ok: false, reason: why };
  return { ok: true, value: d.value === from ? { endsOn: null, weekends: false } : { endsOn: d.value, weekends: v.weekends === true } };
}

export function checkJobInput(v: unknown): Checked<JobInput> {
  if (!isObj(v)) return { ok: false, reason: "the job must be an object" };
  const stray = Object.keys(v).find((k) => !["partyId", "description", "siteAddress", "scheduledOn", "endsOn", "weekends", "assigneeId", "reference", "quotationId", "mapPin"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of a job` };
  if (!whole(v.partyId)) return { ok: false, reason: "partyId must be a record number" };
  const d = text(v.description, "description", 200); if (!d.ok) return d;
  const out: JobInput = { partyId: v.partyId, description: d.value };
  if (v.siteAddress !== undefined) { const s = text(v.siteAddress, "siteAddress", 300); if (!s.ok) return s; out.siteAddress = s.value; }
  if (v.mapPin !== undefined) { const p = typeof v.mapPin === "string" ? mapPin(v.mapPin) : null; if (!p) return { ok: false, reason: "mapPin must be a spot on the map, like -28.783112,32.037654" }; out.mapPin = p; }
  if (v.reference !== undefined) { const r = text(v.reference, "reference", 60); if (!r.ok) return r; out.reference = r.value; }
  if (v.scheduledOn !== undefined) { const s = checkDate(v.scheduledOn, "scheduledOn"); if (!s.ok) return s; out.scheduledOn = s.value; }
  const e = endOf(v, out.scheduledOn); if (!e.ok) return e; if (e.value.endsOn) out.endsOn = e.value.endsOn; if (e.value.weekends) out.weekends = true;
  if (v.assigneeId !== undefined) { if (!whole(v.assigneeId)) return { ok: false, reason: "assigneeId must be a record number" }; out.assigneeId = v.assigneeId; }
  if (v.quotationId !== undefined) { if (!whole(v.quotationId)) return { ok: false, reason: "quotationId must be a record number" }; out.quotationId = v.quotationId; }
  return { ok: true, value: out };
}

export interface ScheduleInput { jobId: number; scheduledOn: string | null; /** Left out: it keeps as many days as it had. Null: one day. */ endsOn?: string | null; weekends?: boolean; /** Said together with the days: who does it (null: nobody yet). */ assigneeId?: number | null }
export function checkScheduleInput(v: unknown): Checked<ScheduleInput> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["jobId", "scheduledOn", "endsOn", "weekends", "assigneeId"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" };
  if (v.assigneeId !== undefined && v.assigneeId !== null && !whole(v.assigneeId)) return { ok: false, reason: "assigneeId must be a record number" }; const who = v.assigneeId === undefined ? {} : { assigneeId: v.assigneeId as number | null };
  if (v.scheduledOn === null) return v.endsOn === undefined || v.endsOn === null ? { ok: true, value: { jobId: v.jobId, scheduledOn: null, ...who } } : { ok: false, reason: "say the first day too" };
  const d = checkDate(v.scheduledOn, "scheduledOn"); if (!d.ok) return d;
  const e = endOf(v, d.value); if (!e.ok) return e;
  return { ok: true, value: { jobId: v.jobId, scheduledOn: d.value, ...(v.endsOn !== undefined ? { endsOn: e.value.endsOn, weekends: e.value.weekends } : {}), ...who } };
}

export function checkAssignInput(v: unknown): Checked<{ jobId: number; assigneeId: number | null }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["jobId", "assigneeId"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" };
  if (v.assigneeId === null) return { ok: true, value: { jobId: v.jobId, assigneeId: null } };
  if (!whole(v.assigneeId)) return { ok: false, reason: "assigneeId must be a record number, or null to take the person off" };
  return { ok: true, value: { jobId: v.jobId, assigneeId: v.assigneeId } };
}

export function checkCancelInput(v: unknown): Checked<{ jobId: number; reason: string }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["jobId", "reason"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" };
  const r = text(v.reason, "reason", 200); if (!r.ok) return { ok: false, reason: "a job needs a reason to be cancelled" };
  return { ok: true, value: { jobId: v.jobId, reason: r.value } };
}

// ---- the state of a job, derived ------------------------------------------------------------------------------------------------------------------------------------------------------------------------
/** [theirs]: the job has no place of its own, so it is the customer's. */
export interface Place { address: string | null; pin: string | null; theirs: boolean }
export interface JobView {
  id: number; partyId: number; partyName: string; description: string; siteAddress: string | null; mapPin: string | null; place: Place | null; reference: string | null;
  scheduledOn: string | null; endsOn: string | null; weekends: boolean; /** Every day somebody works on it. */ days: string[]; assigneeId: number | null; assigneeName: string | null; status: "open" | "done" | "cancelled"; cancelledReason: string | null; overdue: boolean;
  money: JobMoney; snags: Snag[]; openSnags: number; markedDone: boolean;
}
// A snag is a small note on a job (a scratch near the door) that stays open until it is closed. Its number is the number of the event that raised it. An open snag stops a job showing as done.
/** Time worked on a job: minutes at an hourly rate, so the cost is whole cents worked out the same way everywhere. A voided entry stays on record but stops counting. */
export interface TimeEntry { id: number; workedOn: string; minutes: number; rateMinor: number; costMinor: number; workerId: number | null; note: string | null; voided: boolean }
export const timeCostMinor = (minutes: number, rateMinor: number): number => Math.round((minutes * rateMinor) / 60);
/** What a snag needs (snag-needs.ts): a product, in its own unit, or a few words for what is not on the list; [local]: got from a shop close by instead of ordered. */
export interface SnagNeed { itemId?: number; words?: string; quantityMilli: number; local?: true }
export interface Snag { id: number; note: string; open: boolean; /** The day it was noted. */ on: string; needs: SnagNeed[]; /** What somebody has already, by needKey. */ got: string[]; /** The day somebody goes to fix it, and who. */ fixOn: string | null; fixBy: number | null; /** The day it was put right. */ fixedOn: string | null }
// What the money tied to a job adds up to, DERIVED from its links: the quotation that stands (not superseded, not reversed), the invoices still in force, what has been allocated to those invoices (payments received),
// and the expenses still in force. Gross figures (VAT included) throughout, as the documents show them. leftOverMinor is paid less spent: what has actually come in less what has actually gone out for the job.
export interface JobMoney { quotedMinor: number; invoicedMinor: number; paidMinor: number; spentMinor: number; leftOverMinor: number; linked: number; /** Paid or not, payment says nothing about the work: the only invoices on it were made from the quotation before the work (a deposit, or all of it at once), or its quotation needs material and none was ever booked to the job, so somebody still has to say that the work is done. */ aheadOfWork?: true }
interface Folded { id: number; partyId: number; description: string; siteAddress: string | null; mapPin: string | null; reference: string | null; scheduledOn: string | null; endsOn: string | null; weekends: boolean; assigneeId: number | null; cancelled: boolean; reason: string | null; completed: boolean; snags: Snag[]; time: TimeEntry[] }

async function foldAll(env: Env): Promise<Folded[]> { return [...(await once(env, "jobs", () => foldJobs(env)))]; }
async function foldJobs(env: Env): Promise<Folded[]> {
  const jobs = await many<{ id: number; party_id: number; event_id: number }>(env, "SELECT id, party_id, event_id FROM eng_job ORDER BY id");
  if (jobs.length === 0) return [];
  const byCreate = new Map<number, Folded>();
  const byId = new Map<number, Folded>(), days = (f: Folded, p: Record<string, unknown>) => { f.scheduledOn = typeof p.scheduledOn === "string" ? p.scheduledOn : null; f.endsOn = f.scheduledOn !== null && typeof p.endsOn === "string" ? p.endsOn : null; f.weekends = f.endsOn !== null && p.weekends === true; };
  const events = await many<{ id: number; type: string; reason: string | null; payload_json: string; on: string }>(env, `SELECT id, type, reason, payload_json, substr(occurred_at, 1, 10) AS "on" FROM eng_event WHERE type IN (${JOB_EVENTS.map(() => "?").join(", ")}) ORDER BY id`, ...JOB_EVENTS);
  const parse = (s: string): Record<string, unknown> => { try { const p = JSON.parse(s); return isObj(p) ? p : {}; } catch { return {}; } };
  for (const j of jobs) byCreate.set(j.event_id, { id: j.id, partyId: j.party_id, description: "", siteAddress: null, mapPin: null, reference: null, scheduledOn: null, endsOn: null, weekends: false, assigneeId: null, cancelled: false, reason: null, completed: false, snags: [], time: [] });
  for (const e of events) {
    const p = parse(e.payload_json);
    if (e.type === "job.created") {
      const f = byCreate.get(e.id); if (!f) continue;
      f.description = typeof p.description === "string" ? p.description : "";
      f.siteAddress = typeof p.siteAddress === "string" ? p.siteAddress : null;
      f.mapPin = typeof p.mapPin === "string" ? p.mapPin : null;
      f.reference = typeof p.reference === "string" ? p.reference : null;
      days(f, p);
      f.assigneeId = typeof p.assigneeId === "number" ? p.assigneeId : null;
      byId.set(f.id, f);
      continue;
    }
    const f = typeof p.jobId === "number" ? byId.get(p.jobId) : undefined;
    if (!f) continue;
    if (e.type === "job.scheduled") days(f, p);
    else if (e.type === "job.placed") { f.siteAddress = typeof p.siteAddress === "string" ? p.siteAddress : null; f.mapPin = typeof p.mapPin === "string" ? p.mapPin : null; }
    else if (e.type === "job.assigned") f.assigneeId = typeof p.assigneeId === "number" ? p.assigneeId : null;
    else if (e.type === "job.cancelled") { f.cancelled = true; f.reason = e.reason; }
    else if (e.type === "job.completed") f.completed = true;
    else if (e.type === "job.snag_raised") f.snags.push({ id: e.id, note: typeof p.note === "string" ? p.note : "", open: true, on: e.on, needs: Array.isArray(p.needs) ? p.needs as SnagNeed[] : [], got: [], fixOn: null, fixBy: null, fixedOn: null });
    else if (e.type === "job.snag_changed") { const s = f.snags.find((x) => x.id === p.snagId); if (s) { if (Array.isArray(p.needs)) s.needs = p.needs as SnagNeed[]; if (Array.isArray(p.got)) s.got = [...new Set([...s.got, ...p.got as string[]])]; if (p.on !== undefined) s.fixOn = p.on as string | null; if (p.assigneeId !== undefined) s.fixBy = p.assigneeId as number | null; } }
    else if (e.type === "job.time_logged") f.time.push({ id: e.id, workedOn: typeof p.workedOn === "string" ? p.workedOn : "", minutes: typeof p.minutes === "number" ? p.minutes : 0, rateMinor: typeof p.rateMinor === "number" ? p.rateMinor : 0, costMinor: timeCostMinor(typeof p.minutes === "number" ? p.minutes : 0, typeof p.rateMinor === "number" ? p.rateMinor : 0), workerId: typeof p.workerId === "number" ? p.workerId : null, note: typeof p.note === "string" ? p.note : null, voided: false });
    else if (e.type === "job.time_voided") { const t = f.time.find((x) => x.id === p.timeId); if (t) t.voided = true; }
    else if (e.type === "job.snag_closed") { const s = f.snags.find((x) => x.id === p.snagId); if (s) { s.open = false; s.fixedOn = e.on; } }
  }
  return [...byCreate.values()].sort((a, b) => a.id - b.id);
}

export interface JobFilter { id?: number; partyId?: number; assigneeId?: number; status?: "open" | "done" | "cancelled" | "any"; from?: string; to?: string }

// DONE is derived, never stored as a state: no open snag, and either someone said "mark it done" or the job has invoices tied to it and they are all paid in full. An open snag always wins: a job with one is not done.
export function doneOf(f: { cancelled: boolean; completed: boolean; snags: Snag[]; scheduledOn: string | null; endsOn: string | null }, money: JobMoney, today = todayHere()): boolean {
  if (f.cancelled || f.snags.some((s) => s.open)) return false;
  if (money.aheadOfWork) return f.completed;   // a deposit that is paid does not mean the floor is down (won.ts)
  if (!f.completed && (lastDay(f) ?? "") >= today) return false;   // all of it paid before the days are over: the work is still to be done, and it must not leave the list (found 2026-12-29)
  return f.completed || (money.invoicedMinor > 0 && money.paidMinor >= money.invoicedMinor);
}

// Dated jobs first (earliest first), then the ones with no date yet; cancelled jobs only when asked for. `today` is the business's own date: an open job dated before it is overdue (nothing is moved silently).
/** [keep] leaves jobs out before their money is looked at, which is what takes the time. */
export async function allJobs(env: Env, filter: JobFilter, today: string, keep?: (j: { id: number; partyId: number; assigneeId: number | null; scheduledOn: string | null; endsOn: string | null }) => boolean): Promise<JobView[]> {
  const people = await allProfiles(env), profiles = new Map(people.map((p) => [p.id, p.name])), contact = new Map(people.map((p) => [p.id, p.contact]));
  const placeOf = (f: Folded): Place | null => { if (f.siteAddress || f.mapPin) return { address: f.siteAddress, pin: f.mapPin, theirs: false }; const c = contact.get(f.partyId); return c?.address || c?.mapPin ? { address: c.address ?? null, pin: c.mapPin ?? null, theirs: true } : null; };
  const want = filter.status ?? "open";
  const out: JobView[] = [];
  for (const f of await foldAll(env)) {
    if (filter.id !== undefined && f.id !== filter.id) continue;
    if (filter.partyId !== undefined && f.partyId !== filter.partyId) continue;
    if (filter.assigneeId !== undefined && f.assigneeId !== filter.assigneeId) continue;
    if (keep && (f.cancelled || f.completed && !f.snags.some((s) => s.open) || !keep(f))) continue;
    const money = await moneyFor(env, f.id);
    const done = doneOf(f, money, today);
    const status = f.cancelled ? "cancelled" : done ? "done" : "open";
    if (want !== "any" && want !== status) continue;
    // a day on which somebody goes to fix a snag is a day of the job too, long after the work was done
    const visit = f.snags.some((s) => s.open && s.fixOn !== null && (filter.from === undefined || s.fixOn >= filter.from) && (filter.to === undefined || s.fixOn <= filter.to));
    if ((filter.from !== undefined || filter.to !== undefined) && !visit && f.scheduledOn === null) continue;
    if (filter.from !== undefined && !visit && f.scheduledOn !== null && lastDay(f)! < filter.from) continue;
    if (filter.to !== undefined && !visit && f.scheduledOn !== null && f.scheduledOn > filter.to) continue;
    out.push({ id: f.id, partyId: f.partyId, partyName: profiles.get(f.partyId) ?? `Customer #${f.partyId}`, description: f.description, siteAddress: f.siteAddress, mapPin: f.mapPin, place: placeOf(f), reference: f.reference, scheduledOn: f.scheduledOn, endsOn: f.endsOn, weekends: f.weekends, days: workDays(f), assigneeId: f.assigneeId, assigneeName: f.assigneeId === null ? null : profiles.get(f.assigneeId) ?? `Person #${f.assigneeId}`, status, cancelledReason: f.reason, overdue: status === "open" && !f.completed && f.scheduledOn !== null && lastDay(f)! < today, money, snags: f.snags, openSnags: f.snags.filter((s) => s.open).length, markedDone: f.completed });
  }
  return out.sort((a, b) => (a.scheduledOn === null ? 1 : 0) - (b.scheduledOn === null ? 1 : 0) || (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "") || a.id - b.id);
}

/** Whether its quotation names products that are bought or kept (labour is neither), and nothing was ever taken for the job. Pierre, 2026-12-30: "work can get done without delivery received, this is a gap, because the whole loading of stock and returning of stock for a job gets bypassed". */
async function materialUnsaid(env: Env, jobId: number, docs: ReadonlyArray<{ kind: string; document_id: number }>): Promise<boolean> {
  const needs = await once(env, "quotations with material", async () => new Set((await many<{ id: number }>(env, "SELECT DISTINCT d.id FROM eng_document d, json_each(d.terms_json, '$.lineItems') l WHERE d.kind = 'quotation' AND (json_extract(l.value, '$.itemId') IN (SELECT item_id FROM eng_stock_move) OR json_extract(l.value, '$.itemId') IN (SELECT json_extract(o.value, '$.itemId') FROM eng_document p, json_each(p.terms_json, '$.lineItems') o WHERE p.kind = 'purchase_order') OR json_extract(l.value, '$.itemId') IN (SELECT json_extract(payload_json, '$.itemId') FROM eng_event WHERE type = 'supplier.priced'))")).map((r) => r.id)));
  if (!docs.some((d) => d.kind === "quotation" && needs.has(d.document_id))) return false;
  return !(await once(env, "jobs that took stock", async () => new Set((await many<{ j: number }>(env, "SELECT DISTINCT json_extract(payload_json, '$.jobId') AS j FROM eng_event WHERE type = 'stock.issued'")).map((r) => r.j)))).has(jobId);
}
export const moneyFor = (env: Env, jobId: number): Promise<JobMoney> => once(env, `job money ${jobId}`, () => addMoney(env, jobId));
async function addMoney(env: Env, jobId: number): Promise<JobMoney> {
  const docs = await jobDocuments(env, jobId);   // links, and its part of what it shares (job-shares.ts)
  let quoted = 0, invoiced = 0, paid = 0, spent = 0, linked = 0, ahead = 0, after = 0;
  for (const d of docs) {
    if (!(await isEffective(env, "document", d.document_id))) continue;
    linked += 1;
    const gross = d.share?.grossMinor ?? (await documentTotals(env, d.document_id)).grossMinor;
    if (d.kind === "quotation") { if ((await quotationSummary(env, d.document_id))?.status !== "superseded") quoted += gross; }
    else if (d.kind === "invoice") { invoiced += gross; paid += await allocatedToDocument(env, d.document_id); const part = (await rowsOf<{ p: string | null }>(env, "part of a quotation", d.document_id, "SELECT id AS of, json_extract(terms_json, '$.quotation.part') AS p FROM eng_document WHERE kind = 'invoice'", "AND id = ?"))[0]?.p; if (part === "deposit" || part === "full") ahead += 1; else after += 1; }
    else if (d.kind === "expense" || d.kind === "supplier_invoice") spent += gross;   // a supplier's bill is a cost of the job whether or not it is paid yet
  }
  return { quotedMinor: quoted, invoicedMinor: invoiced, paidMinor: paid, spentMinor: spent, leftOverMinor: paid - spent, linked, ...((ahead > 0 && after === 0) || (invoiced > 0 && await materialUnsaid(env, jobId, docs)) ? { aheadOfWork: true as const } : {}) };
}

/** The documents tied to a job (quotations, invoices, expenses) that still stand, in the order they were linked, each with its kind and number so a screen can open it. */
export async function linkedDocuments(env: Env, jobId: number): Promise<Array<{ id: number; kind: string; number: number | null }>> {
  const docs = await jobDocuments(env, jobId);
  const out: Array<{ id: number; kind: string; number: number | null }> = [];
  for (const d of docs) if (await isEffective(env, "document", d.document_id)) out.push({ id: d.document_id, kind: d.kind, number: d.number });
  return out;
}

export async function jobOrThrow(env: Env, jobId: number): Promise<Folded> {
  if (!(await one(env, "SELECT 1 AS ok FROM eng_job WHERE id = ?", jobId))) throw new EngineError("not_found", "There is no such job.");
  const f = (await foldAll(env)).find((x) => x.id === jobId);
  if (!f) throw new EngineError("not_found", "There is no such job.");
  return f;
}

// ---- plans: the rules, run when a proposal is made and again when it is approved ------------------------------------------------------------------------------------------------------------------------------
async function assigneeChecked(env: Env, assigneeId: number): Promise<void> {
  const p = await partyProfile(env, assigneeId);
  if (!p) throw new EngineError("not_found", "There is no such person to assign.");
  if (!p.roles.includes("installer")) throw new EngineError("invalid_state", `${p.name} is not an installer, so they cannot be assigned to a job. Add the role installer to their record first.`);
}

export async function planJob(env: Env, input: JobInput): Promise<JobInput> {
  const c = checkJobInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const v = c.value;
  const p = await partyProfile(env, v.partyId);
  if (!p) throw new EngineError("not_found", "There is no such customer.");
  if (!p.roles.includes("customer")) throw new EngineError("invalid_state", `${p.name} is not a customer, so a job cannot be made for them.`);
  if (v.assigneeId !== undefined) await assigneeChecked(env, v.assigneeId);
  if (v.quotationId !== undefined) {
    const q = (await allQuotations(env, { partyId: v.partyId })).find((x) => x.id === v.quotationId);
    if (!q) throw new EngineError("not_found", "There is no such quotation for that customer.");
    if (q.status !== "accepted") throw new EngineError("invalid_state", "The customer has not accepted that quotation, so no job is made from it yet.");
    const have = await one<{ job_id: number }>(env, "SELECT job_id FROM eng_job_link WHERE document_id = ?", q.id);
    if (have) throw new EngineError("duplicate", `That quotation already has a job (job ${have.job_id}). Nothing was added.`);
  }
  // the same work for the same customer again is ordinary once the earlier job is done (found 2026-12-29: it was refused for good, as "already an open job")
  let same: { id: number } | undefined; for (const f of await foldAll(env)) if (!f.cancelled && f.partyId === v.partyId && f.description.toLowerCase() === v.description.toLowerCase() && !doneOf(f, await moneyFor(env, f.id))) { same = f; break; }
  if (same) throw new EngineError("duplicate", `There is already an open job like that for ${p.name} (job ${same.id}). Nothing was added.`);
  return v;
}

/** The papers that go onto a job made from a quotation: the quotation, and the invoices already made from it that still stand and are on no job. */
export async function papersOfQuotation(env: Env, quotationId: number): Promise<number[]> {
  const out = [quotationId];
  for (const d of await many<{ id: number }>(env, "SELECT d.id FROM eng_document d WHERE d.kind = 'invoice' AND json_extract(d.terms_json, '$.quotation.id') = ? AND NOT EXISTS (SELECT 1 FROM eng_job_link l WHERE l.document_id = d.id) ORDER BY d.id", quotationId)) if (await isEffective(env, "document", d.id)) out.push(d.id);
  return out;
}

export async function planSchedule(env: Env, input: ScheduleInput): Promise<{ jobId: number; scheduledOn: string | null; endsOn: string | null; weekends: boolean; previousOn: string | null; previousEnd: string | null; sameDays: boolean; assigneeId?: number | null; previousId?: number | null }> {
  const c = checkScheduleInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await jobOrThrow(env, c.value.jobId), v = c.value;
  if (f.cancelled) throw new EngineError("invalid_state", "That job was cancelled, so it cannot be scheduled.");
  // moved to another day and nothing said about how long: it takes as many days as it did
  const keep = v.scheduledOn !== null && v.endsOn === undefined && f.endsOn !== null, weekends = keep ? f.weekends : v.weekends === true, endsOn = keep ? endFor(v.scheduledOn!, workDays(f).length, weekends) : v.endsOn ?? null;
  const assigneeId = v.assigneeId === undefined || v.assigneeId === f.assigneeId ? undefined : v.assigneeId, sameDays = f.scheduledOn === v.scheduledOn && f.endsOn === endsOn && f.weekends === weekends; if (assigneeId) await assigneeChecked(env, assigneeId);
  if (sameDays && assigneeId === undefined) throw new EngineError("invalid_state", v.scheduledOn === null ? "That job has no date already." : `That job is already on ${v.scheduledOn}${endsOn ? ` to ${endsOn}` : ""}. Nothing was changed.`);
  return { jobId: f.id, scheduledOn: v.scheduledOn, endsOn, weekends, previousOn: f.scheduledOn, previousEnd: f.endsOn, sameDays, ...(assigneeId !== undefined ? { assigneeId, previousId: f.assigneeId } : {}) };
}

export async function planAssign(env: Env, input: { jobId: number; assigneeId: number | null }): Promise<{ jobId: number; assigneeId: number | null; previousId: number | null }> {
  const c = checkAssignInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await jobOrThrow(env, c.value.jobId);
  if (f.cancelled) throw new EngineError("invalid_state", "That job was cancelled, so nobody can be assigned to it.");
  if (c.value.assigneeId !== null) await assigneeChecked(env, c.value.assigneeId);
  if (f.assigneeId === c.value.assigneeId) throw new EngineError("invalid_state", c.value.assigneeId === null ? "Nobody is assigned to that job already." : "That person is already on that job. Nothing was changed.");
  return { jobId: f.id, assigneeId: c.value.assigneeId, previousId: f.assigneeId };
}

export async function planJobCancel(env: Env, input: { jobId: number; reason: string }): Promise<{ jobId: number; reason: string }> {
  const c = checkCancelInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await jobOrThrow(env, c.value.jobId);
  if (f.cancelled) throw new EngineError("invalid_state", "That job is already cancelled.");
  if (f.completed || doneOf(f, await moneyFor(env, f.id))) throw new EngineError("invalid_state", "That job is done, so it cannot be cancelled.");
  if ((await moneyFor(env, f.id)).linked > 0) throw new EngineError("invalid_state", "That job has quotations, invoices or expenses tied to it, so it cannot be cancelled. Void or credit them first, or leave the job open.");
  return { jobId: f.id, reason: c.value.reason };
}

export function checkLinkInput(v: unknown): Checked<{ jobId: number; documentId: number }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["jobId", "documentId"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" };
  if (!whole(v.documentId)) return { ok: false, reason: "documentId must be a record number" };
  return { ok: true, value: { jobId: v.jobId, documentId: v.documentId } };
}

/** [material]: what the job is taken to have used, from the shelf (job-ready.ts). [without]: products of its quotation that never came to it, and that it did without. */
export interface CompleteInput { jobId: number; material?: Array<{ itemId: number; quantityMilli: number }>; without?: number[] }
export function checkCompleteInput(v: unknown): Checked<CompleteInput> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["jobId", "material", "without"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" };
  if (v.without !== undefined && (!Array.isArray(v.without) || v.without.length > 100 || !v.without.every(whole))) return { ok: false, reason: "without must be a list of at most 100 record numbers" };
  const without = Array.isArray(v.without) && v.without.length ? { without: [...new Set(v.without as number[])] } : {};
  if (v.material === undefined) return { ok: true, value: { jobId: v.jobId, ...without } };
  if (!Array.isArray(v.material) || v.material.length > 100 || v.material.some((l) => !isObj(l) || Object.keys(l).some((k) => k !== "itemId" && k !== "quantityMilli") || !whole(l.itemId) || typeof l.quantityMilli !== "number" || !Number.isSafeInteger(l.quantityMilli) || l.quantityMilli < 0 || l.quantityMilli > 1_000_000_000)) return { ok: false, reason: "material must be a list of at most 100 {itemId, quantityMilli}" };
  return { ok: true, value: { jobId: v.jobId, material: v.material as CompleteInput["material"], ...without } };
}
export interface SnagInput { jobId: number; note: string; needs?: SnagNeed[] }
export interface SnagChange { jobId: number; snagId: number; needs?: SnagNeed[]; got?: string[]; on?: string | null; assigneeId?: number | null }
export interface SnagClose { jobId: number; snagId: number; material?: Array<{ itemId: number; quantityMilli: number }> }
function checkNeeds(v: unknown): Checked<SnagNeed[]> {
  if (!Array.isArray(v) || v.length > 20) return { ok: false, reason: "needs must be a list of at most 20 things" }; const out: SnagNeed[] = [];
  for (const n of v) {
    if (!isObj(n) || Object.keys(n).some((k) => !["itemId", "words", "quantityMilli", "local"].includes(k)) || (n.itemId === undefined) === (n.words === undefined)) return { ok: false, reason: "each need is {itemId, quantityMilli} or {words, quantityMilli}" };
    if (typeof n.quantityMilli !== "number" || !Number.isSafeInteger(n.quantityMilli) || n.quantityMilli < 1 || n.quantityMilli > 1_000_000_000) return { ok: false, reason: "say how much of each is needed" }; if (n.itemId !== undefined && !whole(n.itemId)) return { ok: false, reason: "itemId must be a record number" }; if (n.local !== undefined && n.local !== true) return { ok: false, reason: "local is true or left out" };
    const w = n.words === undefined ? null : text(n.words, "words", 80); if (w && !w.ok) return w; out.push({ ...(w ? { words: w.value } : { itemId: n.itemId as number }), quantityMilli: n.quantityMilli, ...(n.local ? { local: true as const } : {}) });
  }
  return new Set(out.map((n) => n.itemId ?? n.words!.toLowerCase())).size === out.length ? { ok: true, value: out } : { ok: false, reason: "the same thing is named twice" };
}
export function checkSnagChangeInput(v: unknown): Checked<SnagChange> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" }; const s = Object.keys(v).find((k) => !["jobId", "snagId", "needs", "got", "on", "assigneeId"].includes(k)); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.jobId) || !whole(v.snagId)) return { ok: false, reason: "jobId and snagId must be record numbers" }; const out: SnagChange = { jobId: v.jobId, snagId: v.snagId };
  if (v.needs !== undefined) { const n = checkNeeds(v.needs); if (!n.ok) return n; out.needs = n.value; }
  if (v.got !== undefined) { if (!Array.isArray(v.got) || !v.got.length || v.got.length > 20 || !v.got.every((g) => typeof g === "string" && /^(?:item:\d{1,15}|words:.{1,80})$/.test(g))) return { ok: false, reason: "got names things the snag needs" }; out.got = v.got as string[]; }
  if (v.on !== undefined) { if (v.on === null) out.on = null; else { const d = checkDate(v.on, "on"); if (!d.ok) return d; out.on = d.value; } }
  if (v.assigneeId !== undefined) { if (v.assigneeId !== null && !whole(v.assigneeId)) return { ok: false, reason: "assigneeId must be a record number" }; out.assigneeId = v.assigneeId as number | null; }
  return Object.keys(out).length > 2 ? { ok: true, value: out } : { ok: false, reason: "Say what should change." };
}
export function checkSnagRaiseInput(v: unknown): Checked<SnagInput> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["jobId", "note", "needs"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" };
  const n = text(v.note, "note", 200); if (!n.ok) return n;
  const needs = v.needs === undefined ? null : checkNeeds(v.needs); if (needs && !needs.ok) return needs;
  return { ok: true, value: { jobId: v.jobId, note: n.value, ...(needs?.value.length ? { needs: needs.value } : {}) } };
}
export function checkSnagCloseInput(v: unknown): Checked<SnagClose> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["jobId", "snagId", "material"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" };
  if (!whole(v.snagId)) return { ok: false, reason: "snagId must be a record number" };
  const m = v.material; if (m !== undefined && !(Array.isArray(m) && m.length <= 20 && m.every((l) => isObj(l) && Object.keys(l).every((k) => k === "itemId" || k === "quantityMilli") && whole(l.itemId) && typeof l.quantityMilli === "number" && Number.isSafeInteger(l.quantityMilli) && l.quantityMilli >= 0))) return { ok: false, reason: "material must be a list of {itemId, quantityMilli}" };
  return { ok: true, value: { jobId: v.jobId, snagId: v.snagId, ...(m !== undefined ? { material: m as SnagClose["material"] } : {}) } };
}

export interface TimeLogInput { jobId: number; workedOn: string; minutes: number; rateMinor?: number; workerId?: number; note?: string }
export function checkTimeLogInput(v: unknown): Checked<TimeLogInput> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["jobId", "workedOn", "minutes", "rateMinor", "workerId", "note"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" };
  const d = checkDate(v.workedOn, "workedOn"); if (!d.ok) return d;
  if (typeof v.minutes !== "number" || !Number.isSafeInteger(v.minutes) || v.minutes < 1 || v.minutes > 1440) return { ok: false, reason: "minutes must be a whole number from 1 to 1440 (a day)" };
  if (v.rateMinor === undefined && v.workerId === undefined) return { ok: false, reason: "give the hourly rate (rateMinor), or the person (workerId) whose own rate is on file" };
  if (v.rateMinor !== undefined && (typeof v.rateMinor !== "number" || !Number.isSafeInteger(v.rateMinor) || v.rateMinor < 0 || v.rateMinor > 100_000_000)) return { ok: false, reason: "rateMinor must be the hourly rate in whole cents, 0 or more" };
  const out: TimeLogInput = { jobId: v.jobId, workedOn: d.value, minutes: v.minutes, ...(v.rateMinor !== undefined ? { rateMinor: v.rateMinor as number } : {}) };
  if (v.workerId !== undefined) { if (!whole(v.workerId)) return { ok: false, reason: "workerId must be a record number" }; out.workerId = v.workerId; }
  if (v.note !== undefined) { const n = text(v.note, "note", 200); if (!n.ok) return n; out.note = n.value; }
  return { ok: true, value: out };
}
export function checkTimeVoidInput(v: unknown): Checked<{ jobId: number; timeId: number }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["jobId", "timeId"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" };
  if (!whole(v.timeId)) return { ok: false, reason: "timeId must be a record number" };
  return { ok: true, value: { jobId: v.jobId, timeId: v.timeId } };
}
/** Time can be logged on a job that is not cancelled, by a person who exists (when one is named), and never twice the same (same day, minutes, rate, worker and note). */
export async function planTimeLog(env: Env, input: TimeLogInput): Promise<TimeLogInput> {
  const c = checkTimeLogInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await jobOrThrow(env, c.value.jobId);
  if (f.cancelled) throw new EngineError("invalid_state", "That job was cancelled, so time cannot be logged on it.");
  let rate = c.value.rateMinor;
  if (c.value.workerId !== undefined) {
    const who = await partyProfile(env, c.value.workerId);
    if (!who) throw new EngineError("not_found", "There is no such person.");
    if (!who.roles.includes("worker")) throw new EngineError("invalid_state", `${who.name} is not on staff, so time cannot be logged for them. Add the staff role to their card first.`);
    if (rate === undefined) {
      const onFile = who.contact.hourlyRateMinor;
      if (onFile === undefined) throw new EngineError("invalid_state", `${who.name} has no hourly rate on file. Give the rate for this entry, or set it on their card.`);
      rate = Number(onFile);   // the rate is copied into the entry, so changing a person's rate later never rewrites time already logged
    }
  }
  c.value.rateMinor = rate;
  const dup = f.time.find((t) => !t.voided && t.workedOn === c.value.workedOn && t.minutes === c.value.minutes && t.rateMinor === rate && t.workerId === (c.value.workerId ?? null) && (t.note ?? "") === (c.value.note ?? ""));
  if (dup) throw new EngineError("duplicate", "That time is already logged on this job. Nothing was added.");
  return c.value;
}
export async function planTimeVoid(env: Env, input: { jobId: number; timeId: number }): Promise<{ jobId: number; timeId: number }> {
  const c = checkTimeVoidInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await jobOrThrow(env, c.value.jobId);
  const t = f.time.find((x) => x.id === c.value.timeId);
  if (!t) throw new EngineError("not_found", "There is no such time entry on that job.");
  if (t.voided) throw new EngineError("invalid_state", "That time entry was already removed.");
  return c.value;
}
/** The time on a job still counting, and what it cost. Rates are the owner's own labour cost per hour; no VAT applies. */
export async function labourFor(env: Env, jobId: number): Promise<{ entries: TimeEntry[]; minutes: number; costMinor: number }> {
  const f = (await foldAll(env)).find((x) => x.id === jobId);
  const entries = (f?.time ?? []).filter((t) => !t.voided);
  return { entries, minutes: entries.reduce((s, t) => s + t.minutes, 0), costMinor: entries.reduce((s, t) => s + t.costMinor, 0) };
}

// "Mark it done": refused for a cancelled job, one that already shows as done, or one with an open snag (close the snag first).
export async function planComplete(env: Env, input: CompleteInput): Promise<{ jobId: number }> {
  const c = checkCompleteInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await jobOrThrow(env, c.value.jobId);
  if (f.cancelled) throw new EngineError("invalid_state", "That job was cancelled, so it cannot be marked done.");
  // a small thing still to put right does not hold up the money: the work is done, the balance can be invoiced, and the snag stays open (Pierre, 2026-12-31: "small things shouldnt hold up money, but also we hardly ever leave things to get worse")
  if (f.completed || doneOf(f, await moneyFor(env, f.id))) throw new EngineError("invalid_state", "That job already shows as done. Nothing was changed.");
  return { jobId: f.id };
}
/** Every open snag on a job that stands, the oldest first. */
export async function openSnagJobs(env: Env): Promise<Array<{ job: { id: number; partyId: number; description: string }; snag: Snag }>> { return (await foldAll(env)).filter((f) => !f.cancelled).flatMap((f) => f.snags.filter((s) => s.open).map((snag) => ({ job: { id: f.id, partyId: f.partyId, description: f.description }, snag }))).sort((a, b) => a.snag.id - b.snag.id); }
export async function planSnagRaise(env: Env, input: SnagInput): Promise<SnagInput> {
  const c = checkSnagRaiseInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await jobOrThrow(env, c.value.jobId);
  if (f.cancelled) throw new EngineError("invalid_state", "That job was cancelled, so a snag cannot be added.");
  if (f.snags.some((s) => s.open && s.note.toLowerCase() === c.value.note.toLowerCase())) throw new EngineError("duplicate", "That snag is already open on this job. Nothing was added.");
  return { jobId: f.id, note: c.value.note, ...(c.value.needs?.length ? { needs: c.value.needs } : {}) };
}
/** Other things for it, something that somebody has already, the day it is fixed, or who goes. */
export async function planSnagChange(env: Env, input: SnagChange): Promise<SnagChange> {
  const c = checkSnagChangeInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason); const f = await jobOrThrow(env, c.value.jobId), s = f.snags.find((x) => x.id === c.value.snagId);
  if (!s) throw new EngineError("not_found", "There is no such snag on that job."); if (f.cancelled) throw new EngineError("invalid_state", "That job was cancelled."); if (!s.open) throw new EngineError("invalid_state", "That snag is already closed. Nothing was changed.");
  if (typeof c.value.on === "string" && c.value.on < todayHere()) throw new EngineError("invalid_input", "That day is past. Choose a day that is still to come.");
  if (typeof c.value.assigneeId === "number") await assigneeChecked(env, c.value.assigneeId);
  return c.value;
}
export async function planSnagClose(env: Env, input: { jobId: number; snagId: number }): Promise<{ jobId: number; snagId: number }> {
  const c = checkSnagCloseInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await jobOrThrow(env, c.value.jobId);
  const s = f.snags.find((x) => x.id === c.value.snagId);
  if (!s) throw new EngineError("not_found", "There is no such snag on that job.");
  if (!s.open) throw new EngineError("invalid_state", "That snag is already closed. Nothing was changed.");
  return { jobId: f.id, snagId: s.id };
}

// Tie an existing quotation, invoice or expense to an open job. A quotation or invoice must be for the job's own customer; one document is tied to at most one job; a voided one cannot be tied.
export async function planLink(env: Env, input: { jobId: number; documentId: number }): Promise<{ jobId: number; documentId: number; kind: string }> {
  const c = checkLinkInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await jobOrThrow(env, c.value.jobId);
  if (f.cancelled) throw new EngineError("invalid_state", "That job was cancelled, so nothing can be tied to it.");
  const d = await one<{ id: number; kind: string; party_id: number }>(env, "SELECT id, kind, party_id FROM eng_document WHERE id = ?", c.value.documentId);
  if (!d || !["quotation", "invoice", "expense", "supplier_invoice"].includes(d.kind)) throw new EngineError("not_found", "There is no such quotation, invoice, expense or supplier bill.");
  const have = await one<{ job_id: number }>(env, "SELECT job_id FROM eng_job_link WHERE document_id = ?", d.id);
  if (have) throw new EngineError("duplicate", have.job_id === f.id ? "That is already tied to this job. Nothing was changed." : `That is already tied to job ${have.job_id}.`);
  if ((await sharesOf(env, d.id)).length > 0) throw new EngineError("duplicate", "That is already shared between jobs. Nothing was changed.");
  if (!(await isEffective(env, "document", d.id))) throw new EngineError("invalid_state", "That document has been voided, so it cannot be tied to a job.");
  if (d.kind === "supplier_invoice" && await one(env, "SELECT 1 AS x FROM eng_event WHERE type = 'supplier_invoice.recorded' AND json_extract(payload_json, '$.documentId') = ? AND json_extract(payload_json, '$.orderId') IS NOT NULL", d.id)) throw new EngineError("invalid_state", "That bill is for an order. What the job uses of it is counted when the stock is issued, so the bill is not tied to the job as well.");
  if (d.kind !== "expense" && d.kind !== "supplier_invoice" && d.party_id !== f.partyId) throw new EngineError("invalid_state", "That document is for a different customer than the job.");
  return { jobId: f.id, documentId: d.id, kind: d.kind };
}

// The integrity check: every job is for a party that exists and has the customer role as far as the fact goes (roles can change later, so only existence is a violation), and every job event names a real job.
export async function verifyJobs(env: Env, report: (code: string, detail: string) => void): Promise<void> {
  const ids = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_job")).map((r) => Number(r.id)));
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('job.scheduled', 'job.assigned', 'job.cancelled', 'job.linked', 'job.completed', 'job.snag_raised', 'job.snag_changed', 'job.time_logged', 'job.time_voided', 'job.snag_closed', 'job.placed')")) {
    let p: Record<string, unknown> = {}; try { const x = JSON.parse(e.payload_json); if (isObj(x)) p = x; } catch { /* reported as a malformed payload elsewhere */ }
    if (typeof p.jobId !== "number" || !ids.has(p.jobId)) report("job_inconsistent", `event ${e.id} (${e.type}) names a job that does not exist`);
  }
  for (const l of await many<{ id: number; job_id: number; document_id: number }>(env, "SELECT l.id, l.job_id, d.id AS document_id FROM eng_job_link l LEFT JOIN eng_document d ON d.id = l.document_id")) {
    if (!ids.has(Number(l.job_id))) report("job_inconsistent", `link ${l.id} names a job that does not exist`);
  }
  await verifyShares(env, ids, report);
}
