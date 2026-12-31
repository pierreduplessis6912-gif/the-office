// THE JOBS THAT NEED SOMEBODY NOW (docs/decisions/jobs-now.md): to answer, late, today. The whole list of jobs is beside it. A job is in ONE of the three: a question about it comes before its being late, and today is what is being worked on. Everything is derived from the job, its days, its snags and what is still on its way; nothing is stored.
import type { Env } from "../types";
import type { ReadCapability } from "./capabilities";
import { lastDay, todayHere } from "./job-days";
import { allJobs } from "./jobs";
import { snagsNow, standsSays } from "./snag-needs";
import { wonWaiting } from "./won";

/** Up to a week past its last day the question is whether it is finished; after that it needs another day. */
const ASK_DAYS = 7, SHOWN = 60;
export type JobAct = "finished" | "came" | "day" | "snag" | "open";
export interface JobNow { jobId: number; customer: string; what: string; who: string | null; badge: string; act: JobAct; /** Amber: it is late or waits. */ care: boolean; days: number }
export interface JobsNow { ask: JobNow[]; late: JobNow[]; today: JobNow[]; counts: { ask: number; late: number; today: number; week: number; open: number } }

const between = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
export async function jobsNow(env: Env, today: string): Promise<JobsNow> {
  const ask: JobNow[] = [], late: JobNow[] = [], now: JobNow[] = [], jobs = (await allJobs(env, { status: "open" }, today)), arrive = new Set((await wonWaiting(env, today)).filter((w) => w.what === "arrive").map((w) => w.jobId)), snags = await snagsNow(env, today), week = new Date(Date.parse(`${today}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  let soon = 0;
  for (const j of jobs) {
    const row = { jobId: j.id, customer: j.partyName, what: j.description, who: j.assigneeName }, last = lastDay(j), over = last === null ? 0 : between(last, today);
    const put = (list: JobNow[], badge: string, act: JobAct, care: boolean, days = 0): void => { list.push({ ...row, badge, act, care, days }); };
    if (j.days.some((d) => d >= today && d <= week) && !j.markedDone) soon++;
    const mine = snags.filter((s) => s.jobId === j.id), visit = mine.find((s) => s.fixOn === today);
    if (visit) { now.push({ ...row, what: `Snag: ${visit.note}`, who: visit.fixer ?? j.assigneeName, badge: "Today", act: "snag", care: false, days: 0 }); continue; }
    const wants = mine.find((s) => (s.fixOn !== null && s.fixOn < today) || s.late || s.stands === "order" || (s.fixOn === null && s.stands !== "way"));
    if (j.markedDone) { if (wants) ask.push({ ...row, what: `Snag: ${wants.note}`, badge: wants.fixOn !== null && wants.fixOn < today ? "Its day passed" : wants.stands === "here" ? "All of it is here" : standsSays(wants).replace(/\.$/, "") || "No day yet", act: "snag", care: true, days: between(wants.on, today) }); continue; }
    if (j.days.includes(today)) { put(now, last === today ? (j.days.length > 1 ? "Last day" : "Today") : `Day ${j.days.indexOf(today) + 1} of ${j.days.length}`, last === today ? "finished" : "open", false); continue; }
    if (arrive.has(j.id)) { put(ask, "Material on its way", "came", true, 0); continue; }
    if (last === null) { put(ask, "No day yet", "day", false, 0); continue; }
    if (over > ASK_DAYS) put(late, `${over} days late`, "day", true, over);
    else if (over > 0) put(ask, over === 1 ? "1 day over" : `${over} days over`, "finished", true, over);
    else if (wants) ask.push({ ...row, what: `Snag: ${wants.note}`, badge: standsSays(wants).replace(/\.$/, "") || "No day yet", act: "snag", care: true, days: between(wants.on, today) });
  }
  // what waits because of us stands before a job that only has no day; of the late ones the newest first: the oldest are often forgotten and not lost
  ask.sort((a, b) => Number(b.care) - Number(a.care) || a.days - b.days || a.jobId - b.jobId); late.sort((a, b) => a.days - b.days || a.jobId - b.jobId);
  return { ask: ask.slice(0, SHOWN), late: late.slice(0, SHOWN), today: now.slice(0, SHOWN), counts: { ask: ask.length, late: late.length, today: now.length, week: soon, open: jobs.length } };
}

export const jobsNowRead: ReadCapability<Record<string, never>> = {
  id: "jobs.now", label: "The jobs that need somebody now", permissions: ["job.read"],
  validate(v) { return v !== null && typeof v === "object" && Object.keys(v).length === 0 ? { ok: true, value: {} } : { ok: false, reason: "this takes nothing" }; },
  async run(env) { return { measure: "jobs_now", ...(await jobsNow(env, todayHere())), derivedBy: "jobs-now.jobsNow" }; },
};
