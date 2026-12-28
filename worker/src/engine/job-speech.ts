// JOBS BY VOICE (docs/decisions/jobs-by-voice.md): a new job over so many days, other days for one that is there, and one that is done. Declared as data like every other entry (speech.ts), run by the same runner. The model only says whose job it is and what it is; the days are read from the sentence itself (spoken-days.ts), and which job is meant is
// worked out from the open jobs, or asked. Everything here is only proposed.
import { endFor, nextDay, workDays } from "./job-days";
import { allJobs, type JobView } from "./jobs";
import { dayName, readDays, type SaidDays } from "./spoken-days";
import { askInstead, withNote, type BuildContext, type Speech } from "./speech";
import { jobOf } from "./won";

const DAYS_SAY = "the words about the days, copied exactly from the sentence (Friday for three days; from 5 to 7 January; two days later; and work the weekend), only if the person said any; never work out a date";
const JOB_SAYS = "which work it is, in the person's words (the blinds), only if the person said";
/** A question is not a request. "Can you move it to Monday?" is one. */
const ASKED = [/^\s*(?:when|what|did|does|do|is|are|was|were|how|who|which|has|have|should)\b/i, /^(?!\s*(?:can|could|will|would) (?:you|we)\b)[\s\S]*\?\s*$/i] as const;
const MOVING = /\b(?:mov(?:e|ed|ing)|shift|push|postpone|delay|bring|reschedule|change)\b/i, WHICH_DAY = "Which day does it start?";

/** The days as a payload holds them. */
function span(on: string, d: SaidDays, weekends: boolean): { scheduledOn: string; endsOn: string | null; weekends?: true } {
  const end = d.endsOn ?? endFor(on, d.count ?? 1, weekends), endsOn = end === on ? null : end;
  const touches = endsOn !== null && workDays({ scheduledOn: on, endsOn, weekends: true }).length !== workDays({ scheduledOn: on, endsOn, weekends: false }).length;
  return { scheduledOn: on, endsOn, ...(weekends && touches ? { weekends: true as const } : {}) };
}
const daysOf = (j: JobView): string => j.scheduledOn === null ? "no day yet" : j.endsOn === null ? dayName(j.scheduledOn) : `${dayName(j.scheduledOn)} to ${dayName(j.endsOn)}`;
const wordsOf = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !["the", "job", "jobs", "work", "one", "for", "his", "her", "their", "our", "that", "this"].includes(w));
const bare = (s: string): string => s.replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, "");

/** The work without its words about days, written as it was when there are none. */
function withoutDays(s: string, today: string): string {
  const r = readDays(s, today), rest = bare(r.rest);
  return !rest || (Object.keys(r.days).length === 0 && r.ask === null && r.clock === null) ? s : rest.charAt(0).toUpperCase() + rest.slice(1);
}
/** Which open job is meant: the one on the page they are on, or the one that fits whose it is, what it is and the day it is on. More than one, or none, is asked, never guessed. */
async function theJob(v: Record<string, string | number | boolean>, c: BuildContext): Promise<{ one: JobView } | ReturnType<typeof askInstead>> {
  const { env, today, scope, said } = c, day = c.days?.theOneOn, words = v.job === undefined ? [] : wordsOf(readDays(String(v.job), today, { move: true }).rest), open = await allJobs(env, { status: "open" }, today);
  const named = v.customer !== undefined || words.length > 0 || day !== undefined || c.pickOn !== undefined;
  if (!named) {
    const id = scope?.kind === "job" ? scope.id : scope?.kind === "quotation" ? await jobOf(env, scope.id) : null, here = open.find((j) => j.id === id);
    if (here) return { one: here };
    if (scope?.kind !== "party") return askInstead("invalid_input", id === null ? "Whose job is that?" : "That job is not open any more, so nothing was changed.");
  }
  const party = v.customer ?? (scope?.kind === "party" && words.length === 0 ? scope.id : undefined), theirs = open.filter((j) => party === undefined || j.partyId === party);
  const who = c.names.customer ?? said.customer ?? (party === undefined ? null : theirs[0]?.partyName ?? "That customer");
  if (theirs.length === 0) return askInstead("not_found", who ? `${who} has no open job, so nothing was changed.` : "There is no open job, so nothing was changed.");
  const about = (j: JobView): string => `${j.description} ${j.siteAddress ?? ""} ${j.reference ?? ""} ${j.partyName}`.toLowerCase();
  let fit = theirs.filter((j) => words.every((w) => about(j).split(/[^a-z0-9]+/).some((x) => x.startsWith(w) || (x.length > 3 && w.startsWith(x)))));
  if (day !== undefined) fit = fit.filter((j) => j.days.some((d) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7 === day));
  if (c.pickOn !== undefined) fit = fit.filter((j) => j.days.includes(c.pickOn!));
  if (fit.length === 1) return { one: fit[0] };
  const list = fit.length ? fit : theirs, names = list.slice(0, 5).map((j) => `${j.description}${who ? "" : ` for ${j.partyName}`} (${daysOf(j)})`);
  if (list.length === 1) return askInstead("invalid_input", `I only find ${names[0]}${who ? ` for ${who}` : ""}. Is that the one you mean? Which job should it be?`);
  return askInstead("invalid_input", `${fit.length ? "" : "I do not find that one. "}${who ? `${who} has` : "There are"} ${list.length} open jobs: ${names.slice(0, -1).join(", ")} ${list.length > 5 ? "and more, such as" : "and"} ${names[names.length - 1]}. Which one do you mean?`);
}

/** Other days for a job that is there, or what has to be asked first. */
async function otherDays(v: Record<string, string | number | boolean>, c: BuildContext): Promise<{ jobId: number; scheduledOn: string | null; endsOn?: string | null; weekends?: true } | ReturnType<typeof askInstead>> {
  const r = c.days, d = r?.days ?? {}, found = await theJob(v, c); if (!("one" in found)) return found;
  const j = found.one, name = `${j.description} for ${j.partyName}`;
  if (r?.ask) return askInstead("invalid_input", r.ask);
  if (d.none) return { jobId: j.id, scheduledOn: null };
  const has = j.days.length, weekends = d.weekends ?? j.weekends;
  let on = d.on ?? j.scheduledOn, said: SaidDays = d;
  // "move it from Monday to Wednesday": from the day it starts on is a move; anything else said that way is a stretch, unless they are moving it
  if (r?.fromTo && MOVING.test(c.text)) {
    const same = j.scheduledOn !== null && (j.scheduledOn === r.fromTo.from || nextDay(j.scheduledOn, 7) === r.fromTo.from);
    if (!same) return askInstead("invalid_input", `${name} is on ${daysOf(j)} now. Which day should it start?`);
    on = r.fromTo.to; said = { ...d, endsOn: undefined };
  }
  if (Object.keys(d).length === 0) return askInstead("invalid_input", `${name} is on the calendar for ${daysOf(j)}. Which days should it be?`.replace("on the calendar for no day yet", "not on the calendar yet"));
  if (on === null) return askInstead("invalid_input", WHICH_DAY);
  if (d.shift) {
    if (j.scheduledOn === null) return askInstead("invalid_input", WHICH_DAY);
    if (d.shift.unit === "week") on = nextDay(on, 7 * d.shift.n);
    else for (let n = Math.abs(d.shift.n); n > 0; ) { on = nextDay(on, Math.sign(d.shift.n)); if (weekends || ![0, 6].includes(new Date(`${on}T00:00:00Z`).getUTCDay())) n--; }
  }
  const count = said.count ?? Math.max(has, 1) + (d.more ?? 0);
  if (count < 1) return askInstead("invalid_input", `${name} takes ${has} ${has === 1 ? "day" : "days"} now. How many days should it take?`);
  // the last day alone, and it is before the first: they mean to move it, or they misspoke
  if (said.endsOn !== undefined && said.endsOn < on) return askInstead("invalid_input", `${name} starts on ${dayName(on)}, after that. Which day should it start?`);
  // only another first day: the engine keeps its length, a Saturday somebody chose included
  if (said.on !== undefined && said.count === undefined && said.endsOn === undefined && d.more === undefined && d.weekends === undefined) return { jobId: j.id, scheduledOn: on };
  const at = span(on, { ...(said.endsOn !== undefined ? { endsOn: said.endsOn } : { count }) }, weekends);
  return at.scheduledOn === j.scheduledOn && at.endsOn === j.endsOn && (at.weekends === true) === j.weekends ? askInstead("invalid_input", `${name} is already on ${daysOf(j)}, so nothing was changed.`) : { jobId: j.id, ...at };
}

export const JOB_SPEECH: readonly Speech[] = [
  { id: "job.create", notWhen: [/^\s*(?:move|push|postpone|delay|reschedule)\b/i], describes: "Make a new job for a customer, with the day it starts and for how long if the person said so (it is only proposed; a person approves it).",
    arguments: { customer: "the customer's name, as the person said it", description: "the work, in a few words, as the person said it (lounge floor), without the words about days", site: "the site address, only if the person said", when: DAYS_SAY },
    slots: { description: { kind: "text", param: "description", max: 200 }, site: { kind: "text", param: "site", max: 200, optional: true }, when: { kind: "days", optional: true }, customer: { kind: "customer", param: "partyId" } },
    write: { build: (v, { days: r, today }) => {
      const d = r?.days ?? {}, anything = Object.keys(d).some((k) => k !== "none"), what = withoutDays(String(v.description), today);
      if (r?.ask) return askInstead("invalid_input", r.ask);
      if (anything && d.on === undefined) return askInstead("invalid_input", WHICH_DAY);
      const at = d.on === undefined ? {} : span(d.on, d, d.weekends === true), end = (at as { endsOn?: string | null }).endsOn;
      // a job has days and no times: a time that was said stays in its words, where it can be seen
      return { partyId: v.customer, description: r?.clock && !what.includes(r.clock) ? `${what} (${r.clock})`.slice(0, 200) : what, ...(v.site !== undefined ? { siteAddress: v.site } : {}), ...at, ...(end === null ? { endsOn: undefined } : {}) };
    } } },
  { id: "job.schedule", notWhen: ASKED, describes: "Change the DAYS of a job that is already there: move it, make it longer or shorter, work the weekend, or take it off the calendar (it is only proposed; a person approves it). Never for a new job.",
    arguments: { customer: "whose job it is, as the person said it, only if they said", job: JOB_SAYS, when: DAYS_SAY },
    slots: { customer: { kind: "customer", param: "partyId", optional: true }, job: { kind: "text", param: "job", max: 120, optional: true }, when: { kind: "days", optional: true, move: true } },
    write: { build: async (v, c) => {
      const p = await otherDays(v, c), at = c.days?.clock;
      return at && "jobId" in p ? withNote(p, ` A job has days and no times, so "${at}" is not on it.`) : p;
    } } },
  { id: "job.complete", describes: "A job is DONE, the work is finished (it is only proposed; a person approves it).",
    notWhen: [...ASKED, /\b(?:not|isn'?t|hasn'?t|nearly|almost|half|until|when|before|once|if|will be|to be|by|every|all)\b/i], mustSay: /\b(?:done|finished|complete[d]?|wrapped up)\b/i,
    arguments: { customer: "whose job it is, as the person said it, only if they said", job: JOB_SAYS, when: "the weekday the job is on, copied from the sentence, only to say which job it is" },
    slots: { customer: { kind: "customer", param: "partyId", optional: true }, job: { kind: "text", param: "job", max: 120, optional: true }, when: { kind: "days", optional: true, move: true, names: true } },
    write: { build: async (v, c) => { const f = await theJob(v, c); return "one" in f ? { jobId: f.one.id } : f; } } },
];
