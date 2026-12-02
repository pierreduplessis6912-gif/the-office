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

/** The kinds of word a model may supply. Each is checked by the runner, never by the model. */
export type Slot =
  | { kind: "text"; param: string; max?: number; optional?: true }                    // plain words, passed on as a parameter
  | { kind: "enum"; param: string; values: readonly string[]; optional?: true; said?: true }   // one of a fixed list; with said, the SENTENCE must also say it (how something was paid is never a guess)
  | { kind: "customer"; param: "partyId" | "partyName"; optional?: true }             // a customer, by name: resolved by the engine (ambiguous: asks; none: says so)
  | { kind: "supplier"; optional?: true; addFirst?: true }                                             // a supplier, by name: resolved to supplierId by the engine (ambiguous: asks; none: says so)
  | { kind: "item"; optional?: true }                                                 // a stock item, by name or code: resolved to itemId by the engine (ambiguous: asks; none: says so)
  | { kind: "cents"; optional?: true }                                                // a whole number of cents, at least 1 and at most R10,000,000; a sentence that says minus or negative gives none
  | { kind: "flag"; optional?: true }                                                 // the JSON boolean true
  | { kind: "quantity"; allowZero?: true; optional?: true }                           // a plain number, to at most three decimals, stored as thousandths; a sentence that says minus or negative gives none
  | { kind: "place"; optional?: true; always?: true }                                 // a place (a van, the shed), resolved to locationId; with always, a place NOT named is still worked out (the only place, or where the item is held)
  | { kind: "day"; optional?: true }                                                  // today, tomorrow or a weekday, which the sentence itself must say; a date said any other way is not understood
  | { kind: "week"; optional?: true }                                                 // this_week, next_week or overdue, worked out from today
  | { kind: "month"; optional?: true }                                                // this_month or last_month, worked out from today into {from, to}
  | { kind: "range"; optional?: true };                                               // a month or a financial year, worked out from the books' own year end

export interface BuildContext { env: Env; member: Member; today: string; names: Record<string, string> }
/** A build may answer "ask this instead" rather than a payload: said in words to the person, nothing held. */
export const askInstead = (code: string, message: string) => ({ askInstead: { code, message } });
const addDays = (iso: string, n: number): string => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const SUPPLIER_PAY_METHODS = ["eft", "cash", "card", "cheque", "other"] as const;

export interface Speech {
  id: string;
  describes: string;
  /** exactly what the model is shown for each word */
  arguments: Record<string, string>;
  slots: Record<string, Slot>;
  /** a read gets the date as asOf when true */
  asOf?: true;
  /** a WRITE: builds the engine's payload from the validated words; the contract checks it again. Absent for a read. */
  write?: { build: (values: Record<string, string | number | boolean>, ctx: BuildContext) => unknown | Promise<unknown> };
  /** a write the sentence itself must say (a model never acts on a sentence that only asked) */
  mustSay?: RegExp;
  /** a read this member may use when ANY of these permissions is held (instead of the contract's own list) */
  anyOf?: readonly string[];
}

const FIN_PERIODS = "this_month, last_month, this_financial_year or last_financial_year: required";
const CATEGORY_SAYS = `one of ${EXPENSE_CATEGORIES.join(", ")}, only if the person said`;

export const ORDER_STATUS_WORDS = ["open", "part_received", "received", "cancelled", "outstanding"] as const;
export const BILL_STATUS_WORDS = ["unpaid", "part_paid", "paid", "voided", "outstanding"] as const;
export const JOB_DAY_WORDS = ["today", "tomorrow", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export const JOB_PERIODS = ["this_week", "next_week", "overdue"] as const;
const ITEM_SAYS = "the product name only (or its code), as the person said it, without the unit or a quantity (screws, not boxes of screws)";

export const SPEECH: readonly Speech[] = [
  { id: "receivables.query", describes: "How much a customer owes the business.", arguments: { customer: "the customer's name, as the person said it" }, slots: { customer: { kind: "customer", param: "partyName" } } },
  { id: "parties.find", describes: "Look up customers or suppliers by name.", arguments: { name: "part of the name, only if the person gave one", role: "customer or supplier, only if the person said which" },
    slots: { name: { kind: "text", param: "name", optional: true }, role: { kind: "enum", param: "role", values: ["customer", "supplier"], optional: true } } },
  { id: "quotations.find", describes: "Look up the quotations made for a customer, or all of them.", arguments: { customer: "the customer's name, only if the person gave one" }, slots: { customer: { kind: "customer", param: "partyId", optional: true } } },
  { id: "expenses.find", describes: "Look up expenses the business has recorded.", arguments: { category: CATEGORY_SAYS, period: "this_month or last_month, only if the person said" },
    slots: { category: { kind: "enum", param: "category", values: EXPENSE_CATEGORIES, optional: true }, period: { kind: "month", optional: true } } },
  { id: "stock.reorder_suggestions", describes: "What stock needs to be reordered.", arguments: {}, slots: {} },
  { id: "goods.unbilled", describes: "Goods that have been received but not yet invoiced by the supplier.", arguments: {}, slots: {} },
  { id: "vat.summary", describes: "The VAT position for a month.", arguments: { period: "this_month or last_month: required" }, slots: { period: { kind: "month" } } },
  { id: "ledger.profit_and_loss", describes: "Profit and loss for a month: what the business earned, what it cost and what it spent, and the profit.", arguments: { period: FIN_PERIODS }, slots: { period: { kind: "range" } } },
  { id: "ledger.cash_flow", describes: "Cash flow for a month: what came into the bank and cash and what went out.", arguments: { period: FIN_PERIODS }, slots: { period: { kind: "range" } } },
  { id: "ledger.cash_flow_indirect", describes: "Why cash changed over a period, starting from profit: adjusted for what customers owe, stock and what is owed to suppliers.", arguments: { period: FIN_PERIODS }, slots: { period: { kind: "range" } } },
  { id: "ledger.bank_accounts", describes: "How much is in each bank account: the main account and any others such as savings or a card.", arguments: {}, slots: {} },
  { id: "ledger.balance_sheet", describes: "What the business owns and owes today (the balance sheet).", arguments: {}, slots: {}, asOf: true },
  { id: "stock.on_hand", describes: "How much of a stock item the business has, or all the stock.", arguments: { item: `only if they named one: ${ITEM_SAYS}` }, slots: { item: { kind: "item", optional: true } } },
  { id: "prices.find", describes: "What a stock item sells for.", arguments: { item: ITEM_SAYS }, slots: { item: { kind: "item" } } },
  { id: "purchase_orders.find", describes: "Look up the purchase orders placed with a supplier, or all of them.", arguments: { supplier: "the supplier's name, only if the person gave one", status: `one of ${ORDER_STATUS_WORDS.join(", ")}, only if the person said` },
    slots: { supplier: { kind: "supplier", optional: true }, status: { kind: "enum", param: "status", values: ORDER_STATUS_WORDS, optional: true } } },
  { id: "supplier_invoices.find", describes: "Look up the bills received from a supplier, or all of them.", arguments: { supplier: "the supplier's name, only if the person gave one", status: `one of ${BILL_STATUS_WORDS.join(", ")}, only if the person said` },
    slots: { supplier: { kind: "supplier", optional: true }, status: { kind: "enum", param: "status", values: BILL_STATUS_WORDS, optional: true } } },
  { id: "jobs.find", describes: "What jobs are on: this week, next week, the overdue ones, or a customer's jobs.", arguments: { customer: "the customer's name, only if the person gave one", period: "this_week, next_week or overdue, only if the person said" },
    slots: { customer: { kind: "customer", param: "partyId", optional: true }, period: { kind: "week", optional: true } }, asOf: true },
  { id: "job.create", describes: "Make a new job for a customer (it is only proposed; a person approves it).",
    arguments: { customer: "the customer's name, as the person said it", description: "the work, in a few words, as the person said it (lounge floor)", site: "the site address, only if the person said", when: `only if the person said a day: one of ${JOB_DAY_WORDS.join(", ")}` },
    slots: { description: { kind: "text", param: "description", max: 200 }, site: { kind: "text", param: "site", max: 200, optional: true }, when: { kind: "day", optional: true }, customer: { kind: "customer", param: "partyId" } },
    write: { build: (v) => ({ partyId: v.customer, description: v.description, ...(v.site !== undefined ? { siteAddress: v.site } : {}), ...(v.when !== undefined ? { scheduledOn: v.when } : {}) }) } },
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
  { id: "expense.record", describes: "Record something the business bought and has already paid for (it is only proposed; a person approves it).",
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
  { id: "party.create", describes: "Add a new customer or supplier (it is only proposed; a person approves it).",
    arguments: { name: "the name as the person said it", role: "customer or supplier", kind: "person if the name is a person's name (a first and last name), organisation if it is a business; leave it out if unsure", email: "only if the person gave one", phone: "only if the person gave one" },
    slots: { name: { kind: "text", param: "name" }, role: { kind: "enum", param: "role", values: ["customer", "supplier"] }, kind: { kind: "enum", param: "kind", values: ["person", "organisation"], optional: true }, email: { kind: "text", param: "email", optional: true }, phone: { kind: "text", param: "phone", optional: true } },
    write: { build: (w) => ({ kind: w.kind ?? "organisation", name: w.name, roles: [w.role], ...(w.email || w.phone ? { contact: { ...(w.email ? { email: w.email } : {}), ...(w.phone ? { phone: w.phone } : {}) } } : {}) }) } },
];

export const speechFor = (id: string): Speech | undefined => SPEECH.find((s) => s.id === id);
