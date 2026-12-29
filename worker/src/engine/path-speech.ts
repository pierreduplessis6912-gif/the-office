// FROM THE YES TO THE MONEY, BY VOICE (docs/decisions/path-by-voice.md). Pierre, 2026-12-28: "talking is the niche". What the page after a yes does with taps, said: they accepted, the deposit, it is paid, the material, who goes, the balance, and a job that is off. Declared as data like every other entry (speech.ts). The model says which of these it is and may point
// at a quote or a job that was in its briefing; WHICH quote, how much, which option, who and from whom is worked out here from the records and the sentence itself, and where that leaves a choice the person is asked. No amount is ever the model's. Everything is only proposed.
import type { Env } from "../types";
import { stillWaiting } from "../still-waiting";
import { telling as tellingWords } from "./briefing";
import { allJobs, type JobView } from "./jobs";
import { TOLD_NOT, theirJob, theJob } from "./job-speech";
import { near } from "./names";
import { allProfiles } from "./parties";
import { claimsWaiting } from "./pay-claims";
import { chosenOn, offerOf, optionName } from "./quote-other";
import { planMaterial, type Choice } from "./quote-order";
import { allQuotations, quotationLines, type QuotationSummary } from "./quotations";
import { amountSaid, percentSaid } from "./said-amount";
import { askInstead, withNote, type BuildContext, type Speech } from "./speech";
import { invoicesOf, knownNumber, standing, usualDeposit, whatWasTaken, type QuoteInvoice } from "./won";

type Asked = ReturnType<typeof askInstead>;
type Said = Record<string, string | number | boolean>;
const ask = (m: string): Asked => askInstead("invalid_input", m), no = (m: string): Asked => askInstead("not_found", m), asked = (x: object): x is Asked => "askInstead" in x;
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const saidIn = (c: BuildContext): string => c.meant?.said ?? c.whole, or = (l: string[]): string => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} or ${l[l.length - 1]}`);
const ASKED = [/^\s*(?:when|what|did|does|do|is|are|was|were|how|who|which|has|have|should)\b/i, /^(?!\s*(?:can|could|will|would) (?:you|we)\b)[\s\S]*\?\s*$/i] as const;
/** Not yet so, or only perhaps. */
const NOT_SO = /\b(?:not(?! sure about)|isn'?t|hasn'?t|don'?t|didn'?t|doesn'?t|won'?t|never|nearly|almost|until|when|once|if|maybe|might|may (?:say|accept|take|go|pay)|thinks?|thinking|hopes?|hoping|will (?!take\b|you\b)|going to say|supposed)\b/i;
/** Words of the steps themselves: nobody is looked for by them. */
const STEPS = new Set("said says yes yeah accept accepted accepts approve approved agreed agree ahead took take takes taking option first second deposit balance rest remaining percent upfront front full whole half invoice invoiced bill quote quotes quotation order ordered material materials stuff everything stock vat paid pays payment cash eft card bank transfer transferred send assign give swap cancel cancelled called call scrap because send ask him her them they she number latest newest one".split(" "));
const telling = (t: string): string[] => tellingWords(t).filter((w) => !STEPS.has(w));
const NUMBER = /(?:\bquot(?:e|ation)s?|#)\s*(?:no\.?|number)?\s*#?\s*(\d{1,6})\b/i;

interface Found { q: QuotationSummary; no: number; who: string; what: string }
const called = (f: Found): string => `#${f.no} (${f.what})`;
/** The quote that is meant: by its number, by whose it is, by the page, or by what was said just before; of several that are at this step ([fits]), the one whose work was said. Never the newest because it is the newest. */
async function theQuote(v: Said, c: BuildContext, fits: (q: QuotationSummary) => Promise<boolean>, none: (who: string) => string, whose: string): Promise<Found | Asked> {
  const { env, scope } = c, said = saidIn(c), profiles = await allProfiles(env), nameOf = (id: number): string => profiles.find((p) => p.id === id)?.name ?? "That customer";
  const made = async (q: QuotationSummary): Promise<Found> => ({ q, no: await knownNumber(env, q), who: nameOf(q.partyId), what: await whatWasTaken(env, q, await quotationLines(env, q.id)) });
  const customers = profiles.filter((p) => p.roles.includes("customer"));
  const inWords = (t: string): number[] => { const hits = telling(t).map((w) => near(w, customers).sure.map((p) => p.id)).filter((l) => l.length > 0); if (!hits.length) return []; const both = hits.reduce((a, b) => { const x = a.filter((id) => b.includes(id)); return x.length ? x : [...new Set([...a, ...b])]; }); return both; };
  let party = typeof v.customer === "number" ? v.customer : undefined;
  if (party === undefined) {
    const named = inWords(said); if (named.length > 1) return ask(`Which customer is that: ${or(named.slice(0, 4).map(nameOf))}?`);
    party = named[0];
  }
  // "which quote do you mean?" answered with the bare number
  const num = NUMBER.exec(said) ?? (/\bwhich quote\b/i.test(c.answered ?? "") ? /^\s*(?:number\s*)?(\d{1,6})\.?\s*$/i.exec(c.text) : null);
  if (num) {
    const all = (await allQuotations(env, {})).filter((q) => q.status !== "superseded"); let hit: QuotationSummary | null = null;
    for (const q of all) if (q.number === Number(num[1]) || (q.supersedes !== null && await knownNumber(env, q) === Number(num[1]))) { hit = q; break; }
    if (!hit) return no(`There is no quote #${num[1]}, so nothing was done.`);
    if (party !== undefined && hit.partyId !== party) return ask(`Quote #${num[1]} is for ${nameOf(hit.partyId)}, not ${nameOf(party)}. Which quote do you mean?`);
    return made(hit);
  }
  if (party === undefined) {
    // "the kitchen guy said yes": the quote the model points at, only when more of what was said fits its work than any other quote it was shown
    if (c.meant?.quoteId !== undefined) {
      const words = telling(said), seen: Array<{ f: Found; n: number }> = [];
      for (const id of new Set([c.meant.quoteId, ...(c.meant.quotes ?? [])])) { const q = (await allQuotations(env, {})).find((x) => x.id === id && x.status !== "superseded"); if (q && await fits(q)) { const f = await made(q); seen.push({ f, n: words.filter((w) => near(w, [{ id: 0, name: f.what }]).sure.length > 0).length }); } }
      const best = Math.max(0, ...seen.map((x) => x.n)), top = seen.filter((x) => x.n === best).map((x) => x.f);
      if (best > 0) return top.length === 1 ? top[0] : ask(`Which quote is that: ${or(top.slice(0, 4).map((f) => `#${f.no} for ${f.who} (${f.what})`))}?`);
    }
    if (scope?.kind === "quotation") return made(await standing(env, scope.id));
    if (scope?.kind === "job") { const l = (await many<{ id: number }>(env, "SELECT d.id FROM eng_job_link l JOIN eng_document d ON d.id = l.document_id WHERE l.job_id = ? AND d.kind = 'quotation' ORDER BY d.id DESC LIMIT 1", scope.id))[0]; if (l) return made(await standing(env, Number(l.id))); }
    if (scope?.kind === "party") party = scope.id;
    if (party === undefined && c.meant) { const before = inWords(c.meant.talk); if (before.length === 1) party = before[0]; }
    if (party === undefined) return ask(whose);
  }
  const theirs = (await allQuotations(env, { partyId: party })).filter((q) => q.status !== "superseded"), at: Found[] = [];
  for (const q of theirs) if (await fits(q)) at.push(await made(q));
  if (at.length === 0) return no(none(nameOf(party)));
  if (at.length === 1) return at[0];
  const own = new Set(nameOf(party).toLowerCase().split(/[^\p{L}\p{N}]+/u)), words = telling(said).filter((w) => !own.has(w)), score = (f: Found): number => words.filter((w) => near(w, [{ id: 0, name: f.what }]).sure.length > 0).length;
  const best = Math.max(...at.map(score)), top = at.filter((f) => score(f) === best);
  if (best > 0 && top.length === 1) return top[0];
  const list = [...top].sort((a, b) => b.no - a.no).slice(0, 4); if (/\b(?:latest|newest|last|most recent) (?:one|quote)\b/i.test(said)) return list[0];
  return ask(`${nameOf(party)} has ${top.length} quotes at that step: ${or(list.map(called))}${top.length > 4 ? ", or an older one" : ""}. Which quote do you mean?`);
}

const PART: ReadonlyArray<readonly ["deposit" | "balance" | "full", RegExp]> = [["balance", /\b(?:balance|other half|the rest|remaind(?:er|ing)|remaining|what(?:'s| is) left|outstanding part|final (?:invoice|bill|payment))\b/i], ["full", /\b(?:all of it|the whole (?:thing|lot|quote|amount|job)|in full|full (?:invoice|amount)|everything|no deposit)\b/i], ["deposit", /\b(?:deposit|half|up ?front|down payment)\b|\d\s*%|\bper\s?cent\b/i]];
const partSaid = (t: string): "deposit" | "balance" | "full" | null => PART.find(([, re]) => re.test(t))?.[0] ?? null;
const stands = (l: QuoteInvoice[]): QuoteInvoice[] => l.filter((i) => i.creditedMinor < i.grossMinor);
const leftOf = (q: QuotationSummary, l: QuoteInvoice[]): number => q.grossMinor - l.reduce((t, i) => t + i.grossMinor - i.creditedMinor, 0);
const QUOTE_SAYS = { customer: "the customer's name, as the person said it, only if they said", quote: "the quote's number, only if they said it" };
const QUOTE_SLOTS = { customer: { kind: "customer", param: "partyId", optional: true }, quote: { kind: "whole", min: 1, max: 999999, optional: true } } as const;

/** The person who is to go: one who does jobs, whose name was said. */
async function whoGoes(c: BuildContext): Promise<{ id: number; name: string; heard: string[] } | Asked> {
  const crew = (await allProfiles(c.env)).filter((p) => p.roles.includes("installer")), said = saidIn(c), hits = telling(said).map((w) => ({ w, on: near(w, crew).sure })).filter((x) => x.on.length > 0);
  const ids = [...new Set(hits.flatMap((x) => x.on.map((p) => p.id)))]; let one = ids;
  if (ids.length > 1) one = ids.filter((id) => hits.every((x) => x.on.some((p) => p.id === id)));
  // two names in it: "put X on", "give it to X" say which one goes; the other is why, or whose job it is
  if (one.length !== 1) for (const re of [/\b(?:give|assign|hand|pass)\b[^.;]*\bto\s+([\p{L}-]+)/iu, /\b(?:put|send|assign|book|get)\s+([\p{L}-]+)(?!['\u2019])\b/iu]) { const m = re.exec(said), at = m ? near(m[1], crew).sure : []; if (at.length === 1) { one = [at[0].id]; break; } }
  // a name that says whose job it is ("give Themba's job to Sipho") still helps to find it
  const whose = new Set([...said.matchAll(/([\p{L}-]+)['\u2019]s?\b/giu)].map((m) => m[1].toLowerCase()));
  if (one.length === 1) return { id: one[0], name: crew.find((p) => p.id === one[0])!.name, heard: hits.map((x) => x.w).filter((w) => !whose.has(w)) };
  if (ids.length > 1) return ask(`Who should go: ${or(ids.slice(0, 5).map((id) => crew.find((p) => p.id === id)!.name))}?`);
  return crew.length ? ask(`Who should go on that job: ${or(crew.slice(0, 5).map((p) => p.name))}${crew.length > 5 ? ", or somebody else" : ""}?`) : no("Nobody who does jobs is on your books yet, so nothing was changed. Add them under People as an installer first.");
}
/** The job, without the name of the person who goes counting for the job they are on already. */
const jobFor = async (v: Said, c: BuildContext, heard: readonly string[] = []): Promise<{ one: JobView } | Asked> => {
  const without = (t: string): string => heard.reduce((x, w) => x.replace(new RegExp(`\\b${w}\\b`, "giu"), " "), t);
  return c.meant?.jobId !== undefined ? theirJob({ ...c, meant: { ...c.meant, said: without(c.meant.said), talk: without(c.meant.talk) } }) : theJob(v, c);
};
const JOB_ARGS = { customer: "whose job it is, as the person said it, only if they said", job: "which work it is, in the person's words, only if they said" };
const JOB_SLOTS = { customer: { kind: "customer", param: "partyId", optional: true }, job: { kind: "text", param: "job", max: 120, optional: true } } as const;

export const PATH_SPEECH: readonly Speech[] = [
  { id: "quotation.accept", describes: "A customer said YES to a quote, accepted it, or took one of its options (it is only proposed; a person approves it).", notWhen: [...ASKED, NOT_SO, /\b(?:said no|declined?|turned (?:it )?down|rejected)\b/i],
    mustSay: /\b(?:yes|accept(?:s|ed)?|approve[sd]?|agree[sd]?|go(?:es|ing|ne)? ahead|(?:he|she|they)(?:'ll| will)? takes?|took|taking|wants? (?:option|the|it)|signed|happy with (?:the |it)?|confirmed|keen)\b/i,
    arguments: QUOTE_SAYS, slots: QUOTE_SLOTS,
    write: { build: async (v, c) => {
      const f = await theQuote(v, c, async (q) => q.status === "open", (who) => `${who} has no quote that is waiting for an answer, so nothing was done.`, "Who said yes?"); if (asked(f)) return f;
      if (f.q.status === "accepted") return no(`Quote #${f.no} for ${f.who} was accepted already.`);
      const chosen = await chosenOn(c.env, f.q.id);
      if (chosen?.actionId && (await stillWaiting(c.env, [chosen.actionId])).size) return no(`${f.who} said yes on their page already. It is waiting under Approve.`);
      const { other } = await offerOf(c.env, f.q.id); if (!other) return { quotationId: f.q.id };
      const lines = await quotationLines(c.env, f.q.id), one = optionName({ lines }, { lines: other.lines }), two = optionName({ lines: other.lines }, { lines }), said = saidIn(c);
      const n = /\boption\s*(?:1|one)\b|\b(?:first|1st) (?:one|option)\b|\bthe first\b/i.test(said) ? 1 : /\boption\s*(?:2|two)\b|\b(?:second|2nd) (?:one|option)\b|\bthe second\b/i.test(said) ? 2 : null;
      const words = telling(said), score = (name: string): number => words.filter((w) => near(w, [{ id: 0, name }]).sure.length > 0).length, a = score(one), b = score(two);
      const took = n ?? (a > b ? 1 : b > a ? 2 : chosen?.option ?? null);
      if (took === null) return ask(`Which did ${f.who} take: option 1, ${one}, or option 2, ${two}?`);
      return chosen && chosen.option !== took ? withNote({ quotationId: f.q.id, option: took }, ` On their page they chose option ${chosen.option}.`) : { quotationId: f.q.id, option: took };
    } } },
  { id: "quotation.invoice", describes: "Ask a customer for the DEPOSIT, invoice the BALANCE or all of it, from a quote they accepted; no lines or prices are needed (it is only proposed; a person approves it).", notWhen: [...ASKED, /\b(?:paid|pays|received|reflect(?:s|ed)|in the bank)\b/i, TOLD_NOT],
    mustSay: /\b(?:deposit|balance|up ?front|down payment|invoice|bill|the rest|remaining|what(?:'s| is) left|per\s?cent)\b|\d\s*%/i, arguments: QUOTE_SAYS, slots: QUOTE_SLOTS,
    write: { build: async (v, c) => {
      const said = saidIn(c), f = await theQuote(v, c, async (q) => q.status === "accepted" && leftOf(q, await invoicesOf(c.env, q.id)) > 0, (who) => `${who} has no accepted quote with anything left to invoice, so nothing was done.`, "Who is that for?"); if (asked(f)) return f;
      if (f.q.status !== "accepted") return ask(`${f.who} has not said yes to quote #${f.no} yet. Did they accept it?`);
      const made = stands(await invoicesOf(c.env, f.q.id)), part = partSaid(said) ?? (made.length && amountSaid(said) === null ? "balance" : null), quotationId = f.q.id, amountMinor = amountSaid(said);
      if (part === null) return ask(`Should I ask ${f.who} for a deposit, or invoice all of it?`);
      if (part !== "deposit") return amountMinor !== null && amountMinor !== leftOf(f.q, await invoicesOf(c.env, f.q.id)) && !/\binvoice what is left\b/i.test(c.answered ?? "") ? ask(`What is left on quote #${f.no} is not that amount. Should I invoice what is left?`) : { quotationId, part };
      const percent = percentSaid(said);
      if (percent !== null && amountMinor !== null) return ask("Is the deposit that percentage, or that amount?");
      if (amountMinor !== null) return { quotationId, part, amountMinor };
      if (percent !== null) return percent >= 1 && percent <= 99 ? { quotationId, part, percent } : ask("A deposit is between 1 and 99 percent. How much should it be?");
      if (f.q.depositPercent === 0) return ask(`Quote #${f.no} says that no deposit is asked. How much should the deposit be?`);
      const usual = f.q.depositPercent ?? await usualDeposit(c.env);
      return withNote({ quotationId, part, percent: usual }, f.q.depositPercent ? ` It is ${usual}%, as the quote says.` : ` I took ${usual}%, the usual.`);
    } } },
  { id: "quote.paid", makes: "payment.record", gate: "payment.record", permissions: ["payment.record"], describes: "A customer paid the DEPOSIT, the BALANCE or the whole invoice that was made from their quote, with no amount said (it is only proposed; a person approves it).", notWhen: [...ASKED, NOT_SO, /\br\s?\d|\brands?\b/i],
    mustSay: /\b(?:paid|pays|came in|come in|is in|settled|received|reflect(?:s|ed))\b/i, arguments: { ...QUOTE_SAYS, method: "how they paid (eft, cash, card), only if they said" }, slots: { ...QUOTE_SLOTS, method: { kind: "text", param: "method", max: 20, optional: true } },
    write: { build: async (v, c) => {
      const said = saidIn(c), owing = async (q: QuotationSummary): Promise<QuoteInvoice[]> => (await invoicesOf(c.env, q.id)).filter((i) => i.outstandingMinor > 0), f = await theQuote(v, c, async (q) => q.status === "accepted" && (await owing(q)).length > 0, (who) => `${who} has no unpaid invoice that was made from a quote. Say the amount, and I can put the payment down.`, "Who paid?"); if (asked(f)) return f;
      const all = await owing(f.q), part = partSaid(said), some = part === "deposit" || part === "balance" ? all.filter((i) => i.part === part) : all;
      if (all.length === 0) return no(`Nothing that was invoiced from quote #${f.no} is unpaid, so nothing was done.`);
      if (some.length === 0) return no(`There is no unpaid invoice for the ${part} on quote #${f.no}, so nothing was done.`);
      if (some.length > 1) return ask(`Which invoice did ${f.who} pay: ${or(some.map((i) => `#${i.number ?? i.id} (${i.part === "full" ? "all of it" : `the ${i.part}`})`))}?`);
      const i = some[0]; if ((await claimsWaiting(c.env)).some((x) => x.documentId === i.id)) return no(`${f.who} said so on their page already. It is waiting under Approve: look in your bank first.`);
      const method = /\bcash\b/i.test(said) ? "cash" : /\bcard\b/i.test(said) ? "card" : /\b(?:eft|transfer(?:red)?|bank|instant)\b/i.test(said) ? "eft" : null;
      if (method === null) return ask("How did they pay: EFT, cash or card?");
      return { partyId: f.q.partyId, amountMinor: i.outstandingMinor, currency: f.q.currency, occurredOn: c.today, method, allocations: [{ documentId: i.id, amountMinor: i.outstandingMinor }] };
    } } },
  { id: "quotation.order", describes: "ORDER THE MATERIAL for a customer's accepted quote: what is in stock is kept for them and the rest is ordered from the suppliers (it is only proposed; a person approves it). Not for ordering a loose product.", notWhen: [...ASKED, NOT_SO],
    mustSay: /\border\b|\bget (?:the |all the |his |her |their )?(?:material|stuff)/i, arguments: { ...QUOTE_SAYS, supplier: "the supplier's name, only if they said one" }, slots: { ...QUOTE_SLOTS, supplier: { kind: "text", param: "supplier", max: 80, optional: true } },
    write: { build: async (v, c) => {
      const said = saidIn(c), needs = async (q: QuotationSummary): Promise<boolean> => q.status === "accepted" && (await planMaterial(c.env, { quotationId: q.id })).rows.some((r) => r.keepMilli > 0 || r.toBuyMilli > 0);
      const f = await theQuote(v, c, needs, (who) => `${who} has no accepted quote with material still to order, so nothing was done.`, "Whose material is that?"); if (asked(f)) return f;
      if (f.q.status !== "accepted") return ask(`${f.who} has not said yes to quote #${f.no} yet. Did they accept it?`);
      const m = await planMaterial(c.env, { quotationId: f.q.id }), open = m.rows.filter((r) => r.toBuyMilli > 0);
      if (!m.rows.some((r) => r.keepMilli > 0 || r.toBuyMilli > 0)) return no(m.rows.length ? `Everything for quote #${f.no} is here or ordered already.` : `Quote #${f.no} has no product from your list on it, so there is nothing to order from it.`);
      const theirName = new Set(f.who.toLowerCase().split(/[^\p{L}\p{N}]+/u)), choose: Choice[] = [], noPrice: string[] = [], out = /\bleave (?:it|that|them|those) out\b|\bwithout (?:it|that|them)\b/i.test(said) || (/\bout and order the rest\b/i.test(c.answered ?? "") && /^\s*(?:yes|yeah|yep|ok(?:ay)?|sure|please)\b/i.test(c.text)), words = telling(said).filter((w) => !theirName.has(w)), from = (names: Array<{ supplierId: number; supplier: string }>) => names.filter((s) => words.some((w) => near(w, [{ id: s.supplierId, name: s.supplier }]).sure.length > 0));
      for (const r of open) {
        // a supplier that was said is taken for everything they have; one product from two of them is asked
        const theirs = from(r.from); if (theirs.length === 1) { choose.push({ itemId: r.itemId, supplierId: theirs[0].supplierId }); continue; }
        if (r.asks === "who") return ask(`${r.name} comes from ${or(r.from.map((x) => x.supplier))}. Who should it come from?`);
        if (r.asks === "price") { if (out) choose.push({ itemId: r.itemId, off: true }); else noPrice.push(r.name); }
      }
      if (noPrice.length) return ask(`No supplier has a price for ${noPrice.slice(0, 4).join(", ")}${noPrice.length > 4 ? ` and ${noPrice.length - 4} more` : ""}. Should I leave ${noPrice.length > 1 ? "them" : "it"} out and order the rest?`);
      const vat = /\b(?:no|without|excluding|not) vat\b/i.test(said) ? false : /\b(?:with|plus|add|and) vat\b/i.test(said) ? true : null;
      if (vat === null && open.length > 0 && (await planMaterial(c.env, { quotationId: f.q.id, ...(choose.length ? { choose } : {}) })).vat === null) return ask("Do your suppliers add VAT to these prices: with VAT, or no VAT?");
      return { quotationId: f.q.id, ...(vat !== null ? { vat } : {}), ...(choose.length ? { choose } : {}) };
    } } },
  { id: "job.assign", describes: "Put somebody ON a job, or take them off it: who goes, who does it (it is only proposed; a person approves it).", notWhen: [...ASKED, TOLD_NOT, /\b(?:off (?:the calendar|sick)|not sure)\b/i],
    mustSay: /\b(?:put|send|assign|give|get|take|swap|book|goes|does|do(?:ing)?)\b/i, arguments: { ...JOB_ARGS, who: "the name of the person who goes, as the person said it" }, slots: { ...JOB_SLOTS, who: { kind: "text", param: "who", max: 80, optional: true } },
    write: { build: async (v, c) => {
      const said = saidIn(c), off = /\btake\b[\s\S]{1,60}\boff\b/i.test(said) && !/\bput\b/i.test(said), w = await whoGoes(c); if (asked(w) && !off) return w;
      const j = await jobFor(v, c, asked(w) || off ? [] : w.heard); if (asked(j)) return j;
      if (off) return j.one.assigneeId === null ? no(`Nobody is on ${j.one.description} for ${j.one.partyName}, so nothing was changed.`) : { jobId: j.one.id, assigneeId: null };
      const who = w as { id: number; name: string }, busy = (await allJobs(c.env, { status: "open" }, c.today, (x) => x.assigneeId === who.id && x.id !== j.one.id)).filter((x) => x.days.some((d) => j.one.days.includes(d)));
      return busy.length ? withNote({ jobId: j.one.id, assigneeId: who.id }, ` ${who.name} is also on ${busy[0].description} for ${busy[0].partyName} on those days.`) : { jobId: j.one.id, assigneeId: who.id };
    } } },
  { id: "job.cancel", describes: "CANCEL a job that will not happen (it is only proposed; a person approves it). Never for moving it.", notWhen: [...ASKED, TOLD_NOT, /\bnot cancel\b|\b(?:all|every|everything)\b/i], mustSay: /\b(?:cancel(?:l?ed)?|call(?:ed)?(?: it| this| that| the job)? off|scrap(?:ped)?|fell through)\b/i,
    arguments: { ...JOB_ARGS, reason: "why, in the person's words, only if they said" }, slots: { ...JOB_SLOTS, reason: { kind: "text", param: "reason", max: 200, optional: true } },
    write: { build: async (v, c) => {
      const j = await jobFor(v, c); if (asked(j)) return j;
      const said = saidIn(c), m = /\b(?:because|since|as|cause)\s+(.{3,200})/i.exec(said) ?? /\b(?:cancel(?:l?ed)?|call(?:ed)?(?: it| this| that| the job)? off|scrap(?:ped)?)\b[^,;.\n]*[,;.]\s*(.{3,200})/i.exec(said), why = m?.[1] ?? (/\bwhy\b/i.test(c.answered ?? "") ? c.text : null);
      if (why === null) return ask(`Why is ${j.one.description} for ${j.one.partyName} cancelled?`);
      const reason = why.split("\n")[0].trim().replace(/[.\s]+$/, ""); return { jobId: j.one.id, reason: (reason.charAt(0).toUpperCase() + reason.slice(1)).slice(0, 200) };
    } } },
];
