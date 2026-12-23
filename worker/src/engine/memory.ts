// THE BUSINESS'S MEMORY (docs/decisions/memory.md). What the owner says that is not a transaction: a note, a decision, an idea, a measurement, a promise. It is kept as a FACT with the event that made it
//   memory.noted     something was remembered (who said it, about which customer or document, in what words, and where it came from)
//   memory.voided    the business withdrew it (who, why); it stops being found, the history keeps it
// A memory is never edited: a correction is a new memory that says which one it replaces. What a viewer may find is DERIVED: a memory about a customer or a document is seen only by someone who may see that record (the same answer a missing record gives), a memory about nothing in particular only by its author and by whoever manages the business, and a memory that looks like pay or bank details only by whoever manages the business.
// Search is plain code, not judgment (constitution 13 to 15): words are tidied and reduced to a stem when they are INDEXED, a question is tidied the same way, and a synonym is a stored list that widens a word. Every word of a question must be found (in some form); a question the index cannot match returns nothing, never a guess.
// This file reads and decides; facts.ts is the one place the events and rows are written.
import type { Env } from "../types";
import type { ViewerContext } from "./records";
import { recordView } from "./records";

export const MEMORY_KINDS = ["note", "decision", "idea", "measurement", "promise"] as const;
export type MemoryKind = typeof MEMORY_KINDS[number];
export const SUBJECT_KINDS = ["party", "document"] as const;
export type SubjectKind = typeof SUBJECT_KINDS[number];
export const MEMORY_EVENT_TYPES = ["memory.noted", "memory.voided"] as const;
export const MAX_MEMORY_CHARS = 2000;
export const MAX_RESULTS = 25;

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {}; } catch { return {}; } };

// ---- words ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const STOP = new Set(["the","a","an","and","or","of","to","in","on","at","for","with","about","is","are","was","were","be","been","it","this","that","he","she","they","we","i","you","my","our","his","her","their","what","did","do","does","say","said","show","me","find","from","by","as","but","so","if","not","no","has","have","had","will","would","can","could","please","tell","any","all","there","when","where","who","which","how"]);

/** A word reduced to the part that matches its other forms: plural, -ing, -ed. Plain rules, applied the same way when indexing and when asking. */
export function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && /(ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);   // measure and measured meet at the same stem
  if (w.length > 3 && /(.)\1$/.test(w) && !/(ll|ss|zz)$/.test(w)) w = w.slice(0, -1);
  return w;
}

/** The words of a text: lower case, accents removed, split on anything that is not a letter or a digit, filler words dropped, each reduced to its stem. Order and repeats are dropped. */
export function terms(text: string): string[] {
  const plain = String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const out = new Set<string>();
  for (const raw of plain.split(/[^a-z0-9]+/)) {
    if (!raw || STOP.has(raw)) continue;
    if (raw.length < 2 && !/^[0-9]$/.test(raw)) continue;
    out.add(stem(raw));
  }
  return [...out];
}

// Synonyms are DATA: groups of words that mean the same thing in this trade. A question word is widened to its whole group; the group is not consulted when indexing. The owner will be able to add to it; until then it is this list.
export const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["quote", "quotation", "estimate", "quot"],
  ["customer", "client"],
  ["invoice", "bill", "account"],
  ["vinyl", "lvt", "plank"],
  ["grout", "grouting"],
  ["tile", "tiles", "tiling"],
  ["price", "cost", "rate"],
  ["deliver", "delivery", "drop"],
  ["measure", "measurement", "size", "dimension"],
  ["supplier", "vendor"],
  ["install", "installer", "fit", "fitting"],
  ["carpet", "carpeting"],
  ["blind", "blinds", "shutter"],
];
const GROUP_OF = new Map<string, string[]>();
for (const g of SYNONYM_GROUPS) { const stems = [...new Set(g.map(stem))]; for (const s of stems) GROUP_OF.set(s, stems); }

/** The forms a question word may be found as: itself and its synonyms. */
export function widen(term: string): string[] { return GROUP_OF.get(term) ?? [term]; }

// A memory that looks like pay or bank details is held back from everyone but whoever manages the business (the legacy system's rule, kept).
const SENSITIVE = /(\b(salary|wage|wages|payroll|iban|swift|account number|acc no|branch code|cvv|pin)\b|\b\d{8,}\b|\bR?\s?\d[\d ,.]*\s?(per|a|\/)\s?(hour|day|week|month|shift)\b)/i;
export function looksSensitive(text: string): boolean { return SENSITIVE.test(text); }

// ---- the facts, folded -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface MemoryInfo {
  id: number; eventId: number; kind: MemoryKind; text: string; sensitive: boolean;
  subject: { kind: SubjectKind; id: number } | null;
  author: string | null; at: string; channel: string | null; captureId: number | null;
  replaces: number | null; status: "active" | "voided"; voidedAt: string | null; voidedBy: string | null; reason: string | null;
}
interface Row { id: number; kind: string; subject_kind: string | null; subject_id: number | null; sensitive: number; event_id: number; occurred_at: string; actor_email: string | null; capture_id: number | null; payload_json: string }

async function load(env: Env, where: string, ...binds: unknown[]): Promise<MemoryInfo[]> {
  const rows = await many<Row>(env, `SELECT m.id, m.kind, m.subject_kind, m.subject_id, m.sensitive, m.event_id, e.occurred_at, e.actor_email, e.capture_id, e.payload_json FROM eng_memory m JOIN eng_event e ON e.id = m.event_id ${where} ORDER BY m.id DESC`, ...binds);
  if (!rows.length) return [];
  const voids = await many<{ occurred_at: string; actor_email: string | null; reason: string | null; payload_json: string }>(env, "SELECT occurred_at, actor_email, reason, payload_json FROM eng_event WHERE type = 'memory.voided' ORDER BY id");
  const voided = new Map<number, { at: string; by: string | null; reason: string | null }>();
  for (const v of voids) { const id = Number(parse(v.payload_json).memoryId); if (Number.isInteger(id) && !voided.has(id)) voided.set(id, { at: v.occurred_at, by: v.actor_email, reason: v.reason }); }
  return rows.map((r) => {
    const p = parse(r.payload_json); const v = voided.get(r.id);
    return {
      id: r.id, eventId: r.event_id, kind: r.kind as MemoryKind, text: String(p.text ?? ""), sensitive: r.sensitive === 1,
      subject: r.subject_kind && r.subject_id ? { kind: r.subject_kind as SubjectKind, id: r.subject_id } : null,
      author: r.actor_email, at: r.occurred_at, channel: typeof p.channel === "string" ? p.channel : null, captureId: r.capture_id,
      replaces: typeof p.replaces === "number" ? p.replaces : null,
      status: v ? "voided" : "active", voidedAt: v?.at ?? null, voidedBy: v?.by ?? null, reason: v?.reason ?? null,
    };
  });
}

// ---- the business's own words (docs/decisions/orb-conversational-bi.md, "The business's glossary"): a term and what the business means by it, learned by being asked. It is a memory (kind decision, channel "glossary", text "term = meaning"), so it is a fact with its event, is withdrawn rather than edited, and is replaced by a newer one.
/** Words a person let off in the moment and asked to have kept (moments.ts): only the person who said them ever sees them, whatever anybody else may see. */
export const MOMENT_CHANNEL = "moment";
export const GLOSSARY_CHANNEL = "glossary", MAX_TERMS = 100, MAX_TERM_CHARS = 60, MAX_MEANING_CHARS = 300;
export interface GlossaryTerm { id: number; term: string; meaning: string }
/** The text a glossary memory holds. The term may not hold the separator, so the first " = " always splits it back. */
export const glossaryText = (term: string, meaning: string): string => `${term} = ${meaning}`;
/** The business's words, newest definition of each term, never a withdrawn one, never one that looks sensitive (it goes into a model's instructions). The vocabulary belongs to the business, so every member's conversation gets it. */
export async function glossary(env: Env): Promise<GlossaryTerm[]> {
  const rows = await load(env, "WHERE m.kind = 'decision'");
  const seen = new Set<string>(); const out: GlossaryTerm[] = [];
  for (const m of rows) {
    if (m.channel !== GLOSSARY_CHANNEL || m.status !== "active" || m.sensitive) continue;
    const i = m.text.indexOf(" = ");
    if (i < 1) continue;
    const term = m.text.slice(0, i).trim(), meaning = m.text.slice(i + 3).trim();
    const key = term.toLowerCase();
    if (!term || !meaning || seen.has(key)) continue;
    seen.add(key); out.push({ id: m.id, term, meaning });
    if (out.length >= MAX_TERMS) break;
  }
  return out;
}

export async function memoryById(env: Env, id: number): Promise<MemoryInfo | null> { return (await load(env, "WHERE m.id = ?", id))[0] ?? null; }

/** Whether this viewer may see this memory. A hidden one answers exactly like a missing one. */
export async function mayView(env: Env, viewer: ViewerContext, viewerEmail: string | null, m: MemoryInfo): Promise<boolean> {
  if (m.channel === MOMENT_CHANNEL && (!viewerEmail || m.author !== viewerEmail)) return false;
  const manages = viewer.perms.has("business.manage");
  if (m.sensitive && !manages) return false;
  if (!m.subject) return manages || (!!viewerEmail && m.author === viewerEmail);
  return (await recordView(env, viewer, { kind: m.subject.kind, id: m.subject.id })) !== null;
}

async function visible(env: Env, viewer: ViewerContext, viewerEmail: string | null, all: MemoryInfo[]): Promise<MemoryInfo[]> {
  const cache = new Map<string, boolean>(); const out: MemoryInfo[] = [];
  for (const m of all) {
    const key = m.subject ? `${m.subject.kind}:${m.subject.id}:${m.sensitive}:${m.channel === MOMENT_CHANNEL ? m.author : ""}` : `none:${m.author}:${m.sensitive}:${m.channel === MOMENT_CHANNEL}`;
    let ok = cache.get(key);
    if (ok === undefined) { ok = await mayView(env, viewer, viewerEmail, m); cache.set(key, ok); }
    if (ok) out.push(m);
  }
  return out;
}

/** What the business remembers about one customer, supplier or document, newest first. */
export async function memoriesAbout(env: Env, viewer: ViewerContext, viewerEmail: string | null, subject: { kind: SubjectKind; id: number }, includeVoided = false): Promise<MemoryInfo[]> {
  const all = await load(env, "WHERE m.subject_kind = ? AND m.subject_id = ?", subject.kind, subject.id);
  return (await visible(env, viewer, viewerEmail, all)).filter((m) => includeVoided || m.status === "active");
}

/** Find memories by what was said. Every word of the question must be found, as itself or as a synonym; the newest come first. */
export async function recall(env: Env, viewer: ViewerContext, viewerEmail: string | null, question: string, subject?: { kind: SubjectKind; id: number } | null): Promise<{ matches: MemoryInfo[]; words: string[]; truncated: boolean }> {
  const words = terms(question);
  if (!words.length) return { matches: [], words, truncated: false };
  let ids = null as Set<number> | null;
  for (const w of words) {
    const forms = widen(w);
    const rows = await many<{ memory_id: number }>(env, `SELECT DISTINCT memory_id FROM eng_memory_term WHERE term IN (${forms.map(() => "?").join(",")})`, ...forms);
    const found = new Set(rows.map((r) => r.memory_id));
    ids = ids === null ? found : new Set([...ids].filter((i) => found.has(i)));
    if (!ids.size) return { matches: [], words, truncated: false };
  }
  const list = [...ids!].sort((a, b) => b - a);
  const out: MemoryInfo[] = [];
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    const loaded = await load(env, `WHERE m.id IN (${chunk.map(() => "?").join(",")})`, ...chunk);
    for (const m of await visible(env, viewer, viewerEmail, loaded)) {
      if (m.status !== "active") continue;
      if (subject && (!m.subject || m.subject.kind !== subject.kind || m.subject.id !== subject.id)) continue;
      out.push(m);
    }
    if (out.length > MAX_RESULTS) break;
  }
  return { matches: out.slice(0, MAX_RESULTS), words, truncated: out.length > MAX_RESULTS };
}

/** The events of a record's memories, for its history. */
export async function memoryEventIds(env: Env, subject: { kind: SubjectKind; id: number }): Promise<number[]> {
  const rows = await many<{ event_id: number; id: number }>(env, "SELECT id, event_id FROM eng_memory WHERE subject_kind = ? AND subject_id = ?", subject.kind, subject.id);
  const ids = new Set(rows.map((r) => r.id));
  const voids = await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'memory.voided'");
  return [...rows.map((r) => r.event_id), ...voids.filter((v) => ids.has(Number(parse(v.payload_json).memoryId))).map((v) => v.id)];
}
