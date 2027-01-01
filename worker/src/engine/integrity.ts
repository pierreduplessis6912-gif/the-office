// The integrity verifier: READ-ONLY, and PARTIAL detection after the fact, not prevention. It reports violations of the invariants listed below, and nothing else.
//
// WHAT A CLEAN RESULT MEANS: no violation was found among THE INVARIANTS THIS VERIFIER CHECKS. It is NOT proof that the data is authentic, unaltered or complete. Neither a fact nor its event is independently protected
// (no hash chain, no external copy), so these are NOT detected, and tools/engine-integrity.test.js PINS each one: a COORDINATED edit of a fact and its event; the deletion of a fact AND its event; a swap of two documents'
// numbers (the number is not in the event, and a swap leaves no gap); an edit to a document's terms (not recorded in the event).
// It runs only when called (today: the admin status route, engine/admin.ts); nothing runs it automatically, and a failed check only REPORTS: it blocks nothing, repairs nothing, restores nothing.
//
// THE EVENT MODEL (EVENT_MODEL, below, derived from what facts.ts and capability-contract.ts actually write). Eight event types each create EXACTLY ONE fact row, carried by that row's event_id (party.created also creates
// the party's roles); operation.executed creates NO fact; any other type is NOT MODELLED and is reported as a WARNING, never a violation (it may come from newer code that was rolled back, or from a type nobody modelled
// yet: tools/engine-integrity.test.js fails if the engine writes an event type that is not in the model). Both directions are checked.
//
// THE INVARIANTS, and the code each violation is reported under:
//   event_without_fact      a modelled fact-creating event has no fact row (the fact was deleted while its event survived)
//   event_multiple_facts    a modelled fact-creating event has more than one fact row
//   fact_wrong_event        a fact's event does not exist, or is not the kind of event that creates that kind of fact (a payment's direction must match payment.recorded / payment.made)
//   fact_changed            a party, party role set, payment, allocation or document (header, reference, lines, recomputed totals) differs from the snapshot its event recorded
//   reversal_mismatch       a reversal row's target, reason or replacement differs from what its event recorded
//   over_allocated          a payment, or a document, has more allocated against it than it holds or owes (reversed things excluded)
//   allocation_on_reversed  an allocation is still counted although its payment or document was reversed
//   number_gap              an invoice-style sequence does not run 1..n, or a document has no number
//   orphan                  a foreign key points at nothing (PRAGMA foreign_key_check, engine tables only)
//   event_payload_malformed an event's payload is not a JSON object
// NOT checked at all: eng_interpretation, and the working-state tables (eng_config, eng_draft, eng_observation).
import { drawnBy, issuedAgainst } from "./stock";
import type { Env } from "../types";
import { eventsAbout } from "./once";
import { documentTotals as sumTotals } from "./money";
import { documentTotals as docTotals } from "./ledger";
import { verifyJournal } from "./journal";
import { verifyBank, verifyMatches } from "./bank";
import { verifyYears } from "./periods";
import { verifyAccounts } from "./bank-accounts";
import { verifyJobs } from "./jobs";
import { verifyLeads } from "./leads";
import { verifyCases } from "./cases";
import { verifyAssets } from "./assets";
import { verifyTimeOff } from "./capacity";

export interface IntegrityProblem {
  code: "job_inconsistent" | "lead_inconsistent" | "case_inconsistent" | "asset_inconsistent" | "timeoff_inconsistent" | "bank_account_inconsistent" | "year_close_inconsistent" | "bank_statement_inconsistent" | "bank_match_inconsistent" | "journal_unbalanced" | "journal_missing" | "journal_contra_mismatch" | "orphan" | "fact_changed" | "over_allocated" | "allocation_on_reversed" | "number_gap" | "event_without_fact" | "event_multiple_facts" | "fact_wrong_event" | "reversal_mismatch" | "stock_invariant" | "event_payload_malformed";
  detail: string;
}
export interface IntegrityWarning { code: "event_type_not_modelled" | "unposted_foreign_currency"; detail: string }

type FactKind = "party" | "document" | "movement" | "allocation" | "reversal" | "item" | "location" | "stock_move" | "job" | "job_link" | "lead" | "case" | "asset" | "timeoff";
// Every event type the engine writes. `creates` is the kind of fact the event requires (exactly one); null means the event creates none.
export const EVENT_MODEL: Record<string, { creates: FactKind | null; note: string }> = {
  "party.created": { creates: "party", note: "one eng_party, plus one eng_party_role per role in the payload" },
  "document.issued": { creates: "document", note: "one eng_document (its lines and number are written with it)" },
  "payment.recorded": { creates: "movement", note: "one eng_money_movement with direction in" },
  "payment.made": { creates: "movement", note: "one eng_money_movement with direction out" },
  "payment.allocated": { creates: "allocation", note: "one eng_allocation" },
  "payment.reversed": { creates: "reversal", note: "one eng_reversal whose target is a payment" },
  "payment.allocation_reversed": { creates: "reversal", note: "one eng_reversal whose target is an allocation" },
  "document.reversed": { creates: "reversal", note: "one eng_reversal whose target is a document" },
  "ledger.chart_seeded": { creates: null, note: "the chart of accounts is seeded once, on the business's first posting: one event that every eng_account and eng_account_role row points at; the accounts and the current role mapping are READ by journal.ts" },
  "party.revised": { creates: null, note: "a change to a party's name, roles or contact details; it creates no fact row, because the current profile is DERIVED from the party and its revisions (parties.ts)" },
  "quotation.revised": { creates: null, note: "a new quotation document replaces an older one; the event says which, and creates no fact row of its own (the new document is created by the document.issued event beside it)" },
  "quotation.accepted": { creates: null, note: "a quotation is accepted; state is derived from the event, nothing is stored (quotations.ts)" },
  "invoice.paid_said": { creates: null, note: "the customer said on the page behind their link that an invoice is paid, with a proof if they added one (pay-door.ts): their word, no actor; the payment is recorded only when a person approves it" },
  "quotation.chosen": { creates: null, note: "the customer chose an option on the page behind their link (quote-page.ts): their word, no actor; accepting it stays a person's approval" },
  "item.photo_set": { creates: null, note: "a product's sample photo was set or taken away; the last one stands (quote-photos.ts)" },
  "work.photo_added": { creates: null, note: "a photo of finished work was kept to be shown to customers, with the owner's permission said by the person who kept it (quote-photos.ts)" },
  "work.photo_removed": { creates: null, note: "a photo of finished work may no longer be shown; it disappears from every quote" },
  "credit_note.issued": { creates: null, note: "an invoice is credited: ties the credit note document, its non-cash movement and the invoice together; the document, movement and allocation are created by their own events beside it" },
  "business.card_set": { creates: null, note: "what the business card says and whether it can be opened; the current card is derived from the events (card.ts)" },
  "business.brand_set": { creates: null, note: "how the business's documents look changes (template, colour, wording, logo); the current brand is derived from the events (brand.ts)" },
  "document.shared": { creates: null, note: "a link to one document was made for its customer or supplier (shares.ts): who made it and when it stops working; the state of a link is derived from these events" },
  "document.share_opened": { creates: null, note: "the person a link was sent to opened it (no actor; link-preview robots, and repeats within half an hour, are not recorded)" },
  "reminder.added": { creates: null, note: "a person said they need to do something (reminders.ts): their words, the sentence it came from, an optional day, and what it is about; the row is written beside it" },
  "reminder.done": { creates: null, note: "a reminder was done; its state is derived from this event (reminders.ts)" },
  "reminder.dropped": { creates: null, note: "a reminder is no longer wanted (not the same as done), with the reason if one was given" },
  "reminder.reopened": { creates: null, note: "a done or dropped reminder is wanted again" },
  "reminder.moved": { creates: null, note: "a reminder's day changed, or was taken away" },
  "memory.noted": { creates: null, note: "something was remembered (memory.ts): a note, decision, idea, measurement or promise, who said it, which customer or document it is about; the row and its search words are written with it" },
  "memory.voided": { creates: null, note: "the business withdrew a memory (or replaced it by a newer one): it stops being found, the history keeps it" },
  "message.received": { creates: null, note: "something arrived (or was sent) on a channel (inbox.ts): a WhatsApp, an email, a text, a call note, a voice note, a photo, kept in the words it arrived in" },
  "message.matched": { creates: null, note: "where a message belongs (inbox.ts): the sender's own contact detail was on file, or a person said; the newest decision is the current one" },
  "document.share_revoked": { creates: null, note: "the business stopped a link: it opens nothing from now on" },
  "business.profile_set": { creates: null, note: "the business's own particulars change; the current profile is derived from the events (business.ts)" },
  "books_lock.set": { creates: null, note: "the books lock date moves (forward, or back with a reason: unlocking); the current lock is derived (journal.ts)" },
  "year.closed": { creates: null, note: "a financial year closed: the closing journal (if any) is written beside it and the books lock moves to the last day of the year" },
  "year.reopened": { creates: null, note: "the latest closed year reopened with a reason: the closing journal is reversed by a contra entry and the lock moves back" },
  "timeoff.recorded": { creates: "timeoff", note: "one eng_timeoff: days an installer is not available (first day, last day and a note live in this event); who is free on a day is DERIVED from jobs and time off (capacity.ts)" },
  "timeoff.cancelled": { creates: null, note: "time off withdrawn, with the reason (capacity.ts)" },
  "asset.registered": { creates: "asset", note: "one eng_asset: something the business owns and keeps going (name, kind, identifier, how often it is serviced and the day it was got live in this event); what it cost is an ordinary expense or bill, not here" },
  "asset.serviced": { creates: null, note: "a service done on an asset on a date; when the next one is due is DERIVED (assets.ts)" },
  "asset.retired": { creates: null, note: "an asset taken out of use, with the reason (assets.ts)" },
  "case.opened": { creates: "case", note: "one eng_case: something a customer reported that needs attention (what, where and the job it is about live in this event); it is in no figure of the books" },
  "case.assigned": { creates: null, note: "an installer is put on a case or taken off it; the current person is DERIVED (cases.ts)" },
  "case.resolved": { creates: null, note: "a case is closed with what was done; its status is DERIVED (cases.ts)" },
  "lead.created": { creates: "lead", note: "one eng_lead: someone who asked about work and is not yet a customer (name, contact, source, what they want and a rough value live in this event); a lead is in no figure of the books" },
  "lead.edited": { creates: null, note: "a lead's details are corrected (only the fields named change); the current details are DERIVED by folding the events (leads.ts)" },
  "case.edited": { creates: null, note: "a service case's description or site is corrected; the current details are DERIVED by folding the events (cases.ts)" },
  "asset.edited": { creates: null, note: "a vehicle or tool's name, kind, number or service interval is corrected; the current details are DERIVED by folding the events (assets.ts)" },
  "lead.advanced": { creates: null, note: "a lead moves forward (new, contacted, quoted); the current stage is DERIVED by folding the events (leads.ts)" },
  "lead.won": { creates: null, note: "a lead became a customer: the event names that customer; it closes the lead (leads.ts)" },
  "lead.lost": { creates: null, note: "a lead did not go ahead, with the reason; it closes the lead (leads.ts)" },
  "job.created": { creates: "job", note: "one eng_job (its description, site, reference, first date and person live in this event; later job.scheduled and job.assigned events change the date and the person)" },
  "job.shared": { creates: null, note: "one bill or slip shared between jobs (job-shares.ts): what each job carries of it, worked out from the lines given to each; the document itself is untouched" },
  "job.linked": { creates: "job_link", note: "one eng_job_link: a quotation, invoice or expense is tied to a job; the money a job shows is DERIVED from its links (jobs.ts)" },
  "job.completed": { creates: null, note: "someone said the job is done; whether a job shows as done is DERIVED (jobs.ts doneOf)" },
  "job.time_logged": { creates: null, note: "time worked on a job (minutes at an hourly rate); its number is this event's number; it counts until a job.time_voided names it" },
  "job.time_voided": { creates: null, note: "a time entry on a job is taken back; the entry stays on record but stops counting" },
  "job.snag_raised": { creates: null, note: "a snag is noted on a job; its number is this event's number; it stays open until a job.snag_closed names it" },
  "job.snag_changed": { creates: null, note: "what a snag needs, what somebody has of it already, the day it is fixed or who goes; only what is named changes" },
  "job.snag_closed": { creates: null, note: "a snag is closed" },
  "job.scheduled": { creates: null, note: "a job is put on a date, moved, or taken off the calendar; the current date is DERIVED by folding the events (jobs.ts)" },
  "job.placed": { creates: null, note: "where a job is: its address and its exact spot on the map, the latest standing; the current place is DERIVED (jobs.ts)" },
  "job.assigned": { creates: null, note: "a person (an installer) is put on a job or taken off it; the current person is DERIVED (jobs.ts)" },
  "job.cancelled": { creates: null, note: "a job is cancelled with a reason; its status is DERIVED (jobs.ts)" },
  "bank_account.added": { creates: null, note: "a bank account added: an ordinary asset account in the chart, listed as a bank account (the default account is the one with the bank role)" },
  "year_end.set": { creates: null, note: "where the financial year ends (a month, 1 to 12); the latest one is the setting, February until one is set" },
  "bank_match.confirmed": { creates: null, note: "a person approved matches between bank statement lines and entries on the bank account; the match rows are written beside it" },
  "bank_match.undone": { creates: null, note: "a bank line was unmatched: reversal rows pointing at the original matches, with a reason" },
  "bank_statement.imported": { creates: null, note: "a bank statement brought in: one statement fact and its new lines (lines already imported are skipped and counted)" },
  "journal.posted": { creates: null, note: "a manual journal (or the opening balances): the event carries the lines and the one balanced entry written beside it" },
  "journal.reversed": { creates: null, note: "a manual journal is turned round by a contra entry written beside this event" },
  "tax_lock.set": { creates: null, note: "the tax lock date moves forward; the current lock is derived (business.ts)" },
  "credit.allocated": { creates: null, note: "part of a credit note's credit is allocated to another invoice; the allocation is created by its own event beside it" },
  "credit.refunded": { creates: null, note: "part of a credit note's credit is paid back to the customer; the money-out movement is created by its own event beside it" },
  "credit_note.voided": { creates: null, note: "a credit note is voided; the reversals are created by their own events beside it" },
  "debit_note.issued": { creates: null, note: "an invoice is debited: ties the debit note document to the invoice; the document is created by its own event beside it" },
  "overpayment.allocated": { creates: null, note: "part of an unapplied payment (an overpayment) is allocated to another invoice; the allocation is created by its own event beside it" },
  "overpayment.refunded": { creates: null, note: "part of an unapplied payment is paid back to the customer; the money-out movement is created by its own event beside it" },
  "expense.recorded": { creates: null, note: "a paid expense: ties the expense document to the money-out movement that paid it; the document and the movement are created by their own events beside it" },
  "expense.voided": { creates: null, note: "an expense is voided; the reversals are created by their own events beside it" },
  "goods.received": { creates: null, note: "goods arrive against a purchase order: ties the goods_receipt document to its order; the document is created by its own event beside it" },
  "purchase_order.cancelled": { creates: null, note: "the remainder of a purchase order is cancelled; its state is derived (purchasing.ts)" },
  "supplier_invoice.recorded": { creates: null, note: "a supplier bill: keeps what its document cannot (the order it bills, the match at the time, the claim date); the document is created by its own event beside it" },
  "supplier_invoice.voided": { creates: null, note: "a supplier bill is voided; the reversal is created by its own event beside it" },
  "supplier_payment.recorded": { creates: null, note: "a supplier is paid: ties the money-out movement to the bills it was allocated to; the movement and allocations are created by their own events beside it" },
  "item.created": { creates: "item", note: "one eng_item (its reorder level and preferred supplier live in this event and in later item.revised events)" },
  "item.revised": { creates: null, note: "a change to an item's name, reorder level, preferred supplier or active flag; creates no fact row, because the current profile is DERIVED (stock.ts)" },
  "location.created": { creates: "location", note: "one eng_location" },
  "stock.received": { creates: "stock_move", note: "one eng_stock_move of kind receive" },
  "stock.issued": { creates: "stock_move", note: "one eng_stock_move of kind issue, with the weighted average cost stamped at that moment" },
  "stock.transferred_out": { creates: "stock_move", note: "one eng_stock_move of kind transfer_out (the first leg of a transfer; it moves quantity, not value)" },
  "stock.transferred_in": { creates: "stock_move", note: "one eng_stock_move of kind transfer_in, paired with its transfer_out" },
  "stock.relotted_out": { creates: "stock_move", note: "one eng_stock_move of kind adjust_out with the reason relot (the lot some stock came out of to become another lot): no change to the item, nothing posted" },
  "stock.relotted_in": { creates: "stock_move", note: "one eng_stock_move of kind adjust_in with the reason relot, paired with its relotted_out (the lot it became), the same value" },
  "stock.adjusted": { creates: "stock_move", note: "one eng_stock_move of kind adjust_in or adjust_out, always with a reason" },
  "stock.move_reversed": { creates: "stock_move", note: "one eng_stock_move of kind reversal_in or reversal_out that mirrors the movement it reverses" },
  "stock.counted": { creates: null, note: "a stocktake of one location: records every line counted, including those with no difference. The adjustments for the lines that differ are created by their own stock.adjusted events, which point back at this one" },
  "stock.reserved": { creates: null, note: "stock is held for a quotation, an invoice or a job: an event only, nothing moves (stock.ts derives what is reserved and what remains)" },
  "stock.released": { creates: null, note: "what remains of a reservation is given back" },
  "scenario.added": { creates: null, note: "a what-if on a finished quote: which product is swapped for which, and the day whose supplier lists apply; a working copy, recorded at once, never on the books (quote-scenarios.ts)" },
  "scenario.taken": { creates: null, note: "an option was taken as the revision of its quote: which option, which quotation, and the revision it made (quote-scenarios.ts)" },
  "scenario.margin_set": { creates: null, note: "the margin an option is priced at was set (the dial, or said aloud); the latest one counts, and it is a working copy that changes nothing on the books (quote-scenarios.ts)" },
  "scenario.dropped": { creates: null, note: "a scenario is no longer wanted (quote-scenarios.ts)" },
  "item.system": { creates: null, note: "what one main product needs around it: its wastage allowance and its companions with their rules, the latest per item standing: an event only (product-systems.ts)" },
  "supplier.priced": { creates: null, note: "a supplier's cost and recommended selling price for an item, in a unit of the item, from an effective date: an event only, the price in force is derived (supplier-prices.ts)" },
  "finding.known": { creates: null, note: "something The Office brought up by itself and a person said they know, with what it came to then: an event only (findings.ts)" },
  "item.sort": { creates: null, note: "products a person said are the same sort of thing, whoever sells them: a name and the products, the latest per sort standing: an event only (sorts.ts)" },
  "item.sort_no": { creates: null, note: "two ranges a person said are not the same sort, so that it is not asked again: an event only (sorts.ts)" },
  "item.priced": { creates: null, note: "a selling price is set for an item from an effective date: an event only, the price list is derived (stock.ts)" },
  "sale.stock": { creates: null, note: "a straight invoice whose stock is looked after: which of its lines name something from the shelf; what went out is its own stock.issued events, and what did not is owed (sale-stock.ts)" },
  "job.sourced": { creates: null, note: "somebody got material for a job from a shop close by: what and how much, so that it is not ordered or missed again; what it cost comes with its slip" },
  "stock.job_answered": { creates: null, note: "what came back from a job was asked and answered (nothing, or how much of what); the returns themselves are their own stock.returned events" },
  "stock.returned": { creates: "stock_move", note: "one eng_stock_move of kind adjust_in that returns issued goods at the original cost of the issue it reverses" },
  "stock.written_down": { creates: "stock_move", note: "one eng_stock_move of kind adjust_out or adjust_in: the two halves of a write-down (the stock out at its carrying value and back in at the lower one). The second says by how much, why and on what evidence" },
  "delivery.arrived": { creates: null, note: "a delivery against an order (deliveries.ts): what came on each line, how much was damaged or wrong and what happened to it, the notes and the photos; the goods receipt and the stock movements are created by their own events beside it" },
  "job.signed_off": { creates: null, note: "the customer said on the page behind their link that they are happy with the finished work (sign-off.ts): their word, which changes no figure" },
  "job.signoff_problem": { creates: null, note: "the customer said there that something is not right; the snag it asks for is held and approved on its own" },
  "job.show_said": { creates: null, note: "whether the photos of a finished job may be shown to others: said by the customer on their page, or by a member who asked them" },
  "job.post_asked": { creates: null, note: "somebody asked for a quote on the page behind a post of finished work: which post, and the lead that waits for approval; never their name or number" },
  "job.shown": { creates: null, note: "a post of a finished job was handed to the phone's share screen: where, and which photos" },
  "job.photo_added": { creates: null, note: "a photo kept with a job: before, during or after the work (job-photos.ts); it changes no figure" },
  "job.photo_removed": { creates: null, note: "a photo taken off a job; the file itself stays kept" },
  "material.local": { creates: null, note: "a person chose to get something a quotation needs from a shop close by, or took that back (local-choice.ts): a plan, which moves nothing" },
  "delivery.photo_added": { creates: null, note: "a photo kept with a delivery after it was recorded: the signed note, or damage found later (delivery-photos.ts); it changes no figure" },
  "paper.page_added": { creates: null, note: "a page photographed after its paper was approved: kept with the paper, it changes no figure (papers.ts)" },
  "paper.recorded": { creates: null, note: "a photographed paper was approved (papers.ts): what it is, who it is from, its photos, and the document, order or job it belongs to; the expense, bill, delivery, supplier and job link are created by their own events beside it" },
  "proposal.edited": { creates: null, note: "a waiting action was corrected on its approval card before anyone approved it (held-edit.ts): which fields, what stood there and what stands there now; it approves nothing" },
  "operation.executed": { creates: null, note: "the record that an approved proposal executed; it creates no fact" },
};
const FACT_TABLE: Record<FactKind, string> = { party: "eng_party", document: "eng_document", movement: "eng_money_movement", allocation: "eng_allocation", reversal: "eng_reversal", item: "eng_item", location: "eng_location", stock_move: "eng_stock_move", job: "eng_job", job_link: "eng_job_link", lead: "eng_lead", case: "eng_case", asset: "eng_asset", timeoff: "eng_timeoff" };

import { orderLineItems, receiptLineSource } from "./purchasing";
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sortedRoles = (v: unknown): string[] | null => (Array.isArray(v) && v.every((r) => typeof r === "string") ? [...(v as string[])].sort() : null);

export async function verifyIntegrity(env: Env): Promise<{ ok: boolean; problems: IntegrityProblem[]; warnings: IntegrityWarning[] }> {
  const problems: IntegrityProblem[] = [];
  const warnings: IntegrityWarning[] = [];

  // every relationship points at something that exists
  try {
    const orphans = await many<Record<string, unknown>>(env, "PRAGMA foreign_key_check");
    for (const o of orphans.filter((r) => String(r.table ?? "").startsWith("eng_"))) problems.push({ code: "orphan", detail: `${o.table} row ${o.rowid} points at a missing ${o.parent}` });
  } catch { /* a database that cannot answer the pragma is not reported as broken */ }

  // ---- the events: each is parsed once; an unmodelled type is a warning, a payload that is not a JSON object is a violation -------------------------------------------------------------------------------------
  const events = new Map<number, { type: string; payload: Record<string, unknown> | null }>();
  for (const e of await many<{ id: number; type: string; payload_json: string | null }>(env, "SELECT id, type, payload_json FROM eng_event ORDER BY id")) {
    let payload: Record<string, unknown> | null = null;
    try { const v = JSON.parse(e.payload_json ?? ""); if (v && typeof v === "object" && !Array.isArray(v)) payload = v as Record<string, unknown>; } catch { /* malformed: reported next */ }
    if (payload === null) problems.push({ code: "event_payload_malformed", detail: `event ${e.id} (${e.type}) has a payload that is not a JSON object` });
    if (!(e.type in EVENT_MODEL)) warnings.push({ code: "event_type_not_modelled", detail: `event ${e.id} has type ${e.type}, which the integrity model does not know` });
    events.set(e.id, { type: e.type, payload });
  }

  // ---- event to fact: a modelled fact-creating event needs EXACTLY ONE fact row ----------------------------------------------------------------------------------------------------------------------------------------
  const counts = new Map<FactKind, Map<number, number>>();
  for (const kind of Object.keys(FACT_TABLE) as FactKind[]) {
    const m = new Map<number, number>();
    for (const r of await many<{ e: number; n: number }>(env, `SELECT event_id AS e, COUNT(*) AS n FROM ${FACT_TABLE[kind]} GROUP BY event_id`)) m.set(Number(r.e), Number(r.n));
    counts.set(kind, m);
  }
  for (const [id, ev] of events) {
    const model = EVENT_MODEL[ev.type];
    if (!model || model.creates === null) continue;
    const n = counts.get(model.creates)?.get(id) ?? 0;
    if (n === 0) problems.push({ code: "event_without_fact", detail: `event ${id} (${ev.type}) has no ${FACT_TABLE[model.creates]} row: the fact was deleted or never written` });
    else if (n > 1) problems.push({ code: "event_multiple_facts", detail: `event ${id} (${ev.type}) has ${n} ${FACT_TABLE[model.creates]} rows, expected exactly one` });
  }
  // fact to event: the event must exist and be the kind that creates this kind of fact
  const wrongEvent = (kind: string, id: number, eventId: number, expected: string[]) => {
    const ev = events.get(eventId);
    if (!ev) { problems.push({ code: "fact_wrong_event", detail: `${kind} ${id} points at event ${eventId}, which does not exist` }); return null; }
    if (!expected.includes(ev.type)) { problems.push({ code: "fact_wrong_event", detail: `${kind} ${id} points at event ${eventId} of type ${ev.type}, expected ${expected.join(" or ")}` }); return null; }
    return ev;
  };

  // parties and their roles
  const parties = await many<{ id: number; kind: string; name: string; event_id: number }>(env, "SELECT id, kind, name, event_id FROM eng_party");
  const roleRows = await many<{ party_id: number; role: string; event_id: number }>(env, "SELECT party_id, role, event_id FROM eng_party_role");
  for (const p of parties) {
    const ev = wrongEvent("party", p.id, p.event_id, ["party.created"]);
    if (!ev) continue;
    const s = ev.payload;
    if (!s || !same([s.kind, s.name], [p.kind, p.name])) problems.push({ code: "fact_changed", detail: `party ${p.id} no longer matches what was recorded` });
    const recorded = sortedRoles(s?.roles), actual = roleRows.filter((r) => r.party_id === p.id && r.event_id === p.event_id).map((r) => r.role).sort();
    if (recorded === null || !same(recorded, actual)) problems.push({ code: "fact_changed", detail: `party ${p.id}'s roles no longer match what was recorded` });
  }
  for (const r of roleRows) {
    wrongEvent("party role", r.party_id, r.event_id, ["party.created"]);
    if (!parties.some((p) => p.id === r.party_id && p.event_id === r.event_id)) problems.push({ code: "fact_wrong_event", detail: `role ${r.role} of party ${r.party_id} is not carried by the event that created that party` });
  }

  // payments
  const movements = await many<{ id: number; direction: string; party_id: number; amount_minor: number; currency: string; occurred_on: string; method: string | null; event_id: number }>(env,
    "SELECT id, direction, party_id, amount_minor, currency, occurred_on, method, event_id FROM eng_money_movement");
  for (const m of movements) {
    const ev = wrongEvent("payment", m.id, m.event_id, [m.direction === "in" ? "payment.recorded" : "payment.made"]);
    if (!ev) continue;
    const s = ev.payload;
    if (!s || !same([s.direction, s.partyId, s.amountMinor, s.currency, s.occurredOn, s.method ?? null], [m.direction, m.party_id, m.amount_minor, m.currency, m.occurred_on, m.method])) problems.push({ code: "fact_changed", detail: `payment ${m.id} no longer matches what was recorded` });
  }

  // allocations
  const allocations = await many<{ id: number; movement_id: number; document_id: number; amount_minor: number; event_id: number }>(env, "SELECT id, movement_id, document_id, amount_minor, event_id FROM eng_allocation");
  for (const a of allocations) {
    const ev = wrongEvent("allocation", a.id, a.event_id, ["payment.allocated"]);
    if (!ev) continue;
    const s = ev.payload;
    if (!s || !same([s.movementId, s.documentId, s.amountMinor], [a.movement_id, a.document_id, a.amount_minor])) problems.push({ code: "fact_changed", detail: `allocation ${a.id} no longer matches what was recorded` });
  }

  // documents, with their lines
  const documents = await many<{ id: number; kind: string; direction: string; party_id: number; currency: string; reference: string | null; issued_on: string; event_id: number }>(env,
    "SELECT id, kind, direction, party_id, currency, reference, issued_on, event_id FROM eng_document");
  for (const d of documents) {
    const lines = await many<{ description: string; quantity_milli: number; unit: string | null; unit_price_minor: number; tax_bp: number }>(env, "SELECT description, quantity_milli, unit, unit_price_minor, tax_bp FROM eng_document_line WHERE document_id = ? ORDER BY line_no", d.id);
    const ev = wrongEvent("document", d.id, d.event_id, ["document.issued"]);
    if (!ev) continue;
    const s = ev.payload;
    const asRecorded = lines.map((l) => ({ description: l.description, quantityMilli: l.quantity_milli, unit: l.unit, unitPriceMinor: l.unit_price_minor, taxBp: l.tax_bp }));
    let totals: unknown = null;
    try { totals = sumTotals(asRecorded); } catch { /* a line that cannot be totalled is reported below as changed */ }
    if (!s || !same([s.kind, s.direction, s.partyId, s.currency, s.issuedOn, s.reference ?? null, s.lines, s.totals], [d.kind, d.direction, d.party_id, d.currency, d.issued_on, d.reference ?? null, asRecorded, totals])) problems.push({ code: "fact_changed", detail: `document ${d.id} or its lines no longer match what was issued` });
  }

  // reversals: each row must be the kind its event says, and say what its event says
  const reversals = await many<{ id: number; movement_id: number | null; allocation_id: number | null; document_id: number | null; reason: string; replaced_by_movement_id: number | null; event_id: number }>(env,
    "SELECT id, movement_id, allocation_id, document_id, reason, replaced_by_movement_id, event_id FROM eng_reversal");
  for (const r of reversals) {
    const kindOf = r.movement_id !== null ? "payment.reversed" : r.allocation_id !== null ? "payment.allocation_reversed" : "document.reversed";
    const ev = wrongEvent("reversal", r.id, r.event_id, [kindOf]);
    if (!ev) continue;
    const s = ev.payload;
    const matches = !!s && s.reason === r.reason && (kindOf === "payment.reversed" ? s.movementId === r.movement_id && (s.replacedByMovementId ?? null) === (r.replaced_by_movement_id ?? null) : kindOf === "payment.allocation_reversed" ? s.allocationId === r.allocation_id : s.documentId === r.document_id);
    if (!matches) problems.push({ code: "reversal_mismatch", detail: `reversal ${r.id} (${kindOf}) no longer says what its event recorded` });
  }

  // ---- conservation: nothing is over-allocated, and nothing is allocated to something reversed -----------------------------------------------------------------------------------------------------------------------------
  for (const m of await many<{ id: number; amount_minor: number; used: number }>(env,
    `SELECT m.id, m.amount_minor, COALESCE((SELECT SUM(a.amount_minor) FROM eng_allocation a WHERE a.movement_id = m.id AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.allocation_id = a.id)), 0) AS used
       FROM eng_money_movement m WHERE NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.movement_id = m.id)`)) {
    if (Number(m.used) > m.amount_minor) problems.push({ code: "over_allocated", detail: `payment ${m.id} has ${m.used} allocated of ${m.amount_minor}` });
  }
  for (const d of documents) {
    const row = await many<{ n: number; reversed: number }>(env,
      `SELECT COALESCE(SUM(a.amount_minor), 0) AS n, (SELECT COUNT(*) FROM eng_reversal r WHERE r.document_id = ?) AS reversed FROM eng_allocation a WHERE a.document_id = ?
         AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.allocation_id = a.id) AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.movement_id = a.movement_id)`, d.id, d.id);
    const lines = await many<{ quantity_milli: number; unit_price_minor: number; tax_bp: number }>(env, "SELECT quantity_milli, unit_price_minor, tax_bp FROM eng_document_line WHERE document_id = ?", d.id);
    let gross = 0;
    try { gross = sumTotals(lines.map((l) => ({ quantityMilli: l.quantity_milli, unitPriceMinor: l.unit_price_minor, taxBp: l.tax_bp }))).grossMinor; } catch { continue; }
    if (Number(row[0]?.reversed ?? 0) === 0 && Number(row[0]?.n ?? 0) > gross) problems.push({ code: "over_allocated", detail: `document ${d.id} has ${row[0]?.n} allocated against a total of ${gross}` });
  }
  for (const a of await many<{ id: number }>(env,
    `SELECT a.id FROM eng_allocation a WHERE NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.allocation_id = a.id)
       AND (EXISTS (SELECT 1 FROM eng_reversal r WHERE r.movement_id = a.movement_id) OR EXISTS (SELECT 1 FROM eng_reversal r WHERE r.document_id = a.document_id))`)) {
    problems.push({ code: "allocation_on_reversed", detail: `allocation ${a.id} is still counted although its payment or document was reversed` });
  }

  // ---- numbering: each kind runs 1..n with no hole, and every document has its number -----------------------------------------------------------------------------------------------------------------------------------
  for (const k of await many<{ kind: string; n: number; lo: number; hi: number }>(env, "SELECT kind, COUNT(*) AS n, MIN(number) AS lo, MAX(number) AS hi FROM eng_document_number GROUP BY kind")) {
    if (k.lo !== 1 || k.hi !== k.n) problems.push({ code: "number_gap", detail: `${k.kind} numbers run ${k.lo} to ${k.hi} but there are ${k.n}` });
  }
  const unnumbered = await many<{ id: number }>(env, "SELECT d.id FROM eng_document d WHERE NOT EXISTS (SELECT 1 FROM eng_document_number n WHERE n.document_id = d.id)");
  for (const u of unnumbered) problems.push({ code: "number_gap", detail: `document ${u.id} has no number` });

  // revisions: a party.revised event creates no fact, but it must point at a party that exists
  const known = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_party")).map((p) => p.id));
  for (const e of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'party.revised'")) {
    let pid: unknown = null;
    try { pid = JSON.parse(e.payload_json)?.partyId; } catch { /* a malformed payload is reported by the payload check */ }
    if (typeof pid !== "number" || !known.has(pid)) problems.push({ code: "orphan", detail: `event ${e.id} revises party ${String(pid)}, which does not exist` });
  }

  // quotations: a revision or acceptance must point at quotation documents that exist, and a quotation may be replaced only once (no forked chain)
  const quoteIds = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_document WHERE kind = 'quotation'")).map((d) => d.id));
  const replaced = new Map<number, number>();
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('quotation.revised', 'quotation.accepted', 'quotation.chosen') ORDER BY id")) {
    let p: { documentId?: unknown; supersedes?: unknown } = {};
    try { p = JSON.parse(e.payload_json) ?? {}; } catch { /* a malformed payload is reported by the payload check */ }
    const refs = e.type === "quotation.revised" ? [p.documentId, p.supersedes] : [p.documentId];
    for (const ref of refs) if (typeof ref !== "number" || !quoteIds.has(ref)) problems.push({ code: "orphan", detail: `event ${e.id} (${e.type}) points at quotation ${String(ref)}, which does not exist` });
    if (e.type === "quotation.revised" && typeof p.supersedes === "number") {
      if (replaced.has(p.supersedes)) problems.push({ code: "orphan", detail: `quotation ${p.supersedes} is replaced more than once (events ${replaced.get(p.supersedes)} and ${e.id}): a forked chain` });
      else replaced.set(p.supersedes, e.id);
    }
  }

  // credit notes: the event must point at a credit_note document, an existing invoice and an existing movement, and what was applied plus what stays unapplied must equal the credit note's total and the movement
  const creditDocs = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_document WHERE kind = 'credit_note'")).map((d) => d.id));
  const allDocs = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_document")).map((d) => d.id));
  const creditMovements = new Map((await many<{ id: number; amount_minor: number }>(env, "SELECT id, amount_minor FROM eng_money_movement")).map((m) => [m.id, m.amount_minor]));
  for (const e of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'credit_note.issued' ORDER BY id")) {
    let p: { documentId?: unknown; invoiceId?: unknown; movementId?: unknown; appliedMinor?: unknown; unappliedMinor?: unknown } = {};
    try { p = JSON.parse(e.payload_json) ?? {}; } catch { /* a malformed payload is reported by the payload check */ }
    let ok = true;
    if (typeof p.documentId !== "number" || !creditDocs.has(p.documentId)) { problems.push({ code: "orphan", detail: `event ${e.id} (credit_note.issued) points at credit note ${String(p.documentId)}, which does not exist` }); ok = false; }
    if (typeof p.invoiceId !== "number" || !allDocs.has(p.invoiceId)) { problems.push({ code: "orphan", detail: `event ${e.id} (credit_note.issued) credits invoice ${String(p.invoiceId)}, which does not exist` }); ok = false; }
    if (typeof p.movementId !== "number" || !creditMovements.has(p.movementId)) { problems.push({ code: "orphan", detail: `event ${e.id} (credit_note.issued) points at movement ${String(p.movementId)}, which does not exist` }); ok = false; }
    if (ok) {
      const gross = (await docTotals(env, p.documentId as number)).grossMinor;
      if (Number(p.appliedMinor) + Number(p.unappliedMinor) !== gross || creditMovements.get(p.movementId as number) !== gross) problems.push({ code: "orphan", detail: `credit note ${p.documentId}: the applied and unapplied amounts do not add up to its total ${gross} and its movement` });
    }
  }

  // the tax lock only moves forward
  let lockSeen: string | null = null;
  for (const e of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'tax_lock.set' ORDER BY id")) {
    let d: unknown = null;
    try { d = JSON.parse(e.payload_json)?.lockDate; } catch { /* a malformed payload is reported by the payload check */ }
    if (typeof d !== "string") { problems.push({ code: "orphan", detail: `event ${e.id} (tax_lock.set) has no lock date` }); continue; }
    if (lockSeen !== null && d <= lockSeen) problems.push({ code: "orphan", detail: `event ${e.id}: the tax lock moved from ${lockSeen} to ${d}, which is not forward (a lock only moves forward)` });
    else lockSeen = d;
  }

  // credit applications, refunds and voids, and debit notes: references must exist, and a credit note's credit can never be spent more than once
  const spent = new Map<number, number>();
  const allocs = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_allocation")).map((a) => a.id));
  const reversed = new Set((await many<{ document_id: number | null }>(env, "SELECT document_id FROM eng_reversal WHERE document_id IS NOT NULL")).map((r) => Number(r.document_id)));
  const reversedAllocs = new Set((await many<{ allocation_id: number | null }>(env, "SELECT allocation_id FROM eng_reversal WHERE allocation_id IS NOT NULL")).map((r) => Number(r.allocation_id)));
  const reversedMovs = new Set((await many<{ movement_id: number | null }>(env, "SELECT movement_id FROM eng_reversal WHERE movement_id IS NOT NULL")).map((r) => Number(r.movement_id)));
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('credit.allocated', 'credit.refunded', 'credit_note.voided', 'debit_note.issued') ORDER BY id")) {
    let p: Record<string, unknown> = {};
    try { p = JSON.parse(e.payload_json) ?? {}; } catch { /* a malformed payload is reported by the payload check */ }
    const missing = (what: string, v: unknown) => problems.push({ code: "orphan", detail: `event ${e.id} (${e.type}) points at ${what} ${String(v)}, which does not exist` });
    if (e.type === "debit_note.issued") {
      if (typeof p.documentId !== "number" || !allDocs.has(p.documentId)) missing("debit note", p.documentId);
      if (typeof p.invoiceId !== "number" || !allDocs.has(p.invoiceId)) missing("invoice", p.invoiceId);
      continue;
    }
    const cnKey = e.type === "credit_note.voided" ? p.documentId : p.creditNoteId;
    if (typeof cnKey !== "number" || !creditDocs.has(cnKey)) { missing("credit note", cnKey); continue; }
    if (e.type === "credit.allocated") {
      if (typeof p.invoiceId !== "number" || !allDocs.has(p.invoiceId)) missing("invoice", p.invoiceId);
      if (typeof p.allocationId !== "number" || !allocs.has(p.allocationId)) missing("allocation", p.allocationId);
      if (!reversedAllocs.has(Number(p.allocationId))) spent.set(cnKey, (spent.get(cnKey) ?? 0) + (Number(p.amountMinor) || 0));
    } else if (e.type === "credit.refunded") {
      if (typeof p.refundMovementId !== "number" || !creditMovements.has(p.refundMovementId)) missing("refund movement", p.refundMovementId);
      if (!reversedMovs.has(Number(p.refundMovementId))) spent.set(cnKey, (spent.get(cnKey) ?? 0) + (Number(p.amountMinor) || 0));
    } else if (!reversed.has(cnKey)) problems.push({ code: "orphan", detail: `event ${e.id} (credit_note.voided): credit note ${cnKey} is not reversed` });
  }
  for (const [cnId, amount] of spent) { const g = (await docTotals(env, cnId)).grossMinor; if (amount > g) problems.push({ code: "orphan", detail: `credit note ${cnId}: applications and refunds together (${amount}) spend more than the credit note's total ${g}` }); }

  // payments (overpayments): an allocation or refund must point at a payment, invoice, allocation or refund movement that exists, and together they can never spend more than the payment, counting only what is still in force
  const payAlloc = new Map<number, number>();
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('overpayment.allocated', 'overpayment.refunded') ORDER BY id")) {
    let p: Record<string, unknown> = {};
    try { p = JSON.parse(e.payload_json) ?? {}; } catch { /* a malformed payload is reported by the payload check */ }
    const gone = (what: string, v: unknown) => problems.push({ code: "orphan", detail: `event ${e.id} (${e.type}) points at ${what} ${String(v)}, which does not exist` });
    if (typeof p.movementId !== "number" || !creditMovements.has(p.movementId)) { gone("payment", p.movementId); continue; }
    if (e.type === "overpayment.allocated") {
      if (typeof p.invoiceId !== "number" || !allDocs.has(p.invoiceId)) gone("invoice", p.invoiceId);
      if (typeof p.allocationId !== "number" || !allocs.has(p.allocationId)) gone("allocation", p.allocationId);
      if (!reversedAllocs.has(Number(p.allocationId))) payAlloc.set(p.movementId, (payAlloc.get(p.movementId) ?? 0) + (Number(p.amountMinor) || 0));
    } else {
      if (typeof p.refundMovementId !== "number" || !creditMovements.has(p.refundMovementId)) gone("refund movement", p.refundMovementId);
      if (!reversedMovs.has(Number(p.refundMovementId))) payAlloc.set(p.movementId, (payAlloc.get(p.movementId) ?? 0) + (Number(p.amountMinor) || 0));
    }
  }
  for (const [mvId, amount] of payAlloc) { const total = creditMovements.get(mvId) ?? 0; if (amount > total) problems.push({ code: "orphan", detail: `payment ${mvId}: allocations and refunds together (${amount}) spend more than the payment's ${total}` }); }

  // expenses: an expense must point at an expense document, an existing supplier and a money-out movement that is exactly what was paid; a void must point at an expense that really was reversed
  const expenseDocs = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_document WHERE kind = 'expense'")).map((d) => d.id));
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('expense.recorded', 'expense.voided') ORDER BY id")) {
    let p: Record<string, unknown> = {};
    try { p = JSON.parse(e.payload_json) ?? {}; } catch { /* a malformed payload is reported by the payload check */ }
    if (typeof p.documentId !== "number" || !expenseDocs.has(p.documentId)) { problems.push({ code: "orphan", detail: `event ${e.id} (${e.type}) points at expense ${String(p.documentId)}, which does not exist` }); continue; }
    if (e.type === "expense.recorded") {
      if (typeof p.supplierId !== "number" || !known.has(p.supplierId)) problems.push({ code: "orphan", detail: `event ${e.id} (expense.recorded) points at supplier ${String(p.supplierId)}, which does not exist` });
      if (typeof p.movementId !== "number" || !creditMovements.has(p.movementId)) problems.push({ code: "orphan", detail: `event ${e.id} (expense.recorded) points at movement ${String(p.movementId)}, which does not exist` });
      else if (creditMovements.get(p.movementId) !== Number(p.amountPaidMinor)) problems.push({ code: "orphan", detail: `expense ${p.documentId}: the amount paid (${String(p.amountPaidMinor)}) does not match its money-out movement (${creditMovements.get(p.movementId)})` });
    } else if (!reversed.has(p.documentId)) problems.push({ code: "orphan", detail: `event ${e.id} (expense.voided): expense ${p.documentId} is not reversed` });
  }

  // purchasing: a receipt or cancellation must point at a purchase order that exists, receipts can never add up to more than a line ordered, nothing is received after a cancellation, and an order is cancelled once
  const orderDocs = new Map((await many<{ id: number; party_id: number }>(env, "SELECT id, party_id FROM eng_document WHERE kind = 'purchase_order'")).map((d) => [d.id, d.party_id]));
  const receiptDocs = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_document WHERE kind = 'goods_receipt'")).map((d) => d.id));
  const orderedQty = new Map<string, number>();
  for (const l of await many<{ document_id: number; line_no: number; quantity_milli: number }>(env, "SELECT document_id, line_no, quantity_milli FROM eng_document_line")) if (orderDocs.has(l.document_id)) orderedQty.set(`${l.document_id}:${l.line_no}`, l.quantity_milli);
  const gotQty = new Map<string, number>(); const cancelledAt = new Map<number, number>();
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('goods.received', 'purchase_order.cancelled') ORDER BY id")) {
    let p: Record<string, unknown> = {};
    try { p = JSON.parse(e.payload_json) ?? {}; } catch { /* a malformed payload is reported by the payload check */ }
    const orderKey = e.type === "goods.received" ? p.orderId : p.documentId;
    if (typeof orderKey !== "number" || !orderDocs.has(orderKey)) { problems.push({ code: "orphan", detail: `event ${e.id} (${e.type}) points at purchase order ${String(orderKey)}, which does not exist` }); continue; }
    if (e.type === "purchase_order.cancelled") {
      if (cancelledAt.has(orderKey)) problems.push({ code: "orphan", detail: `purchase order ${orderKey} is cancelled more than once (events ${cancelledAt.get(orderKey)} and ${e.id})` });
      else cancelledAt.set(orderKey, e.id);
      continue;
    }
    if (typeof p.documentId !== "number" || !receiptDocs.has(p.documentId)) { problems.push({ code: "orphan", detail: `event ${e.id} (goods.received) points at receipt ${String(p.documentId)}, which does not exist` }); continue; }
    if (cancelledAt.has(orderKey)) problems.push({ code: "orphan", detail: `goods were received on purchase order ${orderKey} after it was cancelled (event ${e.id})` });
    for (const l of Array.isArray(p.lines) ? (p.lines as Array<{ lineNo?: number; quantityMilli?: number }>) : []) {
      const k = `${orderKey}:${l.lineNo}`;
      gotQty.set(k, (gotQty.get(k) ?? 0) + (Number(l.quantityMilli) || 0));
      if ((gotQty.get(k) ?? 0) > (orderedQty.get(k) ?? 0)) problems.push({ code: "orphan", detail: `purchase order ${orderKey} line ${l.lineNo}: receipts add up to more than was ordered (${gotQty.get(k)} against ${orderedQty.get(k) ?? 0})` });
    }
  }

  // supplier bills and payments: a bill event must point at a supplier_invoice document, a supplier and (if any) an order that exist; a void at a bill that exists and is reversed; a supplier payment at a movement that exists and whose allocations add up to it
  const billDocs = new Set((await many<{ id: number }>(env, "SELECT id FROM eng_document WHERE kind = 'supplier_invoice'")).map((d) => d.id));
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('supplier_invoice.recorded', 'supplier_invoice.voided', 'supplier_payment.recorded') ORDER BY id")) {
    let p: Record<string, unknown> = {};
    try { p = JSON.parse(e.payload_json) ?? {}; } catch { /* a malformed payload is reported by the payload check */ }
    const gone = (what: string, v: unknown) => problems.push({ code: "orphan", detail: `event ${e.id} (${e.type}) points at ${what} ${String(v)}, which does not exist` });
    if (e.type === "supplier_payment.recorded") {
      if (typeof p.movementId !== "number" || !creditMovements.has(p.movementId)) { gone("money movement", p.movementId); continue; }
      let sum = 0;
      for (const a of Array.isArray(p.allocations) ? (p.allocations as Array<{ billId?: unknown; amountMinor?: unknown }>) : []) { if (typeof a.billId !== "number" || !billDocs.has(a.billId)) gone("bill", a.billId); sum += Number(a.amountMinor) || 0; }
      if (sum !== creditMovements.get(p.movementId)) problems.push({ code: "orphan", detail: `event ${e.id} (supplier_payment.recorded): its allocations (${sum}) do not add up to the money-out movement (${creditMovements.get(p.movementId)})` });
      continue;
    }
    if (typeof p.documentId !== "number" || !billDocs.has(p.documentId)) { gone("bill", p.documentId); continue; }
    if (e.type === "supplier_invoice.recorded") {
      if (typeof p.supplierId !== "number" || !known.has(p.supplierId)) gone("supplier", p.supplierId);
      if (p.orderId !== undefined && (typeof p.orderId !== "number" || !orderDocs.has(p.orderId))) gone("purchase order", p.orderId);
    } else if (!reversed.has(p.documentId)) problems.push({ code: "orphan", detail: `event ${e.id} (supplier_invoice.voided): bill ${p.documentId} is not reversed` });
  }

  // stock: every item, location and movement carries an event of the right kind that says what the row says; and the invariants of the ledger (docs/decisions/inventory.md section 5)
  const stockEventFor: Record<string, string[]> = { receive: ["stock.received"], issue: ["stock.issued"], transfer_out: ["stock.transferred_out"], transfer_in: ["stock.transferred_in"], adjust_in: ["stock.adjusted", "stock.returned", "stock.written_down", "stock.relotted_in"], adjust_out: ["stock.adjusted", "stock.written_down", "stock.relotted_out"], reversal_in: ["stock.move_reversed"], reversal_out: ["stock.move_reversed"] };
  for (const it of await many<{ id: number; sku: string; name: string; unit: string; event_id: number }>(env, "SELECT id, sku, name, unit, event_id FROM eng_item")) {
    const ev = wrongEvent("item", it.id, it.event_id, ["item.created"]);
    if (ev && (!ev.payload || !same([ev.payload.sku, ev.payload.name, ev.payload.unit], [it.sku, it.name, it.unit]))) problems.push({ code: "fact_changed", detail: `item ${it.id} no longer matches what was recorded` });
  }
  for (const l of await many<{ id: number; name: string; kind: string; event_id: number }>(env, "SELECT id, name, kind, event_id FROM eng_location")) {
    const ev = wrongEvent("location", l.id, l.event_id, ["location.created"]);
    if (ev && (!ev.payload || !same([ev.payload.name, ev.payload.kind], [l.name, l.kind]))) problems.push({ code: "fact_changed", detail: `location ${l.id} no longer matches what was recorded` });
  }
  for (const k of await many<{ id: number; party_id: number; event_id: number }>(env, "SELECT id, party_id, event_id FROM eng_timeoff")) {
    const ev = wrongEvent("timeoff", k.id, k.event_id, ["timeoff.recorded"]);
    if (ev && (!ev.payload || ev.payload.partyId !== k.party_id)) problems.push({ code: "fact_changed", detail: `time off ${k.id} no longer matches what was recorded` });
  }
  for (const k of await many<{ id: number; party_id: number; event_id: number }>(env, "SELECT id, party_id, event_id FROM eng_case")) {
    const ev = wrongEvent("case", k.id, k.event_id, ["case.opened"]);
    if (ev && (!ev.payload || ev.payload.partyId !== k.party_id)) problems.push({ code: "fact_changed", detail: `case ${k.id} no longer matches what was recorded` });
  }
  for (const j of await many<{ id: number; party_id: number; event_id: number }>(env, "SELECT id, party_id, event_id FROM eng_job")) {
    const ev = wrongEvent("job", j.id, j.event_id, ["job.created"]);
    if (ev && (!ev.payload || ev.payload.partyId !== j.party_id)) problems.push({ code: "fact_changed", detail: `job ${j.id} no longer matches what was recorded` });
  }
  for (const l of await many<{ id: number; job_id: number; document_id: number; event_id: number }>(env, "SELECT id, job_id, document_id, event_id FROM eng_job_link")) {
    const ev = wrongEvent("job link", l.id, l.event_id, ["job.linked"]);
    if (ev && (!ev.payload || !same([ev.payload.jobId, ev.payload.documentId], [l.job_id, l.document_id]))) problems.push({ code: "fact_changed", detail: `job link ${l.id} no longer matches what was recorded` });
  }
  const moves = await many<{ id: number; item_id: number; location_id: number; kind: string; quantity_milli: number; value_minor: number; occurred_on: string; source_document_id: number | null; source_line_no: number | null; pair_id: number | null; reverses_move_id: number | null; event_id: number }>(env, "SELECT id, item_id, location_id, kind, quantity_milli, value_minor, occurred_on, source_document_id, source_line_no, pair_id, reverses_move_id, event_id FROM eng_stock_move ORDER BY id");
  const byId = new Map(moves.map((m) => [m.id, m]));
  const inKinds = new Set(["receive", "transfer_in", "adjust_in", "reversal_in"]);
  const runningQty = new Map<string, number>(), itemQty = new Map<number, number>(), itemVal = new Map<number, number>();
  // a receipt line in rolls is counted in rolls: the movement holds the metres, its event holds what was entered
  const enteredOf = new Map((await many<{ id: number; q: number }>(env, "SELECT id, json_extract(payload_json, '$.entered.quantityMilli') AS q FROM eng_event WHERE type = 'stock.received' AND json_valid(payload_json) AND json_extract(payload_json, '$.entered.quantityMilli') IS NOT NULL")).map((e) => [e.id, Number(e.q)]));
  const inLineUnit = (m: { event_id: number; quantity_milli: number }): number => enteredOf.get(m.event_id) ?? m.quantity_milli;
  const stockedFromLine = new Map<string, number>(); const transferIn = new Map<number, number>();
  for (const m of moves) {
    const ev = wrongEvent("stock movement", m.id, m.event_id, stockEventFor[m.kind] ?? []);
    if (ev && (!ev.payload || !same([ev.payload.itemId, ev.payload.locationId, ev.payload.quantityMilli, ev.payload.valueMinor, ev.payload.occurredOn], [m.item_id, m.location_id, m.quantity_milli, m.value_minor, m.occurred_on]))) problems.push({ code: "fact_changed", detail: `stock movement ${m.id} no longer matches what was recorded` });
    const sign = inKinds.has(m.kind) ? 1 : -1, key = `${m.item_id}:${m.location_id}`;
    const q = (runningQty.get(key) ?? 0) + sign * m.quantity_milli; runningQty.set(key, q);
    if (q < 0) problems.push({ code: "stock_invariant", detail: `item ${m.item_id} goes negative (${q} thousandths) at location ${m.location_id} on movement ${m.id}` });
    const tq = (itemQty.get(m.item_id) ?? 0) + sign * m.quantity_milli, tv = (itemVal.get(m.item_id) ?? 0) + sign * m.value_minor; itemQty.set(m.item_id, tq); itemVal.set(m.item_id, tv);
    if (tv < 0) problems.push({ code: "stock_invariant", detail: `item ${m.item_id} has negative value (${tv}) after movement ${m.id}` });
    if (tq === 0 && tv !== 0) problems.push({ code: "stock_invariant", detail: `item ${m.item_id} has no stock but value ${tv} left after movement ${m.id}: value must reach exactly zero with the quantity` });
    if (m.kind === "reversal_in" || m.kind === "reversal_out") {
      const o = m.reverses_move_id === null ? undefined : byId.get(m.reverses_move_id);
      if (!o) problems.push({ code: "reversal_mismatch", detail: `stock movement ${m.id} reverses movement ${String(m.reverses_move_id)}, which does not exist` });
      else if (o.item_id !== m.item_id || o.location_id !== m.location_id || o.quantity_milli !== m.quantity_milli || o.value_minor !== m.value_minor || inKinds.has(o.kind) === inKinds.has(m.kind) || o.kind.startsWith("transfer") || o.kind.startsWith("reversal")) problems.push({ code: "reversal_mismatch", detail: `stock movement ${m.id} does not mirror the movement ${o.id} it reverses` });
    }
    if (m.kind === "transfer_in") {
      const o = m.pair_id === null ? undefined : byId.get(m.pair_id);
      if (!o || o.kind !== "transfer_out" || o.item_id !== m.item_id || o.quantity_milli !== m.quantity_milli || o.location_id === m.location_id) problems.push({ code: "stock_invariant", detail: `transfer movement ${m.id} is not paired with a matching transfer out` });
      else transferIn.set(o.id, (transferIn.get(o.id) ?? 0) + 1);
    }
    if (m.source_document_id !== null && m.source_line_no !== null && (m.kind === "receive" || m.kind === "reversal_out")) { const k = `${m.source_document_id}:${m.source_line_no}`; stockedFromLine.set(k, (stockedFromLine.get(k) ?? 0) + (m.kind === "receive" ? inLineUnit(m) : -inLineUnit(byId.get(m.reverses_move_id ?? 0) ?? m))); }
  }
  for (const m of moves) if (m.kind === "receive" && m.source_document_id !== null && m.source_line_no !== null) { const src = await receiptLineSource(env, m.source_document_id, m.source_line_no); if (src && src.itemId !== null && src.itemId !== m.item_id) problems.push({ code: "stock_invariant", detail: `stock movement ${m.id} took goods receipt ${m.source_document_id} line ${m.source_line_no} into stock as item ${m.item_id}, a different item than the order line names (${src.itemId})` }); }
  // the sales link: stock issued against an invoice line that names its item is that item and never more than was invoiced (net of reversals), and goods returned never exceed the issue they reverse
  const issuedLine = new Map<string, number>(); const issueByIdq = new Map<number, number>(); const returnedQ = new Map<number, number>();
  for (const m of moves) {
    if (m.kind === "issue") { issueByIdq.set(m.id, m.quantity_milli); if (m.source_document_id !== null && m.source_line_no !== null) { const k = `${m.source_document_id}:${m.source_line_no}`; issuedLine.set(k, (issuedLine.get(k) ?? 0) + m.quantity_milli); const forItem = (await orderLineItems(env, m.source_document_id)).get(m.source_line_no); if (forItem !== undefined && forItem !== m.item_id) problems.push({ code: "stock_invariant", detail: `stock movement ${m.id} was issued against invoice ${m.source_document_id} line ${m.source_line_no} as item ${m.item_id}, a different item than the line names (${forItem})` }); } }
    if (m.kind === "reversal_in" && m.reverses_move_id !== null) { const o = byId.get(m.reverses_move_id); if (o && o.kind === "issue" && o.source_document_id !== null && o.source_line_no !== null) { const k = `${o.source_document_id}:${o.source_line_no}`; issuedLine.set(k, (issuedLine.get(k) ?? 0) - m.quantity_milli); } }
  }
  for (const [k] of issuedLine) { const [d, l] = k.split(":").map(Number), n = await issuedAgainst(env, d, l);   // in the unit of the line: a line in boxes is not held against square metres
    if ((await orderLineItems(env, d)).has(l)) { const line = (await many<{ quantity_milli: number }>(env, "SELECT quantity_milli FROM eng_document_line WHERE document_id = ? AND line_no = ?", d, l))[0]; if (!line || n > line.quantity_milli) problems.push({ code: "stock_invariant", detail: `invoice ${d} line ${l}: more was issued (${n}) than the invoice line (${line?.quantity_milli ?? 0})` }); } }
  for (const e of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'stock.returned' ORDER BY id")) {
    let p: Record<string, unknown> = {};
    try { p = JSON.parse(e.payload_json) ?? {}; } catch { /* reported elsewhere */ }
    const o = typeof p.returnsMoveId === "number" ? byId.get(p.returnsMoveId) : undefined;
    if (!o || o.kind !== "issue" || o.item_id !== Number(p.itemId)) { problems.push({ code: "stock_invariant", detail: `event ${e.id} (stock.returned) returns movement ${String(p.returnsMoveId)}, which is not an issue of that item` }); continue; }
    returnedQ.set(o.id, (returnedQ.get(o.id) ?? 0) + (Number(p.quantityMilli) || 0));
    if ((returnedQ.get(o.id) ?? 0) > o.quantity_milli) problems.push({ code: "stock_invariant", detail: `issue ${o.id}: more was returned (${returnedQ.get(o.id)}) than was issued (${o.quantity_milli})` });
  }
  // write-downs: the second half names the first, agrees with it on item, place and quantity, comes back lower by exactly the amount written down, and carries a declared reason and a note of the evidence
  const wdEvents = await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'stock.written_down' ORDER BY id");
  const wdById = new Map<number, Record<string, unknown>>(); const outsClaimed = new Map<number, number>();
  for (const e of wdEvents) { try { wdById.set(e.id, JSON.parse(e.payload_json) ?? {}); } catch { wdById.set(e.id, {}); } }
  for (const [id, p] of wdById) {
    if (p.part === "in") {
      const o = typeof p.outEventId === "number" ? wdById.get(p.outEventId) : undefined;
      if (!o || o.part !== "out" || o.itemId !== p.itemId || o.locationId !== p.locationId || o.quantityMilli !== p.quantityMilli) problems.push({ code: "stock_invariant", detail: `write-down event ${id}: its second half does not match the first half it names` });
      else { outsClaimed.set(Number(p.outEventId), (outsClaimed.get(Number(p.outEventId)) ?? 0) + 1); if (Number(o.valueMinor) - Number(p.valueMinor) !== Number(p.amountMinor) || !(Number(p.amountMinor) >= 1)) problems.push({ code: "stock_invariant", detail: `write-down event ${id}: the stock does not come back lower by the amount written down (${String(p.amountMinor)})` }); }
      if (typeof p.reason !== "string" || !["damaged", "obsolete", "slow_moving", "market_decline", "other"].includes(p.reason)) problems.push({ code: "stock_invariant", detail: `write-down event ${id}: the reason ${String(p.reason)} is not a declared one` });
      if (typeof p.evidence !== "string" || p.evidence.trim().length < 10) problems.push({ code: "stock_invariant", detail: `write-down event ${id}: there is no note of the evidence` });
    } else if (p.part !== "out") problems.push({ code: "stock_invariant", detail: `write-down event ${id}: it is neither the first nor the second half of a write-down` });
  }
  // a write-down of an item held in several places is one group: the shares of its second halves add up to the total amount they all state
  const shareSum = new Map<number, { sum: number; totals: Set<number> }>();
  for (const [, p] of wdById) if (p.part === "in" && typeof p.groupEventId === "number") { const g = shareSum.get(p.groupEventId) ?? { sum: 0, totals: new Set<number>() }; g.sum += Number(p.amountMinor) || 0; g.totals.add(Number(p.totalAmountMinor)); shareSum.set(p.groupEventId, g); }
  for (const [head, g] of shareSum) if (g.totals.size !== 1 || ![...g.totals][0] || g.sum !== [...g.totals][0]) problems.push({ code: "stock_invariant", detail: `write-down ${head}: the shares (${g.sum}) do not add up to the amount written down (${[...g.totals].join(" or ")})` });
  for (const [id, p] of wdById) if (p.part === "out" && (outsClaimed.get(id) ?? 0) !== 1) problems.push({ code: "stock_invariant", detail: `write-down event ${id}: its first half has ${outsClaimed.get(id) ?? 0} matching second halves, expected exactly one` });
  for (const m of moves) if (m.kind === "transfer_out" && (transferIn.get(m.id) ?? 0) !== 1) problems.push({ code: "stock_invariant", detail: `transfer out ${m.id} has ${transferIn.get(m.id) ?? 0} matching transfers in, expected exactly one` });
  for (const [k, n] of stockedFromLine) { const [d, l] = k.split(":").map(Number); const line = (await many<{ quantity_milli: number }>(env, "SELECT quantity_milli FROM eng_document_line WHERE document_id = ? AND line_no = ?", d, l))[0]; if (!line || n > line.quantity_milli) problems.push({ code: "stock_invariant", detail: `goods receipt ${d} line ${l}: more was put into stock (${n}) than the line received (${line?.quantity_milli ?? 0})` }); }

  // stock reservations and counts: an issue that draws on a reservation names one that exists for the same item, a reservation is never drawn on or released for more than it held, and a count agrees with the adjustments it made
  const reserved = new Map<number, { itemId: number; q: number }>(); const drawn = new Map<number, number>(), given = new Map<number, number>();
  for (const e of await many<{ id: number; type: string; payload_json: string }>(env, "SELECT id, type, payload_json FROM eng_event WHERE type IN ('stock.reserved', 'stock.released', 'stock.issued', 'stock.counted', 'stock.adjusted') ORDER BY id")) {
    let p: Record<string, unknown> = {};
    try { p = JSON.parse(e.payload_json) ?? {}; } catch { /* a malformed payload is reported by the payload check */ }
    if (e.type === "stock.reserved") reserved.set(e.id, { itemId: Number(p.itemId), q: Number(p.quantityMilli) || 0 });
    else if (e.type === "stock.released") { const id = Number(p.reservationId); if (!reserved.has(id)) problems.push({ code: "stock_invariant", detail: `event ${e.id} (stock.released) releases reservation ${id}, which does not exist` }); given.set(id, (given.get(id) ?? 0) + (Number(p.quantityMilli) || 0)); }
    else if (e.type === "stock.issued") for (const d of drawnBy(p)) {
      const id = d.reservationId, r = reserved.get(id);
      if (!r) problems.push({ code: "stock_invariant", detail: `event ${e.id} (stock.issued) draws on reservation ${id}, which does not exist` });
      else if (r.itemId !== Number(p.itemId)) problems.push({ code: "stock_invariant", detail: `event ${e.id} (stock.issued) draws on reservation ${id}, which is for a different item` });
      drawn.set(id, (drawn.get(id) ?? 0) + d.quantityMilli);
    }
  }
  for (const [id, r] of reserved) if ((drawn.get(id) ?? 0) + (given.get(id) ?? 0) > r.q) problems.push({ code: "stock_invariant", detail: `reservation ${id}: it was drawn on or released for more than it held (${(drawn.get(id) ?? 0) + (given.get(id) ?? 0)} against ${r.q})` });
  for (const c of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'stock.counted' ORDER BY id")) {
    let p: Record<string, unknown> = {};
    try { p = JSON.parse(c.payload_json) ?? {}; } catch { /* reported elsewhere */ }
    const adj = (await eventsAbout(env, "stock.adjusted", "countEventId", c.id)).map((a) => { try { return JSON.parse(a.payload_json) as Record<string, unknown>; } catch { return {}; } });
    for (const l of Array.isArray(p.lines) ? (p.lines as Array<Record<string, unknown>>) : []) {
      const diff = Number(l.differenceMilli) || 0, mine = adj.filter((a) => Number(a.itemId) === Number(l.itemId));
      if (Number(l.countedMilli) - Number(l.bookMilli) !== diff) problems.push({ code: "stock_invariant", detail: `count ${c.id}: item ${String(l.itemId)} counted ${String(l.countedMilli)} against a book of ${String(l.bookMilli)} is not a difference of ${diff}` });
      else if (diff === 0 ? mine.length !== 0 : mine.length !== 1 || Number(mine[0].quantityMilli) !== Math.abs(diff) || mine[0].direction !== (diff > 0 ? "in" : "out")) problems.push({ code: "stock_invariant", detail: `count ${c.id}: item ${String(l.itemId)} differs by ${diff} but the adjustments made for it do not agree` });
    }
  }

  // ---- the general ledger (journal.ts): every entry balances, every contra matches a reversal, every fact recorded after the ledger started has its entry; a fact in another currency is a warning --------------------------------------
  await verifyJournal(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }), (code, detail) => warnings.push({ code: code as IntegrityWarning["code"], detail }));
  await verifyAccounts(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }));
  await verifyTimeOff(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }));
  await verifyAssets(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }));
  await verifyCases(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }));
  await verifyLeads(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }));
  await verifyJobs(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }));
  await verifyBank(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }));
  await verifyMatches(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }));
  await verifyYears(env, (code, detail) => problems.push({ code: code as IntegrityProblem["code"], detail }));
  return { ok: problems.length === 0, problems, warnings };
}
