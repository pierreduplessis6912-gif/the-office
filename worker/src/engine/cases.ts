// SERVICE CASES (docs/decisions/service-cases.md, block 4): something a customer reported that needs attention, whether or not it belongs to a job (a snag is a note ON a job; a case is the customer's own report).
// A case is a row in eng_case (who reported it) made by one case.opened event (what, where, the job it is about if any). A case.assigned event puts an installer on it or takes them off; a case.resolved event (with what
// was done) closes it. Nothing is edited: the status and the person are DERIVED by folding the events in order. A resolved case that comes back is a new case. A case is in no figure of the books.
import type { Env } from "../types";
import { EngineError } from "./errors";
import type { Place } from "./jobs";
import { mapPin } from "./map-pin";
import { allProfiles, partyProfile } from "./parties";

const one = <T>(env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).first<T>();
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

export const CASE_EVENTS = ["case.opened", "case.edited", "case.assigned", "case.resolved"] as const;
export interface CaseInput { partyId: number; description: string; siteAddress?: string; /** The exact spot (map-pin.ts). */ mapPin?: string; jobId?: number }
export const MAX_CASES = 100;
/** A correction to an open case: what is wrong, or where. Each is checked as when the case is opened; nothing is cleared. */
export function checkCaseEditInput(v: unknown): Checked<{ caseId: number; changes: { description?: string; siteAddress?: string; mapPin?: string } }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const { caseId, ...rest } = v;
  if (!whole(caseId)) return { ok: false, reason: "caseId must be a record number" };
  const keys = Object.keys(rest);
  if (keys.length === 0) return { ok: false, reason: "say what is to change" };
  const stray = keys.find((k) => !["description", "siteAddress", "mapPin"].includes(k)); if (stray) return { ok: false, reason: `${stray} cannot be changed on a case` };
  const c = checkCaseInput({ partyId: 1, description: "Placeholder", ...rest }); if (!c.ok) return c;
  const changes: { description?: string; siteAddress?: string; mapPin?: string } = {};
  if (keys.includes("description")) changes.description = c.value.description;
  if (keys.includes("siteAddress")) changes.siteAddress = c.value.siteAddress;
  if (keys.includes("mapPin")) changes.mapPin = c.value.mapPin;
  return { ok: true, value: { caseId, changes } };
}

const text = (v: unknown, label: string, max: number): Checked<string> => {
  if (typeof v !== "string" || !v.trim()) return { ok: false, reason: `${label} must be text` };
  const t = v.trim().replace(/\s+/g, " ");
  return t.length > max ? { ok: false, reason: `${label} must be at most ${max} characters` } : { ok: true, value: t };
};
const only = (v: Record<string, unknown>, keys: string[]): string | undefined => Object.keys(v).find((k) => !keys.includes(k));

export function checkCaseInput(v: unknown): Checked<CaseInput> {
  if (!isObj(v)) return { ok: false, reason: "the case must be an object" };
  const s = only(v, ["partyId", "description", "siteAddress", "mapPin", "jobId"]); if (s) return { ok: false, reason: `${s} is not a field of a case` };
  if (!whole(v.partyId)) return { ok: false, reason: "partyId must be a record number" };
  const d = text(v.description, "description", 300); if (!d.ok) return d;
  const out: CaseInput = { partyId: v.partyId, description: d.value };
  if (v.siteAddress !== undefined) { const a = text(v.siteAddress, "siteAddress", 200); if (!a.ok) return a; out.siteAddress = a.value; }
  if (v.mapPin !== undefined) { const p = typeof v.mapPin === "string" ? mapPin(v.mapPin) : null; if (!p) return { ok: false, reason: "mapPin must be a spot on the map, like -28.783112,32.037654" }; out.mapPin = p; }
  if (v.jobId !== undefined) { if (!whole(v.jobId)) return { ok: false, reason: "jobId must be a record number" }; out.jobId = v.jobId; }
  return { ok: true, value: out };
}
export function checkCaseAssignInput(v: unknown): Checked<{ caseId: number; assigneeId: number | null }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = only(v, ["caseId", "assigneeId"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.caseId)) return { ok: false, reason: "caseId must be a record number" };
  if (v.assigneeId !== null && !whole(v.assigneeId)) return { ok: false, reason: "assigneeId must be a record number, or null to take the person off" };
  return { ok: true, value: { caseId: v.caseId, assigneeId: v.assigneeId as number | null } };
}
export function checkResolveInput(v: unknown): Checked<{ caseId: number; resolution: string }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = only(v, ["caseId", "resolution"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.caseId)) return { ok: false, reason: "caseId must be a record number" };
  const r = text(v.resolution, "resolution", 300); if (!r.ok) return r;
  return { ok: true, value: { caseId: v.caseId, resolution: r.value } };
}

export interface CaseView {
  id: number; partyId: number; partyName: string; description: string; siteAddress: string | null; mapPin: string | null; /** Where to go: its own address or spot, or else the customer's, as with a job. */ place: Place | null; jobId: number | null;
  assigneeId: number | null; assigneeName: string | null; status: "open" | "resolved"; resolution: string | null; openedAt: string; daysOpen: number | null;
}
interface Folded { id: number; partyId: number; description: string; siteAddress: string | null; mapPin: string | null; jobId: number | null; assigneeId: number | null; resolution: string | null; openedAt: string }

async function foldAll(env: Env): Promise<Folded[]> {
  const rows = await many<{ id: number; party_id: number; event_id: number }>(env, "SELECT id, party_id, event_id FROM eng_case ORDER BY id");
  if (rows.length === 0) return [];
  const byCreate = new Map<number, Folded>(), byId = new Map<number, Folded>();
  const events = await many<{ id: number; type: string; reason: string | null; payload_json: string; occurred_at: string }>(env, `SELECT id, type, reason, payload_json, occurred_at FROM eng_event WHERE type IN (${CASE_EVENTS.map(() => "?").join(", ")}) ORDER BY id`, ...CASE_EVENTS);
  const parse = (s: string): Record<string, unknown> => { try { const p = JSON.parse(s); return isObj(p) ? p : {}; } catch { return {}; } };
  for (const r of rows) { const f: Folded = { id: r.id, partyId: r.party_id, description: "", siteAddress: null, mapPin: null, jobId: null, assigneeId: null, resolution: null, openedAt: "" }; byCreate.set(r.event_id, f); byId.set(r.id, f); }
  for (const e of events) {
    const p = parse(e.payload_json);
    if (e.type === "case.opened") {
      const f = byCreate.get(e.id); if (!f) continue;
      f.description = typeof p.description === "string" ? p.description : ""; f.siteAddress = typeof p.siteAddress === "string" ? p.siteAddress : null; f.mapPin = typeof p.mapPin === "string" ? p.mapPin : null;
      f.jobId = typeof p.jobId === "number" ? p.jobId : null; f.assigneeId = typeof p.assigneeId === "number" ? p.assigneeId : null; f.openedAt = e.occurred_at;
      continue;
    }
    const f = typeof p.caseId === "number" ? byId.get(p.caseId) : undefined;
    if (!f) continue;
    if (e.type === "case.edited" && isObj(p.changes)) {
      if (typeof p.changes.description === "string") f.description = p.changes.description;
      if (typeof p.changes.siteAddress === "string") { if (p.changes.siteAddress !== f.siteAddress) f.mapPin = null; f.siteAddress = p.changes.siteAddress; }   // a new address: the old spot is not there
      if (typeof p.changes.mapPin === "string") f.mapPin = p.changes.mapPin;
    } else if (e.type === "case.assigned") f.assigneeId = typeof p.assigneeId === "number" ? p.assigneeId : null;
    else if (e.type === "case.resolved") f.resolution = e.reason ?? "";
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}
const daysBetween = (from: string, to: string): number => Math.max(0, Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000));

export interface CaseFilter { status?: "open" | "resolved" | "any"; partyId?: number; assigneeId?: number; q?: string; limit?: number; /** Every one, for finder.ts, which pages for itself. */ all?: boolean }
/** Open cases oldest first (the longest waiting is first), resolved ones newest first. `today` is the business's own date. */
export async function allCases(env: Env, filter: CaseFilter, today: string): Promise<{ cases: CaseView[]; truncated: boolean; openCount: number }> {
  const want = filter.status ?? "open";
  const words = String(filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  const people = await allProfiles(env), names = new Map(people.map((p) => [p.id, p.name])), contact = new Map(people.map((p) => [p.id, p.contact]));
  const placeOf = (f: Folded): Place | null => { if (f.siteAddress || f.mapPin) return { address: f.siteAddress, pin: f.mapPin, theirs: false }; const c = contact.get(f.partyId); return c?.address || c?.mapPin ? { address: c.address ?? null, pin: c.mapPin ?? null, theirs: true } : null; };
  const out: CaseView[] = [];
  let openCount = 0;
  for (const f of await foldAll(env)) {
    const status = f.resolution === null ? "open" : "resolved";
    if (status === "open") openCount += 1;
    if (want !== "any" && want !== status) continue;
    if (filter.partyId !== undefined && f.partyId !== filter.partyId) continue;
    if (filter.assigneeId !== undefined && f.assigneeId !== filter.assigneeId) continue;
    const hay = [f.description, f.siteAddress, names.get(f.partyId)].filter(Boolean).join(" ").toLowerCase();
    if (!words.every((w) => hay.includes(w))) continue;
    out.push({ id: f.id, partyId: f.partyId, partyName: names.get(f.partyId) ?? `Customer #${f.partyId}`, description: f.description, siteAddress: f.siteAddress, mapPin: f.mapPin, place: placeOf(f), jobId: f.jobId, assigneeId: f.assigneeId, assigneeName: f.assigneeId === null ? null : names.get(f.assigneeId) ?? `Person #${f.assigneeId}`, status, resolution: f.resolution, openedAt: f.openedAt, daysOpen: status === "open" ? daysBetween(f.openedAt, today) : null });
  }
  out.sort((a, b) => (a.status === b.status ? (a.status === "open" ? a.id - b.id : b.id - a.id) : a.status === "open" ? -1 : 1));
  const limit = filter.all ? Number.POSITIVE_INFINITY : Math.min(Math.max(filter.limit ?? 50, 1), MAX_CASES);
  return { cases: out.slice(0, limit), truncated: out.length > limit, openCount };
}

async function openCase(env: Env, caseId: number): Promise<Folded> {
  const f = (await foldAll(env)).find((x) => x.id === caseId);
  if (!f) throw new EngineError("not_found", "There is no such case.");
  if (f.resolution !== null) throw new EngineError("invalid_state", "That case is already resolved. If it has come back, open a new one.");
  return f;
}

// ---- plans: the rules, run when a proposal is made and again when it is approved --------------------------------------------------------------------------------------------------------------------------
export async function planCase(env: Env, input: CaseInput): Promise<CaseInput> {
  const c = checkCaseInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const v = c.value;
  const p = await partyProfile(env, v.partyId);
  if (!p) throw new EngineError("not_found", "There is no such customer.");
  if (!p.roles.includes("customer")) throw new EngineError("invalid_state", `${p.name} is not a customer, so a case cannot be opened for them.`);
  if (v.jobId !== undefined) {
    const j = await one<{ party_id: number }>(env, "SELECT party_id FROM eng_job WHERE id = ?", v.jobId);
    if (!j) throw new EngineError("not_found", "There is no such job.");
    if (j.party_id !== v.partyId) throw new EngineError("invalid_state", `Job ${v.jobId} is not ${p.name}'s, so the case cannot be tied to it.`);
  }
  const same = (await foldAll(env)).find((f) => f.resolution === null && f.partyId === v.partyId && f.description.toLowerCase() === v.description.toLowerCase());
  if (same) throw new EngineError("duplicate", `There is already an open case like that for ${p.name} (case ${same.id}). Nothing was added.`);
  return v;
}
export async function planCaseAssign(env: Env, input: { caseId: number; assigneeId: number | null }): Promise<{ caseId: number; assigneeId: number | null; previousId: number | null }> {
  const c = checkCaseAssignInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await openCase(env, c.value.caseId);
  if (c.value.assigneeId !== null) {
    const p = await partyProfile(env, c.value.assigneeId);
    if (!p) throw new EngineError("not_found", "There is no such person to assign.");
    if (!p.roles.includes("installer")) throw new EngineError("invalid_state", `${p.name} is not an installer, so they cannot be put on a case. Add the role installer to their record first.`);
  }
  if (f.assigneeId === c.value.assigneeId) throw new EngineError("invalid_state", c.value.assigneeId === null ? "Nobody is on that case already." : "That person is already on that case. Nothing was changed.");
  return { caseId: f.id, assigneeId: c.value.assigneeId, previousId: f.assigneeId };
}
export async function planCaseEdit(env: Env, input: Record<string, unknown>): Promise<{ caseId: number; changes: { description?: string; siteAddress?: string; mapPin?: string } }> {
  const c = checkCaseEditInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await openCase(env, c.value.caseId);
  return { caseId: f.id, changes: c.value.changes };
}
export async function planResolve(env: Env, input: { caseId: number; resolution: string }): Promise<{ caseId: number; resolution: string }> {
  const c = checkResolveInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await openCase(env, c.value.caseId);
  return { caseId: f.id, resolution: c.value.resolution };
}

export async function verifyCases(env: Env, report: (code: string, detail: string) => void): Promise<void> {
  const ids = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_case")).map((r) => Number(r.id)));
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('case.edited', 'case.assigned', 'case.resolved')")) {
    let p: Record<string, unknown> = {}; try { const x = JSON.parse(e.payload_json); if (isObj(x)) p = x; } catch { /* reported as a malformed payload elsewhere */ }
    if (typeof p.caseId !== "number" || !ids.has(p.caseId)) report("case_inconsistent", `event ${e.id} (${e.type}) names a case that does not exist`);
  }
}
