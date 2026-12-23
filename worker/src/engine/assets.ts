// ASSETS AND MAINTENANCE (docs/decisions/assets.md, block 4): something the business owns and keeps going (a van, a saw, a laser measure) and when it next needs servicing. RULES and READS live here; INSERTS in facts.ts.
// An asset is a row in eng_asset made by one asset.registered event (name, kind, identifier such as a registration or serial number, how often it is serviced, the date it was got). asset.serviced records a service;
// asset.retired (with a reason) takes it out of use. Nothing is edited: the last service and the next due date are DERIVED by folding the events. An asset's cost is NOT here: buying it is an ordinary expense or bill.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { checkDate } from "./quotations";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

export const ASSET_EVENTS = ["asset.registered", "asset.edited", "asset.serviced", "asset.retired"] as const;
export const KINDS = ["vehicle", "machine", "tool", "other"] as const;
export type Kind = typeof KINDS[number];
export interface AssetInput { name: string; kind: Kind; identifier?: string; serviceEveryDays?: number; since?: string }
export const MAX_ASSETS = 100;
/** A correction to a vehicle or tool in use: its name, kind, number or how often it is serviced. The date it was first on the books is not changed. Nothing is cleared. */
export function checkAssetEditInput(v: unknown): Checked<{ assetId: number; changes: Partial<AssetInput> }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const { assetId, ...rest } = v;
  if (!whole(assetId)) return { ok: false, reason: "assetId must be a record number" };
  const keys = Object.keys(rest);
  if (keys.length === 0) return { ok: false, reason: "say what is to change" };
  const stray = keys.find((k) => !["name", "kind", "identifier", "serviceEveryDays"].includes(k)); if (stray) return { ok: false, reason: `${stray} cannot be changed on an asset` };
  const c = checkAssetInput({ name: "Placeholder", kind: "other", ...rest }); if (!c.ok) return c;
  const changes: Record<string, unknown> = {};
  for (const k of keys) changes[k] = (c.value as unknown as Record<string, unknown>)[k];
  return { ok: true, value: { assetId, changes: changes as Partial<AssetInput> } };
}
export const DUE_SOON_DAYS = 7;

const text = (v: unknown, label: string, max: number): Checked<string> => {
  if (typeof v !== "string" || !v.trim()) return { ok: false, reason: `${label} must be text` };
  const t = v.trim().replace(/\s+/g, " ");
  return t.length > max ? { ok: false, reason: `${label} must be at most ${max} characters` } : { ok: true, value: t };
};
const only = (v: Record<string, unknown>, keys: string[]): string | undefined => Object.keys(v).find((k) => !keys.includes(k));
export const addDays = (iso: string, n: number): string => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function checkAssetInput(v: unknown): Checked<AssetInput> {
  if (!isObj(v)) return { ok: false, reason: "the asset must be an object" };
  const s = only(v, ["name", "kind", "identifier", "serviceEveryDays", "since"]); if (s) return { ok: false, reason: `${s} is not a field of an asset` };
  const n = text(v.name, "name", 120); if (!n.ok) return n;
  if (typeof v.kind !== "string" || !(KINDS as readonly string[]).includes(v.kind)) return { ok: false, reason: `kind must be one of ${KINDS.join(", ")}` };
  const out: AssetInput = { name: n.value, kind: v.kind as Kind };
  if (v.identifier !== undefined) { const i = text(v.identifier, "identifier", 60); if (!i.ok) return i; out.identifier = i.value; }
  if (v.serviceEveryDays !== undefined) { if (!whole(v.serviceEveryDays) || v.serviceEveryDays > 3650) return { ok: false, reason: "serviceEveryDays must be a whole number of days from 1 to 3650" }; out.serviceEveryDays = v.serviceEveryDays; }
  if (v.since !== undefined) { const d = checkDate(v.since, "since"); if (!d.ok) return d; out.since = d.value; }
  return { ok: true, value: out };
}
export function checkServiceInput(v: unknown): Checked<{ assetId: number; on: string; note?: string }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = only(v, ["assetId", "on", "note"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.assetId)) return { ok: false, reason: "assetId must be a record number" };
  const d = checkDate(v.on, "on"); if (!d.ok) return d;
  const out: { assetId: number; on: string; note?: string } = { assetId: v.assetId, on: d.value };
  if (v.note !== undefined) { const n = text(v.note, "note", 200); if (!n.ok) return n; out.note = n.value; }
  return { ok: true, value: out };
}
export function checkRetireInput(v: unknown): Checked<{ assetId: number; reason: string }> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = only(v, ["assetId", "reason"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.assetId)) return { ok: false, reason: "assetId must be a record number" };
  const r = text(v.reason, "reason", 200); if (!r.ok) return r;
  return { ok: true, value: { assetId: v.assetId, reason: r.value } };
}

export interface AssetView {
  id: number; name: string; kind: Kind; identifier: string | null; serviceEveryDays: number | null; since: string; lastServicedOn: string | null; nextServiceDue: string | null;
  daysToService: number | null; serviceState: "ok" | "due_soon" | "overdue" | "not_scheduled"; status: "active" | "retired"; retiredBecause: string | null;
}
interface Folded { id: number; name: string; kind: Kind; identifier: string | null; every: number | null; since: string; last: string | null; retired: string | null }

async function foldAll(env: Env): Promise<Folded[]> {
  const rows = await many<{ id: number; event_id: number }>(env, "SELECT id, event_id FROM eng_asset ORDER BY id");
  if (rows.length === 0) return [];
  const byCreate = new Map<number, Folded>(), byId = new Map<number, Folded>();
  const events = await many<{ id: number; type: string; reason: string | null; payload_json: string; occurred_at: string }>(env, `SELECT id, type, reason, payload_json, occurred_at FROM eng_event WHERE type IN (${ASSET_EVENTS.map(() => "?").join(", ")}) ORDER BY id`, ...ASSET_EVENTS);
  const parse = (s: string): Record<string, unknown> => { try { const p = JSON.parse(s); return isObj(p) ? p : {}; } catch { return {}; } };
  for (const r of rows) { const f: Folded = { id: r.id, name: "", kind: "other", identifier: null, every: null, since: "", last: null, retired: null }; byCreate.set(r.event_id, f); byId.set(r.id, f); }
  for (const e of events) {
    const p = parse(e.payload_json);
    if (e.type === "asset.registered") {
      const f = byCreate.get(e.id); if (!f) continue;
      f.name = typeof p.name === "string" ? p.name : ""; f.kind = (KINDS as readonly string[]).includes(String(p.kind)) ? (p.kind as Kind) : "other";
      f.identifier = typeof p.identifier === "string" ? p.identifier : null; f.every = typeof p.serviceEveryDays === "number" ? p.serviceEveryDays : null;
      f.since = typeof p.since === "string" ? p.since : e.occurred_at.slice(0, 10);
      continue;
    }
    const f = typeof p.assetId === "number" ? byId.get(p.assetId) : undefined;
    if (!f) continue;
    if (e.type === "asset.edited" && isObj(p.changes)) {
      const c = p.changes;
      if (typeof c.name === "string") f.name = c.name;
      if (typeof c.kind === "string" && (KINDS as readonly string[]).includes(c.kind)) f.kind = c.kind as Kind;
      if (typeof c.identifier === "string") f.identifier = c.identifier;
      if (typeof c.serviceEveryDays === "number") f.every = c.serviceEveryDays;
    } else if (e.type === "asset.serviced" && typeof p.on === "string") f.last = f.last === null || p.on > f.last ? p.on : f.last;
    else if (e.type === "asset.retired") f.retired = e.reason ?? "";
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export interface AssetFilter { status?: "active" | "retired" | "any"; dueBy?: string; q?: string; limit?: number; /** Every one, for finder.ts, which pages for itself. */ all?: boolean }
/** Active assets with the soonest service first. `today` is the business's own date. */
export async function allAssets(env: Env, filter: AssetFilter, today: string): Promise<{ assets: AssetView[]; truncated: boolean; dueCount: number }> {
  const want = filter.status ?? "active";
  const words = String(filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  const out: AssetView[] = [];
  let dueCount = 0;
  for (const f of await foldAll(env)) {
    const status = f.retired === null ? "active" : "retired";
    const next = f.every === null ? null : addDays(f.last ?? f.since, f.every);
    const days = next === null ? null : daysBetween(today, next);
    const state = status === "retired" || next === null ? "not_scheduled" : days! < 0 ? "overdue" : days! <= DUE_SOON_DAYS ? "due_soon" : "ok";
    if (state === "overdue" || state === "due_soon") dueCount += 1;
    if (want !== "any" && want !== status) continue;
    if (filter.dueBy !== undefined && (next === null || status !== "active" || next > filter.dueBy)) continue;
    const hay = [f.name, f.identifier, f.kind].filter(Boolean).join(" ").toLowerCase();
    if (!words.every((w) => hay.includes(w))) continue;
    out.push({ id: f.id, name: f.name, kind: f.kind, identifier: f.identifier, serviceEveryDays: f.every, since: f.since, lastServicedOn: f.last, nextServiceDue: status === "active" ? next : null, daysToService: status === "active" ? days : null, serviceState: state, status, retiredBecause: f.retired });
  }
  out.sort((a, b) => (a.status !== b.status ? (a.status === "active" ? -1 : 1) : (a.nextServiceDue ?? "9999-12-31") === (b.nextServiceDue ?? "9999-12-31") ? a.id - b.id : (a.nextServiceDue ?? "9999-12-31") < (b.nextServiceDue ?? "9999-12-31") ? -1 : 1));
  const limit = filter.all ? Number.POSITIVE_INFINITY : Math.min(Math.max(filter.limit ?? 50, 1), MAX_ASSETS);
  return { assets: out.slice(0, limit), truncated: out.length > limit, dueCount };
}

export async function planAssetEdit(env: Env, input: Record<string, unknown>): Promise<{ assetId: number; changes: Partial<AssetInput> }> {
  const c = checkAssetEditInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await activeAsset(env, c.value.assetId);
  const nm = c.value.changes.name;
  const same = nm === undefined ? undefined : (await foldAll(env)).find((x) => x.id !== f.id && x.retired === null && x.name.toLowerCase() === nm.toLowerCase());
  if (same) throw new EngineError("duplicate", `There is already an asset called ${same.name} (asset ${same.id}). Nothing was changed.`);
  return { assetId: f.id, changes: c.value.changes };
}
async function activeAsset(env: Env, assetId: number): Promise<Folded> {
  const f = (await foldAll(env)).find((x) => x.id === assetId);
  if (!f) throw new EngineError("not_found", "There is no such asset.");
  if (f.retired !== null) throw new EngineError("invalid_state", `${f.name} has been retired, so that asset is closed.`);
  return f;
}

// ---- plans: the rules, run when a proposal is made and again when it is approved --------------------------------------------------------------------------------------------------------------------------
export async function planAsset(env: Env, input: AssetInput): Promise<AssetInput> {
  const c = checkAssetInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const same = (await foldAll(env)).find((f) => f.retired === null && f.name.toLowerCase() === c.value.name.toLowerCase());
  if (same) throw new EngineError("duplicate", `There is already an asset called ${same.name} (asset ${same.id}). Nothing was added.`);
  return c.value;
}
export async function planService(env: Env, input: { assetId: number; on: string; note?: string }): Promise<{ assetId: number; on: string; note?: string }> {
  const c = checkServiceInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await activeAsset(env, c.value.assetId);
  if (c.value.on < f.since) throw new EngineError("invalid_state", `${f.name} was got on ${f.since}, so it cannot have been serviced on ${c.value.on}.`);
  if (f.last !== null && c.value.on <= f.last) throw new EngineError("invalid_state", `${f.name} was already serviced on ${f.last}; a new service must be later. Nothing was recorded.`);
  return { assetId: f.id, on: c.value.on, ...(c.value.note ? { note: c.value.note } : {}) };
}
export async function planRetire(env: Env, input: { assetId: number; reason: string }): Promise<{ assetId: number; reason: string }> {
  const c = checkRetireInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  const f = await activeAsset(env, c.value.assetId);
  return { assetId: f.id, reason: c.value.reason };
}

export async function verifyAssets(env: Env, report: (code: string, detail: string) => void): Promise<void> {
  const ids = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_asset")).map((r) => Number(r.id)));
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('asset.edited', 'asset.serviced', 'asset.retired')")) {
    let p: Record<string, unknown> = {}; try { const x = JSON.parse(e.payload_json); if (isObj(x)) p = x; } catch { /* reported as a malformed payload elsewhere */ }
    if (typeof p.assetId !== "number" || !ids.has(p.assetId)) report("asset_inconsistent", `event ${e.id} (${e.type}) names an asset that does not exist`);
  }
}
