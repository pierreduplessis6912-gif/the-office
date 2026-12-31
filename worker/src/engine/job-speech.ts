// JOBS BY VOICE (docs/decisions/jobs-by-voice.md): a new job over so many days, other days for one that is there, and one that is done. Declared as data like every other entry (speech.ts), run by the same runner. The model only says whose job it is and what it is; the days are read from the sentence itself (spoken-days.ts), and which job is meant is
// worked out from the open jobs, or asked. Everything here is only proposed.
import { endFor, nextDay, workDays } from "./job-days";
import { allJobs, type JobView } from "./jobs";
import { telling } from "./briefing";
import { near } from "./names";
import { dayName, readDays, type DaysRead, type SaidDays } from "./spoken-days";
import { askInstead, withNote, type BuildContext, type Meant, type Speech } from "./speech";
import { jobOf } from "./won";

const DAYS_SAY = "the words about the days, copied exactly from the sentence (Friday for three days; from 5 to 7 January; two days later; and work the weekend), only if the person said any; never work out a date";
const JOB_SAYS = "which work it is, in the person's words (the blinds), only if the person said";
/** A question is not a request. "Can you move it to Monday?" is one. */
/** Told NOT to do it. The real model put up a card for "Don't put Sipho on Ward's job" (run 52517532400, S8). "Don't work the weekend" is about the days, and "don't forget to" asks for it. */
export const TOLD_NOT = /\b(?:don['\u2019]?t|do not|never|no need to|must not|mustn['\u2019]?t|shouldn['\u2019]?t|should not)\s+(?!forget)(?:[a-z']+\s+){0,2}?(?:put|send|assign|give|get|book|take|swap|move|push|shift|postpone|delay|reschedule|bring|cancel|call|scrap|order|invoice|bill|ask|charge|accept|make|change|mark|schedule|create|add|start|close)\b/i;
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
export async function theJob(v: Record<string, string | number | boolean>, c: BuildContext): Promise<{ one: JobView } | ReturnType<typeof askInstead>> {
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

type Days = { scheduledOn: string | null; endsOn?: string | null; weekends?: true };
type Asked = ReturnType<typeof askInstead>;
const asked = (x: object): x is Asked => "askInstead" in x;
/** Other days for a job that is there, or what has to be asked first: what the rules read, held against what the model took it for. */
async function otherDays(v: Record<string, string | number | boolean>, c: BuildContext): Promise<{ out: ({ jobId: number } & Days) | Asked; note: string }> {
  const found = c.meant?.jobId !== undefined ? await theirJob(c) : await theJob(v, c); if (!("one" in found)) return { out: found, note: "" };
  const j = found.one, rules = await ruleDays(j, c); if (!c.meant) return { out: rules, note: "" };
  // moved with nothing said about how long: the rules leave the last day to the engine, so it is worked out here to hold the two side by side
  const read = !asked(rules) && rules.scheduledOn !== null && rules.endsOn === undefined ? { ...rules, ...meantDays({ start: rules.scheduledOn, said: "", talk: "" }, j) } : rules;
  const a = agreed(read, meantDays(c.meant, j), c.days, { scheduledOn: j.scheduledOn, endsOn: j.endsOn, ...(j.weekends ? { weekends: true as const } : {}) }, c.meant.words);
  return { out: asked(a.out) ? a.out : { jobId: j.id, ...a.out }, note: a.note };
}
async function ruleDays(j: JobView, c: BuildContext): Promise<({ jobId: number } & Days) | Asked> {
  const r = c.days, d = r?.days ?? {}, name = `${j.description} for ${j.partyName}`;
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

/** What the model says the days are, as a payload holds them, or why they cannot be. Only a first day, a number of days of work and the like are its own; the last day is worked out here. */
export function meantDays(m: Meant, j: Pick<JobView, "scheduledOn" | "endsOn" | "weekends" | "days"> | null): Days | null {
  if (m.off) return { scheduledOn: null };
  if (m.start === undefined && m.days === undefined && m.end === undefined && m.weekends === undefined) return null;
  const on = m.start ?? j?.scheduledOn ?? null, weekends = m.weekends ?? j?.weekends ?? false; if (on === null) return null;
  // the same length on other days, a Saturday somebody chose included: the engine keeps it
  if (j && m.start !== undefined && m.end === undefined && m.weekends === undefined && (m.days === undefined || m.days === j.days.length)) { const at = span(on, { count: Math.max(1, j.days.length) }, j.weekends); return at; }
  if (m.end !== undefined && m.end < on) return null;
  return span(on, m.end !== undefined ? { endsOn: m.end } : { count: m.days ?? Math.max(1, j?.days.length ?? 1) }, weekends);
}
const full = (d: Days): string => (d.scheduledOn === null ? "off the calendar" : `${dayName(d.scheduledOn)}${d.endsOn ? ` to ${dayName(d.endsOn)}${d.weekends ? ", weekends too" : ""}` : ""}`);
const alike = (a: Days, b: Days): boolean => a.scheduledOn === b.scheduledOn && (a.endsOn ?? null) === (b.endsOn ?? null) && (a.weekends === true) === (b.weekends === true);
/** The two readings, side by side. The same: it goes on. Two different days: the person is asked which. Words only the model could place: its reading is taken and said back. Days that nobody said are never the model's to add. [was] is a job's days now. */
export function agreed(rules: Days | Asked, meant: Days | null, read: DaysRead | undefined, was: Days | null, words: readonly string[] = []): { out: Days | Asked; note: string } {
  if (meant === null) return { out: rules, note: "" };
  if (asked(rules)) {
    if (read?.oneOf && meant.scheduledOn !== null && read.oneOf.includes(meant.scheduledOn)) return { out: meant, note: ` I took it as ${full(meant)}.` };
    // no day the rules know of, but a word of the business's own: what it means was in the briefing
    const own = read?.ask === null && Object.keys(read.days).length === 0 ? words[0] : undefined, placed = read?.unplaced ?? own;
    if (placed === undefined) return { out: rules, note: "" };
    if (was && alike(was, meant)) return { out: rules, note: "" };
    return { out: meant, note: ` I took "${placed}" as ${full(meant)}.` };
  }
  const { jobId: _id, ...said } = rules as Days & { jobId?: number }; void _id;
  // the first day is agreed and nobody said how long, but for a word of the business's own ("the usual"): that is what it means
  if (words.length > 0 && !alike(said, meant) && said.scheduledOn === meant.scheduledOn && read?.days.count === undefined && read?.days.endsOn === undefined && read?.days.more === undefined) return { out: meant, note: ` I took it as ${full(meant)}.` };
  return alike(said, meant) ? { out: said, note: "" } : { out: askInstead("invalid_input", `Do you mean ${full(meant)}, or ${full(said)}?`), note: "" };
}
/** The job the model pointed at, only when what was said points there too: more words of the sentence fit it than any other open job. As many fit another one: asked. */
export async function theirJob(c: BuildContext): Promise<{ one: JobView } | Asked> {
  const open = await allJobs(c.env, { status: "open" }, c.today, c.meant!.among ? (j) => c.meant!.among!.includes(j.id) : undefined), it = open.find((j) => j.id === c.meant!.jobId);
  if (!it) return askInstead("invalid_input", "Which job do you mean?");
  const parts = (j: JobView): string[] => `${j.partyName} ${j.assigneeName ?? ""} ${j.description} ${j.siteAddress ?? ""} ${j.reference ?? ""}`.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const fits = (words: string[], j: JobView): number => words.filter((w) => near(w, [{ id: 0, name: parts(j).join(" ") }]).sure.length > 0).length;
  const day = c.days?.theOneOn, onDay = (j: JobView): number => (c.pickOn !== undefined ? Number(j.days.includes(c.pickOn)) : 0) + (day === undefined ? 0 : Number(j.days.some((d) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7 === day)));
  for (const words of [telling(c.meant!.said), telling(c.meant!.talk)]) {
    const mine = fits(words, it) + onDay(it); if (mine === 0) continue;
    const others = open.filter((j) => j.id !== it.id && fits(words, j) + onDay(j) >= mine);
    if (others.length === 0) return { one: it };
    const list = [it, ...others].sort((a, b) => a.id - b.id), names = list.slice(0, 4).map((j) => `${j.description} for ${j.partyName} (${daysOf(j)}${j.assigneeName ? `, ${j.assigneeName}` : ""})`);
    return askInstead("invalid_input", `Which one do you mean: ${names.join(" or ")}${list.length > 4 ? ", or another" : ""}?`);
  }
  if (c.scope?.kind === "job" && c.scope.id === it.id) return { one: it };
  return askInstead("invalid_input", "Whose job is that?");
}

/** A snag has actions of its own (snag-speech.ts). */
const SNAG = /\bsnags?\b/i;
export const JOB_SPEECH: readonly Speech[] = [
  { id: "job.create", notWhen: [TOLD_NOT, SNAG, /^\s*(?:move|push|postpone|delay|reschedule)\b/i], describes: "Make a new job for a customer, with the day it starts and for how long if the person said so (it is only proposed; a person approves it).",
    arguments: { customer: "the customer's name, as the person said it", description: "the work, in a few words, as the person said it (lounge floor), without the words about days", site: "the site address, only if the person said", when: DAYS_SAY },
    slots: { description: { kind: "text", param: "description", max: 200 }, site: { kind: "text", param: "site", max: 200, optional: true }, when: { kind: "days", optional: true }, customer: { kind: "customer", param: "partyId" } },
    write: { build: (v, { days: r, today, meant }) => {
      const d = r?.days ?? {}, anything = Object.keys(d).some((k) => k !== "none"), what = withoutDays(String(v.description), today);
      const rules = r?.ask ? askInstead("invalid_input", r.ask) : anything && d.on === undefined ? askInstead("invalid_input", WHICH_DAY) : d.on === undefined ? null : span(d.on, d, d.weekends === true);
      // no day was said: one the model put there is not taken
      const own = rules === null && meant?.words?.length ? askInstead("invalid_input", WHICH_DAY) : null, theirs = own && meantDays(meant!, null);
      const a = own && theirs ? agreed(own, theirs, r, null, meant!.words) : rules === null ? { out: {}, note: "" } : meant ? agreed(rules, meantDays(meant, null), r, null, meant.words) : { out: rules, note: "" };
      if (asked(a.out)) return a.out;
      const at = a.out, end = (at as { endsOn?: string | null }).endsOn;
      // a job has days and no times: a time that was said stays in its words, where it can be seen
      const made = { partyId: v.customer, description: r?.clock && !what.includes(r.clock) ? `${what} (${r.clock})`.slice(0, 200) : what, ...(v.site !== undefined ? { siteAddress: v.site } : {}), ...at, ...(end === null ? { endsOn: undefined } : {}) };
      return a.note ? withNote(made, a.note) : made;
    } } },
  { id: "job.schedule", notWhen: [...ASKED, TOLD_NOT, SNAG], describes: "Change the DAYS of a job that is already there: move it, make it longer or shorter, work the weekend, or take it off the calendar (it is only proposed; a person approves it). Never for a new job.",
    arguments: { customer: "whose job it is, as the person said it, only if they said", job: JOB_SAYS, when: DAYS_SAY },
    slots: { customer: { kind: "customer", param: "partyId", optional: true }, job: { kind: "text", param: "job", max: 120, optional: true }, when: { kind: "days", optional: true, move: true } },
    write: { build: async (v, c) => {
      const { out, note } = await otherDays(v, c), at = c.days?.clock, more = `${note}${at ? ` A job has days and no times, so "${at}" is not on it.` : ""}`;
      return more && !asked(out) ? withNote(out, more) : out;
    } } },
  { id: "job.complete", describes: "A job is DONE, the work is finished (it is only proposed; a person approves it).",
    notWhen: [...ASKED, TOLD_NOT, SNAG, /\b(?:not|isn'?t|hasn'?t|nearly|almost|half|until|when|before|once|if|will be|to be|by|every|all(?! (?:done|finished|completed?)))\b/i], mustSay: /\b(?:done|finished|complete[d]?|wrapped up)\b/i,
    arguments: { customer: "whose job it is, as the person said it, only if they said", job: JOB_SAYS, when: "the weekday the job is on, copied from the sentence, only to say which job it is" },
    slots: { customer: { kind: "customer", param: "partyId", optional: true }, job: { kind: "text", param: "job", max: 120, optional: true }, when: { kind: "days", optional: true, move: true, names: true } },
    write: { build: async (v, c) => { const f = c.meant?.jobId !== undefined ? await theirJob(c) : await theJob(v, c); return "one" in f ? { jobId: f.one.id } : f; } } },
];
