// A QUESTION ABOUT THE BUSINESS (docs/decisions/insight.md). Pierre, 2026-12-29: the reports are "flat and not really business intelligence thats intuitive"; "business intelligence and insights should surface from the info at hand". One question instead of a page for each: what to look at, split by what, over which days, against which, and only whose.
// The model works out the question; every figure, comparison and reason is worked out here, from the lists in insight-facts.ts. A reason is only ever a part of the difference: the parts add up to it to the cent.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { jobFacts, keptOf, lineFacts, paidFacts, productFacts, quoteFacts, SIZES, WAIT_DAYS, type JobFact } from "./insight-facts";
import { allProfiles } from "./parties";
import { yearBefore } from "./story";

export const LOOKS = ["kept", "margin", "sales", "jobs", "quotes_won", "days_to_pay"] as const, SPLITS = ["month", "customer", "product", "installer", "quote_size"] as const, AGAINST = ["before", "year_before"] as const;
export type Look = (typeof LOOKS)[number]; export type Split = (typeof SPLITS)[number];
export interface Question { look: Look; by: Split; from: string; to: string; against: (typeof AGAINST)[number]; partyId?: number; installerId?: number; words?: string }
type Range = { from: string; to: string };
/** What a split of each look is worked out from. A pair that is not here cannot be answered, and [why] says so. */
export const CAN: Record<Look, readonly Split[]> = { kept: ["month", "customer", "product", "installer"], margin: ["month", "customer", "product", "installer"], sales: ["month", "customer", "product"], jobs: ["month", "customer", "installer"], quotes_won: ["month", "customer", "quote_size"], days_to_pay: ["month", "customer"] };
export const NEEDS_COST: readonly Look[] = ["kept", "margin"];

export const rand = (minor: number): string => `${minor < 0 ? "-" : ""}R${String(Math.round(Math.abs(minor) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const iso = (y: number, m: number, d: number): string => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10), parts = (s: string): [number, number, number] => { const [y, m, d] = s.split("-").map(Number); return [y, m - 1, d]; };
const endOf = (s: string): string => { const [y, m] = parts(s); return iso(y, m + 1, 0); };
/** The stretch of the same length straight before: whole months against whole months, and a month that is still running against the same days of the ones before. */
export function before(r: Range): Range {
  const [fy, fm, fd] = parts(r.from), [ty, tm, td] = parts(r.to);
  if (fd === 1) { const n = (ty - fy) * 12 + tm - fm + 1, last = parts(iso(ty, tm - n + 1, 0))[2]; return { from: iso(fy, fm - n, 1), to: r.to === endOf(r.to) ? iso(ty, tm - n + 1, 0) : iso(ty, tm - n, Math.min(td, last)) }; }
  const days = Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1; return { from: iso(fy, fm, fd - days), to: iso(fy, fm, fd - 1) };
}
export const sayDay = (s: string): string => { const [y, m, d] = parts(s); return `${d} ${MONTH[m]} ${y}`; };
/** The days as somebody says them. */
export function spoken(r: Range): string {
  const [fy, fm, fd] = parts(r.from), [ty, tm, td] = parts(r.to); if (fy === ty && fm === tm && fd === 1) return r.to === endOf(r.to) ? `${MONTH[fm]} ${fy}` : `1 to ${td} ${MONTH[fm]} ${fy}`;
  if (fy === ty) return `${fd} ${MONTH[fm]} to ${td} ${MONTH[tm]} ${ty}`;
  return `${fd} ${MONTH[fm]} ${fy} to ${td} ${MONTH[tm]} ${ty}`;
}

/** How many whole months a stretch takes in when it begins on a first and ends today or at a month's end; 0 otherwise. */
const whole = (r: Range, today: string): number => { const [fy, fm, fd] = parts(r.from), [ty, tm] = parts(r.to); return fd === 1 && (r.to === today || r.to === endOf(r.to)) ? (ty - fy) * 12 + tm - fm + 1 : 0; };
const many = (n: number): string => (n === 12 ? "12 months" : n % 12 === 0 ? `${n / 12} years` : `${n} months`);
/** The days in as few words as they take: "in November 2026", "so far in December 2026", "in the last 12 months", "from 5 May to 9 June 2026". */
export function during(r: Range, today: string): string {
  const n = whole(r, today); if (n > 1 && r.to === today) return `in the last ${many(n)}`; if (n === 1 && r.to === today && r.to !== endOf(r.to)) return `so far in ${spoken({ from: r.from, to: endOf(r.to) })}`;
  const s = spoken(r); return s.includes(" to ") ? `from ${s}` : `in ${s}`;
}
/** The time it is held against, said beside the first. */
function beside(r: Range, other: Range, against: Question["against"], today: string): string {
  const n = whole(r, today); if (n > 1 && r.to === today) return against === "before" ? `in the ${many(n)} before` : "in the same months a year before";
  if (n === 1 && r.to === today && r.to !== endOf(r.to)) { const [y, m] = parts(other.from); return `in the same days of ${MONTH[m]} ${y}`; } return during(other, "");
}

/** One thing that counts: when, whose, and the two figures its measure is made of ([a] over [b], or [a] alone). */
interface Fact { on: string; partyId: number; customer: string; installerId?: number | null; installer?: string | null; product?: string; size?: string; a: number; b: number; ref: { kind: "job" | "document"; id: number }; title: string; shows: number }
interface Figure { value: number | null; of: number }
const RATE: readonly Look[] = ["margin", "quotes_won", "days_to_pay"];
const figure = (look: Look, f: readonly Fact[]): Figure => { const a = f.reduce((n, x) => n + x.a, 0), b = f.reduce((n, x) => n + x.b, 0); return { value: !RATE.includes(look) ? a : b === 0 ? null : look === "days_to_pay" ? Math.round(a / b) : Math.round((a * 1000) / b) / 10, of: f.length }; };
const told = (look: Look, v: number): string => (look === "kept" || look === "sales" ? rand(v) : look === "margin" ? `${Math.round(v)}c of every rand` : look === "jobs" ? `${v} ${v === 1 ? "job" : "jobs"}` : look === "quotes_won" ? `${Math.round(v)}%` : `${v} ${v === 1 ? "day" : "days"}`);

async function facts(env: Env, q: Question, r: Range, today: string): Promise<{ facts: Fact[]; notes: string[] }> {
  const notes: string[] = [], words = (q.words ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6).map((w) => (w.length > 3 && !w.endsWith("ss") ? w.replace(/s$/, "") : w)), inside = (on: string): boolean => on >= r.from && on <= r.to, theirs = (p: number): boolean => q.partyId === undefined || p === q.partyId, plural = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;
  if (q.look === "sales") return { facts: (await lineFacts(env, r)).filter((l) => theirs(l.partyId) && words.every((w) => l.hay.includes(w))).map((l) => ({ on: l.on, partyId: l.partyId, customer: l.customer, product: l.name, a: l.netMinor, b: 0, ref: { kind: "document", id: l.invoiceId }, title: l.name, shows: l.netMinor })), notes: ["Sales are what was invoiced, before VAT."] };
  if (q.look === "quotes_won") {
    const all = (await quoteFacts(env, today)).filter((x) => inside(x.on) && theirs(x.partyId)), waits = all.filter((x) => x.answer === "waiting").length;
    if (waits) notes.push(`${plural(waits, "quote is", "quotes are")} still waiting for an answer and not counted. One that got no answer in ${WAIT_DAYS} days counts as a no.`);
    return { facts: all.filter((x) => x.answer !== "waiting").map((x) => ({ on: x.on, partyId: x.partyId, customer: x.customer, size: x.size, a: x.answer === "yes" ? 1 : 0, b: 1, ref: { kind: "document", id: x.id }, title: `Quote #${x.number ?? x.id}: ${x.answer}`, shows: x.grossMinor })), notes };
  }
  if (q.look === "days_to_pay") { const l = (await paidFacts(env)).filter((x) => inside(x.on) && theirs(x.partyId)); return { facts: l.map((x) => ({ on: x.on, partyId: x.partyId, customer: x.customer, a: x.days, b: 1, ref: { kind: "document", id: x.invoiceId }, title: `Invoice #${x.number ?? x.invoiceId}: ${x.days} ${x.days === 1 ? "day" : "days"}`, shows: x.grossMinor })), notes: ["Invoices that are paid in full, from the invoice's date to the day the last of it came in. What is still owed is not in it."] }; }
  if (q.by === "product" || words.length > 0) {
    const all = (await productFacts(env, today)).filter((x) => inside(x.on) && theirs(x.partyId) && words.every((w) => x.hay.includes(w))), known = all.filter((x) => x.costMinor !== null);
    notes.push("Products on finished jobs, with materials only: labour is not in it."); if (known.length < all.length) notes.push(`${rand(all.filter((x) => x.costMinor === null).reduce((n, x) => n + x.netMinor, 0))} of what they brought in is left out, because no stock was issued for it and its cost is not known.`);
    return { facts: known.map((x) => ({ on: x.on, partyId: x.partyId, customer: x.customer, product: x.name, a: x.netMinor - x.costMinor!, b: x.netMinor, ref: { kind: "job", id: x.jobId }, title: x.name, shows: x.netMinor })), notes };
  }
  const all = (await jobFacts(env, today)).filter((j) => inside(j.on) && theirs(j.partyId) && (q.installerId === undefined || j.installerId === q.installerId)), done = all.filter((j) => j.done), use = q.look === "jobs" ? done : done.filter((j) => j.costs);
  notes.push("Finished jobs, each on the day of its last invoice, before VAT."); if (all.length > done.length) notes.push(`${plural(all.length - done.length, "job that was invoiced is", "jobs that were invoiced are")} not finished yet and not counted.`);
  if (q.look !== "jobs") {
    if (done.length > use.length) notes.push(`${plural(done.length - use.length, "finished job has", "finished jobs have")} no costs recorded, so ${done.length - use.length === 1 ? "it is" : "they are"} left out: counting them would make it look better than it was.`);
    const noTime = use.filter((j) => j.labourMinor === 0).length; if (noTime) notes.push(`No time was logged on ${noTime === use.length ? "any" : noTime} of the ${use.length} jobs, so their labour is not in it.`);
  }
  return { facts: use.map((j) => ({ on: j.on, partyId: j.partyId, customer: j.customer, installerId: j.installerId, installer: j.installer, a: q.look === "jobs" ? 1 : keptOf(j), b: j.incomeMinor, ref: { kind: "job", id: j.jobId }, title: j.what, shows: q.look === "jobs" ? j.incomeMinor : keptOf(j) })), notes };
}
const keyOf = (by: Split, f: Fact): string => (by === "month" ? f.on.slice(0, 7) : by === "customer" ? f.customer : by === "product" ? f.product ?? "Other" : by === "installer" ? f.installer ?? "Nobody named" : f.size ?? "");

// ---- why it is more or less: parts that add up to the difference ----
export interface Reason { text: string; minor: number; about?: { kind: "customer"; name: string; partyId: number } }
/** What was kept is what came in times what is left of each rand. So a difference is work that came or went, at what was left before, and what materials and labour took of what came in now. */
export function reasons(now: readonly JobFact[], then: readonly JobFact[]): Reason[] {
  const sum = (l: readonly JobFact[], f: (j: JobFact) => number): number => l.reduce((n, j) => n + f(j), 0), s1 = sum(now, (j) => j.incomeMinor), s0 = sum(then, (j) => j.incomeMinor); if (s1 <= 0 || s0 <= 0) return [];
  const total = sum(now, keptOf) - sum(then, keptOf), left = sum(then, keptOf) / s0, who = new Map<number, { name: string; x: number; y: number }>();
  for (const [l, k] of [[now, "x"], [then, "y"]] as const) for (const j of l) { const w = who.get(j.partyId) ?? { name: j.customer, x: 0, y: 0 }; w[k] += j.incomeMinor; who.set(j.partyId, w); }
  const each = [...who].map(([partyId, w]) => ({ partyId, ...w, d: Math.round((w.x - w.y) * left) })).filter((w) => w.d !== 0).sort((a, b) => Math.abs(b.d) - Math.abs(a.d) || a.partyId - b.partyId), out: Reason[] = [];
  // names say something when a few customers carry it, and nothing when the question is about one. Where most buy once (homes), they do not: then it is how many jobs there were, and how big
  const weight = (l: typeof each): number => l.reduce((n, w) => n + Math.abs(w.d), 0), few = who.size > 1 && weight(each.slice(0, 3)) >= weight(each) * 0.6;
  if (!few) {
    const jobs = Math.round((now.length - then.length) * (s0 / then.length) * left), size = Math.round((s1 - s0) * left) - jobs, avg = (s: number, n: number): string => rand(s / n);
    if (jobs !== 0) out.push({ text: `${now.length > then.length ? "More" : "Fewer"} jobs: ${now.length} against ${then.length}`, minor: jobs }); if (size !== 0) out.push({ text: `${size > 0 === left > 0 ? "Bigger" : "Smaller"} jobs: ${avg(s1, now.length)} on average against ${avg(s0, then.length)}`, minor: size });
  } else for (const w of each.slice(0, 3)) out.push({ text: w.x === 0 ? `No work from ${w.name}` : w.y === 0 ? `New work from ${w.name}` : `${w.d > 0 === left > 0 ? "More" : "Less"} work from ${w.name}`, minor: w.d, about: { kind: "customer", name: w.name, partyId: w.partyId } });
  const rest = !few ? 0 : each.slice(3).reduce((n, w) => n + w.d, 0); if (rest !== 0) out.push({ text: "Everybody else together", minor: rest });
  const took = (f: (j: JobFact) => number): number => Math.round((sum(then, f) / s0 - sum(now, f) / s1) * s1), m = took((j) => j.materialMinor), l = took((j) => j.labourMinor);
  if (m !== 0) out.push({ text: `Materials took ${m < 0 ? "more" : "less"} of each rand`, minor: m }); if (l !== 0) out.push({ text: `Labour took ${l < 0 ? "more" : "less"} of each rand`, minor: l });
  const off = total - out.reduce((n, x) => n + x.minor, 0); if (off !== 0 && out.length) out.reduce((a, b) => (Math.abs(b.minor) > Math.abs(a.minor) ? b : a)).minor += off;   // the cents that rounding leaves go to the largest part
  return out.sort((a, b) => Math.abs(b.minor) - Math.abs(a.minor));
}

const ASKS: Record<Look, (v: string) => string> = { kept: (v) => `You kept ${v}`, margin: (v) => `You kept ${v}`, sales: (v) => `You sold ${v}`, jobs: (v) => `You finished ${v}`, quotes_won: (v) => `${v} of your quotes got a yes`, days_to_pay: (v) => `Customers took ${v} to pay` };
/** How it moved, in words, or null when there is nothing to hold it against. */
function moved(look: Look, now: number | null, then: number | null): string | null {
  if (now === null || then === null) return null; if (look === "margin" || look === "quotes_won") { const d = Math.round(now) - Math.round(then); return d === 0 ? "the same as" : `${Math.abs(d)}${look === "margin" ? "c" : Math.abs(d) === 1 ? " point" : " points"} ${d > 0 ? "more" : "less"} than`; }
  if (look === "days_to_pay") { const d = now - then; return d === 0 ? "the same as" : `${Math.abs(d)} ${Math.abs(d) === 1 ? "day" : "days"} ${d > 0 ? "slower" : "faster"} than`; }
  if (then <= 0) return now === then ? "the same as" : null; const d = Math.round(((now - then) * 100) / then); return now === then ? "the same as" : d === 0 ? "about the same as" : `${Math.abs(d)}% ${d > 0 ? "more" : "less"} than`;
}

export async function insight(env: Env, q: Question, today: string, seesCost: boolean) {
  if (!seesCost && NEEDS_COST.includes(q.look)) throw new EngineError("invalid_state", "What a job cost is not shown to you, so what was kept of it cannot be either. You can ask about sales, jobs, quotes or how long people take to pay.");
  const why = (t: string): never => { throw new EngineError("invalid_input", t); };
  if (!CAN[q.look].includes(q.by)) why(`That cannot be split that way. It can be split by ${CAN[q.look].join(", ").replace("quote_size", "size of quote")}.`);
  if (q.installerId !== undefined && !["kept", "margin", "jobs"].includes(q.look)) why("Which installer it was is known for jobs, so ask what was kept, the margin, or how many jobs.");
  if (q.words && !["kept", "margin", "sales"].includes(q.look)) why("One product can be asked about for sales, what was kept, and margin.");
  if (q.words && (q.installerId !== undefined || q.by === "installer")) why("A product and an installer cannot be asked about together yet.");
  const at: Range = { from: q.from, to: q.to }, other = q.against === "year_before" ? yearBefore(at) : before(at), n = await facts(env, q, at, today), t = await facts(env, q, other, today), total = figure(q.look, n.facts), was = figure(q.look, t.facts), had = t.facts.length > 0;
  const groups = new Map<string, { now: Fact[]; then: Fact[] }>(); const put = (k: string, s: "now" | "then", f: Fact): void => { const g = groups.get(k) ?? { now: [], then: [] }; g[s].push(f); groups.set(k, g); };
  for (const f of n.facts) put(keyOf(q.by, f), "now", f);
  if (q.by !== "month") for (const f of t.facts) put(keyOf(q.by, f), "then", f);
  else {   // the same place in the stretch: its first month against the first month of the other one
    const months = (r: Range): string[] => { const out: string[] = []; for (let [y, m] = parts(r.from); iso(y, m, 1) <= r.to; m++) out.push(iso(y, m, 1).slice(0, 7)); return out; }, a = months(at), b = months(other); for (const k of a) if (!groups.has(k)) groups.set(k, { now: [], then: [] });
    for (const f of t.facts) { const i = b.indexOf(f.on.slice(0, 7)); if (i >= 0 && i < a.length) put(a[i], "then", f); }
  }
  let rows = [...groups].map(([name, g]) => { const v = figure(q.look, g.now), o = figure(q.look, g.then), lead = g.now[0] ?? g.then[0]; return { name, ...(q.by === "customer" && lead ? { ref: { kind: "party" as const, id: lead.partyId } } : q.by === "installer" && lead?.installerId ? { ref: { kind: "party" as const, id: lead.installerId } } : {}), ...money(q.look, v.value), count: v.of, before: g.then.length ? money(q.look, o.value) : null, change: g.then.length && g.now.length ? moved(q.look, v.value, o.value)?.replace(/ (?:than|as)$/, "") ?? null : null, sort: v.value ?? Number.NEGATIVE_INFINITY }; });
  rows = q.by === "month" ? rows.sort((a, b) => a.name.localeCompare(b.name)) : q.by === "quote_size" ? rows.sort((a, b) => SIZES.indexOf(a.name as never) - SIZES.indexOf(b.name as never)) : rows.sort((a, b) => b.sort - a.sort || a.name.localeCompare(b.name));
  const people = q.partyId === undefined && q.installerId === undefined ? [] : await allProfiles(env), called = (id: number): string => people.find((p) => p.id === id)?.name ?? `#${id}`;
  const only = [q.partyId !== undefined ? `from ${called(q.partyId)}` : "", q.installerId !== undefined ? `on ${called(q.installerId)}'s jobs` : "", q.words ? `on ${q.words}` : ""].filter(Boolean).join(" "), m = moved(q.look, total.value, had ? was.value : null);
  const says = [total.of === 0 ? `There is nothing to count ${only ? `${only} ` : ""}${during(at, today)}.` : `${ASKS[q.look](told(q.look, total.value ?? 0))}${only ? ` ${only}` : ""} ${during(at, today)}${m ? `, ${m} ${beside(at, other, q.against, today)}` : ""}.`];
  const top = rows.filter((r) => r.count > 0); if (q.by !== "month" && q.by !== "quote_size" && top.length > 1) says.push(`${q.look === "days_to_pay" ? "Slowest" : "Most"}: ${top[0].name}, ${told(q.look, top[0].sort)}. ${q.look === "days_to_pay" ? "Quickest" : "Least"}: ${top[top.length - 1].name}, ${told(q.look, top[top.length - 1].sort)}.`);
  // which quotes were lost, by name: a percentage alone does not answer "which"
  if (q.look === "quotes_won") { const no = n.facts.filter((f) => f.a === 0).sort((a, b) => b.shows - a.shows); if (no.length) says.push(`${no.length === 1 ? "One got" : `${no.length} got`} a no, ${rand(no.reduce((t, f) => t + f.shows, 0))} ${no.length === 1 ? "" : "together "}with VAT.`, `${no.length === 1 ? "That was" : "The largest:"} ${no.slice(0, 3).map((f) => `${f.title.replace(/:.*$/, "").toLowerCase()} for ${f.customer}, ${rand(f.shows)}`).join("; ")}.`); }
  let because: Reason[] = [];
  if (q.look === "kept" && !q.words && q.by !== "product" && total.of > 0 && had) {
    const pick = async (r: Range): Promise<JobFact[]> => (await jobFacts(env, today)).filter((j) => j.done && j.costs && j.on >= r.from && j.on <= r.to && (q.partyId === undefined || j.partyId === q.partyId) && (q.installerId === undefined || j.installerId === q.installerId));
    because = reasons(await pick(at), await pick(other)); if (because[0]) says.push(`The largest part of the difference: ${because[0].text}, ${because[0].minor > 0 ? "+" : ""}${rand(because[0].minor)}.`);
  }
  const behind = [...n.facts].sort((a, b) => (q.look === "days_to_pay" ? b.a - a.a : q.look === "quotes_won" && a.a !== b.a ? a.a - b.a : b.shows - a.shows)).filter((f, i, l) => l.findIndex((x) => x.ref.kind === f.ref.kind && x.ref.id === f.ref.id) === i);
  return { question: { look: q.look, by: q.by, ...at, against: q.against, compared: other, ...(q.partyId !== undefined ? { partyId: q.partyId, customer: called(q.partyId) } : {}), ...(q.installerId !== undefined ? { installerId: q.installerId, installer: called(q.installerId) } : {}), ...(q.words ? { words: q.words } : {}) }, says: says.join(" "),
    total: { ...money(q.look, total.value), count: total.of }, before: had ? { ...money(q.look, was.value), count: was.of } : null, differenceMinor: (q.look === "kept" || q.look === "sales") && had ? (total.value ?? 0) - (was.value ?? 0) : null,
    rows: rows.slice(0, 24).map(({ sort: _s, ...r }) => r), rowCount: rows.length, because, records: behind.slice(0, 8).map((f) => ({ ref: f.ref, title: f.title, who: f.customer, on: f.on, amountMinor: f.shows })), recordCount: behind.length, notes: n.notes, measure: `insight_${q.look}` };
}
/** A figure under the name that says what it is, so nothing downstream can take a percentage for money. */
const money = (look: Look, v: number | null): { amountMinor?: number; percent?: number; days?: number; jobs?: number; none?: true } => (v === null ? { none: true } : look === "kept" || look === "sales" ? { amountMinor: v } : look === "margin" || look === "quotes_won" ? { percent: v } : look === "days_to_pay" ? { days: v } : { jobs: v });
