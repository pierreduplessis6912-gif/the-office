// THE INBOX (docs/decisions/inbox.md, block 3 of docs/BLOCKS.md). What ARRIVES on any channel (a WhatsApp, an email, a text, a call note, a voice note, a photo) is kept in the words it arrived in as a FACT (message.received), and WHERE it
// belongs is a separate, later fact (message.matched): the newest match for a message is its current one. The engine matches only on what is CERTAIN: a sender's own phone number or email address that is exactly one customer's or supplier's
// on file, or a job the message itself names that belongs to that customer. A name alone is only a SUGGESTION, shown to a person; it is never recorded as a match until a person says so (basis "person"). Plain code, no model.
// What a viewer may find is DERIVED: a message matched to a customer or supplier is seen only by someone who may see that record; an unmatched one only by whoever manages the business. A hidden one answers like a missing one.
// This file reads and decides; facts.ts is the one place the events and rows are written.
import type { Env } from "../types";
import type { ViewerContext } from "./records";
import { recordView } from "./records";
import { allProfiles, type PartyProfile } from "./parties";

export const CHANNELS = ["whatsapp", "email", "sms", "call", "voice", "photo", "app"] as const;
export type Channel = typeof CHANNELS[number];
export const DIRECTIONS = ["in", "out"] as const;
export const MESSAGE_EVENT_TYPES = ["message.received", "message.matched"] as const;
export const MAX_BODY_CHARS = 8000;
export const MAX_LIST = 50;

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const first = <T>(env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).first<T>();

// ---- addresses: the same number or email written two ways must meet ----------------------------------------------------------------------------------------------------------------------------------------
/** A phone number reduced to its last nine digits (so +27 82 123 4567, 082 123 4567 and 27821234567 are one number); null when it has fewer than seven digits. */
export function phoneKey(raw: string): string | null {
  const digits = String(raw ?? "").replace(/\D+/g, "");
  return digits.length >= 7 ? digits.slice(-9) : null;
}
export const emailKey = (raw: string): string | null => { const v = String(raw ?? "").trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 120 ? v : null; };
/** The address as the channel gave it, reduced to the key it is matched on: an email by its lower-case form, a phone by its last nine digits. */
export function addressKey(address: string | null): { kind: "email" | "phone"; key: string } | null {
  if (!address) return null;
  const e = emailKey(address); if (e) return { kind: "email", key: e };
  const p = phoneKey(address); return p ? { kind: "phone", key: p } : null;
}
const sq = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();

export interface Suggestion { partyId: number; partyName: string; why: "name" }
export interface MatchDecision { partyId: number | null; jobId: number | null; basis: "contact" | "said" | "person" | null; suggestions: Suggestion[] }

/** What the engine can be CERTAIN of about a sender and a body: the customer or supplier whose phone or email on file is exactly this sender's (only when exactly ONE party holds it), and a job the body names ("job 12", "job #12") that belongs to that party. A sender known only by name is a suggestion. */
export async function decide(env: Env, fromAddress: string | null, fromName: string | null, body: string): Promise<MatchDecision> {
  const profiles = await allProfiles(env);
  const addr = addressKey(fromAddress);
  let partyId: number | null = null, basis: "contact" | null = null;
  if (addr) {
    const holders = profiles.filter((p: PartyProfile) => (addr.kind === "email" ? emailKey(p.contact.email ?? "") : phoneKey(p.contact.phone ?? "")) === addr.key);
    if (holders.length === 1) { partyId = holders[0].id; basis = "contact"; }
  }
  const suggestions: Suggestion[] = [];
  if (partyId === null && fromName && sq(fromName)) {
    for (const p of profiles) if (sq(p.name) === sq(fromName)) suggestions.push({ partyId: p.id, partyName: p.name, why: "name" });
  }
  let jobId: number | null = null;
  if (partyId !== null) {
    const m = /\bjob\s*#?\s*(\d{1,9})\b/i.exec(body);
    if (m) {
      const row = await first<{ id: number }>(env, "SELECT id FROM eng_job WHERE id = ? AND party_id = ?", Number(m[1]), partyId);
      if (row) jobId = row.id;
    }
  }
  return { partyId, jobId, basis: partyId !== null ? (jobId !== null ? "contact" : basis) : null, suggestions: partyId === null ? suggestions : [] };
}

// ---- the facts, folded ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface MessageInfo {
  id: number; channel: Channel; direction: "in" | "out"; fromName: string | null; fromAddress: string | null; subject: string | null; body: string; receivedAt: string;
  recordedBy: string | null; eventId: number; captureId: number | null; files: { name: string; mime: string; size: number }[];
  match: { partyId: number | null; jobId: number | null; basis: "contact" | "said" | "person"; by: string | null; at: string } | null;
}
interface Row { id: number; channel: string; direction: string; from_name: string | null; from_address: string | null; subject: string | null; body: string; received_at: string; event_id: number; actor_email: string | null; capture_id: number | null; payload_json: string }

/** The files the message's own event says were kept with it (an email's attachments), in order. */
export function filesOf(payloadJson: string): { name: string; mime: string; size: number; key: string }[] {
  try { const f = (JSON.parse(payloadJson) as { files?: unknown }).files; return Array.isArray(f) ? f.filter((x) => x && typeof x.key === "string" && typeof x.name === "string") : []; } catch { return []; }
}

async function load(env: Env, where: string, ...binds: unknown[]): Promise<MessageInfo[]> {
  const rows = await many<Row>(env, `SELECT m.id, m.channel, m.direction, m.from_name, m.from_address, m.subject, m.body, m.received_at, m.event_id, e.actor_email, e.capture_id, e.payload_json FROM eng_message m JOIN eng_event e ON e.id = m.event_id ${where} ORDER BY m.id DESC`, ...binds);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const matches = await many<{ message_id: number; party_id: number | null; job_id: number | null; basis: string; actor_email: string | null; occurred_at: string }>(env,
    `SELECT x.message_id, x.party_id, x.job_id, x.basis, e.actor_email, e.occurred_at FROM eng_message_match x JOIN eng_event e ON e.id = x.event_id WHERE x.message_id IN (SELECT value FROM json_each(?)) ORDER BY x.id`, JSON.stringify(ids));   // one list, never one parameter each: the database takes at most 100
  const current = new Map<number, MessageInfo["match"]>();
  for (const x of matches) current.set(x.message_id, { partyId: x.party_id, jobId: x.job_id, basis: x.basis as "contact" | "said" | "person", by: x.actor_email, at: x.occurred_at });   // later rows replace earlier ones
  return rows.map((r) => ({ id: r.id, channel: r.channel as Channel, direction: r.direction as "in" | "out", fromName: r.from_name, fromAddress: r.from_address, subject: r.subject, body: r.body, receivedAt: r.received_at, recordedBy: r.actor_email, eventId: r.event_id, captureId: r.capture_id, files: filesOf(r.payload_json).map(({ name, mime, size }) => ({ name, mime, size })), match: current.get(r.id) ?? null }));
}
export async function messageById(env: Env, id: number): Promise<MessageInfo | null> { return (await load(env, "WHERE m.id = ?", id))[0] ?? null; }

/** Whether this viewer may see this message. A hidden one answers exactly like a missing one. */
export async function mayView(env: Env, viewer: ViewerContext, m: MessageInfo): Promise<boolean> {
  if (viewer.perms.has("business.manage")) return true;
  if (!m.match || m.match.partyId === null) return false;
  return (await recordView(env, viewer, { kind: "party", id: m.match.partyId })) !== null;
}

export interface Find { id?: number; all?: true; partyId?: number; jobId?: number; status?: "matched" | "unmatched" | "all"; channel?: Channel; q?: string; limit?: number }
/** The messages this viewer may see, newest first. Words in q must ALL appear (as plain text, any case) in the body, subject or sender's name. */
export async function findMessages(env: Env, viewer: ViewerContext, f: Find): Promise<{ messages: MessageInfo[]; truncated: boolean; unmatchedCount: number }> {
  const clauses: string[] = [], binds: unknown[] = [];
  if (f.id !== undefined) { clauses.push("m.id = ?"); binds.push(f.id); }
  if (f.channel) { clauses.push("m.channel = ?"); binds.push(f.channel); }
  for (const w of String(f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)) { clauses.push("(lower(m.body) LIKE ? OR lower(coalesce(m.subject,'')) LIKE ? OR lower(coalesce(m.from_name,'')) LIKE ?)"); const like = `%${w.replace(/[%_]/g, "")}%`; binds.push(like, like, like); }
  const all = await load(env, clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", ...binds);
  const seen: MessageInfo[] = [], cache = new Map<string, boolean>();
  let unmatchedCount = 0;
  for (const m of all) {
    const key = m.match?.partyId != null ? `p${m.match.partyId}` : "none";
    let ok = cache.get(key); if (ok === undefined) { ok = await mayView(env, viewer, m); cache.set(key, ok); }
    if (!ok) continue;
    if (!m.match || m.match.partyId === null) unmatchedCount++;
    seen.push(m);
  }
  const wanted = seen.filter((m) => {
    const matched = !!m.match && m.match.partyId !== null;
    if (f.status === "matched" && !matched) return false;
    if (f.status === "unmatched" && matched) return false;
    if (f.partyId !== undefined && m.match?.partyId !== f.partyId) return false;
    if (f.jobId !== undefined && m.match?.jobId !== f.jobId) return false;
    return true;
  });
  const limit = f.all ? wanted.length : Math.min(Math.max(f.limit ?? MAX_LIST, 1), MAX_LIST);
  return { messages: wanted.slice(0, limit), truncated: wanted.length > limit, unmatchedCount };
}

/** The events of a customer's messages, for the customer's history. */
export async function messageEventIds(env: Env, partyId: number): Promise<number[]> {
  const rows = await many<{ message_id: number; event_id: number }>(env, "SELECT message_id, event_id FROM eng_message_match WHERE party_id = ?", partyId);
  const msgIds = [...new Set(rows.map((r) => r.message_id))];
  if (!msgIds.length) return rows.map((r) => r.event_id);
  const own = await many<{ event_id: number }>(env, `SELECT event_id FROM eng_message WHERE id IN (SELECT value FROM json_each(?))`, JSON.stringify(msgIds));
  return [...own.map((r) => r.event_id), ...rows.map((r) => r.event_id)];
}
