// REMINDERS (docs/decisions/reminders.md). Something a person says they need to do: "buy dog food", "get silicone for Naidoo's job", "order trims" (on one invoice), "query expenses with the accountant" (on the profit and loss page).
// It is kept as a FACT with the event that made it (who said it, in what words, the sentence it came from, an optional day, and what it is about) and recorded STRAIGHT AWAY: it holds no money and changes no figure, so there is nothing to hold for approval (the same footing as memory.ts).
//   reminder.added     a reminder was made
//   reminder.done      it was done           reminder.dropped   it is no longer wanted (not the same as done)
//   reminder.reopened  done or dropped, then wanted again       reminder.moved   its day changed (or was taken away)
// Nothing is edited: what a reminder IS now (open, done, dropped, its day) is DERIVED from these events. A reminder is about a customer or supplier (party), a document (invoice, quotation...), a job, a named page (a report), or about nothing.
// ONE record, SEVERAL views: the same reminder shows on the invoice it is about, on its job, and on the list of everything, and ticking it anywhere ticks it everywhere. Who may see it follows what it is about (a hidden record answers exactly like a missing one).
// This file reads and decides; facts.ts is the one place the events and rows are written.
import type { Env } from "../types";
import type { ViewerContext } from "./records";
import { recordView } from "./records";
import { allJobs } from "./jobs";

export const ABOUT_KINDS = ["party", "document", "job", "page"] as const;
export type AboutKind = typeof ABOUT_KINDS[number];
export interface About { kind: AboutKind; id: number | null; key: string | null }
export const REMINDER_EVENT_TYPES = ["reminder.added", "reminder.done", "reminder.dropped", "reminder.reopened", "reminder.moved"] as const;
export const MAX_REMINDER_CHARS = 300;
export const MAX_PER_SENTENCE = 10;
export const MAX_LISTED = 200;
/** The pages a reminder can belong to that are not a record: a report. The label is what the person sees. */
export const PAGE_LABELS: Readonly<Record<string, string>> = { profit_and_loss: "Profit and loss", balance_sheet: "Balance sheet", trial_balance: "Trial balance", aged_debtors: "Who owes you", job_profit: "Job profit" };
export const isPageKey = (v: unknown): v is string => typeof v === "string" && /^[a-z][a-z_]{2,39}$/.test(v);

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {}; } catch { return {}; } };
export const isoDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** A time of day on the business's clock (SAST), 24-hour HH:MM. A reminder may carry one only with a day. */
export const isClock = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export interface ReminderInfo {
  id: number; eventId: number; text: string; said: string | null; dueOn: string | null; dueTime: string | null; overdue: boolean;
  about: About | null; aboutLabel: string | null;
  status: "open" | "done" | "dropped"; author: string | null; at: string; channel: string | null;
  closedAt: string | null; closedBy: string | null; reason: string | null;
}
interface Row { id: number; about_kind: string | null; about_id: number | null; about_key: string | null; event_id: number; occurred_at: string; actor_email: string | null; payload_json: string }

async function load(env: Env, where: string, ...binds: unknown[]): Promise<Array<Omit<ReminderInfo, "overdue" | "aboutLabel">>> {
  const rows = await many<Row>(env, `SELECT r.id, r.about_kind, r.about_id, r.about_key, r.event_id, e.occurred_at, e.actor_email, e.payload_json FROM eng_reminder r JOIN eng_event e ON e.id = r.event_id ${where} ORDER BY r.id`, ...binds);
  if (!rows.length) return [];
  const later = await many<{ type: string; occurred_at: string; actor_email: string | null; reason: string | null; payload_json: string }>(env, "SELECT type, occurred_at, actor_email, reason, payload_json FROM eng_event WHERE type IN ('reminder.done','reminder.dropped','reminder.reopened','reminder.moved') ORDER BY id");
  const state = new Map<number, { status: "open" | "done" | "dropped"; dueOn?: string | null; dueTime?: string | null; at: string | null; by: string | null; reason: string | null }>();
  for (const ev of later) {
    const p = parse(ev.payload_json); const rid = Number(p.reminderId);
    if (!Number.isInteger(rid)) continue;
    const s = state.get(rid) ?? { status: "open" as const, at: null, by: null, reason: null };
    if (ev.type === "reminder.done") { s.status = "done"; s.at = ev.occurred_at; s.by = ev.actor_email; s.reason = null; }
    else if (ev.type === "reminder.dropped") { s.status = "dropped"; s.at = ev.occurred_at; s.by = ev.actor_email; s.reason = ev.reason; }
    else if (ev.type === "reminder.reopened") { s.status = "open"; s.at = null; s.by = null; s.reason = null; }
    else if (ev.type === "reminder.moved") { s.dueOn = isoDay(p.dueOn) ? p.dueOn : null; s.dueTime = s.dueOn !== null && isClock(p.dueTime) ? p.dueTime : null; }
    state.set(rid, s);
  }
  return rows.map((r) => {
    const p = parse(r.payload_json); const s = state.get(r.id);
    const about: About | null = r.about_kind ? { kind: r.about_kind as AboutKind, id: r.about_id, key: r.about_key } : null;
    const original = isoDay(p.dueOn) ? p.dueOn : null;
    const originalTime = original !== null && isClock(p.dueTime) ? p.dueTime : null;
    return {
      id: r.id, eventId: r.event_id, text: String(p.text ?? ""), said: typeof p.said === "string" ? p.said : null,
      dueOn: s && "dueOn" in s ? (s.dueOn ?? null) : original, dueTime: s && "dueOn" in s ? (s.dueTime ?? null) : originalTime, about,
      status: s?.status ?? "open", author: r.actor_email, at: r.occurred_at, channel: typeof p.channel === "string" ? p.channel : null,
      closedAt: s?.at ?? null, closedBy: s?.by ?? null, reason: s?.reason ?? null,
    };
  });
}

export async function reminderById(env: Env, id: number): Promise<Omit<ReminderInfo, "overdue" | "aboutLabel"> | null> { return (await load(env, "WHERE r.id = ?", id))[0] ?? null; }

/** Whether this viewer may see what a reminder is about. A hidden record answers exactly like a missing one. */
export async function mayViewAbout(env: Env, viewer: ViewerContext, about: About | null, author: string | null): Promise<boolean> {
  const manages = viewer.perms.has("business.manage");
  if (!about) return manages || (!!viewer.email && author === viewer.email);   // a general reminder is its author's (and the owner's)
  if (about.kind === "party" || about.kind === "document") return about.id !== null && (await recordView(env, viewer, { kind: about.kind, id: about.id })) !== null;
  if (about.kind === "job") return viewer.perms.has("job.read");
  return about.key === "profit_and_loss" || about.key === "balance_sheet" || about.key === "trial_balance" ? viewer.perms.has("ledger.read") : manages || viewer.perms.has("receivables.read");
}

async function labels(env: Env, viewer: ViewerContext, list: Array<{ about: About | null }>, today: string): Promise<(a: About | null) => string | null> {
  const memo = new Map<string, string | null>();
  const wantsJobs = list.some((r) => r.about?.kind === "job");
  const jobs = wantsJobs ? new Map((await allJobs(env, { status: "any" }, today)).map((j) => [j.id, `${j.partyName}: ${j.description}`])) : new Map<number, string>();
  for (const { about } of list) {
    if (!about) continue;
    const key = `${about.kind}:${about.id ?? about.key}`;
    if (memo.has(key)) continue;
    if (about.kind === "page") memo.set(key, PAGE_LABELS[about.key ?? ""] ?? String(about.key).replace(/_/g, " "));
    else if (about.kind === "job") memo.set(key, jobs.get(about.id ?? 0) ?? "A job");
    else memo.set(key, (await recordView(env, viewer, { kind: about.kind, id: about.id! }))?.title ?? null);
  }
  return (a) => (a ? memo.get(`${a.kind}:${a.id ?? a.key}`) ?? null : null);
}

export interface ReminderFilter { status?: "open" | "done" | "dropped" | "any"; about?: { kind: AboutKind; id?: number | null; key?: string | null } | null }
export interface ReminderCounts { open: number; dueNow: number; undated: number }

/** The reminders this viewer may see, in the order a person would work through them: what is overdue, then by day, then what has no day (newest first). */
export async function findReminders(env: Env, viewer: ViewerContext, filter: ReminderFilter, today: string): Promise<{ reminders: ReminderInfo[]; counts: ReminderCounts; truncated: boolean }> {
  const want = filter.status ?? "open";
  const all = await load(env, "");
  const cache = new Map<string, boolean>(); const seen: typeof all = [];
  for (const r of all) {
    const key = r.about ? `${r.about.kind}:${r.about.id ?? r.about.key}` : `none:${r.author}`;
    let ok = cache.get(key);
    if (ok === undefined) { ok = await mayViewAbout(env, viewer, r.about, r.author); cache.set(key, ok); }
    if (ok) seen.push(r);
  }
  const counts: ReminderCounts = { open: 0, dueNow: 0, undated: 0 };
  for (const r of seen) if (r.status === "open") { counts.open++; if (r.dueOn === null) counts.undated++; else if (r.dueOn <= today) counts.dueNow++; }
  const a = filter.about ?? null;
  const picked = seen.filter((r) => (want === "any" || r.status === want) && (!a || (!!r.about && r.about.kind === a.kind && (a.kind === "page" ? r.about.key === (a.key ?? null) : r.about.id === (a.id ?? null)))));
  picked.sort((x, y) => {
    const xd = x.dueOn, yd = y.dueOn;
    if (xd !== null && yd !== null) { if (xd !== yd) return xd < yd ? -1 : 1; const xt = x.dueTime ?? "", yt = y.dueTime ?? ""; return xt !== yt ? (xt < yt ? -1 : 1) : y.id - x.id; }   // the same day: all-day first, then by the clock
    if (xd !== null) return -1;
    if (yd !== null) return 1;
    return y.id - x.id;
  });
  const truncated = picked.length > MAX_LISTED;
  const page = picked.slice(0, MAX_LISTED);
  const label = await labels(env, viewer, page, today);
  return { reminders: page.map((r) => ({ ...r, overdue: r.status === "open" && r.dueOn !== null && r.dueOn < today, aboutLabel: label(r.about) })), counts, truncated };
}

/** The open reminders that are due today or late, for the needs-attention list and the morning note. */
export async function dueReminders(env: Env, viewer: ViewerContext, today: string): Promise<ReminderInfo[]> {
  const r = await findReminders(env, viewer, { status: "open" }, today);
  return r.reminders.filter((x) => x.dueOn !== null && x.dueOn <= today);
}

/** The events of a record's reminders, for its history. */
export async function reminderEventIds(env: Env, about: About): Promise<number[]> {
  const rows = await many<{ id: number; event_id: number }>(env, about.kind === "page" ? "SELECT id, event_id FROM eng_reminder WHERE about_kind = 'page' AND about_key = ?" : "SELECT id, event_id FROM eng_reminder WHERE about_kind = ? AND about_id = ?", about.kind, about.kind === "page" ? about.key : about.id);
  if (!rows.length) return [];
  const ids = new Set(rows.map((r) => r.id));
  const later = await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type IN ('reminder.done','reminder.dropped','reminder.reopened','reminder.moved')");
  return [...rows.map((r) => r.event_id), ...later.filter((e) => ids.has(Number(parse(e.payload_json).reminderId))).map((e) => e.id)];
}
