// The engine's refusals. Each has a stable CODE: the code is what callers, tests and the conversation layer branch on, the message is for people. A refusal never changes anything.
export type EngineErrorCode =
  | "invalid_input"          // the request is malformed: a missing field, a date that is not a date, a blank reason
  | "ledger_unbalanced"       // a journal entry whose debits and credits differ (never written)
  | "ledger_unmapped"         // the ledger has no account for a role the posting needs
  | "invalid_amount"         // money, a quantity or a rate that is not a whole number in the allowed range (floats and text are refused, never coerced)
  | "amount_out_of_range"    // a result that cannot be held exactly (beyond 2^53): refused, never rounded
  | "not_found"              // the record it points at does not exist in this business
  | "not_effective"          // the record exists but has been reversed (or hangs off something that has been)
  | "already_reversed"       // it was reversed already: nothing is reversed twice
  | "has_dependents"         // it still has effective records hanging off it; reverse those first
  | "over_allocated"         // more than the payment still has, or more than the document still owes
  | "currency_mismatch"      // a payment in one currency is never allocated to a document in another
  | "stale"                  // the record changed since the person looked at it: an approval or a save is only for the version it showed
  | "invalid_state"          // valid in form, but the facts do not allow it now (a closed draft, an incomplete draft)
  | "material_open"          // a job cannot be marked done while nobody has said what became of material its quotation needs (job-ready.ts): the app asks it, line by line
  | "duplicate"              // another customer or supplier already has that name (ignoring case and spacing): edit the existing record instead of making a second
  | "period_locked"           // the document is dated on or before the tax lock date: date it in the open period
  | "already_executed";      // this approval has been executed already: it cannot record twice

export class EngineError extends Error {
  readonly code: EngineErrorCode;
  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.name = "EngineError";
    this.code = code;
  }
}
