// THE CUSTOMER LOOKS AT FINISHED WORK AND SAYS WHAT THEY THINK OF IT (docs/decisions/sign-off.md). Pierre, 2026-12-31: "My plan was that the sign off is tied to a google business page rating", and: "i wouldn't wait for sign off for money". So it stands behind the link of an invoice or a quotation of the job, beside the paper, and holds nothing up.
// THEIR WORD CHANGES NO FIGURE. Happy with it: recorded as said. Something is not right: an ordinary held snag waits for a person. May the photos be shown: recorded, and they can change it on the same page. Google's own rule is kept: the way to rate is the same for everybody, whatever they said.
import type { Env } from "../types";
import { businessProfile } from "./business";
import { keptPhotoFile } from "./deliveries";
import { EngineError } from "./errors";
import { noteOnJob } from "./facts";
import { photosOfJob } from "./job-photos";
import { jobOrThrow } from "./jobs";
import { isEffective, outstandingForDocument } from "./ledger";
import { once } from "./once";
import { partyProfile } from "./parties";
import { amount } from "./payment-reminder";

export const SIGNOFF_EVENTS = ["job.signed_off", "job.signoff_problem", "job.show_said", "job.shown"] as const;
export const MOST_PROBLEMS = 5, MOST_SHOW = 20, MOST_NAME = 80, MOST_NOTE = 200, SHOWN_PHOTOS = 6;
export const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;

export interface SignOff { signedBy: string | null; signedOn: string | null; problems: Array<{ note: string; on: string; /** The photo they added to it. */ photoId: number | null }>; /** May their photos be shown: null is not asked or not answered. */ show: boolean | null; showBy: "customer" | "member" | null; showOn: string | null; shown: Array<{ where: string; on: string }> }
/** How every job stands that anybody said anything about. Read once, because the Marketing page asks for all of them. */
const allSignOffs = (env: Env): Promise<Map<number, SignOff>> => once(env, "sign-offs", async () => {
  const jobs = new Map<number, SignOff>();
  for (const r of await many<{ type: string; on: string; actor_email: string | null; payload_json: string }>(env, `SELECT type, substr(datetime(occurred_at, '+2 hours'), 1, 10) AS "on", actor_email, payload_json FROM eng_event WHERE type IN ('job.signed_off', 'job.signoff_problem', 'job.show_said', 'job.shown') ORDER BY id`)) {
    const p = JSON.parse(r.payload_json) as { jobId: number; name?: string; note?: string; allowed?: boolean; where?: string; photoId?: number | null }, out = jobs.get(p.jobId) ?? nothingSaid(); jobs.set(p.jobId, out);
    if (r.type === "job.signed_off" && out.signedBy === null) { out.signedBy = p.name ?? "The customer"; out.signedOn = r.on; }
    if (r.type === "job.signoff_problem") out.problems.push({ note: p.note ?? "", on: r.on, photoId: p.photoId ?? null });
    if (r.type === "job.show_said") { out.show = p.allowed === true; out.showBy = r.actor_email === null ? "customer" : "member"; out.showOn = r.on; }
    if (r.type === "job.shown") out.shown.push({ where: p.where ?? "", on: r.on });
  }
  return jobs;
});
const nothingSaid = (): SignOff => ({ signedBy: null, signedOn: null, problems: [], show: null, showBy: null, showOn: null, shown: [] });
export const signOffOf = async (env: Env, jobId: number): Promise<SignOff> => (await allSignOffs(env)).get(jobId) ?? nothingSaid();

/** The finished job a paper belongs to; null when it has none, or the work is not done. */
export async function workBehind(env: Env, documentId: number): Promise<{ id: number; partyId: number; what: string } | null> {
  const l = (await many<{ job_id: number }>(env, "SELECT job_id FROM eng_job_link WHERE document_id = ?", documentId))[0]; if (!l || !(await isEffective(env, "document", documentId))) return null;
  const j = await jobOrThrow(env, Number(l.job_id)); return j.completed && !j.cancelled ? { id: j.id, partyId: j.partyId, what: j.description } : null;
}
/** The photos the customer sees: the first one before the work, and the last ones after it. They are of their own place, and go to nobody else. */
export async function seenPhotos(env: Env, jobId: number): Promise<{ before: number | null; after: number[] }> {
  const all = await photosOfJob(env, jobId); return { before: all.find((p) => p.of === "before")?.photoId ?? null, after: all.filter((p) => p.of === "after").slice(-SHOWN_PHOTOS).map((p) => p.photoId) };
}
export interface WorkPage { from: string; what: string; to: string; before: boolean; after: number; state: SignOff; review: string | null; /** The business's own words on looking after the work, and its warranty; null when it wrote none. */ care: string | null; warranty: string | null }
/** What their invoice still asks, for the line that leads to it. */
export async function owedWords(env: Env, documentId: number): Promise<string> { const owed = await outstandingForDocument(env, documentId); return owed > 0 ? `${amount(owed)} to pay` : "Paid, thank you"; }
export async function workPage(env: Env, documentId: number, from: string): Promise<WorkPage | null> {
  const j = await workBehind(env, documentId); if (!j) return null; const p = await seenPhotos(env, j.id), own = await businessProfile(env);
  return { from, what: j.what, to: (await partyProfile(env, j.partyId))?.name ?? "", before: p.before !== null, after: p.after.length, state: await signOffOf(env, j.id), review: own.reviewLink ?? null, care: own.careText ?? null, warranty: own.warrantyText ?? null };
}
/** The file of one of those photos: 0 is before, 1 and on are after. */
export async function workPhoto(env: Env, documentId: number, n: number): Promise<string | null> {
  const j = await workBehind(env, documentId); if (!j) return null; const p = await seenPhotos(env, j.id), id = n === 0 ? p.before : p.after[n - 1]; if (id === null || id === undefined) return null;
  return keptPhotoFile(env, id);
}

export type Said = { say: "happy"; name: string } | { say: "fix"; note: string; photoId?: number | null } | { say: "show"; allowed: boolean };
const tidy = (v: unknown, most: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "");
/** What they sent, or null when it says nothing. */
export function readSaid(f: { get(k: string): unknown }): Said | null {
  const say = f.get("say"); if (say === "happy") return { say, name: tidy(f.get("name"), MOST_NAME) || "The customer" };
  if (say === "fix") { const note = tidy(f.get("note"), MOST_NOTE); return note.length >= 3 ? { say, note } : null; }
  return say === "show" ? { say, allowed: f.get("allowed") === "yes" } : null;
}
/** For the owner's phone (push.ts). */
export async function workNews(env: Env, documentId: number, s: Said): Promise<{ title: string; body: string; jobId: number } | null> {
  const j = await workBehind(env, documentId); if (!j) return null; const who = (await partyProfile(env, j.partyId))?.name ?? "A customer";
  return s.say === "happy" ? { title: `${who} is happy with the work`, body: `${j.what}. Signed off by ${s.name}.`, jobId: j.id } : s.say === "fix" ? { title: `${who} says something is not right`, body: `${s.note}${s.photoId ? " They added a photo." : ""}`, jobId: j.id } : s.allowed ? { title: `You may show the work at ${who}`, body: `${j.what}. The photos are ready to post.`, jobId: j.id } : null;
}

/** The report that a waiting snag came from, for its approval card. */
export async function reportOfAction(env: Env, actionId: number): Promise<{ who: string; photoId: number | null } | null> {
  const e = (await many<{ payload_json: string }>(env, "SELECT payload_json FROM eng_event WHERE type = 'job.signoff_problem' AND json_extract(payload_json, '$.actionId') = ?", actionId))[0]; if (!e) return null;
  const p = JSON.parse(e.payload_json) as { jobId: number; photoId?: number | null }, j = await jobOrThrow(env, p.jobId); return { who: (await partyProfile(env, j.partyId))?.name ?? "The customer", photoId: p.photoId ?? null };
}
const SHOW_WAITS_DAYS = 14;
/** Finished work whose customer said on their page that it may be shown, and that went nowhere yet: Today says so for two weeks. */
export async function readyToShow(env: Env): Promise<Array<{ jobId: number; customer: string; what: string; on: string }>> {
  const out: Array<{ jobId: number; customer: string; what: string; on: string }> = [];
  for (const r of await many<{ job: number }>(env, "SELECT DISTINCT json_extract(payload_json, '$.jobId') AS job FROM eng_event WHERE type = 'job.show_said' AND actor_email IS NULL AND datetime(occurred_at) > datetime('now', ?)", `-${SHOW_WAITS_DAYS} days`)) {
    const s = await signOffOf(env, r.job), j = await jobOrThrow(env, r.job); if (s.show !== true || s.shown.length || j.cancelled || !(await seenPhotos(env, j.id)).after.length) continue;
    out.push({ jobId: j.id, customer: (await partyProfile(env, j.partyId))?.name ?? "The customer", what: j.description, on: s.showOn! });
  }
  return out;
}

// ---- in the app: how it stands, and the words for a post
const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s), NUMBERS = ["", "one day", "two days", "three days", "four days", "five days", "six days"];
/** What was done, without the customer's name, a number or a quotation in it. When little is left the words stay general. */
export function whatToShow(description: string, customer: string): string {
  const theirs = new Set(customer.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 1));
  const left = description.replace(/\([^)]*\)/g, " ").replace(/#?\d+[a-z]?\s+[\p{Lu}][\p{L}]+(?:\s+(?:street|road|st|rd|avenue|ave|drive|lane|close|crescent))?/giu, " ").split(/\s+/).reduce<string[]>((kept, w) => { const bare = w.toLowerCase().replace(/[’']s?$/u, "").replace(/[^\p{L}\p{N}]/gu, ""); if (theirs.has(bare)) { if (/^(?:for|at|of|with)$/i.test(kept[kept.length - 1] ?? "")) kept.pop(); } else if (bare && !/^#?\d+$/.test(bare)) kept.push(w); return kept; }, []).join(" ").replace(/\s+(?:for|at|in|of|with|and|the)$/i, "").replace(/^(?:for|at|of|and|the)\s+/i, "").replace(/[,.;:\s]+$/, "").trim();
  return left.length >= 4 ? left : "";
}
export function postWords(what: string, days: number): string[] {
  const took = NUMBERS[days] ? ` in ${NUMBERS[days]}` : "", w = what ? cap(what) : "Another job";
  return [`${w}, finished${took}. Would you like the same at your place? Send us a message for a quote.`, `Before and after. ${w}, done${took}.`, `Another one finished${what ? `: ${what[0].toLowerCase()}${what.slice(1)}` : ""}. Thank you for having us.`];
}
/** The few words that stand on the picture of a status, one for each of the words above. */
export function shortWords(what: string, days: number): string[] { const n = NUMBERS[days]; return [n ? `${cap(n)}. All done.` : "All done", "Before and after", what && what.length <= 34 ? cap(what) : "Another one finished"]; }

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
