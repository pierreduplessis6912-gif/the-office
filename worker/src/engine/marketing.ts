// MARKETING: EVERY FINISHED JOB, AND WHAT BECAME OF IT (docs/decisions/marketing-page.md). Pierre, 2027-01-01: "I suggest a marketing page, all jobs go there when done, marketing gets a spot on the path as well, even if no marketing was done its still there".
// A job is here because it is done, and for no other reason: nobody puts it here, and nothing about it holds up the money. Where it stands is DERIVED from its photos, the customer's word and what was posted. What a post brought in is followed from the request on its page to the lead, the customer and their quotations; how often a post was opened is counted outside the engine and added at the door (engine-post.ts).
import type { Env } from "../types";
import { businessProfile } from "./business";
import type { ReadCapability } from "./capabilities";
import { EngineError } from "./errors";
import { lastDay, todayHere, nextDay } from "./job-days";
import { allJobs } from "./jobs";
import { once } from "./once";
import { many, seenPhotos, signOffOf, type SignOff } from "./sign-off";
import { allQuotations } from "./quotations";
import { invoicesOf } from "./won";

export type MarketingState = "ready" | "waiting" | "shown";
export interface Brought { asked: number; quotes: number; paidMinor: number }
export interface MarketingRow { jobId: number; customer: string; what: string; on: string; state: MarketingState; badge: string; /** Amber: a tap of ours is what it waits for. */ care: boolean; act: "post" | "open"; words: string; photoId: number | null }
const SHOWN = 60, NAMES: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", whatsapp: "WhatsApp" };
const list = (w: string[]): string => (w.length < 2 ? w.join("") : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`);

/** Where a finished job stands, in a few words, and the one thing to do about it. */
export function standsOf(s: SignOff, after: number, marked: boolean): Pick<MarketingRow, "state" | "badge" | "care" | "act" | "words"> {
  const row = (state: MarketingState, badge: string, care: boolean, act: "post" | "open", words: string) => ({ state, badge, care, act, words });
  if (s.shown.length) return row("shown", `On ${list([...new Set(s.shown.map((x) => NAMES[x.where] ?? x.where))])}`, false, s.show === true && after ? "post" : "open", s.show === true && after ? "Post again" : "Open");
  if (!marked) return row("waiting", "Paid, not marked done yet", false, "open", "Open");
  if (s.show === false) return row("waiting", "They keep it private", false, "open", "Open");
  if (!after) return row("waiting", "No photo of the finished work", true, "open", "Add photos");
  if (s.show === true) return row("ready", "You may show it", true, "post", "Make a post");
  if (s.signedBy !== null) return row("waiting", "Signed off. Not asked about the photos", false, "open", "Ask them");
  return s.problems.length ? row("waiting", "Something is not right yet", false, "open", "Open") : row("waiting", "Not signed off yet", false, "open", "Ask them");
}
/** Every finished job, the last one first. */
export const finishedJobs = (env: Env, today: string): Promise<MarketingRow[]> => once(env, `marketing ${today}`, async () => {
  const at = new Map((await many<{ job: number; on: string }>(env, `SELECT json_extract(payload_json, '$.jobId') AS job, substr(datetime(MAX(occurred_at), '+2 hours'), 1, 10) AS "on" FROM eng_event WHERE type = 'job.completed' GROUP BY job`)).map((r) => [r.job, r.on])), out: MarketingRow[] = [];
  for (const j of await allJobs(env, { status: "any" }, today)) {
    if (j.status === "cancelled" || !(j.markedDone || j.status === "done")) continue; const p = await seenPhotos(env, j.id);
    out.push({ jobId: j.id, customer: j.partyName, what: j.description, on: at.get(j.id) ?? lastDay(j) ?? "", ...standsOf(await signOffOf(env, j.id), p.after.length, j.markedDone), photoId: p.after[0] ?? null });
  }
  return out.sort((a, b) => b.on.localeCompare(a.on) || b.jobId - a.jobId);
});
/** One job's place on its customer's path: null while the work is not done. */
export const marketingOf = async (env: Env, jobId: number, today: string): Promise<MarketingRow | null> => (await finishedJobs(env, today)).find((r) => r.jobId === jobId) ?? null;
const LATELY_DAYS = 30;
/** Who stands at Marketing on the path: what may be shown and was not, and everything finished in the last thirty days, posted or not. */
export const onPath = async (env: Env, today: string): Promise<MarketingRow[]> => (await finishedJobs(env, today)).filter((r) => r.state === "ready" || r.on >= nextDay(today, -LATELY_DAYS)).sort((a, b) => Number(b.state === "ready") - Number(a.state === "ready"));

/** What the posts of each job brought in: the request on its page, the lead a person approved, the customer they became, and the quotations made for them from that day. */
async function brought(env: Env): Promise<Map<number, Brought>> {
  const out = new Map<number, Brought>(), of = (job: number): Brought => { const b = out.get(job) ?? { asked: 0, quotes: 0, paidMinor: 0 }; out.set(job, b); return b; };
  const rows = await many<{ job: number; on: string; party: number | null }>(env, `SELECT json_extract(a.payload_json, '$.jobId') AS job, substr(datetime(a.occurred_at, '+2 hours'), 1, 10) AS "on", json_extract(w.payload_json, '$.partyId') AS party FROM eng_event a LEFT JOIN eng_event c ON c.type = 'lead.created' AND c.proposal_id = json_extract(a.payload_json, '$.actionId') LEFT JOIN eng_lead l ON l.event_id = c.id LEFT JOIN eng_event w ON w.type = 'lead.won' AND json_extract(w.payload_json, '$.leadId') = l.id WHERE a.type = 'job.post_asked' ORDER BY a.id`);
  const counted = new Set<number>(), quotes = rows.some((r) => r.party !== null) ? await allQuotations(env) : [];
  for (const r of rows) {
    of(r.job).asked++; if (r.party === null) continue;
    for (const q of quotes) { if (q.partyId !== r.party || q.status === "superseded" || q.issuedOn < r.on || counted.has(q.id)) continue; counted.add(q.id); of(r.job).quotes++; if (q.status === "accepted") for (const i of await invoicesOf(env, q.id)) of(r.job).paidMinor += i.grossMinor - i.creditedMinor - i.outstandingMinor; }   // the first post that somebody asked through counts
  }
  return out;
}

export const marketingRead: ReadCapability<Record<string, never>> = {
  id: "marketing.list", label: "Finished work, and what was shown of it", permissions: ["job.read"],
  validate(v) { return v !== null && typeof v === "object" && Object.keys(v).length === 0 ? { ok: true, value: {} } : { ok: false, reason: "this takes nothing" }; },
  async run(env, viewer) {
    const all = await finishedJobs(env, todayHere()), came = await brought(env), money = viewer.perms.has("receivables.read"), none: Brought = { asked: 0, quotes: 0, paidMinor: 0 };
    const tell = (b: Brought) => ({ asked: b.asked, quotes: b.quotes, paidMinor: money ? b.paidMinor : null }), total = [...came.values()].reduce((t, b) => ({ asked: t.asked + b.asked, quotes: t.quotes + b.quotes, paidMinor: t.paidMinor + b.paidMinor }), none);
    const of = (state: MarketingState) => all.filter((r) => r.state === state), rows = (state: MarketingState) => of(state).slice(0, SHOWN).map((r) => ({ ...r, brought: tell(came.get(r.jobId) ?? none) }));
    return { measure: "marketing", counts: { ready: of("ready").length, waiting: of("waiting").length, shown: of("shown").length }, total: tell(total), rated: !!(await businessProfile(env)).reviewLink, ready: rows("ready"), waiting: rows("waiting"), shown: rows("shown"), derivedBy: "marketing.finishedJobs" };
  },
};
/** A link for a post may only be made while the customer's yes stands. */
export async function mayPost(env: Env, jobId: number): Promise<void> {
  const r = await marketingOf(env, jobId, todayHere()); if (!r) throw new EngineError("invalid_state", "That work is not finished."); if ((await signOffOf(env, jobId)).show !== true) throw new EngineError("invalid_state", "The customer has not said that the photos may be shown.");
}
