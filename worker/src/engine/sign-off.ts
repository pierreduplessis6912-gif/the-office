// THE CUSTOMER LOOKS AT FINISHED WORK AND SAYS WHAT THEY THINK OF IT (docs/decisions/sign-off.md). Pierre, 2026-12-31: "My plan was that the sign off is tied to a google business page rating", and: "i wouldn't wait for sign off for money". So it stands behind the link of an invoice or a quotation of the job, beside the paper, and holds nothing up.
// THEIR WORD CHANGES NO FIGURE. Happy with it: recorded as said. Something is not right: an ordinary held snag waits for a person. May the photos be shown: recorded, and they can change it on the same page. Google's own rule is kept: the way to rate is the same for everybody, whatever they said.
import type { Env } from "../types";
import { proposeCapability } from "../capability-contract";
import { businessProfile } from "./business";
import { EngineError } from "./errors";
import { noteOnJob } from "./facts";
import { photosOfJob } from "./job-photos";
import { jobOrThrow } from "./jobs";
import { isEffective } from "./ledger";
import { eventsAbout } from "./once";
import { partyProfile } from "./parties";

export const SIGNOFF_EVENTS = ["job.signed_off", "job.signoff_problem", "job.show_said", "job.shown"] as const;
export const MOST_PROBLEMS = 5, MOST_SHOW = 20, MOST_NAME = 80, MOST_NOTE = 200, SHOWN_PHOTOS = 6;
export const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;

export interface SignOff { signedBy: string | null; signedOn: string | null; problems: Array<{ note: string; on: string }>; /** May their photos be shown: null is not asked or not answered. */ show: boolean | null; showBy: "customer" | "member" | null; shown: Array<{ where: string; on: string }> }
export async function signOffOf(env: Env, jobId: number): Promise<SignOff> {
  const out: SignOff = { signedBy: null, signedOn: null, problems: [], show: null, showBy: null, shown: [] }, rows = await many<{ type: string; on: string; actor_email: string | null; payload_json: string }>(env, `SELECT type, substr(datetime(occurred_at, '+2 hours'), 1, 10) AS "on", actor_email, payload_json FROM eng_event WHERE type IN ('job.signed_off', 'job.signoff_problem', 'job.show_said', 'job.shown') AND json_extract(payload_json, '$.jobId') = ? ORDER BY id`, jobId);
  for (const r of rows) {
    const p = JSON.parse(r.payload_json) as { name?: string; note?: string; allowed?: boolean; where?: string };
    if (r.type === "job.signed_off" && out.signedBy === null) { out.signedBy = p.name ?? "The customer"; out.signedOn = r.on; }
    if (r.type === "job.signoff_problem") out.problems.push({ note: p.note ?? "", on: r.on });
    if (r.type === "job.show_said") { out.show = p.allowed === true; out.showBy = r.actor_email === null ? "customer" : "member"; }
    if (r.type === "job.shown") out.shown.push({ where: p.where ?? "", on: r.on });
  }
  return out;
}

/** The finished job a paper belongs to; null when it has none, or the work is not done. */
export async function workBehind(env: Env, documentId: number): Promise<{ id: number; partyId: number; what: string } | null> {
  const l = (await many<{ job_id: number }>(env, "SELECT job_id FROM eng_job_link WHERE document_id = ?", documentId))[0]; if (!l || !(await isEffective(env, "document", documentId))) return null;
  const j = await jobOrThrow(env, Number(l.job_id)); return j.completed && !j.cancelled ? { id: j.id, partyId: j.partyId, what: j.description } : null;
}
/** The photos the customer sees: the first one before the work, and the last ones after it. They are of their own place, and go to nobody else. */
async function seenPhotos(env: Env, jobId: number): Promise<{ before: number | null; after: number[] }> {
  const all = await photosOfJob(env, jobId); return { before: all.find((p) => p.of === "before")?.photoId ?? null, after: all.filter((p) => p.of === "after").slice(-SHOWN_PHOTOS).map((p) => p.photoId) };
}
export interface WorkPage { from: string; what: string; to: string; before: boolean; after: number; state: SignOff; review: string | null }
export async function workPage(env: Env, documentId: number, from: string): Promise<WorkPage | null> {
  const j = await workBehind(env, documentId); if (!j) return null; const p = await seenPhotos(env, j.id);
  return { from, what: j.what, to: (await partyProfile(env, j.partyId))?.name ?? "", before: p.before !== null, after: p.after.length, state: await signOffOf(env, j.id), review: (await businessProfile(env)).reviewLink ?? null };
}
/** The file of one of those photos: 0 is before, 1 and on are after. */
export async function workPhoto(env: Env, documentId: number, n: number): Promise<string | null> {
  const j = await workBehind(env, documentId); if (!j) return null; const p = await seenPhotos(env, j.id), id = n === 0 ? p.before : p.after[n - 1]; if (id === null || id === undefined) return null;
  const r = await env.OFFICE_DB.prepare("SELECT r2_key FROM captures WHERE id = ?").bind(id).first<{ r2_key: string | null }>(); return r?.r2_key ?? null;
}

export type Said = { say: "happy"; name: string } | { say: "fix"; note: string } | { say: "show"; allowed: boolean };
const tidy = (v: unknown, most: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "");
/** What they sent, or null when it says nothing. */
export function readSaid(f: { get(k: string): unknown }): Said | null {
  const say = f.get("say"); if (say === "happy") return { say, name: tidy(f.get("name"), MOST_NAME) || "The customer" };
  if (say === "fix") { const note = tidy(f.get("note"), MOST_NOTE); return note.length >= 3 ? { say, note } : null; }
  return say === "show" ? { say, allowed: f.get("allowed") === "yes" } : null;
}
/** Records it once. True when something new was said. */
export async function sayWork(env: Env, documentId: number, shareId: string, s: Said): Promise<boolean> {
  const j = await workBehind(env, documentId); if (!j) return false; const now = await signOffOf(env, j.id), ctx = { actorEmail: null, contract: "document.share", contractVersion: 1 }, base = { jobId: j.id, documentId, shareId };
  if (s.say === "happy") { if (now.signedBy !== null) return false; await noteOnJob(env, "job.signed_off", { ...base, name: s.name }, ctx); return true; }
  if (s.say === "show") { if (now.show === s.allowed || (await eventsAbout(env, "job.show_said", "jobId", j.id)).length >= MOST_SHOW || !(await seenPhotos(env, j.id)).after.length) return false; await noteOnJob(env, "job.show_said", { ...base, allowed: s.allowed }, ctx); return true; }
  if (now.problems.length >= MOST_PROBLEMS || now.problems.some((p) => p.note === s.note)) return false;
  const held = await proposeCapability(env, { capability: "job.snag_raise", payload: { jobId: j.id, note: s.note }, transcript: `[from the customer's page] ${s.note}`, source: "customer", interpreter: "customer-page" });
  if (held.status !== "held") return false; await noteOnJob(env, "job.signoff_problem", { ...base, note: s.note, actionId: held.actionId }, ctx); return true;
}
/** For the owner's phone (push.ts). */
export async function workNews(env: Env, documentId: number, s: Said): Promise<{ title: string; body: string; jobId: number } | null> {
  const j = await workBehind(env, documentId); if (!j) return null; const who = (await partyProfile(env, j.partyId))?.name ?? "A customer";
  return s.say === "happy" ? { title: `${who} is happy with the work`, body: `${j.what}. Signed off by ${s.name}.`, jobId: j.id } : s.say === "fix" ? { title: `${who} says something is not right`, body: s.note, jobId: j.id } : s.allowed ? { title: `You may show the work at ${who}`, body: `${j.what}. The photos are ready to post.`, jobId: j.id } : null;
}

// ---- in the app: how it stands, and the words for a post
const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s), NUMBERS = ["", "one day", "two days", "three days", "four days", "five days", "six days"];
/** What was done, without the customer's name, a number or a quotation in it. When little is left the words stay general. */
export function whatToShow(description: string, customer: string): string {
  const theirs = new Set(customer.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 1));
  const left = description.replace(/\([^)]*\)/g, " ").replace(/#?\d+[a-z]?\s+[\p{Lu}][\p{L}]+(?:\s+(?:street|road|st|rd|avenue|ave|drive|lane|close|crescent))?/giu, " ").split(/\s+/).filter((w) => { const bare = w.toLowerCase().replace(/[’']s?$/u, "").replace(/[^\p{L}\p{N}]/gu, ""); return bare && !theirs.has(bare) && !/^#?\d+$/.test(bare); }).join(" ").replace(/\s+(?:for|at|in|of|with|and|the)$/i, "").replace(/^(?:for|at|of|and|the)\s+/i, "").replace(/[,.;:\s]+$/, "").trim();
  return left.length >= 4 ? left : "";
}
export function postWords(what: string, days: number): string[] {
  const took = NUMBERS[days] ? ` in ${NUMBERS[days]}` : "", w = what ? cap(what) : "Another job";
  return [`${w}, finished${took}. Would you like the same at your place? Send us a message for a quote.`, `Before and after. ${w}, done${took}.`, `Another one finished${what ? `: ${what[0].toLowerCase()}${what.slice(1)}` : ""}. Thank you for having us.`];
}

/** What a member does about showing it: they asked the customer themselves, or the post went to the phone's share screen. Their own act, recorded at once; it changes no figure. */
export type ShowAct = { jobId: number; allowed: boolean } | { jobId: number; where: "facebook" | "instagram" | "whatsapp"; photoIds: number[] };
const WHERE = ["facebook", "instagram", "whatsapp"];
export function checkShowAct(v: unknown): { ok: true; value: ShowAct } | { ok: false; reason: string } {
  const o = (typeof v === "object" && v !== null && !Array.isArray(v) ? v : {}) as Record<string, unknown>, keys = Object.keys(o).sort().join();
  if (whole(o.jobId) && keys === "allowed,jobId" && typeof o.allowed === "boolean") return { ok: true, value: { jobId: o.jobId, allowed: o.allowed } };
  if (whole(o.jobId) && keys === "jobId,photoIds,where" && WHERE.includes(String(o.where)) && Array.isArray(o.photoIds) && o.photoIds.length >= 1 && o.photoIds.length <= 10 && o.photoIds.every(whole)) return { ok: true, value: { jobId: o.jobId, where: o.where as "facebook", photoIds: o.photoIds as number[] } };
  return { ok: false, reason: "Say which job, and whether its photos may be shown or where they went." };
}
export async function actShow(env: Env, v: ShowAct, actorEmail: string): Promise<{ eventId: number }> {
  const j = await jobOrThrow(env, v.jobId), ctx = { actorEmail, contract: "job.show.http", contractVersion: 1 }; if (j.cancelled) throw new EngineError("invalid_state", "That job is cancelled.");
  if ("allowed" in v) return noteOnJob(env, "job.show_said", { jobId: j.id, allowed: v.allowed }, ctx);
  if ((await signOffOf(env, j.id)).show !== true) throw new EngineError("invalid_state", "The customer has not said that the photos may be shown.");
  const mine = new Set((await photosOfJob(env, j.id)).map((p) => p.photoId)); if (v.photoIds.some((p) => !mine.has(p))) throw new EngineError("not_found", "That photo is not kept with this job.");
  return noteOnJob(env, "job.shown", { jobId: j.id, where: v.where, photoIds: v.photoIds }, ctx);
}
