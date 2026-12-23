// LEADS (docs/decisions/leads.md, block 4): someone who asked about work and is not yet a customer. RULES and READS live here; the INSERTS live in facts.ts (the one write path).
// A lead is a row in eng_lead made by one lead.created event (name, contact, source, what they want, a rough value). Its stage moves forward by lead.advanced events, and a lead.won (naming the customer it became)
// or lead.lost (with a reason) closes it. Nothing is edited: the stage and status are DERIVED by folding the events in order. A lead never counts in any figure: a rough value is a note, not a quotation.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { partyProfile } from "./parties";

const one = <T>(env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).first<T>();
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

export const LEAD_EVENTS = ["lead.created", "lead.edited", "lead.advanced", "lead.won", "lead.lost"] as const;
export const STAGES = ["new", "contacted", "quoted"] as const;
export type Stage = typeof STAGES[number];
export interface LeadInput { name: string; phone?: string; email?: string; source?: string; description?: string; estimateMinor?: number }
export const MAX_LEADS = 100;
const LEAD_FIELDS = ["name", "phone", "email", "source", "description", "estimateMinor"] as const;
/** A correction to an open lead: its number and ONLY the fields that change, each checked exactly as when the lead is made. Nothing is cleared: a field is replaced, never emptied. */
export function checkLeadEditInput(v: unknown): Checked<{ leadId: number; changes: Partial<LeadInput> }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const { leadId, ...rest } = v;
  if (!whole(leadId)) return { ok: false, reason: "leadId must be a record number" };
  const keys = Object.keys(rest);
  if (keys.length === 0) return { ok: false, reason: "say what is to change" };
  const c = checkLeadInput({ name: "Placeholder Name", ...rest }); if (!c.ok) return c;
  const changes: Record<string, unknown> = {};
  for (const k of keys) if ((LEAD_FIELDS as readonly string[]).includes(k)) changes[k] = (c.value as unknown as Record<string, unknown>)[k];
  return { ok: true, value: { leadId, changes: changes as Partial<LeadInput> } };
}

const text = (v: unknown, label: string, max: number): Checked<string> => {
  if (typeof v !== "string" || !v.trim()) return { ok: false, reason: `${label} must be text` };
  const t = v.trim().replace(/\s+/g, " ");
  return t.length > max ? { ok: false, reason: `${label} must be at most ${max} characters` } : { ok: true, value: t };
};

export function checkLeadInput(v: unknown): Checked<LeadInput> {
  if (!isObj(v)) return { ok: false, reason: "the lead must be an object" };
  const stray = Object.keys(v).find((k) => !["name", "phone", "email", "source", "description", "estimateMinor"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of a lead` };
  const n = text(v.name, "name", 120); if (!n.ok) return n;
  // a name that is only the words for the thing ("new lead", "a customer") is the person NOT giving a name: refused, never recorded as the name (pack model run, 2026-12-02: the model read "New lead" as a name)
  if (n.value.toLowerCase().split(/[^a-z]+/).filter(Boolean).every((w) => ["new", "a", "an", "the", "lead", "leads", "enquiry", "inquiry", "customer", "client", "someone", "somebody", "person", "unknown", "name"].includes(w))) return { ok: false, reason: "a lead needs the person's own name" };
  const out: LeadInput = { name: n.value };
  for (const [k, max] of [["phone", 40], ["email", 120], ["source", 60], ["description", 300]] as const) {
    if (v[k] !== undefined) { const t = text(v[k], k, max); if (!t.ok) return t; out[k] = t.value; }
  }
  if (out.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) return { ok: false, reason: "email must look like an email address" };
  if (v.estimateMinor !== undefined) { if (!whole(v.estimateMinor)) return { ok: false, reason: "estimateMinor must be a whole number of cents, more than nothing" }; out.estimateMinor = v.estimateMinor; }
  return { ok: true, value: out };
}
export function checkAdvanceInput(v: unknown): Checked<{ leadId: number; stage: Stage }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["leadId", "stage"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.leadId)) return { ok: false, reason: "leadId must be a record number" };
  if (typeof v.stage !== "string" || !(STAGES as readonly string[]).includes(v.stage)) return { ok: false, reason: `stage must be one of ${STAGES.join(", ")}` };
  return { ok: true, value: { leadId: v.leadId, stage: v.stage as Stage } };
}
export function checkWinInput(v: unknown): Checked<{ leadId: number; partyId: number }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["leadId", "partyId"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.leadId)) return { ok: false, reason: "leadId must be a record number" };
  if (!whole(v.partyId)) return { ok: false, reason: "partyId must be a record number" };
  return { ok: true, value: { leadId: v.leadId, partyId: v.partyId } };
}
export function checkLoseInput(v: unknown): Checked<{ leadId: number; reason: string }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["leadId", "reason"].includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  if (!whole(v.leadId)) return { ok: false, reason: "leadId must be a record number" };
  const r = text(v.reason, "reason", 200); if (!r.ok) return r;
  return { ok: true, value: { leadId: v.leadId, reason: r.value } };
}

export interface LeadView {
  id: number; name: string; phone: string | null; email: string | null; source: string | null; description: string | null; estimateMinor: number | null;
  stage: Stage; status: "open" | "won" | "lost"; partyId: number | null; partyName: string | null; lostReason: string | null; createdAt: string;
}
interface Folded { id: number; name: string; phone: string | null; email: string | null; source: string | null; description: string | null; estimateMinor: number | null; stage: Stage; won: number | null; lost: string | null; createdAt: string }

async function foldAll(env: Env): Promise<Folded[]> {
  const rows = await many<{ id: number; event_id: number }>(env, "SELECT id, event_id FROM eng_lead ORDER BY id");
  if (rows.length === 0) return [];
  const byCreate = new Map<number, Folded>(), byId = new Map<number, Folded>();
  const events = await many<{ id: number; type: string; reason: string | null; payload_json: string; occurred_at: string }>(env, `SELECT id, type, reason, payload_json, occurred_at FROM eng_event WHERE type IN (${LEAD_EVENTS.map(() => "?").join(", ")}) ORDER BY id`, ...LEAD_EVENTS);
  const parse = (s: string): Record<string, unknown> => { try { const p = JSON.parse(s); return isObj(p) ? p : {}; } catch { return {}; } };
  const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
  for (const r of rows) { const f: Folded = { id: r.id, name: "", phone: null, email: null, source: null, description: null, estimateMinor: null, stage: "new", won: null, lost: null, createdAt: "" }; byCreate.set(r.event_id, f); byId.set(r.id, f); }
  for (const e of events) {
    const p = parse(e.payload_json);
    if (e.type === "lead.created") {
      const f = byCreate.get(e.id); if (!f) continue;
      f.name = str(p.name) ?? ""; f.phone = str(p.phone); f.email = str(p.email); f.source = str(p.source); f.description = str(p.description);
      f.estimateMinor = typeof p.estimateMinor === "number" ? p.estimateMinor : null; f.createdAt = e.occurred_at;
      continue;
    }
    const f = typeof p.leadId === "number" ? byId.get(p.leadId) : undefined;
    if (!f) continue;
    if (e.type === "lead.edited" && isObj(p.changes)) {
      const c = p.changes;
      if (typeof c.name === "string") f.name = c.name;
      for (const k of ["phone", "email", "source", "description"] as const) if (typeof c[k] === "string") f[k] = c[k] as string;
      if (typeof c.estimateMinor === "number") f.estimateMinor = c.estimateMinor;
    } else if (e.type === "lead.advanced" && typeof p.stage === "string" && (STAGES as readonly string[]).includes(p.stage)) f.stage = p.stage as Stage;
    else if (e.type === "lead.won" && typeof p.partyId === "number") f.won = p.partyId;
    else if (e.type === "lead.lost") f.lost = e.reason ?? "";
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export interface LeadFilter { status?: "open" | "won" | "lost" | "any"; stage?: Stage; q?: string; limit?: number; /** Every one, for finder.ts, which pages for itself. */ all?: boolean }
export async function allLeads(env: Env, filter: LeadFilter): Promise<{ leads: LeadView[]; truncated: boolean; pipeline: Record<Stage, { count: number; estimateMinor: number }> }> {
  const want = filter.status ?? "open";
  const words = String(filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  const pipeline = { new: { count: 0, estimateMinor: 0 }, contacted: { count: 0, estimateMinor: 0 }, quoted: { count: 0, estimateMinor: 0 } } as Record<Stage, { count: number; estimateMinor: number }>;
  const names = new Map<number, string>();
  const out: LeadView[] = [];
  for (const f of await foldAll(env)) {
    const status = f.won !== null ? "won" : f.lost !== null ? "lost" : "open";
    if (status === "open") { pipeline[f.stage].count += 1; pipeline[f.stage].estimateMinor += f.estimateMinor ?? 0; }
    if (want !== "any" && want !== status) continue;
    if (filter.stage !== undefined && f.stage !== filter.stage) continue;
    const hay = [f.name, f.phone, f.email, f.source, f.description].filter(Boolean).join(" ").toLowerCase();
    if (!words.every((w) => hay.includes(w))) continue;
    let partyName: string | null = null;
    if (f.won !== null) { if (!names.has(f.won)) names.set(f.won, (await partyProfile(env, f.won))?.name ?? `Customer #${f.won}`); partyName = names.get(f.won) as string; }
    out.push({ id: f.id, name: f.name, phone: f.phone, email: f.email, source: f.source, description: f.description, estimateMinor: f.estimateMinor, stage: f.stage, status, partyId: f.won, partyName, lostReason: f.lost, createdAt: f.createdAt });
  }
  out.sort((a, b) => b.id - a.id);
  const limit = filter.all ? Number.POSITIVE_INFINITY : Math.min(Math.max(filter.limit ?? 50, 1), MAX_LEADS);
  return { leads: out.slice(0, limit), truncated: out.length > limit, pipeline };
}

async function openLead(env: Env, leadId: number): Promise<Folded> {
  if (!(await one(env, "SELECT 1 AS ok FROM eng_lead WHERE id = ?", leadId))) throw new EngineError("not_found", "There is no such lead.");
  const f = (await foldAll(env)).find((x) => x.id === leadId);
  if (!f) throw new EngineError("not_found", "There is no such lead.");
  if (f.won !== null) throw new EngineError("invalid_state", `${f.name} was already won, so that lead is closed.`);
  if (f.lost !== null) throw new EngineError("invalid_state", `${f.name} was already lost, so that lead is closed.`);
  return f;
}

// ---- plans: the rules, run when a proposal is made and again when it is approved --------------------------------------------------------------------------------------------------------------------------
export async function planLead(env: Env, input: LeadInput): Promise<LeadInput> {
  const c = checkLeadInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const same = (await foldAll(env)).find((f) => f.won === null && f.lost === null && f.name.toLowerCase() === c.value.name.toLowerCase());
  if (same) throw new EngineError("duplicate", `There is already an open lead for ${same.name} (lead ${same.id}). Nothing was added.`);
  return c.value;
}
export async function planAdvance(env: Env, input: { leadId: number; stage: Stage }): Promise<{ leadId: number; stage: Stage; previous: Stage }> {
  const c = checkAdvanceInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await openLead(env, c.value.leadId);
  if (STAGES.indexOf(c.value.stage) <= STAGES.indexOf(f.stage)) throw new EngineError("invalid_state", `${f.name} is already at ${f.stage}; a lead only moves forward. Nothing was changed.`);
  return { leadId: f.id, stage: c.value.stage, previous: f.stage };
}
export async function planWin(env: Env, input: { leadId: number; partyId: number }): Promise<{ leadId: number; partyId: number }> {
  const c = checkWinInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await openLead(env, c.value.leadId);
  const p = await partyProfile(env, c.value.partyId);
  if (!p) throw new EngineError("not_found", "There is no such customer.");
  if (!p.roles.includes("customer")) throw new EngineError("invalid_state", `${p.name} is not a customer yet. Make them a customer first, then say ${f.name} became them.`);
  return { leadId: f.id, partyId: p.id };
}
export async function planLeadEdit(env: Env, input: { leadId: number; changes?: unknown } & Record<string, unknown>): Promise<{ leadId: number; changes: Partial<LeadInput> }> {
  const c = checkLeadEditInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await openLead(env, c.value.leadId);
  const nm = c.value.changes.name;
  const same = nm === undefined ? undefined : (await foldAll(env)).find((x) => x.id !== f.id && x.won === null && x.lost === null && x.name.toLowerCase() === nm.toLowerCase());
  if (same) throw new EngineError("duplicate", `There is already an open lead for ${same.name} (lead ${same.id}). Nothing was changed.`);
  return { leadId: f.id, changes: c.value.changes };
}
export async function planLose(env: Env, input: { leadId: number; reason: string }): Promise<{ leadId: number; reason: string }> {
  const c = checkLoseInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await openLead(env, c.value.leadId);
  return { leadId: f.id, reason: c.value.reason };
}

export async function verifyLeads(env: Env, report: (code: string, detail: string) => void): Promise<void> {
  const ids = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_lead")).map((r) => Number(r.id)));
  const parties = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_party")).map((r) => Number(r.id)));
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('lead.edited', 'lead.advanced', 'lead.won', 'lead.lost')")) {
    let p: Record<string, unknown> = {}; try { const x = JSON.parse(e.payload_json); if (isObj(x)) p = x; } catch { /* reported as a malformed payload elsewhere */ }
    if (typeof p.leadId !== "number" || !ids.has(p.leadId)) report("lead_inconsistent", `event ${e.id} (${e.type}) names a lead that does not exist`);
    if (e.type === "lead.won" && (typeof p.partyId !== "number" || !parties.has(p.partyId))) report("lead_inconsistent", `event ${e.id} (lead.won) names a customer that does not exist`);
  }
}
