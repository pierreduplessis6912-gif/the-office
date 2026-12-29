// WHAT IF (docs/decisions/insight.md). Pierre, 2026-12-29: insights should surface "but should also allow an owner to dream hypotheticals". The jobs that were really finished, worked out again with something changed, beside what they really left; and what it would take: how many jobs a new cost asks for, how many a higher price can afford to lose, how many it is to a goal.
// It is a sum on work that was done, never a forecast, and it says so. Nothing is recorded.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { during, rand } from "./insight";
import { jobFacts, keptOf } from "./insight-facts";

/** Percentages are of what it was: 5 is five percent more, -10 is ten percent less. [monthlyMinor]: a new cost every month (somebody hired, a rent). [goalMinor]: what they want to keep in a year. */
export interface Dream { from: string; to: string; pricePercent?: number; materialPercent?: number; labourPercent?: number; workPercent?: number; monthlyMinor?: number; goalMinor?: number; withoutId?: number; partyId?: number }
export const PERCENTS = ["pricePercent", "materialPercent", "labourPercent", "workPercent"] as const;
const JOBS = (n: number): string => `${n} ${n === 1 ? "job" : "jobs"}`;

export async function dream(env: Env, d: Dream, today: string) {
  const all = (await jobFacts(env, today)).filter((j) => j.on >= d.from && j.on <= d.to && j.done && (d.partyId === undefined || j.partyId === d.partyId)), base = all.filter((j) => j.costs);
  if (base.length === 0) throw new EngineError("invalid_state", `There are no finished jobs with their costs in ${during(d, today)}, so there is nothing to work it out on yet.`);
  const stay = d.withoutId === undefined ? base : base.filter((j) => j.partyId !== d.withoutId); if (d.withoutId !== undefined && stay.length === base.length) throw new EngineError("not_found", `There was no finished work for them ${during(d, today)}, so losing them would change nothing.`);
  const more = (p: number | undefined): number => 1 + (p ?? 0) / 100, sum = (f: (j: (typeof base)[number]) => number, l = stay): number => l.reduce((n, j) => n + f(j), 0), work = more(d.workPercent), first = base.reduce((m, j) => (j.on < m ? j.on : m), d.to);
  // the months there was work in, so half a year of figures is not called a year
  const span = (a: string, b: string): number => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) + 1, months = Math.max(1, span(first, d.to));
  const income = Math.round(sum((j) => j.incomeMinor) * more(d.pricePercent) * work), material = Math.round(sum((j) => j.materialMinor) * more(d.materialPercent) * work), labour = Math.round(sum((j) => j.labourMinor) * more(d.labourPercent) * work), fixed = (d.monthlyMinor ?? 0) * months;
  const really = sum(keptOf, base), would = income - material - labour - fixed, count = Math.round(stay.length * work), each = count > 0 ? (income - material - labour) / count : 0, says: string[] = [], who = d.withoutId === undefined ? null : base.find((j) => j.partyId === d.withoutId)!.customer;
  const p = (n: number | undefined, up: string, down: string): string | null => (n ? `${Math.abs(n)}% ${n > 0 ? up : down}` : null), changes = [p(d.pricePercent, "more for the same work", "less for the same work"), p(d.materialPercent, "more for materials", "less for materials"), p(d.labourPercent, "more for labour", "less for labour"), p(d.workPercent, "more work of the same sort", "less work"), d.monthlyMinor ? `${rand(d.monthlyMinor)} more to pay every month` : null, who ? `no work from ${who}` : null].filter((x): x is string => x !== null);
  if (changes.length) says.push(`${would < 0 ? `You would have been ${rand(-would)} short` : `You would have kept ${rand(would)}`} instead of ${really < 0 ? `being ${rand(-really)} short` : would < 0 ? `keeping ${rand(really)}` : rand(really)}: ${rand(Math.abs(would - really))} ${would >= really ? "more" : "less"}.`, `That is with ${changes.join(", ")}, on the ${JOBS(base.length)} you finished ${during(d, today)}.`);
  else says.push(`The ${JOBS(base.length)} you finished ${during(d, today)} left you ${rand(really)}, about ${rand(each)} a job.`);
  // what it takes to be where it was
  let jobsToBreakEven: number | null = null, jobsYouCouldLose: number | null = null;
  if (changes.length && would < really) { if (each > 0) { jobsToBreakEven = Math.ceil((really - would) / each); const m = Math.ceil((jobsToBreakEven * 10) / months) / 10; says.push(`To be where you were you would need ${JOBS(jobsToBreakEven)} more like these, about ${m} a month on top of the ${Math.round((count * 10) / months) / 10} you do.`); } else says.push("Each job would then cost you more than it brings in, so more work would not make it up."); }
  else if ((d.pricePercent ?? 0) > 0 && would > really && each > 0) { jobsYouCouldLose = Math.floor((would - really) / each); says.push(`You could lose ${jobsYouCouldLose} of those ${JOBS(count)} to the higher price and still be where you were.`); }
  let goal: { goalMinor: number; jobsNeeded: number | null; aMonth: number | null; nowAMonth: number; orPricePercent: number | null } | null = null;
  if (d.goalMinor !== undefined) {
    const yearNow = Math.round((count * 120) / months) / 10, fixedYear = (d.monthlyMinor ?? 0) * 12, need = each > 0 ? Math.ceil((d.goalMinor + fixedYear) / each) : null, year = 12 / months, gap = d.goalMinor - would * year, price = income > 0 ? Math.round((gap * 1000) / (income * year)) / 10 : null;
    goal = { goalMinor: d.goalMinor, jobsNeeded: need, aMonth: need === null ? null : Math.ceil((need * 10) / 12) / 10, nowAMonth: Math.round((count * 10) / months) / 10, orPricePercent: price !== null && price > 0 ? price : null };
    says.push(gap <= 0 ? `To keep ${rand(d.goalMinor)} in a year you are there already at this pace.` : need === null ? `To keep ${rand(d.goalMinor)} in a year each job has to leave something first.` : `To keep ${rand(d.goalMinor)} in a year takes about ${JOBS(need)}, ${goal.aMonth} a month; you do about ${Math.round(yearNow)} a year now. Or the same work at ${goal.orPricePercent}% more.`);
  }
  const notes = ["A sum on work you already did, not a forecast: it does not know who would say no to a higher price, or whether the extra work is there to be had."];
  if (all.length > base.length) notes.push(`${JOBS(all.length - base.length)} with no costs recorded left out.`); const noTime = base.filter((j) => j.labourMinor === 0).length; if (noTime) notes.push(`No time was logged on ${noTime === base.length ? "any" : noTime} of these jobs, so their labour is not in it.`);
  if (months < 12) notes.push(`There are only ${months} ${months === 1 ? "month" : "months"} of finished work to go on.`); if (d.monthlyMinor) notes.push(`The monthly cost is counted for ${months} ${months === 1 ? "month" : "months"}.`);
  return { question: { ...d, ...(who ? { without: who } : {}) }, says: says.join(" "), really: { incomeMinor: sum((j) => j.incomeMinor, base), materialMinor: sum((j) => j.materialMinor, base), labourMinor: sum((j) => j.labourMinor, base), keptMinor: really, jobs: base.length }, would: { incomeMinor: income, materialMinor: material, labourMinor: labour, monthlyCostsMinor: fixed, keptMinor: would, jobs: count }, differenceMinor: would - really, eachJobMinor: Math.round(each), months, jobsToBreakEven, jobsYouCouldLose, goal, notes, measure: "insight_what_if" };
}
