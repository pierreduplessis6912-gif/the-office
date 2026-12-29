// THE DAYS OF A JOB (docs/decisions/jobs-and-scheduling.md, "A job over several days"). Pierre, 2026-12-28: "jobs have a single date selection in the calender but jobs can run over multiple days". A job has a first day and may have a last one. Saturdays and Sundays between the two are not working days unless somebody
// says that they are; a first or last day that a person chose is one, whatever day it is. The app counts the same way (app/lib/data/job_days.dart); the same examples pin both.
export const MOST_JOB_DAYS = 92;
export interface JobDays { scheduledOn: string | null; endsOn: string | null; weekends: boolean }

export const nextDay = (iso: string, n = 1): string => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const isWeekend = (iso: string): boolean => [0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay());
/** The last day it is on: the first one when it takes a day, null when it has no day yet. */
/** The business's own date, for a check that is given none. */
export const todayHere = (): string => new Date(Date.now() + 2 * 3_600_000).toISOString().slice(0, 10);
export const lastDay = (j: Pick<JobDays, "scheduledOn" | "endsOn">): string | null => j.endsOn ?? j.scheduledOn;
/** Every day somebody works on it, in order. */
export function workDays(j: JobDays): string[] {
  const from = j.scheduledOn, to = lastDay(j), out: string[] = []; if (from === null || to === null) return out;
  for (let d = from; d <= to; d = nextDay(d)) if (d === from || d === to || j.weekends || !isWeekend(d)) out.push(d);
  return out;
}
/** The last day of work of [count] days that begins on [from]. */
export function endFor(from: string, count: number, weekends: boolean): string {
  let d = from; for (let n = 1; n < count; ) { d = nextDay(d); if (weekends || !isWeekend(d)) n++; }
  return d;
}
/** Why [iso] is no day a job can be put on, or null: a real day, not gone by, and within two years. */
export function dayTrouble(iso: string, today: string): string | null {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return "no such day";
  return iso < today ? "gone by" : iso > nextDay(today, 731) ? "too far ahead" : null;
}
/** Why these days cannot be, or null. */
export function daysTrouble(from: string | undefined | null, to: string | undefined | null): string | null {
  if (!to) return null; if (!from) return "say the first day too";
  if (to < from) return "the last day is before the first";
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) >= MOST_JOB_DAYS ? `a job can run over at most ${MOST_JOB_DAYS} days; make a second job for the rest` : null;
}
