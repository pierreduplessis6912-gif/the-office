// WHAT THE ASSISTANT MAY BE ASKED, DECLARED AS DATA (docs/BLOCKS.md, block 2). Adding a capability to the conversation means adding ONE entry here: its description for the model, the words it takes (each with a KIND), and for a write how the
// engine's own payload is built from them. There is NO per-capability handler: one generic runner (interpret.ts runSpeech) reads the arguments by kind, resolves names with the engine's own resolvers, works dates out from today, and then goes through
// the same door as every other client (invokeRead, or proposeCapabilityAs: validated by the contract, permission-checked, HELD for a person to approve). Who may use an entry is NOT written here: it is whatever the capability's own contract says.
// A model supplies words only. It can never supply an id, a tax rate, a date or a field the entry does not list: any such call is "not understood" (the generic safety suite, tools/engine-speech-safety.test.js, runs that against EVERY entry).
import { EXPENSE_CATEGORIES } from "./expenses";

/** The kinds of word a model may supply. Each is checked by the runner, never by the model. */
export type Slot =
  | { kind: "text"; param: string; max?: number; optional?: true }                    // plain words, passed on as a parameter
  | { kind: "enum"; param: string; values: readonly string[]; optional?: true }       // one of a fixed list
  | { kind: "customer"; param: "partyId" | "partyName"; optional?: true }             // a customer, by name: resolved by the engine (ambiguous: asks; none: says so)
  | { kind: "month"; optional?: true }                                                // this_month or last_month, worked out from today into {from, to}
  | { kind: "range"; optional?: true };                                               // a month or a financial year, worked out from the books' own year end

export interface Speech {
  id: string;
  describes: string;
  /** exactly what the model is shown for each word */
  arguments: Record<string, string>;
  slots: Record<string, Slot>;
  /** a read gets the date as asOf when true */
  asOf?: true;
  /** a WRITE: builds the engine's payload from the validated words; the contract checks it again. Absent for a read. */
  write?: { build: (words: Record<string, string>, today: string) => unknown };
  /** a read this member may use when ANY of these permissions is held (instead of the contract's own list) */
  anyOf?: readonly string[];
}

const FIN_PERIODS = "this_month, last_month, this_financial_year or last_financial_year: required";
const CATEGORY_SAYS = `one of ${EXPENSE_CATEGORIES.join(", ")}, only if the person said`;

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
  { id: "party.create", describes: "Add a new customer or supplier (it is only proposed; a person approves it).",
    arguments: { name: "the name as the person said it", role: "customer or supplier", kind: "person if the name is a person's name (a first and last name), organisation if it is a business; leave it out if unsure", email: "only if the person gave one", phone: "only if the person gave one" },
    slots: { name: { kind: "text", param: "name" }, role: { kind: "enum", param: "role", values: ["customer", "supplier"] }, kind: { kind: "enum", param: "kind", values: ["person", "organisation"], optional: true }, email: { kind: "text", param: "email", optional: true }, phone: { kind: "text", param: "phone", optional: true } },
    write: { build: (w) => ({ kind: w.kind ?? "organisation", name: w.name, roles: [w.role], ...(w.email || w.phone ? { contact: { ...(w.email ? { email: w.email } : {}), ...(w.phone ? { phone: w.phone } : {}) } } : {}) }) } },
];

export const speechFor = (id: string): Speech | undefined => SPEECH.find((s) => s.id === id);
