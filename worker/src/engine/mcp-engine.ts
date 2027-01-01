// THE OUTSIDE-ASSISTANT (MCP) DOOR FOR AN ENGINE BUSINESS (docs/decisions/engine-mcp.md). It is the SAME door a member uses, not a copy: a read goes through invokeRead and a proposal through proposeCapabilityAs, with the key's own member, so the
// engine's permission, availability and validation rules answer exactly as they do in the app. Three generic tools carry every capability, so nothing is re-implemented and a new capability needs no new tool: list_capabilities (what THIS member
// may do here, with the shape of each request), read (a read capability) and propose (a write capability, HELD). Two more take plain words (mcp-ask.ts): ask (only looks) and tell (a change is HELD). There is no approve tool and no legacy tool: an outside assistant can only propose, and a person approves in The Office as ever.
// A tool is offered only if at least one capability it carries is available in this business AND permitted to this member, so a business that has switched nothing on (or a member who may do nothing) is offered nothing.
import type { Env } from "../types";
import { isAvailable } from "../capability-contract";
import { withEngineAvailability } from "./availability";
import { ENGINE_CONTRACTS, READS } from "./capabilities";
import { askFromOutside } from "./mcp-ask";
import { invokeRead, proposeCapabilityAs, type Member } from "./operations";
import { permissionsFor } from "./permissions";

type ToolOutput = { ok: true; data: unknown } | { ok: false; message: string; outcome: "invalid" | "not_found" | "error" | "limited" };
interface WhoLike { keyId: string; email: string; role: string; capabilities: string[]; scope: string }
export interface EngineMcpTool {
  name: string; description: string; inputSchema: Record<string, unknown>; needsWrite?: boolean; ownerOnly?: boolean; route: null;
  run: (env: Env, args: Record<string, unknown>, who: WhoLike, origin: string, host: unknown) => Promise<ToolOutput>;
}

const MAX_PARAMS_CHARS = 20_000, MAX_NOTE = 1000;
const bad = (message: string): ToolOutput => ({ ok: false, message, outcome: "invalid" });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const outcomeOf = (code: string): "invalid" | "not_found" | "error" => (code === "not_found" ? "not_found" : code === "error" ? "error" : "invalid");
const memberOf = (who: WhoLike): Member => ({ email: who.email, caps: who.capabilities });

// The shape of each request, in a sentence: money is in cents (...Minor), tax rates in basis points (1500 = 15%), dates YYYY-MM-DD. The engine's own validation is the authority; these only help an assistant ask correctly.
const HINTS: Record<string, string> = {
  "receivables.query": "params {partyName: the customer's name} or {partyId: number}: how much a customer owes.",
  "records.get": "params {kind: party | document | movement, id: number}: opens a record with its figures and its history.",
  "parties.find": "params {name?: part of a name, role?: customer | supplier}: customers and suppliers.",
  "invoices.find": "params {partyId?: number, status?: owing | paid | any, asOf?: date}: every customer invoice, newest first, with what is still owed on each (up to 50). Each row carries dueOn (the recorded due date, or null) and overdue (a recorded due date before that day, with money still owing).",
  "quotations.find": "params {partyId?: number, status?: open | accepted | superseded | any}: quotations (current ones by default).",
  "expenses.find": "params {from?, to?: dates, category?, supplierId?: number, status?: recorded | voided | any}: expenses.",
  "vat.summary": "params {from, to: dates YYYY-MM-DD}: the VAT position for a period (output tax, input tax from recorded expenses, net).",
  "credits.find": "params {partyId?: number}: credit notes and overpayments that still have credit to apply or refund.",
  "business.get": "params {}: the business's own details and its tax lock date.",
  "payment.record": "payload {partyId, amountMinor, currency, occurredOn, allocate: 'oldest_first'}: a payment a customer made.",
  "payment.correct": "payload: reverse a payment and record the corrected one (see the app for the shape).",
  "invoice.issue": "payload: issue a prepared draft invoice (see the app for the shape). A line that names a product is taken from stock by the same approval, and what is not there is owed to the customer; stock: none leaves the stock alone.",
  "party.create": "payload {kind: person | organisation, name, roles: ['customer', 'supplier' and/or 'worker'], contact?: {contactPerson?, email?, phone?, address?, vatNumber?, hourlyRateMinor? (a worker's own hourly cost in whole cents; shown only to viewers who may see costs), paymentTermsDays? (whole days 0 to 365, as text; a customer's default: an invoice issued with no due date of its own falls due that many days after issue)}}: a new customer or supplier.",
  "party.edit": "payload {partyId, name?, addRoles?, removeRoles?, contact?: {contactPerson?, email?, phone?, address?, vatNumber?, paymentTermsDays? (null clears one)}}: change a customer or supplier.",
  "quotation.create": "payload {partyId, issuedOn, currency, validUntil?, reference?, depositPercent? (asked for before the work: 1 to 99, or 0 for none), lines: [{description, quantityMilli (1000 = one), unit?, unitPriceMinor, taxBp (required)}]}: a quotation for a customer.",
  "quotation.reprice": "payload {quotationId, marginPercent}: reprice the quote itself at a margin: each line with a listed cost is priced to keep that margin, other lines stay as they are, as a new revision that replaces the original (held for approval; refused when no line has a listed cost, or the quote has been accepted).",
  "quotation.link_lines": "payload {quotationId, links:[{lineNo, itemId}]}: say which product each unlinked quote line is (a line that names no stock item cannot be costed or swapped properly); changes no word or price, as a new revision that replaces the current one. Held for approval. quotes.compare lists the lines with no product and the items they might be.",
  "quotation.take_option": "payload {scenarioId}: take a what-if option as the quotation: the option's lines become a new revision of the quote, which replaces the original (held for approval; refused when any line has no price, or the quote has been accepted).",
  "quotation.revise": "payload {quotationId, lines?, pricesAre? (plus_vat or no_vat, with lines that have no taxBp), validUntil?, reference?, issuedOn?, depositPercent?}: a new revision of the current quotation.",
  "stock.line": "params {} or {stage?: order | way | here | out | short, partyId?, jobId?}: what must be ordered, what is on the way, what is here for a job and what is on a job, with what needs doing now; short is what jobs that start soon still lack, and what must be got locally.",
  "stock.order_plan": "params as the payload of stock.order: what it would come to, line by line, with what still has to be answered.",
  "stock.order": "payload {quotes?: [{quotationId, choose?}], shelf?: [{itemId, stockMilli, supplierId?, quantityMilli?}], vat?, orderedOn?}: what accepted quotes need and what the shelf runs short of, one purchase order for each supplier.",
  "job.load": "payload {jobId, on?, lines?: [{itemId, quantityMilli}]}: everything kept for a job is taken out for it in one go; with lines, those amounts instead.",
  "sale.handover": "payload {invoiceId, on?, lines?: [{lineNo, quantityMilli}], all?: true}: what a straight invoice still owed is handed over and leaves stock; with no lines, all that is here. all: the customer has all of it already, so the stock count is put right first.",
  "job.sourced": "payload {jobId, on?, lines?: [{itemId, quantityMilli}]}: material a job still lacked was got from a shop close by; with no lines, all that it lacks. It records no cost: the slip does.",
  "job.returned": "payload {jobId, on?, lines?: [{itemId, quantityMilli}]}: what came back from a job goes on the shelf at what it cost; no lines means that all of it was used.",
  "quotation.order": "payload {quotationId, vat? (true when VAT comes on top of the supplier prices), choose? [{itemId, off?, supplierId?, quantityMilli?}], orderedOn?}: what an accepted quotation needs is kept from stock and the rest is ordered, one purchase order for each supplier at their list price.",
  "quotation.invoice": "payload {quotationId, part (deposit | balance | full), percent? (a whole number, for a deposit) or amountMinor? (the deposit with VAT, in cents), issuedOn?, dueOn?}: an invoice made from a quotation the customer accepted. A deposit or all of it first; the balance once the work is done. The amounts are worked out from the quotation.",
  "quotation.accept": "payload {quotationId}: the customer accepted the current quotation.",
  "credit_note.issue": "payload {invoiceId, reason, issuedOn, lines: [{invoiceLineNo, quantityMilli, unitPriceMinor}]}: credit an invoice (the tax rate comes from the invoice line).",
  "credit.apply": "payload {creditNoteId, invoiceId, amountMinor, appliedOn}: apply leftover credit to another invoice of the same customer.",
  "refund.record": "payload {creditNoteId, amountMinor, refundedOn, method: eft | cash | card | cheque | other}: pay leftover credit back.",
  "credit_note.void": "payload {creditNoteId, reason, voidedOn}: void a credit note that nothing has been spent from.",
  "debit_note.issue": "payload {invoiceId, reason, issuedOn, lines: [{invoiceLineNo, quantityMilli, unitPriceMinor}]}: add to an invoice already issued.",
  "allocation.remove": "payload {allocationId, reason}: undo an allocation of a payment or credit.",
  "refund.void": "payload {movementId, reason}: void a refund.",
  "payment.allocate": "payload {paymentId, invoiceId, amountMinor, allocatedOn}: allocate an unapplied payment to an invoice.",
  "payment.refund": "payload {paymentId, amountMinor, refundedOn, method}: refund an unapplied payment.",
  "expense.record": "payload {supplierId, incurredOn, method: eft | cash | card | cheque | other, category, currency, amountsIncludeTax: true | false, lines: [{description, amountMinor, taxBp}], amountPaidMinor, taxInvoiceHeld: true | false, supplierInvoiceNumber?, receiptRef?, capital?}: something bought and already paid.",
  "expense.void": "payload {expenseId, reason, voidedOn}: void an expense.",
  "purchase_orders.find": "params {supplierId?: number, status?: open | part_received | received | cancelled | closed | outstanding | any}: purchase orders with what has arrived and what is still to receive (outstanding orders by default).",
  "purchase_order.create": "payload {supplierId, orderedOn, currency, expectedOn?, reference?, lines: [{description, quantityMilli (1000 = one), unit?, unitPriceMinor, taxBp (required)}], lineItems?: [{lineNo, itemId}]}: an order placed with a supplier (a commitment, not a debt). listedPrice: [line numbers] leaves those lines without a price and the engine starts them at the supplier's listed price in force (refused when the line names no stock item or the supplier has no listed price; the price taken is shown). lineItems names the stock item each line is for, so deliveries can go into stock and stock on order counts towards a reorder.",
  "purchase_order.cancel": "payload {orderId, reason, cancelledOn}: cancel what has not yet arrived on an order (closes it short if part arrived).",
  "paper.record": "payload {captureId, what: slip | bill | delivery | card | other, place: general | order:<id> | job:<id>, supplierName?, number?, date?, dueOn?, vat?: included | added | none, method?, category?, taxInvoice?: yes | no, lines?: [{description, quantityMilli, unit, unitPriceMinor, amountMinor}], note?, who? (a business card): {person?, phone?, email?, address?, as: customer | supplier | both, on: new | party:<id>}}: a photographed paper, filed as what it is and where it belongs. It needs a photo that was already kept, so it is normally made by the camera button.",
  "delivery.arrive": "payload {orderId, receivedOn, lines?: [{lineNo, arrivedMilli, badMilli?, fate?: sent_back | kept, note?}], locationId?, deliveryNote?, note?}: a delivery against an order, received and put into stock in one approval; badMilli is how much of what arrived was damaged or wrong; without lines, everything still to come arrived.",
  "goods.receive": "payload {orderId, receivedOn, lines: [{lineNo, quantityMilli}], deliveryNote?, note?}: goods that arrived against an order (never more than remains; a person with a money role approves it).",
  "supplier_invoices.find": "params {supplierId?: number, status?: unpaid | part_paid | paid | voided | outstanding | any}: supplier bills with their three-way match, whether they may be paid, and what is still owed (outstanding bills by default).",
  "supplier_invoice.record": "payload {supplierId, invoicedOn, dueOn?, currency, supplierInvoiceNumber, orderId?, category, taxInvoiceHeld: true | false, capital?, varianceAccepted?, lines: [{orderLineNo?, description, quantityMilli, unitPriceMinor, taxBp (required)}]}: a bill from a supplier; with orderId it is matched against what was ordered and received.",
  "supplier_invoice.void": "payload {billId, reason, voidedOn}: void a bill that nothing has been paid against.",
  "supplier_payment.record": "payload {supplierId, amountMinor, currency, paidOn, method: eft | cash | card | cheque | other, allocations: [{billId, amountMinor}] or allocate: 'oldest_first'}: pay a supplier in full against their payable bills.",
  "items.find": "params {name?: part of a name, sku?: the exact code, active?: true | false, belowReorder?: true | false}: stock items with what is on hand (quantity in thousandths; value and average cost only for those allowed to see costs).",
  "stock.on_hand": "params {itemId?: number, locationId?: number}: stock on hand per item and per location, and the locations.",
  "stock.ledger": "params {itemId: number, from?, to?: dates}: every movement of an item, with its value, where it came from and who approved it.",
  "item.create": "payload {sku, name, unit, usualMarginPercent? (0 to under 100, tenths: what you normally make on it), tracksLots? (true: every receipt and issue names a lot; only while none on hand), tracksSerials? (true, with tracksLots: every unit has its own serial number; only while none on hand), components? [{itemId, quantityMilli}] (makes it a kit: issuing it takes the parts out of stock; [] clears), reorderLevelMilli?, reorderQtyMilli?, preferredSupplierId?, description? (500), category?, brand?, barcode?, supplierCode?, origin? (country of origin), packs? [{name, unitsMilli (how many of the unit the pack holds), barcode?}] (up to 6)}: a new stock item (quantities are in thousandths). A barcode, or a pack's barcode, may identify only one item.",
  "item.revise": "payload {itemId, name?, usualMarginPercent? (null clears), reorderLevelMilli?, reorderQtyMilli?, preferredSupplierId? (null clears), active?, description/category/brand/barcode/supplierCode/origin (null clears), packs (replaces the list; [] clears)}: change an item.",
  "location.create": "payload {name, kind: warehouse | vehicle | site | in_transit}: a place stock is kept.",
  "stock.receive": "payload {itemId, locationId, quantityMilli, receivedOn, serials? [..] for an item tracked by serial number (quantityMilli = 1000 each), lot? {code, expiresOn?} (required for an item tracked by lot), landedMinor? + landedKind (freight, duty, clearing, insurance, other) to add the freight or duty that came with the goods into their cost, receipt: {documentId, lineNo}} to put goods from a goods receipt line into stock at its cost, or {..., unitCostMinor} for stock received by hand.",
  "stock.issue": "payload {itemId, locationId, quantityMilli, issuedOn, serials? [..] for an item tracked by serial number, lot? (the lot to issue from, for an item tracked by lot), reason: job | sale | use | returned_to_supplier | other, jobId? or jobRef? (a job needs one of them; jobId ties the stock to the job's record), documentId?, lineNo?}: stock used or sold; it leaves at its average cost and can never go below zero.",
  "stock.relot": "payload {itemId, locationId, fromLot, toLot {code, expiresOn?}, quantityMilli, relottedOn, note?}: make some of one lot a lot of its own at the same place, with the cost it carried (an offcut); no change in the item's stock or value.",
  "stock.transfer": "payload {itemId, fromLocationId, toLocationId, quantityMilli, movedOn}: move stock between locations (no change in value).",
  "stock.adjust": "payload {itemId, locationId, direction: in | out, quantityMilli, adjustedOn, reason: damage | loss | theft | found | correction | write_off, note?, unitCostMinor? (stock going in)}: a correction, always explained.",
  "stock.reverse": "payload {moveId, reason, reversedOn}: reverse a receipt, issue or adjustment (a transfer is corrected by transferring back).",
  "stock.reservations": "params {itemId?: number, status?: open | part_consumed | consumed | released | outstanding | any}: stock held for quotations, invoices and jobs, with what has been used and what remains (outstanding ones by default).",
  "stock.count_plan": "params {on?: YYYY-MM-DD, locationId?: number, limit?: 1-50}: which items at which locations to count today (value classes A, B, C, each counted at its own interval; an item whose last count found a difference returns sooner). Reads only; the expected quantity is left out so the count is honest.",
  "stock.reorder_suggestions": "params {}: items whose AVAILABLE stock (on hand less reserved) is at or below their reorder level, with a suggested quantity and preferred supplier. Stock already on order is not subtracted yet.",
  "stock.reserve": "payload {itemId, quantityMilli, reservedOn, forDocumentId? (a quotation or invoice) and/or jobId? (a job) and/or forRef? (a job name), locationId?, note?}: hold stock for something (an event: nothing moves). Never more than is available.",
  "stock.release": "payload {reservationId, reason, releasedOn}: give back what remains of a reservation.",
  "stock.count": "payload {locationId, countedOn, complete?: true | false, note?, lines: [{itemId, countedMilli, unitCostMinor? (only for stock found where none was on the books)}]}: a stocktake of one location. The engine works out the variances and shows them for approval; complete: true counts the items not listed that have stock there as zero.",
  "stock.receive_delivery": "payload {receiptId, locationId, receivedOn, landedMinor? + landedKind (freight, duty, clearing, insurance, other) for the whole delivery, spread over its lines by value, lines?: [{lineNo, quantityMilli}]}: put a goods receipt into stock: each line whose order line names an item goes in at that line's cost (all that is left, or the quantities named).",
  "goods.unbilled": "params {supplierId?: number}: goods received and not yet invoiced, by order line, at the order's own price before tax.",
  "prices.find": "params {itemId?: number, asOf?: date}: the selling price list: the latest price per item (and the price in force on asOf), with every change and why.",
  "stock.fulfilment": "params {customerId?: number}: invoiced stock still to issue, by invoice line, with what is available now and how many are short.",
  "sales.margin": "params {from?, to?: dates, customerId?, invoiceId?: numbers}: revenue, cost of sales and margin per invoice line (margin only for lines issued in full). Needs permission to see costs.",
  "supplier_prices.import": "payload {supplierId, effectiveFrom, source?: list|quote|typed, listName?, currency?, rows: [{itemId, unit?, costMinor?, retailMinor?, supplierCode?, note?}]}: record a supplier's price list as one approval; costMinor is what the business pays and retailMinor the supplier's recommended selling price, per the named unit of the item. A price holds until a later one replaces it.",
  "price_list.load": "payload {supplierId, effectiveFrom, listName?, lines: [{itemId? or name, code?, unit, pack?: {name, factorMicro}, pricedPer?, costMinor, retailMinor?}]}: load a supplier's list in one approval: products the books do not have are added with their pack and this supplier, and every price (before VAT) is recorded. A line with a name makes a NEW product: check with price_list.check first.",
  "price_list.check": "params {supplierId, vatIncluded, unit, lines: [{name, itemId?, code?, unit?, packMicro?, packOf?, costMinor?, retailMinor?}]}: a supplier's list beside the books: known, new, close to something already there, or no use, each with the line price_list.load would take; nothing is recorded.",
  "supplier_prices.preview": "params {supplierId, rows: [{name?, sku?, supplierCode?, itemId?, unit?, costMinor?, retailMinor?}]}: what a supplier's price list would do (new, changed with percent, unchanged, not matched with suggestions, big jumps); records nothing.",
  "item.system.set": "payload {itemId, wastagePercent?, companions: [{itemId, unit?, rule: {kind: \"per_main\", perMainMilli} | {kind: \"coverage\", coverageMilli} | {kind: \"per_job\", quantityMilli}}]}: record what one main product needs around it (laminate: underlay, no adhesive; stick-down vinyl: adhesive, no underlay). per_main = companion units for each main unit; coverage = one companion unit covers this much of the main product; per_job = a fixed quantity. An empty companions list says it needs nothing around it. Companion quantities round up to whole units.",
  "item.sort.set": "payload {sortId?, name, itemIds: [at least 2]} or {sortId, off: true}: say which products, whoever sells them, are the same sort of thing, so that suppliers can be compared like for like. One unit, and a product is in one sort at most. Only from what the person said: never decide it from the names.",
  "item_sorts.find": "params {supplierId?, otherId?}: the sorts a person has named, with each supplier's products and prices in them, and the ranges that only LOOK alike and nobody has answered about yet.",
  "item_systems.find": "params {itemId?}: what a product needs around it, or that no system is recorded (nothing is assumed).",
  "item_systems.build": "params {itemId, quantityMilli, unit?, marginPercent?}: everything it takes to do a quantity of a main product: the product with its wastage, then each companion rounded up to whole units, each with its listed cost; with marginPercent also the price that keeps that margin. In-house only.",
  "quotes.compare": "params {quotationId, asOf?, preview?: {scenarioId, marginPercent}, reprice?: {marginPercent}}: a finished quote beside its what-if options (up to two besides the original): lines, price, cost, profit, margin and the difference from the original for each. A swapped product takes its own companions; everything else carries over; the new lines keep the margin of the part they replace. In-house only.",
  "quotes.draft": "params {lines: [{key, itemId? or description, unit?, quantityMilli, wholePacks?, marginPercent? or unitPriceMinor?, companions?: [{itemId, off?, quantityMilli?, marginPercent? or unitPriceMinor?}]}], marginPercent?, pricesAre?, asOf?}: a quote while it is being made, worked out and never kept: what must be bought, what goes with each product, prices, totals, and in-house the cost and margin.",
  "quotes.photos": "no params: the photos that can go on a quotation: finished work the owner may show, and each product's sample.",
  "quotes.material": "params {quotationId, vat?, choose?}: what an accepted quotation needs, how much of it is in stock, kept or coming, what is still to be ordered and from which supplier at what price, and the orders already made for it.",
  "weather.find": "params {on?: YYYY-MM-DD}: the weather at the business for the coming days from MET Norway, and which jobs outside the rain falls on, with a dry day for each.",
  "job.signoff": "params {jobId}: what the customer said of the finished work: signed off by whom, what is not right, whether the photos may be shown, and the words for a post.",
  "jobs.week": "params {from?: YYYY-MM-DD}: the week, who is where: the people, their jobs and days off, the rain, and the jobs with no day yet.",
  "marketing.list": "no params: every finished job with where it stands for marketing (may be shown, still to ask, shown and where), and what the posts brought in: who asked for a quote, quotations, money paid.",
  "jobs.now": "no params: the jobs that need somebody now: to answer (is it finished, no day yet, a snag, material on its way), late, and today.",
  "quotes.path": "no params: everybody from quote to paid, by where they stand (waiting for a yes, the deposit, the material, the work, the last payment, paid this month), with what is still to come and who waits for somebody.",
  "quotes.next": "params {quotationId, percent? or amountMinor?}: what comes after a customer's yes: the deposit and what it comes to, the invoices made from the quotation, what is still to be invoiced, and the job.",
  "quotes.reopen": "params {quotationId}: a made quotation opened again to work on: the lines as the person said them (what was measured, what goes with what), its VAT, and whether it was sent.",
  "quotes.products": "params {text, marginPercent?}: products to quote whose name, code, brand or supplier holds the words, each with its price and, in-house, its listed cost.",
  "quotes.cost": "params {quotationId, marginPercent?, lines?: [{lineNo, marginPercent}]}: what a quote costs and keeps, in-house only: each line that names a stock item is costed at the preferred supplier's listed cost in force, in the line's own unit, with profit and margin (the part of the price kept); with marginPercent it also gives the price that keeps that margin. A line with no listed cost says so and is never guessed.",
  "supplier_prices.compare": "params {itemId, asOf?}: what each supplier charges for one item, compared per stock unit whatever unit they sell in, with the preferred supplier as the yardstick; another supplier is flagged only when cheaper by 5% or more, as a suggestion.",
  "supplier_prices.find": "params {supplierId?, itemId?, asOf?, history?}: what suppliers charge now (cost and recommended selling price per item and unit), optionally as at a date and with every change.",
  "item.price": "payload {itemId, unitPriceMinor, currency, effectiveFrom, note?}: set the selling price of an item from a date (the latest effective date is the price in force).",
  "stock.return": "payload {issueMoveId, quantityMilli, locationId, returnedOn, creditNoteId?, note?}: goods a customer sent back go into stock at the ORIGINAL cost of the issue they were taken from, never more than was issued.",
  "stock.writedowns": "params {itemId?: number, from?, to?: dates}: stock write-downs (diminution) with the amount, reason and the evidence on file. Needs permission to see costs.",
  "stock.valuation": "params {asOf: date, itemId?: number}: stock valued as at a date: per item the quantity, cost less the diminution recorded, and how much was written down. A place for an accountant to start, not a tax position.",
  "reports.customer_sales": "params {from?, to? (both or neither: this year so far), limit? (1-50, default 10)}: the best customers: what each was invoiced in the period (VAT included, invoices still in force), biggest first, with how much is paid and owing, their share of the total, and the invoices behind each row. Credit notes are not taken off.",
  "reports.aged_receivables": "params {asOf?: date}: what customers owe, grouped by days past due (not due, 1-30, 31-60, 61-90, over 90), per customer with the invoices behind each figure.",
  "reports.aged_payables": "params {asOf?: date}: what the business owes suppliers, grouped by days past due, per supplier with the bills behind each figure.",
  "reports.job_profit": "params {asOf?: date}: per job, income (invoiced before VAT), cost (expenses before VAT plus stock issued at cost), profit to date and margin; cost and profit are left out for a member who may not see stock values.",
  "reports.margin": "params {jobId? or documentId? (an invoice: its job is used), asOf?}: the margin on a sale: income before VAT, cost with materials only, and with labour when time has been logged; says labour is not factored in when none was; cost left out for a member who may not see stock values.",
  "reports.margin_history": "params {jobId? or documentId? (an invoice: its job is used), asOf?}: for each product issued to the job, the other finished jobs that used it, each with its margin, and an overall figure when there are at least two; says so in words when there is too little history; left out for a member who may not see stock values.",
  "reports.price_change": "params {itemId?, since?}: what each product cost the last time it came in against the time before (or the last time on or before `since`), per supplier, with the receipts behind both and the change in rand and percent; says so when there is only one receipt; cost left out for a member who may not see stock values.",
  "parties.import_preview": "params {role: customer|supplier, csv}: read a pasted list of customers or suppliers and say which columns were taken for what, which rows would be added and which would not and why; records nothing.",
  "items.import_preview": "params {csv}: read a pasted list of products and say which columns were taken for what, which rows would be added and which would not and why; records nothing.",
  "help.try_it": "params {}: examples of what the owner can say, from day one and as the business grows (a customer, a supplier, a product, an invoice); only what this member may do",
  "setup.status": "params {}: what is left to set up in the business (its details, first customers, suppliers, products, a bank account), worked out from the records; each item says whether it is done, why, and how to say it; one item is offered next; nothing is required.",
  "reports.morning_note": "params {asOf?}: the unprompted margin suggestions for the morning: the same rules, over jobs finished in the last three days and supplier prices that rose in the last fourteen, at most four items each with the facts behind it, and nothing when nothing qualifies; advice only, records nothing; left out for a member who may not see stock values.",
  "reports.margin_suggestions": "params {jobId? or documentId? (an invoice: its job is used), asOf?}: short suggestions about a job's margin from named rules, each with the facts behind it (margin under what earlier jobs of the same product made, labour heavier than usual, a supplier price that rose, hours not logged); advice only, records nothing; left out for a member who may not see stock values.",
  "reports.change": "params {from?, to?}: income, cost of sales, expenses and profit for a period against the period of the same length before it, with the accounts that moved most and plain statements of the differences. It never says why anything changed. With no dates: this month so far.",
  "reports.monthly": "params {months? 2 to 12, asOf?}: income, costs and profit from the books for each of the last months, oldest first.",
  "measures.list": "params {}: how each business figure is defined, in plain words.",
  "stock.rollforward": "params {from, to: dates}: opening stock value plus every kind of movement equals closing, with whether it agrees with the valuation at the end.",
  "stock.write_down": "payload {itemId, amountMinor, reason: damaged | obsolete | slow_moving | market_decline | other, evidence (10 to 200 characters), writtenDownOn}: carry ALL the stock of an item (at every place that holds it) at less, by amountMinor, without moving a unit. A write-down is of the whole item: stock value is kept per item.",
  "business.card.set": "payload {live? (true: anybody with the link can open the card), design? (clean | bold | dark; own needs a photo taken on the card's own screen), headline?, services? (a list of at most 8 short names), area?, hours?, person?, role?, whatsapp?, showAddress?, hideEmail?, phone?, email?, website?, accentColour? (#RRGGBB)}: what the business card says. The phone, email, website and colour are the same ones the invoices use.",
  "business.card": "params {}: what the business card says, the designs, and words to start from.",
  "business.brand.set": "payload {template? (classic | modern | minimal), accentColour? (#RRGGBB), font? (sans | serif), spacing? (compact | standard | roomy), phone?, email?, website?, bankAccounts? ([{bank, holder, number, branch?, type?, quote?, deposit?, final?}]: the last three say which papers show it), footerMessage?, invoiceTerms?, quotationTerms?, purchaseOrderTerms?, logo? (the facts of a prepared logo; the upload door makes these)}: how the business's documents look. Each may be null to clear it.",
  "business.profile.set": "payload {legalName?, tradingName?, address?, vatRegistered?, vatNumber?, companyRegistrationNumber?, mapPin? (latitude,longitude with at least 4 decimals: where Directions on the business card go)}: the business's own details.",
  "tax_lock.set": "payload {lockDate}: lock the tax period up to a date (it only moves forward).",
  "year.close": "payload {yearEnd (the last day of a finished financial year), reason?}: close a financial year: its profit or loss moves into retained earnings and the books are locked to that day. Years close in order and only when the books have no problems.",
  "year.reopen": "payload {yearEnd, reason}: reopen the latest closed year (the closing journal is reversed and the lock moves back).",
  "job.create": "payload {partyId (a customer), description, siteAddress?, scheduledOn? (its first day, YYYY-MM-DD), endsOn? (its last day, when it takes more than one), weekends? (true when Saturdays and Sundays in between are worked), assigneeId? (an installer), reference?, quotationId? (the accepted quotation it is the work of: it and its invoices are tied to the job)}: make a job for a customer. The same work for the same customer while one is open is refused, not added twice.",
  "job.schedule": "payload {jobId, scheduledOn (its first day, YYYY-MM-DD, or null to take it off the calendar), endsOn? (its last day; left out, it keeps as many days as it had; null for one day), weekends?, assigneeId? (who does it, when that changes too)}: put a job on a date or move it.",
  "job.place": "payload {jobId, siteAddress? (or null), mapPin? (latitude,longitude with at least 4 decimals, or null)}: where a job is. A new address takes the old spot off.",
  "place.find": "params {jobId} or {partyId}: where a job or a customer is, with a link to the map. A job with no address of its own is at its customer's.",
  "job.assign": "payload {jobId, assigneeId (an installer, or null to take the person off)}: put someone on a job.",
  "job.cancel": "payload {jobId, reason}: cancel a job, with a reason. It stays on record.",
  "job.link": "payload {jobId, documentId}: tie an existing quotation, invoice or expense to an open job (a quotation or invoice must be for the job's customer). The job then shows what it quoted, invoiced, was paid and spent.",
  "job.complete": "payload {jobId, material?: [{itemId, quantityMilli}], without?: [itemId]}: mark a job done; refused while material of its quotation never came and nobody said what became of it (record the delivery, job.sourced, or name it in without); what it was taken to have from stock is booked with it. A job also shows as done by itself once its tied invoices are paid in full; an open snag always stops it being done.",
  "job.snag_raise": "payload {jobId, note, needs?: [{itemId or words, quantityMilli, local?: true}]}: note a snag on a job (a small thing still to put right) and what it needs: what is on the shelf is kept for it, the rest is to be ordered (stock.order with shelf: [{itemId, stockMilli, snagId}]) or got locally. The job does not show as finished while a snag is open.",
  "job.log_time": "payload {jobId, workedOn: date, minutes (1 to 1440), rateMinor? (the hourly labour cost in cents; may be left out when workerId names a worker with an hourly rate on file, which is then copied into the entry), workerId? (must be a person on staff), note?}: log time worked on a job. It counts as labour cost on the job, with no VAT.",
  "job.time_void": "payload {jobId, timeId}: take back a time entry logged on a job by mistake.",
  "job.snag_change": "payload {jobId, snagId, needs?, got?: [key of a need, item:N or words:...], on?: date or null, assigneeId?}: what a snag needs, what was got locally, the day it is fixed and who goes.",
  "job.snag_close": "payload {jobId, snagId, material?: [{itemId, quantityMilli}]}: a snag is put right; what was kept for it goes to the job.",
  "party.overview": "params {partyId | partyName, asOf?}: how one customer or supplier is doing, in one answer: what they owe, open quotations, jobs, open cases, the lead they came from and their latest messages. Each figure names the records it was added up from (open a document with records.get). Only the parts the member may read are present.",
  "capacity.find": "params {from?: date, to?: date, assigneeId?, asOf?} (at most 62 days, default the next 14): for each installer and each day, off (time off), free, booked or double-booked, with the jobs; jobs with a date and no installer; and the clashes (booked on a day off, or two jobs one day). A clash is shown, never fixed for you.",
  "assets.find": "params {status?: active|retired|any, dueBy?: date, q?, limit?, asOf?}: what the business owns and keeps going (vans, machines, tools) with when each is next due for service, soonest first, and how many are due or overdue. What an asset cost is not here.",
  "cases.find": "params {status?: open|resolved|any, partyId?, assigneeId?, q?, limit?, asOf?}: service cases, the things customers reported that need attention (a lifting tile, a sticking door), longest-waiting first, each with its customer, the job it is about if any, who is on it, and how many days it has been open.",
  "leads.find": "params {status?: open|won|lost|any, stage?: new|contacted|quoted, q?, limit?}: people who asked about work and are not yet customers, newest first, with the pipeline (how many open leads at each stage and their rough value). A lead's value is a note, not a quotation, and is in no figure of the books.",
  "attention.find": "params {asOf?}: what needs attention now, in the order to look: overdue and soon-due supplier bills, customer invoices still owing 30 days after issue (no due date is recorded), overdue jobs, open snags, quotations that ran out, stock below its reorder level, and (for the owner) messages not yet matched to a customer. Each item says why and names its record; only what this key may read is listed.",
  "reminders.find": "params {status? (open by default; done, dropped or any), aboutKind? (party, document, job or page), aboutId? or aboutKey? (a page such as profit_and_loss), asOf?}: what the person said they need to do, each with the day, whether it is late, and the record or page it belongs to; a viewer sees only reminders about what they may see.",
  "reports.spend": "params {from?, to?, supplierId?}: what was spent by supplier (bills and expenses, VAT included), this month when no dates are given",
  "page.open": "params {page} or {partyId} or {paper, number}: which page of the app is meant; it only helps the app open it",
  "payment.reminder": "params {partyId} or {documentId}: a message asking a customer to pay what is outstanding, for a person to check and send; it sends and records nothing",
  "party.statement": "params {partyId, from?, to?}: a customer's statement with the balance after each line, the last three months when no dates are given",
  "reports.product_sales": "params {from?, to?, words?, compare?: year_before, sort?: margin | margin_percent | sales | quantity}: sales by product before VAT with the margin where the cost is known, this year so far when no dates are given",
  "insight.ask": "params {look?: kept | margin | sales | jobs | quotes_won | days_to_pay, by?: month | customer | product | installer | quote_size, from?, to?, against?: before | year_before, partyId?, installerId? or installerName?, words?}: how the business is doing over the last twelve months or the dates given, against the time before, with the parts that make up a difference in what was kept, and the records behind it",
  "insight.worth_knowing": "params {}: at most two things that stand out over the whole business (a supplier's price that rose while the selling price did not, quotes that get fewer yeses, a regular customer gone quiet or paying later, less kept of each rand, the same goods for less elsewhere), each with its figures and what it comes to. It says what changed, never why.",
  "insight.suppliers": "params {supplierId or one (a name), otherId or other (a name), from?, to?, words?}: the margin with one supplier against another on the products both have, on the same quantities, and whether it has turned; the last two years when no dates are given",
  "insight.what_if": "params {pricePercent?, materialPercent?, labourPercent?, workPercent?, monthlyMinor?, goalMinor? (for a year), withoutId? or without? (a customer's name), partyId?, from?, to?}: finished work worked out again with something changed, and how many jobs a cost or a goal takes. A sum on the past, never a forecast; it records nothing",
  "party.story": "params {partyId}: when a customer or supplier was last dealt with, whether it went quiet, what was written down about them, their price moves and bad deliveries. It never gives a cause",
  "records.find": "params {text?, kind?: invoices | bills | expenses | payments | credits | orders | deliveries | quotes | jobs | people | items | leads | cases | assets | papers, open?: true (invoices, bills, orders, quotes only), offset?, limit?}: any record by its words, number (#8), amount or date, newest first, paid and voided ones too.",
  "papers.find": "params {}: the photographed papers (slips, bills, delivery notes and others) this member may see, newest first, with the record each belongs to.",
  "calendar.find": "params {from, to (dates, at most 62 days apart), asOf?}: what falls on each day, as one list: reminders (with their time), open jobs on their booked day, bills you owe and invoices owed to you on their recorded due day; look only, and only what the viewer may see.",
  "jobs.find": "params {partyId?, assigneeId?, status? (open by default; done, cancelled or any), from?, to? (dates), asOf?}: jobs with their customer, site, date, person, whether they are overdue, and the money tied to them (quoted, invoiced, paid, spent, left over); dated jobs first, then the ones with no date.",
  "opening.balances": "payload {date, bankMinor?, cashMinor?}: the money in the main bank account and the cash on hand on the day the books start, as ONE opening journal against the owner's equity (owner only; once, reverse the journal to redo). Money owed by customers or to suppliers is not entered here: record the real unpaid invoices and bills; stock by a count.",
  "bank_account.add": "payload {name}: add a bank account (savings, card…); the engine picks its code. Payments and statements may then name it with bankAccountId.",
  "ledger.bank_accounts": "no params: the bank accounts with their ledger balances (the default account first); a bankAccountId names one of them.",
  "bank.transfer": "payload {fromAccountId, toAccountId, amountMinor, date, note?}: move money between two of the business's bank accounts (one balanced journal; reversible like any journal). Owner only.",
  "year_end.set": "payload {month (1 to 12), reason?}: set the month the financial year ends in (February until set).",
  "bank_match.confirm": "payload {matches: [{bankLineId, journalLineIds: [..]}]}: match statement lines to the entries on the bank account they are (a lump sum may be several entries); they must add up to the line. Matches only what a person approves.",
  "bank_match.undo": "payload {bankLineId, reason}: undo the match of a statement line (the history stays).",
  "bank_statement.import": "payload {periodFrom, periodTo, openingMinor, closingMinor, sourceName?, and EITHER lines [{date, description, amountMinor (money in positive, out negative), balanceMinor?}] OR csv (the statement text)}: bring in a bank statement. Lines already imported are skipped. It changes nothing in the books; matching comes later.",
  "books_lock.set": "payload {lockDate, reason?}: lock the books up to a date: nothing can be posted on or before it. Moving it back (unlocking) needs a reason.",
  "journal.post": "payload {date, kind: manual | opening, reason, lines: [{account: code, debitMinor | creditMinor}]}: a balanced manual journal (an accrual, a prepayment, depreciation) or the opening balances. Owner only. Accounts the engine keeps from invoices, bills and stock cannot be journalled into.",
  "ledger.trial_balance": "params {asOf?: date}: every account with its debits and credits to a date, and whether the books balance.",
  "ledger.account": "params {code, from?, to?}: one account's entries in date order with a running balance, each traced to the fact that caused it.",
  "ledger.profit_and_loss": "params {from, to: dates}: income, cost of sales, gross profit, expenses and profit for a period, by account.",
  "ledger.balance_sheet": "params {asOf: date}: assets, liabilities, equity and the profit earned to the date, and whether they balance.",
  "ledger.bank_suggestions": "params none: for bank statement lines not yet matched, which entries on the bank account they probably are: strong (one fit, the name appears), weak (one fit, no name: ask), ambiguous (several), unexplained (nothing fits: a fee, interest, an unknown deposit).",
  "ledger.cash_flow_indirect": "params from, to: why cash changed over a period, starting from profit: adjusted by what customers owe, stock, what is owed to suppliers, VAT and the owner's own money in and out; checked against the direct cash flow.",
  "ledger.years": "params asOf: where the financial year ends (a month; February until the owner sets it), the current and the previous financial year as dates, and the years already closed.",
  "ledger.bank_reconciliation": "params asOf?: the bank account against the latest bank statement: what the books say, what the statement says, the entries not yet on the statement, the statement lines not yet in the books, and anything unexplained.",
  "ledger.cash_flow": "params from, to: cash flow for a period from the bank and cash accounts: what came in and went out by cause, opening and closing balance.",
  "ledger.suspense": "params none: what the engine could not place, which sits in suspense until it is journalled where it belongs.",
  "ledger.reconciliation": "params none: the receivables, payables and inventory accounts against what the customer, supplier and stock records say, and any difference.",
  "journal.reverse": "payload {journalEventId, date, reason}: turn a manual journal round with a reversing entry.",
};

async function scopeOf(env: Env, who: WhoLike) {
  const scoped = await withEngineAvailability(env);
  const perms = permissionsFor(who.capabilities);
  const readable = READS.filter((r) => isAvailable(scoped, r.id) && r.permissions.every((p) => perms.has(p)));
  const writable = ENGINE_CONTRACTS.filter((c) => isAvailable(scoped, c.id) && (c.permissions ?? []).every((p) => perms.has(p)));
  return { readable, writable };
}

const askTool: EngineMcpTool = {
  name: "ask", route: null,
  description: "Ask The Office anything about this business in plain words, as you would ask the office manager: who owes money, what a customer owes, what was spent, which jobs are on, what a job made, why something changed. Use this FIRST for any question; the other tools are for exact requests. It only looks things up. One complete question at a time: it does not remember the last one, so name the customer, job or period again. answer is The Office's own sentence; figures holds the records behind it, and a long list may be shortened there (it says so), so take totals from The Office and not from a shortened list. You may add up, compare or rank the figures it gives, and point out what looks odd (a possible test entry, a duplicate), but say plainly which sums are your own and which figures are The Office's; never guess a figure, and never give a reason the records do not show.",
  inputSchema: { type: "object", properties: { question: { type: "string", minLength: 1, maxLength: 2000, description: "The question, complete in itself." } }, required: ["question"], additionalProperties: false },
  async run(env, args, who) {
    for (const k of Object.keys(args)) if (k !== "question") return bad(`unknown argument: ${k.slice(0, 40)}`);
    return askFromOutside(env, memberOf(who), args.question, "look");
  },
};

const tellTool: EngineMcpTool = {
  name: "tell", route: null, needsWrite: true,
  description: "Tell The Office something to do or record, in plain words, only when the person asked for it: a payment received, something bought, a customer to add, a reminder, a note to remember. A change to the business is HELD: you can never approve it, and a spoken yes does not either; tell the person it waits for them in The Office. A reminder or a note is kept at once. One thing at a time, with the name, the amount and whether VAT is included exactly as the person said them; never fill in what they did not say.",
  inputSchema: { type: "object", properties: { words: { type: "string", minLength: 1, maxLength: 2000, description: "What the person said, complete in itself." } }, required: ["words"], additionalProperties: false },
  async run(env, args, who) {
    for (const k of Object.keys(args)) if (k !== "words") return bad(`unknown argument: ${k.slice(0, 40)}`);
    return askFromOutside(env, memberOf(who), args.words, "propose");
  },
};

const listTool: EngineMcpTool = {
  name: "list_capabilities", route: null,
  description: "What this member may do in this business through The Office's engine: each capability with its kind (read or write), what it does and the shape of the request. Reads are answered; writes are only ever PROPOSED (a person approves them in The Office).",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  async run(env, args, who) {
    if (Object.keys(args).length > 0) return bad(`unknown argument: ${Object.keys(args)[0].slice(0, 40)}`);
    const { readable, writable } = await scopeOf(env, who);
    return { ok: true, data: { capabilities: [...readable.map((r) => ({ id: r.id, kind: "read", label: r.label, hint: HINTS[r.id] ?? r.label })), ...writable.map((c) => ({ id: c.id, kind: "write", label: c.label, hint: HINTS[c.id] ?? c.label }))] } };
  },
};

const readTool: EngineMcpTool = {
  name: "read", route: null,
  description: "Ask a read capability a question (see list_capabilities for the ones this member may use and the parameters of each). The answer is the engine's own figure, exactly as the app shows it; nothing is changed.",
  inputSchema: { type: "object", properties: { capability: { type: "string", description: "A read capability from list_capabilities." }, params: { type: "object", description: "Its parameters, as in its hint." } }, required: ["capability"], additionalProperties: false },
  async run(env, args, who) {
    for (const k of Object.keys(args)) if (k !== "capability" && k !== "params") return bad(`unknown argument: ${k.slice(0, 40)}`);
    if (typeof args.capability !== "string") return bad("capability must be text.");
    const params = args.params === undefined ? {} : args.params;
    if (!isObj(params)) return bad("params must be an object.");
    if (JSON.stringify(params).length > MAX_PARAMS_CHARS) return bad("params are too large.");
    const { readable } = await scopeOf(env, who);
    if (!readable.some((r) => r.id === args.capability)) return bad("That is not a read capability this member can use here (see list_capabilities).");
    const r = await invokeRead(env, memberOf(who), args.capability, params);
    if (r.status === "ok") return { ok: true, data: { status: "ok", result: r.result } };
    if (r.status === "ambiguous") return { ok: true, data: { status: "ambiguous", candidates: r.candidates } };
    return { ok: false, message: r.message, outcome: outcomeOf(r.code) };
  },
};

const proposeTool: EngineMcpTool = {
  name: "propose", route: null, needsWrite: true,
  description: "Propose a change (a write capability from list_capabilities). It is only PROPOSED and HELD: an assistant can never approve, and nothing is recorded until a person approves it in The Office. The engine checks the request exactly as it does in the app and says why if it refuses. Money is in cents (...Minor), tax rates in basis points (1500 = 15%), dates are YYYY-MM-DD.",
  inputSchema: { type: "object", properties: { capability: { type: "string", description: "A write capability from list_capabilities." }, payload: { type: "object", description: "Its request, as in its hint." }, note: { type: "string", maxLength: MAX_NOTE, description: "Optional: what you were asked or what you read, in your own words; it is kept with the proposal." } }, required: ["capability", "payload"], additionalProperties: false },
  async run(env, args, who) {
    for (const k of Object.keys(args)) if (k !== "capability" && k !== "payload" && k !== "note") return bad(`unknown argument: ${k.slice(0, 40)}`);
    if (typeof args.capability !== "string") return bad("capability must be text.");
    if (!isObj(args.payload)) return bad("payload must be an object.");
    if (JSON.stringify(args.payload).length > MAX_PARAMS_CHARS) return bad("payload is too large.");
    if (args.note !== undefined && (typeof args.note !== "string" || args.note.length > MAX_NOTE)) return bad(`note must be text of up to ${MAX_NOTE} characters.`);
    if (!ENGINE_CONTRACTS.some((c) => c.id === args.capability)) return bad("That is not a write capability (see list_capabilities).");
    const transcript = typeof args.note === "string" && args.note.trim() ? `(an outside assistant) ${args.note.trim()}` : `(an outside assistant proposed ${args.capability})`;
    const r = await proposeCapabilityAs(env, memberOf(who), { capability: args.capability, payload: args.payload, transcript, source: "mcp", interpreter: "model" });
    if (r.status === "held") return { ok: true, data: { status: "held", actionId: r.actionId, message: `${r.message} A person approves it in The Office; nothing is recorded until then.` } };
    return { ok: false, message: r.message, outcome: outcomeOf(r.code) };
  },
};

/** The engine tools this key may be offered: none unless a capability is available in this business and permitted to this member. */
export async function engineMcpTools(env: Env, who: WhoLike): Promise<EngineMcpTool[]> {
  const { readable, writable } = await scopeOf(env, who);
  const out: EngineMcpTool[] = [];
  // a capability with no permission of its own (records.get answers per record) is not a reason to offer tools to a member who may do nothing else: an installer is offered nothing
  if (![...readable, ...writable].some((c) => (c.permissions ?? []).length > 0)) return out;
  if (readable.length > 0) out.push(askTool);   // first: an assistant in a hurry (a voice) takes the plain one
  if (writable.length > 0) out.push(tellTool);
  if (readable.length + writable.length > 0) out.push(listTool);
  if (readable.length > 0) out.push(readTool);
  if (writable.length > 0) out.push(proposeTool);
  return out;
}
