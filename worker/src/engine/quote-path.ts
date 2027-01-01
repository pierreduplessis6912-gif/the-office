// FROM QUOTE TO PAID, EVERYBODY ON ONE LINE (docs/decisions/quote-to-paid.md). Pierre, 2026-12-31: "Did we ever look at the path from quote to final payment?", and of the drawing: "I like that alot". Six stops: waiting for a yes, the deposit, the material, the work, the last payment, paid this month. And one beside the money (2027-01-01, "marketing gets a spot on the path as well, even if no marketing was done its still there"): every job that was finished lately, whatever was paid of it (marketing.ts). Where somebody stands is DERIVED from the quote, its invoices, its orders and its job, the same way as on the page of one quote; nothing is stored, and nobody moves anybody along by hand.
import type { Env } from "../types";
import type { ReadCapability } from "./capabilities";
import { isEffective } from "./ledger";
import { once } from "./once";
import { allProfiles } from "./parties";
import { claimsWaiting } from "./pay-claims";
import { allQuotations } from "./quotations";
import { invoicesOf, jobOf, knownNumber, wonWaiting } from "./won";
import { jobOrThrow } from "./jobs";
import { onPath } from "./marketing";
import { lastDay, nextDay, todayHere } from "./job-days";

const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
/** A quote nobody answered is quiet after a week, and left out after sixty days: it is on the list of quotes, and no longer on its way. */
const QUIET_DAYS = 7, OLD_DAYS = 60, SHOWN = 60;
export const STOPS = ["yes", "deposit", "material", "work", "last", "paid", "marketing"] as const;
export type Stop = (typeof STOPS)[number];
export interface OnPath { quotationId: number; number: number; customer: string; stop: Stop; /** For a yes: the quote. For paid: what came in. Otherwise what is still to come. */ amountMinor: number; says: string; /** It waits for the person, and the words of the button. */ act: string | null; days: number; /** At Marketing it is about a job, and no amount. */ jobId?: number }
export interface QuotePath { toComeMinor: number; ifAllYesMinor: number; stops: Array<{ stop: Stop; count: number; amountMinor: number; waits: number; who: OnPath[] }> }

const between = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const word = (n: number): string => (n <= 0 ? "Today" : n === 1 ? "1 day" : `${n} days`);
export const quotePath = (env: Env, today: string): Promise<QuotePath> => once(env, `quote path ${today}`, () => read(env, today));
async function read(env: Env, today: string): Promise<QuotePath> {
  const names = new Map((await allProfiles(env)).map((p) => [p.id, p.name])), next = new Map((await wonWaiting(env, today)).map((w) => [w.id, w])), said = new Set((await claimsWaiting(env)).map((c) => c.documentId)), out: OnPath[] = [], month = today.slice(0, 7);
  const lastPaid = new Map((await many<{ d: number; o: string }>(env, "SELECT a.document_id AS d, MAX(mm.occurred_on) AS o FROM eng_allocation a JOIN eng_money_movement mm ON mm.id = a.movement_id JOIN eng_document i ON i.id = a.document_id WHERE i.kind = 'invoice' AND json_extract(i.terms_json, '$.quotation.id') IS NOT NULL GROUP BY a.document_id")).map((r) => [r.d, r.o]));
  for (const q of await allQuotations(env)) {
    if (q.status === "superseded" || !(await isEffective(env, "document", q.id))) continue; const customer = names.get(q.partyId) ?? "A customer", base = { quotationId: q.id, customer }, days = between(q.issuedOn, today);
    if (q.status === "open") {
      const w = next.get(q.id); if (w?.what === "said_yes") { out.push({ ...base, number: q.number ?? q.id, stop: "yes", amountMinor: q.grossMinor, says: "Said yes", act: "Approve", days }); continue; }
      if (days > OLD_DAYS || (q.validUntil !== null && q.validUntil < nextDay(today, -QUIET_DAYS))) continue;
      const over = q.validUntil !== null && q.validUntil < today; out.push({ ...base, number: q.number ?? q.id, stop: "yes", amountMinor: q.grossMinor, says: over ? "The quote ran out" : days >= QUIET_DAYS ? `${days} days quiet` : word(days), act: over || days >= QUIET_DAYS ? "Nudge" : null, days }); continue;
    }
    const made = (await invoicesOf(env, q.id)).filter((i) => i.creditedMinor < i.grossMinor), inMinor = made.reduce((t, i) => t + i.grossMinor - i.creditedMinor - i.outstandingMinor, 0), left = Math.max(0, q.grossMinor - inMinor), w = next.get(q.id), jobId = await jobOf(env, q.id), job = jobId === null ? null : await jobOrThrow(env, jobId);
    const put = async (stop: Stop, says: string, act: string | null = null, amountMinor = left): Promise<void> => { out.push({ ...base, number: await knownNumber(env, q), stop, amountMinor, says, act, days }); };
    if (left <= 0) { const on = made.map((i) => lastPaid.get(i.id) ?? "").sort().pop() ?? ""; if (on.slice(0, 7) === month) await put("paid", "Paid in full", null, inMinor); continue; }
    if (job?.cancelled) continue; const first = made.find((i) => i.part !== "balance"), after = made.find((i) => i.part === "balance"), open = after ?? first, late = open && open.outstandingMinor > 0 ? between(open.issuedOn, today) : 0;
    if (job?.completed || (after && after.outstandingMinor > 0)) { await put("last", after ? (said.has(after.id) ? "They say they paid" : late > 0 ? `Asked ${late === 1 ? "yesterday" : `${late} days ago`}` : "Asked today") : "The work is done", after ? (said.has(after.id) ? "Is it in?" : late >= QUIET_DAYS ? "Remind" : null) : "Invoice it"); continue; }
    if (first && first.outstandingMinor > 0) { await put("deposit", said.has(first.id) ? "They say they paid" : late > 0 ? `Asked ${late === 1 ? "yesterday" : `${late} days ago`}` : "Asked today", said.has(first.id) ? "Is it in?" : late >= QUIET_DAYS ? "Remind" : null); continue; }
    if (!w) { if (job) await put("work", lastDay(job) !== null && lastDay(job)! < today ? "Its day is over" : "Planned", lastDay(job) !== null && lastDay(job)! < today ? "Finished?" : null); else if (made.length) await put("last", "Part of it is paid", "Look"); continue; }   // an old yes that nothing was made of was dealt with some other way
    if (w.what === "nothing_yet") await put(q.depositPercent === 0 ? "work" : "deposit", q.depositPercent === 0 ? "No deposit asked" : "Said yes", q.depositPercent === 0 ? "Plan it" : "Ask for it");
    else if (w.what === "material") await put("material", "To order", "Order it"); else if (w.what === "arrive") await put("material", "Still on its way", "It came"); else if (w.what === "job") await put("work", "Not planned yet", "Plan it"); else if (w.what === "days") await put("work", "No day yet", "Choose days");
    else if (w.what === "finish") await put("work", w.to === today ? "Last day today" : "Its day is over", "Finished?"); else await put("work", w.from === undefined ? "Planned" : w.from <= today ? "Under way" : w.from === nextDay(today) ? "Tomorrow" : `From ${w.from}`);
  }
  const coming = out.filter((x) => x.stop !== "yes" && x.stop !== "paid");
  for (const m of await onPath(env, today)) out.push({ quotationId: 0, number: 0, customer: m.customer, stop: "marketing", amountMinor: 0, says: m.badge, act: m.state === "ready" ? m.words : null, days: between(m.on || today, today), jobId: m.jobId });
  return { toComeMinor: coming.reduce((t, x) => t + x.amountMinor, 0), ifAllYesMinor: out.filter((x) => x.stop === "yes").reduce((t, x) => t + x.amountMinor, 0), stops: STOPS.map((stop) => { const who = out.filter((x) => x.stop === stop).sort((a, b) => Number(b.act !== null) - Number(a.act !== null) || (stop === "marketing" ? a.days - b.days : b.days - a.days)); return { stop, count: who.length, amountMinor: who.reduce((t, x) => t + x.amountMinor, 0), waits: who.filter((x) => x.act !== null).length, who: who.slice(0, SHOWN) }; }) };
}

export const quotesPath: ReadCapability<Record<string, never>> = {
  id: "quotes.path", label: "Everybody from quote to paid", permissions: ["quotation.read", "receivables.read"],
  validate(v) { return v !== null && typeof v === "object" && Object.keys(v).length === 0 ? { ok: true, value: {} } : { ok: false, reason: "this takes nothing" }; },
  async run(env) { return { measure: "quote_path", ...(await quotePath(env, todayHere())), derivedBy: "quote-path.quotePath" }; },
};
