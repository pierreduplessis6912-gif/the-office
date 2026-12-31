// THE WEEK, WHO IS WHERE (docs/decisions/jobs-week.md): the people down the side, the days across, a block for each job, who is off, and the rain. It only reads: a job slid to another day or another person is the ordinary change of days (job.schedule), held and approved.
import type { Env } from "../types";
import type { ReadCapability } from "./capabilities";
import { addDays, capacityFor } from "./capacity";
import { businessProfile } from "./business";
import { lastDay, todayHere } from "./job-days";
import { allJobs } from "./jobs";
import { forecastAt, isOutside } from "./weather";

const TRAY = 30;
export interface WeekJob { id: number; customer: string; what: string; assigneeId: number | null; from: string | null; to: string | null; /** Every day somebody works on it, also outside this week. */ days: string[]; weekends: boolean; outside: boolean }
export interface JobsWeek { from: string; to: string; today: string; days: Array<{ on: string; maxC: number | null; workMm: number | null; sky: string | null }>; people: Array<{ id: number; name: string; off: string[] }>; jobs: WeekJob[]; /** Jobs with no day yet, to be put on one. */ noDay: WeekJob[]; more: number }

export async function jobsWeek(env: Env, from: string, today: string): Promise<JobsWeek> {
  const to = addDays(from, 6), c = await capacityFor(env, { from, to }, today), all = (await allJobs(env, { status: "open" }, today)).filter((j) => !j.markedDone), pin = (await businessProfile(env)).mapPin, sky = pin && to >= today && from <= addDays(today, 7) ? await forecastAt(pin, today) : null;
  const job = (j: (typeof all)[number]): WeekJob => ({ id: j.id, customer: j.partyName, what: j.description, assigneeId: j.assigneeId, from: j.scheduledOn, to: lastDay(j), days: j.days, weekends: j.weekends, outside: isOutside(j.description) }), none = all.filter((j) => j.scheduledOn === null);
  return {
    from, to, today, days: Array.from({ length: 7 }, (_, i) => { const on = addDays(from, i), d = sky?.days.find((x) => x.on === on); return { on, maxC: d?.maxC ?? null, workMm: d?.workMm ?? null, sky: d?.sky ?? null }; }),
    people: c.installers.map((p) => ({ id: p.id, name: p.name, off: p.days.filter((d) => d.state === "off").map((d) => d.date) })), jobs: all.filter((j) => j.days.some((d) => d >= from && d <= to)).map(job), noDay: none.slice(0, TRAY).map(job), more: Math.max(0, none.length - TRAY),
  };
}

export const jobsWeekRead: ReadCapability<{ from: string }> = {
  id: "jobs.week", label: "The week, who is where", permissions: ["job.read"],
  validate(v) {
    const p = (v ?? {}) as Record<string, unknown>, s = Object.keys(p).find((k) => k !== "from"); if (s) return { ok: false, reason: `${s} is not something this takes` };
    const given = p.from ?? todayHere(); if (typeof given !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(given) || Number.isNaN(Date.parse(`${given}T00:00:00Z`))) return { ok: false, reason: "from must be a day, like 2027-01-31" };
    return { ok: true, value: { from: addDays(given, -((new Date(`${given}T00:00:00Z`).getUTCDay() + 6) % 7)) } };   // the Monday of that week
  },
  async run(env, _viewer, v) { return { measure: "jobs_week", ...(await jobsWeek(env, v.from, todayHere())), derivedBy: "jobs-week.jobsWeek" }; },
};
