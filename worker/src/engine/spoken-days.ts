// THE DAYS SOMEBODY SAID ABOUT A JOB (docs/decisions/jobs-by-voice.md). Pierre, 2026-12-28: "why it cant tell the days yet". The model never works out a date: this reads the sentence itself, takes out every word about days that it can place, and when words about days are left over that it cannot place, it says what to ask. Nothing about days is dropped quietly.
import { nextDay } from "./job-days";

export interface SaidDays { on?: string; endsOn?: string; count?: number; /** so many days of work more, or fewer */ more?: number; /** so many days later, or earlier */ shift?: { n: number; unit: "day" | "week" }; weekends?: boolean; /** taken off the calendar */ none?: true }
/** [ask] is what is still to be said; [rest] is the sentence without its words about days; [clock] is a time of day, which a job does not have. */
export interface DaysRead { days: SaidDays; ask: string | null; rest: string; clock: string | null; /** "from Monday to Wednesday": a stretch, or a move from the one to the other (both read by themselves) */ fromTo?: { from: string; to: string };
  /** "Monday's job": which job is meant, by a weekday it is on (monday = 0) */ theOneOn?: number; /** the two things it can mean, for "the second one" */ maybe?: [SaidDays, SaidDays]; /** what is still missing, so that an answer to something else does not lose it */ open?: "start" | "length" | "both"; /** two first days were said (not Monday, make it Wednesday): which of them is meant is the model's to say, and said back */ oneOf?: [string, string]; /** days were said that the rules cannot place: the model may (understand.ts), and what it took them for is said back */ unplaced?: string; /** "next week", by its Monday: a weekday said in answer is in that week */ week?: string }

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const ONES = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const FIRSTS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth"];
const NUMBERS = new Map<string, number>([["a", 1], ["an", 1], ...ONES.map((w, i) => [w, i + 1] as [string, number]), ["twenty", 20], ["thirty", 30], ["thirty-one", 31], ["thirty one", 31], ...ONES.slice(0, 9).flatMap((w, i) => [[`twenty-${w}`, 21 + i], [`twenty ${w}`, 21 + i]] as Array<[string, number]>)]);
const ORDINALS = new Map<string, number>([...FIRSTS.map((w, i) => [w, i + 1] as [string, number]), ["twentieth", 20], ["thirtieth", 30], ["thirty-first", 31], ["thirty first", 31], ...FIRSTS.slice(0, 9).flatMap((w, i) => [[`twenty-${w}`, 21 + i], [`twenty ${w}`, 21 + i]] as Array<[string, number]>)]);
const any = (l: Iterable<string>): string => [...l].sort((a, b) => b.length - a.length).join("|");
const N = `(?:\\d{1,3}|${any(NUMBERS.keys())})`, WD = "(?:mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|saturday|sunday)", MO = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const NTH = `(?:\\d{1,2}(?:st|nd|rd|th)|${any(ORDINALS.keys())})`, Y = "(?:,?\\s+(?:in\\s+)?(20\\d\\d))?";
/** After "the 5th" these mean a floor, a street or a turn, never a date. */
const THING = "(?!\\s*-?\\s*(?:floor|storey|street|st\\b|avenue|ave|road|rd\\b|lane|job|coat|fix|phase|stage|time|room|bedroom|house|unit|door|one\\b|quote|invoice|of\\s+(?:the|\\d)))";
/** One day, however it is said. */
const D = `(?:20\\d\\d-\\d{2}-\\d{2}|(?:${WD}\\s*,?\\s+)?(?:the\\s+)?(?:${NTH}|\\d{1,2})\\s+(?:of\\s+)?${MO}\\b${Y.replace("(20", "(?:20")}|(?:${WD}\\s*,?\\s+)?${MO}\\s+(?:the\\s+)?(?:${NTH}|\\d{1,2})\\b${Y.replace("(20", "(?:20")}|(?:${WD}\\s+)?the\\s+${NTH}\\b${THING}|(?:${WD}\\s+)?\\d{1,2}(?:st|nd|rd|th)\\b${THING}|(?:the\\s+)?day after tomorrow|tomorrow|today|(?:(?:this|next|coming|this coming)\\s+)?${WD}\\b)`;
const TO_WORDS = "\\s*(?:-|\\b(?:to|until|till|til|through|thru|up to)\\b)\\s*";
const BARE = `(?:the\\s+)?(?:${NTH}|\\d{1,2})\\b`;

const real = (y: number, m: number, d: number): string | null => { const s = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, t = new Date(`${s}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s ? s : null; };
const weekday = (iso: string): number => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "Friday 8 January". */
export const dayName = (iso: string): string => { const d = new Date(`${iso}T00:00:00Z`); return `${cap(DAYS[weekday(iso)])} ${d.getUTCDate()} ${cap(MONTHS[d.getUTCMonth()])}`; };
const wdOf = (w: string): number => DAYS.findIndex((d) => d.startsWith(w.slice(0, 3)));
const moOf = (w: string): number => MONTHS.findIndex((m) => m.startsWith(w.slice(0, 3))) + 1;
/** A number in words or figures, or null. */
export const numberSaid = (w: string): number | null => { const n = NUMBERS.get(w.trim().toLowerCase()) ?? TENS.get(w.trim().toLowerCase().replace(/ /g, "-")) ?? (/^\d+$/.test(w.trim()) ? Number(w) : undefined); return n ?? null; };
const TENS = new Map<string, number>(["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"].flatMap((w, i) => [[w, 20 + 10 * i] as [string, number], ...ONES.slice(0, 9).map((o, k) => [`${w}-${o}`, 21 + 10 * i + k] as [string, number])]));
const numberOf = (w: string): number => { const s = w.trim().replace(/^the\s+/, "").replace(/\s+/g, " "); return NUMBERS.get(s) ?? ORDINALS.get(s) ?? parseInt(s, 10); };

type Day = { day: string } | { ask: string; maybe?: [SaidDays, SaidDays] };
/** One day as a date. [after]: the first day of a stretch, which its last day follows. */
function dayOf(said: string, today: string, after?: string): Day {
  const s = said.trim().replace(/\s+/g, " ");
  if (/^20\d\d-/.test(s)) { const [y, m, d] = s.split("-").map(Number), r = real(y, m, d); return r ? { day: r } : { ask: `There is no such day as ${s}. Which day is it?` }; }
  if (s === "today") return { day: today };
  if (s === "tomorrow") return { day: nextDay(today) };
  if (/day after tomorrow$/.test(s)) return { day: nextDay(today, 2) };
  const wd = new RegExp(`^(${WD})\\b`).exec(s)?.[1], rest = wd ? s.slice(wd.length).replace(/^\s*,?\s*/, "") : s;
  const both = new RegExp(`^(?:the )?(${NTH}|\\d{1,2}) (?:of )?(${MO})\\b(?:,? (?:in )?(20\\d\\d))?$`).exec(rest) ?? (() => { const m = new RegExp(`^(${MO}) (?:the )?(${NTH}|\\d{1,2})(?:,? (?:in )?(20\\d\\d))?$`).exec(rest); return m ? [m[0], m[2], m[1], m[3]] : null; })();
  const base = after ?? today;
  let day: string | null = null;
  if (both) {
    const d = numberOf(both[1] as string), m = moOf(both[2] as string), y = Number(base.slice(0, 4));
    if (both[3]) day = real(Number(both[3]), m, d);
    else {
      const this_ = real(y, m, d); day = this_ !== null && this_ >= base ? this_ : real(y + 1, m, d);
      // said without a year, and only just gone: next year is hardly what they mean
      if (this_ !== null && this_ < today && after === undefined && Date.parse(today) - Date.parse(this_) < 92 * 86_400_000) return { ask: `${d} ${cap(MONTHS[m - 1])} has already been. Which day do you mean?` };
    }
    if (day === null) return { ask: `There is no such day as ${d} ${cap(MONTHS[m - 1])}. Which day is it?` };
  } else if (rest && new RegExp(`^${BARE}$`).test(rest)) {
    const d = numberOf(rest); let [y, m] = base.split("-").map(Number);
    for (let i = 0; i < 12 && day === null; i++) { const r = real(y, m, d); if (r !== null && r >= base) day = r; if (++m > 12) { m = 1; y++; } }
    if (day === null) return { ask: "Which day is it?" };
  }
  if (day !== null) return wd && weekday(day) !== wdOf(wd) ? { ask: `${dayName(day).replace(/^\w+ /, "")} is a ${cap(DAYS[weekday(day)])}, not a ${cap(DAYS[wdOf(wd)])}. Which day do you mean?` } : { day };
  const near = new RegExp(`^(?:(this coming|this|next|coming) )?(${WD})$`).exec(s); if (!near) return { ask: "Which day is it?" };
  // a weekday is the next one after today (said on a Friday, Friday is a week away); the end of a stretch may be its own first day's weekday only a week on
  const ahead = (((wdOf(near[2]) - weekday(base)) % 7) + 7) % 7 || 7, first = nextDay(base, ahead);
  if (near[1] === "next" && after === undefined && weekday(today) + ahead < 7) return { ask: `Do you mean ${dayName(first)} or ${dayName(nextDay(first, 7))}?`, maybe: [{ on: first }, { on: nextDay(first, 7) }] };
  return { day: first };
}

/** Words about days that nothing above placed: they are asked about, never dropped. */
const LEFT = new RegExp(`\\b(?:${WD}|today|tomorrow|yesterday|weekends?|fortnight|days?|weeks?|months?|20\\d\\d-\\d|${NTH.replace(/\|(?:first|second|third)(?=[|)])/g, "")}${THING}\\s*(?!\\w)|\\d{1,2}\\s*${MO}\\b|${MO.replace("may|", "").replace("mar(?:ch)?|", "march|")}\\b|may\\s+\\d|(?:next|this|the new) year)(?!\\w)`, "i");
const NOT_SAID = "\\b(?:not|no|without|except|excluding|skip(?:ping)?|don'?t(?:\\s+\\w+){0,2})\\s+(?:on\\s+|over\\s+|the\\s+|any\\s+)*";

export function readDays(text: string, today: string, opts: { move?: boolean; /** a bare number answers "how many days?" */ count?: boolean; week?: string } = {}): DaysRead {
  let s = ` ${text.toLowerCase().replace(/[\u2013\u2014]/g, "-").replace(/\u2019/g, "'").replace(/\s+/g, " ")} `;
  const days: SaidDays = {}, asks: string[] = []; let fromTo: DaysRead["fromTo"], maybe: DaysRead["maybe"], open: DaysRead["open"], theOneOn: number | undefined, week = opts.week, unplaced: string | undefined, oneOf: DaysRead["oneOf"];
  const take = (re: string, f: (m: RegExpExecArray) => void): boolean => { const m = new RegExp(re, "i").exec(s); if (!m) return false; f(m); s = `${s.slice(0, m.index)} \u0001 ${s.slice(m.index + m[0].length)}`; return true; };
  const put = (d: Day, key: "on" | "endsOn"): void => { if ("ask" in d) { asks.push(d.ask); if (d.maybe && key === "on") maybe = d.maybe; if (key === "on") open ??= "start"; } else if (days[key] !== undefined && days[key] !== d.day) { asks.push(`Which day is it, ${dayName(days[key]!)} or ${dayName(d.day)}?`); if (key === "on") oneOf = [days[key]!, d.day]; } else days[key] = d.day; };

  let clock: string | null = null;
  take("(?:\\b(?:at|from|by)\\s+)?\\b(\\d{1,2}(?::\\d{2})?\\s?(?:am|pm)|\\d{1,2}:\\d{2}|\\d{1,2}h\\d{2})\\b(?:\\s+(?:in the\\s+)?(?:morning|afternoon|sharp))?", (m) => { clock = m[1]; });
  take("\\b(?:in the )?(morning|afternoon|evening)\\b", (m) => { clock ??= m[1]; });
  take("\\ball day\\b", () => undefined);
  if (opts.move) {
    take(`\\b(?:the )?(${WD})(?:'s)? job\\b`, (m) => { theOneOn = wdOf(m[1]); });
    s = s.replace(/\b(postpone|delay|move|push|hold|shift)\b([^\u0001]*?)\b(?:until|till|til)\b/, "$1$2to");
  }
  if (take("\\b(?:off (?:the|my) calendar|no (?:date|day)(?: yet)?|without a (?:date|day))\\b", () => { days.none = true; })) { /* said as such */ }
  // the weekend: worked, or not, or a day nobody can place
  if (!take(`${NOT_SAID}(?:weekends?|saturdays? (?:and|or) sundays?)\\b`, () => { days.weekends = false; }))
    if (!take("\\b(?:(?:and|also|,)\\s+)?(?:(?:we |they |he |she |you |i )?(?:will |'ll |can )?work(?:ing)?|includ(?:e|es|ing)|through|counting|with)\\s+(?:on |over |through |in )*(?:the |both )?(?:weekends?|saturdays? and sundays?)(?:\\s+(?:too|also|as well|in between))?\\b", () => { days.weekends = true; }))
      take("\\b(?:(?:the )?weekends?|saturdays? and sundays?) (?:too|also|as well|included)\\b", () => { days.weekends = true; });
  take("\\b(?:this |next |the coming |the |a |over |on |for )*weekend\\b", () => { asks.push("Which day of the weekend does it start?"); });

  // later, earlier, longer, shorter
  const unit = (w: string): "day" | "week" => (w.startsWith("week") ? "week" : "day");
  take(`\\b(?:by |out |back )*(${N}) (days?|weeks?) (later|earlier|sooner)\\b`, (m) => { days.shift = { n: numberOf(m[1]) * (m[3] === "later" ? 1 : -1), unit: unit(m[2]) }; });
  if (opts.move && days.shift === undefined) {
    take(`\\b(push|delay|postpone|put|move|shift|bring|pull)\\b([^\\u0001]{0,60}?)\\b(?:(back|out|forward|up|on) (?:by )?|by )(${N}) (days?|weeks?)\\b`, (m) => {
      const verb = m[1], way = m[3] ?? "", n = numberOf(m[4]), u = unit(m[5]);
      const later = (["push", "delay", "postpone"].includes(verb) && way !== "forward") || way === "out" || way === "on", sooner = ["bring", "pull"].includes(verb) && way !== "back" && !later;
      if (later === sooner) { asks.push(`Should it start ${n} ${u}${n === 1 ? "" : "s"} earlier or later?`); maybe = [{ shift: { n: -n, unit: u } }, { shift: { n, unit: u } }]; open = "start"; } else days.shift = { n: later ? n : -n, unit: u };
    });
  }
  take(`\\b(?:(?:for|by|takes?|take|needs?)\\s+)?(?:(?:another|an? extra|one more) (day|week)|(?:(${N}) (?:more|extra)|another (${N})) (days?|weeks?)|(${N}) (days?|weeks?) (?:longer|more|extra))\\b`, (m) => { const u = unit(m[1] ?? m[4] ?? m[6]), n = m[1] ? 1 : numberOf(m[2] ?? m[3] ?? m[5]); days.more = n * (u === "week" ? 5 : 1); });
  take(`\\b(?:by )?(${N}) (days?|weeks?) (?:less|fewer|shorter)\\b|\\b(${N}) (?:less|fewer) (days?)\\b`, (m) => { days.more = -numberOf(m[1] ?? m[3]) * (unit(m[2] ?? m[4]) === "week" ? 5 : 1); });
  // a start so many days from now
  take(`\\bin (${N}) (days?|weeks?)(?:'?s?'? time)?\\b|\\b(${N}) (days?|weeks?) from (?:now|today)\\b`, (m) => { put({ day: nextDay(today, numberOf(m[1] ?? m[3]) * (unit(m[2] ?? m[4]) === "week" ? 7 : 1)) }, "on"); });

  // a weekday of next week, and next week with no day
  const NEXT = nextDay(today, 7 - weekday(today));
  take(`\\b(?:on )?(${WD}) (?:of )?next week\\b|\\bnext week,? (?:on )?(${WD})\\b(?!\\s*(?:-|to|until|till))`, (m) => { days.on = nextDay(NEXT, wdOf(m[1] ?? m[2])); });
  take("\\bnext week\\b", () => { week = NEXT; });
  if (week !== undefined && days.on === undefined) take(`(?:\\b(?:on|from|starting(?: on| from)?)\\s+)?\\b(${WD})\\b(?:${TO_WORDS}(${WD})\\b)?`, (m) => { days.on = nextDay(week!, wdOf(m[1])); if (m[2]) put(dayOf(m[2], today, days.on), "endsOn"); });
  if (week !== undefined && days.on === undefined && opts.week === undefined && days.shift === undefined) { asks.push("Which day next week?"); open = "start"; }
  // "two weeks from Monday" is a start, a length or neither, and from which Monday: the rules do not know
  take(`(?<!\\b(?:for|over|takes?|taking) )(?:\\bto )?\\b${opts.move ? "" : "(?!(?:a|one) week from )"}${N} (?:days?|weeks?|months?) (?:from|after|before) (?!now\\b|today\\b)(${D})(?!\\w)`, (m) => { unplaced = m[0].trim().replace(/^to /, ""); asks.push(`Which day do you mean by "${unplaced}"?`); open = "start"; });
  // "a week on Monday" is the Monday after; "a week from Monday" may be that, or a week of work that begins on it
  take(`\\b(?:a|one) week (on|from) (${WD})\\b|\\b(${WD}) week\\b`, (m) => {
    const d = dayOf(m[2] ?? m[3], today); if (!("day" in d)) return void asks.push(d.ask);
    if (m[1] === "from") { asks.push(`Does it start on ${dayName(nextDay(d.day, 7))}, or does it start on ${dayName(d.day)} and take a week?`); maybe = [{ on: nextDay(d.day, 7) }, { on: d.day, count: 5 }]; open = "start"; } else days.on = nextDay(d.day, 7);
  });
  // a stretch: Monday to Wednesday, 5 to 7 January, the 5th until the 7th of January, January 5 to 7
  const TO = TO_WORDS.replace("|up to", "|up to|and"), FROM = "(?:\\b(from|between|starting|on|for)\\s+)?";
  const stretch = (from: string, to: string, lead: string | undefined): void => {
    const a = dayOf(from, today), alone = dayOf(to, today); put(a, "on");
    if ("day" in a) { put(dayOf(to, today, a.day), "endsOn"); if (lead === "from" && "day" in alone) fromTo = { from: a.day, to: alone.day }; } else { open = "both"; maybe = undefined; }
  };
  const and = (m: RegExpExecArray): boolean => /\band\b/.test(m[0]) && m[1] !== "between";   // "Monday and Wednesday" are two days, not three
  const two = (m: RegExpExecArray): void => { asks.push("A job runs from its first day to its last. Which days are those?"); open = "both"; void m; };
  if (!take(`${FROM}\\b(?:(${WD}) )?(${BARE})${TO}(?:(?:${WD}) )?(${BARE})\\s+(?:of\\s+)?(${MO})\\b(?:,? (20\\d\\d))?`, (m) => { if (and(m)) return two(m); const tail = ` ${m[5]}${m[6] ? ` ${m[6]}` : ""}`; stretch(`${m[2] ? `${m[2]} ` : ""}${m[3]}${tail}`, `${m[4]}${tail}`, m[1]); }))
    if (!take(`${FROM}\\b(${MO}) (${BARE})${TO}(${BARE})(?!\\s*(?:${MO}|days?|weeks?))(?:,? (20\\d\\d))?`, (m) => { if (and(m)) return two(m); const y = m[5] ? ` ${m[5]}` : ""; stretch(`${m[2]} ${m[3]}${y}`, `${m[2]} ${m[4]}${y}`, m[1]); }))
      take(`${FROM}\\b(${D})${TO}(${D})(?!\\w)`, (m) => (and(m) ? two(m) : stretch(m[2], m[3], m[1])));

  // how long
  take("\\b(?:for |takes? |over )?(?:a )?(?:couple of|few|several|some) (?:working )?(?:days?|weeks?)\\b", () => { asks.push("How many days is that?"); open = "length"; });
  take(`\\b(?:for |takes? )?${N} and a half (?:days?|weeks?)\\b`, () => { asks.push("How many whole days is that?"); open = "length"; });
  take(`(?:\\b(?:for|over|takes?|taking|make it|it's|its|it is|is|needs?|will be|lasts?)\\s+)?\\b(half(?: a)?|${N})[ -](?:full |whole |working |straight )?(days?|weeks?)(?:'s?)?(?: job| of work| long| in total| work)?\\b`, (m) => { const n = m[1].startsWith("half") ? 1 : numberOf(m[1]) * (unit(m[2]) === "week" ? 5 : 1); days.count = n; });
  take(`\\b(?:for )?a fortnight\\b`, () => { days.count = 10; });
  // the last day by itself, then the first
  take(`\\b(?:until|till|til|up to|ending(?: on)?|ends?(?: on)?|finish(?:es|ing)?(?: on)?|last day(?: is| to)?)\\s+(${D})(?!\\w)`, (m) => put(dayOf(m[1], today, days.on ?? undefined), "endsOn"));
  take(`\\bby\\s+(${D})(?!\\w)`, (m) => { const d = dayOf(m[1], today); asks.push(`Which day should it start${"day" in d ? `, to be done by ${dayName(d.day)}` : ""}?`); });
  while (take(`(?:\\b(?:on|from|starting(?: on| from)?|starts?(?: on)?|beginning(?: on)?|for|to|first day(?: is| to)?)\\s+)?\\b(${D})(?!\\w)`, (m) => put(dayOf(m[1], today), "on")));
  if (opts.count) take(`^\\s*(?:about |say |make it )?(${N})\\s*$`, (m) => { days.count = numberOf(m[1]); });
  if (days.on === undefined && days.endsOn === undefined) take(`^\\s*(${BARE})\\s*$`, (m) => put(dayOf(m[1], today), "on"));   // the answer to "which day?"

  take("\\b(next|this|the following|the coming) (week|month)\\b", (m) => { asks.push(`Which day ${m[1]} ${m[2]}?`); });
  take("\\b(?:\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|\\d{1,2}\\.\\d{1,2}\\.\\d{2,4})\\b", () => { asks.push("Which day is that, with its month, like 5 January?"); });
  if (days.count !== undefined && days.on !== undefined && days.endsOn !== undefined) { asks.push("Should I go by the number of days or by the last day?"); maybe = [{ on: days.on, count: days.count }, { on: days.on, endsOn: days.endsOn }]; open = "both"; }
  if (asks.length === 0) { const left = LEFT.exec(s); if (left) unplaced = left[0].trim(); if (left) asks.push(`I heard "${left[0].trim()}" but not which days you mean. Which day does it start, and for how many days?`); }
  return { days, ask: asks[0] ?? null, rest: s.replace(/\s*\u0001\s*/g, " ").replace(/\s+/g, " ").trim(), clock, ...(fromTo ? { fromTo } : {}), ...(theOneOn !== undefined ? { theOneOn } : {}), ...(unplaced !== undefined && asks.length === 1 ? { unplaced } : {}), ...(oneOf && asks.length === 1 ? { oneOf } : {}), ...(asks.length && maybe ? { maybe } : {}), ...(asks.length && week !== undefined ? { week } : {}), ...(asks.length ? { open: open ?? ("start" as const) } : {}) };
}

/** What was said before, with the answer to it: the days that were already said stay, and what was asked is asked again when the answer does not say it. */
export function answered(before: DaysRead, answer: string, today: string, opts: { move?: boolean; /** what The Office asked, when that may have been the model's own question: "the second one" is then not about the two readings here */ asked?: string } = {}): DaysRead {
  const own = opts.asked === undefined || opts.asked.trim() === before.ask, pick = own && before.maybe && (/\b(?:first|former|earlier|sooner|number)\b/i.test(answer) ? 0 : /\b(?:second|latter|later|last|after|following)\b/i.test(answer) ? 1 : null);
  let now = readDays(answer, today, { ...opts, count: before.open === "length", ...(before.week !== undefined ? { week: before.week } : {}) });
  if (before.maybe && (pick === 0 || pick === 1) && !/\d|\bof\b/.test(answer)) now = { days: before.maybe[pick], ask: null, rest: "", clock: null };
  const days = { ...before.days, ...now.days }, length = days.count !== undefined || days.endsOn !== undefined;
  if (now.days.count !== undefined) { if (now.days.endsOn === undefined) delete days.endsOn; } else if (now.days.endsOn !== undefined) delete days.count;
  const start = now.days.on !== undefined || now.days.shift !== undefined, missing = before.open === "start" ? !start : before.open === "length" ? !length : before.open === "both" ? !start || !length : false;
  const ask = now.ask ?? (missing ? (before.open === "both" && start ? "And which is the last day?" : before.ask) : null);
  const theOneOn = now.theOneOn ?? before.theOneOn, fromTo = now.fromTo ?? before.fromTo;
  // asked in the model's own words, and answered in words the rules cannot place: it is still the model's to say, and to be said back
  const unplaced = now.unplaced ?? (ask !== null && ask === before.ask ? before.unplaced ?? (own ? undefined : answer.trim().slice(0, 60)) : undefined);
  return { days, ask, rest: now.rest, clock: now.clock ?? before.clock, ...(unplaced !== undefined && ask !== null ? { unplaced } : {}), ...(fromTo ? { fromTo } : {}), ...(theOneOn !== undefined ? { theOneOn } : {}), ...(ask ? { open: now.open ?? before.open, ...((now.maybe ?? before.maybe) ? { maybe: now.maybe ?? before.maybe } : {}), ...(before.week !== undefined ? { week: before.week } : {}) } : {}) };
}
