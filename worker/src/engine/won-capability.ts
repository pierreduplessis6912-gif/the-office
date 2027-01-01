// The two doors of what comes after a customer's yes (won.ts has the rules): the held request for an invoice made from the quotation, and the read behind the page that says what is still to be done.
import type { CapabilityContract } from "../capability-contract";
import { EngineError } from "./errors";
import { allJobs } from "./jobs";
import { allProfiles, partyProfile } from "./parties";
import { businessToday, type ReadCapability } from "./capabilities";
import { quotationLines } from "./quotations";
import { marketingOf } from "./marketing";
import { claimsWaiting } from "./pay-claims";
import { offerOf, chosenOn } from "./quote-other";
import { sharesOf } from "./shares";
import { acceptedOn, checkQuoteInvoice, invoiceQuotation, invoicesOf, jobOf, knownNumber, planQuoteInvoice, standing, usualDeposit, whatWasTaken, type QuoteInvoiceInput } from "./won";

export const quotationInvoice: CapabilityContract<QuoteInvoiceInput> = {
  id: "quotation.invoice", heldType: "engine.quotation.invoice", label: "Making an invoice from an accepted quotation", requires: [], permissions: ["invoice.issue"], version: 1, recordsExecution: true,
  validate: (payload) => checkQuoteInvoice(payload, businessToday()),
  async stamp(env, value) { const p = await planQuoteInvoice(env, value); return { ...value, ...(p.dueOn ? { dueOn: p.dueOn } : {}), lines: p.lines, ...(p.lineItems.length ? { lineItems: p.lineItems } : {}), totals: p.totals, basedOn: { invoicedMinor: p.invoicedMinor } }; },
  async check(env, value) {
    const p = await planQuoteInvoice(env, value);
    if ((value.lines && JSON.stringify(value.lines) !== JSON.stringify(p.lines)) || (value.basedOn && value.basedOn.invoicedMinor !== p.invoicedMinor)) throw new EngineError("stale", "What is still to be invoiced changed after this was asked for, so ask for it again.");
  },
  async execute(env, v, c) {
    const r = await invoiceQuotation(env, v, { actorEmail: c.actorEmail, approvedBy: c.actorEmail, captureId: c.captureId ?? null, proposalId: c.actionId, contract: "quotation.invoice", contractVersion: 1 });
    return { documentId: r.documentId, number: r.number, eventId: r.eventId };
  },
};

interface NextAsk { quotationId: number; percent?: number; amountMinor?: number }
const int = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1 && v <= max;
/** Everything the page after a yes shows, with what a deposit of [percent] or [amountMinor] would come to. It changes nothing. */
export const quotesNext: ReadCapability<NextAsk> = {
  id: "quotes.next", label: "What comes after a customer's yes", permissions: ["quotation.read"],
  validate(v) {
    const p = (v ?? {}) as Record<string, unknown>, s = Object.keys(p).find((k) => !["quotationId", "percent", "amountMinor"].includes(k));
    if (s) return { ok: false, reason: `${s} is not something this takes` };
    if (!int(p.quotationId)) return { ok: false, reason: "quotationId must be a record number" };
    if (p.percent !== undefined && !int(p.percent, 99)) return { ok: false, reason: "the deposit must be a whole percentage from 1 to 99" };
    if (p.amountMinor !== undefined && !int(p.amountMinor)) return { ok: false, reason: "amountMinor must be a whole number of cents" };
    if (p.percent !== undefined && p.amountMinor !== undefined) return { ok: false, reason: "say a percent or an amount, not both" };
    return { ok: true, value: { quotationId: p.quotationId, ...(p.percent !== undefined ? { percent: p.percent as number } : {}), ...(p.amountMinor !== undefined ? { amountMinor: p.amountMinor as number } : {}) } };
  },
  async run(env, viewer, v) {
    const today = businessToday(), q = await standing(env, v.quotationId), lines = await quotationLines(env, q.id), who = await partyProfile(env, q.partyId), money = viewer.perms.has("receivables.read"), may = (cap: string, p: "invoice.issue" | "job.manage" | "payment.record") => viewer.available.has(cap) && viewer.perms.has(p);
    const made = await invoicesOf(env, q.id), left = q.grossMinor - made.reduce((t, i) => t + i.grossMinor - i.creditedMinor, 0), stands = made.some((i) => i.creditedMinor < i.grossMinor), percent = v.percent ?? (v.amountMinor === undefined ? q.depositPercent || await usualDeposit(env) : null);
    let deposit = null, why: string | null = null;
    if (q.status === "accepted" && !stands) try { deposit = (await planQuoteInvoice(env, { quotationId: q.id, part: "deposit", ...(percent !== null ? { percent } : { amountMinor: v.amountMinor! }), issuedOn: today })).totals; } catch (e) { if (!(e instanceof EngineError)) throw e; why = e.message; }
    const jobId = await jobOf(env, q.id), job = jobId === null ? null : (await allJobs(env, { id: jobId, status: "any" }, today))[0] ?? null, no = await knownNumber(env, q), what = await whatWasTaken(env, q, lines);
    const links = q.status === "open" ? await sharesOf(env, q.id) : [];   // before the yes: how the quote stands with the customer
    const claims = money ? await claimsWaiting(env) : [], pay = may("payment.record", "payment.record");
    return {
      measure: "quote_next", quotation: { id: q.id, number: no, status: q.status, customerId: q.partyId, customer: who?.name ?? "", currency: q.currency, what, grossMinor: q.grossMinor, acceptedOn: q.status === "accepted" ? await acceptedOn(env, q.id) : null },
      ...(q.status === "open" ? { asked: { on: q.issuedOn, sent: links.length > 0, opened: links.some((x) => x.opens > 0), saidYes: (await chosenOn(env, q.id)) !== null, options: (await offerOf(env, q.id)).other ? 2 : 1, over: q.validUntil !== null && q.validUntil < today, mayAccept: viewer.available.has("quotation.accept") && viewer.perms.has("quotation.manage") } } : {}),
      percent, noDeposit: q.depositPercent === 0, deposit: deposit === null ? null : { grossMinor: deposit.grossMinor, restMinor: q.grossMinor - deposit.grossMinor }, depositNot: why,
      leftMinor: Math.max(0, left), invoices: money ? await Promise.all(made.map(async (i) => { const s = await sharesOf(env, i.id); return { id: i.id, number: i.number, part: i.part, percent: i.percent, grossMinor: i.grossMinor, outstandingMinor: i.outstandingMinor, credited: i.creditedMinor >= i.grossMinor, sent: s.length > 0, opened: s.some((x) => x.opens > 0), said: ((c) => c && { actionId: c.actionId, on: c.at.slice(0, 10), proof: c.photoId !== null })(claims.find((c) => c.documentId === i.id)) ?? null }; })) : null, started: stands,
      job: job === null || job.status === "cancelled" ? null : { id: job.id, description: job.description, scheduledOn: job.scheduledOn, endsOn: job.endsOn, weekends: job.weekends, days: job.days.length, who: job.assigneeName, done: job.markedDone || job.status === "done" }, marketing: ((m) => m && { state: m.state, badge: m.badge })(job === null ? null : await marketingOf(env, job.id, today)), cancelledJob: job?.status === "cancelled",
      suggested: { description: `${what} (quotation #${no})`.slice(0, 200), siteAddress: who?.contact.address ?? null, mapPin: who?.contact.mapPin ?? null }, people: may("job.create", "job.manage") ? (await allProfiles(env)).filter((p) => p.roles.includes("installer")).map((p) => ({ id: p.id, name: p.name })) : [],
      may: { invoice: may("quotation.invoice", "invoice.issue"), job: may("job.create", "job.manage"), pay: money && pay }, derivedBy: "won.invoicesOf",
    };
  },
};
