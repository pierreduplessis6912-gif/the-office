// WHAT THE ASSISTANT MAY BE ASKED, DECLARED AS DATA (docs/BLOCKS.md, block 2). Adding a capability to the conversation means adding ONE entry here: its description for the model, the words it takes (each with a KIND), and for a write how the
// engine's own payload is built from them. There is NO per-capability handler: one generic runner (interpret.ts runSpeech) reads the arguments by kind, resolves names with the engine's own resolvers, works dates out from today, and then goes through
// the same door as every other client (invokeRead, or proposeCapabilityAs: validated by the contract, permission-checked, HELD for a person to approve). Who may use an entry is NOT written here: it is whatever the capability's own contract says.
// A model supplies words only. It can never supply an id, a tax rate, a date or a field the entry does not list: any such call is "not understood" (the generic safety suite, tools/engine-speech-safety.test.js, runs that against EVERY entry).
import type { Env } from "../types";
import type { Member } from "./operations";
import { EXPENSE_CATEGORIES, EXPENSE_METHODS } from "./expenses";
import { STANDARD_RATE_BP } from "./business";
import { yearsView } from "./periods";
import { allOrders, orderProgress } from "./purchasing";
import { invokeRead, type ReadOutcome } from "./operations";
import { createDraft, readyDraftsFor, saveDraft, validateDraft } from "./drafts";
import { addMemory } from "./facts";
import { findReminders } from "./reminders";
import { remindFor } from "./reminder-acts";
import { viewerOf } from "./operations";
import { MEMORY_KINDS } from "./memory";
import { CHANNELS } from "./inbox";
import { allLeads } from "./leads";
import { allCases } from "./cases";
import { allAssets } from "./assets";
import { allProfiles } from "./parties";
import { allJobs } from "./jobs";
import { declareTryIts } from "./tryit";
import { compareQuote, liveScenarios, marginOk, unlinkedLines } from "./quote-scenarios";
import { quoteCost } from "./quote-cost";
import { setScenarioMargin } from "./facts";
import { STORY_SPEECH } from "./story-speech";
import { JOB_SPEECH } from "./job-speech";
import { PATH_SPEECH } from "./path-speech";
import { INSIGHT_SPEECH } from "./insight-speech";
import { SORT_SPEECH } from "./sort-speech";
import { PLACE_SPEECH } from "./place-speech";
import { WEATHER_SPEECH } from "./weather-speech";
import { STOCK_LINE_SPEECH } from "./stock-line-speech";
import { SNAG_SPEECH } from "./snag-speech";
import type { DaysRead } from "./spoken-days";
import { pricesAreFrom, type NewCustomer, type SaidLine } from "./spoken-quote";

/** The kinds of word a model may supply. Each is checked by the runner, never by the model. */
export type Slot =
  | { kind: "text"; param: string; max?: number; optional?: true; inSentence?: true } // plain words, passed on as a parameter; with inSentence, the words must be IN the sentence (a name or a number is never the model's)
  | { kind: "enum"; param: string; values: readonly string[]; optional?: true; said?: true }   // one of a fixed list; with said, the SENTENCE must also say it (how something was paid is never a guess)
  | { kind: "priced" }                                                                // what is quoted: [{what, quantity?, unit?, priceCents?, priceIs?}], held against the sentence (spoken-quote.ts)
  | { kind: "customer"; param: "partyId" | "partyName"; optional?: true; addFirst?: true; orNew?: true }             // a customer, by name: resolved by the engine (ambiguous: asks; none: says so)
  | { kind: "supplier"; optional?: true; addFirst?: true }                                             // a supplier, by name: resolved to supplierId by the engine (ambiguous: asks; none: says so)
  | { kind: "item"; optional?: true }                                                 // a stock item, by name or code: resolved to itemId by the engine (ambiguous: asks; none: says so)
  | { kind: "party"; optional?: true; param?: "partyId" }                                                // a customer OR a supplier, by name (a customer first); resolved to its id
  | { kind: "bool" }                                                                  // the JSON boolean true or false, nothing else
  | { kind: "date"; optional?: true; notBefore?: string; withinDays?: number }       // a printed date as YYYY-MM-DD: a real day, not in the future, at most withinDays back, and not before another word's date
  | { kind: "whole"; min: number; max: number; optional?: true }                      // a whole number in a range
  | { kind: "lines" }                                                                 // a bill's lines read from a photograph: {description, quantity, unit?, unitPriceCents}, at most 30
  | { kind: "account"; optional?: true }                                              // one of the business's bank accounts, by name; nothing or empty means the main account; one it does not have is not guessed
  | { kind: "cents"; optional?: true }                                                // a whole number of cents, at least 1 and at most R10,000,000; a sentence that says minus or negative gives none
  | { kind: "flag"; optional?: true }                                                 // the JSON boolean true
  | { kind: "quantity"; allowZero?: true; optional?: true }                           // a plain number, to at most three decimals, stored as thousandths; a sentence that says minus or negative gives none
  | { kind: "place"; optional?: true; always?: true }                                 // a place (a van, the shed), resolved to locationId; with always, a place NOT named is still worked out (the only place, or where the item is held)
  | { kind: "day"; optional?: true }                                                  // today, tomorrow or a weekday, which the sentence itself must say; a date said any other way is not understood
  | { kind: "days"; optional: true; move?: true; names?: true }                                     // the words about the days of a job; the engine reads the days from the sentence itself (spoken-days.ts); move: the job is there already; names: a day only says which job
  | { kind: "week"; optional?: true }                                                 // this_week, next_week or overdue, worked out from today
  | { kind: "month"; optional?: true }                                                // this_month or last_month, worked out from today into {from, to}
  | { kind: "range"; optional?: true }
  | { kind: "period"; optional?: true }                                               // a stretch of time by its word (story.ts periodOf), worked out from today into {from, to}
  | { kind: "reminders" };                                                            // one or several things the person says they need to do: [{what, about?, onJob?, when?}], at most ten; the words must be the person's own, a name and a day are checked by the engine                                               // a month or a financial year, worked out from the books' own year end

/** What the model that knows the business took a sentence for (understand.ts): the job it points at and the days, beside [said] (the sentence, and the ones it answers) and [talk] (all of the talk). Checked against the rules, never taken as it is. */
export interface Meant { jobId?: number; /** the open jobs that were in its briefing */ among?: number[]; start?: string; days?: number; end?: string; weekends?: boolean; off?: true; /** the quote it points at, and the ones that were in its briefing (path-speech.ts) */ quoteId?: number; quotes?: number[]; /** the business's own words for a time that were said; [said] then holds what they mean as well */ words?: string[]; said: string; talk: string }
export interface BuildContext { env: Env; member: Member; today: string; names: Record<string, string>; said: Record<string, string>; text: string; lines?: BillLine[]; /** the sentence with the ones it answers, and what The Office had asked */ whole: string; answered?: string; priced?: SaidLine[]; newCustomer?: NewCustomer; reminders?: ReminderItem[]; days?: DaysRead; /** the day that says which job, in answer to "which one?" */ pickOn?: string; meant?: Meant; scope?: { kind: string; id: number } }
/** A reminder as the runner worked it out: the person's words, a day the sentence itself said, and the record or page it is about (the page the person is on, unless they named someone else). */
export interface ReminderItem { text: string; dueOn: string | null; dueTime: string | null; about: { kind: "party" | "document" | "job" | "page"; id?: number; key?: string } | null }
export interface BillLine { description: string; quantityMilli: number; unit: string | null; unitPriceMinor: number }
/** A build may answer with what to show instead of a payload (an ambiguous name). */
export const answerWith = (outcome: ReadOutcome) => ({ answerWith: outcome });
/** A payload plus words added to the held answer. */
export const withNote = (payload: unknown, note: string) => ({ payload, note });
/** Something to send to a CUSTOMER, not a thing for the person to do: "send him a reminder", "remind Dube to pay", "a payment reminder". Never "remind me" or "put it on my list". */
export const TO_CUSTOMER = /^(?!.*\b(?:remind|send) (?:me|us|myself)\b)(?!.*\b(?:my list|to-?do|forget)\b).*(?:\bsend\b.{1,60}\breminder\b|\bpayment reminder\b|\bremind\s+\S.*\b(?:pay|payment|paid|owes?|owing|outstanding)\b)/i;
/** A sentence that says something is to be done: only such a sentence makes a reminder, whatever a model chose. (\"should\" is left out on purpose: \"we should quote the lounge in oak\" is an idea to remember.) */
export const REMIND_WORDS = /\b(?:remind|reminder|don'?t forget|do not forget|forget to|need(?:s)? to|have to|got to|gotta|must|to-?do|put .{0,30} on my list|add .{0,30} to my list|note to self)\b/i;
export const JOB_WORD = /\b(?:job|jobs|site|installation)\b/i;
export const REMEMBER_WORDS = /\b(?:remember|make a note|note that|noted|keep in mind|don'?t forget|do not forget)\b/i;
export const ATTENTION_NARROWING = /\b(?:only|just|except|excluding|apart from|other than)\b|\b(?!(?:what|that|there|here|who|it|he|she|let)['\u2019]s\b)[a-z]+['\u2019]s\b|\b(?:jobs?|bills?|invoices?|quotes?|quotations?|stock|customers?|suppliers?)\b/i;
export const ATTENTION_DOING = /\b(?:send|email|e-mail|share|forward|dismiss|snooze|pay|chase|mark|delete|remove|cancel|approve|clear|whatsapp|print|export)\b/i;
export const ATTENTION_NAMED = /\b(?:for|about|from|of|with|on)\s+[A-Z]/;   // a capitalised word after a preposition is a name (case-sensitive on purpose)
const grouped = (minor: number): string => `R${String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${String(minor % 100).padStart(2, "0")}`;
/** A price (with the VAT word) as one line: the first letter capitalised for the person's eyes; the tax worked out by the engine, never the model. */
function oneLine(v: Record<string, string | number | boolean>): { line: { description: string; quantityMilli: number; unit: null; unitPriceMinor: number; taxBp: number } } | { askInstead: { code: string; message: string } } {
  const cents = v.amountCents as number, rate = v.vat === "no_vat" ? 0 : STANDARD_RATE_BP;
  const net = v.vat === "incl_vat" ? Math.round((cents * 10000) / (10000 + rate)) : cents;
  // a price that includes VAT is turned into the price before VAT; if that does not come back to the same amount to the cent, the person is asked for the price before VAT rather than shown one a cent out
  if (v.vat === "incl_vat" && net + Math.round((net * rate) / 10000) !== cents) return askInstead("invalid", "That price including VAT does not split exactly into a price and VAT. Please give the price before VAT.");
  const said = v.description as string;
  return { line: { description: said.charAt(0).toUpperCase() + said.slice(1), quantityMilli: 1000, unit: null, unitPriceMinor: net, taxBp: rate } };
}
/** A build may answer "ask this instead" rather than a payload: said in words to the person, nothing held. */
export const askInstead = (code: string, message: string) => ({ askInstead: { code, message } });
export const addDays = (iso: string, n: number): string => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const SUPPLIER_PAY_METHODS = ["eft", "cash", "card", "cheque", "other"] as const;

export interface Speech {
  id: string;
  /** an example the owner can say (docs/decisions/engine-onboarding.md, O4): shown from day one, or once the business has its first customer, supplier, product or invoice (after). The list the app shows is built from these, so a capability with no example is simply not suggested */
  tryIt?: { say: string; after?: "customer" | "supplier" | "product" | "invoice" };
  describes: string;
  /** exactly what the model is shown for each word */
  arguments: Record<string, string>;
  slots: Record<string, Slot>;
  /** a read gets the date as asOf when true */
  asOf?: true;
  /** the page the person is on fills in the record this entry is about ("this invoice", "this job"): which page kinds it works from, and the parameter each fills. The model supplies no word for it, so it can never name a record; with no matching page the person is asked to open one. The page is a starting point, never a fence: an entry without this is asked from anywhere. */
  scope?: Partial<Record<"invoice" | "job" | "quotation", "documentId" | "jobId" | "quotationId">>;
  /** a WRITE: builds the engine's payload from the validated words; the contract checks it again. Absent for a read. */
  /** what a member needs, when not simply the capability's own: used by entries that are not a read or a held write (memory, drafts) */
  permissions?: readonly string[];
  /** the change it proposes, when that is not the entry's own name: another way of saying the same change */
  makes?: string;
  /** offered only when this other capability is on */
  gate?: string;
  /** offered only for words read from a picture */
  readingOnly?: true;
  /** a sentence containing any of these is not understood (a question that narrows or acts is not the plain question this entry answers) */
  notWhen?: readonly RegExp[];
  /** the sentence is really the question another look answers: that one is asked instead, whichever reader chose this one (a period the sentence names goes with it) */
  instead?: { when: RegExp; unless: RegExp; id: string; args: Record<string, string> };
  /** NOT held for approval: a direct action that is the engine's own working copy or memory, answered in words */
  direct?: (values: Record<string, string | number | boolean>, ctx: BuildContext) => Promise<ReadOutcome | ReturnType<typeof askInstead>>;
  /** what a direct entry leaves behind, so nobody is told the wrong thing about it: "done" has already been recorded and waits for no approval; "ready" is something for the person to check and send themselves, neither sent nor recorded; "opened" is a page the app opens by itself */
  outcome?: "done" | "ready" | "opened";
  write?: { build: (values: Record<string, string | number | boolean>, ctx: BuildContext) => unknown | Promise<unknown> };
  /** a write the sentence itself must say (a model never acts on a sentence that only asked) */
  mustSay?: RegExp;
  /** a read this member may use when ANY of these permissions is held (instead of the contract's own list) */
  anyOf?: readonly string[];
}

/** A name the person said, found among the business's own records: the exact name (any case) wins; otherwise the one record that holds every word of it (words of three letters or more). More than one, or none, is never guessed. */
function byName<T>(items: T[], said: string, nameOf: (t: T) => string): { one: T } | { none: true } | { many: T[] } {
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const q = norm(said).replace(/^(?:the|my|our|a|an) /, "");
  const exact = items.filter((t) => norm(nameOf(t)) === q);
  if (exact.length === 1) return { one: exact[0] };
  if (exact.length > 1) return { many: exact };
  const words = q.split(" ").filter((w) => w.length >= 3 && !["the", "our", "his", "her", "their"].includes(w));   // "the Hilux" is the Hilux
  const part = words.length === 0 ? [] : items.filter((t) => { const have = norm(nameOf(t)).split(" "); return words.every((w) => have.includes(w)); });
  return part.length === 1 ? { one: part[0] } : part.length === 0 ? { none: true } : { many: part };
}
const pickOne = <T,>(r: ReturnType<typeof byName<T>>, what: string, said: string, nameOf: (t: T) => string): { one: T } | ReturnType<typeof askInstead> =>
  "one" in r ? r : "many" in r ? askInstead("invalid_input", `Which ${what}? ${r.many.slice(0, 5).map(nameOf).join(", ")}.`) : askInstead("not_found", `There is no ${what} called ${said}.`);
const openLead = async (env: Env, said: string) => pickOne(byName((await allLeads(env, { status: "open", limit: 100 })).leads, said, (l) => l.name), "open lead", said, (l) => l.name);
const activeAsset = async (env: Env, said: string) => pickOne(byName((await allAssets(env, { status: "active", limit: 100 }, "9999-12-31")).assets, said, (a) => a.name), "vehicle or tool", said, (a) => a.name);
const installerNamed = async (env: Env, said: string) => pickOne(byName((await allProfiles(env)).filter((p) => p.roles.includes("installer")), said, (p) => p.name), "installer", said, (p) => p.name);
/** The one open case of this customer: none or several are never guessed. */
async function theCaseOf(env: Env, partyId: number, today: string, name: string) {
  const open = (await allCases(env, { status: "open", partyId, limit: 50 }, today)).cases;
  if (open.length === 0) return askInstead("not_found", `${name} has no open case.`);
  if (open.length > 1) return askInstead("invalid_input", `Which case? ${open.slice(0, 5).map((c) => c.description.slice(0, 40)).join("; ")}.`);
  return { one: open[0] };
}

/** A question is never a statement that something happened: a write that must be SAID is not made from a sentence that asks. */
const ASKING = [/\?/, /^\s*(?:when|what|did|does|do|is|are|was|were|how|who|which|has|have|can|could|should|will|would)\b/i] as const;
const PRICED_LINES = "a list with one {what, quantity, unit, priceCents, priceIs} for each thing that is quoted. what: in a few words (Carpet, Laying). quantity: a plain number, only if the person said how many or how much; when one quantity goes for several things (\"40 square metres of carpet at R385 plus laying at R95\") give it on each. unit: m2, m, hour, each, box: only if said. priceCents: the price as said, in whole cents (R385 is 38500); leave it out if no price was said for that thing. priceIs: each when the price is for one unit (a metre, each, per hour), total when it is for all of it";
const PRICE_VAT = "plus_vat if the price is before VAT, incl_vat if it includes VAT, no_vat if there is no VAT: ONLY if the sentence says so, otherwise leave it out";
const FIN_PERIODS = "this_month, last_month, this_financial_year or last_financial_year: required";
const CATEGORY_SAYS = `one of ${EXPENSE_CATEGORIES.join(", ")}, only if the person said`;

export const ORDER_STATUS_WORDS = ["open", "part_received", "received", "cancelled", "outstanding"] as const;
export const BILL_STATUS_WORDS = ["unpaid", "part_paid", "paid", "voided", "outstanding"] as const;
export const JOB_DAY_WORDS = ["today", "tomorrow", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export const JOB_PERIODS = ["this_week", "next_week", "overdue"] as const;
const ITEM_SAYS = "the product name only (or its code), as the person said it, without the unit or a quantity (screws, not boxes of screws)";

export const SPEECH: readonly Speech[] = [
  ...STORY_SPEECH,
  ...JOB_SPEECH,
  ...PATH_SPEECH,
  ...INSIGHT_SPEECH,
  ...SORT_SPEECH,
  ...PLACE_SPEECH,
  ...WEATHER_SPEECH,
  ...STOCK_LINE_SPEECH,
  ...SNAG_SPEECH,
  { id: "receivables.query", tryIt: { say: "How much does Naidoo Interiors owe me?", after: "invoice" }, describes: "How much a customer owes the business.", arguments: { customer: "the customer's name, as the person said it" }, slots: { customer: { kind: "customer", param: "partyName" } } },
  { id: "parties.find", describes: "Look up customers or suppliers by name.", arguments: { name: "part of the name, only if the person gave one", role: "customer or supplier, only if the person said which" },
    slots: { name: { kind: "text", param: "name", optional: true }, role: { kind: "enum", param: "role", values: ["customer", "supplier"], optional: true } } },
  { id: "quotations.find", describes: "Look up the quotations made for a customer, or all of them.", arguments: { customer: "the customer's name, only if the person gave one" }, slots: { customer: { kind: "customer", param: "partyId", optional: true } } },
  { id: "expenses.find", describes: "Look up expenses the business has recorded.", arguments: { category: CATEGORY_SAYS, period: "this_month or last_month, only if the person said" },
    slots: { category: { kind: "enum", param: "category", values: EXPENSE_CATEGORIES, optional: true }, period: { kind: "month", optional: true } } },
  { id: "stock.reorder_suggestions", describes: "The products that are below the level they are kept at, with the numbers. What must be ordered altogether is stock.line.", arguments: {}, slots: {} },
  { id: "goods.unbilled", describes: "Goods that have been received but not yet invoiced by the supplier.", arguments: {}, slots: {} },
  { id: "vat.summary", describes: "The VAT position for a month.", arguments: { period: "this_month or last_month: required" }, slots: { period: { kind: "month" } } },
  { id: "ledger.profit_and_loss", describes: "Profit and loss for a month: what the business earned, what it cost and what it spent, and the profit.", arguments: { period: FIN_PERIODS }, slots: { period: { kind: "range" } } },
  { id: "ledger.cash_flow", describes: "Cash flow for a month: what came into the bank and cash and what went out.", arguments: { period: FIN_PERIODS }, slots: { period: { kind: "range" } } },
  { id: "ledger.cash_flow_indirect", describes: "Why cash changed over a period, starting from profit: adjusted for what customers owe, stock and what is owed to suppliers.", arguments: { period: FIN_PERIODS }, slots: { period: { kind: "range" } } },
  { id: "ledger.bank_accounts", describes: "How much is in each bank account: the main account and any others such as savings or a card.", arguments: {}, slots: {} },
  { id: "ledger.balance_sheet", describes: "What the business owns and owes today (the balance sheet).", arguments: {}, slots: {}, asOf: true },
  { id: "stock.on_hand", tryIt: { say: "How much stock do I have?", after: "product" }, describes: "How much of a stock item the business has, or all the stock.", arguments: { item: `only if they named one: ${ITEM_SAYS}` }, slots: { item: { kind: "item", optional: true } } },
  { id: "prices.find", describes: "What a stock item sells for.", arguments: { item: ITEM_SAYS }, slots: { item: { kind: "item" } } },
  { id: "purchase_orders.find", describes: "Look up the purchase orders placed with a supplier, or all of them.", arguments: { supplier: "the supplier's name, only if the person gave one", status: `one of ${ORDER_STATUS_WORDS.join(", ")}, only if the person said` },
    slots: { supplier: { kind: "supplier", optional: true }, status: { kind: "enum", param: "status", values: ORDER_STATUS_WORDS, optional: true } } },
  { id: "supplier_invoices.find", describes: "Look up the bills received from a supplier, or all of them.", arguments: { supplier: "the supplier's name, only if the person gave one", status: `one of ${BILL_STATUS_WORDS.join(", ")}, only if the person said` },
    slots: { supplier: { kind: "supplier", optional: true }, status: { kind: "enum", param: "status", values: BILL_STATUS_WORDS, optional: true } } },
  { id: "jobs.find", describes: "What jobs are on: this week, next week, the overdue ones, or a customer's jobs.", arguments: { customer: "the customer's name, only if the person gave one", period: "this_week, next_week or overdue, only if the person said" },
    slots: { customer: { kind: "customer", param: "partyId", optional: true }, period: { kind: "week", optional: true } }, asOf: true },
  { id: "stock.issue", describes: "Take stock out for a job or for use (it is only proposed; a person approves it).",
    arguments: { item: ITEM_SAYS, quantity: "how many were taken, as a plain number such as 3 or 2.5, without units: required", job: "the job or customer it was for, only if the person said", location: "the place it was taken from, only if the person said" },
    slots: { quantity: { kind: "quantity" }, job: { kind: "text", param: "job", max: 60, optional: true }, item: { kind: "item" }, location: { kind: "place", always: true } },
    write: { build: (v, { today }) => ({ itemId: v.item, locationId: v.location, quantityMilli: v.quantity, issuedOn: today, reason: v.job ? "job" : "use", ...(v.job ? { jobRef: v.job } : {}) }) } },
  { id: "stock.transfer", describes: "Move stock from one place to another (it is only proposed; a person approves it).",
    arguments: { item: ITEM_SAYS, quantity: "how many were moved, as a plain number: required", from: "the place it was moved from: required", to: "the place it was moved to: required" },
    slots: { quantity: { kind: "quantity" }, item: { kind: "item" }, from: { kind: "place" }, to: { kind: "place" } },
    write: { build: (v, { today }) => ({ itemId: v.item, fromLocationId: v.from, toLocationId: v.to, quantityMilli: v.quantity, movedOn: today }) } },
  { id: "stock.count", describes: "Record how many of an item were counted at a place (it is only proposed; a person approves it).",
    arguments: { item: ITEM_SAYS, counted: "how many were counted, as a plain number (0 if none): required", location: "the place counted, only if the person said" },
    slots: { counted: { kind: "quantity", allowZero: true }, item: { kind: "item" }, location: { kind: "place", always: true } },
    write: { build: (v, { today }) => ({ locationId: v.location, countedOn: today, lines: [{ itemId: v.item, countedMilli: v.counted }] }) } },
  { id: "stock.reserve", describes: "Set stock aside for a job (it is only proposed; a person approves it).",
    arguments: { item: ITEM_SAYS, quantity: "how many to set aside, as a plain number: required", job: "the job or customer it is for: required" },
    slots: { quantity: { kind: "quantity" }, job: { kind: "text", param: "job", max: 60 }, item: { kind: "item" } },
    write: { build: (v, { today }) => ({ itemId: v.item, quantityMilli: v.quantity, reservedOn: today, forRef: v.job }) } },
  { id: "expense.record", tryIt: { say: "Spent R350 on diesel, paid by card" }, describes: "Record something the business bought and has already paid for (it is only proposed; a person approves it).",
    arguments: { supplier: "the supplier's name, as the person said it", amountCents: "the amount paid as a whole number of cents", vat: "plus_vat if the amount is before VAT, incl_vat if it includes VAT, no_vat if there is no VAT: ONLY if the sentence says so, otherwise leave it out", description: "what was bought, in a few words", category: `one of ${EXPENSE_CATEGORIES.join(", ")}`, method: `how it was paid: one of ${EXPENSE_METHODS.join(", ")}`, invoiceHeld: "the JSON boolean true, only if the person said they have the tax invoice; otherwise leave it out", when: "the word today or yesterday, never a date; leave it out unless the person said" },
    slots: { amountCents: { kind: "cents" }, vat: { kind: "enum", param: "vat", values: ["plus_vat", "incl_vat", "no_vat"] }, description: { kind: "text", param: "description", max: 80 }, category: { kind: "enum", param: "category", values: EXPENSE_CATEGORIES }, method: { kind: "enum", param: "method", values: EXPENSE_METHODS, said: true },
      invoiceHeld: { kind: "flag", optional: true }, when: { kind: "enum", param: "when", values: ["today", "yesterday"], optional: true }, supplier: { kind: "supplier", addFirst: true } },
    write: { build: (v, { today }) => {
      const rate = v.vat === "no_vat" ? 0 : STANDARD_RATE_BP;   // 15% only when the sentence said VAT; the engine works the tax out
      const cents = v.amountCents as number, paid = v.vat === "plus_vat" ? cents + Math.round((cents * rate) / 10000) : cents;
      return { supplierId: v.supplier, incurredOn: v.when === "yesterday" ? addDays(today, -1) : today, method: v.method, category: v.category, currency: "ZAR", amountsIncludeTax: v.vat !== "plus_vat", lines: [{ description: v.description, amountMinor: cents, taxBp: rate }], amountPaidMinor: paid, taxInvoiceHeld: v.invoiceHeld === true };
    } } },
  { id: "supplier_payment.record", describes: "Record a payment the business has made to a supplier (it is only proposed; a person approves it).",
    arguments: { supplier: "the supplier's name, as the person said it", amountCents: "the amount as a whole number of cents; R500 is 50000", method: `how it was paid: one of ${SUPPLIER_PAY_METHODS.join(", ")}; required, so if the sentence does not say how, answer {"capability": null}` },
    slots: { amountCents: { kind: "cents" }, method: { kind: "enum", param: "method", values: SUPPLIER_PAY_METHODS, said: true }, supplier: { kind: "supplier" } },
    write: { build: (v, { today }) => ({ supplierId: v.supplier, amountMinor: v.amountCents, currency: "ZAR", paidOn: today, method: v.method, allocate: "oldest_first" }) } },
  { id: "goods.receive", describes: "Record that a delivery of an item arrived from a supplier (it is only proposed; a person approves it).",
    arguments: { supplier: "the supplier's name, as the person said it", item: ITEM_SAYS, quantity: "a plain number of the item's own units, for example 5 or 2.5", deliveryNote: "the delivery note number, only if the person said one" },
    slots: { quantity: { kind: "quantity" }, deliveryNote: { kind: "text", param: "deliveryNote", max: 60, optional: true }, supplier: { kind: "supplier" }, item: { kind: "item" } },
    write: { build: async (v, { env, today, names }) => {
      // the supplier's orders still waiting for goods, and the lines of each that are for this item with something left to receive
      const candidates: Array<{ orderId: number; number: number | null; lineNo: number }> = [];
      for (const o of await allOrders(env, { supplierId: v.supplier as number, status: "outstanding" })) {
        for (const l of await orderProgress(env, o.id)) if (l.itemId === v.item && l.remainingMilli > 0) candidates.push({ orderId: o.id, number: o.number, lineNo: l.lineNo });
      }
      if (candidates.length === 0) return askInstead("not_found", `${names.supplier} has no open order with ${names.item} still to arrive.`);
      if (candidates.length > 1) return askInstead("invalid_input", `Which order? ${candidates.map((c) => `order ${c.number ?? c.orderId}`).join(", ")}.`);
      const c = candidates[0];
      return { orderId: c.orderId, receivedOn: today, lines: [{ lineNo: c.lineNo, quantityMilli: v.quantity }], ...(v.deliveryNote !== undefined ? { deliveryNote: v.deliveryNote } : {}) };
    } } },
  { id: "year.close", describes: "Close the last financial year (it is only proposed; the owner approves it): the profit moves into retained earnings and the books are locked to the year's end.",
    arguments: { year: "last_financial_year: required" }, slots: { year: { kind: "enum", param: "year", values: ["last_financial_year"] } }, mustSay: /\bclos(e|ing)\b/i,
    // the date is the engine's (the year before the current one), never the model's
    write: { build: async (_v, { env, today }) => ({ yearEnd: (await yearsView(env, today)).previous.end }) } },
  { id: "payment.record", tryIt: { say: "Naidoo Interiors paid R2,000 by EFT", after: "invoice" }, describes: "Record a payment a customer has made (it is only proposed; a person approves it).", arguments: { customer: "the customer's name, as the person said it", amountCents: "the amount as a whole number of cents; R500 is 50000" },
    slots: { amountCents: { kind: "cents" }, customer: { kind: "customer", param: "partyName" } },
    write: { build: async (v, { env, member, today, said }) => {
      // the customer's currency comes from the engine's own answer about what they owe; an ambiguous name is put to the person
      const who = await invokeRead(env, member, "receivables.query", { partyName: said.customer });
      if (who.status === "ambiguous") return answerWith(who);
      if (who.status === "refused") return askInstead(who.code, who.message);
      const found = who.result as { party: { id: number }; currency: string };
      return { partyId: found.party.id, amountMinor: v.amountCents, currency: found.currency || "ZAR", occurredOn: today, allocate: "oldest_first" };
    } } },
  { id: "quotation.create", tryIt: { say: "Quote Mrs Naidoo for 40 square metres of vinyl at R385", after: "customer" }, describes: "Make a quotation: for a customer, or for somebody new who is not on the books yet; one or several things, each with its quantity and price (\"quote Mrs Abel for 40 square metres of carpet at R385 a metre and laying it at R95\"). It is only proposed; a person approves it. What the sentence leaves out (a price, whether VAT is in it, whether the customer is new) is asked on the card, so choose this even then.",
    arguments: { customer: "who the quote is for, as the person said it, title and all (Mrs Abel)", lines: PRICED_LINES, vat: PRICE_VAT, phone: "their phone number, only if the person said one", email: "their email address, only if the person said one" },
    slots: { lines: { kind: "priced" }, vat: { kind: "enum", param: "vat", values: ["plus_vat", "incl_vat", "no_vat"], optional: true }, phone: { kind: "text", param: "phone", max: 40, optional: true, inSentence: true }, email: { kind: "text", param: "email", max: 120, optional: true }, customer: { kind: "customer", param: "partyId", addFirst: true, orNew: true } },
    write: { build: async (v, { env, today, text, priced, newCustomer }) => ({ ...(newCustomer ? { newCustomer } : { partyId: v.customer }), currency: "ZAR", issuedOn: today, lines: priced, pricesAre: await pricesAreFrom(env, v.vat, text) }) } },
  { id: "invoice.draft", describes: "Start a draft invoice for a customer with one line and one price. It is only a working copy: nothing is issued or recorded as a sale until it is issued and approved.", arguments: { customer: "the customer's name, as the person said it", amountCents: "the price as a whole number of cents", vat: PRICE_VAT, description: "what is being invoiced, in a few words" },
    permissions: ["drafts.edit"], gate: "invoice.issue",
    slots: { amountCents: { kind: "cents" }, vat: { kind: "enum", param: "vat", values: ["plus_vat", "incl_vat", "no_vat"] }, description: { kind: "text", param: "description" }, customer: { kind: "customer", param: "partyId", addFirst: true } },
    // a draft invoice is the engine's one mutable working copy (drafts.ts): it needs no approval and records no business fact; ISSUING it is still a held request (invoice.issue). It is checked BEFORE it is made, so a bad one leaves nothing behind.
    direct: async (v, { env, member, today, names }) => {
      const l = oneLine(v); if (!("line" in l)) return l;
      const content = { currency: "ZAR", issuedOn: today, lines: [l.line] };
      const checked = validateDraft(v.customer as number, content);
      if (!checked.ok) return askInstead("invalid", `That draft invoice is not ready: ${checked.errors[0]?.message ?? "something is missing"}.`);
      const ctx = { actorEmail: member.email, contract: "interpret.draft", contractVersion: 1 };
      const opened = await createDraft(env, { kind: "invoice", direction: "sell", partyId: v.customer as number }, ctx);
      const saved = await saveDraft(env, opened.id, { expectedVersion: opened.version, partyId: v.customer as number, payload: content }, ctx);
      const gross = saved.validation.totals?.grossMinor ?? checked.totals?.grossMinor ?? 0;
      return { status: "ok", result: { draftId: opened.id, message: `Draft invoice #${opened.id} for ${names.customer}: ${grouped(gross)} in total. Nothing is issued yet. Say "Issue ${names.customer}'s invoice" to put it up for approval.` } };
    } },
  { id: "invoice.issue", describes: "Issue the customer's draft invoice that is ready (it is only proposed; a person approves it).", arguments: { customer: "the customer's name, as the person said it" }, slots: { customer: { kind: "customer", param: "partyId" } },
    write: { build: async (v, { env, said }) => {
      const ready = await readyDraftsFor(env, v.customer as number);
      // the sentence names a customer, never a draft: with none ready there is nothing to issue, with several the person says which in the app. The engine never picks one.
      if (ready.length === 0) return askInstead("not_found", `${said.customer} has no draft invoice that is ready to issue.`);
      if (ready.length > 1) return askInstead("invalid", `${said.customer} has ${ready.length} draft invoices ready. Open the one you mean and issue it from there.`);
      return { draftId: ready[0].id, expectedVersion: ready[0].version };
    } } },
  { id: "reminder.add", tryIt: { say: "Remind me to buy dog food and get silicone for Naidoo's job" }, describes: "Make a reminder for something the person says they need to do. ONE sentence may hold SEVERAL things to do: give each its own entry in items.",
    arguments: { items: 'a list with one entry for EACH thing to do: {"what": that one thing in the person\'s own words, copied from the sentence (buy dog food), "about": a customer\'s or supplier\'s name, ONLY if the person named one for that thing, "onJob": true ONLY if the person said it is for that customer\'s job or site, "when": today, tomorrow or a weekday, ONLY if the person said a day for that thing, "at": the time exactly as the person said it (8am, 2:30pm, 14:00), ONLY if the person said a time for that thing}' },
    permissions: ["party.read"], gate: "reminders.find", mustSay: REMIND_WORDS, notWhen: [/\?/, TO_CUSTOMER], outcome: "done", slots: { items: { kind: "reminders" } },
    direct: async (_v, { env, member, text, reminders, today }) => {
      const made = await remindFor(env, member, { items: (reminders ?? []).map((r) => ({ text: r.text, dueOn: r.dueOn, dueTime: r.dueTime, about: r.about })), said: text.trim(), channel: "assistant" }, "interpret.reminder");
      const ids = new Set(made.reminders.map((m) => m.reminderId));
      const back = (await findReminders(env, await viewerOf(env, member), { status: "open" }, today)).reminders.filter((r) => ids.has(r.id));
      const n = made.reminders.length;
      return { status: "ok", result: { measure: "reminders_added", reminders: back, message: n === 1 ? "Reminder added." : `${n} reminders added.`, derivedBy: "reminder.add" } };
    } },
  { id: "reminders.find", describes: "List what the person needs to do (their reminders), for everything or for one customer: their jobs, invoices and quotations too.", arguments: { about: "a customer's or supplier's name, only if the person named one" },
    permissions: ["party.read"], slots: { about: { kind: "party", optional: true } },
    notWhen: [/\b(?:remind|reminder)s?\b.{0,30}\bto\b/i],
    direct: async (v, { env, member, today }) => {
      const viewer = await viewerOf(env, member);
      const all = await findReminders(env, viewer, { status: "open" }, today);
      if (v.about === undefined) return { status: "ok", result: { measure: "reminders", asOf: today, ...all, derivedBy: "reminders.find" } };
      const partyId = v.about as number;
      const jobs = new Set((await allJobs(env, { partyId, status: "any" }, today)).map((j) => j.id));
      const docs = new Set(((await env.OFFICE_DB.prepare("SELECT id FROM eng_document WHERE party_id = ?").bind(partyId).all<{ id: number }>()).results ?? []).map((d) => d.id));
      const mine = all.reminders.filter((r) => r.about && ((r.about.kind === "party" && r.about.id === partyId) || (r.about.kind === "job" && jobs.has(r.about.id ?? 0)) || (r.about.kind === "document" && docs.has(r.about.id ?? 0))));
      return { status: "ok", result: { measure: "reminders", asOf: today, reminders: mine, counts: all.counts, truncated: all.truncated, derivedBy: "reminders.find" } };
    } },
  { id: "memory.recall", describes: "Look up what the business remembers (notes, decisions, ideas, measurements, promises).", arguments: { question: "the few key words to look for, as the person said them (not a whole sentence)", about: "a customer's or supplier's name, only if the person named one" },
    permissions: ["party.read"], slots: { question: { kind: "text", param: "question", max: 300 }, about: { kind: "party", optional: true } },
    // the telling words first; when somebody was named and none of the words fit, whatever is remembered about them ("what's my problem with Builders?" is answered by what was said, which never holds the word problem)
    direct: async (v, { env, member }) => {
      const who = typeof v.about === "number" ? { aboutKind: "party", aboutId: v.about } : null, r = await invokeRead(env, member, "memory.recall", { question: String(v.question), ...(who ?? {}) });
      if (!who || r.status !== "ok" || (r.result as { memories: unknown[] }).memories.length > 0) return r;
      const all = await invokeRead(env, member, "memory.about", who);
      return all.status === "ok" ? { status: "ok", result: { ...(r.result as object), memories: (all.result as { memories: unknown[] }).memories.slice(0, 10), everythingAboutThem: true } } : r;
    } },
  { id: "memory.note", outcome: "done", tryIt: { say: "Remember that Naidoo wants the grey grout" }, describes: "Remember something the person says to remember (a note, a decision, an idea, a measurement or a promise).", arguments: { kind: `one of ${MEMORY_KINDS.join(", ")}`, about: "a customer's or supplier's name, only if the person named one" },
    permissions: ["party.read"], gate: "memory.recall", mustSay: REMEMBER_WORDS,   // the engine reads the sentence too: only a sentence that asks to remember something is remembered, whatever a model chose
    slots: { kind: { kind: "enum", param: "kind", values: MEMORY_KINDS }, about: { kind: "party", optional: true } },
    // a note is the PERSON'S OWN WORDS, never a model's paraphrase
    direct: async (v, { env, member, text }) => {
      const subject = v.about !== undefined ? { kind: "party" as const, id: v.about as number } : null;
      const made = await addMemory(env, { text: text.trim(), kind: v.kind as (typeof MEMORY_KINDS)[number], subject, channel: "assistant" }, { actorEmail: member.email, contract: "interpret.memory", contractVersion: 1 });
      return { status: "ok", result: { memoryId: made.memoryId, message: `Remembered${subject ? " against that customer or supplier" : ""}. You can ask me about it any time.` } };
    } },
  { id: "supplier_invoice.record", readingOnly: true, describes: "Record a supplier's bill that was read from a photograph of it (it is only proposed; a person approves it).",
    arguments: { supplier: "the supplier's name as printed", invoiceNumber: "the supplier's own invoice number as printed", invoicedOn: "the invoice date as YYYY-MM-DD, only if it is printed", dueOn: "the due date as YYYY-MM-DD, only if printed", orderNumber: "OUR purchase order number if the bill shows it: a whole number, digits only (7, not PO-7); leave it out if it is not shown", category: `required: the closest of ${EXPENSE_CATEGORIES.join(", ")} to what the bill is for (plywood is materials); if none fits, answer {"capability": null}`, taxInvoice: "true if it is headed Tax Invoice and shows the supplier's VAT number, else false", vat: "plus_vat if the unit prices are shown WITHOUT VAT and VAT is added, no_vat if there is no VAT, incl_vat if the prices already include VAT", lines: "a list of {description, quantity (plain number), unit (only if printed), unitPriceCents (whole cents, one unit, without VAT)}" },
    permissions: ["bill.manage"],
    // prices that include VAT are not understood in this slice: VAT is never assumed
    slots: { invoiceNumber: { kind: "text", param: "invoiceNumber", max: 60 }, category: { kind: "enum", param: "category", values: EXPENSE_CATEGORIES }, taxInvoice: { kind: "bool" }, vat: { kind: "enum", param: "vat", values: ["plus_vat", "no_vat"] },
      invoicedOn: { kind: "date", withinDays: 400 }, dueOn: { kind: "date", notBefore: "invoicedOn", optional: true }, orderNumber: { kind: "whole", min: 1, max: 1_000_000_000, optional: true }, lines: { kind: "lines" }, supplier: { kind: "supplier", addFirst: true } },
    write: { build: async (v, { env, names, lines }) => {
      const rate = v.vat === "no_vat" ? 0 : STANDARD_RATE_BP;
      const priced = (lines ?? []).map((l) => ({ description: l.description, quantityMilli: l.quantityMilli, unit: l.unit, unitPriceMinor: l.unitPriceMinor, taxBp: rate })) as Array<{ description: string; quantityMilli: number; unit: string | null; unitPriceMinor: number; taxBp: number; orderLineNo?: number }>;
      // THE ORDER LINK (docs/decisions/engine-capture-bill-order.md): the model said only a number; the ENGINE finds that supplier's order (not cancelled) and matches a bill line to an order line only when its words are the same as exactly one order line's. Nothing is guessed: a number that is not found is held WITHOUT an order, and the answer says so.
      let orderId: number | undefined, note = "";
      if (typeof v.orderNumber === "number") {
        const found = (await allOrders(env, { supplierId: v.supplier as number, status: "any" })).filter((o) => o.number === v.orderNumber && !o.cancelled);
        if (found.length === 1) {
          orderId = found[0].id;
          const norm = (x: string): string => x.trim().replace(/\s+/g, " ").toLowerCase();
          const onOrder = await orderProgress(env, orderId);
          for (const l of priced) { const same = onOrder.filter((o) => norm(o.description) === norm(l.description)); if (same.length === 1) l.orderLineNo = same[0].lineNo; }
        } else note = ` Order ${v.orderNumber} was not found with ${names.supplier}, so this bill is held without an order.`;
      }
      return withNote({ supplierId: v.supplier, invoicedOn: v.invoicedOn, ...(v.dueOn !== undefined ? { dueOn: v.dueOn } : {}), currency: "ZAR", supplierInvoiceNumber: v.invoiceNumber, ...(orderId !== undefined ? { orderId } : {}), category: v.category, taxInvoiceHeld: v.taxInvoice, lines: priced }, note);
    } } },
  { id: "ledger.bank_reconciliation", describes: "Whether a bank account agrees with its latest bank statement, and what explains any difference. Optional account: the name of one of the business's bank accounts (savings, card); leave it out for the main account.", arguments: { account: "optional text: the account's name" }, slots: { account: { kind: "account", optional: true } } },
  { id: "attention.find", describes: "What needs the owner's attention now: overdue bills and jobs, open snags, invoices still owing, quotations that ran out, stock running low.", arguments: {}, slots: {}, asOf: true,
    permissions: [], anyOf: ["receivables.read", "bill.read", "job.read", "quotation.read", "stock.read"], notWhen: [ATTENTION_NARROWING, ATTENTION_NAMED, ATTENTION_DOING] },
  { id: "inbox.find", anyOf: ["party.read"], describes: "Look up messages that arrived (WhatsApps, emails, texts, call notes, voice notes, photos): from a customer, or the ones not yet matched to anyone.",
    arguments: { customer: "the customer's name, only if the person gave one", channel: `one of ${CHANNELS.join(", ")}, only if the person said`, status: "unmatched only if the person asked for the messages that are not matched to anyone yet; otherwise leave it out" },
    slots: { customer: { kind: "customer", param: "partyId", optional: true }, channel: { kind: "enum", param: "channel", values: CHANNELS, optional: true }, status: { kind: "enum", param: "status", values: ["unmatched"], optional: true } } },
  // "which quotes are we losing" was looked up here and answered "We're not losing any quotes" (real-model run 52517029851, A4): there were no leads, and quotes are not leads
  { id: "leads.find", instead: { when: /\bquot(?:e|es|ation|ations)\b.*\b(?:los(?:e|es|ing|t)|win|wins|winning|won|(?:say|says|said|saying|got|get|getting) (?:a )?(?:no|yes)|turned down)\b|\b(?:los(?:e|es|ing|t)|win|winning|won)\b.*\bquot(?:e|es|ation|ations)\b/i, unless: /\b(?:leads?|enquir(?:y|ies))\b/i, id: "insight.ask", args: { look: "quotes_won" } },
    describes: "Look up LEADS (people who asked about work and are not customers yet) and the pipeline: how many are at each stage. Never for quotes: which quotes are won or lost is insight.ask.",
    arguments: { status: "won or lost only if the person asked for those; otherwise leave it out (open leads are the default)", stage: `one of new, contacted, quoted, only if the person said`, words: "a name or a few words to look for, only if the person gave some" },
    slots: { status: { kind: "enum", param: "status", values: ["won", "lost"], optional: true }, stage: { kind: "enum", param: "stage", values: ["new", "contacted", "quoted"], optional: true }, words: { kind: "text", param: "q", max: 200, optional: true } } },
  { id: "lead.create", describes: "Note a new lead: someone who asked about work and is not a customer yet (it is only proposed; a person approves it).",
    arguments: { name: "the name as the person said it", description: "what they want, only if the person said", phone: "only if the person gave one", email: "only if the person gave one", source: "where they came from (a referral, the website), only if the person said" },
    slots: { name: { kind: "text", param: "name" }, description: { kind: "text", param: "description", optional: true }, phone: { kind: "text", param: "phone", optional: true }, email: { kind: "text", param: "email", optional: true }, source: { kind: "text", param: "source", optional: true } },
    write: { build: (w) => ({ name: w.name, ...(w.description ? { description: w.description } : {}), ...(w.phone ? { phone: w.phone } : {}), ...(w.email ? { email: w.email } : {}), ...(w.source ? { source: w.source } : {}) }) } },
  { id: "cases.find", describes: "Look up service cases: things customers reported that need attention (a lifting tile, a sticking door), the ones still open by default.",
    arguments: { customer: "the customer's name, only if the person gave one", status: "resolved only if the person asked for the ones already sorted out; otherwise leave it out (open cases are the default)", words: "a few words to look for, only if the person gave some" },
    slots: { customer: { kind: "customer", param: "partyId", optional: true }, status: { kind: "enum", param: "status", values: ["resolved"], optional: true }, words: { kind: "text", param: "q", max: 200, optional: true } } },
  { id: "case.open", describes: "Open a service case: a customer reports something that needs attention (it is only proposed; a person approves it).",
    arguments: { customer: "the customer's name as the person said it", description: "what they reported, in the person's words", site: "where, only if the person said" },
    slots: { customer: { kind: "customer", param: "partyId" }, description: { kind: "text", param: "description", max: 300 }, site: { kind: "text", param: "siteAddress", max: 200, optional: true } },
    write: { build: (w) => ({ partyId: w.customer, description: w.description, ...(w.site ? { siteAddress: w.site } : {}) }) } },
  // ---- the rest of the pack, spoken (docs/decisions/speech-table.md): every one is only PROPOSED; the engine finds the record by the name the person said and asks when it is not exactly one
  // SETTING THE BUSINESS UP (docs/decisions/engine-onboarding.md, O3): each setup item is one short conversation that ends in a held proposal, never in a record
  { id: "business.profile.set", notWhen: ASKING, describes: "Set the business's own details: its name, its address, its VAT number, only what the person said (it is only proposed; a person approves it).",
    arguments: { name: "the business's name, only if the person said", address: "the business's address, only if the person said", vatNumber: "the business's VAT number, ten digits, only if the person said" },
    slots: { name: { kind: "text", param: "name", optional: true, max: 120, inSentence: true }, address: { kind: "text", param: "address", optional: true, max: 300, inSentence: true }, vatNumber: { kind: "text", param: "vatNumber", optional: true, max: 20, inSentence: true } },
    write: { build: (w) => ({ ...(w.name ? { legalName: w.name } : {}), ...(w.address ? { address: w.address } : {}), ...(w.vatNumber ? { vatNumber: String(w.vatNumber).replace(/\s+/g, ""), vatRegistered: true } : {}) }) } },
  { id: "business.card.set", notWhen: ASKING, tryIt: { say: "Put on my business card that we work in Zululand and the North Coast" }, mustSay: /\bcard\b/i, describes: "Change what the BUSINESS CARD says: the line under the name, where they work, when they are open, only what the person said (it is only proposed; a person approves it). Not a bank card.",
    arguments: { headline: "the line under the business name, only if the person said one", area: "where they work, only if the person said", hours: "when they are open, only if the person said" },
    slots: { headline: { kind: "text", param: "headline", optional: true, max: 80, inSentence: true }, area: { kind: "text", param: "area", optional: true, max: 80, inSentence: true }, hours: { kind: "text", param: "hours", optional: true, max: 80, inSentence: true } },
    write: { build: (w) => ({ ...(w.headline ? { headline: w.headline } : {}), ...(w.area ? { area: w.area } : {}), ...(w.hours ? { hours: w.hours } : {}) }) } },
  { id: "item.create", notWhen: ASKING, describes: "Add a product or material the business stocks or sells (it is only proposed; a person approves it).",
    arguments: { name: "the product's name as the person said it", unit: "what it is sold by, such as each, m, m2, box, litre, kg, only if the person said (otherwise each)" },
    slots: { name: { kind: "text", param: "name", max: 120, inSentence: true }, unit: { kind: "text", param: "unit", optional: true, max: 20, inSentence: true } },
    write: { build: (w) => ({ sku: String(w.name).toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "ITEM", name: w.name, unit: w.unit ? String(w.unit) : "each" }) } },
  { id: "bank_account.add", notWhen: ASKING, describes: "Add a bank account the business uses, by the name the person gives it (it is only proposed; a person approves it).",
    arguments: { name: "what to call the account, as the person said it" },
    slots: { name: { kind: "text", param: "name", max: 60, inSentence: true } },
    write: { build: (w) => ({ name: w.name }) } },
  { id: "opening.balances", notWhen: ASKING, tryIt: { say: "We start with R42,000 in the bank and R1,500 cash" }, mustSay: /\b(?:start|starting|began|begin|opening|open with|have|had|got)\b/i,
    describes: "Set the opening balances: the money in the bank and the cash on hand when the books start (it is only proposed; a person approves it). Money owed by customers or to suppliers is not set this way.",
    arguments: { bankCents: "the money in the main bank account, as a whole number of cents, only if the person said", cashCents: "the cash on hand, as a whole number of cents, only if the person said", date: "the day the books start as YYYY-MM-DD, only if the person said a day; otherwise leave it out" },
    slots: { bankCents: { kind: "cents", optional: true }, cashCents: { kind: "cents", optional: true }, date: { kind: "date", optional: true, withinDays: 800 } },
    write: { build: (v, { today, text }) => {
      const bank = v.bankCents as number | undefined, cash = v.cashCents as number | undefined;
      if (bank === undefined && cash === undefined) return askInstead("invalid", "Tell me the money in the bank, the cash on hand, or both.");
      const flat = text.replace(/[\s,]/g, "");
      for (const c of [bank, cash]) if (c !== undefined && !flat.includes(String(c / 100)) && !flat.includes((c / 100).toFixed(2))) return askInstead("invalid", "I could not find that amount in what you said. Please say the amounts again.");
      const date = (v.date as string | undefined) ?? today;
      return withNote({ date, ...(bank !== undefined ? { bankMinor: bank } : {}), ...(cash !== undefined ? { cashMinor: cash } : {}) }, `Opening balances as at ${date}, set against the owner's equity.`);
    } } },
  { id: "lead.advance", notWhen: ASKING, describes: "Move a lead along: it has been contacted, or it has been quoted (it is only proposed; a person approves it).",
    arguments: { lead: "the lead's name as the person said it", stage: "one of contacted, quoted" },
    slots: { lead: { kind: "text", param: "lead", max: 120 }, stage: { kind: "enum", param: "stage", values: ["contacted", "quoted"] } },
    write: { build: async (v, { env }) => { const l = await openLead(env, String(v.lead)); return "one" in l ? { leadId: l.one.id, stage: v.stage } : l; } } },
  { id: "lead.win", notWhen: ASKING, describes: "A lead became a customer: it is won (it is only proposed; a person approves it). The customer must already be on the books.",
    arguments: { lead: "the lead's name as the person said it", customer: "the customer's name as the person said it" },
    slots: { lead: { kind: "text", param: "lead", max: 120 }, customer: { kind: "customer", param: "partyId" } }, mustSay: /\b(won|win|became|becomes|signed|accepted|booked|is now a customer|are now a customer)\b/i,
    write: { build: async (v, { env }) => { const l = await openLead(env, String(v.lead)); return "one" in l ? { leadId: l.one.id, partyId: v.customer } : l; } } },
  { id: "lead.lose", notWhen: ASKING, describes: "A lead will not go ahead: it is lost, with the reason (it is only proposed; a person approves it).",
    arguments: { lead: "the lead's name as the person said it", reason: "why, in the person's words" },
    slots: { lead: { kind: "text", param: "lead", max: 120 }, reason: { kind: "text", param: "reason", max: 200 } }, mustSay: /\b(lost|lose|not going ahead|went elsewhere|went with someone|no longer interested|dropped|declined|said no)\b/i,
    write: { build: async (v, { env }) => { const l = await openLead(env, String(v.lead)); return "one" in l ? { leadId: l.one.id, reason: v.reason } : l; } } },
  { id: "case.assign", notWhen: ASKING, describes: "Put an installer on a customer's open service case (it is only proposed; a person approves it).",
    arguments: { customer: "the customer's name as the person said it", installer: "the installer's name as the person said it" },
    slots: { customer: { kind: "customer", param: "partyId" }, installer: { kind: "text", param: "installer", max: 120 } }, mustSay: /\b(assign|give|put|send|hand|let|get|on the case|to fix|to sort|to look)\b/i,
    write: { build: async (v, { env, today, names }) => {
      const c = await theCaseOf(env, v.customer as number, today, names.customer ?? "That customer"); if (!("one" in c)) return c;
      const who = await installerNamed(env, String(v.installer)); if (!("one" in who)) return who;
      return { caseId: c.one.id, assigneeId: who.one.id };
    } } },
  { id: "case.resolve", notWhen: ASKING, describes: "A customer's open service case is sorted, with what was done (it is only proposed; a person approves it).",
    arguments: { customer: "the customer's name as the person said it", resolution: "what was done, in the person's words" },
    slots: { customer: { kind: "customer", param: "partyId" }, resolution: { kind: "text", param: "resolution", max: 300 } }, mustSay: /\b(fixed|sorted|resolved|done|closed|re-?glued|replaced|repaired|finished|dealt with)\b/i,
    write: { build: async (v, { env, today, names }) => { const c = await theCaseOf(env, v.customer as number, today, names.customer ?? "That customer"); return "one" in c ? { caseId: c.one.id, resolution: v.resolution } : c; } } },
  { id: "asset.service", notWhen: ASKING, describes: "A van, machine or tool was serviced today (it is only proposed; a person approves it).",
    arguments: { asset: "what it is called, as the person said it (the Hilux)", note: "what was done, only if the person said" },
    slots: { asset: { kind: "text", param: "asset", max: 120 }, note: { kind: "text", param: "note", max: 200, optional: true } }, mustSay: /\b(serviced|service[sd]?|was serviced|got serviced|had a service|oil change)\b/i,
    write: { build: async (v, { env, today }) => { const a = await activeAsset(env, String(v.asset)); return "one" in a ? { assetId: a.one.id, on: today, ...(v.note !== undefined ? { note: v.note } : {}) } : a; } } },
  // ---- corrections, spoken (2026-12-06): fix a detail on a record that already exists. Only PROPOSED; the engine finds the record by the name said and asks when it is not exactly one.
  { id: "lead.edit", notWhen: ASKING, describes: "Change or correct the phone number, email address or what they want of a lead already on file, for example \"change Sipho's phone to 082 555 0100\" or \"Sipho's email is actually ...\" (it is only proposed; a person approves it).",
    arguments: { lead: "the lead's name as the person said it", phone: "the corrected number, only if the person gave one", email: "the corrected email, only if the person gave one", description: "what they want, only if the person corrected it" },
    slots: { lead: { kind: "text", param: "lead", max: 120 }, phone: { kind: "text", param: "phone", optional: true }, email: { kind: "text", param: "email", optional: true }, description: { kind: "text", param: "description", max: 300, optional: true } },
    mustSay: /\b(change|changed|correct|update|updated|wrong|should be|is now|new (?:number|email)|actually|fix)\b/i,
    write: { build: async (v, { env }) => {
      const l = await openLead(env, String(v.lead)); if (!("one" in l)) return l;
      const changes = { ...(v.phone !== undefined ? { phone: v.phone } : {}), ...(v.email !== undefined ? { email: v.email } : {}), ...(v.description !== undefined ? { description: v.description } : {}) };
      return Object.keys(changes).length === 0 ? askInstead("invalid_input", "What should be changed on that lead: the phone, the email or what they want?") : { leadId: l.one.id, ...changes };
    } } },
  { id: "case.edit", notWhen: ASKING, describes: "Correct a customer's open service case: what was reported or where (it is only proposed; a person approves it).",
    arguments: { customer: "the customer's name as the person said it", description: "what was reported, corrected, only if the person gave it", site: "where, corrected, only if the person gave it" },
    slots: { customer: { kind: "customer", param: "partyId" }, description: { kind: "text", param: "description", max: 300, optional: true }, site: { kind: "text", param: "siteAddress", max: 200, optional: true } },
    mustSay: /\b(change|changed|correct|update|updated|wrong|should be|is now|actually|fix)\b/i,
    write: { build: async (v, { env, today, names }) => {
      const c = await theCaseOf(env, v.customer as number, today, names.customer ?? "That customer"); if (!("one" in c)) return c;
      const changes = { ...(v.description !== undefined ? { description: v.description } : {}), ...(v.site !== undefined ? { siteAddress: v.site } : {}) };
      return Object.keys(changes).length === 0 ? askInstead("invalid_input", "What should be changed on that case: what was reported or where?") : { caseId: c.one.id, ...changes };
    } } },
  { id: "asset.edit", notWhen: ASKING, describes: "Correct the registration or serial number of a van, machine or tool (it is only proposed; a person approves it).",
    arguments: { asset: "what it is called, as the person said it", identifier: "the corrected registration or serial number" },
    slots: { asset: { kind: "text", param: "asset", max: 120 }, identifier: { kind: "text", param: "identifier", max: 60 } },
    mustSay: /\b(change|changed|correct|update|updated|wrong|should be|is now|actually|fix|registration|reg|serial)\b/i,
    write: { build: async (v, { env }) => { const a = await activeAsset(env, String(v.asset)); return "one" in a ? { assetId: a.one.id, identifier: v.identifier } : a; } } },
  { id: "asset.retire", notWhen: ASKING, describes: "A van, machine or tool is gone from the business: sold, scrapped or lost (it is only proposed; a person approves it).",
    arguments: { asset: "what it is called, as the person said it", reason: "why, in the person's words" },
    slots: { asset: { kind: "text", param: "asset", max: 120 }, reason: { kind: "text", param: "reason", max: 200 } }, mustSay: /\b(sold|scrapped|written off|retire[sd]?|gone|stolen|wrecked|totalled|no longer have|got rid)\b/i,
    write: { build: async (v, { env }) => { const a = await activeAsset(env, String(v.asset)); return "one" in a ? { assetId: a.one.id, reason: v.reason } : a; } } },
  { id: "timeoff.record", notWhen: ASKING, describes: "An installer is off: a day or a stretch of days (it is only proposed; a person approves it).",
    arguments: { installer: "the installer's name as the person said it", from: `the first day: one of ${JOB_DAY_WORDS.join(", ")}`, to: `the last day if more than one: one of ${JOB_DAY_WORDS.join(", ")}`, note: "why, only if the person said" },
    slots: { installer: { kind: "text", param: "installer", max: 120 }, from: { kind: "day" }, to: { kind: "day", optional: true }, note: { kind: "text", param: "note", max: 200, optional: true } }, mustSay: /\b(off|leave|holiday|away|vacation|sick|unavailable|not working|not in)\b/i,
    write: { build: async (v, { env }) => {
      const who = await installerNamed(env, String(v.installer)); if (!("one" in who)) return who;
      const from = String(v.from), to = v.to === undefined ? from : String(v.to);
      if (to < from) return askInstead("invalid_input", "The last day is before the first day. Please say both days again.");
      return { partyId: who.one.id, from, to, ...(v.note !== undefined ? { note: v.note } : {}) };
    } } },
  // THE QUOTE THE PERSON IS LOOKING AT (docs/decisions/quote-cost.md section 19). Nothing here is special to the orb: the page tells the engine it is a quotation, and these entries say what can be asked or done about one.
  { id: "quotes.compare", describes: "The quote the person is looking at, with its what-if options beside it, and why every line is on it (\"why is there adhesive on this?\", \"where did that line come from?\", \"what is the margin on this quote?\", \"how is the vinyl option different?\", \"what came off when we swapped?\", \"how did that option come about?\"). Every line carries its own reason, every option its story and what was taken off. Only when they are on a quotation.", arguments: {}, slots: {}, asOf: true, scope: { quotation: "quotationId" } },
  { id: "quotation.reprice", describes: "Price the quote the person is looking at at a margin they say, so every line with a listed cost keeps that margin (\"make this quote 30 percent\", \"price this at a 35% margin\", \"add five points\", \"take it down 3\"). It is only proposed; a person approves it. Give the margin they asked for, or the points to add or take off. Only when they are on a quotation. For one of its what-if options use quotes.option_margin.",
    arguments: { margin: "the margin they asked for, as a number of percent (30 for thirty percent); only if they said one", by: "the number of points to add or take off, only if they said \"add\", \"up\", \"down\" or \"take off\" some points", direction: "up or down, only with by" },
    permissions: ["quotation.manage"], scope: { quotation: "quotationId" },
    slots: { margin: { kind: "quantity", allowZero: true, optional: true }, by: { kind: "quantity", optional: true }, direction: { kind: "enum", param: "direction", values: ["up", "down"], optional: true } },
    write: { build: async (v, { env, scope }) => {
      if (!scope) return askInstead("needs_page", "Open the quotation you mean, and ask again from there.");
      let m: number;
      if (v.margin !== undefined) m = (v.margin as number) / 1000;
      else if (v.by !== undefined && v.direction !== undefined) {
        const now = (await quoteCost(env, { quotationId: scope.id })).totals.marginPercent;
        if (now === null) return askInstead("invalid", "No line on this quote has a listed cost, so there is no margin to move. Say the margin you want instead.");
        m = Math.round((now + (v.direction === "up" ? 1 : -1) * (v.by as number) / 1000) * 10) / 10;
      } else return askInstead("invalid", "Say the margin you want, for example \"make this quote 30 percent\".");
      if (!marginOk(m)) return askInstead("invalid", "A margin is a percentage from 0 up to, not including, 100, in tenths of a percent.");
      return { quotationId: scope.id, marginPercent: m };
    } } },
  { id: "quotes.option_margin", outcome: "done", gate: "quotes.compare", describes: "Set the margin of one of the what-if options on the quote the person is looking at (\"make the vinyl option 30 percent\", \"put the laminate option at 35\", \"add 2 points to the option\"). It changes only that working copy, at once; nothing on the books and nothing sent to a customer changes. Name the product the option swaps in only if the quote has more than one option. Only when they are on a quotation. For the quote itself use quotation.reprice.",
    arguments: { margin: "the margin they asked for, as a number of percent (30 for thirty percent)", option: "the product the option swaps in, only if the person named one" },
    permissions: ["quotation.manage"], scope: { quotation: "quotationId" },
    slots: { margin: { kind: "quantity", allowZero: true }, option: { kind: "item", optional: true } },
    direct: async (v, { env, member, names, scope }) => {
      if (!scope) return askInstead("needs_page", "Open the quotation you mean, and ask again from there.");
      const m = (v.margin as number) / 1000;
      if (!marginOk(m)) return askInstead("invalid", "A margin is a percentage from 0 up to, not including, 100, in tenths of a percent.");
      const live = await liveScenarios(env, scope.id);
      if (live.length === 0) return askInstead("not_found", "This quote has no what-if options yet. Try a different product on it first.");
      let target = live.length === 1 && v.option === undefined ? live[0] : undefined;
      if (v.option !== undefined) { target = live.find((x) => x.toItemId === v.option); if (!target) return askInstead("not_found", `None of this quote's options swaps in ${names.option}. They are: ${live.map((x) => x.name).join(", ")}.`); }
      if (!target) return askInstead("invalid", `Which option? ${live.map((x) => x.name).join(" or ")}.`);
      await setScenarioMargin(env, { scenarioId: target.id, marginPercent: m }, { actorEmail: member.email, contract: "interpret.option_margin", contractVersion: 1 });
      const after = ((await compareQuote(env, { quotationId: scope.id })).options as Array<{ scenarioId: number | null; label: string; totals?: { netMinor: number; costMinor: number; profitMinor: number }; vsOriginal?: { netMinor: number; profitMinor: number } }>).find((o) => o.scenarioId === target!.id);
      return { status: "ok", result: { message: `${target.name} is now priced at ${m}%. This is a working copy: nothing on the books or sent to a customer changed.`, option: target.name, marginPercent: m, ...(after?.totals ? { netMinor: after.totals.netMinor, costMinor: after.totals.costMinor, profitMinor: after.totals.profitMinor } : {}), ...(after?.vsOriginal ? { vsOriginalNetMinor: after.vsOriginal.netMinor, vsOriginalProfitMinor: after.vsOriginal.profitMinor } : {}) } };
    } },
  { id: "quotation.link_lines", gate: "quotes.compare", describes: "Say which product a line on the quote the person is looking at is (\"the adhesive line is the Adhesive we stock\", \"link the sealant line to SEA-1\", \"that labour line is Fitting labour\"). Only for a line that names no stock item. It is only proposed; a person approves it. It changes no word and no price on the quote; it lets the quote cost the line and a swap drop it with the right product.",
    arguments: { line: "the words of the line on the quote, as the person said them (\"adhesive\")", item: "the product they say it is" },
    permissions: ["quotation.manage"], scope: { quotation: "quotationId" },
    slots: { line: { kind: "text", param: "line", max: 80, inSentence: true }, item: { kind: "item" } },
    write: { build: async (v, { env, scope, names }) => {
      if (!scope) return askInstead("needs_page", "Open the quotation you mean, and ask again from there.");
      const words = String(v.line ?? "").toLowerCase().trim();
      const open = await unlinkedLines(env, scope.id);
      if (open.length === 0) return askInstead("invalid", "Every line on this quote already names a product.");
      const hit = open.filter((l) => words.length > 0 && (l.description.toLowerCase().includes(words) || words.includes(l.description.toLowerCase())));
      if (hit.length === 0) return askInstead("not_found", `No line without a product matches "${words}". The ones without a product are: ${open.map((l) => l.description).join(", ")}.`);
      if (hit.length > 1) return askInstead("invalid", `Which line? ${hit.map((l) => l.description).join(" or ")}.`);
      return { quotationId: scope.id, links: [{ lineNo: hit[0]!.lineNo, itemId: v.item as number }] };
    } } },
  { id: "reports.margin", describes: "The margin on the sale the person is looking at (\"what was the margin on this?\", \"how much did we make on this job?\"): income, what the materials cost, and with labour when time was logged. Only when they are on an invoice or a job.", arguments: {}, slots: {}, asOf: true, scope: { invoice: "documentId", job: "jobId" } },
  { id: "reports.margin_history", describes: "How the sale the person is looking at compares with the business's own earlier finished jobs of the same product (\"is that normal for us?\", \"how does this compare with other jobs?\"). Only when they are on an invoice or a job.", arguments: {}, slots: {}, asOf: true, scope: { invoice: "documentId", job: "jobId" } },
  { id: "setup.status", describes: "What is left to set up in the business: its details, its first customers and suppliers, its products, its bank account (\"what is left to set up?\", \"what should I do next to get started?\", \"am I set up?\").", arguments: {}, slots: {} },
  { id: "reports.morning_note", tryIt: { say: "What should I look at this morning?" }, describes: "What is worth knowing about the business this morning (\"anything I should know this morning?\", \"what should I look at today?\", \"morning note\", \"anything to watch?\"): the few margin suggestions and supplier price rises from the last few days, each with its evidence, or nothing when there is nothing.", arguments: {}, slots: {}, asOf: true },
  { id: "reports.margin_suggestions", describes: "What could be done to improve the margin on the sale the person is looking at (\"what can we do to increase this?\", \"anything I should look at on this job?\", \"any advice on this one?\", \"is there anything I should do about it?\", \"what should I change?\"): advice as short suggestions from the business's own history, each with its evidence. Only when they are on an invoice or a job.", arguments: {}, slots: {}, asOf: true, scope: { invoice: "documentId", job: "jobId" } },
  { id: "reports.price_change", describes: "Whether what suppliers charge has gone up or down: each product's latest buying price against the time before, per supplier (\"has the price of vinyl gone up?\", \"which supplier prices changed?\").",
    arguments: { item: "a product, only if the person named one" }, slots: { item: { kind: "item", optional: true } } },
  { id: "reports.aged_receivables", tryIt: { say: "Who is late paying me?", after: "invoice" }, describes: "Who owes the business money across the whole business, by how late it is (not due, 1 to 30 days, 31 to 60, 61 to 90, over 90), per customer, the one who owes most first, with the invoices behind each (\"who is overdue?\", \"how old is what we are owed?\"). For one named customer use receivables.query.", arguments: {}, slots: {}, asOf: true },
  { id: "reports.aged_payables", describes: "What the business owes its suppliers across the whole business, by how late it is, per supplier, with the bills behind each (\"what do we owe suppliers?\", \"which bills are overdue?\").", arguments: {}, slots: {}, asOf: true },
  { id: "reports.job_profit", describes: "What every job earned and cost, and its margin, across the whole business (\"which jobs made money?\", \"profit by job\"). For the margin of one invoice or job the person is looking at use reports.margin.", arguments: {}, slots: {}, asOf: true },
  { id: "reports.change", describes: "This month so far (or last month) against the month before: what came in, what went out and the profit, and how each moved (\"how are we doing against last month?\", \"is this month better?\").", arguments: { period: "this_month or last_month; leave it out for this month so far" }, slots: { period: { kind: "month", optional: true } } },
  { id: "reports.monthly", describes: "Month by month figures for the last few months, so the trend can be seen (\"how have the last six months gone?\", \"is turnover going up?\").", arguments: { months: "how many months, a whole number from 2 to 12, only if the person said; otherwise leave it out" }, slots: { months: { kind: "whole", min: 2, max: 12, optional: true } }, asOf: true },
  { id: "reports.customer_sales", describes: "Who the best customers are: what each customer was invoiced this year so far, biggest first, with what is paid and owing.", arguments: {}, slots: {}, asOf: true },
  { id: "party.overview", describes: "How a customer is doing, in one answer: what they owe, open quotations, jobs, open cases, where they came from and their latest messages (\"how is Dube doing?\", \"tell me about Smith\").",
    arguments: { customer: "the customer's name as the person said it" }, slots: { customer: { kind: "customer", param: "partyId" } }, asOf: true },
  { id: "capacity.find", describes: "Who is free, booked or off over the next two weeks: each installer's days, jobs with a date and nobody on them, and any clash (booked on a day off, or two jobs in one day).", arguments: {}, slots: {}, asOf: true },
  { id: "assets.find", describes: "Look up what the business owns and keeps going (vans, machines, tools) and when each is next due for a service.",
    arguments: { status: "retired only if the person asked for the ones taken out of use; otherwise leave it out", words: "a name, a registration or a few words to look for, only if the person gave some" },
    slots: { status: { kind: "enum", param: "status", values: ["retired"], optional: true }, words: { kind: "text", param: "q", max: 200, optional: true } } },
  { id: "asset.register", describes: "Register something the business owns and keeps going: a van, a machine, a tool (it is only proposed; a person approves it).",
    arguments: { name: "what it is called, as the person said it (the Hilux, the table saw)", kind: "one of vehicle, machine, tool, other", identifier: "a registration or serial number, only if the person gave one" },
    slots: { name: { kind: "text", param: "name", max: 120 }, kind: { kind: "enum", param: "kind", values: ["vehicle", "machine", "tool", "other"] }, identifier: { kind: "text", param: "identifier", max: 60, optional: true } },
    write: { build: (w) => ({ name: w.name, kind: w.kind, ...(w.identifier ? { identifier: w.identifier } : {}) }) } },
  { id: "party.create", tryIt: { say: "Add Naidoo Interiors as a customer" }, describes: "Add a new customer or supplier (it is only proposed; a person approves it).",
    arguments: { name: "the name as the person said it", role: "customer or supplier", kind: "person if the name is a person's name (a first and last name), organisation if it is a business; leave it out if unsure", email: "only if the person gave one", phone: "only if the person gave one" },
    slots: { name: { kind: "text", param: "name" }, role: { kind: "enum", param: "role", values: ["customer", "supplier"] }, kind: { kind: "enum", param: "kind", values: ["person", "organisation"], optional: true }, email: { kind: "text", param: "email", optional: true }, phone: { kind: "text", param: "phone", optional: true } },
    write: { build: (w) => ({ kind: w.kind ?? "organisation", name: w.name, roles: [w.role], ...(w.email || w.phone ? { contact: { ...(w.email ? { email: w.email } : {}), ...(w.phone ? { phone: w.phone } : {}) } } : {}) }) } },
];

export const speechFor = (id: string): Speech | undefined => SPEECH.find((s) => s.id === id);
declareTryIts(SPEECH);
