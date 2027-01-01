// What a person is approving, in plain words (docs/decisions/approval-cards.md). One place turns any held engine action into a title and lines, so every client shows the same card and a new capability gets one without new app code.
// THE RULE: nothing in the payload is dropped quietly. A field is either drawn, or it is in INTERNAL (bookkeeping a person cannot act on), or it is replaced by a fuller form of the same thing (SHOWN_BY). A field nobody has thought of is
// drawn from its own name. It reads and formats; it decides nothing and records nothing.
import { saidBefore } from "./moments";
import type { Env } from "../types";
import { permissionsFor, type EnginePermission } from "./permissions";
import { bankAccounts } from "./bank-accounts";
import { STANDARD_RATE_BP, businessProfile } from "./business";
import { readDraft } from "./drafts";
import { EngineError } from "./errors";
import { handoverCard, invoiceStock, STOCK_ANSWERS, type HandoverInput, type InvoiceStock } from "./sale-stock";
import { editableFields, type CardField } from "./card-edit";
import { arrivalWords, fillChoices, PLACES, type ArrivalInput, type ArrivalPlanLine } from "./deliveries";
import { PAPER, pagesOf, paperCard, paperChoices, placeLabel, type PaperInput } from "./papers";
import { seenMark } from "./seen";
import type { PriceListInput } from "./price-list";
import { priceListCard, systemCard } from "./product-cards";
import type { SystemInput } from "./product-systems";
import { sortCard } from "./sort-capability";
import type { SortInput } from "./sorts";
import type { PayAccount } from "./brand";
import { claimOfAction } from "./pay-claims";
import { reportOfAction } from "./sign-off";
import { accountLines, payWarning } from "./pay-to";
import { orderCard, type OrderAllInput } from "./quote-order";
import { kindsOnCard, photoWords, type PhotoKind, type PhotoOf } from "./delivery-photos";
import { itemProfile } from "./stock";
import { materialCard, sourcedCard, type JobMaterialInput } from "./job-material";
import { stockOrderCard, type StockOrderInput } from "./stock-order";
import { checkPricesAre, lineWords, quoteTotals, spokenCard, spokenChoices, type SpokenQuote } from "./spoken-quote";
import { quotationLines, quotationSummary } from "./quotations";
import { offerOf, optionName, type OtherOption } from "./quote-other";
import type { QuotePhoto } from "./quote-photos";
import { madeOf } from "./quote-reopen";
import { documentTotals } from "./money";
import { jobOrThrow, type SnagChange, type SnagInput, type SnagClose } from "./jobs";
import { closeLines, needKey, needLines } from "./snag-needs";
const QUOTE = "engine.quotation.create";

/** [at] is where in the payload the line comes from; [edit] the fields of it a person may correct on the card (card-edit.ts). */
export interface CardLine { label: string; value: string; at?: string; edit?: CardField[] }
/** [photos]: the kept photos on a delivery, which can take more. [paper]: the photographed paper the whole card was read from (papers.ts), drawn above the lines so the two can be compared; [pages]: all its pages in order. */
export interface HeldCard { title: string; lines: CardLine[]; /** Another road that may fit better, only offered (sale-stock.ts). */ instead?: InvoiceStock["instead"]; photos?: number[]; /** What each photo shows, and what one can be said to show (delivery-photos.ts). */ photoLabels?: Record<string, string>; photoKinds?: PhotoKind[]; paper?: number; pages?: number[] }
type Obj = Record<string, unknown>;
const one = <T>(env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).first<T>();
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

/** Bookkeeping: version stamps the engine checks for itself, rounding left over from a unit (the entered and the stock quantity are both drawn), and the indexes that tie a line to an item or to an order line (the lines themselves, and any difference from the order, are drawn). */
export const INTERNAL: readonly string[] = ["basedOn", "expectedVersion", "lineItems", "made", /* drawn by offerCard: */ "other", "photos", "photoOf", "option", "listedPrice", "orderLineNo", "roundingMicro", "costRoundingMicro", "currency"];
/** Per action: a field that is not drawn because another field of the same payload says the same thing more fully. */
export const SHOWN_BY: Record<string, Record<string, string>> = {
  "engine.stock.count": { lines: "variances" },
  "engine.stock.receive_delivery": { lines: "plan" }, "engine.delivery.arrive": { lines: "plan" },
  "engine.quotation.link_lines": { lines: "links" },
};

export const TITLES: Record<string, string> = {
  "engine.payment.record": "Record a payment", "engine.payment.correct": "Correct a payment", "engine.invoice.issue": "Issue an invoice", "engine.party.create": "Add a customer or supplier", "engine.party.edit": "Change a customer or supplier",
  "engine.quotation.create": "Make a quotation", "engine.quotation.revise": "Change a quotation", "engine.quotation.take_option": "Use this option as the quotation", "engine.quotation.reprice": "Change the prices on a quotation",
  "engine.quotation.link_lines": "Say which product a line is", "engine.quotation.accept": "Mark a quotation accepted", "engine.quotation.invoice": "Make an invoice from a quotation", "engine.quotation.order": "Order the material for a quotation", "engine.credit_note.issue": "Issue a credit note", "engine.business.profile.set": "Change the business details",
  "engine.business.brand.set": "Change how your documents look", "engine.business.card.set": "Change your business card", "engine.tax_lock.set": "Lock the tax period", "engine.books_lock.set": "Lock the books", "engine.bank_statement.import": "Bring in a bank statement",
  "engine.parties.import": "Add a list of customers or suppliers", "engine.items.import": "Add a list of products", "engine.bank_match.confirm": "Match bank lines to the books", "engine.bank_match.undo": "Undo a bank match",
  "engine.year_end.set": "Set where the financial year ends", "engine.bank_account.add": "Add a bank account", "engine.bank.transfer": "Move money between your accounts", "engine.year.close": "Close the financial year", "engine.year.reopen": "Reopen a closed year",
  "engine.journal.post": "Post a journal", "engine.opening.balances": "Set the opening balances", "engine.journal.reverse": "Reverse a journal", "engine.credit.apply": "Use a credit on an invoice", "engine.refund.record": "Refund credit",
  "engine.credit_note.void": "Cancel a credit note", "engine.debit_note.issue": "Issue a debit note", "engine.allocation.remove": "Take a payment off an invoice", "engine.refund.void": "Cancel a refund", "engine.payment.allocate": "Put a payment on an invoice",
  "engine.payment.refund": "Refund an overpayment", "engine.expense.record": "Record an expense", "engine.expense.void": "Cancel an expense", "engine.purchase_order.create": "Order from a supplier", "engine.goods.receive": "Record a delivery", "engine.delivery.arrive": "A delivery arrived", "engine.paper.record": "A paper to file",
  "engine.purchase_order.cancel": "Cancel an order", "engine.supplier_invoice.record": "Record a supplier bill", "engine.supplier_invoice.void": "Cancel a supplier bill", "engine.supplier_payment.record": "Pay a supplier",
  "engine.stock.count": "Record a stock count", "engine.stock.receive_delivery": "Put a delivery into stock", "engine.stock.write_down": "Write stock down", "engine.job.create": "Make a job", "engine.job.schedule": "Schedule a job",
  "engine.job.assign": "Put someone on a job", "engine.job.place": "Where the job is", "engine.job.cancel": "Cancel a job", "engine.job.complete": "Mark a job done", "engine.job.snag_raise": "Note a snag", "engine.job.log_time": "Log time on a job", "engine.job.time_void": "Remove logged time",
  "engine.job.snag_close": "The snag is put right", "engine.job.snag_change": "Change a snag", "engine.job.link": "Tie money to a job", "engine.supplier_prices.import": "Record a supplier's price list", "engine.price_list.load": "Load a supplier's price list", "engine.item.system": "Record what goes with a product", "engine.item.sort": "The same sort of thing",
  "engine.lead.create": "Note a new lead", "engine.lead.advance": "Move a lead along", "engine.lead.win": "A lead became a customer", "engine.lead.lose": "A lead did not go ahead", "engine.lead.edit": "Correct a lead",
  "engine.case.edit": "Correct a service case", "engine.asset.edit": "Correct a vehicle or tool", "engine.case.open": "Open a service case", "engine.case.assign": "Put someone on a service case", "engine.case.resolve": "Close a service case",
  "engine.asset.register": "Add a vehicle or tool", "engine.asset.service": "Record a service", "engine.asset.retire": "A vehicle or tool is gone", "engine.timeoff.record": "Record time off", "engine.timeoff.cancel": "Cancel time off",
  "engine.item.create": "Add a stock item", "engine.item.revise": "Change a stock item", "engine.item.price": "Set a selling price", "engine.location.create": "Add a place for stock", "engine.stock.receive": "Put goods into stock",
  "engine.stock.issue": "Take stock out", "engine.stock.order": "Order what is needed", "engine.job.load": "Load the job", "engine.job.returned": "What came back", "engine.sale.handover": "Hand over what was invoiced", "engine.job.sourced": "Got it locally", "engine.stock.transfer": "Move stock", "engine.stock.relot": "Split a lot", "engine.stock.adjust": "Adjust stock", "engine.stock.reverse": "Undo a stock movement", "engine.stock.reserve": "Set stock aside",
  "engine.stock.release": "Let go of stock set aside", "engine.stock.return": "Take returned goods back",
};

const LABELS: Record<string, string> = {
  partyId: "Customer", supplierId: "Supplier", preferredSupplierId: "Usual supplier", assigneeId: "Person", workerId: "Person", itemId: "Item", locationId: "Place", fromLocationId: "From", toLocationId: "To", documentId: "Document", invoiceId: "Invoice", quotationId: "Quotation",
  orderId: "Order", receiptId: "Delivery", billId: "Bill", expenseId: "Expense", creditNoteId: "Credit note", jobId: "Job", leadId: "Lead", caseId: "Service case", assetId: "Vehicle or tool", bankAccountId: "Bank account", fromAccountId: "From", toAccountId: "To",
  paymentId: "Payment", movementId: "Payment", forDocumentId: "For", forRef: "For", jobRef: "For", scenarioId: "Option",
  amountMinor: "Amount", amountPaidMinor: "Amount paid", unitPriceMinor: "Price each", unitCostMinor: "Cost each", costMinor: "Cost", retailMinor: "Retail price", valueMinor: "Value", landedMinor: "Freight and other costs", landedKind: "Kind of cost", bankMinor: "In the bank", cashMinor: "Cash",
  rateMinor: "Rate an hour", hourlyRateMinor: "Costs you an hour", estimateMinor: "Estimate", openingMinor: "Opening balance", closingMinor: "Closing balance", debitMinor: "Debit", creditMinor: "Credit",
  quantityMilli: "Quantity", reorderLevelMilli: "Reorder at", reorderQtyMilli: "Reorder this much", unitsMilli: "Holds", countedMilli: "Counted", coverageMilli: "Covers",
  issuedOn: "Date", occurredOn: "Date", paidOn: "Date paid", incurredOn: "Date", orderedOn: "Order date", expectedOn: "Expected", receivedOn: "Date", invoicedOn: "Bill date", dueOn: "Due", validUntil: "Valid until", depositPercent: "Deposit", scheduledOn: "First day", endsOn: "Last day", weekends: "Weekends too", refundedOn: "Date", countedOn: "Counted on",
  voidedOn: "Date", cancelledOn: "Date", appliedOn: "Date", allocatedOn: "Date", movedOn: "Date", adjustedOn: "Date", reversedOn: "Date", releasedOn: "Date", returnedOn: "Date", relottedOn: "Date", writtenDownOn: "Date", reservedOn: "Date", workedOn: "Date", on: "Date", lockDate: "Up to",
  effectiveFrom: "From", from: "From", to: "To", yearEnd: "Year ending", since: "Since", expiresOn: "Use by",
  method: "Paid by", allocate: "Pays", taxInvoiceHeld: "Tax invoice held", amountsIncludeTax: "Amounts include VAT", supplierInvoiceNumber: "Their invoice number", receiptRef: "Receipt", vatNumber: "VAT number", vatRegistered: "VAT registered", legalName: "Business name",
  sku: "Code", unitCode: "Standard unit code", paymentTermsDays: "Payment term", serviceEveryDays: "Service every", marginPercent: "Margin", usualMarginPercent: "Usual margin", wastagePercent: "Wastage", siteAddress: "Site", description: "What", addRoles: "Now also", removeRoles: "No longer", roles: "Role",
  tracksLots: "Kept in lots", tracksSerials: "Has serial numbers", fromLot: "From lot", toLot: "To lot", complete: "Counted everything here", varianceAccepted: "Difference accepted", evidence: "What shows it", identifier: "Registration or serial number", creditNote: "Credit note", capital: "Bought to keep (an asset)",
  pricesAre: "The prices", name: "Name", phone: "Phone", email: "Email", contactPerson: "Person to ask for", mapPin: "The exact spot on the map", reviewLink: "Your Google rating link", careText: "Looking after the work", warrantyText: "Your warranty", arrivedMilli: "Arrived", badMilli: "Damaged or wrong", fate: "What happened to those", deliveryNote: "Delivery note number",
  picture: "Your printed card", live: "Can be opened by anybody with the link", headline: "The line under the name", area: "Where you work", hours: "When you are open", person: "Person", role: "What they do", whatsapp: "WhatsApp number", showAddress: "Show the business address", hideEmail: "Leave the email off", accentColour: "Colour",
  replacement: "Change to", direction: "Change", carriedFromMinor: "Worth before", carriedToMinor: "Worth after", shareMinor: "Down by", moveId: "Movement", issueMoveId: "Taken out", allocationId: "Payment", timeId: "Time logged", bookMilli: "The books say", stage: "Now", companions: "Goes with", listName: "List", supplierCode: "Their code", packs: "Pack sizes", minutes: "Time", inUnit: "Counted in",
};
const words = (key: string): string => {
  const s = key.replace(/(Minor|Milli|Id)$/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : key;
};
export const labelOf = (key: string, type = ""): string => (key === "partyId" && type.startsWith("engine.timeoff.") ? "Person" : key === "partyId" && type === "engine.party.edit" ? "Customer or supplier" : key === "amountMinor" && type === "engine.stock.write_down" ? "Write down by" : LABELS[key] ?? words(key));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dateWords = (v: string): string => `${Number(v.slice(8, 10))} ${MONTHS[Number(v.slice(5, 7)) - 1]} ${v.slice(0, 4)}`;
const minutesWords = (m: number): string => (m % 60 === 0 ? `${m / 60} h` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
const amount = (milli: number): string => String(milli / 1000);
const money = (minor: number, currency: unknown): string => {
  const [whole, rest] = (Math.abs(minor) / 100).toFixed(2).split(".");
  return `${minor < 0 ? "-" : ""}${typeof currency === "string" && currency !== "ZAR" ? `${currency} ` : "R"}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${rest}`;
};
const MAX_ROWS = 40;   // a longer list says how many more there are; it never just stops

/** Reads the names behind record numbers. A name the viewer may not see, or one that is gone, stays a number. */
class Names {
  private cache = new Map<string, string | null>();
  constructor(private env: Env, private can: (p: EnginePermission) => boolean) {}
  private async get(key: string, read: () => Promise<string | null | undefined>): Promise<string | null> {
    if (!this.cache.has(key)) { let v: string | null = null; try { v = (await read()) ?? null; } catch { v = null; } this.cache.set(key, v); }
    return this.cache.get(key)!;
  }
  party(id: number) { return this.can("party.read") || this.can("party.manage") ? this.get(`party/${id}`, async () => (await one<{ name: string }>(this.env, "SELECT name FROM eng_party WHERE id = ?", id))?.name) : Promise.resolve(null); }
  item(id: number) { return this.get(`item/${id}`, async () => { const i = await one<{ name: string; now: string | null }>(this.env, "SELECT i.name, (SELECT json_extract(e.payload_json, '$.name') FROM eng_event e WHERE e.type = 'item.revised' AND json_extract(e.payload_json, '$.itemId') = i.id AND json_extract(e.payload_json, '$.name') IS NOT NULL ORDER BY e.id DESC LIMIT 1) AS now FROM eng_item i WHERE i.id = ?", id); return i?.now ?? i?.name; }); }
  unit(id: number) { return this.get(`unit/${id}`, async () => (await one<{ unit: string }>(this.env, "SELECT unit FROM eng_item WHERE id = ?", id))?.unit); }
  place(id: number) { return this.get(`place/${id}`, async () => (await one<{ name: string }>(this.env, "SELECT name FROM eng_location WHERE id = ?", id))?.name); }
  account(id: number) { return this.get(`account/${id}`, async () => (await bankAccounts(this.env)).find((a) => a.id === id)?.name); }
  /** Whose job it is. */
  ownerOf(jobId: number) { return this.get(`jobof/${jobId}`, async () => { const j = await one<{ party_id: number }>(this.env, "SELECT party_id FROM eng_job WHERE id = ?", jobId); return j ? this.party(Number(j.party_id)) : null; }); }
  made(table: "eng_job" | "eng_lead" | "eng_case" | "eng_asset", field: "name" | "description", id: number) { return this.get(`${table}/${id}`, async () => (await one<{ v: string }>(this.env, `SELECT json_extract(e.payload_json, '$.${field}') AS v FROM ${table} t JOIN eng_event e ON e.id = t.event_id WHERE t.id = ?`, id))?.v); }
  documentParty(id: number) { return one<{ party_id: number; direction: string }>(this.env, "SELECT party_id, direction FROM eng_document WHERE id = ?", id); }
  document(id: number) { return this.get(`document/${id}`, async () => { const d = await one<{ kind: string; number: number | null }>(this.env, "SELECT d.kind, n.number FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.id = ?", id); return d ? `${words(d.kind)} #${d.number ?? id}` : null; }); }
  /** Things that live only as an event (a snag, a hold, logged time, an option): said by what the event recorded. */
  private event(id: number, say: (p: Obj) => Promise<string | null> | string | null) { return this.get(`event/${id}`, async () => { const e = await one<{ payload_json: string }>(this.env, "SELECT payload_json FROM eng_event WHERE id = ?", id); return e ? await say(JSON.parse(e.payload_json) as Obj) : null; }); }
  snag(id: number) { return this.event(id, (p) => (typeof p.note === "string" ? p.note : null)); }
  option(id: number) { return this.event(id, (p) => (typeof p.name === "string" ? p.name : null)); }
  time(id: number) { return this.event(id, (p) => (isInt(p.minutes) && typeof p.workedOn === "string" ? `${minutesWords(p.minutes)} on ${dateWords(p.workedOn)}` : null)); }
  hold(id: number) { return this.event(id, async (p) => (isInt(p.itemId) && isInt(p.quantityMilli) ? `${amount(p.quantityMilli)} ${(await this.unit(p.itemId)) ?? ""} of ${(await this.item(p.itemId)) ?? `#${p.itemId}`}${typeof p.forRef === "string" ? ` for ${p.forRef}` : ""}`.replace("  ", " ") : null)); }
  move(id: number) { return this.get(`move/${id}`, async () => { const m = await one<{ item_id: number; kind: string; quantity_milli: number; occurred_on: string }>(this.env, "SELECT item_id, kind, quantity_milli, occurred_on FROM eng_stock_move WHERE id = ?", id); return m ? `${amount(m.quantity_milli)} ${(await this.unit(m.item_id)) ?? ""} of ${(await this.item(m.item_id)) ?? `#${m.item_id}`}, ${m.kind === "receive" || m.kind.endsWith("_in") ? "in" : "out"} on ${dateWords(m.occurred_on)}` : null; }); }
  movement(id: number) { return this.get(`movement/${id}`, async () => { const m = await one<{ amount_minor: number; currency: string; occurred_on: string; party_id: number }>(this.env, "SELECT amount_minor, currency, occurred_on, party_id FROM eng_money_movement WHERE id = ?", id); if (!m) return null; const who = await this.party(m.party_id); return `${money(m.amount_minor, m.currency)} on ${dateWords(m.occurred_on)}${who ? `, ${who}` : ""}`; }); }
  allocation(id: number) { return this.get(`allocation/${id}`, async () => { const a = await one<{ amount_minor: number; document_id: number }>(this.env, "SELECT amount_minor, document_id FROM eng_allocation WHERE id = ?", id); return a ? `${money(a.amount_minor, null)} on ${(await this.document(a.document_id)) ?? `#${a.document_id}`}` : null; }); }
  bankLine(id: number) { return this.get(`bankline/${id}`, async () => { const l = await one<{ description: string; amount_minor: number; line_date: string }>(this.env, "SELECT description, amount_minor, line_date FROM eng_bank_line WHERE id = ?", id); return l ? `${l.description}, ${money(l.amount_minor, null)} on ${dateWords(l.line_date)}` : null; }); }
  lineOf(documentId: number, lineNo: number) { return this.get(`line/${documentId}/${lineNo}`, async () => { const l = await one<{ description: string; unit: string | null }>(this.env, "SELECT description, unit FROM eng_document_line WHERE document_id = ? AND line_no = ?", documentId, lineNo); return l ? JSON.stringify([l.description, l.unit ?? ""]) : null; }); }
}

const DOCUMENT_KEYS = ["quotationId", "orderId", "receiptId", "invoiceId", "documentId", "billId", "expenseId", "creditNoteId", "forDocumentId"];
async function nameOf(names: Names, key: string, id: number): Promise<string> {
  const number = `#${id}`;
  if (["partyId", "supplierId", "preferredSupplierId", "assigneeId", "workerId"].includes(key)) return (await names.party(id)) ?? number;
  if (key === "itemId") return (await names.item(id)) ?? number;
  if (["locationId", "fromLocationId", "toLocationId"].includes(key)) return (await names.place(id)) ?? number;
  if (DOCUMENT_KEYS.includes(key)) return (await names.document(id)) ?? number;
  if (["bankAccountId", "fromAccountId", "toAccountId"].includes(key)) return (await names.account(id)) ?? number;
  if (key === "jobId") { const what = await names.made("eng_job", "description", id), whose = what === null ? null : await names.ownerOf(id); return what === null ? number : whose ? `${what}, ${whose}` : what; }
  if (key === "leadId") return (await names.made("eng_lead", "name", id)) ?? number;
  if (key === "caseId") return (await names.made("eng_case", "description", id)) ?? number;
  if (key === "assetId") return (await names.made("eng_asset", "name", id)) ?? number;
  const more: Record<string, (n: number) => Promise<string | null>> = { snagId: (n) => names.snag(n), scenarioId: (n) => names.option(n), timeId: (n) => names.time(n), reservationId: (n) => names.hold(n), moveId: (n) => names.move(n), issueMoveId: (n) => names.move(n), movementId: (n) => names.movement(n), paymentId: (n) => names.movement(n), allocationId: (n) => names.allocation(n), bankLineId: (n) => names.bankLine(n) };
  return (await more[key]?.(id)) ?? number;
}

interface Where { currency: unknown; unit: string; documentId: number | null; type: string; hideCost: boolean; /** Every line carries the same VAT, so the totals say it once. */ oneRate?: boolean }
const COSTS = ["valueMinor", "unitCostMinor", "landedMinor", "amountMinor", "costMinor"];

/** One plain value. */
async function valueOf(names: Names, key: string, v: unknown, w: Where): Promise<string> {
  if (v === null && key === "mapPin") return "None";
  if (key === "mapPin" && typeof v === "string") return `Set, at ${v}`;
  if (v === null) return key === "assigneeId" ? "Nobody" : key === "scheduledOn" ? "No date" : /\.(edit|revise|correct)$/.test(w.type) ? "Cleared" : "None";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") {
    if (w.hideCost && COSTS.includes(key)) return "Not shown to you";
    if (key.endsWith("Minor")) return money(v, w.currency);
    if (key.endsWith("Milli")) return `${amount(v)}${w.unit ? ` ${w.unit}` : ""}`;
    if (key === "depositPercent") return v === 0 ? "None" : `${v}% to start`;
    if (key.endsWith("Percent")) return `${v}%`;
    if (key.endsWith("Bp")) return v === 0 ? "no VAT" : `VAT ${v / 100}%`;
    if (key.endsWith("Days")) return `${v} days`;
    if (key === "minutes") return minutesWords(v);
    if (key === "factorMicro") return `${v / 1_000_000}${w.unit ? ` ${w.unit}` : ""}`;
    if (key.endsWith("Id")) return nameOf(names, key, v);
    return String(v);
  }
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return dateWords(v);
    if (key === "allocate" && v === "oldest_first") return "The oldest first";
    if (key === "method" && v === "eft") return "EFT";
    if (key === "direction") return v === "in" ? "More" : v === "out" ? "Less" : v;
    return /^[a-z]+(?:_[a-z]+)+$/.test(v) ? v.replace(/_/g, " ") : v;
  }
  return "";
}

/** What was typed, when it was typed in another unit than the item's own: "3 Roll". */
const enteredWords = (v: unknown): string => (isObj(v) && isInt(v.quantityMilli) ? `${amount(v.quantityMilli)} ${String(v.unit ?? "")}`.trim() : "");

/** One row of a list as one line: what it is, then everything the row says about it. */
async function rowLine(names: Names, row: unknown, index: number, w: Where): Promise<CardLine> {
  if (!isObj(row)) return { label: `${index + 1}`, value: String(row) };
  if (w.oneRate && typeof row.description === "string" && isInt(row.quantityMilli) && isInt(row.unitPriceMinor)) return { label: row.description, value: lineWords({ description: row.description, quantityMilli: row.quantityMilli, unit: typeof row.unit === "string" ? row.unit : null, unitPriceMinor: row.unitPriceMinor }, money(row.unitPriceMinor, w.currency)) };   // a line of a quote, as people write it
  const used = new Set<string>();
  let label = "", unit = typeof row.unit === "string" ? row.unit : "";
  const take = (k: string): string => { used.add(k); return String(row[k]); };
  if (typeof row.description === "string") label = take("description");
  else if (typeof row.itemName === "string") { label = take("itemName"); used.add("itemId"); }
  else if (typeof row.name === "string") { label = take("name"); if (isInt(row.itemId)) used.add("itemId"); }
  const from = isInt(row.lineNo) ? row.lineNo : isInt(row.invoiceLineNo) ? row.invoiceLineNo : null;
  if (from !== null && w.documentId !== null) {
    const found = await names.lineOf(w.documentId, from);
    if (found) { const [d, u] = JSON.parse(found) as [string, string]; if (!label) label = d; if (!unit) unit = u; used.add("lineNo"); used.add("invoiceLineNo"); }
  }
  // "this line is that product" (quotation.link_lines): the line is the label and the product is the answer
  const said: string[] = [];
  if (from !== null && isInt(row.itemId) && !used.has("itemId") && row.quantityMilli === undefined) { if (!label) label = `Line ${from}`; said.push(`is ${await nameOf(names, "itemId", row.itemId)}`); used.add("itemId"); used.add("lineNo"); }
  if (!label && isInt(row.itemId)) { label = await nameOf(names, "itemId", row.itemId); used.add("itemId"); }
  if (!label) for (const k of ["documentId", "billId", "locationId", "account", "bankLineId"]) if (row[k] !== undefined) { label = await valueOf(names, k, row[k], w); used.add(k); break; }
  if (!unit && isInt(row.itemId)) unit = (await names.unit(row.itemId)) ?? "";
  if (!label && from !== null) { label = `Line ${from}`; used.add("invoiceLineNo"); }
  if (isInt(row.lineNo) && label) used.add("lineNo");
  if (!unit && !isInt(row.itemId)) unit = w.unit;
  const inner = { ...w, unit };
  const parts: string[] = [...said];
  if (isInt(row.factorMicro)) { used.add("factorMicro"); parts.push(`holds ${await valueOf(names, "factorMicro", row.factorMicro, w)}`); }
  if (isInt(row.bookMilli) && isInt(row.countedMilli) && isInt(row.differenceMilli)) {
    for (const k of ["bookMilli", "countedMilli", "differenceMilli", "sku", "unit"]) used.add(k);
    const u = unit ? ` ${unit}` : "", d = row.differenceMilli;
    parts.push(d === 0 ? `${amount(row.countedMilli)}${u}, as the books say` : `Counted ${amount(row.countedMilli)}${u}, the books say ${amount(row.bookMilli)}: ${amount(Math.abs(d))} ${d < 0 ? "short" : "over"}`);
    if (d === 0) used.add("valueMinor");
  } else if (isInt(row.quantityMilli)) {
    used.add("quantityMilli"); used.add("unit");
    const priced = isInt(row.unitPriceMinor) ? "unitPriceMinor" : isInt(row.unitCostMinor) ? "unitCostMinor" : null;
    const q = `${amount(row.quantityMilli)}${unit ? ` ${unit}` : ""}`;
    if (priced) { used.add(priced); parts.push(w.hideCost && COSTS.includes(priced) ? q : `${q} at ${money(row[priced] as number, w.currency)}`); } else parts.push(q);
  } else if (typeof row.unit === "string" && !["costMinor"].some((k) => row[k] !== undefined)) { used.add("unit"); parts.push(row.unit); }
  for (const [k, v] of Object.entries(row)) {
    if (used.has(k) || v === undefined || INTERNAL.includes(k)) continue;
    const text = k === "entered" ? enteredWords(v) : isObj(v) || Array.isArray(v) ? (await linesOf(names, { [k]: v }, inner)).map((l) => `${l.label} ${l.value}`).join(", ") : await valueOf(names, k, v, inner);
    if (text === "") continue;
    parts.push(k === "entered" ? `entered as ${text}` : k === "amountMinor" || k.endsWith("Bp") ? text : isObj(v) || Array.isArray(v) ? text : `${labelOf(k)} ${text}`);
  }
  return { label: label || `${index + 1}`, value: parts.join(", ") || "Included" };
}

/** A supplier's bill against the order: whether it agrees, and which lines do not and why. */
function matchLines(match: Obj, billed: unknown, currency: unknown): CardLine[] {
  const out: CardLine[] = [{ label: "Against the order", value: match.status === "variance" ? "Differs from the order" : match.status === "no_order" ? "No order behind it" : match.status === "matched" ? "Agrees with the order" : String(match.status).replace(/_/g, " ") }];
  for (const l of Array.isArray(match.lines) ? match.lines : []) {
    if (!isObj(l)) continue;
    const said = (Array.isArray(l.variances) ? l.variances : []).map((x) => String(x).replace(/_/g, " "));
    if (isObj(l.aboveList) && isInt(l.aboveList.listedCostMinor)) said.push(`${String(l.aboveList.vsListPercent)}% above their list price of ${money(l.aboveList.listedCostMinor, currency)}`);
    if (said.length === 0) continue;
    const b = Array.isArray(billed) && isInt(l.lineNo) ? billed[l.lineNo - 1] : null;
    out.push({ label: `${isObj(b) && typeof b.description === "string" ? b.description : `Line ${String(l.lineNo)}`}, difference`, value: said.join(", ") });
  }
  return out;
}

const TOTALS: Array<[string, string]> = [["netMinor", "Before VAT"], ["taxMinor", "VAT"], ["grossMinor", "Total"]];

/** Every field of an object as lines, in the order the engine holds them; the totals always come last. */
async function linesOf(names: Names, p: Obj, w: Where, base = ""): Promise<CardLine[]> {
  const out: CardLine[] = [];
  const replaced = SHOWN_BY[w.type] ?? {};
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || k === "totals" || INTERNAL.includes(k)) continue;
    const by = replaced[k];
    if (by !== undefined && p[by] !== undefined) continue;
    if (k === "match" && isObj(v)) { out.push(...matchLines(v, p.lines, w.currency)); continue; }
    if (k === "lineNo" && isInt(v) && w.documentId !== null) { const f = await names.lineOf(w.documentId, v); out.push({ label: "Line", value: f ? (JSON.parse(f) as string[])[0] : `${v}` }); continue; }
    if (k === "entered") { const t = enteredWords(v); if (t) out.push({ label: "Entered as", value: t }); continue; }
    if (k === "listed" && Array.isArray(v)) { for (const e of v) if (isObj(e)) out.push({ label: `Line ${String(e.lineNo)}`, value: `The supplier's listed price from ${await valueOf(names, "effectiveFrom", e.effectiveFrom, w)}` }); continue; }
    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      if (v.every((x) => typeof x !== "object" || x === null)) { const said = []; for (const x of v) said.push(await valueOf(names, k, x, w)); out.push({ label: labelOf(k), value: said.join(", ") }); continue; }
      const rows = v.slice(0, MAX_ROWS);
      for (let i = 0; i < rows.length; i++) out.push({ ...(await rowLine(names, rows[i], i, w)), at: `${base}${k}.${i}` });
      if (v.length > MAX_ROWS) out.push({ label: "And", value: `${v.length - MAX_ROWS} more, not listed here (${v.length} in all)` });
      continue;
    }
    if (isObj(v)) {
      if (k === "picture") { out.push({ label: "Your printed card", value: "The photo you took of it" }); continue; }
      if (typeof v.code === "string") { out.push({ label: labelOf(k), value: v.code + (typeof v.expiresOn === "string" ? `, use by ${dateWords(v.expiresOn)}` : "") }); continue; }
      out.push(...await linesOf(names, v, w, `${base}${k}.`));
      continue;
    }
    if (k === "partyId" || k === "supplierId" || !k.endsWith("Id") || typeof v !== "number") { out.push({ label: labelOf(k, w.type), value: await valueOf(names, k, v, w), at: base + k }); continue; }
    out.push({ label: labelOf(k), value: await nameOf(names, k, v) });
  }
  // money that settles nothing yet is said, not left for the person to work out
  if (isInt(p.amountMinor) && Array.isArray(p.allocations)) {
    const left = p.amountMinor - p.allocations.reduce((n: number, a) => n + (isObj(a) && isInt(a.amountMinor) ? a.amountMinor : 0), 0);
    if (left > 0) out.push({ label: "Not put on anything yet", value: money(left, w.currency) });
  }
  const t = p.totals;
  if (isObj(t)) for (const [k, label] of TOTALS) if (isInt(t[k])) out.push({ label, value: money(t[k] as number, w.currency) });
  return out;
}

/** A quote with no VAT on it, from a business that is registered: what it costs them is said to them alone (the VAT Act takes any price a vendor charges to have the VAT in it). It stops nothing. */
async function vatInside(env: Env, totals: unknown, currency: unknown): Promise<CardLine[]> {
  if (!isObj(totals) || totals.taxMinor !== 0 || !isInt(totals.grossMinor) || totals.grossMinor <= 0 || (await businessProfile(env)).vatRegistered !== true) return [];
  return [{ label: "Only you see this", value: `You are registered for VAT, so SARS still counts ${money(Math.round((totals.grossMinor * STANDARD_RATE_BP) / (10_000 + STANDARD_RATE_BP)), currency)} of this price as VAT` }];
}

/** Two options and the photos beside a quotation's lines (quote-other.ts): each option by its name, with its own lines and total. */
async function offerCard(env: Env, type: string, p: Obj, lines: CardLine[], documentId: number | null): Promise<CardLine[]> {
  if (!type.startsWith("engine.quotation.")) return lines;
  const rand = (minor: number) => money(minor, p.currency), was = documentId === null ? null : await offerOf(env, documentId);
  if (type === "engine.quotation.accept") {
    if (p.option !== 1 && p.option !== 2 || documentId === null || !was?.other) return lines;
    const first = await quotationLines(env, documentId), o = p.option === 2 ? was.other : { lines: first, made: await madeOf(env, documentId, first.length) }, against = p.option === 2 ? { lines: first } : was.other;
    return [...lines, { label: "They chose", value: `Option ${p.option}: ${optionName(o, against)}` }, { label: "Total", value: rand(documentTotals(o.lines).grossMinor) }];
  }
  const out = [...lines], other = isObj(p.other) && Array.isArray(p.other.lines) ? p.other as unknown as OtherOption : null;
  if (other && Array.isArray(p.lines)) {
    const at = out.findIndex((l) => l.at?.startsWith("lines.")), are = p.pricesAre, own = other.lines.every((l) => isInt(l.taxBp));
    if (at >= 0) out.splice(at, 0, { label: "Option 1", value: optionName(p as unknown as OtherOption, other) });
    out.push({ label: "Option 2", value: optionName(other, p as unknown as OtherOption) }, ...other.lines.map((l) => ({ label: l.description, value: lineWords(l, l.unitPriceMinor === 0 ? null : rand(l.unitPriceMinor)) })));
    const t = own ? documentTotals(other.lines) : checkPricesAre(are) ? quoteTotals(other.lines, are) : null;
    if (t) out.push({ label: "Option 2 before VAT", value: rand(t.netMinor) }, { label: "Option 2 VAT", value: rand(t.taxMinor) }, { label: "Option 2 total", value: rand(t.grossMinor) });
  } else if (was?.other) { const n = optionName(was.other, { lines: await quotationLines(env, documentId!) }); out.push({ label: "Option 2", value: p.other === null ? `${n}: taken off` : `${n}: stays as it is` }); }
  const shown = [...(Array.isArray(p.photos) ? p.photos : []), ...(other?.photos ?? [])] as QuotePhoto[];
  if (Array.isArray(p.photos) || other?.photos) {
    const n = (k: string) => shown.filter((x) => x.kind === k).length, some = (c: number, one: string, more: string) => (c ? [`${c} ${c === 1 ? one : more}`] : []);
    out.push({ label: "Photos they will see", value: [...some(n("sample"), "sample", "samples"), ...some(n("work"), "of work you have done", "of work you have done")].join(", ") || "None" });
  }
  return out;
}

/** The card for one held action. [can] is what the person looking may see in the engine. */
/** A snag: whose job, what is wrong, then each thing it needs and what the yes does about it. */
async function snagCard(env: Env, names: Names, type: string, payload: Obj, where: Parameters<typeof linesOf>[2]): Promise<CardLine[]> {
  const lines = await linesOf(names, { jobId: payload.jobId, ...(payload.snagId !== undefined ? { snagId: payload.snagId } : {}), ...(payload.note !== undefined ? { note: payload.note } : {}) }, where);
  if (type === "engine.job.snag_close") return [...lines, ...await closeLines(env, Number(payload.snagId), (payload as unknown as SnagClose).material ?? [])];
  const v = payload as unknown as SnagInput & SnagChange, s = type === "engine.job.snag_change" ? (await jobOrThrow(env, v.jobId).catch(() => null))?.snags.find((x) => x.id === v.snagId) : undefined;
  if (v.needs) lines.push(...(v.needs.length ? await needLines(env, v.needs, v.snagId ?? null) : [{ label: "It needs", value: "Nothing, only a visit" }]));
  for (const g of v.got ?? []) { const n = s?.needs.find((x) => needKey(x) === g), l = n ? (await needLines(env, [n], v.snagId))[0] : null; lines.push({ label: l?.label ?? g.replace(/^(?:words|item):/, ""), value: "Got it already. Photograph the slip on the job, so that the cost counts" }); }
  if (v.on !== undefined) lines.push({ label: "Fix it on", value: v.on === null ? "No day yet" : dateWords(v.on) });
  if (v.assigneeId !== undefined) lines.push({ label: "Who goes", value: v.assigneeId === null ? "Nobody yet" : (await names.party(v.assigneeId)) ?? `#${v.assigneeId}` });
  return lines;
}
export async function heldCard(env: Env, type: string, payload: Obj, can: (p: EnginePermission) => boolean): Promise<HeldCard> {
  const names = new Names(env, can);
  const title = TITLES[type] ?? words(type.replace(/^engine\./, "").replace(/\./g, " "));
  const about = ["quotationId", "orderId", "receiptId", "invoiceId", "billId", "expenseId", "creditNoteId", "documentId"].find((k) => isInt(payload[k]));
  const documentId = about === undefined ? null : (payload[about] as number);
  const unit = isInt(payload.itemId) ? ((await names.unit(payload.itemId)) ?? "") : typeof payload.unit === "string" ? payload.unit : "";
  const where: Where = { currency: payload.currency, unit, documentId, type, hideCost: type.startsWith("engine.stock.") && !can("stock.value"), oneRate: type.startsWith("engine.quotation.") && isObj(payload.totals) && Array.isArray(payload.lines) && new Set(payload.lines.map((l) => (isObj(l) ? l.taxBp : null))).size === 1 };
  const lines: CardLine[] = [];
  // whose document it is: "Quotation #4" alone does not say who
  if (documentId !== null && payload.partyId === undefined && payload.supplierId === undefined) {
    const d = await names.documentParty(documentId), who = d ? await names.party(d.party_id) : null;
    if (d && who) lines.push({ label: d.direction === "buy" ? "Supplier" : "Customer", value: who });
  }
  if (type === "engine.invoice.issue" && isInt(payload.draftId)) {
    // the request holds only the draft's number: what is approved is the draft itself
    try {
      const d = await readDraft(env, payload.draftId), body = d.payload as Obj;
      if (d.partyId !== null) lines.push({ label: "Customer", value: (await names.party(d.partyId)) ?? `#${d.partyId}` });
      lines.push(...await linesOf(names, { ...body, totals: (d as unknown as { validation?: { totals?: unknown } }).validation?.totals }, { ...where, currency: body.currency }));
      const goods = await invoiceStock(env, body, d.partyId, payload.stock, can("quotation.manage")); lines.push(...goods.lines);
      if (d.version !== payload.expectedVersion) lines.push({ label: "Changed", value: "The draft was changed after this was asked for, so it must be asked for again" });
      return { title, lines, ...(goods.instead ? { instead: goods.instead } : {}) };
    } catch { return { title, lines: [...lines, { label: "Details", value: "Could not be loaded. Open the draft invoice to check it before approving." }] }; }
  }
  if (type === PAPER) {
    const p = payload as unknown as PaperInput, into = p.delivery?.locationId ?? null;
    return { title: p.what === "card" ? "Somebody's business card" : "A paper to file", lines: paperCard(p, await placeLabel(env, p), into === null ? "" : (await names.place(into)) ?? `#${into}`), paper: p.captureId, pages: pagesOf(p), photos: p.photos, ...(p.what === "delivery" && p.plan?.arrival ? photoCard(p.photos, p.photoOf, p.plan.arrival, true) : {}) };
  }
  if (type === "engine.price_list.load") return { title, lines: await priceListCard(env, payload as unknown as PriceListInput, isInt(payload.supplierId) ? (await names.party(payload.supplierId)) ?? `#${payload.supplierId}` : "", (minor) => money(minor, null), dateWords) };
  if (type === "engine.item.sort") return { title, lines: await sortCard(env, payload as unknown as SortInput, (minor) => money(minor, "ZAR")) };
  if (type === "engine.item.system") return { title, lines: await systemCard(env, payload as unknown as SystemInput) };
  if (type === QUOTE && (payload.newCustomer !== undefined || payload.pricesAre !== undefined)) {   // said in one sentence: the card also asks what was not said
    const q = payload as unknown as Parameters<typeof spokenCard>[1];
    return { title, lines: await offerCard(env, type, payload, [...await spokenCard(env, q, isInt(payload.partyId) ? (await names.party(payload.partyId)) ?? `#${payload.partyId}` : "", (minor) => money(minor, payload.currency), dateWords), ...await vatInside(env, payload.totals, payload.currency)], null) };
  }
  if (type === "engine.delivery.arrive" && Array.isArray(payload.plan) && Array.isArray(payload.lines)) {
    // the card is also the form: what may still be said about it is on it, empty or not
    const a = payload as unknown as Required<ArrivalInput>;
    lines.push({ label: "Order", value: (await names.document(a.orderId)) ?? `#${a.orderId}` }, { label: "Date", value: dateWords(a.receivedOn), at: "receivedOn" });
    a.plan.forEach((p, i) => lines.push({ label: p.description, value: arrivalWords(p, a.lines[i]), at: `lines.${i}` }));
    if (a.to !== undefined) lines.push({ label: "Delivered to", value: PLACES[a.to], at: "to" });
    if (a.locationId !== null) lines.push({ label: a.to === "job" ? "Booked through" : "Goes into", value: (await names.place(a.locationId)) ?? `#${a.locationId}`, at: "locationId" });
    lines.push({ label: "Delivery note number", value: a.deliveryNote || "None", at: "deliveryNote" }, { label: "Note", value: a.note || "None", at: "note" });
    return { title, lines, photos: a.photos, ...photoCard(a.photos, a.photoOf, a.plan, false) };
  }
  if (type === "engine.business.brand.set" && payload.bankAccounts !== undefined) {
    const { bankAccounts, ...rest } = payload;
    return { title: Object.keys(rest).length ? title : "Change your bank details", lines: [...await linesOf(names, rest, where), ...await accountLines(env, bankAccounts as PayAccount[] | null)] };
  }
  if (type === "engine.stock.order") return { title, lines: await stockOrderCard(env, payload as unknown as StockOrderInput, (minor) => money(minor, payload.currency), dateWords) };
  if (type === "engine.job.complete") {   // what it was taken to have goes in the books with the same yes
    lines.push(...await linesOf(names, { jobId: payload.jobId }, where));
    for (const [n, m] of ((payload.material ?? []) as Array<{ itemId: number; quantityMilli: number }>).entries()) { const i = await itemProfile(env, m.itemId); lines.push({ label: i?.name ?? `Item ${m.itemId}`, value: m.quantityMilli ? `${m.quantityMilli / 1000} ${i?.unit === "m2" ? "m²" : i?.unit ?? ""} went to it from your stock` : "None of it went to the job", at: `material.${n}` }); }
    for (const id of (payload.without ?? []) as number[]) lines.push({ label: (await itemProfile(env, id))?.name ?? `Item ${id}`, value: "Never came to it: the job did without. An order for it stays open" });
    for (const s of isInt(payload.jobId) ? (await jobOrThrow(env, payload.jobId).catch(() => null))?.snags ?? [] : []) if (s.open) lines.push({ label: "Still to put right", value: `${s.note}. It stays open` });
    return { title, lines };
  }
  if (type === "engine.job.snag_raise" || type === "engine.job.snag_change" || type === "engine.job.snag_close") return { title, lines: await snagCard(env, names, type, payload, where) };
  if (type === "engine.sale.handover") {   // what is owed may be gone by now: then what was asked for is still shown as it was asked
    try { return { title, lines: await handoverCard(env, payload as unknown as HandoverInput, dateWords) }; } catch (e) { if (!(e instanceof EngineError)) throw e; }
  }
  if (type === "engine.job.sourced") return { title, lines: await sourcedCard(env, payload as unknown as JobMaterialInput, dateWords) };
  if (type === "engine.job.load" || type === "engine.job.returned") return { title, lines: await materialCard(env, payload as unknown as JobMaterialInput, type === "engine.job.returned", dateWords) };
  if (type === "engine.quotation.order") return { title, lines: await orderCard(env, payload as unknown as OrderAllInput, (minor) => money(minor, payload.currency), dateWords) };
  if (type === "engine.quotation.invoice") {   // which part it is, then the invoice itself
    const { part, percent, amountMinor, ...rest } = payload;
    lines.push({ label: "This is", value: part === "deposit" ? `The deposit${isInt(percent) ? `, ${percent}% of it` : ""}` : part === "balance" ? "The balance" : "All of it" }, ...await linesOf(names, rest, where));
    if (documentId !== null) { const differs = await payWarning(env, { place: part === "deposit" ? "deposit" : "final", quotationId: documentId }); if (differs) lines.push({ label: "Other bank details", value: differs }); }
    if (part === "deposit" && documentId !== null) { const all = (await quotationSummary(env, documentId))?.grossMinor; if (all !== undefined) lines.push({ label: "The whole quotation", value: money(all, payload.currency) }); }
    return { title, lines };
  }
  lines.push(...await linesOf(names, payload, where));
  // a change to what a customer was quoted says what the total was, beside what it becomes
  if ((type === "engine.quotation.revise" || type === "engine.quotation.reprice") && documentId !== null && isObj(payload.totals)) { const was = (await quotationSummary(env, documentId))?.grossMinor; if (was !== undefined && was !== payload.totals.grossMinor) lines.push({ label: "The total was", value: money(was, payload.currency) }); lines.push(...await vatInside(env, payload.totals, payload.currency)); }
  return { title, lines: await offerCard(env, type, payload, lines, documentId) };
}

/** [noted]: the note itself is what the card was read from, so only damage is asked for beside it. */
const photoCard = (photos: readonly number[], of: PhotoOf | undefined, plan: ArrivalPlanLine[], noted: boolean): Pick<HeldCard, "photoLabels" | "photoKinds"> => ({ photoLabels: Object.fromEntries(photos.map((id) => [id, photoWords(of?.[id], plan)] as const).filter((x) => x[1])), photoKinds: kindsOnCard(plan).filter((k) => !noted || k.value !== "signed") });

/** What may be corrected on this action's card, with the answers each choice allows. */
export async function fieldsFor(env: Env, type: string, payload: Obj, perms: Set<EnginePermission>): Promise<CardField[]> {
  const fields = editableFields(type, payload, type.startsWith("engine.stock.") && !perms.has("stock.value"), labelOf);
  if (type === QUOTE && (payload.newCustomer !== undefined || payload.pricesAre !== undefined)) return spokenChoices(env, payload as SpokenQuote, fields);
  if (type === "engine.invoice.issue") return fields.map((f) => ({ ...f, options: STOCK_ANSWERS }));
  return type === PAPER ? paperChoices(env, payload as unknown as PaperInput, fields, (p) => perms.has(p)) : fillChoices(env, fields);
}

/** The pending list with a card on every ENGINE action (a legacy one is untouched). A card that cannot be made is left off, and the client then says plainly that it cannot show everything. */
export async function withCards(env: Env, rows: readonly unknown[], caps: readonly string[], email?: string | null): Promise<unknown[]> {
  const perms = permissionsFor(caps);
  const out: unknown[] = [];
  for (const r of rows) {
    const row = r as { id?: unknown; type?: unknown; payload?: unknown };
    if (typeof row.type !== "string" || !row.type.startsWith("engine.")) { out.push(r); continue; }
    try {
      const payload = typeof row.payload === "string" ? JSON.parse(row.payload) as unknown : row.payload;
      if (!isObj(payload)) { out.push(r); continue; }
      const type = row.type, card = await heldCard(env, type, payload, (p) => perms.has(p));
      const claim = type === "engine.payment.record" && isInt(row.id) ? await claimOfAction(env, row.id) : null;
      if (claim) {   // asked for by the customer on their page: approving it says that the money is in the bank
        card.title = "Is this money in your bank?"; if (claim.photoId !== null) card.photos = [claim.photoId];
        card.lines.unshift({ label: "They say", value: `${claim.who} says invoice #${claim.number} is paid. ${claim.photoId !== null ? "Their proof is below, but a proof is not the money." : "They added no proof."} Look in your bank before you approve.` });
      }
      const report = type === "engine.job.snag_raise" && isInt(row.id) ? await reportOfAction(env, row.id) : null;
      if (report) { card.title = `${report.who} says something is not right`; if (report.photoId !== null) card.photos = [report.photoId]; }
      const fields = await fieldsFor(env, type, payload, perms);
      const lines = card.lines.map(({ at, ...line }) => { const edit = at === undefined ? [] : fields.filter((f) => f.path === at || f.path.startsWith(`${at}.`)); return edit.length ? { ...line, edit } : line; });
      const said = await saidBefore(env, type, payload, perms, email).catch(() => []);   // the person's own words about them, kept at their asking: never on anybody else's card, and never in the way of one
      out.push({ ...row, card: { title: card.title, lines, ...(said.length ? { said } : {}), ...(card.instead ? { instead: card.instead } : {}), ...(card.photos ? { photos: card.photos } : {}), ...(card.photoKinds ? { photoKinds: card.photoKinds, photoLabels: card.photoLabels } : {}), ...(card.paper ? { paper: card.paper, pages: card.pages } : {}), ...(typeof row.payload === "string" ? { seen: await seenMark(row.payload) } : {}) } });
    } catch { out.push(r); }
  }
  return out;
}
