// THE HISTORY OF ONE RECORD (docs/decisions/history.md): everything that was ever recorded about one lead, service case, or vehicle or tool, in the order it happened, in plain words, with who recorded it. It is read straight from the
// events the record is folded from, so a correction shows next to what it corrected and nothing is summarised away. Read-only; it decides nothing and adds nothing.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { allProfiles } from "./parties";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const one = <T>(env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).first<T>();
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export const HISTORY_KINDS = ["lead", "case", "asset"] as const;
export type HistoryKind = typeof HISTORY_KINDS[number];
export interface HistoryEntry { at: string; by: string | null; type: string; text: string }
export interface RecordHistory { kind: HistoryKind; id: number; entries: HistoryEntry[] }

const TABLE: Record<HistoryKind, { table: string; key: string; types: string[] }> = {
  lead: { table: "eng_lead", key: "leadId", types: ["lead.created", "lead.edited", "lead.advanced", "lead.won", "lead.lost"] },
  case: { table: "eng_case", key: "caseId", types: ["case.opened", "case.edited", "case.assigned", "case.resolved"] },
  asset: { table: "eng_asset", key: "assetId", types: ["asset.registered", "asset.edited", "asset.serviced", "asset.retired"] },
};
const LABEL: Record<string, string> = { name: "name", phone: "phone", email: "email", source: "source", description: "description", estimateMinor: "rough value", siteAddress: "site", kind: "kind", identifier: "number", serviceEveryDays: "service interval" };
const cut = (s: unknown, n = 120): string => (typeof s === "string" ? (s.length > n ? s.slice(0, n - 1) + "…" : s) : "");

export async function historyOf(env: Env, kind: HistoryKind, id: number): Promise<RecordHistory> {
  const t = TABLE[kind];
  const row = await one<{ id: number; event_id: number }>(env, `SELECT id, event_id FROM ${t.table} WHERE id = ?`, id);
  if (!row) throw new EngineError("not_found", `There is no such ${kind === "asset" ? "vehicle or tool" : kind === "case" ? "service case" : "lead"}.`);
  const names = new Map((await allProfiles(env)).map((p) => [p.id, p.name]));
  const events = await many<{ id: number; type: string; actor_email: string | null; reason: string | null; payload_json: string; occurred_at: string }>(env, `SELECT id, type, actor_email, reason, payload_json, occurred_at FROM eng_event WHERE type IN (${t.types.map(() => "?").join(", ")}) ORDER BY id`, ...t.types);
  const entries: HistoryEntry[] = [];
  for (const e of events) {
    let p: Record<string, unknown> = {}; try { const x = JSON.parse(e.payload_json); if (isObj(x)) p = x; } catch { /* a malformed payload is the integrity verifier's to report */ }
    const created = e.id === Number(row.event_id);
    if (!created && p[t.key] !== id) continue;
    const changed = isObj(p.changes) ? Object.keys(p.changes).map((k) => LABEL[k] ?? k).join(", ") : "";
    let text: string;
    switch (e.type) {
      case "lead.created": text = `Noted as a lead: ${cut(p.name)}${p.description ? ` (${cut(p.description)})` : ""}`; break;
      case "lead.advanced": text = `Moved along to ${cut(p.stage)}`; break;
      case "lead.won": text = `Became a customer${typeof p.partyId === "number" && names.get(p.partyId) ? `: ${names.get(p.partyId)}` : ""}`; break;
      case "lead.lost": text = `Did not go ahead${e.reason ? `: ${cut(e.reason)}` : ""}`; break;
      case "case.opened": text = `Opened: ${cut(p.description)}`; break;
      case "case.assigned": text = typeof p.assigneeId === "number" ? `${names.get(p.assigneeId) ?? "Someone"} was put on it` : "Whoever was on it was taken off"; break;
      case "case.resolved": text = `Resolved${e.reason ? `: ${cut(e.reason)}` : ""}`; break;
      case "asset.registered": text = `Registered: ${cut(p.name)}${p.kind ? ` (${cut(p.kind, 20)})` : ""}`; break;
      case "asset.serviced": text = `Serviced on ${cut(p.on, 10)}${p.note ? `: ${cut(p.note)}` : ""}`; break;
      case "asset.retired": text = `Retired${e.reason ? `: ${cut(e.reason)}` : ""}`; break;
      default: text = changed ? `Details corrected: ${changed}` : "Details corrected";
    }
    entries.push({ at: e.occurred_at, by: e.actor_email, type: e.type, text });
  }
  return { kind, id, entries };
}
