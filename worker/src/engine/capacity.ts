// FIELD CAPACITY (docs/decisions/field-capacity.md, block 4): who can take on work, and when. Jobs already carry a date and an installer; what was missing is when an installer is NOT available (time off) and a view
// across installers and days. RULES and READS live here; INSERTS in facts.ts. A time-off period is a row in eng_timeoff (whose it is) made by one timeoff.recorded event (the first and last day, a note); timeoff.cancelled
// (with a reason) withdraws it. Nothing is edited. Who is free, booked, double-booked or off on a day is DERIVED from the jobs and the time off, and nothing is moved or refused because of it: a clash is SHOWN (and
// raised in Needs attention) so a person decides. Time off and capacity are in no figure of the books.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { allJobs } from "./jobs";
import { allProfiles, partyProfile } from "./parties";
import { checkDate } from "./quotations";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

export const TIMEOFF_EVENTS = ["timeoff.recorded", "timeoff.cancelled"] as const;
export const MAX_TIMEOFF_DAYS = 90;
export const MAX_RANGE_DAYS = 62;
export const DEFAULT_RANGE_DAYS = 14;
export interface TimeOffInput { partyId: number; from: string; to: string; note?: string }

const only = (v: Record<string, unknown>, keys: string[]): string | undefined => Object.keys(v).find((k) => !keys.includes(k));
export const addDays = (iso: string, n: number): string => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function checkTimeOffInput(v: unknown): Checked<TimeOffInput> {
  if (!isObj(v)) return { ok: false, reason: "the time off must be an object" };
  const s = only(v, ["partyId", "from", "to", "note"]); if (s) return { ok: false, reason: `${s} is not a field of time off` };
  if (!whole(v.partyId)) return { ok: false, reason: "partyId must be a record number" };
  const f = checkDate(v.from, "from"); if (!f.ok) return f;
  const t = checkDate(v.to, "to"); if (!t.ok) return t;
  if (t.value < f.value) return { ok: false, reason: "the last day cannot be before the first day" };
  if (daysBetween(f.value, t.value) + 1 > MAX_TIMEOFF_DAYS) return { ok: false, reason: `time off can be at most ${MAX_TIMEOFF_DAYS} days at a time` };
  const out: TimeOffInput = { partyId: v.partyId, from: f.value, to: t.value };
  if (v.note !== undefined) {
    if (typeof v.note !== "string" || !v.note.trim()) return { ok: false, reason: "note must be text" };
    const n = v.note.trim().replace(/\s+/g, " "); if (n.length > 200) return { ok: false, reason: "note must be at most 200 characters" }; out.note = n;
  }
  return { ok: true, value: out };
}
export function checkTimeOffCancelInput(v: unknown): Checked<{ timeOffId: number; reason: string }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = only(v, ["timeOffId", "reason"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.timeOffId)) return { ok: false, reason: "timeOffId must be a record number" };
  if (typeof v.reason !== "string" || !v.reason.trim()) return { ok: false, reason: "reason must be text" };
  const r = v.reason.trim().replace(/\s+/g, " "); if (r.length > 200) return { ok: false, reason: "reason must be at most 200 characters" };
  return { ok: true, value: { timeOffId: v.timeOffId, reason: r } };
}

interface Period { id: number; partyId: number; from: string; to: string; note: string | null; cancelled: string | null }
async function periods(env: Env): Promise<Period[]> {
  const rows = await many<{ id: number; party_id: number; event_id: number }>(env, "SELECT id, party_id, event_id FROM eng_timeoff ORDER BY id");
  if (rows.length === 0) return [];
  const byCreate = new Map<number, Period>(), byId = new Map<number, Period>();
  for (const r of rows) { const p: Period = { id: r.id, partyId: r.party_id, from: "", to: "", note: null, cancelled: null }; byCreate.set(r.event_id, p); byId.set(r.id, p); }
  const parse = (s: string): Record<string, unknown> => { try { const p = JSON.parse(s); return isObj(p) ? p : {}; } catch { return {}; } };
  for (const e of await many<{ id: number; type: string; reason: string | null; payload_json: string }>(env, `SELECT id, type, reason, payload_json FROM eng_event WHERE type IN (${TIMEOFF_EVENTS.map(() => "?").join(", ")}) ORDER BY id`, ...TIMEOFF_EVENTS)) {
    const p = parse(e.payload_json);
    if (e.type === "timeoff.recorded") { const x = byCreate.get(e.id); if (x) { x.from = String(p.from ?? ""); x.to = String(p.to ?? ""); x.note = typeof p.note === "string" ? p.note : null; } }
    else { const x = typeof p.timeOffId === "number" ? byId.get(p.timeOffId) : undefined; if (x) x.cancelled = e.reason ?? ""; }
  }
  return [...byId.values()];
}

export type DayState = "off" | "free" | "booked" | "double_booked";
export interface DayView { date: string; state: DayState; jobs: Array<{ id: number; customer: string; description: string }>; conflict: "off_but_booked" | "double_booked" | null }
export interface CapacityView {
  from: string; to: string;
  installers: Array<{ id: number; name: string; days: DayView[]; timeOff: Array<{ id: number; from: string; to: string; note: string | null }> }>;
  unassigned: Array<{ id: number; date: string; customer: string; description: string }>;
  conflicts: Array<{ installerId: number; installer: string; date: string; kind: "off_but_booked" | "double_booked"; jobIds: number[] }>;
}

/** The days from..to (at most 62), per installer: off, free, booked or double-booked. Open jobs only; a job with no date or no installer is not on anyone's day (the unassigned ones in range are listed). */
export async function capacityFor(env: Env, range: { from: string; to: string; assigneeId?: number }, today: string): Promise<CapacityView> {
  const { from, to } = range;
  const people = (await allProfiles(env)).filter((p) => p.roles.includes("installer") && (range.assigneeId === undefined || p.id === range.assigneeId));
  const off = (await periods(env)).filter((p) => p.cancelled === null && p.to >= from && p.from <= to);
  const jobs = await allJobs(env, { status: "open", from, to }, today);
  const dates: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  const conflicts: CapacityView["conflicts"] = [];
  const installers = people.map((p) => {
    const mine = off.filter((o) => o.partyId === p.id);
    const days = dates.map((date): DayView => {
      const js = jobs.filter((j) => j.assigneeId === p.id && j.days.includes(date)).map((j) => ({ id: j.id, customer: j.partyName, description: j.description }));
      const isOff = mine.some((o) => o.from <= date && date <= o.to);
      const conflict = isOff && js.length > 0 ? "off_but_booked" : js.length > 1 ? "double_booked" : null;
      if (conflict) conflicts.push({ installerId: p.id, installer: p.name, date, kind: conflict, jobIds: js.map((j) => j.id) });
      return { date, state: isOff ? "off" : js.length === 0 ? "free" : js.length === 1 ? "booked" : "double_booked", jobs: js, conflict };
    });
    return { id: p.id, name: p.name, days, timeOff: mine.map((o) => ({ id: o.id, from: o.from, to: o.to, note: o.note })) };
  });
  const unassigned = range.assigneeId !== undefined ? [] : jobs.filter((j) => j.assigneeId === null && j.days.some((d) => d >= from && d <= to)).map((j) => ({ id: j.id, date: j.days.find((d) => d >= from)!, customer: j.partyName, description: j.description }));
  return { from, to, installers, unassigned, conflicts };
}

// ---- plans -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export async function planTimeOff(env: Env, input: TimeOffInput): Promise<TimeOffInput> {
  const c = checkTimeOffInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const v = c.value;
  const p = await partyProfile(env, v.partyId);
  if (!p) throw new EngineError("not_found", "There is no such person.");
  if (!p.roles.includes("installer")) throw new EngineError("invalid_state", `${p.name} is not an installer, so time off is not tracked for them.`);
  const clash = (await periods(env)).find((o) => o.cancelled === null && o.partyId === v.partyId && o.from <= v.to && v.from <= o.to);
  if (clash) throw new EngineError("duplicate", `${p.name} already has time off from ${clash.from} to ${clash.to} (time off ${clash.id}) that overlaps those days. Nothing was added.`);
  return v;
}
export async function planTimeOffCancel(env: Env, input: { timeOffId: number; reason: string }): Promise<{ timeOffId: number; reason: string }> {
  const c = checkTimeOffCancelInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const x = (await periods(env)).find((o) => o.id === c.value.timeOffId);
  if (!x) throw new EngineError("not_found", "There is no such time off.");
  if (x.cancelled !== null) throw new EngineError("invalid_state", "That time off was already cancelled.");
  return { timeOffId: x.id, reason: c.value.reason };
}

export async function verifyTimeOff(env: Env, report: (code: string, detail: string) => void): Promise<void> {
  const ids = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_timeoff")).map((r) => Number(r.id)));
  for (const e of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'timeoff.cancelled'")) {
    let p: Record<string, unknown> = {}; try { const x = JSON.parse(e.payload_json); if (isObj(x)) p = x; } catch { /* reported as a malformed payload elsewhere */ }
    if (typeof p.timeOffId !== "number" || !ids.has(p.timeOffId)) report("timeoff_inconsistent", `event ${e.id} (timeoff.cancelled) names time off that does not exist`);
  }
}
