// The engine's capabilities: two READS (receivables.query, records.get) and three held WRITES (payment.record, payment.correct, invoice.issue). Each declares what it needs in the ENGINE's permission vocabulary,
// validates its input strictly (a field nobody declared is refused, text is never coerced), and says what "valid now" means for it. A write is held for approval and carries the version of the facts it was proposed
// against (and, for a payment, the EXACT allocations the approver is approving): at confirm the check runs again inside the transaction, so an approval is only ever for what it showed.
// What a document KIND means is not decided here; whether a kind is settled by money is the business's configuration (config.ts).
import { ABOUT_KINDS, findReminders, isPageKey, type AboutKind } from "./reminders";
import { MAX_CALENDAR_DAYS, calendarFor, daysInclusive, isCalendarDay } from "./calendar";
import { glossary, MAX_TERMS, memoriesAbout, recall, SUBJECT_KINDS, type SubjectKind } from "./memory";
import { CHANNELS, findMessages, mayView, messageById, filesOf, type Channel, type Find } from "./inbox";
import { applyBrand, brandGaps, checkBrandChange, currentBrand, DEFAULT_ACCENT, FONTS, SPACINGS, TEMPLATES, type BrandChange } from "./brand";
import type { Env } from "../types";
import type { CapabilityContract } from "../capability-contract";
import { EngineError } from "./errors";
import * as facts from "./facts";
import { isEffective, outstandingForDocument, outstandingForParty } from "./ledger";
import { readDraft } from "./drafts";
import { planSale, wantedIn } from "./sale-stock";
import * as reports from "./ledger-reports";
import { booksLockDate, checkJournalInput, checkOpeningInput, openingJournal, type OpeningInput, planJournal, planJournalReversal, type JournalInput } from "./journal";
import { checkYearEnd, closedYears, yearEndMonth, yearsView } from "./periods";
import { checkCloseInput, checkReopenInput, planClose, planReopen, type CloseInput, type ReopenInput } from "./year-close";
import { checkMatchInput, checkStatementInput, checkUnmatchInput, planMatches, planStatement, planUnmatch, suggestMatches, type MatchInput, type StatementInput, type UnmatchInput } from "./bank";
import { sentLinks } from "./sent-links";
import { RECORD_KINDS, recordView, versionOf, type RecordKind, type ViewerContext } from "./records";
import type { EnginePermission } from "./permissions";
import { unappliedCreditForParty } from "./ledger";
import { bankAccounts, checkedBankAccount, checkAddInput, checkBankTransferInput, planBankTransfer, type BankTransferInput, planAdd as planBankAccountAdd } from "./bank-accounts";
import { allQuotations, checkDate, checkLines, checkReference, planQuotationAcceptance, planQuotationRevision, type QuoteLine } from "./quotations";
import { checkListInput, checkPriceList, checkPriceListInput, planPriceList, type ListCheckInput, type PriceListInput } from "./price-list";
import { checkOther, planOther, takenOption, type OtherOption } from "./quote-other";
import { checkPhotos, planPhotos, sampleList, workPhotos, type QuotePhoto } from "./quote-photos";
import { isDepositPercent } from "./deposit";
import { quotationInvoice, quotesNext } from "./won-capability";
import { quotesPath } from "./quote-path";
import { jobsNowRead } from "./jobs-now";
import { marketingRead } from "./marketing";
import { weatherFind } from "./weather";
import { jobsWeekRead } from "./jobs-week";
import { jobSignOff } from "./sign-off-capability";
import { wonWaiting } from "./won";
import { quotationOrder, quotesMaterial } from "./quote-order-capability";
import { checkMade, checkQuoteReopen, reopenQuote, type Made } from "./quote-reopen";
import { checkDraftInput, checkProductsInput, quoteDraft, quoteProducts, type DraftInput, type ProductsInput } from "./quote-draft";
import { checkCustomer, checkNewCustomer, checkPricesAre, quoteLines, quoteTotals, stillToSay, type NewCustomer, type PricesAre } from "./spoken-quote";
import { documentTotals as sumTotals } from "./money";
import { STANDARD_RATE_BP, applyProfile, businessProfile, checkProfileChange, taxLockDate, vatSummary, type ProfileChange } from "./business";
import { movementAvailable, planPaymentAllocation, planPaymentRefund, refundMovementOrThrow } from "./credits";
import { allWriteDowns, checkWriteDownInput, planWriteDown, rollforward, valuationAsAt, type WriteDownInput } from "./stock";
import { morningNote } from "./morning";
import { setupStatus } from "./setup";
import { tryIts } from "./tryit";
import { MAX_IMPORT_ROWS, previewImport, type PartyRow } from "./import";
import { agedPayables, agedReceivables, customerSales, jobProfit, marginFor, marginHistory, marginSuggestions, priceChange, MEASURES, monthRange, monthlyTrend, periodChange } from "./measures";
import { stockForJob, checkPriceInput, checkReturnInput, fulfilment, marginReport, planPrice, planReturn, priceHistory, priceInForce, type PriceInput, type ReturnInput } from "./stock";
import { checkCompareInput, compareQuote, linkRevision, optionRevision, repriceRevision, type CompareInput } from "./quote-scenarios";
import { allSystems, buildSystem, checkBuildInput, checkSystemInput, describeSystem, planSystem, systemOf, type BuildInput, type SystemInput } from "./product-systems";
import { checkQuoteCostInput, quoteCost, type QuoteCostInput } from "./quote-cost";
import { checkDeliveryInput, checkLineItems, planDelivery, planLineItems, type DeliveryInput, type OrderLineItem } from "./stock";
import { goodsUnbilled } from "./bills";
import { allReservations, checkCountInput, checkReleaseInput, checkReserveInput, planCount, planRelease, planReserve, reorderSuggestions, reservationDocument, type CountInput, type ReleaseInput, type ReserveInput } from "./stock";
import { countPlan, MAX_PLAN_SIZE } from "./stock-count-plan";
import { checkRelotInput, planRelot, type RelotInput, ADJUST_REASONS, allItemIds, allLocations, checkAdjustInput, checkIssueInput, checkItemInput, checkItemRevision, checkLocationInput, checkReceiveInput, checkReverseInput as checkStockReverse, checkTransferInput, itemProfile, planAdjust, planIssue, planItem, planItemRevision, planLocation, planReceive, planReverse, planTransfer, stockLedger, stockReport, type AdjustInput, type IssueInput, type ItemInput, type ItemRevision, type LocationInput, type ReceiveInput, type StockReverseInput, type TransferInput } from "./stock";
import { deliveryArrive } from "./delivery-capability";
import { paperRecord, papersFind } from "./paper-capability";
import { businessCardRead, businessCardSet } from "./card-capability";
import { recordsFind } from "./finder-capability";
import { STORY_READS } from "./story-capability";
import { INSIGHT_READS } from "./insight-capability";
import { itemSortSet, itemSortsFind } from "./sort-capability";
import { photosOfJob } from "./job-photos";
import { assumedFor, checkAccounted, checkTaken } from "./job-ready";
import { jobLoad, jobReturned, jobSourced, saleHandover, stockLineRead, stockOrder, stockOrderPlan } from "./stock-line-capability";
import { checkPlaceInput, placeOf, planPlace, type PlaceInput } from "./job-place";
import { history as recordHistory } from "./records";
import { allBills, checkBillInput, planBill, planBillVoid, planSupplierPayment, type BillInput } from "./bills";
import { allOrders, checkReceiptLines, checkShortText, planCancel, planOrder, planReceipt, type ReceiptLineInput } from "./purchasing";
import { allExpenses, checkExpenseInput, EXPENSE_CATEGORIES, planExpense, planExpenseVoid, type ExpenseInput } from "./expenses";
import { creditAvailable, debitsOf, planCreditApplication, planDebitNote, planRefund, planVoid } from "./credits";
import { checkCreditLines, checkReason, planCreditNote, type CreditLineInput } from "./credits";
import { runReview } from "./review";
import { attentionItems, recordedDueOn } from "./attention";
import { capacityFor, checkTimeOffCancelInput, checkTimeOffInput, DEFAULT_RANGE_DAYS, MAX_RANGE_DAYS, planTimeOff, planTimeOffCancel, addDays as addDaysIso, type TimeOffInput } from "./capacity";
import { allAssets, checkAssetEditInput, checkAssetInput, checkRetireInput, checkServiceInput, planAsset, planAssetEdit, planRetire, planService, type AssetInput } from "./assets";
import { partyOverview } from "./overview";
import { allCases, checkCaseAssignInput, checkCaseEditInput, checkCaseInput, checkResolveInput, planCase, planCaseAssign, planCaseEdit, planResolve, type CaseInput } from "./cases";
import { HISTORY_KINDS, historyOf, type HistoryKind } from "./history";
import { allLeads, checkAdvanceInput, checkLeadEditInput, checkLeadInput, checkLoseInput, checkWinInput, planAdvance, planLead, planLeadEdit, planLose, planWin, STAGES, type LeadInput } from "./leads";
import { type CompleteInput, allJobs, linkedDocuments, checkAssignInput, checkCancelInput, checkCompleteInput, checkJobInput, checkLinkInput, checkScheduleInput, checkSnagChangeInput, checkSnagCloseInput, checkSnagRaiseInput, planAssign, planComplete, planJob, planSnagChange, planSnagClose, planSnagRaise, planTimeLog, planTimeVoid, checkTimeLogInput, checkTimeVoidInput, labourFor, type TimeLogInput, planJobCancel, planLink, planSchedule, type JobInput, type ScheduleInput, type SnagChange, type SnagClose, type SnagInput } from "./jobs";
import { fixedSnag, ordersOfJob } from "./job-card";
import { checkNeedsExist, checkTook, hereFor, snagsNow } from "./snag-needs";
import { allProfiles, applyRevision, checkContact, checkName, checkRoles, holderOfName, partyProfile, PARTY_ROLES, sameName } from "./parties";

type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min = 1): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min;
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
const stray = (o: Record<string, unknown>, allowed: readonly string[]): string | undefined => Object.keys(o).find((k) => o[k] !== undefined && !allowed.includes(k));
const one = <T>(env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).first<T>();
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);

// ---- reads -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export class Ambiguous extends Error {
  readonly candidates: Array<{ id: number; name: string }>;
  constructor(candidates: Array<{ id: number; name: string }>) { super("more than one match"); this.candidates = candidates; }
}
export interface ReadCapability<P> {
  id: string;
  label: string;
  permissions: readonly EnginePermission[];
  validate(params: unknown): Checked<P>;
  run(env: Env, viewer: ViewerContext, value: P): Promise<unknown>;
}

export const receivablesQuery: ReadCapability<{ partyId?: number; partyName?: string }> = {
  id: "receivables.query",
  label: "Reading what a customer owes",
  permissions: ["receivables.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["partyId", "partyName"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const hasId = params.partyId !== undefined, hasName = params.partyName !== undefined;
    if (hasId === hasName) return { ok: false, reason: "give either partyId or partyName" };
    if (hasId) return whole(params.partyId) ? { ok: true, value: { partyId: params.partyId } } : { ok: false, reason: "partyId must be a record number" };
    return typeof params.partyName === "string" && params.partyName.trim() ? { ok: true, value: { partyName: params.partyName.trim() } } : { ok: false, reason: "partyName must be text" };
  },
  async run(env, _viewer, value) {
    let party: { id: number; name: string } | null;
    if (value.partyId !== undefined) { const p = await partyProfile(env, value.partyId); party = p ? { id: p.id, name: p.name } : null; }
    else {
      const rows = (await allProfiles(env)).filter((p) => sameName(p.name, value.partyName!)).map((p) => ({ id: p.id, name: p.name }));
      if (rows.length > 1) throw new Ambiguous(rows);
      party = rows[0] ?? null;
    }
    if (!party) throw new EngineError("not_found", "There is no such customer.");
    const acct = await outstandingForParty(env, party.id);
    const currency = acct.documents[0] ? (await one<{ currency: string }>(env, "SELECT currency FROM eng_document WHERE id = ?", acct.documents[0].id))?.currency ?? null : null;
    return {
      party: { id: party.id, name: party.name }, currency, totalMinor: acct.totalMinor, unappliedCreditMinor: await unappliedCreditForParty(env, party.id),
      documents: acct.documents.map((d) => ({ ref: { kind: "document", id: d.id }, number: d.number, kind: d.kind, issuedOn: d.issuedOn, grossMinor: d.grossMinor, allocatedMinor: d.allocatedMinor, outstandingMinor: d.outstandingMinor })),
      version: await versionOf(env, { kind: "party", id: party.id }), derivedBy: "ledger.outstandingForParty",
    };
  },
};

export const recordsGet: ReadCapability<{ kind: RecordKind; id: number }> = {
  id: "records.get",
  label: "Opening a record",
  permissions: [],   // any member may ASK; what each kind of record shows, and to whom, is decided per kind (a record not visible to the member answers exactly as one that does not exist)
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["kind", "id"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (typeof params.kind !== "string" || !(RECORD_KINDS as readonly string[]).includes(params.kind)) return { ok: false, reason: `kind must be one of ${RECORD_KINDS.join(", ")}` };
    if (!whole(params.id)) return { ok: false, reason: "id must be a record number" };
    return { ok: true, value: { kind: params.kind as RecordKind, id: params.id } };
  },
  async run(env, viewer, value) {
    const view = await recordView(env, viewer, { kind: value.kind, id: value.id });
    if (!view) throw new EngineError("not_found", "There is no such record.");
    return view;
  },
};
/** How many rows of a list are sent. A sentence is answered from 50; the app asks for its whole list, because a row that is left out cannot be looked for there (docs/decisions/finding.md, "The first fifty"). */
const LIST = 50, WHOLE_LIST = 5000;
const rowsAsked = (v: unknown): v is number | undefined => v === undefined || (whole(v) && v <= WHOLE_LIST);
// Finding customers and suppliers: by part of the current name, by role, or both; with neither it lists them all (up to 50, and says when there are more).
export const partiesFind: ReadCapability<{ id?: number; name?: string; role?: string; limit?: number }> = {
  id: "parties.find",
  label: "Finding customers and suppliers",
  permissions: ["party.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["id", "name", "role", "limit"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!rowsAsked(params.limit)) return { ok: false, reason: `limit must be a whole number up to ${WHOLE_LIST}` };
    const out: { id?: number; name?: string; role?: string; limit?: number } = params.limit !== undefined ? { limit: params.limit } : {};
    if (params.id !== undefined) { if (!whole(params.id)) return { ok: false, reason: "id must be a record number" }; out.id = params.id; }
    if (params.name !== undefined) { if (typeof params.name !== "string" || !params.name.trim()) return { ok: false, reason: "name must be text" }; out.name = params.name.trim(); }
    if (params.role !== undefined) { if (typeof params.role !== "string" || !(PARTY_ROLES as readonly string[]).includes(params.role)) return { ok: false, reason: `role must be ${PARTY_ROLES.join(" or ")}` }; out.role = params.role; }
    return { ok: true, value: out };
  },
  async run(env, viewer, value) {
    const needle = value.name ? value.name.toLowerCase() : null;
    const hits = (await allProfiles(env)).filter((p) => (value.id === undefined || p.id === value.id) && (!needle || p.name.toLowerCase().includes(needle)) && (!value.role || p.roles.includes(value.role)));
    return {
      parties: hits.slice(0, value.limit ?? LIST).map((p) => ({ ref: { kind: "party", id: p.id }, id: p.id, name: p.name, kind: p.kind, roles: p.roles, contact: showValue(viewer) ? p.contact : Object.fromEntries(Object.entries(p.contact).filter(([k]) => k !== "hourlyRateMinor")) })),
      count: hits.length, truncated: hits.length > (value.limit ?? LIST), derivedBy: "parties.allProfiles",
    };
  },
};


// ---- writes ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const ctxOf = (c: { actionId: number; actorEmail: string | null; captureId?: number | null }, id: string) => ({ actorEmail: c.actorEmail, approvedBy: c.actorEmail, captureId: c.captureId ?? null, proposalId: c.actionId, contract: id, contractVersion: 1 });
type Allocation = { documentId: number; amountMinor: number };
const allocationsOf = (raw: unknown): Checked<Allocation[]> => {
  if (!Array.isArray(raw)) return { ok: false, reason: "allocations must be a list" };
  const out: Allocation[] = [];
  for (const a of raw) {
    if (!isObj(a) || stray(a, ["documentId", "amountMinor"]) || !whole(a.documentId) || !whole(a.amountMinor)) return { ok: false, reason: "each allocation needs a documentId and a whole amountMinor of at least 1" };
    out.push({ documentId: a.documentId, amountMinor: a.amountMinor });
  }
  return { ok: true, value: out };
};

interface PaymentRecord { partyId: number; amountMinor: number; currency: string; occurredOn: string; method?: string | null; bankAccountId?: number; allocations?: Allocation[]; allocate?: "oldest_first"; basedOn?: { partyVersion: number } }
export const paymentRecord: CapabilityContract<PaymentRecord> = {
  id: "payment.record", heldType: "engine.payment.record", label: "Recording a payment", requires: [], permissions: ["payment.record"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the payment must be an object" };
    const s = stray(payload, ["partyId", "amountMinor", "currency", "occurredOn", "method", "bankAccountId", "allocations", "allocate", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of a payment` };
    if (!whole(payload.partyId)) return { ok: false, reason: "partyId must be a record number" };
    if (!whole(payload.amountMinor)) return { ok: false, reason: "amountMinor must be a whole number of at least 1" };
    if (typeof payload.currency !== "string" || !/^[A-Z]{3}$/.test(payload.currency)) return { ok: false, reason: "currency must be a 3-letter code" };
    if (!isDate(payload.occurredOn)) return { ok: false, reason: "occurredOn must be a calendar date" };
    if (payload.method !== undefined && payload.method !== null && typeof payload.method !== "string") return { ok: false, reason: "method must be text" };
    if (payload.bankAccountId !== undefined && !whole(payload.bankAccountId)) return { ok: false, reason: "bankAccountId must be a record number" };
    if (payload.allocate !== undefined && payload.allocate !== "oldest_first") return { ok: false, reason: "allocate can only be oldest_first" };
    if (payload.allocate !== undefined && payload.allocations !== undefined) return { ok: false, reason: "give allocations or allocate, not both" };
    let allocations: Allocation[] | undefined;
    if (payload.allocations !== undefined) { const a = allocationsOf(payload.allocations); if (!a.ok) return a; allocations = a.value; }
    let basedOn: { partyVersion: number } | undefined;
    if (payload.basedOn !== undefined) { if (!isObj(payload.basedOn) || stray(payload.basedOn, ["partyVersion"]) || !whole(payload.basedOn.partyVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; basedOn = { partyVersion: payload.basedOn.partyVersion as number }; }
    return { ok: true, value: { partyId: payload.partyId, amountMinor: payload.amountMinor, currency: payload.currency, occurredOn: payload.occurredOn, ...(payload.method !== undefined ? { method: payload.method as string | null } : {}), ...(payload.bankAccountId !== undefined ? { bankAccountId: payload.bankAccountId as number } : {}), ...(allocations ? { allocations } : {}), ...(payload.allocate ? { allocate: "oldest_first" as const } : {}), ...(basedOn ? { basedOn } : {}) } };
  },
  // At the door: turn an instruction ("oldest first") into the EXACT allocations the approver will be approving, and note the version of the account they are based on.
  async stamp(env, value) {
    if (!(await one(env, "SELECT 1 AS ok FROM eng_party WHERE id = ?", value.partyId))) throw new EngineError("not_found", "There is no such customer.");
    let allocations = value.allocations;
    if (value.allocate === "oldest_first") {
      allocations = [];
      let left = value.amountMinor;
      for (const d of (await outstandingForParty(env, value.partyId)).documents) {
        if (left <= 0) break;
        if (d.outstandingMinor <= 0) continue;
        if ((await one<{ currency: string }>(env, "SELECT currency FROM eng_document WHERE id = ?", d.id))?.currency !== value.currency) continue;
        const take = Math.min(left, d.outstandingMinor);
        allocations.push({ documentId: d.id, amountMinor: take });
        left -= take;
      }
    }
    const { allocate: _instruction, ...rest } = value;
    return { ...rest, allocations: allocations ?? [], basedOn: { partyVersion: await versionOf(env, { kind: "party", id: value.partyId }) } };
  },
  async check(env, value) {
    if (!(await one(env, "SELECT 1 AS ok FROM eng_party WHERE id = ?", value.partyId))) throw new EngineError("not_found", "There is no such customer.");
    await checkedBankAccount(env, value.bankAccountId, value.method);
    if (value.basedOn && (await versionOf(env, { kind: "party", id: value.partyId })) !== value.basedOn.partyVersion) throw new EngineError("stale", "The account changed after this was proposed, so it needs to be proposed again.");
    let total = 0;
    for (const a of value.allocations ?? []) {
      total += a.amountMinor;
      const doc = await one<{ party_id: number; currency: string }>(env, "SELECT party_id, currency FROM eng_document WHERE id = ?", a.documentId);
      if (!doc) throw new EngineError("not_found", `Document ${a.documentId} does not exist.`);
      if (!(await isEffective(env, "document", a.documentId))) throw new EngineError("not_effective", `Document ${a.documentId} has been reversed.`);
      if (doc.party_id !== value.partyId) throw new EngineError("invalid_state", "A payment can only settle its own customer's invoices.");
      if (doc.currency !== value.currency) throw new EngineError("currency_mismatch", "That payment is in a different currency from the invoice.");
      if (a.amountMinor > (await outstandingForDocument(env, a.documentId))) throw new EngineError("over_allocated", `That is more than document ${a.documentId} still owes.`);
    }
    if (total > value.amountMinor) throw new EngineError("over_allocated", "The allocations add up to more than the payment.");
  },
  async execute(env, v, c) {
    const r = await facts.recordPayment(env, { direction: "in", partyId: v.partyId, amountMinor: v.amountMinor, currency: v.currency, occurredOn: v.occurredOn, method: v.method ?? null, bankAccountId: v.bankAccountId ?? null, allocations: v.allocations ?? [] }, ctxOf(c, "payment.record"));
    return { movementId: r.movementId, allocationIds: r.allocationIds };
  },
};

interface PaymentCorrect { movementId: number; reason: string; replacement: { partyId: number; amountMinor?: number; occurredOn?: string; method?: string | null; allocations?: Allocation[] }; basedOn?: { movementVersion: number } }
export const paymentCorrect: CapabilityContract<PaymentCorrect> = {
  id: "payment.correct", heldType: "engine.payment.correct", label: "Correcting a payment", requires: [], permissions: ["payment.correct"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the correction must be an object" };
    const s = stray(payload, ["movementId", "reason", "replacement", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of a correction` };
    if (!whole(payload.movementId)) return { ok: false, reason: "movementId must be a record number" };
    if (typeof payload.reason !== "string" || !payload.reason.trim()) return { ok: false, reason: "a reason is required" };
    const r = payload.replacement;
    if (!isObj(r) || stray(r, ["partyId", "amountMinor", "occurredOn", "method", "allocations"]) || !whole(r.partyId)) return { ok: false, reason: "the replacement needs a partyId and may only carry amountMinor, occurredOn, method and allocations" };
    if (r.amountMinor !== undefined && !whole(r.amountMinor)) return { ok: false, reason: "amountMinor must be a whole number of at least 1" };
    if (r.occurredOn !== undefined && !isDate(r.occurredOn)) return { ok: false, reason: "occurredOn must be a calendar date" };
    let allocations: Allocation[] | undefined;
    if (r.allocations !== undefined) { const a = allocationsOf(r.allocations); if (!a.ok) return a; allocations = a.value; }
    let basedOn: { movementVersion: number } | undefined;
    if (payload.basedOn !== undefined) { if (!isObj(payload.basedOn) || stray(payload.basedOn, ["movementVersion"]) || !whole(payload.basedOn.movementVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; basedOn = { movementVersion: payload.basedOn.movementVersion as number }; }
    return { ok: true, value: { movementId: payload.movementId, reason: payload.reason.trim(), replacement: { partyId: r.partyId, ...(r.amountMinor !== undefined ? { amountMinor: r.amountMinor as number } : {}), ...(r.occurredOn !== undefined ? { occurredOn: r.occurredOn as string } : {}), ...(r.method !== undefined ? { method: r.method as string | null } : {}), ...(allocations ? { allocations } : {}) }, ...(basedOn ? { basedOn } : {}) } };
  },
  async stamp(env, value) { return { ...value, basedOn: { movementVersion: await versionOf(env, { kind: "movement", id: value.movementId }) } }; },
  async check(env, value) {
    if (!(await one(env, "SELECT 1 AS ok FROM eng_money_movement WHERE id = ?", value.movementId))) throw new EngineError("not_found", "There is no such payment.");
    if (value.basedOn && (await versionOf(env, { kind: "movement", id: value.movementId })) !== value.basedOn.movementVersion) throw new EngineError("stale", "That payment changed after this was proposed, so it needs to be proposed again.");
    if (!(await isEffective(env, "movement", value.movementId))) throw new EngineError("not_effective", "That payment has already been reversed.");
  },
  async execute(env, v, c) {
    const r = await facts.correctMovement(env, { movementId: v.movementId, reason: v.reason, replacement: v.replacement }, ctxOf(c, "payment.correct"));
    return { reversalId: r.reversalId, replacementMovementId: r.replacementMovementId, allocationIds: r.allocationIds };
  },
};

interface InvoiceIssue { draftId: number; expectedVersion: number; /** Whether what is here for it goes out of stock with the same yes (sale-stock.ts). */ stock?: "out" | "none" }
export const invoiceIssue: CapabilityContract<InvoiceIssue> = {
  id: "invoice.issue", heldType: "engine.invoice.issue", label: "Issuing an invoice", requires: [], permissions: ["invoice.issue"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["draftId", "expectedVersion", "stock"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.draftId)) return { ok: false, reason: "draftId must be a record number" };
    if (!whole(payload.expectedVersion)) return { ok: false, reason: "expectedVersion must be the version of the draft that was approved" };
    if (payload.stock !== undefined && payload.stock !== "out" && payload.stock !== "none") return { ok: false, reason: "stock is out (what is here goes out with the invoice) or none" };
    return { ok: true, value: { draftId: payload.draftId, expectedVersion: payload.expectedVersion, ...(payload.stock !== undefined ? { stock: payload.stock } : {}) } };
  },
  // a line that names a product is taken from the shelf by the same yes, unless somebody says not to (sale-stock.ts)
  async stamp(env, v) {
    if (v.stock !== undefined) return v; const d = await readDraft(env, v.draftId).catch(() => null);
    return d && d.issuedDocumentId === null && (await planSale(env, wantedIn(d.payload as Record<string, unknown>))).lines.length ? { ...v, stock: "out" } : v;
  },
  async check(env, value) {
    const d = await readDraft(env, value.draftId);
    if (d.issuedDocumentId !== null) throw new EngineError("invalid_state", "That draft has already been issued.");
    if (d.version !== value.expectedVersion) throw new EngineError("stale", "The draft changed after it was approved, so it needs to be approved again.");
    if (!d.validation.ok) throw new EngineError("invalid_state", "The draft is not ready to issue.");
    // the items the lines name must exist, be active and be in the line's unit (the same rules the order lines follow), so a bad one is refused here and not at the approval
    const lines = (d.payload.lines as Array<{ unit?: unknown; itemId?: unknown }>) ?? [];
    const named = lines.flatMap((l, i) => (typeof l.itemId === "number" ? [{ lineNo: i + 1, itemId: l.itemId }] : []));
    if (named.length) await planLineItems(env, named, lines.map((l) => ({ unit: typeof l.unit === "string" ? l.unit : null })));
  },
  async execute(env, v, c) {
    const d = await readDraft(env, v.draftId), r = await facts.issueInvoice(env, v.draftId, v.expectedVersion, v.stock === "out", String((d.payload as Record<string, unknown>).issuedOn ?? businessToday()), ctxOf(c, "invoice.issue"));
    return { documentId: r.documentId, number: r.number };
  },
};

// ---- customers and suppliers -------------------------------------------------------------------------------------------------------------------------------------------------------------------
const nameTaken = async (env: Env, name: string, exceptId?: number) => {
  const h = await holderOfName(env, name, exceptId);
  if (h) throw new EngineError("duplicate", `There is already a customer or supplier called ${h.name}. Add the role to that record instead of making a second one.`);
};

interface PartyCreate { kind: "person" | "organisation"; name: string; roles: string[]; contact?: Record<string, string> }
export const partyCreate: CapabilityContract<PartyCreate> = {
  id: "party.create", heldType: "engine.party.create", label: "Adding a customer or supplier", requires: [], permissions: ["party.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the party must be an object" };
    const s = stray(payload, ["kind", "name", "roles", "contact"]);
    if (s) return { ok: false, reason: `${s} is not a field of a party` };
    if (payload.kind !== "person" && payload.kind !== "organisation") return { ok: false, reason: "kind must be person or organisation" };
    const name = checkName(payload.name); if (!name.ok) return name;
    const roles = checkRoles(payload.roles, "roles", 1); if (!roles.ok) return roles;
    let contact: Record<string, string> | undefined;
    if (payload.contact !== undefined) { const c = checkContact(payload.contact, false); if (!c.ok) return c; contact = c.value as Record<string, string>; }
    return { ok: true, value: { kind: payload.kind, name: name.value, roles: roles.value, ...(contact && Object.keys(contact).length ? { contact } : {}) } };
  },
  async check(env, value) { await nameTaken(env, value.name); },
  async execute(env, v, c) {
    const r = await facts.recordParty(env, { kind: v.kind, name: v.name, roles: v.roles, ...(v.contact ? { contact: v.contact } : {}) }, ctxOf(c, "party.create"));
    return { partyId: r.id, eventId: r.eventId };
  },
};

interface PartyEdit { partyId: number; name?: string; addRoles?: string[]; removeRoles?: string[]; contact?: Record<string, string | null>; basedOn?: { partyVersion: number } }
export const partyEdit: CapabilityContract<PartyEdit> = {
  id: "party.edit", heldType: "engine.party.edit", label: "Changing a customer or supplier", requires: [], permissions: ["party.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the change must be an object" };
    const s = stray(payload, ["partyId", "name", "addRoles", "removeRoles", "contact", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of a change` };
    if (!whole(payload.partyId)) return { ok: false, reason: "partyId must be a record number" };
    const out: PartyEdit = { partyId: payload.partyId };
    if (payload.name !== undefined) { const n = checkName(payload.name); if (!n.ok) return n; out.name = n.value; }
    if (payload.addRoles !== undefined) { const r = checkRoles(payload.addRoles, "addRoles", 1); if (!r.ok) return r; out.addRoles = r.value; }
    if (payload.removeRoles !== undefined) { const r = checkRoles(payload.removeRoles, "removeRoles", 1); if (!r.ok) return r; out.removeRoles = r.value; }
    if (payload.contact !== undefined) { const c = checkContact(payload.contact, true); if (!c.ok) return c; out.contact = c.value; }
    if (out.name === undefined && out.addRoles === undefined && out.removeRoles === undefined && (out.contact === undefined || Object.keys(out.contact).length === 0)) return { ok: false, reason: "say what to change: a name, a role or a contact detail" };
    if (payload.basedOn !== undefined) { if (!isObj(payload.basedOn) || stray(payload.basedOn, ["partyVersion"]) || !whole(payload.basedOn.partyVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { partyVersion: payload.basedOn.partyVersion as number }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) {
    if (!(await partyProfile(env, value.partyId))) throw new EngineError("not_found", "There is no such customer or supplier.");
    return { ...value, basedOn: { partyVersion: await versionOf(env, { kind: "party", id: value.partyId }) } };
  },
  async check(env, value) {
    const now = await partyProfile(env, value.partyId);
    if (!now) throw new EngineError("not_found", "There is no such customer or supplier.");
    if (value.basedOn && (await versionOf(env, { kind: "party", id: value.partyId })) !== value.basedOn.partyVersion) throw new EngineError("stale", "That record changed after this was proposed, so it needs to be proposed again.");
    const plan = applyRevision(now, { name: value.name, addRoles: value.addRoles, removeRoles: value.removeRoles, contact: value.contact });
    if (!plan.ok) throw new EngineError(plan.code, plan.reason);
    if (value.name !== undefined) await nameTaken(env, value.name, value.partyId);
  },
  async execute(env, v, c) {
    const r = await facts.reviseParty(env, { partyId: v.partyId, name: v.name, addRoles: v.addRoles, removeRoles: v.removeRoles, contact: v.contact }, ctxOf(c, "party.edit"));
    return { partyId: v.partyId, eventId: r.eventId };
  },
};

// ---- quotations --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// A quotation is a document of kind "quotation" for a customer. Creating, revising and accepting are held writes a person approves; the approval is shown the exact total the engine worked out. A quotation is not a debt:
// no money or allocation is ever touched. VAT is never assumed: every line carries its own explicit tax rate.
const QUOTE_STATUS = ["open", "accepted", "superseded", "any"] as const;
const totalsOf = (lines: QuoteLine[]) => sumTotals(lines.map((l) => ({ description: l.description, quantityMilli: l.quantityMilli, unit: l.unit, unitPriceMinor: l.unitPriceMinor, taxBp: l.taxBp })));

/** Two ways in: a quote whose lines each carry their own tax rate, or one said in a sentence ([newCustomer], [pricesAre]: spoken-quote.ts), whose card asks what was not said. */
const DEPOSIT_IS = "depositPercent must be a whole percentage from 1 to 99, or 0 for no deposit";
interface QuotationCreate { depositPercent?: number; partyId?: number; newCustomer?: NewCustomer; pricesAre?: PricesAre; issuedOn: string; currency: string; validUntil?: string; reference?: string; lines: QuoteLine[]; lineItems?: OrderLineItem[]; made?: Made[]; photos?: QuotePhoto[]; other?: OtherOption; totals?: { netMinor: number; taxMinor: number; grossMinor: number } }
export const quotationCreate: CapabilityContract<QuotationCreate> = {
  id: "quotation.create", heldType: "engine.quotation.create", label: "Making a quotation", requires: [], permissions: ["quotation.manage"], version: 1, recordsExecution: true,
  needs: (v) => (v.newCustomer ? ["party.manage"] : []),
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the quotation must be an object" };
    const s = stray(payload, ["partyId", "newCustomer", "pricesAre", "issuedOn", "currency", "validUntil", "reference", "depositPercent", "lines", "lineItems", "made", "photos", "other", "totals"]);
    if (s) return { ok: false, reason: `${s} is not a field of a quotation` };
    if (payload.newCustomer !== undefined ? payload.partyId !== undefined : !whole(payload.partyId)) return { ok: false, reason: "partyId must be a record number" };
    const issued = checkDate(payload.issuedOn, "issuedOn"); if (!issued.ok) return issued;
    if (typeof payload.currency !== "string" || !/^[A-Z]{3}$/.test(payload.currency)) return { ok: false, reason: "currency must be a 3-letter code such as ZAR" };
    const out: QuotationCreate = { issuedOn: issued.value, currency: payload.currency, lines: [] };
    if (payload.newCustomer !== undefined) { const w = checkNewCustomer(payload.newCustomer); if (!w.ok) return w; out.newCustomer = w.value; } else out.partyId = payload.partyId as number;
    if (payload.pricesAre !== undefined) { if (!checkPricesAre(payload.pricesAre)) return { ok: false, reason: "pricesAre must be plus_vat, incl_vat, no_vat or empty" }; out.pricesAre = payload.pricesAre; }
    if (payload.validUntil !== undefined) { const v = checkDate(payload.validUntil, "validUntil"); if (!v.ok) return v; if (v.value < issued.value) return { ok: false, reason: "validUntil cannot be before the issue date" }; out.validUntil = v.value; }
    if (payload.reference !== undefined) { const r = checkReference(payload.reference); if (!r.ok) return r; out.reference = r.value; }
    if (payload.depositPercent !== undefined) { if (!isDepositPercent(payload.depositPercent)) return { ok: false, reason: DEPOSIT_IS }; out.depositPercent = payload.depositPercent; }
    const spoken = out.pricesAre !== undefined && Array.isArray(payload.lines);   // as said, a line has no rate of its own: how the prices were meant goes for the whole quote
    if (spoken && (payload.lines as unknown[]).some((l) => isObj(l) && l.taxBp !== undefined)) return { ok: false, reason: "a line has no taxBp when pricesAre says how the prices were meant" };
    const lines = checkLines(spoken ? (payload.lines as unknown[]).map((l) => (isObj(l) ? { ...l, taxBp: 0 } : l)) : payload.lines); if (!lines.ok) return lines;
    out.lines = spoken ? lines.value.map(({ taxBp: _said, ...l }) => l as QuoteLine) : lines.value;
    if (payload.lineItems !== undefined) { const li = checkLineItems(payload.lineItems, lines.value.length); if (!li.ok) return li; out.lineItems = li.value; }   // the items the lines are for, as an order's lines name theirs
    if (payload.made !== undefined) { const m = checkMade(payload.made, lines.value.length); if (!m.ok) return m; out.made = m.value; }
    if (payload.photos !== undefined) { const p = checkPhotos(payload.photos); if (!p.ok) return p; out.photos = p.value; }
    if (payload.other !== undefined) { const o = checkOther(payload.other, spoken ? "said" : "own"); if (!o.ok) return o; out.other = o.value; }
    if (payload.totals !== undefined) { const t = payload.totals; if (!isObj(t) || !whole(t.netMinor, 0) || !whole(t.taxMinor, 0) || !whole(t.grossMinor, 0)) return { ok: false, reason: "totals must be the engine's worked-out totals" }; out.totals = { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor }; }
    return { ok: true, value: out };
  },
  async stamp(_env, value) {
    if (value.pricesAre === undefined) return { ...value, totals: totalsOf(value.lines) };
    const { totals: _old, ...v } = value, t = quoteTotals(value.lines, value.pricesAre);
    return t && !stillToSay({ pricesAre: value.pricesAre }, [...value.lines, ...(value.other?.lines ?? [])]).length ? { ...v, totals: { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor } } : v;
  },
  async check(env, value) {
    if (value.lineItems) await planLineItems(env, value.lineItems, value.lines);
    await planOther(env, value.other); await planPhotos(env, value.photos ?? []);
    if (value.newCustomer) await checkCustomer(env, value.newCustomer);
    const p = value.newCustomer ? null : await partyProfile(env, value.partyId!);
    if (!value.newCustomer && !p) throw new EngineError("not_found", "There is no such customer.");
    if (p && !p.roles.includes("customer")) throw new EngineError("invalid_state", `${p.name} is not a customer, so they cannot be quoted.`);
    if (value.totals && JSON.stringify(value.totals) !== JSON.stringify(value.pricesAre === undefined ? totalsOf(value.lines) : quoteTotals(value.lines, value.pricesAre))) throw new EngineError("invalid_state", "The totals shown do not match the lines, so this needs to be proposed again.");
  },
  async execute(env, v, c) {
    const needs = stillToSay(v, [...v.lines, ...(v.other?.lines ?? [])]);
    if (needs.length) throw new EngineError("invalid_state", `Before this can be approved, say: ${needs.map((n) => n[0].toLowerCase() + n.slice(1)).join("; ")}.`);
    const partyId = v.newCustomer ? await facts.customerForQuote(env, v.newCustomer, ctxOf(c, "quotation.create")) : v.partyId!;
    const r = await facts.recordDocument(env, { kind: "quotation", direction: "sell", partyId, currency: v.currency, reference: v.reference ?? null, issuedOn: v.issuedOn, terms: { ...(v.validUntil ? { validUntil: v.validUntil } : {}), ...(v.depositPercent !== undefined ? { depositPercent: v.depositPercent } : {}), ...(v.lineItems ? { lineItems: v.lineItems } : {}), ...(v.made?.length ? { made: v.made } : {}), ...(v.photos?.length ? { photos: v.photos } : {}), ...(v.other ? { other: { ...v.other, lines: v.pricesAre === undefined ? v.other.lines : quoteLines(v.other.lines, v.pricesAre)! } } : {}) }, lines: v.pricesAre === undefined ? v.lines : quoteLines(v.lines, v.pricesAre)! }, ctxOf(c, "quotation.create"));
    return { documentId: r.id, number: r.number, eventId: r.eventId, ...(v.newCustomer ? { partyId } : {}) };
  },
};

interface QuotationRevise { depositPercent?: number; quotationId: number; lines?: QuoteLine[]; lineItems?: OrderLineItem[]; made?: Made[]; photos?: QuotePhoto[]; other?: OtherOption | null; validUntil?: string | null; reference?: string | null; issuedOn?: string; basedOn?: { quotationVersion: number }; totals?: { netMinor: number; taxMinor: number; grossMinor: number } }
export const quotationRevise: CapabilityContract<QuotationRevise> = {
  id: "quotation.revise", heldType: "engine.quotation.revise", label: "Revising a quotation", requires: [], permissions: ["quotation.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the revision must be an object" };
    const s = stray(payload, ["quotationId", "lines", "lineItems", "made", "photos", "other", "pricesAre", "validUntil", "reference", "issuedOn", "depositPercent", "basedOn", "totals"]);
    if (s) return { ok: false, reason: `${s} is not a field of a revision` };
    if (!whole(payload.quotationId)) return { ok: false, reason: "quotationId must be a record number" };
    const out: QuotationRevise = { quotationId: payload.quotationId };
    // from the page a quote is worked on: VAT is said once for the whole quote, and becomes the rate of every line here
    if (payload.pricesAre !== undefined && ((payload.pricesAre !== "plus_vat" && payload.pricesAre !== "no_vat") || !Array.isArray(payload.lines) || (payload.lines as unknown[]).some((l) => isObj(l) && l.taxBp !== undefined))) return { ok: false, reason: "pricesAre is plus_vat or no_vat, with lines that have no taxBp of their own" };
    const given = payload.pricesAre === undefined ? payload.lines : (payload.lines as unknown[]).map((l) => (isObj(l) ? { ...l, taxBp: payload.pricesAre === "no_vat" ? 0 : STANDARD_RATE_BP } : l));
    if (given !== undefined) { const l = checkLines(given); if (!l.ok) return l; out.lines = l.value; }
    if (payload.lineItems !== undefined) { if (out.lines === undefined) return { ok: false, reason: "lineItems goes with lines: say the lines they name" }; const li = checkLineItems(payload.lineItems, out.lines.length); if (!li.ok) return li; out.lineItems = li.value; }
    if (payload.made !== undefined) { if (out.lines === undefined) return { ok: false, reason: "made goes with lines: say the lines it is about" }; const m = checkMade(payload.made, out.lines.length); if (!m.ok) return m; out.made = m.value; }
    if (payload.photos !== undefined) { const p = checkPhotos(payload.photos); if (!p.ok) return p; out.photos = p.value; }
    if (payload.other !== undefined) { if (payload.other === null) out.other = null; else { const o = checkOther(payload.other, payload.pricesAre === undefined ? "own" : payload.pricesAre === "no_vat" ? 0 : STANDARD_RATE_BP); if (!o.ok) return o; out.other = o.value; } }
    if (payload.validUntil !== undefined) { if (payload.validUntil === null) out.validUntil = null; else { const v = checkDate(payload.validUntil, "validUntil"); if (!v.ok) return v; out.validUntil = v.value; } }
    if (payload.reference !== undefined) { if (payload.reference === null) out.reference = null; else { const r = checkReference(payload.reference); if (!r.ok) return r; out.reference = r.value; } }
    if (payload.issuedOn !== undefined) { const d = checkDate(payload.issuedOn, "issuedOn"); if (!d.ok) return d; out.issuedOn = d.value; }
    if (payload.depositPercent !== undefined) { if (!isDepositPercent(payload.depositPercent)) return { ok: false, reason: DEPOSIT_IS }; out.depositPercent = payload.depositPercent; }
    if (out.depositPercent === undefined && out.lines === undefined && out.validUntil === undefined && out.reference === undefined && out.issuedOn === undefined && out.other === undefined && out.photos === undefined) return { ok: false, reason: "say what to change: the lines, the validity, the reference or the date" };
    if (payload.basedOn !== undefined) { if (!isObj(payload.basedOn) || stray(payload.basedOn, ["quotationVersion"]) || !whole(payload.basedOn.quotationVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { quotationVersion: payload.basedOn.quotationVersion as number }; }
    if (payload.totals !== undefined) { const t = payload.totals; if (!isObj(t) || !whole(t.netMinor, 0) || !whole(t.taxMinor, 0) || !whole(t.grossMinor, 0)) return { ok: false, reason: "totals must be the engine's worked-out totals" }; out.totals = { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) {
    const plan = await planQuotationRevision(env, { ...value, namingChanged: await facts.offerChanged(env, value) });   // refuses a quotation that is missing, replaced, accepted or unchanged BEFORE anything is held
    return { ...value, totals: totalsOf(plan.lines), basedOn: { quotationVersion: await versionOf(env, { kind: "document", id: value.quotationId }) } };
  },
  async check(env, value) {
    if (value.basedOn && (await versionOf(env, { kind: "document", id: value.quotationId })) !== value.basedOn.quotationVersion) throw new EngineError("stale", "That quotation changed after this was proposed, so it needs to be proposed again.");
    if (value.lineItems && value.lines) await planLineItems(env, value.lineItems, value.lines);
    await planOther(env, value.other); await planPhotos(env, value.photos ?? []);
    const plan = await planQuotationRevision(env, { ...value, namingChanged: await facts.offerChanged(env, value) });
    if (value.totals && JSON.stringify(value.totals) !== JSON.stringify(totalsOf(plan.lines))) throw new EngineError("invalid_state", "The totals shown do not match the lines, so this needs to be proposed again.");
  },
  async execute(env, v, c) {
    const r = await facts.reviseQuotation(env, { quotationId: v.quotationId, lines: v.lines, lineItems: v.lineItems, made: v.made, photos: v.photos, other: v.other, validUntil: v.validUntil, reference: v.reference, issuedOn: v.issuedOn, depositPercent: v.depositPercent }, ctxOf(c, "quotation.revise"));
    return { documentId: r.documentId, number: r.number, eventId: r.eventId };
  },
};

interface TakeOption { scenarioId: number; quotationId?: number; lines?: QuoteLine[]; lineItems?: OrderLineItem[]; totals?: { netMinor: number; taxMinor: number; grossMinor: number }; basedOn?: { quotationVersion: number } }
export const quotationTakeOption: CapabilityContract<TakeOption> = {
  id: "quotation.take_option", heldType: "engine.quotation.take_option", label: "Taking a what-if option as the quotation", requires: [], permissions: ["quotation.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["scenarioId", "quotationId", "lines", "lineItems", "totals", "basedOn"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.scenarioId)) return { ok: false, reason: "scenarioId must be a record number" };
    const out: TakeOption = { scenarioId: payload.scenarioId };
    if (payload.quotationId !== undefined) { if (!whole(payload.quotationId)) return { ok: false, reason: "quotationId must be a record number" }; out.quotationId = payload.quotationId; }
    if (payload.lines !== undefined) { const l = checkLines(payload.lines); if (!l.ok) return l; out.lines = l.value; }
    if (payload.lineItems !== undefined) { if (out.lines === undefined) return { ok: false, reason: "lineItems goes with lines" }; const li = checkLineItems(payload.lineItems, out.lines.length); if (!li.ok) return li; out.lineItems = li.value; }
    if (payload.totals !== undefined) { const t = payload.totals; if (!isObj(t) || !whole(t.netMinor, 0) || !whole(t.taxMinor, 0) || !whole(t.grossMinor, 0)) return { ok: false, reason: "totals must be the engine's worked-out totals" }; out.totals = { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor }; }
    if (payload.basedOn !== undefined) { if (!isObj(payload.basedOn) || stray(payload.basedOn, ["quotationVersion"]) || !whole(payload.basedOn.quotationVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { quotationVersion: payload.basedOn.quotationVersion as number }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) {
    const rev = await optionRevision(env, value.scenarioId);
    await planQuotationRevision(env, { quotationId: rev.quotationId, lines: rev.lines });   // refuses a quotation that is replaced, accepted or unchanged BEFORE anything is held
    return { scenarioId: value.scenarioId, quotationId: rev.quotationId, lines: rev.lines, lineItems: rev.lineItems, totals: totalsOf(rev.lines), basedOn: { quotationVersion: await versionOf(env, { kind: "document", id: rev.quotationId }) } };
  },
  async check(env, value) {
    if (value.quotationId === undefined || !value.lines) throw new EngineError("invalid_input", "This option has not been resolved into lines yet.");
    const rev = await optionRevision(env, value.scenarioId);
    if (rev.quotationId !== value.quotationId) throw new EngineError("stale", "That option belongs to a different quotation, so it needs to be proposed again.");
    if (value.basedOn && (await versionOf(env, { kind: "document", id: value.quotationId })) !== value.basedOn.quotationVersion) throw new EngineError("stale", "That quotation changed after this was proposed, so it needs to be proposed again.");
    if (JSON.stringify(rev.lines) !== JSON.stringify(value.lines)) throw new EngineError("stale", "The option no longer works out to the lines shown, so it needs to be proposed again.");
    if (value.lineItems) await planLineItems(env, value.lineItems, value.lines);
    await planQuotationRevision(env, { quotationId: value.quotationId, lines: value.lines });
    if (value.totals && JSON.stringify(value.totals) !== JSON.stringify(totalsOf(value.lines))) throw new EngineError("invalid_state", "The totals shown do not match the lines, so this needs to be proposed again.");
  },
  async execute(env, v, c) {
    const r = await facts.reviseQuotation(env, { quotationId: v.quotationId as number, lines: v.lines, lineItems: v.lineItems }, ctxOf(c, "quotation.take_option"));
    await facts.markScenarioTaken(env, { scenarioId: v.scenarioId, quotationId: v.quotationId as number, documentId: r.documentId }, ctxOf(c, "quotation.take_option"));
    return { documentId: r.documentId, number: r.number, eventId: r.eventId };
  },
};

interface QuoteReprice { quotationId: number; marginPercent: number; lines?: QuoteLine[]; lineItems?: OrderLineItem[]; totals?: { netMinor: number; taxMinor: number; grossMinor: number }; basedOn?: { quotationVersion: number } }
export const quotationReprice: CapabilityContract<QuoteReprice> = {
  id: "quotation.reprice", heldType: "engine.quotation.reprice", label: "Repricing a quotation at a margin", requires: [], permissions: ["quotation.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["quotationId", "marginPercent", "lines", "lineItems", "totals", "basedOn"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.quotationId)) return { ok: false, reason: "quotationId must be a record number" };
    const m = payload.marginPercent; if (typeof m !== "number" || !Number.isFinite(m) || m < 0 || m >= 100 || Math.abs(m * 10 - Math.round(m * 10)) > 1e-9) return { ok: false, reason: "marginPercent must be from 0 up to (not including) 100, in tenths of a percent" };
    const out: QuoteReprice = { quotationId: payload.quotationId, marginPercent: m };
    if (payload.lines !== undefined) { const l = checkLines(payload.lines); if (!l.ok) return l; out.lines = l.value; }
    if (payload.lineItems !== undefined) { if (out.lines === undefined) return { ok: false, reason: "lineItems goes with lines" }; const li = checkLineItems(payload.lineItems, out.lines.length); if (!li.ok) return li; out.lineItems = li.value; }
    if (payload.totals !== undefined) { const t = payload.totals; if (!isObj(t) || !whole(t.netMinor, 0) || !whole(t.taxMinor, 0) || !whole(t.grossMinor, 0)) return { ok: false, reason: "totals must be the engine's worked-out totals" }; out.totals = { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor }; }
    if (payload.basedOn !== undefined) { if (!isObj(payload.basedOn) || stray(payload.basedOn, ["quotationVersion"]) || !whole(payload.basedOn.quotationVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { quotationVersion: payload.basedOn.quotationVersion as number }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) {
    const rev = await repriceRevision(env, value.quotationId, value.marginPercent);
    await planQuotationRevision(env, { quotationId: rev.quotationId, lines: rev.lines });   // refuses a quotation that is replaced, accepted or unchanged BEFORE anything is held
    return { quotationId: rev.quotationId, marginPercent: value.marginPercent, lines: rev.lines, lineItems: rev.lineItems, totals: totalsOf(rev.lines), basedOn: { quotationVersion: await versionOf(env, { kind: "document", id: rev.quotationId }) } };
  },
  async check(env, value) {
    if (!value.lines) throw new EngineError("invalid_input", "This repricing has not been resolved into lines yet.");
    if (value.basedOn && (await versionOf(env, { kind: "document", id: value.quotationId })) !== value.basedOn.quotationVersion) throw new EngineError("stale", "That quotation changed after this was proposed, so it needs to be proposed again.");
    const rev = await repriceRevision(env, value.quotationId, value.marginPercent);
    if (JSON.stringify(rev.lines) !== JSON.stringify(value.lines)) throw new EngineError("stale", "The quotation no longer works out to the lines shown at that margin (a supplier price may have changed), so it needs to be proposed again.");
    if (value.lineItems) await planLineItems(env, value.lineItems, value.lines);
    await planQuotationRevision(env, { quotationId: value.quotationId, lines: value.lines });
    if (value.totals && JSON.stringify(value.totals) !== JSON.stringify(totalsOf(value.lines))) throw new EngineError("invalid_state", "The totals shown do not match the lines, so this needs to be proposed again.");
  },
  async execute(env, v, c) {
    const r = await facts.reviseQuotation(env, { quotationId: v.quotationId, lines: v.lines, lineItems: v.lineItems }, ctxOf(c, "quotation.reprice"));
    return { documentId: r.documentId, number: r.number, eventId: r.eventId };
  },
};

interface LinkLines { quotationId: number; links: Array<{ lineNo: number; itemId: number }>; lines?: QuoteLine[]; lineItems?: OrderLineItem[]; basedOn?: { quotationVersion: number } }
export const quotationLinkLines: CapabilityContract<LinkLines> = {
  id: "quotation.link_lines", heldType: "engine.quotation.link_lines", label: "Saying which product a quotation line is", requires: [], permissions: ["quotation.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["quotationId", "links", "lines", "lineItems", "basedOn"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.quotationId)) return { ok: false, reason: "quotationId must be a record number" };
    const l = payload.links;
    if (!Array.isArray(l) || l.length === 0 || l.length > 20) return { ok: false, reason: "links must be a list of {lineNo, itemId}, one to twenty" };
    const links: Array<{ lineNo: number; itemId: number }> = [];
    for (const [i, e] of l.entries()) { if (!isObj(e) || stray(e, ["lineNo", "itemId"]) || !whole(e.lineNo) || !whole(e.itemId)) return { ok: false, reason: `links entry ${i + 1} must be {lineNo, itemId}, record numbers` }; links.push({ lineNo: e.lineNo as number, itemId: e.itemId as number }); }
    if (new Set(links.map((k) => k.lineNo)).size !== links.length) return { ok: false, reason: "the same line is named twice" };
    const out: LinkLines = { quotationId: payload.quotationId as number, links };
    if (payload.lines !== undefined) { const c = checkLines(payload.lines); if (!c.ok) return c; out.lines = c.value; }
    if (payload.lineItems !== undefined) { if (out.lines === undefined) return { ok: false, reason: "lineItems goes with lines" }; const li = checkLineItems(payload.lineItems, out.lines.length); if (!li.ok) return li; out.lineItems = li.value; }
    if (payload.basedOn !== undefined) { if (!isObj(payload.basedOn) || stray(payload.basedOn, ["quotationVersion"]) || !whole(payload.basedOn.quotationVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { quotationVersion: payload.basedOn.quotationVersion as number }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) {
    const rev = await linkRevision(env, value.quotationId, value.links);
    await planQuotationRevision(env, { quotationId: rev.quotationId, lines: rev.lines, namingChanged: true });   // refuses a quotation that is replaced or accepted BEFORE anything is held
    return { quotationId: rev.quotationId, links: value.links, lines: rev.lines, lineItems: rev.lineItems, basedOn: { quotationVersion: await versionOf(env, { kind: "document", id: rev.quotationId }) } };
  },
  async check(env, value) {
    if (!value.lines || !value.lineItems) throw new EngineError("invalid_input", "These links have not been resolved into lines yet.");
    if (value.basedOn && (await versionOf(env, { kind: "document", id: value.quotationId })) !== value.basedOn.quotationVersion) throw new EngineError("stale", "That quotation changed after this was proposed, so it needs to be proposed again.");
    const rev = await linkRevision(env, value.quotationId, value.links);
    if (JSON.stringify(rev.lines) !== JSON.stringify(value.lines) || JSON.stringify(rev.lineItems) !== JSON.stringify(value.lineItems)) throw new EngineError("stale", "The quotation no longer works out to what was shown, so it needs to be proposed again.");
    await planQuotationRevision(env, { quotationId: value.quotationId, lines: value.lines, namingChanged: true });
  },
  async execute(env, v, c) {
    const r = await facts.reviseQuotation(env, { quotationId: v.quotationId, lines: v.lines, lineItems: v.lineItems }, ctxOf(c, "quotation.link_lines"));
    return { documentId: r.documentId, number: r.number, eventId: r.eventId };
  },
};

interface QuotationAccept { quotationId: number; /** Which of two options the customer took; left out, the quotation as it stands. */ option?: 1 | 2; basedOn?: { quotationVersion: number } }
export const quotationAccept: CapabilityContract<QuotationAccept> = {
  id: "quotation.accept", heldType: "engine.quotation.accept", label: "Recording that a quotation was accepted", requires: [], permissions: ["quotation.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["quotationId", "option", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.quotationId)) return { ok: false, reason: "quotationId must be a record number" };
    if (payload.option !== undefined && payload.option !== 1 && payload.option !== 2) return { ok: false, reason: "option must be 1 or 2" };
    const out: QuotationAccept = { quotationId: payload.quotationId, ...(payload.option !== undefined ? { option: payload.option as 1 | 2 } : {}) };
    if (payload.basedOn !== undefined) { if (!isObj(payload.basedOn) || stray(payload.basedOn, ["quotationVersion"]) || !whole(payload.basedOn.quotationVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { quotationVersion: payload.basedOn.quotationVersion as number }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) {
    await planQuotationAcceptance(env, value.quotationId);
    if (value.option !== undefined) await takenOption(env, value.quotationId);   // refuses a choice where there is nothing to choose between
    return { ...value, basedOn: { quotationVersion: await versionOf(env, { kind: "document", id: value.quotationId }) } };
  },
  async check(env, value) {
    if (value.basedOn && (await versionOf(env, { kind: "document", id: value.quotationId })) !== value.basedOn.quotationVersion) throw new EngineError("stale", "That quotation changed after this was proposed, so it needs to be proposed again.");
    await planQuotationAcceptance(env, value.quotationId);
  },
  async execute(env, v, c) {
    const r = await facts.acceptQuotation(env, { quotationId: v.quotationId, option: v.option }, ctxOf(c, "quotation.accept"));
    return { documentId: r.documentId, eventId: r.eventId };
  },
};

// Finding quotations: for one customer or all; by default only the CURRENT ones (not those a revision replaced); status "any" lists the whole history.
/** What an accepted quotation still needs, in the words of the button that does it. */
const WAITING_WORDS = { nothing_yet: "Ask for the deposit", material: "Order the material", job: "Plan the job", days: "Choose the days", arrive: "Material on its way", finish: "Is the work done?", balance: "Invoice the balance" } as const;
export const quotationsFind: ReadCapability<{ partyId?: number; status?: string; limit?: number }> = {
  id: "quotations.find",
  label: "Finding quotations",
  permissions: ["quotation.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["partyId", "status", "limit"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!rowsAsked(params.limit)) return { ok: false, reason: `limit must be a whole number up to ${WHOLE_LIST}` };
    const out: { partyId?: number; status?: string; limit?: number } = params.limit !== undefined ? { limit: params.limit } : {};
    if (params.partyId !== undefined) { if (!whole(params.partyId)) return { ok: false, reason: "partyId must be a record number" }; out.partyId = params.partyId; }
    if (params.status !== undefined) { if (typeof params.status !== "string" || !(QUOTE_STATUS as readonly string[]).includes(params.status)) return { ok: false, reason: `status must be ${QUOTE_STATUS.join(", ")}` }; out.status = params.status; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, value) {
    const names = new Map((await allProfiles(env)).map((p) => [p.id, p.name]));
    const hits = (await allQuotations(env, value.partyId !== undefined ? { partyId: value.partyId } : {})).filter((q) => (value.status === undefined ? q.status !== "superseded" : value.status === "any" || q.status === value.status));
    const yes = new Set(((await env.OFFICE_DB.prepare("SELECT DISTINCT json_extract(payload_json, '$.documentId') AS id FROM eng_event WHERE type = 'quotation.chosen'").all<{ id: number }>()).results ?? []).map((r) => Number(r.id)));   // the customer said yes on their page and nobody approved it yet
    const won = await wonWaiting(env, businessToday()), next = new Map(won.filter((x) => x.what !== "said_yes" && x.what !== "planned").map((x) => [x.id, WAITING_WORDS[x.what as keyof typeof WAITING_WORDS]])), working = new Map(won.filter((x) => x.what === "planned").map((x) => [x.id, { from: x.from!, to: x.to! }]));
    return {
      quotations: hits.slice(0, value.limit ?? LIST).map((q) => ({ next: next.get(q.id) ?? null, working: working.get(q.id) ?? null, saidYes: q.status === "open" && yes.has(q.id), ref: { kind: "document", id: q.id }, id: q.id, number: q.number, partyId: q.partyId, partyName: names.get(q.partyId) ?? null, currency: q.currency, issuedOn: q.issuedOn, validUntil: q.validUntil, reference: q.reference, netMinor: q.netMinor, taxMinor: q.taxMinor, grossMinor: q.grossMinor, status: q.status, supersedes: q.supersedes, supersededBy: q.supersededBy })),
      count: hits.length, truncated: hits.length > (value.limit ?? LIST), derivedBy: "quotations.allQuotations",
    };
  },
};

// The business-wide invoice list: every customer invoice not reversed, newest first, with what is still owed on each (the same figure receivables.query gives per customer). Derived, never stored.
export const invoicesFind: ReadCapability<{ partyId?: number; status?: string; asOf?: string; limit?: number }> = {
  id: "invoices.find", label: "Finding invoices", permissions: ["receivables.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["partyId", "status", "asOf", "limit"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!rowsAsked(params.limit)) return { ok: false, reason: `limit must be a whole number up to ${WHOLE_LIST}` };
    const out: { partyId?: number; status?: string; asOf?: string; limit?: number } = params.limit !== undefined ? { limit: params.limit } : {};
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    if (params.partyId !== undefined) { if (!whole(params.partyId)) return { ok: false, reason: "partyId must be a record number" }; out.partyId = params.partyId; }
    if (params.status !== undefined) { if (typeof params.status !== "string" || !["owing", "paid", "any"].includes(params.status)) return { ok: false, reason: "status must be owing, paid or any" }; out.status = params.status; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, value) {
    const profiles = (await allProfiles(env)).filter((p) => value.partyId === undefined || p.id === value.partyId);
    const rows: Array<{ ref: { kind: string; id: number }; id: number; number: number | null; kind: string; partyId: number; partyName: string; issuedOn: string; grossMinor: number; allocatedMinor: number; outstandingMinor: number; status: string; dueOn: string | null; overdue: boolean }> = [];
    const today = value.asOf ?? businessToday();   // "overdue" is the engine's word: only a RECORDED due date before today, with money still owing (the 30-day fallback belongs to Needs attention alone)
    for (const p of profiles) {
      for (const d of (await outstandingForParty(env, p.id)).documents) {
        const dueOn = await recordedDueOn(env, d.id);
        rows.push({ ref: { kind: "document", id: d.id }, id: d.id, number: d.number, kind: d.kind, partyId: p.id, partyName: p.name, issuedOn: d.issuedOn, grossMinor: d.grossMinor, allocatedMinor: d.allocatedMinor, outstandingMinor: d.outstandingMinor, status: d.outstandingMinor > 0 ? "owing" : "paid", dueOn, overdue: dueOn !== null && d.outstandingMinor > 0 && dueOn < today });
      }
    }
    const want = value.status ?? "any";
    const hits = rows.filter((r) => want === "any" || r.status === want).sort((a, b) => b.id - a.id);
    return { invoices: hits.slice(0, value.limit ?? LIST), count: hits.length, truncated: hits.length > (value.limit ?? LIST), owingMinor: hits.reduce((t, r) => t + Math.max(0, r.outstandingMinor), 0), derivedBy: "ledger.outstandingForParty" };
  },
};

// ---- credit notes -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Crediting an invoice, line by line, for a stated reason (credits.ts has the rules and docs/decisions/credit-notes.md the decisions). The approval is shown the exact credit the engine worked out, and how much of it will be
// applied to the invoice now. Tax is never chosen here: every credited line inherits its invoice line's rate.
interface CreditNoteIssue { invoiceId: number; reason: string; issuedOn: string; lines: CreditLineInput[]; basedOn?: { invoiceVersion: number }; totals?: { netMinor: number; taxMinor: number; grossMinor: number } }
export const creditNoteIssue: CapabilityContract<CreditNoteIssue> = {
  id: "credit_note.issue", heldType: "engine.credit_note.issue", label: "Issuing a credit note", requires: [], permissions: ["credit_note.issue"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the credit note must be an object" };
    const s = stray(payload, ["invoiceId", "reason", "issuedOn", "lines", "basedOn", "totals"]);
    if (s) return { ok: false, reason: `${s} is not a field of a credit note` };
    if (!whole(payload.invoiceId)) return { ok: false, reason: "invoiceId must be a record number" };
    const reason = checkReason(payload.reason); if (!reason.ok) return reason;
    const issued = checkDate(payload.issuedOn, "issuedOn"); if (!issued.ok) return issued;
    const lines = checkCreditLines(payload.lines); if (!lines.ok) return lines;
    const out: CreditNoteIssue = { invoiceId: payload.invoiceId, reason: reason.value, issuedOn: issued.value, lines: lines.value };
    if (payload.basedOn !== undefined) { if (!isObj(payload.basedOn) || stray(payload.basedOn, ["invoiceVersion"]) || !whole(payload.basedOn.invoiceVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { invoiceVersion: payload.basedOn.invoiceVersion as number }; }
    if (payload.totals !== undefined) { const t = payload.totals; if (!isObj(t) || !whole(t.netMinor, 0) || !whole(t.taxMinor, 0) || !whole(t.grossMinor, 0)) return { ok: false, reason: "totals must be the engine's worked-out totals" }; out.totals = { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) {
    const plan = await planCreditNote(env, value);   // refuses a missing invoice, a non-invoice, an over-credit and the rest BEFORE anything is held
    return { ...value, totals: plan.totals, basedOn: { invoiceVersion: await versionOf(env, { kind: "document", id: value.invoiceId }) } };
  },
  async check(env, value) {
    if (value.basedOn && (await versionOf(env, { kind: "document", id: value.invoiceId })) !== value.basedOn.invoiceVersion) throw new EngineError("stale", "That invoice changed after this was proposed, so it needs to be proposed again.");
    const plan = await planCreditNote(env, value);
    if (value.totals && JSON.stringify(value.totals) !== JSON.stringify(plan.totals)) throw new EngineError("invalid_state", "The totals shown do not match the credit, so this needs to be proposed again.");
  },
  async execute(env, v, c) {
    const r = await facts.issueCreditNote(env, { invoiceId: v.invoiceId, reason: v.reason, issuedOn: v.issuedOn, lines: v.lines }, ctxOf(c, "credit_note.issue"));
    return { documentId: r.documentId, number: r.number, appliedMinor: r.appliedMinor, unappliedMinor: r.unappliedMinor, eventId: r.eventId };
  },
};

// ---- the business profile and the tax lock ---------------------------------------------------------------------------------------------------------------------------------------------------
// The owner sets the business's own particulars and moves the tax lock forward (docs/decisions/credit-note-follow-ups.md, points 1 and 2). Both are held writes; the lock can never move backward.
export const businessProfileSet: CapabilityContract<ProfileChange> = {
  id: "business.profile.set", heldType: "engine.business.profile.set", label: "Setting the business details", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkProfileChange(payload); },
  // a new address with nothing said about the spot takes the old spot off, on the card the person approves: customers must not be sent to where the business used to be
  async stamp(env, value) {
    const now = await businessProfile(env), moved = typeof value.address === "string" && now.address !== undefined && value.address.toLowerCase() !== now.address.toLowerCase();
    return moved && now.mapPin && value.mapPin === undefined ? { ...value, mapPin: null } : value;
  },
  async check(env, value) {
    const a = applyProfile(await businessProfile(env), value);
    if (!a.ok) throw new EngineError("invalid_state", a.reason);
  },
  async execute(env, v, c) { const r = await facts.setBusinessProfile(env, v, ctxOf(c, "business.profile.set")); return { eventId: r.eventId }; },
};

// How the business's documents look (brand.ts): held like every other change, so a new logo or colour is approved before it appears on a customer's page. The logo's picture is prepared and stored outside the engine (../engine-brand.ts), which proposes this with the facts.
export const businessBrandSet: CapabilityContract<BrandChange> = {
  id: "business.brand.set", heldType: "engine.business.brand.set", label: "Setting how the documents look", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkBrandChange(payload); },
  async check(env, value) {
    const a = applyBrand(await currentBrand(env), value);
    if (!a.ok) throw new EngineError("invalid_state", a.reason);
  },
  async execute(env, v, c) { const r = await facts.setBrand(env, v, ctxOf(c, "business.brand.set")); return { eventId: r.eventId }; },
};

interface TaxLockSet { lockDate: string }
export const taxLockSet: CapabilityContract<TaxLockSet> = {
  id: "tax_lock.set", heldType: "engine.tax_lock.set", label: "Locking the tax period", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["lockDate"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const d = checkDate(payload.lockDate, "lockDate"); if (!d.ok) return d;
    return { ok: true, value: { lockDate: d.value } };
  },
  async check(env, value) {
    const now = await taxLockDate(env);
    if (now !== null && value.lockDate <= now) throw new EngineError("invalid_state", `The tax lock is already at ${now}; it can only move forward.`);
  },
  async execute(env, v, c) { const r = await facts.setTaxLock(env, v, ctxOf(c, "tax_lock.set")); return { eventId: r.eventId }; },
};

interface BooksLockSet { lockDate: string; reason?: string }
export const booksLockSet: CapabilityContract<BooksLockSet> = {
  id: "books_lock.set", heldType: "engine.books_lock.set", label: "Locking the books", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["lockDate", "reason"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const d = checkDate(payload.lockDate, "lockDate"); if (!d.ok) return d;
    if (payload.reason !== undefined && (typeof payload.reason !== "string" || payload.reason.length > 300)) return { ok: false, reason: "reason must be text of at most 300 characters" };
    return { ok: true, value: { lockDate: d.value, ...(payload.reason !== undefined ? { reason: payload.reason as string } : {}) } };
  },
  async check(env, value) {
    const now = await booksLockDate(env);
    if (now !== null && value.lockDate === now) throw new EngineError("invalid_state", `The books are already locked up to ${now}.`);
    if (now !== null && value.lockDate < now && (value.reason ?? "").trim().length < 5) throw new EngineError("invalid_input", `Unlocking (moving the lock back from ${now}) needs a reason of at least 5 characters.`);
  },
  async execute(env, v, c) { const r = await facts.setBooksLock(env, v, ctxOf(c, "books_lock.set")); return { eventId: r.eventId }; },
};

export const bankStatementImport: CapabilityContract<StatementInput> = {
  id: "bank_statement.import", heldType: "engine.bank_statement.import", label: "Importing a bank statement", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkStatementInput(payload); },
  async check(env, value) { await planStatement(env, value); },
  async execute(env, v, c) { const r = await facts.importStatement(env, v, ctxOf(c, "bank_statement.import")); return { eventId: r.eventId, statementId: r.statementId, added: r.added, skipped: r.skipped }; },
};

// IMPORTING A LIST (import.ts): one held proposal for the whole list, approved or refused as a whole; what is approved is what the preview showed (the rows are the payload).
const importRowsOf = <R>(v: unknown, label: string, one: (x: unknown) => { ok: true; value: R } | { ok: false; reason: string }): { ok: true; value: R[] } | { ok: false; reason: string } => {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_IMPORT_ROWS) return { ok: false, reason: `${label} must be a list of 1 to ${MAX_IMPORT_ROWS}` };
  const out: R[] = [];
  for (let i = 0; i < v.length; i++) { const r = one(v[i]); if (!r.ok) return { ok: false, reason: `row ${i + 1}: ${r.reason}` }; out.push(r.value); }
  return { ok: true, value: out };
};
export const partiesImport: CapabilityContract<{ role: "customer" | "supplier"; rows: PartyRow[] }> = {
  id: "parties.import", heldType: "engine.parties.import", label: "Adding a list of customers or suppliers", requires: [], permissions: ["party.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the import must be an object" };
    const s = stray(payload, ["role", "rows"]); if (s) return { ok: false, reason: `${s} is not a field of an import` };
    if (payload.role !== "customer" && payload.role !== "supplier") return { ok: false, reason: "role must be customer or supplier" };
    const rows = importRowsOf<PartyRow>(payload.rows, "rows", (x) => {
      if (!isObj(x)) return { ok: false, reason: "must be an object" };
      const t = stray(x, ["kind", "name", "contact"]); if (t) return { ok: false, reason: `${t} is not a field` };
      if (x.kind !== "person" && x.kind !== "organisation") return { ok: false, reason: "kind must be person or organisation" };
      const n = checkName(x.name); if (!n.ok) return n;
      let contact: Record<string, string> | undefined;
      if (x.contact !== undefined) { const c = checkContact(x.contact, false); if (!c.ok) return c; contact = c.value as Record<string, string>; }
      return { ok: true, value: { kind: x.kind, name: n.value, ...(contact && Object.keys(contact).length ? { contact } : {}) } };
    });
    return rows.ok ? { ok: true, value: { role: payload.role, rows: rows.value } } : rows;
  },
  async check(env, value) {
    const have = new Set(((await env.OFFICE_DB.prepare("SELECT p.name FROM eng_party p JOIN eng_party_role r ON r.party_id = p.id WHERE r.role = ?").bind(value.role).all<{ name: string }>()).results ?? []).map((r) => r.name.trim().toLowerCase()));
    const seen = new Set<string>();
    for (const r of value.rows) { const k = r.name.trim().replace(/\s+/g, " ").toLowerCase(); if (have.has(k) || seen.has(k)) throw new EngineError("duplicate", `${r.name} is already on record, or is in the list twice.`); seen.add(k); }
  },
  async execute(env, v, c) { const r = await facts.importParties(env, v, ctxOf(c, "parties.import")); return { eventId: r.eventId, added: r.added }; },
};
export const itemsImport: CapabilityContract<{ rows: ItemInput[] }> = {
  id: "items.import", heldType: "engine.items.import", label: "Adding a list of products", requires: [], permissions: ["stock.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the import must be an object" };
    const s = stray(payload, ["rows"]); if (s) return { ok: false, reason: `${s} is not a field of an import` };
    const rows = importRowsOf<ItemInput>(payload.rows, "rows", (x) => { const r = checkItemInput(x); return r.ok && Object.keys(r.value).some((k) => !["sku", "name", "unit"].includes(k)) ? { ok: false, reason: "only a code, a name and a unit can be imported" } : r; });
    return rows.ok ? { ok: true, value: { rows: rows.value } } : rows;
  },
  async check(env, value) {
    const seen = new Set<string>();
    for (const r of value.rows) { await planItem(env, { sku: r.sku }); if (seen.has(r.sku.toLowerCase())) throw new EngineError("duplicate", `The code ${r.sku} is in the list twice.`); seen.add(r.sku.toLowerCase()); }
  },
  async execute(env, v, c) { const r = await facts.importItems(env, v, ctxOf(c, "items.import")); return { eventId: r.eventId, added: r.added }; },
};

export const bankMatchConfirm: CapabilityContract<MatchInput> = {
  id: "bank_match.confirm", heldType: "engine.bank_match.confirm", label: "Matching bank lines to the books", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkMatchInput(payload); },
  async check(env, value) { await planMatches(env, value); },
  async execute(env, v, c) { const r = await facts.confirmMatches(env, v, ctxOf(c, "bank_match.confirm")); return { eventId: r.eventId, matched: r.matched }; },
};
export const bankMatchUndo: CapabilityContract<UnmatchInput> = {
  id: "bank_match.undo", heldType: "engine.bank_match.undo", label: "Undoing a bank match", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkUnmatchInput(payload); },
  async check(env, value) { await planUnmatch(env, value.bankLineId); },
  async execute(env, v, c) { const r = await facts.undoMatch(env, v, ctxOf(c, "bank_match.undo")); return { eventId: r.eventId }; },
};

export const yearEndSet: CapabilityContract<{ month: number; reason: string | null }> = {
  id: "year_end.set", heldType: "engine.year_end.set", label: "Setting where the financial year ends", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkYearEnd(payload); },
  async check(env, value) { if ((await closedYears(env)).length > 0) throw new EngineError("invalid_state", "A financial year is closed, so the year-end cannot move: reopen the closed years first."); const now = await yearEndMonth(env); if (now.month === value.month && !now.isDefault) throw new EngineError("invalid_state", "The financial year already ends in that month."); },
  async execute(env, v, c) { const r = await facts.setYearEnd(env, v, ctxOf(c, "year_end.set")); return { eventId: r.eventId }; },
};

export const bankAccountAdd: CapabilityContract<{ name: string }> = {
  id: "bank_account.add", heldType: "engine.bank_account.add", label: "Adding a bank account", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkAddInput(payload); },
  async check(env, value) { await planBankAccountAdd(env, value); },
  async execute(env, v, c) { const r = await facts.addBankAccount(env, v, ctxOf(c, "bank_account.add")); return { eventId: r.eventId, accountId: r.accountId, code: r.code }; },
};

export const bankTransfer: CapabilityContract<BankTransferInput> = {
  id: "bank.transfer", heldType: "engine.bank.transfer", label: "Moving money between bank accounts", requires: [], permissions: ["journal.post"], version: 1, recordsExecution: true,
  validate(payload) { return checkBankTransferInput(payload); },
  async check(env, value) { const plan = await planBankTransfer(env, value); await planJournal(env, { date: value.date, kind: "manual", reason: plan.reason, lines: [{ account: plan.to.code, debitMinor: value.amountMinor }, { account: plan.from.code, creditMinor: value.amountMinor }] }); },
  async execute(env, v, c) {
    const plan = await planBankTransfer(env, v);
    const r = await facts.postJournal(env, { date: v.date, kind: "manual", reason: plan.reason, lines: [{ account: plan.to.code, debitMinor: v.amountMinor }, { account: plan.from.code, creditMinor: v.amountMinor }] }, ctxOf(c, "bank.transfer"));
    return { eventId: r.eventId, entryId: r.entryId };
  },
};

export const yearClose: CapabilityContract<CloseInput> = {
  id: "year.close", heldType: "engine.year.close", label: "Closing a financial year", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkCloseInput(payload); },
  async check(env, value) { await planClose(env, value); },
  async execute(env, v, c) { const r = await facts.closeYear(env, v, ctxOf(c, "year.close")); return { eventId: r.eventId, profitMinor: r.profitMinor }; },
};
export const yearReopen: CapabilityContract<ReopenInput> = {
  id: "year.reopen", heldType: "engine.year.reopen", label: "Reopening a closed year", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkReopenInput(payload); },
  async check(env, value) { await planReopen(env, value); },
  async execute(env, v, c) { const r = await facts.reopenYear(env, v, ctxOf(c, "year.reopen")); return { eventId: r.eventId }; },
};

export const journalPost: CapabilityContract<JournalInput> = {
  id: "journal.post", heldType: "engine.journal.post", label: "Posting a journal", requires: [], permissions: ["journal.post"], version: 1, recordsExecution: true,
  validate(payload) { return checkJournalInput(payload); },
  async check(env, value) { await planJournal(env, value); },
  async execute(env, v, c) { const r = await facts.postJournal(env, v, ctxOf(c, "journal.post")); return { eventId: r.eventId, entryId: r.entryId }; },
};

export const openingBalances: CapabilityContract<OpeningInput> = {
  id: "opening.balances", heldType: "engine.opening.balances", label: "Setting the opening balances", requires: [], permissions: ["journal.post"], version: 1, recordsExecution: true,
  validate(payload) { return checkOpeningInput(payload); },
  async check(env, value) { await planJournal(env, openingJournal(value)); },
  async execute(env, v, c) { const r = await facts.postJournal(env, openingJournal(v), ctxOf(c, "opening.balances")); return { eventId: r.eventId, entryId: r.entryId }; },
};

interface JournalReverse { journalEventId: number; date: string; reason: string }
export const journalReverse: CapabilityContract<JournalReverse> = {
  id: "journal.reverse", heldType: "engine.journal.reverse", label: "Reversing a journal", requires: [], permissions: ["journal.post"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["journalEventId", "date", "reason"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.journalEventId)) return { ok: false, reason: "journalEventId must be a record number" };
    const d = checkDate(payload.date, "date"); if (!d.ok) return d;
    if (typeof payload.reason !== "string" || payload.reason.trim().length < 5 || payload.reason.length > 300) return { ok: false, reason: "a reversal needs a reason of 5 to 300 characters" };
    return { ok: true, value: { journalEventId: payload.journalEventId as number, date: d.value, reason: payload.reason.trim() } };
  },
  async check(env, value) { await planJournalReversal(env, value); },
  async execute(env, v, c) { const r = await facts.reverseJournal(env, v, ctxOf(c, "journal.reverse")); return { eventId: r.eventId }; },
};

export const businessGet: ReadCapability<Record<string, never>> = {
  id: "business.get", label: "Reading the business details", permissions: ["business.manage"],
  validate(params) { return isObj(params) && Object.keys(params).length === 0 ? { ok: true, value: {} } : { ok: false, reason: "this request takes no parameters" }; },
  async run(env) { return { profile: await businessProfile(env), taxLockDate: await taxLockDate(env), derivedBy: "business.businessProfile" }; },
};

// ---- what can happen to a credit note's leftover credit, and debit notes -----------------------------------------------------------------------------------------------------------------------------
// apply, refund and void a credit note, and issue a debit note (docs/decisions/credit-note-follow-ups.md, point 4). All held writes for the money roles; each is stamped with the versions of what it was proposed against.
const verOf = (env: Env, id: number) => versionOf(env, { kind: "document", id });
const stampOk = (v: unknown, key: string): v is Record<string, number> => isObj(v) && !stray(v, [key, "invoiceVersion"]) && whole((v as Record<string, unknown>)[key], 0);
const nowMinor = (v: unknown) => whole(v) && (v as number) >= 1;

interface CreditApply { creditNoteId: number; invoiceId: number; amountMinor: number; appliedOn: string; basedOn?: { creditVersion: number; invoiceVersion: number } }
export const creditApply: CapabilityContract<CreditApply> = {
  id: "credit.apply", heldType: "engine.credit.apply", label: "Applying a credit to an invoice", requires: [], permissions: ["credit.apply"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["creditNoteId", "invoiceId", "amountMinor", "appliedOn", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.creditNoteId) || !whole(payload.invoiceId)) return { ok: false, reason: "creditNoteId and invoiceId must be record numbers" };
    if (!nowMinor(payload.amountMinor)) return { ok: false, reason: "amountMinor must be a whole number of cents, at least 1" };
    const d = checkDate(payload.appliedOn, "appliedOn"); if (!d.ok) return d;
    const out: CreditApply = { creditNoteId: payload.creditNoteId, invoiceId: payload.invoiceId, amountMinor: payload.amountMinor as number, appliedOn: d.value };
    if (payload.basedOn !== undefined) { const b = payload.basedOn; if (!isObj(b) || stray(b, ["creditVersion", "invoiceVersion"]) || !whole(b.creditVersion, 0) || !whole(b.invoiceVersion, 0)) return { ok: false, reason: "basedOn must name the versions it was proposed against" }; out.basedOn = { creditVersion: b.creditVersion as number, invoiceVersion: b.invoiceVersion as number }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) { await planCreditApplication(env, value); return { ...value, basedOn: { creditVersion: await verOf(env, value.creditNoteId), invoiceVersion: await verOf(env, value.invoiceId) } }; },
  async check(env, value) {
    if (value.basedOn && ((await verOf(env, value.creditNoteId)) !== value.basedOn.creditVersion || (await verOf(env, value.invoiceId)) !== value.basedOn.invoiceVersion)) throw new EngineError("stale", "The credit or the invoice changed after this was proposed, so it needs to be proposed again.");
    await planCreditApplication(env, value);
  },
  async execute(env, v, c) { const r = await facts.applyCredit(env, { creditNoteId: v.creditNoteId, invoiceId: v.invoiceId, amountMinor: v.amountMinor, appliedOn: v.appliedOn }, ctxOf(c, "credit.apply")); return { allocationId: r.allocationId, eventId: r.eventId }; },
};

interface RefundRecord { creditNoteId: number; amountMinor: number; refundedOn: string; method: string; bankAccountId?: number; basedOn?: { creditVersion: number } }
export const refundRecord: CapabilityContract<RefundRecord> = {
  id: "refund.record", heldType: "engine.refund.record", label: "Recording a refund of credit", requires: [], permissions: ["refund.record"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["creditNoteId", "amountMinor", "refundedOn", "method", "bankAccountId", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.creditNoteId)) return { ok: false, reason: "creditNoteId must be a record number" };
    if (!nowMinor(payload.amountMinor)) return { ok: false, reason: "amountMinor must be a whole number of cents, at least 1" };
    if (typeof payload.method !== "string" || !["eft", "cash", "card", "cheque", "other"].includes(payload.method)) return { ok: false, reason: "method must be eft, cash, card, cheque or other" };
    const d = checkDate(payload.refundedOn, "refundedOn"); if (!d.ok) return d;
    const out: RefundRecord = { creditNoteId: payload.creditNoteId, amountMinor: payload.amountMinor as number, refundedOn: d.value, method: payload.method };
    if (payload.bankAccountId !== undefined) { if (!whole(payload.bankAccountId)) return { ok: false, reason: "bankAccountId must be a record number" }; out.bankAccountId = payload.bankAccountId; }
    if (payload.basedOn !== undefined) { if (!stampOk(payload.basedOn, "creditVersion")) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { creditVersion: (payload.basedOn as Record<string, number>).creditVersion }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) { await planRefund(env, value); return { ...value, basedOn: { creditVersion: await verOf(env, value.creditNoteId) } }; },
  async check(env, value) {
    if (value.basedOn && (await verOf(env, value.creditNoteId)) !== value.basedOn.creditVersion) throw new EngineError("stale", "That credit changed after this was proposed, so it needs to be proposed again.");
    await checkedBankAccount(env, value.bankAccountId, value.method);
    await planRefund(env, value);
  },
  async execute(env, v, c) { const r = await facts.refundCredit(env, { creditNoteId: v.creditNoteId, amountMinor: v.amountMinor, refundedOn: v.refundedOn, method: v.method, ...(v.bankAccountId !== undefined ? { bankAccountId: v.bankAccountId } : {}) }, ctxOf(c, "refund.record")); return { movementId: r.movementId, eventId: r.eventId }; },
};

interface CreditNoteVoid { creditNoteId: number; reason: string; voidedOn: string; basedOn?: { creditVersion: number } }
export const creditNoteVoid: CapabilityContract<CreditNoteVoid> = {
  id: "credit_note.void", heldType: "engine.credit_note.void", label: "Voiding a credit note", requires: [], permissions: ["credit_note.void"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["creditNoteId", "reason", "voidedOn", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.creditNoteId)) return { ok: false, reason: "creditNoteId must be a record number" };
    const r = checkReason(payload.reason, "void"); if (!r.ok) return r;
    const d = checkDate(payload.voidedOn, "voidedOn"); if (!d.ok) return d;
    const out: CreditNoteVoid = { creditNoteId: payload.creditNoteId, reason: r.value, voidedOn: d.value };
    if (payload.basedOn !== undefined) { if (!stampOk(payload.basedOn, "creditVersion")) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { creditVersion: (payload.basedOn as Record<string, number>).creditVersion }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) { await planVoid(env, value); return { ...value, basedOn: { creditVersion: await verOf(env, value.creditNoteId) } }; },
  async check(env, value) {
    if (value.basedOn && (await verOf(env, value.creditNoteId)) !== value.basedOn.creditVersion) throw new EngineError("stale", "That credit note changed after this was proposed, so it needs to be proposed again.");
    await planVoid(env, value);
  },
  async execute(env, v, c) { const r = await facts.voidCreditNote(env, { creditNoteId: v.creditNoteId, reason: v.reason, voidedOn: v.voidedOn }, ctxOf(c, "credit_note.void")); return { eventId: r.eventId, reversalIds: r.reversalIds }; },
};

interface DebitNoteIssue { invoiceId: number; reason: string; issuedOn: string; lines: CreditLineInput[]; basedOn?: { invoiceVersion: number }; totals?: { netMinor: number; taxMinor: number; grossMinor: number } }
export const debitNoteIssue: CapabilityContract<DebitNoteIssue> = {
  id: "debit_note.issue", heldType: "engine.debit_note.issue", label: "Issuing a debit note", requires: [], permissions: ["debit_note.issue"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the debit note must be an object" };
    const s = stray(payload, ["invoiceId", "reason", "issuedOn", "lines", "basedOn", "totals"]);
    if (s) return { ok: false, reason: `${s} is not a field of a debit note` };
    if (!whole(payload.invoiceId)) return { ok: false, reason: "invoiceId must be a record number" };
    const reason = checkReason(payload.reason, "debit note"); if (!reason.ok) return reason;
    const issued = checkDate(payload.issuedOn, "issuedOn"); if (!issued.ok) return issued;
    const lines = checkCreditLines(payload.lines, "debit note"); if (!lines.ok) return lines;
    const out: DebitNoteIssue = { invoiceId: payload.invoiceId, reason: reason.value, issuedOn: issued.value, lines: lines.value };
    if (payload.basedOn !== undefined) { if (!stampOk(payload.basedOn, "invoiceVersion")) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { invoiceVersion: (payload.basedOn as Record<string, number>).invoiceVersion }; }
    if (payload.totals !== undefined) { const t = payload.totals; if (!isObj(t) || !whole(t.netMinor, 0) || !whole(t.taxMinor, 0) || !whole(t.grossMinor, 0)) return { ok: false, reason: "totals must be the engine's worked-out totals" }; out.totals = { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) { const plan = await planDebitNote(env, value); return { ...value, totals: plan.totals, basedOn: { invoiceVersion: await verOf(env, value.invoiceId) } }; },
  async check(env, value) {
    if (value.basedOn && (await verOf(env, value.invoiceId)) !== value.basedOn.invoiceVersion) throw new EngineError("stale", "That invoice changed after this was proposed, so it needs to be proposed again.");
    const plan = await planDebitNote(env, value);
    if (value.totals && JSON.stringify(value.totals) !== JSON.stringify(plan.totals)) throw new EngineError("invalid_state", "The totals shown do not match the debit, so this needs to be proposed again.");
  },
  async execute(env, v, c) { const r = await facts.issueDebitNote(env, { invoiceId: v.invoiceId, reason: v.reason, issuedOn: v.issuedOn, lines: v.lines }, ctxOf(c, "debit_note.issue")); return { documentId: r.documentId, number: r.number, eventId: r.eventId }; },
};

// Finding credit that can still be applied or refunded.
export const creditsFind: ReadCapability<{ partyId?: number }> = {
  id: "credits.find", label: "Finding credit and overpayments to apply", permissions: ["credit.apply"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["partyId"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (params.partyId !== undefined && !whole(params.partyId)) return { ok: false, reason: "partyId must be a record number" };
    return { ok: true, value: params.partyId !== undefined ? { partyId: params.partyId as number } : {} };
  },
  async run(env, _viewer, value) {
    const names = new Map((await allProfiles(env)).map((p) => [p.id, p.name]));
    const rows = await env.OFFICE_DB.prepare("SELECT d.id, d.party_id, d.currency, d.issued_on, n.number AS number FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.kind = 'credit_note' ORDER BY d.id").all<{ id: number; party_id: number; currency: string; issued_on: string; number: number | null }>();
    const out: Array<Record<string, unknown>> = [];
    for (const d of rows.results ?? []) {
      if (value.partyId !== undefined && d.party_id !== value.partyId) continue;
      const available = await creditAvailable(env, d.id);
      if (available > 0) out.push({ ref: { kind: "document", id: d.id }, id: d.id, number: d.number, partyId: d.party_id, partyName: names.get(d.party_id) ?? null, currency: d.currency, issuedOn: d.issued_on, availableMinor: available });
    }
    const payments: Array<Record<string, unknown>> = [];
    const mrows = await env.OFFICE_DB.prepare("SELECT id, party_id, currency, occurred_on FROM eng_money_movement WHERE direction = 'in' AND (method IS NULL OR method != 'credit') ORDER BY id").all<{ id: number; party_id: number; currency: string; occurred_on: string }>();
    for (const m of mrows.results ?? []) {
      if (value.partyId !== undefined && m.party_id !== value.partyId) continue;
      const available = await movementAvailable(env, m.id);
      if (available > 0) payments.push({ ref: { kind: "movement", id: m.id }, id: m.id, partyId: m.party_id, partyName: names.get(m.party_id) ?? null, currency: m.currency, receivedOn: m.occurred_on, availableMinor: available });
    }
    return { credits: out.slice(0, 50), payments: payments.slice(0, 50), count: out.length + payments.length, truncated: out.length > 50 || payments.length > 50, derivedBy: "credits.creditAvailable" };
  },
};

// ---- undo, overpayments and the VAT summary (docs/decisions/credit-note-follow-ups.md, "The last four") -----------------------------------------------------------------------------------------------------
// Removing an allocation and voiding a refund are held writes that record REVERSALS (new facts); an unapplied overpayment is allocated or refunded exactly like a credit.
interface AllocationRemove { allocationId: number; reason: string }
export const allocationRemove: CapabilityContract<AllocationRemove> = {
  id: "allocation.remove", heldType: "engine.allocation.remove", label: "Removing an allocation", requires: [], permissions: ["allocation.remove"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["allocationId", "reason"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.allocationId)) return { ok: false, reason: "allocationId must be a record number" };
    const r = checkReason(payload.reason, "removal"); if (!r.ok) return r;
    return { ok: true, value: { allocationId: payload.allocationId, reason: r.value } };
  },
  async check(env, value) {
    const a = await one(env, "SELECT id FROM eng_allocation WHERE id = ?", value.allocationId);
    if (!a) throw new EngineError("not_found", "There is no such allocation.");
    if (!(await isEffective(env, "allocation", value.allocationId))) throw new EngineError("not_effective", "That allocation has already been removed.");
  },
  async execute(env, v, c) { const r = await facts.removeAllocation(env, v, ctxOf(c, "allocation.remove")); return { reversalId: r.reversalId }; },
};

interface RefundVoid { movementId: number; reason: string }
export const refundVoid: CapabilityContract<RefundVoid> = {
  id: "refund.void", heldType: "engine.refund.void", label: "Voiding a refund", requires: [], permissions: ["refund.void"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["movementId", "reason"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.movementId)) return { ok: false, reason: "movementId must be a record number" };
    const r = checkReason(payload.reason, "void"); if (!r.ok) return r;
    return { ok: true, value: { movementId: payload.movementId, reason: r.value } };
  },
  async check(env, value) { await refundMovementOrThrow(env, value.movementId); },
  async execute(env, v, c) { const r = await facts.voidRefund(env, v, ctxOf(c, "refund.void")); return { reversalId: r.reversalId }; },
};

interface PaymentAllocate { paymentId: number; invoiceId: number; amountMinor: number; allocatedOn: string; basedOn?: { paymentVersion: number; invoiceVersion: number } }
export const paymentAllocate: CapabilityContract<PaymentAllocate> = {
  id: "payment.allocate", heldType: "engine.payment.allocate", label: "Allocating an overpayment to an invoice", requires: [], permissions: ["payment.allocate"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["paymentId", "invoiceId", "amountMinor", "allocatedOn", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.paymentId) || !whole(payload.invoiceId)) return { ok: false, reason: "paymentId and invoiceId must be record numbers" };
    if (!nowMinor(payload.amountMinor)) return { ok: false, reason: "amountMinor must be a whole number of cents, at least 1" };
    const d = checkDate(payload.allocatedOn, "allocatedOn"); if (!d.ok) return d;
    const out: PaymentAllocate = { paymentId: payload.paymentId, invoiceId: payload.invoiceId, amountMinor: payload.amountMinor as number, allocatedOn: d.value };
    if (payload.basedOn !== undefined) { const b = payload.basedOn; if (!isObj(b) || stray(b, ["paymentVersion", "invoiceVersion"]) || !whole(b.paymentVersion, 0) || !whole(b.invoiceVersion, 0)) return { ok: false, reason: "basedOn must name the versions it was proposed against" }; out.basedOn = { paymentVersion: b.paymentVersion as number, invoiceVersion: b.invoiceVersion as number }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) { await planPaymentAllocation(env, value); return { ...value, basedOn: { paymentVersion: await versionOf(env, { kind: "movement", id: value.paymentId }), invoiceVersion: await verOf(env, value.invoiceId) } }; },
  async check(env, value) {
    if (value.basedOn && ((await versionOf(env, { kind: "movement", id: value.paymentId })) !== value.basedOn.paymentVersion || (await verOf(env, value.invoiceId)) !== value.basedOn.invoiceVersion)) throw new EngineError("stale", "The payment or the invoice changed after this was proposed, so it needs to be proposed again.");
    await planPaymentAllocation(env, value);
  },
  async execute(env, v, c) { const r = await facts.allocatePayment(env, { paymentId: v.paymentId, invoiceId: v.invoiceId, amountMinor: v.amountMinor, allocatedOn: v.allocatedOn }, ctxOf(c, "payment.allocate")); return { allocationId: r.allocationId, eventId: r.eventId }; },
};

interface PaymentRefund { paymentId: number; amountMinor: number; refundedOn: string; method: string; bankAccountId?: number; basedOn?: { paymentVersion: number } }
export const paymentRefund: CapabilityContract<PaymentRefund> = {
  id: "payment.refund", heldType: "engine.payment.refund", label: "Refunding an overpayment", requires: [], permissions: ["payment.refund"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["paymentId", "amountMinor", "refundedOn", "method", "bankAccountId", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.paymentId)) return { ok: false, reason: "paymentId must be a record number" };
    if (!nowMinor(payload.amountMinor)) return { ok: false, reason: "amountMinor must be a whole number of cents, at least 1" };
    if (typeof payload.method !== "string" || !["eft", "cash", "card", "cheque", "other"].includes(payload.method)) return { ok: false, reason: "method must be eft, cash, card, cheque or other" };
    const d = checkDate(payload.refundedOn, "refundedOn"); if (!d.ok) return d;
    const out: PaymentRefund = { paymentId: payload.paymentId, amountMinor: payload.amountMinor as number, refundedOn: d.value, method: payload.method };
    if (payload.bankAccountId !== undefined) { if (!whole(payload.bankAccountId)) return { ok: false, reason: "bankAccountId must be a record number" }; out.bankAccountId = payload.bankAccountId; }
    if (payload.basedOn !== undefined) { if (!stampOk(payload.basedOn, "paymentVersion")) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { paymentVersion: (payload.basedOn as Record<string, number>).paymentVersion }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) { await planPaymentRefund(env, value); return { ...value, basedOn: { paymentVersion: await versionOf(env, { kind: "movement", id: value.paymentId }) } }; },
  async check(env, value) {
    if (value.basedOn && (await versionOf(env, { kind: "movement", id: value.paymentId })) !== value.basedOn.paymentVersion) throw new EngineError("stale", "That payment changed after this was proposed, so it needs to be proposed again.");
    await checkedBankAccount(env, value.bankAccountId, value.method);
    await planPaymentRefund(env, value);
  },
  async execute(env, v, c) { const r = await facts.refundPayment(env, { paymentId: v.paymentId, amountMinor: v.amountMinor, refundedOn: v.refundedOn, method: v.method, ...(v.bankAccountId !== undefined ? { bankAccountId: v.bankAccountId } : {}) }, ctxOf(c, "payment.refund")); return { movementId: r.movementId, eventId: r.eventId }; },
};

export const vatSummaryRead: ReadCapability<{ from: string; to: string }> = {
  id: "vat.summary", label: "The VAT summary for a period", permissions: ["vat.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["from", "to"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const f = checkDate(params.from, "from"); if (!f.ok) return f;
    const t = checkDate(params.to, "to"); if (!t.ok) return t;
    if (t.value < f.value) return { ok: false, reason: "to cannot be before from" };
    return { ok: true, value: { from: f.value, to: t.value } };
  },
  async run(env, _viewer, value) { return { ...(await vatSummary(env, value)), derivedBy: "business.vatSummary" }; },
};

// ---- expenses ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// A PAID purchase: record it (one held write: the expense document and the money-out movement that paid it), void it, find them (docs/decisions/expenses.md). Input tax is derived with its reasons, never typed.
interface ExpenseRecordPayload extends ExpenseInput { totals?: { netMinor: number; taxMinor: number; grossMinor: number } }
export const expenseRecord: CapabilityContract<ExpenseRecordPayload> = {
  id: "expense.record", heldType: "engine.expense.record", label: "Recording an expense", requires: [], permissions: ["expense.record"], version: 1, recordsExecution: true,
  validate(payload) {
    const c = checkExpenseInput(payload); if (!c.ok) return c;
    const out: ExpenseRecordPayload = { ...c.value };
    const t = (payload as Record<string, unknown>).totals;
    if (t !== undefined) { if (!isObj(t) || !whole(t.netMinor, 0) || !whole(t.taxMinor, 0) || !whole(t.grossMinor, 0)) return { ok: false, reason: "totals must be the engine's worked-out totals" }; out.totals = { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) { const plan = await planExpense(env, value); return { ...value, totals: plan.totals }; },
  async check(env, value) {
    await checkedBankAccount(env, value.bankAccountId, value.method);
    const plan = await planExpense(env, value);
    if (value.totals && JSON.stringify(value.totals) !== JSON.stringify(plan.totals)) throw new EngineError("invalid_state", "The totals shown do not match the lines, so this needs to be proposed again.");
  },
  async execute(env, v, c) {
    const { totals: _shown, ...input } = v;
    const r = await facts.recordExpense(env, input, ctxOf(c, "expense.record"));
    return { documentId: r.documentId, number: r.number, movementId: r.movementId, eventId: r.eventId };
  },
};

interface ExpenseVoidPayload { expenseId: number; reason: string; voidedOn: string }
export const expenseVoid: CapabilityContract<ExpenseVoidPayload> = {
  id: "expense.void", heldType: "engine.expense.void", label: "Voiding an expense", requires: [], permissions: ["expense.void"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["expenseId", "reason", "voidedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.expenseId)) return { ok: false, reason: "expenseId must be a record number" };
    const r = checkReason(payload.reason, "void"); if (!r.ok) return r;
    const d = checkDate(payload.voidedOn, "voidedOn"); if (!d.ok) return d;
    return { ok: true, value: { expenseId: payload.expenseId, reason: r.value, voidedOn: d.value } };
  },
  async check(env, value) { await planExpenseVoid(env, value); },
  async execute(env, v, c) { const r = await facts.voidExpense(env, v, ctxOf(c, "expense.void")); return { eventId: r.eventId, reversalIds: r.reversalIds }; },
};

export const expensesFind: ReadCapability<{ from?: string; to?: string; category?: string; supplierId?: number; status?: string }> = {
  id: "expenses.find", label: "Finding expenses", permissions: ["expense.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["from", "to", "category", "supplierId", "status"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { from?: string; to?: string; category?: string; supplierId?: number; status?: string } = {};
    if (params.from !== undefined) { const d = checkDate(params.from, "from"); if (!d.ok) return d; out.from = d.value; }
    if (params.to !== undefined) { const d = checkDate(params.to, "to"); if (!d.ok) return d; out.to = d.value; }
    if (out.from !== undefined && out.to !== undefined && out.to < out.from) return { ok: false, reason: "to cannot be before from" };
    if (params.category !== undefined) { if (typeof params.category !== "string" || !(EXPENSE_CATEGORIES as readonly string[]).includes(params.category)) return { ok: false, reason: `category must be one of ${EXPENSE_CATEGORIES.join(", ")}` }; out.category = params.category; }
    if (params.supplierId !== undefined) { if (!whole(params.supplierId)) return { ok: false, reason: "supplierId must be a record number" }; out.supplierId = params.supplierId; }
    if (params.status !== undefined) { if (typeof params.status !== "string" || !["recorded", "voided", "any"].includes(params.status)) return { ok: false, reason: "status must be recorded, voided or any" }; out.status = params.status; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, value) {
    const all = await allExpenses(env, value);
    return { expenses: all.slice(0, 100), count: all.length, truncated: all.length > 100, categories: [...new Set(all.map((x) => x.category))].sort(), derivedBy: "expenses.allExpenses" };
  },
};

// ---- purchase orders and goods received (docs/decisions/purchase-orders.md) ---------------------------------------------------------------------------------------------------------------------------
/** Lines that asked to start at the supplier's list get that price: the supplier's listed cost in force for the line's product and unit. Never guessed: no product named, or no listed cost, is refused with a plain message. */
async function priceFromList(env: Env, v: OrderCreatePayload): Promise<{ lines: QuoteLine[]; listed: Array<{ lineNo: number; costMinor: number; unit: string; effectiveFrom: string }> }> {
  const wanted = v.listedPrice ?? [], listed: Array<{ lineNo: number; costMinor: number; unit: string; effectiveFrom: string }> = [];
  const lines = [...v.lines];
  for (const n of wanted) {
    const named = (v.lineItems ?? []).find((x) => x.lineNo === n);
    if (!named) throw new EngineError("invalid_input", `Line ${n} (${lines[n - 1]!.description}) names no stock item, so there is no list price to start from. Say a price.`);
    await planLineItems(env, [named], v.lines);   // the item exists and its units fit the line
    const hit = await listedCostFor(env, v.supplierId, named.itemId, lines[n - 1]!.unit);
    if (!hit) throw new EngineError("invalid_input", `This supplier has no listed price for ${lines[n - 1]!.description}${lines[n - 1]!.unit ? ` by the ${lines[n - 1]!.unit}` : ""}. Say a price.`);
    if (hit.currency !== v.currency) throw new EngineError("invalid_input", `The listed price for ${lines[n - 1]!.description} is in ${hit.currency}, not ${v.currency}. Say a price.`);
    lines[n - 1] = { ...lines[n - 1]!, unitPriceMinor: hit.costMinor };
    listed.push({ lineNo: n, costMinor: hit.costMinor, unit: hit.unit, effectiveFrom: hit.effectiveFrom });
  }
  return { lines, listed };
}

interface OrderCreatePayload { supplierId: number; orderedOn: string; currency: string; expectedOn?: string; reference?: string; lines: QuoteLine[]; lineItems?: OrderLineItem[]; listedPrice?: number[]; listed?: Array<{ lineNo: number; costMinor: number; unit: string; effectiveFrom: string }>; totals?: { netMinor: number; taxMinor: number; grossMinor: number } }
export const purchaseOrderCreate: CapabilityContract<OrderCreatePayload> = {
  id: "purchase_order.create", heldType: "engine.purchase_order.create", label: "Placing a purchase order", requires: [], permissions: ["purchase.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the order must be an object" };
    const s = stray(payload, ["supplierId", "orderedOn", "currency", "expectedOn", "reference", "lines", "lineItems", "totals", "listedPrice", "listed"]);
    if (s) return { ok: false, reason: `${s} is not a field of an order` };
    if (!whole(payload.supplierId)) return { ok: false, reason: "supplierId must be a record number" };
    const on = checkDate(payload.orderedOn, "orderedOn"); if (!on.ok) return on;
    if (typeof payload.currency !== "string" || !/^[A-Z]{3}$/.test(payload.currency)) return { ok: false, reason: "currency must be a 3-letter code such as ZAR" };
    const out: OrderCreatePayload = { supplierId: payload.supplierId, orderedOn: on.value, currency: payload.currency, lines: [] };
    if (payload.expectedOn !== undefined) { const e = checkDate(payload.expectedOn, "expectedOn"); if (!e.ok) return e; if (e.value < on.value) return { ok: false, reason: "expectedOn cannot be before the order date" }; out.expectedOn = e.value; }
    if (payload.reference !== undefined) { const r = checkReference(payload.reference); if (!r.ok) return r; out.reference = r.value; }
    // A line may leave its price out and say "start at the supplier's list" (listedPrice: its line numbers); the engine fills it in when it is proposed, from the list in force, and shows what it took.
    let raw = payload.lines;
    if (payload.listedPrice !== undefined) {
      const lp = payload.listedPrice;
      if (!Array.isArray(lp) || lp.length === 0 || lp.length > 100 || lp.some((n) => !whole(n, 1) || (n as number) > 100) || new Set(lp).size !== lp.length) return { ok: false, reason: "listedPrice must be a list of line numbers, each once" };
      if (!Array.isArray(raw)) return { ok: false, reason: "a purchase order needs lines" };
      for (const n of lp as number[]) { const l = raw[n - 1]; if (!isObj(l)) return { ok: false, reason: `listedPrice names line ${n}, which the order does not have` }; if ("unitPriceMinor" in l && payload.listed === undefined) return { ok: false, reason: `line ${n} asks for the listed price and also gives one: say one or the other` }; }
      if (payload.listed === undefined) raw = raw.map((l, i) => ((lp as number[]).includes(i + 1) ? { ...(l as object), unitPriceMinor: 0 } : l));
      out.listedPrice = [...(lp as number[])].sort((a, b) => a - b);
    }
    const lines = checkLines(raw); if (!lines.ok) return lines; out.lines = lines.value;
    if (payload.lineItems !== undefined) { const li = checkLineItems(payload.lineItems, lines.value.length); if (!li.ok) return li; out.lineItems = li.value; }
    if (payload.listed !== undefined) { const L = payload.listed; if (!Array.isArray(L) || L.some((e) => !isObj(e) || stray(e, ["lineNo", "costMinor", "unit", "effectiveFrom"]) || !whole(e.lineNo, 1) || !whole(e.costMinor, 1) || typeof e.unit !== "string" || typeof e.effectiveFrom !== "string")) return { ok: false, reason: "listed must be the engine's own record of the listed prices taken" }; out.listed = L as OrderCreatePayload["listed"]; }
    if (payload.totals !== undefined) { const t = payload.totals; if (!isObj(t) || !whole(t.netMinor, 0) || !whole(t.taxMinor, 0) || !whole(t.grossMinor, 0)) return { ok: false, reason: "totals must be the engine's worked-out totals" }; out.totals = { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) {
    const priced = await priceFromList(env, value);
    return { ...value, lines: priced.lines, ...(priced.listed.length ? { listed: priced.listed } : {}), totals: totalsOf(priced.lines) };
  },
  async check(env, value) {
    if (value.listedPrice) {
      const priced = await priceFromList(env, { ...value, lines: value.lines.map((l, i) => (value.listedPrice!.includes(i + 1) ? { ...l, unitPriceMinor: 0 } : l)) });
      if (JSON.stringify(priced.lines) !== JSON.stringify(value.lines)) throw new EngineError("stale", "The supplier's price list changed after this was proposed, so it needs to be proposed again.");
    }
    await planOrder(env, value);
    if (value.lineItems) await planLineItems(env, value.lineItems, value.lines);
    if (value.totals && JSON.stringify(value.totals) !== JSON.stringify(totalsOf(value.lines))) throw new EngineError("invalid_state", "The totals shown do not match the lines, so this needs to be proposed again.");
  },
  async execute(env, v, c) {
    const r = await facts.recordPurchaseOrder(env, { supplierId: v.supplierId, orderedOn: v.orderedOn, currency: v.currency, expectedOn: v.expectedOn, reference: v.reference ?? null, lines: v.lines, lineItems: v.lineItems }, ctxOf(c, "purchase_order.create"));
    return { documentId: r.documentId, number: r.number, eventId: r.eventId };
  },
};

interface GoodsReceivePayload { orderId: number; receivedOn: string; lines: ReceiptLineInput[]; deliveryNote?: string; note?: string; basedOn?: { orderVersion: number } }
export const goodsReceive: CapabilityContract<GoodsReceivePayload> = {
  id: "goods.receive", heldType: "engine.goods.receive", label: "Receiving goods", requires: [], permissions: ["goods.receive"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the receipt must be an object" };
    const s = stray(payload, ["orderId", "receivedOn", "lines", "deliveryNote", "note", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of a receipt` };
    if (!whole(payload.orderId)) return { ok: false, reason: "orderId must be a record number" };
    const d = checkDate(payload.receivedOn, "receivedOn"); if (!d.ok) return d;
    const lines = checkReceiptLines(payload.lines); if (!lines.ok) return lines;
    const out: GoodsReceivePayload = { orderId: payload.orderId, receivedOn: d.value, lines: lines.value };
    if (payload.deliveryNote !== undefined) { const n = checkShortText(payload.deliveryNote, "deliveryNote", 60); if (!n.ok) return n; out.deliveryNote = n.value; }
    if (payload.note !== undefined) { const n = checkShortText(payload.note, "note", 200); if (!n.ok) return n; out.note = n.value; }
    if (payload.basedOn !== undefined) { if (!stampOk(payload.basedOn, "orderVersion")) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { orderVersion: (payload.basedOn as Record<string, number>).orderVersion }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) { await planReceipt(env, value); return { ...value, basedOn: { orderVersion: await verOf(env, value.orderId) } }; },
  async check(env, value) {
    if (value.basedOn && (await verOf(env, value.orderId)) !== value.basedOn.orderVersion) throw new EngineError("stale", "That order changed after this was proposed, so it needs to be proposed again.");
    await planReceipt(env, value);
  },
  async execute(env, v, c) { const r = await facts.receiveGoods(env, { orderId: v.orderId, receivedOn: v.receivedOn, lines: v.lines, deliveryNote: v.deliveryNote, note: v.note }, ctxOf(c, "goods.receive")); return { documentId: r.documentId, number: r.number, eventId: r.eventId }; },
};

interface OrderCancelPayload { orderId: number; reason: string; cancelledOn: string; basedOn?: { orderVersion: number } }
export const purchaseOrderCancel: CapabilityContract<OrderCancelPayload> = {
  id: "purchase_order.cancel", heldType: "engine.purchase_order.cancel", label: "Cancelling a purchase order", requires: [], permissions: ["purchase.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["orderId", "reason", "cancelledOn", "basedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.orderId)) return { ok: false, reason: "orderId must be a record number" };
    const r = checkShortText(payload.reason, "reason", 200); if (!r.ok) return r;
    const d = checkDate(payload.cancelledOn, "cancelledOn"); if (!d.ok) return d;
    const out: OrderCancelPayload = { orderId: payload.orderId, reason: r.value, cancelledOn: d.value };
    if (payload.basedOn !== undefined) { if (!stampOk(payload.basedOn, "orderVersion")) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { orderVersion: (payload.basedOn as Record<string, number>).orderVersion }; }
    return { ok: true, value: out };
  },
  async stamp(env, value) { await planCancel(env, value); return { ...value, basedOn: { orderVersion: await verOf(env, value.orderId) } }; },
  async check(env, value) {
    if (value.basedOn && (await verOf(env, value.orderId)) !== value.basedOn.orderVersion) throw new EngineError("stale", "That order changed after this was proposed, so it needs to be proposed again.");
    await planCancel(env, value);
  },
  async execute(env, v, c) { const r = await facts.cancelPurchaseOrder(env, { orderId: v.orderId, reason: v.reason, cancelledOn: v.cancelledOn }, ctxOf(c, "purchase_order.cancel")); return { eventId: r.eventId }; },
};

export const purchaseOrdersFind: ReadCapability<{ supplierId?: number; status?: string }> = {
  id: "purchase_orders.find", label: "Finding purchase orders", permissions: ["purchase.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["supplierId", "status"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { supplierId?: number; status?: string } = {};
    if (params.supplierId !== undefined) { if (!whole(params.supplierId)) return { ok: false, reason: "supplierId must be a record number" }; out.supplierId = params.supplierId; }
    if (params.status !== undefined) { if (typeof params.status !== "string" || !["open", "part_received", "received", "cancelled", "closed", "outstanding", "any"].includes(params.status)) return { ok: false, reason: "status must be open, part_received, received, cancelled, closed, outstanding or any" }; out.status = params.status; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, value) {
    const names = new Map((await allProfiles(env)).map((p) => [p.id, p.name]));
    const all = await allOrders(env, value);
    return { orders: all.slice(0, 100).map((o) => ({ ref: { kind: "document", id: o.id }, id: o.id, number: o.number, supplierId: o.supplierId, supplierName: names.get(o.supplierId) ?? null, currency: o.currency, orderedOn: o.orderedOn, expectedOn: o.expectedOn, reference: o.reference, netMinor: o.netMinor, taxMinor: o.taxMinor, grossMinor: o.grossMinor, status: o.status, receivedValueMinor: o.receivedValueMinor, outstandingValueMinor: o.outstandingValueMinor })), count: all.length, truncated: all.length > 100, derivedBy: "purchasing.allOrders" };
  },
};

// ---- supplier invoices, the three-way match and supplier payment (docs/decisions/supplier-invoices.md) ---------------------------------------------------------------------------------------------------
interface BillRecordPayload extends BillInput { totals?: { netMinor: number; taxMinor: number; grossMinor: number }; match?: unknown }
export const supplierInvoiceRecord: CapabilityContract<BillRecordPayload> = {
  id: "supplier_invoice.record", heldType: "engine.supplier_invoice.record", label: "Recording a supplier invoice", requires: [], permissions: ["bill.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    const c = checkBillInput(payload); if (!c.ok) return c;
    const out: BillRecordPayload = { ...c.value };
    const raw = payload as Record<string, unknown>;
    if (raw.totals !== undefined) { const t = raw.totals; if (!isObj(t) || !whole(t.netMinor, 0) || !whole(t.taxMinor, 0) || !whole(t.grossMinor, 0)) return { ok: false, reason: "totals must be the engine's worked-out totals" }; out.totals = { netMinor: t.netMinor, taxMinor: t.taxMinor, grossMinor: t.grossMinor }; }
    if (raw.match !== undefined) out.match = raw.match;   // shown to the approver; never trusted: the match is worked out again when the bill is recorded
    return { ok: true, value: out };
  },
  async stamp(env, value) { const plan = await planBill(env, value); return { ...value, totals: plan.totals, match: plan.match }; },
  async check(env, value) {
    const plan = await planBill(env, value);
    if (value.totals && JSON.stringify(value.totals) !== JSON.stringify(plan.totals)) throw new EngineError("invalid_state", "The totals shown do not match the lines, so this needs to be proposed again.");
  },
  async execute(env, v, c) {
    const { totals: _t, match: _m, ...input } = v;
    const r = await facts.recordSupplierInvoice(env, input, ctxOf(c, "supplier_invoice.record"));
    return { documentId: r.documentId, number: r.number, matchStatus: r.matchStatus, eventId: r.eventId };
  },
};

interface BillVoidPayload { billId: number; reason: string; voidedOn: string }
export const supplierInvoiceVoid: CapabilityContract<BillVoidPayload> = {
  id: "supplier_invoice.void", heldType: "engine.supplier_invoice.void", label: "Voiding a supplier invoice", requires: [], permissions: ["bill.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the request must be an object" };
    const s = stray(payload, ["billId", "reason", "voidedOn"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(payload.billId)) return { ok: false, reason: "billId must be a record number" };
    const r = checkReason(payload.reason, "void"); if (!r.ok) return r;
    const d = checkDate(payload.voidedOn, "voidedOn"); if (!d.ok) return d;
    return { ok: true, value: { billId: payload.billId, reason: r.value, voidedOn: d.value } };
  },
  async check(env, value) { await planBillVoid(env, value); },
  async execute(env, v, c) { const r = await facts.voidSupplierInvoice(env, v, ctxOf(c, "supplier_invoice.void")); return { eventId: r.eventId, reversalId: r.reversalId }; },
};

interface SupplierPaymentPayload { supplierId: number; amountMinor: number; currency: string; paidOn: string; method: string; bankAccountId?: number; allocations?: Array<{ billId: number; amountMinor: number }>; allocate?: "oldest_first" }
export const supplierPaymentRecord: CapabilityContract<SupplierPaymentPayload> = {
  id: "supplier_payment.record", heldType: "engine.supplier_payment.record", label: "Paying a supplier", requires: [], permissions: ["supplier_payment.record"], version: 1, recordsExecution: true,
  validate(payload) {
    if (!isObj(payload)) return { ok: false, reason: "the payment must be an object" };
    const s = stray(payload, ["supplierId", "amountMinor", "currency", "paidOn", "method", "bankAccountId", "allocations", "allocate"]);
    if (s) return { ok: false, reason: `${s} is not a field of a supplier payment` };
    if (!whole(payload.supplierId)) return { ok: false, reason: "supplierId must be a record number" };
    if (!nowMinor(payload.amountMinor)) return { ok: false, reason: "amountMinor must be a whole number of cents, at least 1" };
    if (typeof payload.currency !== "string" || !/^[A-Z]{3}$/.test(payload.currency)) return { ok: false, reason: "currency must be a 3-letter code such as ZAR" };
    const d = checkDate(payload.paidOn, "paidOn"); if (!d.ok) return d;
    if (typeof payload.method !== "string" || !["eft", "cash", "card", "cheque", "other"].includes(payload.method)) return { ok: false, reason: "method must be eft, cash, card, cheque or other" };
    const out: SupplierPaymentPayload = { supplierId: payload.supplierId, amountMinor: payload.amountMinor as number, currency: payload.currency, paidOn: d.value, method: payload.method };
    if (payload.bankAccountId !== undefined) { if (!whole(payload.bankAccountId)) return { ok: false, reason: "bankAccountId must be a record number" }; out.bankAccountId = payload.bankAccountId; }
    const hasAlloc = payload.allocations !== undefined && !(Array.isArray(payload.allocations) && payload.allocations.length === 0), wantsOldest = payload.allocate !== undefined;
    if (hasAlloc && wantsOldest) return { ok: false, reason: "name the bills to pay, or say oldest_first, not both" };
    if (wantsOldest) { if (payload.allocate !== "oldest_first") return { ok: false, reason: "allocate must be oldest_first" }; out.allocate = "oldest_first"; return { ok: true, value: out }; }
    if (!hasAlloc || !Array.isArray(payload.allocations)) return { ok: false, reason: "name the bills to pay (allocations), or say oldest_first" };
    const seen = new Set<number>(); const allocs: Array<{ billId: number; amountMinor: number }> = [];
    for (const [i, a] of payload.allocations.entries()) {
      if (!isObj(a) || stray(a, ["billId", "amountMinor"]) || !whole(a.billId) || !nowMinor(a.amountMinor)) return { ok: false, reason: `allocation ${i + 1} must be {billId, amountMinor} with whole numbers, at least 1` };
      if (seen.has(a.billId)) return { ok: false, reason: "the same bill is named twice; use one allocation per bill" };
      seen.add(a.billId); allocs.push({ billId: a.billId, amountMinor: a.amountMinor as number });
    }
    out.allocations = allocs;
    return { ok: true, value: out };
  },
  async check(env, value) { await checkedBankAccount(env, value.bankAccountId, value.method); await planSupplierPayment(env, value); },
  async execute(env, v, c) { const r = await facts.recordSupplierPayment(env, v, ctxOf(c, "supplier_payment.record")); return { movementId: r.movementId, allocationIds: r.allocationIds, eventId: r.eventId }; },
};

export const supplierInvoicesFind: ReadCapability<{ supplierId?: number; status?: string }> = {
  id: "supplier_invoices.find", label: "Finding supplier invoices", permissions: ["bill.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["supplierId", "status"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { supplierId?: number; status?: string } = {};
    if (params.supplierId !== undefined) { if (!whole(params.supplierId)) return { ok: false, reason: "supplierId must be a record number" }; out.supplierId = params.supplierId; }
    if (params.status !== undefined) { if (typeof params.status !== "string" || !["unpaid", "part_paid", "paid", "voided", "outstanding", "any"].includes(params.status)) return { ok: false, reason: "status must be unpaid, part_paid, paid, voided, outstanding or any" }; out.status = params.status; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, value) {
    const all = await allBills(env, value);
    return { bills: all.slice(0, 100), count: all.length, truncated: all.length > 100, derivedBy: "bills.allBills" };
  },
};

// ---- stock: items, locations and the movement ledger (docs/decisions/inventory.md, inventory-integration.md) -------------------------------------------------------------------------------------------
// A stock movement that carries a VALUE (a receipt, an issue, a write-off) has the value the ENGINE worked out stamped on the proposal, so the approver sees what is being approved; at approval it is worked out again and a proposal whose value has since changed
// (another receipt moved the average) is refused as stale rather than approved at a different cost than the one that was shown.
const stockContract = <P extends object>(id: string, label: string, perm: "stock.manage" | "stock.move", check1: (v: unknown) => { ok: true; value: P } | { ok: false; reason: string }, plan: (env: Env, v: P) => Promise<unknown>, run: (env: Env, v: P, c: Parameters<CapabilityContract<P>["execute"]>[2]) => Promise<Record<string, unknown>>): CapabilityContract<P> => ({
  id, heldType: `engine.${id}`, label, requires: [], permissions: [perm], version: 1, recordsExecution: true,
  validate: (payload) => check1(payload),
  async stamp(env, value) { const p = (await plan(env, value)) as { valueMinor?: number } | undefined; return p && typeof p.valueMinor === "number" ? { ...value, valueMinor: p.valueMinor } : value; },
  async check(env, value) {
    const p = (await plan(env, value)) as { valueMinor?: number } | undefined;
    const shown = (value as { valueMinor?: number }).valueMinor;
    if (p && typeof p.valueMinor === "number" && shown !== undefined && shown !== p.valueMinor) throw new EngineError("stale", `The value of this has changed since it was proposed (it was ${shown}, it is now ${p.valueMinor}), so it needs to be proposed again.`);
  },
  async execute(env, v, c) { const { valueMinor: _shown, ...rest } = v as P & { valueMinor?: number }; return run(env, rest as unknown as P, c); },
});
export const itemCreate = stockContract<ItemInput>("item.create", "Adding a stock item", "stock.manage", checkItemInput, (e, v) => planItem(e, v), async (e, v, c) => { const r = await facts.createItem(e, v, ctxOf(c, "item.create")); return { itemId: r.itemId, eventId: r.eventId }; });
export const itemRevise = stockContract<ItemRevision>("item.revise", "Changing a stock item", "stock.manage", checkItemRevision, (e, v) => planItemRevision(e, v), async (e, v, c) => { const r = await facts.reviseItem(e, v, ctxOf(c, "item.revise")); return { eventId: r.eventId }; });
export const locationCreate = stockContract<LocationInput>("location.create", "Adding a stock location", "stock.manage", checkLocationInput, (e, v) => planLocation(e, v), async (e, v, c) => { const r = await facts.createLocation(e, v, ctxOf(c, "location.create")); return { locationId: r.locationId, eventId: r.eventId }; });
import { withUnits } from "./stock-units";
import { priceInUnit } from "./units";
import { checkPreviewInput, checkSupplierPriceInput, comparePrices, priceReorder, inForce, planSupplierPrices, previewSupplierPrices, supplierPriceHistory, listedCostFor, type SupplierPriceInput } from "./supplier-prices";
export const stockReceive = withUnits(stockContract<ReceiveInput>("stock.receive", "Putting goods into stock", "stock.manage", checkReceiveInput, (e, v) => planReceive(e, v), async (e, v, c) => { const r = await facts.receiveStock(e, v, ctxOf(c, "stock.receive")); return { moveId: r.moveId, valueMinor: r.valueMinor, eventId: r.eventId }; }), { qty: "quantityMilli", cost: "unitCostMinor" });
export const stockIssue = withUnits(stockContract<IssueInput>("stock.issue", "Issuing stock", "stock.move", checkIssueInput, (e, v) => planIssue(e, v), async (e, v, c) => { const r = await facts.issueStock(e, v, ctxOf(c, "stock.issue")); return { moveId: r.moveId, valueMinor: r.valueMinor, eventId: r.eventId }; }), { qty: "quantityMilli" });
export const stockTransfer = withUnits(stockContract<TransferInput>("stock.transfer", "Moving stock between locations", "stock.move", checkTransferInput, (e, v) => planTransfer(e, v), async (e, v, c) => { const r = await facts.transferStock(e, v, ctxOf(c, "stock.transfer")); return { outMoveId: r.outMoveId, inMoveId: r.inMoveId }; }), { qty: "quantityMilli" });
export const stockRelot = stockContract<RelotInput>("stock.relot", "Making some of a lot a lot of its own (an offcut)", "stock.move", checkRelotInput, (e, v) => planRelot(e, v), async (e, v, c) => { const r = await facts.relotStock(e, v, ctxOf(c, "stock.relot")); return { outMoveId: r.outMoveId, inMoveId: r.inMoveId, valueMinor: r.valueMinor }; });
export const stockAdjust = withUnits(stockContract<AdjustInput>("stock.adjust", "Adjusting stock", "stock.manage", checkAdjustInput, (e, v) => planAdjust(e, v), async (e, v, c) => { const r = await facts.adjustStock(e, v, ctxOf(c, "stock.adjust")); return { moveId: r.moveId, valueMinor: r.valueMinor, eventId: r.eventId }; }), { qty: "quantityMilli", cost: "unitCostMinor" });
export const stockReverse = stockContract<StockReverseInput>("stock.reverse", "Reversing a stock movement", "stock.manage", checkStockReverse, (e, v) => planReverse(e, v), async (e, v, c) => { const r = await facts.reverseStockMove(e, v, ctxOf(c, "stock.reverse")); return { moveId: r.moveId, eventId: r.eventId }; });

const showValue = (viewer: { perms: ReadonlySet<string> | Set<string> }) => viewer.perms?.has("stock.value") === true;
/** What a scanned code is on an item: the item itself, or one of its packs (a box, a roll), which says what was scanned. The code is matched whole, never in part. */
function scanOf(card: { barcode: string | null; packs: Array<{ name: string; unitsMilli: number; barcode?: string }> }, code: string): { is: "item" } | { is: "pack"; pack: string; unitsMilli: number } | null {
  const c = code.trim().toLowerCase();
  if (card.barcode !== null && card.barcode.toLowerCase() === c) return { is: "item" };
  const k = card.packs.find((x) => typeof x.barcode === "string" && x.barcode.toLowerCase() === c);
  return k ? { is: "pack", pack: k.name, unitsMilli: k.unitsMilli } : null;
}

export const itemsFind: ReadCapability<{ name?: string; sku?: string; barcode?: string; active?: boolean; belowReorder?: boolean }> = {
  id: "items.find", label: "Finding stock items", permissions: ["stock.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["name", "sku", "barcode", "active", "belowReorder"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { name?: string; sku?: string; barcode?: string; active?: boolean; belowReorder?: boolean } = {};
    for (const k of ["name", "sku", "barcode"] as const) if (params[k] !== undefined) { if (typeof params[k] !== "string" || !(params[k] as string).trim() || (params[k] as string).length > 120) return { ok: false, reason: `${k} must be 1 to 120 characters` }; out[k] = (params[k] as string).trim(); }
    for (const k of ["active", "belowReorder"] as const) if (params[k] !== undefined) { if (typeof params[k] !== "boolean") return { ok: false, reason: `${k} must be true or false` }; out[k] = params[k] as boolean; }
    return { ok: true, value: out };
  },
  async run(env, viewer, v) {
    const rows = (await stockReport(env)).filter((r) => (v.name === undefined || r.name.toLowerCase().includes(v.name.toLowerCase())) && (v.sku === undefined || r.sku.toLowerCase() === v.sku.toLowerCase()) && (v.barcode === undefined || scanOf(r.card, v.barcode) !== null) && (v.active === undefined || r.active === v.active) && (v.belowReorder === undefined || r.belowReorder === v.belowReorder));
    const money = showValue(viewer);
    return { items: rows.slice(0, 200).map((r) => ({ ref: { kind: "item", id: r.itemId }, id: r.itemId, sku: r.sku, name: r.name, unit: r.unit, active: r.active, quantityMilli: r.quantityMilli, reservedMilli: r.reservedMilli, availableMilli: r.availableMilli, reorderLevelMilli: r.reorderLevelMilli, reorderQtyMilli: r.reorderQtyMilli, preferredSupplierId: r.preferredSupplierId, ...r.card, ...(v.barcode !== undefined ? { scanned: scanOf(r.card, v.barcode) } : {}), belowReorder: r.belowReorder, valueMinor: money ? r.valueMinor : null, averageCostMinor: money ? r.averageCostMinor : null, locations: r.locations })), count: rows.length, truncated: rows.length > 200, derivedBy: "stock.stockReport" };
  },
};
export const stockOnHand: ReadCapability<{ itemId?: number; locationId?: number }> = {
  id: "stock.on_hand", label: "Stock on hand", permissions: ["stock.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["itemId", "locationId"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { itemId?: number; locationId?: number } = {};
    for (const k of ["itemId", "locationId"] as const) if (params[k] !== undefined) { if (!whole(params[k])) return { ok: false, reason: `${k} must be a record number` }; out[k] = params[k] as number; }
    return { ok: true, value: out };
  },
  async run(env, viewer, v) {
    if (v.itemId !== undefined && !(await itemProfile(env, v.itemId))) throw new EngineError("not_found", "There is no such item.");
    const rows = await stockReport(env, v); const money = showValue(viewer);
    return { stock: rows.map((r) => ({ ...(r.lots ? { lots: r.lots } : {}), itemId: r.itemId, sku: r.sku, name: r.name, unit: r.unit, quantityMilli: r.quantityMilli, reservedMilli: r.reservedMilli, availableMilli: r.availableMilli, shortfallMilli: r.shortfallMilli, reorderLevelMilli: r.reorderLevelMilli, reorderQtyMilli: r.reorderQtyMilli, preferredSupplierId: r.preferredSupplierId, card: r.card, belowReorder: r.belowReorder, valueMinor: money ? r.valueMinor : null, averageCostMinor: money ? r.averageCostMinor : null, locations: r.locations })), locations: await allLocations(env), totalValueMinor: money ? rows.reduce((s, r) => s + r.valueMinor, 0) : null, derivedBy: "stock.stockReport" };
  },
};
export const stockLedgerRead: ReadCapability<{ itemId: number; from?: string; to?: string }> = {
  id: "stock.ledger", label: "The movements of a stock item", permissions: ["stock.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["itemId", "from", "to"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(params.itemId)) return { ok: false, reason: "itemId must be a record number" };
    const out: { itemId: number; from?: string; to?: string } = { itemId: params.itemId };
    if (params.from !== undefined) { const d = checkDate(params.from, "from"); if (!d.ok) return d; out.from = d.value; }
    if (params.to !== undefined) { const d = checkDate(params.to, "to"); if (!d.ok) return d; out.to = d.value; }
    if (out.from !== undefined && out.to !== undefined && out.to < out.from) return { ok: false, reason: "to cannot be before from" };
    return { ok: true, value: out };
  },
  async run(env, viewer, v) {
    const item = await itemProfile(env, v.itemId); if (!item) throw new EngineError("not_found", "There is no such item.");
    const rows = await stockLedger(env, v.itemId, v); const money = showValue(viewer);
    const explained = await recordHistory(env, rows.map((r) => r.eventId));
    return { item: { id: item.id, sku: item.sku, name: item.name, unit: item.unit }, moves: rows.slice(-200).map((r) => ({ ...r, valueMinor: money ? r.valueMinor : null, explained: explained.find((h) => h.eventId === r.eventId) ?? null })), count: rows.length, truncated: rows.length > 200, derivedBy: "stock.stockLedger" };
  },
};

// ---- stock control: counts, reservations and reorder suggestions (docs/decisions/inventory.md, increment 2) -----------------------------------------------------------------------------------------------------
export const stockReserve = withUnits(stockContract<ReserveInput>("stock.reserve", "Holding stock", "stock.move", checkReserveInput, (e, v) => planReserve(e, v), async (e, v, c) => { const r = await facts.reserveStock(e, v, ctxOf(c, "stock.reserve")); return { reservationId: r.reservationId, eventId: r.eventId }; }), { qty: "quantityMilli" });
export const stockRelease = stockContract<ReleaseInput>("stock.release", "Releasing held stock", "stock.move", checkReleaseInput, (e, v) => planRelease(e, v), async (e, v, c) => { const r = await facts.releaseReservation(e, v, ctxOf(c, "stock.release")); return { eventId: r.eventId }; });
// A count is valid only for the book it was made against: the variance is worked out and stamped on the proposal, and worked out again at approval; if it differs, the approval is refused as stale.
const stockCountBase: CapabilityContract<CountInput> = {
  id: "stock.count", heldType: "engine.stock.count", label: "Counting stock", requires: [], permissions: ["stock.move"], version: 1, recordsExecution: true,
  validate: (payload) => checkCountInput(payload),
  async stamp(env, value) { const plan = await planCount(env, value); return { ...value, variances: plan.variances }; },
  async check(env, value) {
    const plan = await planCount(env, value);
    if (value.variances !== undefined && JSON.stringify(value.variances) !== JSON.stringify(plan.variances)) throw new EngineError("stale", "The stock changed after this count was made (the book is no longer what it was counted against), so it needs to be counted again.");
  },
  async execute(env, v, c) { const { variances: _shown, ...input } = v; const r = await facts.countStock(env, input, ctxOf(c, "stock.count")); return { countEventId: r.countEventId, moveIds: r.moveIds }; },
};
export const stockCount = withUnits(stockCountBase, { lines: "lines", qty: "countedMilli", cost: "unitCostMinor" });
export const stockReservationsFind: ReadCapability<{ itemId?: number; status?: string }> = {
  id: "stock.reservations", label: "Stock held for quotations and jobs", permissions: ["stock.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["itemId", "status"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { itemId?: number; status?: string } = {};
    if (params.itemId !== undefined) { if (!whole(params.itemId)) return { ok: false, reason: "itemId must be a record number" }; out.itemId = params.itemId; }
    if (params.status !== undefined) { if (typeof params.status !== "string" || !["open", "part_consumed", "consumed", "released", "outstanding", "any"].includes(params.status)) return { ok: false, reason: "status must be open, part_consumed, consumed, released, outstanding or any" }; out.status = params.status; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, v) {
    if (v.itemId !== undefined && !(await itemProfile(env, v.itemId))) throw new EngineError("not_found", "There is no such item.");
    const list = await allReservations(env, v); const locs = new Map((await allLocations(env)).map((l) => [l.id, l.name]));
    const explained = await recordHistory(env, list.map((r) => r.eventId));
    const rows = [];
    for (const r of list.slice(0, 200)) { const it = await itemProfile(env, r.itemId); rows.push({ ...r, sku: it?.sku ?? null, name: it?.name ?? null, unit: it?.unit ?? null, locationName: r.locationId === null ? null : locs.get(r.locationId) ?? null, forDocument: r.forDocumentId === null ? null : await reservationDocument(env, r.forDocumentId), explained: explained.find((h) => h.eventId === r.eventId) ?? null }); }
    return { reservations: rows, count: list.length, truncated: list.length > 200, derivedBy: "stock.allReservations" };
  },
};
export const stockCountPlanRead: ReadCapability<{ on?: string; locationId?: number; limit?: number }> = {
  id: "stock.count_plan", label: "What to count today", permissions: ["stock.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["on", "locationId", "limit"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { on?: string; locationId?: number; limit?: number } = {};
    if (params.on !== undefined) { const d = checkDate(params.on, "on"); if (!d.ok) return d; out.on = d.value; }
    if (params.locationId !== undefined) { if (!whole(params.locationId)) return { ok: false, reason: "locationId must be a record number" }; out.locationId = params.locationId; }
    if (params.limit !== undefined) { if (!whole(params.limit) || params.limit < 1 || params.limit > MAX_PLAN_SIZE) return { ok: false, reason: `limit must be a whole number from 1 to ${MAX_PLAN_SIZE}` }; out.limit = params.limit; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, v) {
    if (v.locationId !== undefined && !(await allLocations(env)).some((l) => l.id === v.locationId)) throw new EngineError("not_found", "There is no such location.");
    const plan = await countPlan(env, { on: v.on ?? businessToday(), ...(v.locationId !== undefined ? { locationId: v.locationId } : {}), ...(v.limit !== undefined ? { limit: v.limit } : {}) });
    return { on: plan.on, items: plan.rows, count: plan.rows.length, dueTotal: plan.dueTotal, countedToday: plan.countedToday, size: plan.size, notes: ["This is a list to count, not a count: nothing is recorded. The quantity the books expect is left out on purpose, so the count is honest; the difference is worked out when the count is proposed. Items are in value classes A, B and C from the books, each counted at its own interval, and an item whose last count found a difference comes back sooner."], derivedBy: "stock-count-plan.countPlan" };
  },
};
export const stockReorderRead: ReadCapability<Record<string, never>> = {
  id: "stock.reorder_suggestions", label: "Stock to reorder", permissions: ["stock.read"],
  validate(params) { if (!isObj(params)) return { ok: false, reason: "the request must be an object" }; const s = Object.keys(params)[0]; return s ? { ok: false, reason: `${s} is not a field of this request` } : { ok: true, value: {} }; },
  async run(env, viewer) {
    const list = await reorderSuggestions(env);
    return { suggestions: showValue(viewer) ? await priceReorder(env, list) : list, count: list.length, notes: ["Available stock is what is on hand less what is reserved. Stock still on order is added before deciding: for items named on purchase-order lines, what was ordered (or, once the rest is cancelled, what arrived) less what has been put into stock. Orders that do not name an item are not seen, so check them before ordering."], derivedBy: "stock.reorderSuggestions" };
  },
};

// ---- the procurement link (docs/decisions/inventory-integration.md): a delivery into stock and what has arrived but not been billed -------------------------------------------------------------------------------
export const stockReceiveDelivery: CapabilityContract<DeliveryInput> = {
  id: "stock.receive_delivery", heldType: "engine.stock.receive_delivery", label: "Putting a delivery into stock", requires: [], permissions: ["stock.manage"], version: 1, recordsExecution: true,
  validate: (payload) => checkDeliveryInput(payload),
  async stamp(env, value) { const p = await planDelivery(env, value); return { ...value, plan: p.lines }; },
  async check(env, value) { await planDelivery(env, value); },
  async execute(env, v, c) { const { plan: _shown, ...input } = v; const r = await facts.receiveDelivery(env, input, ctxOf(c, "stock.receive_delivery")); return { moveIds: r.moveIds, eventIds: r.eventIds }; },
};
export const goodsUnbilledRead: ReadCapability<{ supplierId?: number }> = {
  id: "goods.unbilled", label: "Goods received and not yet invoiced", permissions: ["bill.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["supplierId"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (params.supplierId !== undefined && !whole(params.supplierId)) return { ok: false, reason: "supplierId must be a record number" };
    return { ok: true, value: params.supplierId === undefined ? {} : { supplierId: params.supplierId as number } };
  },
  async run(env, _viewer, v) {
    const lines = await goodsUnbilled(env, v);
    return { lines: lines.slice(0, 500), count: lines.length, totalValueMinor: lines.reduce((s, l) => s + l.valueMinor, 0), truncated: lines.length > 500, notes: ["Values are at the order's own price, before tax. Goods that arrived are listed even if the rest of the order was cancelled: the supplier will still invoice them."], derivedBy: "bills.goodsUnbilled" };
  },
};

// ---- the sales link: prices, returns, what is left to fulfil, and margin (docs/decisions/inventory.md, increment 4) -------------------------------------------------------------------------------------------------
export const itemPrice = stockContract<PriceInput>("item.price", "Setting a selling price", "price.manage" as never, checkPriceInput, (e, v) => planPrice(e, v), async (e, v, c) => { const r = await facts.setItemPrice(e, v, ctxOf(c, "item.price")); return { eventId: r.eventId }; });
export const stockReturn = stockContract<ReturnInput>("stock.return", "Taking returned goods back into stock", "stock.move", checkReturnInput, (e, v) => planReturn(e, v), async (e, v, c) => { const r = await facts.returnStock(e, v, ctxOf(c, "stock.return")); return { moveId: r.moveId, valueMinor: r.valueMinor, eventId: r.eventId }; });
export const pricesFind: ReadCapability<{ itemId?: number; asOf?: string }> = {
  id: "prices.find", label: "The price list", permissions: ["price.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["itemId", "asOf"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { itemId?: number; asOf?: string } = {};
    if (params.itemId !== undefined) { if (!whole(params.itemId)) return { ok: false, reason: "itemId must be a record number" }; out.itemId = params.itemId; }
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, v) {
    if (v.itemId !== undefined && !(await itemProfile(env, v.itemId))) throw new EngineError("not_found", "There is no such item.");
    const rows = [];
    for (const id of v.itemId !== undefined ? [v.itemId] : await allItemIds(env)) {
      const it = await itemProfile(env, id); if (!it) continue;
      const hist = await priceHistory(env, id), latest = priceInForce(hist), at = v.asOf === undefined ? null : priceInForce(hist, v.asOf);
      const explained = await recordHistory(env, hist.map((h) => h.eventId));
      rows.push({ itemId: id, sku: it.sku, name: it.name, unit: it.unit, currency: latest ? latest.currency : null, latestPriceMinor: latest ? latest.unitPriceMinor : null, effectiveFrom: latest ? latest.effectiveFrom : null, priceAsOfMinor: at ? at.unitPriceMinor : null, perUnit: latest ? it.card.units.map((u) => ({ unit: u.name, ...(u.code ? { code: u.code } : {}), ...priceInUnit(latest.unitPriceMinor, u.factorMicro) })) : [], history: hist.map((h) => ({ ...h, explained: explained.find((e) => e.eventId === h.eventId) ?? null })) });
    }
    return { prices: rows, derivedBy: "stock.priceInForce" };
  },
};
export const stockFulfilmentRead: ReadCapability<{ customerId?: number }> = {
  id: "stock.fulfilment", label: "Invoiced stock still to issue", permissions: ["stock.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["customerId"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (params.customerId !== undefined && !whole(params.customerId)) return { ok: false, reason: "customerId must be a record number" };
    return { ok: true, value: params.customerId === undefined ? {} : { customerId: params.customerId as number } };
  },
  async run(env, _viewer, v) { const lines = await fulfilment(env, v); return { lines: lines.slice(0, 500), count: lines.length, truncated: lines.length > 500, derivedBy: "stock.fulfilment" }; },
};
export const salesMarginRead: ReadCapability<{ from?: string; to?: string; customerId?: number; invoiceId?: number }> = {
  id: "sales.margin", label: "Margin on invoice lines", permissions: ["stock.value"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["from", "to", "customerId", "invoiceId"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { from?: string; to?: string; customerId?: number; invoiceId?: number } = {};
    if (params.from !== undefined) { const d = checkDate(params.from, "from"); if (!d.ok) return d; out.from = d.value; }
    if (params.to !== undefined) { const d = checkDate(params.to, "to"); if (!d.ok) return d; out.to = d.value; }
    if (out.from !== undefined && out.to !== undefined && out.to < out.from) return { ok: false, reason: "to cannot be before from" };
    for (const k of ["customerId", "invoiceId"] as const) if (params[k] !== undefined) { if (!whole(params[k])) return { ok: false, reason: `${k} must be a record number` }; out[k] = params[k] as number; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, v) {
    const lines = await marginReport(env, v), full = lines.filter((l) => l.costed === "full");
    return { lines: lines.slice(0, 500), count: lines.length, truncated: lines.length > 500, totals: { netMinor: full.reduce((a, l) => a + l.netMinor, 0), costMinor: full.reduce((a, l) => a + l.costMinor, 0), marginMinor: full.reduce((a, l) => a + (l.marginMinor ?? 0), 0) }, notes: ["Margin is shown only for lines issued in full: a part-issued line would show a false one. Revenue is the invoiced net price; credit notes are NOT netted off it, they are shown separately. Cost is the value of what was issued against the line, less issues reversed and goods returned."], derivedBy: "stock.marginReport" };
  },
};

// ---- write-downs, the valuation and the roll-forward (docs/decisions/inventory.md, increment 5) -----------------------------------------------------------------------------------------------------------------------
// A write-down is valid for the carrying value it was made against: the engine works out what the stock is carried at and what it would be carried at, stamps both on the proposal, and refuses the approval as stale if the average has moved since.
export const stockWriteDown: CapabilityContract<WriteDownInput> = {
  id: "stock.write_down", heldType: "engine.stock.write_down", label: "Writing stock down", requires: [], permissions: ["stock.manage"], version: 1, recordsExecution: true,
  validate: (payload) => checkWriteDownInput(payload),
  async stamp(env, value) { const p = await planWriteDown(env, value); return { ...value, plan: { quantityMilli: p.quantityMilli, carriedFromMinor: p.carriedFromMinor, carriedToMinor: p.carriedToMinor, parts: p.parts } }; },
  async check(env, value) {
    const p = await planWriteDown(env, value);
    const shown = value.plan as { quantityMilli?: number; carriedFromMinor?: number; carriedToMinor?: number; parts?: unknown } | undefined;
    if (shown && (shown.quantityMilli !== p.quantityMilli || shown.carriedFromMinor !== p.carriedFromMinor || shown.carriedToMinor !== p.carriedToMinor || JSON.stringify(shown.parts) !== JSON.stringify(p.parts))) throw new EngineError("stale", "What this stock is carried at has changed since the write-down was proposed, so it needs to be proposed again.");
  },
  async execute(env, v, c) { const { plan: _shown, ...input } = v; const r = await facts.writeDownStock(env, input, ctxOf(c, "stock.write_down")); return { moveIds: r.moveIds, eventIds: r.eventIds }; },
};
export const stockWriteDownsRead: ReadCapability<{ itemId?: number; from?: string; to?: string }> = {
  id: "stock.writedowns", label: "Stock write-downs", permissions: ["stock.value"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["itemId", "from", "to"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { itemId?: number; from?: string; to?: string } = {};
    if (params.itemId !== undefined) { if (!whole(params.itemId)) return { ok: false, reason: "itemId must be a record number" }; out.itemId = params.itemId; }
    if (params.from !== undefined) { const d = checkDate(params.from, "from"); if (!d.ok) return d; out.from = d.value; }
    if (params.to !== undefined) { const d = checkDate(params.to, "to"); if (!d.ok) return d; out.to = d.value; }
    if (out.from !== undefined && out.to !== undefined && out.to < out.from) return { ok: false, reason: "to cannot be before from" };
    return { ok: true, value: out };
  },
  async run(env, _viewer, v) {
    if (v.itemId !== undefined && !(await itemProfile(env, v.itemId))) throw new EngineError("not_found", "There is no such item.");
    const list = await allWriteDowns(env, v); const explained = await recordHistory(env, list.map((w) => w.eventId));
    return { writedowns: list.slice(0, 200).map((w) => ({ ...w, explained: explained.find((h) => h.eventId === w.eventId) ?? null })), count: list.length, totalMinor: list.reduce((a, w) => a + w.amountMinor, 0), truncated: list.length > 200, derivedBy: "stock.allWriteDowns" };
  },
};
export const stockValuationRead: ReadCapability<{ asOf: string; itemId?: number }> = {
  id: "stock.valuation", label: "Stock valued as at a date", permissions: ["stock.value"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["asOf", "itemId"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d;
    const out: { asOf: string; itemId?: number } = { asOf: d.value };
    if (params.itemId !== undefined) { if (!whole(params.itemId)) return { ok: false, reason: "itemId must be a record number" }; out.itemId = params.itemId; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, v) {
    if (v.itemId !== undefined && !(await itemProfile(env, v.itemId))) throw new EngineError("not_found", "There is no such item.");
    const items = await valuationAsAt(env, v.asOf, v.itemId);
    return { asOf: v.asOf, items, totals: { valueMinor: items.reduce((a, i) => a + i.valueMinor, 0), writtenDownMinor: items.reduce((a, i) => a + i.writtenDownMinor, 0) }, notes: ["Stock is valued at cost less the diminution recorded as write-downs (cost is the weighted average): a place for an accountant to start, not a tax position. Whether a write-down is just and reasonable is for your accountant and SARS to decide (Income Tax Act s22(1)(a); IAS 2 measures stock at the lower of cost and net realisable value). Movements dated on or before the date are included as the books now stand."], derivedBy: "stock.valuationAsAt" };
  },
};
export const stockRollforwardRead: ReadCapability<{ from: string; to: string }> = {
  id: "stock.rollforward", label: "Stock roll-forward", permissions: ["stock.value"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["from", "to"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const f = checkDate(params.from, "from"); if (!f.ok) return f; const t = checkDate(params.to, "to"); if (!t.ok) return t;
    if (t.value < f.value) return { ok: false, reason: "to cannot be before from" };
    return { ok: true, value: { from: f.value, to: t.value } };
  },
  async run(env, _viewer, v) { return { ...(await rollforward(env, v.from, v.to)), notes: ["Opening plus the value of every kind of movement equals closing, and closing is also the valuation at the end: the two must agree, and the read says whether they do."], derivedBy: "stock.rollforward" }; },
};

// ---- the books: read-only (G4). Who may read: the owner, and whoever may know profit. ---------------------------------------------------------------------------------------------------------------------------
const dateParam = (params: Record<string, unknown>, key: string, required: boolean): Checked<string | null> => { if (params[key] === undefined) return required ? { ok: false, reason: `${key} is required` } : { ok: true, value: null }; return checkDate(params[key], key); };
const bookRead = <P>(id: string, label: string, keys: string[], parse: (p: Record<string, unknown>) => Checked<P>, run: (env: Env, v: P) => Promise<unknown>): ReadCapability<P> => ({
  id, label, permissions: ["ledger.read"],
  validate(params) { if (!isObj(params)) return { ok: false, reason: "the request must be an object" }; const s = stray(params, keys); if (s) return { ok: false, reason: `${s} is not a field of this request` }; return parse(params); },
  async run(env, _viewer, v) { return { ...(await run(env, v) as object), derivedBy: "ledger-reports" }; },
});
export const ledgerTrialBalance = bookRead<{ asOf: string | null }>("ledger.trial_balance", "The trial balance", ["asOf"], (p) => { const d = dateParam(p, "asOf", false); return d.ok ? { ok: true, value: { asOf: d.value } } : d; }, (env, v) => reports.trialBalanceAsAt(env, v.asOf));
export const ledgerAccount = bookRead<{ code: string; from: string | null; to: string | null }>("ledger.account", "One account's ledger", ["code", "from", "to"], (p) => {
  if (typeof p.code !== "string" || !/^[0-9]{4}$/.test(p.code)) return { ok: false, reason: "code must be an account code such as 1000" };
  const f = dateParam(p, "from", false); if (!f.ok) return f; const t = dateParam(p, "to", false); if (!t.ok) return t;
  if (f.value && t.value && t.value < f.value) return { ok: false, reason: "to cannot be before from" };
  return { ok: true, value: { code: p.code, from: f.value, to: t.value } };
}, async (env, v) => { const r = await reports.accountLedger(env, v.code, v.from, v.to); if (!r) throw new EngineError("not_found", `There is no account ${v.code}.`); return r; });
export const ledgerProfitAndLoss = bookRead<{ from: string; to: string }>("ledger.profit_and_loss", "Profit and loss", ["from", "to"], (p) => {
  const f = dateParam(p, "from", true), t = dateParam(p, "to", true); if (!f.ok) return f; if (!t.ok) return t;
  if ((t.value as string) < (f.value as string)) return { ok: false, reason: "to cannot be before from" };
  return { ok: true, value: { from: f.value as string, to: t.value as string } };
}, (env, v) => reports.profitAndLoss(env, v.from, v.to));
export const ledgerBalanceSheet = bookRead<{ asOf: string }>("ledger.balance_sheet", "The balance sheet", ["asOf"], (p) => { const d = dateParam(p, "asOf", true); return d.ok ? { ok: true, value: { asOf: d.value as string } } : d; }, (env, v) => reports.balanceSheet(env, v.asOf));
export const ledgerSuspense = bookRead<Record<string, never>>("ledger.suspense", "What is in suspense", [], () => ({ ok: true, value: {} }), (env) => reports.suspenseReport(env));
export const ledgerReconciliation = bookRead<Record<string, never>>("ledger.reconciliation", "Control accounts against their records", [], () => ({ ok: true, value: {} }), (env) => reports.reconciliation(env));

export const ledgerBankAccounts = bookRead<Record<string, never>>("ledger.bank_accounts", "The bank accounts", [], () => ({ ok: true, value: {} }), async (env) => {
  const out = [];
  for (const a of await bankAccounts(env)) out.push({ id: a.id, code: a.code, name: a.name, isDefault: a.isDefault, balanceMinor: Number((await one<{ b: number | null }>(env, "SELECT COALESCE(SUM(debit_minor - credit_minor), 0) AS b FROM eng_journal_line WHERE account_id = ?", a.id))?.b ?? 0) });
  return { accounts: out, derivedBy: "ledger.bankAccounts" };
});
export const ledgerYears = bookRead<{ asOf: string }>("ledger.years", "Financial years", ["asOf"], (p) => { const d = dateParam(p, "asOf", true); return d.ok ? { ok: true, value: { asOf: d.value as string } } : d; }, (env, v) => yearsView(env, v.asOf));
export const ledgerCashFlowIndirect = bookRead<{ from: string; to: string }>("ledger.cash_flow_indirect", "Why cash changed", ["from", "to"], (p) => {
  const f = dateParam(p, "from", true), t = dateParam(p, "to", true); if (!f.ok) return f; if (!t.ok) return t;
  if ((t.value as string) < (f.value as string)) return { ok: false, reason: "to is before from" };
  return { ok: true, value: { from: f.value as string, to: t.value as string } };
}, (env, v) => reports.indirectCashFlow(env, v.from, v.to));
export const ledgerBankReconciliation = bookRead<{ asOf: string | null; bankAccountId?: number }>("ledger.bank_reconciliation", "The bank against the statement", ["asOf", "bankAccountId"], (p) => { const d = dateParam(p, "asOf", false); if (!d.ok) return d; if (p.bankAccountId !== undefined && !whole(p.bankAccountId)) return { ok: false, reason: "bankAccountId must be a record number" }; return { ok: true, value: { asOf: d.value, ...(p.bankAccountId !== undefined ? { bankAccountId: p.bankAccountId as number } : {}) } }; }, (env, v) => reports.bankReconciliation(env, v.asOf, v.bankAccountId));
export const ledgerCashFlow = bookRead<{ from: string; to: string }>("ledger.cash_flow", "Cash flow", ["from", "to"], (p) => {
  const f = dateParam(p, "from", true), t = dateParam(p, "to", true); if (!f.ok) return f; if (!t.ok) return t;
  if ((t.value as string) < (f.value as string)) return { ok: false, reason: "to is before from" };
  return { ok: true, value: { from: f.value as string, to: t.value as string } };
}, (env, v) => reports.cashFlow(env, v.from, v.to));
export const ledgerBankSuggestions = bookRead<{ bankAccountId?: number }>("ledger.bank_suggestions", "Suggested bank matches", ["bankAccountId"], (p) => { if (p.bankAccountId !== undefined && !whole(p.bankAccountId)) return { ok: false, reason: "bankAccountId must be a record number" }; return { ok: true, value: p.bankAccountId !== undefined ? { bankAccountId: p.bankAccountId as number } : {} }; }, (env, v) => suggestMatches(env, v.bankAccountId));
// ---- jobs (jobs.ts, docs/decisions/jobs-and-scheduling.md) --------------------------------------------------------------------------------------------------------------------------------------------------
export const jobCreate: CapabilityContract<JobInput> = {
  id: "job.create", heldType: "engine.job.create", label: "Making a job", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkJobInput(payload); },
  async check(env, value) { await planJob(env, value); },
  async execute(env, v, c) { const r = await facts.createJob(env, v, ctxOf(c, "job.create")); return { jobId: r.jobId, eventId: r.eventId }; },
};
export const jobSchedule: CapabilityContract<ScheduleInput> = {
  id: "job.schedule", heldType: "engine.job.schedule", label: "Scheduling a job", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkScheduleInput(payload); },
  // what is approved says its last day too, also when nobody said how long
  async stamp(env, value) { const p = await planSchedule(env, value); return { jobId: p.jobId, scheduledOn: p.scheduledOn, ...(p.scheduledOn !== null && (p.endsOn !== null || value.endsOn !== undefined) ? { endsOn: p.endsOn, ...(p.weekends ? { weekends: true } : {}) } : {}), ...(p.assigneeId !== undefined ? { assigneeId: p.assigneeId } : {}) }; },
  async check(env, value) { await planSchedule(env, value); },
  async execute(env, v, c) { const r = await facts.scheduleJob(env, v, ctxOf(c, "job.schedule")); return { eventId: r.eventId }; },
};
export const jobPlace: CapabilityContract<PlaceInput> = {
  id: "job.place", heldType: "engine.job.place", label: "Saying where a job is", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkPlaceInput(payload); },
  async stamp(env, value) { return planPlace(env, value); },
  async check(env, value) { await planPlace(env, value); },
  async execute(env, v, c) { const r = await facts.placeJob(env, v, ctxOf(c, "job.place")); return { eventId: r.eventId }; },
};
/** Where a job or a customer is, for the map. */
export const placeFind: ReadCapability<{ jobId?: number; partyId?: number }> = {
  id: "place.find", label: "Where something is", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" }; const s = stray(params, ["jobId", "partyId"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    for (const k of ["jobId", "partyId"]) if (params[k] !== undefined && !whole(params[k])) return { ok: false, reason: `${k} must be a record number` };
    return (params.jobId === undefined) === (params.partyId === undefined) ? { ok: false, reason: "name a job or a customer" } : { ok: true, value: params as { jobId?: number; partyId?: number } };
  },
  async run(env, _viewer, v) { return { measure: "place", ...(await placeOf(env, v, businessToday())), derivedBy: "job-place.placeOf" }; },
};
export const jobAssign: CapabilityContract<{ jobId: number; assigneeId: number | null }> = {
  id: "job.assign", heldType: "engine.job.assign", label: "Putting someone on a job", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkAssignInput(payload); },
  async check(env, value) { await planAssign(env, value); },
  async execute(env, v, c) { const r = await facts.assignJob(env, v, ctxOf(c, "job.assign")); return { eventId: r.eventId }; },
};
export const jobCancel: CapabilityContract<{ jobId: number; reason: string }> = {
  id: "job.cancel", heldType: "engine.job.cancel", label: "Cancelling a job", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkCancelInput(payload); },
  async check(env, value) { await planJobCancel(env, value); },
  async execute(env, v, c) { const r = await facts.cancelJob(env, v, ctxOf(c, "job.cancel")); return { eventId: r.eventId }; },
};

export const jobComplete: CapabilityContract<CompleteInput> = {
  id: "job.complete", heldType: "engine.job.complete", label: "Marking a job done", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkCompleteInput(payload); },
  async stamp(env, v) { await planComplete(env, v); await checkAccounted(env, v); const material = v.material ?? await assumedFor(env, v.jobId); return { jobId: v.jobId, ...(material.length ? { material } : {}), ...(v.without?.length ? { without: v.without } : {}) }; },
  async check(env, value) { await planComplete(env, value); await checkAccounted(env, value); await checkTaken(env, value); },
  async execute(env, v, c) { const r = await facts.completeJob(env, { ...v, material: v.material ?? [] }, ctxOf(c, "job.complete")); return { eventId: r.eventId }; },
};
export const jobSnagRaise: CapabilityContract<SnagInput> = {
  id: "job.snag_raise", heldType: "engine.job.snag_raise", label: "Noting a snag", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkSnagRaiseInput(payload); },
  async check(env, value) { await planSnagRaise(env, value); await checkNeedsExist(env, value.needs ?? []); },
  async execute(env, v, c) { const r = await facts.raiseSnag(env, v, ctxOf(c, "job.snag_raise")); return { snagId: r.snagId, eventId: r.eventId }; },
};
export const jobSnagChange: CapabilityContract<SnagChange> = {
  id: "job.snag_change", heldType: "engine.job.snag_change", label: "Changing what a snag needs, or its day", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkSnagChangeInput(payload); },
  async check(env, value) { await planSnagChange(env, value); await checkNeedsExist(env, value.needs ?? []); },
  async execute(env, v, c) { const r = await facts.changeSnag(env, v, ctxOf(c, "job.snag_change")); return { eventId: r.eventId }; },
};
export const jobLogTime: CapabilityContract<TimeLogInput> = {
  id: "job.log_time", heldType: "engine.job.log_time", label: "Logging time worked on a job", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkTimeLogInput(payload); },
  async check(env, value) { await planTimeLog(env, value); },
  async execute(env, v, c) { const r = await facts.logJobTime(env, v, ctxOf(c, "job.log_time")); return { timeId: r.timeId, eventId: r.eventId }; },
};
export const jobVoidTime: CapabilityContract<{ jobId: number; timeId: number }> = {
  id: "job.time_void", heldType: "engine.job.time_void", label: "Removing time logged on a job", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkTimeVoidInput(payload); },
  async check(env, value) { await planTimeVoid(env, value); },
  async execute(env, v, c) { const r = await facts.voidJobTime(env, v, ctxOf(c, "job.time_void")); return { eventId: r.eventId }; },
};
export const jobSnagClose: CapabilityContract<SnagClose> = {
  id: "job.snag_close", heldType: "engine.job.snag_close", label: "Closing a snag", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkSnagCloseInput(payload); },
  async stamp(env, v) { await planSnagClose(env, v); const material = v.material ?? await hereFor(env, v.snagId); return { jobId: v.jobId, snagId: v.snagId, ...(material.length ? { material } : {}) }; },
  async check(env, value) { await planSnagClose(env, value); await checkTook(env, value.snagId, value.material ?? []); },
  async execute(env, v, c) { const r = await facts.closeSnag(env, v, ctxOf(c, "job.snag_close")); return { eventId: r.eventId }; },
};
export const jobLink: CapabilityContract<{ jobId: number; documentId: number }> = {
  id: "job.link", heldType: "engine.job.link", label: "Tying money to a job", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkLinkInput(payload); },
  async check(env, value) { await planLink(env, value); },
  async execute(env, v, c) { const r = await facts.linkToJob(env, v, ctxOf(c, "job.link")); return { eventId: r.eventId }; },
};

// The business's own date (the Worker's clock is UTC, the business runs on SAST, UTC+2 with no daylight saving), read as UTC so the shift is applied once.
export const businessToday = () => new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
export const jobsFind: ReadCapability<{ id?: number; partyId?: number; assigneeId?: number; status?: "open" | "done" | "cancelled" | "any"; from?: string; to?: string; asOf?: string; text?: string }> = {
  id: "jobs.find", label: "Finding jobs", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["id", "partyId", "assigneeId", "status", "from", "to", "asOf", "text"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { id?: number; partyId?: number; assigneeId?: number; status?: "open" | "done" | "cancelled" | "any"; from?: string; to?: string; asOf?: string; text?: string } = {};
    if (params.text !== undefined) { if (typeof params.text !== "string" || !params.text.trim() || params.text.length > 200) return { ok: false, reason: "text must be words to look for" }; out.text = params.text.trim().toLowerCase(); }
    if (params.id !== undefined) { if (!whole(params.id)) return { ok: false, reason: "id must be a record number" }; out.id = params.id; }
    if (params.partyId !== undefined) { if (!whole(params.partyId)) return { ok: false, reason: "partyId must be a record number" }; out.partyId = params.partyId; }
    if (params.assigneeId !== undefined) { if (!whole(params.assigneeId)) return { ok: false, reason: "assigneeId must be a record number" }; out.assigneeId = params.assigneeId; }
    if (params.status !== undefined) { if (typeof params.status !== "string" || !["open", "done", "cancelled", "any"].includes(params.status)) return { ok: false, reason: "status must be open, done, cancelled or any" }; out.status = params.status as "open" | "done" | "cancelled" | "any"; }
    if (params.from !== undefined) { const d = checkDate(params.from, "from"); if (!d.ok) return d; out.from = d.value; }
    if (params.to !== undefined) { const d = checkDate(params.to, "to"); if (!d.ok) return d; out.to = d.value; }
    if (out.from !== undefined && out.to !== undefined && out.to < out.from) return { ok: false, reason: "to cannot be before from" };
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, viewer, value) {
    const { asOf, text, ...filter } = value;
    const today = asOf ?? businessToday();
    // looked for before the list is cut: every word is in the customer, the work, the place, the reference or the name of who does it
    const words = text?.split(/\s+/) ?? [], all = (await allJobs(env, filter, today)).filter((j) => { const hay = `${j.partyName} ${j.description} ${j.place?.address ?? ""} ${j.siteAddress ?? ""} ${j.reference ?? ""} ${j.assigneeName ?? ""}`.toLowerCase(); return words.every((w) => hay.includes(w)); }), stockMoney = showValue(viewer);
    // a long list is never cut from the wrong end: finished jobs are the newest first, and of open ones the oldest overdue go before anything that is still to be done
    if (value.status === "done") all.reverse(); const late = all.filter((j) => j.overdue), spare = Math.max(0, all.length - 100), gone = new Set(late.slice(0, spare).map((j) => j.id));
    const one = value.id !== undefined, now = new Map((await snagsNow(env, today)).map((x) => [x.snagId, x])), seen = (list: (typeof all)[number]["snags"]) => Promise.all(list.map(async (x) => { const n = x.open ? now.get(x.id) : undefined; return { id: x.id, note: x.note, open: x.open, on: x.on, ...(one && !x.open ? await fixedSnag(env, x, stockMoney) : {}), ...(n ? { fixOn: n.fixOn, fixBy: n.fixBy, fixer: n.fixer, needs: n.needs, stands: n.stands, late: n.late } : {}) }; }));   // each open snag with what it needs and where that stands
    return { jobs: await Promise.all(all.filter((j) => !gone.has(j.id)).slice(0, 100).map(async (j) => { const st = await stockForJob(env, j.id, j.reference); const lab = await labourFor(env, j.id); const papers = await linkedDocuments(env, j.id); return { ...j, snags: await seen(j.snags), ...(one && viewer.perms.has("purchase.read") ? { orders: await ordersOfJob(env, new Set(papers.map((d) => d.id)), j.snags) } : {}), photos: await photosOfJob(env, j.id), labour: { minutes: lab.minutes, costMinor: stockMoney ? lab.costMinor : null, entries: lab.entries.map((t) => ({ id: t.id, workedOn: t.workedOn, minutes: t.minutes, rateMinor: stockMoney ? t.rateMinor : null, costMinor: stockMoney ? t.costMinor : null, workerId: t.workerId, note: t.note })) }, documents: papers, stock: { issued: st.issued.map((r) => ({ ...r, valueMinor: stockMoney ? r.valueMinor : null })), held: st.held, costMinor: stockMoney ? st.costMinor : null } }; })), count: all.length, truncated: all.length > 100, today, overdueCount: all.filter((j) => j.overdue).length, derivedBy: "jobs.allJobs" };
  },
};

export const attentionFind: ReadCapability<{ asOf?: string; limit?: number }> = {
  id: "attention.find", label: "What needs attention", permissions: [],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["asOf", "limit"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!rowsAsked(params.limit)) return { ok: false, reason: `limit must be a whole number up to ${WHOLE_LIST}` };
    const more = params.limit !== undefined ? { limit: params.limit } : {}; if (params.asOf === undefined) return { ok: true, value: more };
    const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d;
    return { ok: true, value: { asOf: d.value, ...more } };
  },
  // each section is included only for a viewer who may read what it is made from; the list says nothing about what the viewer cannot see
  async run(env, viewer, value) {
    const today = value.asOf ?? businessToday();
    const items = await attentionItems(env, viewer, today);
    const counts: Record<string, number> = {};
    for (const i of items) counts[i.kind] = (counts[i.kind] ?? 0) + 1;
    return { items: items.slice(0, value.limit ?? LIST), count: items.length, truncated: items.length > (value.limit ?? LIST), counts, today, derivedBy: "attention.attentionItems" };
  },
};

// ---- governed measures (BI): defined once in measures.ts, read here. -----------------------------------------------------------------------------------------------------------------------------------------------
const agedValidate = (params: unknown) => {
  if (!isObj(params)) return { ok: false as const, reason: "the request must be an object" };
  const s = stray(params, ["asOf"]); if (s) return { ok: false as const, reason: `${s} is not a field of this request` };
  if (params.asOf === undefined) return { ok: true as const, value: {} as { asOf?: string } };
  const d = checkDate(params.asOf, "asOf"); return d.ok ? { ok: true as const, value: { asOf: d.value } } : d;
};
export const reportsAgedReceivables: ReadCapability<{ asOf?: string }> = {
  id: "reports.aged_receivables", label: "What customers owe, by age", permissions: ["receivables.read"], validate: agedValidate,
  async run(env, _v, v) { return { ...(await agedReceivables(env, v.asOf ?? businessToday())), derivedBy: "measures.agedReceivables" }; },
};
export const reportsAgedPayables: ReadCapability<{ asOf?: string }> = {
  id: "reports.aged_payables", label: "What the business owes suppliers, by age", permissions: ["bill.read"], validate: agedValidate,
  async run(env, _v, v) { return { ...(await agedPayables(env, v.asOf ?? businessToday())), derivedBy: "measures.agedPayables" }; },
};
export const reportsJobProfit: ReadCapability<{ asOf?: string }> = {
  id: "reports.job_profit", label: "What each job earned and cost", permissions: ["job.read"], validate: agedValidate,
  async run(env, viewer, v) { return { ...(await jobProfit(env, v.asOf ?? businessToday(), showValue(viewer))), derivedBy: "measures.jobProfit" }; },
};
export const reportsMargin: ReadCapability<{ jobId?: number; documentId?: number; asOf?: string }> = {
  id: "reports.margin", label: "The margin on a sale", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["jobId", "documentId", "asOf"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if ((params.jobId === undefined) === (params.documentId === undefined)) return { ok: false, reason: "give the job or the invoice, one of them" };
    const out: { jobId?: number; documentId?: number; asOf?: string } = {};
    if (params.jobId !== undefined) { if (!whole(params.jobId)) return { ok: false, reason: "jobId must be a record number" }; out.jobId = params.jobId; }
    if (params.documentId !== undefined) { if (!whole(params.documentId)) return { ok: false, reason: "documentId must be a record number" }; out.documentId = params.documentId; }
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, viewer, v) { return { ...(await marginFor(env, v.asOf ?? businessToday(), showValue(viewer), v)), derivedBy: "measures.marginFor" }; },
};
export const reportsMarginHistory: ReadCapability<{ jobId?: number; documentId?: number; asOf?: string }> = {
  id: "reports.margin_history", label: "Margin against your own earlier jobs", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["jobId", "documentId", "asOf"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if ((params.jobId === undefined) === (params.documentId === undefined)) return { ok: false, reason: "give the job or the invoice, one of them" };
    const out: { jobId?: number; documentId?: number; asOf?: string } = {};
    if (params.jobId !== undefined) { if (!whole(params.jobId)) return { ok: false, reason: "jobId must be a record number" }; out.jobId = params.jobId; }
    if (params.documentId !== undefined) { if (!whole(params.documentId)) return { ok: false, reason: "documentId must be a record number" }; out.documentId = params.documentId; }
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, viewer, v) { return { ...(await marginHistory(env, v.asOf ?? businessToday(), showValue(viewer), v)), derivedBy: "measures.marginHistory" }; },
};
export const reportsMarginSuggestions: ReadCapability<{ jobId?: number; documentId?: number; asOf?: string }> = {
  id: "reports.margin_suggestions", label: "Suggestions about a job's margin", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["jobId", "documentId", "asOf"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if ((params.jobId === undefined) === (params.documentId === undefined)) return { ok: false, reason: "give the job or the invoice, one of them" };
    const out: { jobId?: number; documentId?: number; asOf?: string } = {};
    if (params.jobId !== undefined) { if (!whole(params.jobId)) return { ok: false, reason: "jobId must be a record number" }; out.jobId = params.jobId; }
    if (params.documentId !== undefined) { if (!whole(params.documentId)) return { ok: false, reason: "documentId must be a record number" }; out.documentId = params.documentId; }
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, viewer, v) { return { ...(await marginSuggestions(env, v.asOf ?? businessToday(), showValue(viewer), v)), derivedBy: "measures.marginSuggestions" }; },
};
export const partiesImportPreview: ReadCapability<{ role: "customer" | "supplier"; csv: string }> = {
  id: "parties.import_preview", label: "Checking a list of customers or suppliers", permissions: ["party.manage"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["role", "csv"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (params.role !== "customer" && params.role !== "supplier") return { ok: false, reason: "role must be customer or supplier" };
    if (typeof params.csv !== "string") return { ok: false, reason: "csv must be the text of the list" };
    return { ok: true, value: { role: params.role, csv: params.csv } };
  },
  async run(env, _viewer, v) { return { ...(await previewImport(env, "parties", v.role, v.csv)), derivedBy: "import.previewImport" }; },
};
export const itemsImportPreview: ReadCapability<{ csv: string }> = {
  id: "items.import_preview", label: "Checking a list of products", permissions: ["stock.manage"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["csv"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (typeof params.csv !== "string") return { ok: false, reason: "csv must be the text of the list" };
    return { ok: true, value: { csv: params.csv } };
  },
  async run(env, _viewer, v) { return { ...(await previewImport(env, "items", undefined, v.csv)), derivedBy: "import.previewImport" }; },
};
export const setupStatusRead: ReadCapability<Record<string, never>> = {
  id: "setup.status", label: "What is left to set up", permissions: ["business.manage"],
  validate(params) { if (!isObj(params) || Object.keys(params).length) return { ok: false, reason: "this request takes nothing" }; return { ok: true, value: {} }; },
  async run(env) { return { ...(await setupStatus(env)), derivedBy: "setup.setupStatus" }; },
};
export const helpTryIt: ReadCapability<Record<string, never>> = {
  id: "help.try_it", label: "What you can say", permissions: [],
  validate(params) { if (!isObj(params) || Object.keys(params).length) return { ok: false, reason: "this request takes nothing" }; return { ok: true, value: {} }; },
  async run(env, viewer) { return { ...(await tryIts(env, viewer, [...ENGINE_CONTRACTS, ...READS].map((c) => ({ id: c.id, permissions: (c.permissions ?? []) as readonly string[] })), new Set(ENGINE_CONTRACTS.map((c) => c.id)))), derivedBy: "tryit.tryIts" }; },
};
export const reportsMorningNote: ReadCapability<{ asOf?: string }> = {
  id: "reports.morning_note", label: "The morning note", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["asOf"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { asOf?: string } = {};
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, viewer, v) { return { ...(await morningNote(env, v.asOf ?? businessToday(), showValue(viewer))), derivedBy: "morning.morningNote" }; },
};
export const reportsPriceChange: ReadCapability<{ itemId?: number; since?: string }> = {
  id: "reports.price_change", label: "How supplier prices have changed", permissions: ["stock.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["itemId", "since"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { itemId?: number; since?: string } = {};
    if (params.itemId !== undefined) { if (!whole(params.itemId)) return { ok: false, reason: "itemId must be a record number" }; out.itemId = params.itemId; }
    if (params.since !== undefined) { const d = checkDate(params.since, "since"); if (!d.ok) return d; out.since = d.value; }
    return { ok: true, value: out };
  },
  async run(env, viewer, v) { return { ...(await priceChange(env, showValue(viewer), v)), derivedBy: "measures.priceChange" }; },
};
export const reportsCustomerSales: ReadCapability<{ from?: string; to?: string; limit?: number; asOf?: string }> = {
  id: "reports.customer_sales", label: "Best customers", permissions: ["receivables.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["from", "to", "limit", "asOf"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if ((params.from === undefined) !== (params.to === undefined)) return { ok: false, reason: "give both from and to, or neither (this year so far)" };
    const out: { from?: string; to?: string; limit?: number; asOf?: string } = {};
    if (params.from !== undefined) { const f = checkDate(params.from, "from"); if (!f.ok) return f; const t = checkDate(params.to, "to"); if (!t.ok) return t; if (t.value < f.value) return { ok: false, reason: "to cannot be before from" }; out.from = f.value; out.to = t.value; }
    if (params.limit !== undefined) { if (!whole(params.limit) || params.limit > 50) return { ok: false, reason: "limit must be a number from 1 to 50" }; out.limit = params.limit; }
    if (params.asOf !== undefined) { if (params.from !== undefined) return { ok: false, reason: "give either from and to, or asOf, not both" }; const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, _v, v) { const today = v.asOf ?? businessToday(); return { ...(await customerSales(env, v.from ?? `${today.slice(0, 4)}-01-01`, v.to ?? today, v.limit ?? 10)), derivedBy: "measures.customerSales" }; },
};
export const reportsChange: ReadCapability<{ from?: string; to?: string }> = {
  id: "reports.change", label: "This period against the one before", permissions: ["ledger.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["from", "to"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if ((params.from === undefined) !== (params.to === undefined)) return { ok: false, reason: "give both from and to, or neither (this month so far)" };
    if (params.from === undefined) return { ok: true, value: {} };
    const f = checkDate(params.from, "from"); if (!f.ok) return f; const t = checkDate(params.to, "to"); if (!t.ok) return t;
    return t.value < f.value ? { ok: false, reason: "to cannot be before from" } : { ok: true, value: { from: f.value, to: t.value } };
  },
  async run(env, _v, v) { const r = v.from !== undefined && v.to !== undefined ? { from: v.from, to: v.to } : monthRange(businessToday()); return { ...(await periodChange(env, r.from, r.to)), derivedBy: "measures.periodChange" }; },
};
export const reportsMonthly: ReadCapability<{ months?: number; asOf?: string }> = {
  id: "reports.monthly", label: "Month by month", permissions: ["ledger.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["months", "asOf"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { months?: number; asOf?: string } = {};
    if (params.months !== undefined) { if (typeof params.months !== "number" || !Number.isSafeInteger(params.months) || params.months < 2 || params.months > 12) return { ok: false, reason: "months must be a whole number from 2 to 12" }; out.months = params.months; }
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, _v, v) { return { ...(await monthlyTrend(env, v.asOf ?? businessToday(), v.months ?? 6)), derivedBy: "measures.monthlyTrend" }; },
};
export const businessBrandRead: ReadCapability<Record<string, never>> = {
  id: "business.brand", label: "How the documents look", permissions: ["business.manage"],
  validate(params) { return isObj(params) && Object.keys(params).length === 0 ? { ok: true, value: {} } : { ok: false, reason: "this read takes no fields" }; },
  async run(env) { const brand = await currentBrand(env); return { brand, templates: [...TEMPLATES], fonts: [...FONTS], spacings: [...SPACINGS], defaultAccent: DEFAULT_ACCENT, gaps: brandGaps(brand), derivedBy: "brand.currentBrand" }; },
};

// The links sent to customers, for one document (with the versions it replaced) or all of them, with whether each was opened and whether it still works (sent-links.ts). Whoever can see a document can see its links.
export const documentShares: ReadCapability<{ documentId: number | null }> = {
  id: "document.shares", label: "Links sent to customers", permissions: [],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["documentId"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (params.documentId === undefined) return { ok: true, value: { documentId: null } };
    if (!whole(params.documentId)) return { ok: false, reason: "documentId must be a record number" };
    return { ok: true, value: { documentId: params.documentId } };
  },
  async run(env, viewer, value) {
    if (value.documentId !== null && !(await recordView(env, viewer, { kind: "document", id: value.documentId }))) throw new EngineError("not_found", "There is no such record.");
    return { documentId: value.documentId, ...(await sentLinks(env, viewer, value.documentId)), derivedBy: "sent-links.sentLinks" };
  },
};

// WHAT THE BUSINESS REMEMBERS (memory.ts). Asking by words finds what was said; asking about a customer, supplier or document lists what is remembered about it. Each memory is shown only to someone who may see the record it is about.
const subjectOf = (params: Record<string, unknown>): { kind: SubjectKind; id: number } | null | "bad" => {
  if (params.aboutKind === undefined && params.aboutId === undefined) return null;
  if (!SUBJECT_KINDS.includes(params.aboutKind as SubjectKind) || !whole(params.aboutId)) return "bad";
  return { kind: params.aboutKind as SubjectKind, id: params.aboutId as number };
};
export const memoryRecall: ReadCapability<{ question: string; subject: { kind: SubjectKind; id: number } | null }> = {
  id: "memory.recall", label: "What the business remembers", permissions: [],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["question", "aboutKind", "aboutId"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (typeof params.question !== "string" || !params.question.trim() || params.question.length > 300) return { ok: false, reason: "question must be a few words (up to 300 characters)" };
    const subject = subjectOf(params);
    if (subject === "bad") return { ok: false, reason: "aboutKind must be party or document and aboutId a record number" };
    return { ok: true, value: { question: params.question, subject } };
  },
  async run(env, viewer, value) {
    const r = await recall(env, viewer, viewer.email ?? null, value.question, value.subject);
    return { question: value.question, words: r.words, memories: r.matches, truncated: r.truncated, derivedBy: "memory.recall" };
  },
};
export const memoryGlossary: ReadCapability<Record<string, never>> = {
  id: "memory.glossary", label: "The business's own words", permissions: [],
  validate(params) { return isObj(params) && Object.keys(params).length === 0 ? { ok: true, value: {} } : { ok: false, reason: "this request takes no fields" }; },
  async run(env) {
    const terms = await glossary(env);
    return { measure: "glossary", terms: terms.map((t) => ({ id: t.id, term: t.term, meaning: t.meaning })), max: MAX_TERMS, derivedBy: "memory.glossary" };
  },
};
export const memoryAbout: ReadCapability<{ subject: { kind: SubjectKind; id: number } }> = {
  id: "memory.about", label: "What is remembered about a record", permissions: [],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["aboutKind", "aboutId"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const subject = subjectOf(params);
    if (subject === null || subject === "bad") return { ok: false, reason: "aboutKind must be party or document and aboutId a record number" };
    return { ok: true, value: { subject } };
  },
  async run(env, viewer, value) {
    if (!(await recordView(env, viewer, { kind: value.subject.kind, id: value.subject.id }))) throw new EngineError("not_found", "There is no such record.");
    return { about: value.subject, memories: await memoriesAbout(env, viewer, viewer.email ?? null, value.subject), derivedBy: "memory.memoriesAbout" };
  },
};

// REMINDERS (reminders.ts). What a person said they need to do, shown only where they may see what it is about. Asking about a record, job or page lists just its own; asking about nothing lists them all.
export const remindersFind: ReadCapability<{ status: "open" | "done" | "dropped" | "any"; about: { kind: AboutKind; id: number | null; key: string | null } | null; asOf: string }> = {
  id: "reminders.find", label: "Reminders", permissions: [],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["status", "aboutKind", "aboutId", "aboutKey", "asOf"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const status = params.status === undefined ? "open" : params.status;
    if (status !== "open" && status !== "done" && status !== "dropped" && status !== "any") return { ok: false, reason: "status must be open, done, dropped or any" };
    let about: { kind: AboutKind; id: number | null; key: string | null } | null = null;
    if (params.aboutKind !== undefined) {
      if (!(ABOUT_KINDS as readonly unknown[]).includes(params.aboutKind)) return { ok: false, reason: "aboutKind must be party, document, job or page" };
      const kind = params.aboutKind as AboutKind;
      if (kind === "page") { if (!isPageKey(params.aboutKey)) return { ok: false, reason: "aboutKey must name a page such as profit_and_loss" }; about = { kind, id: null, key: params.aboutKey }; }
      else { if (!whole(params.aboutId)) return { ok: false, reason: "aboutId must be a record number" }; about = { kind, id: params.aboutId as number, key: null }; }
    } else if (params.aboutId !== undefined || params.aboutKey !== undefined) return { ok: false, reason: "aboutKind is needed with aboutId or aboutKey" };
    const asOf = params.asOf === undefined ? businessToday() : params.asOf;
    if (typeof asOf !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return { ok: false, reason: "asOf must be a date (YYYY-MM-DD)" };
    return { ok: true, value: { status, about, asOf } };
  },
  async run(env, viewer, v) {
    const r = await findReminders(env, viewer, { status: v.status, about: v.about }, v.asOf);
    return { measure: "reminders", asOf: v.asOf, ...r, derivedBy: "reminders.find" };
  },
};

export const calendarFind: ReadCapability<{ from: string; to: string; asOf: string }> = {
  id: "calendar.find", label: "Calendar", permissions: [],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["from", "to", "asOf"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!isCalendarDay(params.from) || !isCalendarDay(params.to)) return { ok: false, reason: "from and to must be dates (YYYY-MM-DD)" };
    if (params.to < params.from || daysInclusive(params.from, params.to) > MAX_CALENDAR_DAYS) return { ok: false, reason: `to must not be before from, and at most ${MAX_CALENDAR_DAYS} days are shown at once` };
    const asOf = params.asOf === undefined ? businessToday() : params.asOf;
    if (!isCalendarDay(asOf)) return { ok: false, reason: "asOf must be a date (YYYY-MM-DD)" };
    return { ok: true, value: { from: params.from, to: params.to, asOf } };
  },
  async run(env, viewer, v) { return { measure: "calendar", asOf: v.asOf, ...(await calendarFor(env, viewer, v.from, v.to, v.asOf)), derivedBy: "calendar.find" }; },
};

export const measuresList: ReadCapability<Record<string, never>> = {
  id: "measures.list", label: "How the business figures are worked out", permissions: [],
  validate(params) { return isObj(params) && Object.keys(params).length === 0 ? { ok: true, value: {} } : { ok: false, reason: "this read takes no fields" }; },
  async run() { return { measures: MEASURES.map((m) => ({ ...m })) }; },
};

// THE INBOX (inbox.ts): what arrived on any channel, and where it belongs. A message matched to a customer or supplier is shown only to someone who may see that record; an unmatched one only to whoever manages the business.
export const inboxFind: ReadCapability<Find> = {
  id: "inbox.find", label: "Messages that arrived", permissions: [],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["id", "partyId", "jobId", "status", "channel", "q", "limit"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: Find = {};
    if (params.id !== undefined) { if (!whole(params.id)) return { ok: false, reason: "id must be a record number" }; out.id = params.id; }
    if (params.partyId !== undefined) { if (!whole(params.partyId)) return { ok: false, reason: "partyId must be a record number" }; out.partyId = params.partyId; }
    if (params.jobId !== undefined) { if (!whole(params.jobId)) return { ok: false, reason: "jobId must be a record number" }; out.jobId = params.jobId; }
    if (params.status !== undefined) { if (params.status !== "matched" && params.status !== "unmatched" && params.status !== "all") return { ok: false, reason: "status must be matched, unmatched or all" }; out.status = params.status; }
    if (params.channel !== undefined) { if (typeof params.channel !== "string" || !(CHANNELS as readonly string[]).includes(params.channel)) return { ok: false, reason: `channel must be one of ${CHANNELS.join(", ")}` }; out.channel = params.channel as Channel; }
    if (params.q !== undefined) { if (typeof params.q !== "string" || params.q.length > 200) return { ok: false, reason: "q must be a few words (up to 200 characters)" }; out.q = params.q; }
    if (params.limit !== undefined) { if (!whole(params.limit) || params.limit > 50) return { ok: false, reason: "limit must be a number from 1 to 50" }; out.limit = params.limit; }
    return { ok: true, value: out };
  },
  async run(env, viewer, value) {
    if (value.partyId !== undefined && !(await recordView(env, viewer, { kind: "party", id: value.partyId }))) throw new EngineError("not_found", "There is no such customer or supplier.");
    const r = await findMessages(env, viewer, value);
    return { count: r.messages.length, messages: r.messages, truncated: r.truncated, unmatchedCount: r.unmatchedCount, derivedBy: "inbox.findMessages" };
  },
};

export const leadsFind: ReadCapability<{ status?: "open" | "won" | "lost" | "any"; stage?: (typeof STAGES)[number]; q?: string; limit?: number }> = {
  id: "leads.find", label: "Leads and the pipeline", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["status", "stage", "q", "limit"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { status?: "open" | "won" | "lost" | "any"; stage?: (typeof STAGES)[number]; q?: string; limit?: number } = {};
    if (params.status !== undefined) { if (params.status !== "open" && params.status !== "won" && params.status !== "lost" && params.status !== "any") return { ok: false, reason: "status must be open, won, lost or any" }; out.status = params.status; }
    if (params.stage !== undefined) { if (typeof params.stage !== "string" || !(STAGES as readonly string[]).includes(params.stage)) return { ok: false, reason: `stage must be one of ${STAGES.join(", ")}` }; out.stage = params.stage as (typeof STAGES)[number]; }
    if (params.q !== undefined) { if (typeof params.q !== "string" || params.q.length > 200) return { ok: false, reason: "q must be a few words (up to 200 characters)" }; out.q = params.q; }
    if (params.limit !== undefined) { if (!whole(params.limit) || params.limit > 100) return { ok: false, reason: "limit must be a number from 1 to 100" }; out.limit = params.limit; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, value) {
    const r = await allLeads(env, value);
    return { count: r.leads.length, leads: r.leads, truncated: r.truncated, pipeline: r.pipeline, note: "A lead's value is a rough note, not a quotation: it is in no figure of the books.", derivedBy: "leads.allLeads" };
  },
};
export const recordHistoryRead: ReadCapability<{ kind: HistoryKind; id: number }> = {
  id: "record.history", label: "Everything recorded about one lead, case, or vehicle or tool", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["kind", "id"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (typeof params.kind !== "string" || !(HISTORY_KINDS as readonly string[]).includes(params.kind)) return { ok: false, reason: `kind must be one of ${HISTORY_KINDS.join(", ")}` };
    if (!whole(params.id)) return { ok: false, reason: "id must be a record number" };
    return { ok: true, value: { kind: params.kind as HistoryKind, id: params.id } };
  },
  async run(env, _viewer, value) { return { ...(await historyOf(env, value.kind, value.id)), derivedBy: "history.historyOf" }; },
};
export const casesFind: ReadCapability<{ status?: "open" | "resolved" | "any"; partyId?: number; assigneeId?: number; q?: string; limit?: number; asOf?: string }> = {
  id: "cases.find", label: "Service cases", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["status", "partyId", "assigneeId", "q", "limit", "asOf"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { status?: "open" | "resolved" | "any"; partyId?: number; assigneeId?: number; q?: string; limit?: number; asOf?: string } = {};
    if (params.status !== undefined) { if (params.status !== "open" && params.status !== "resolved" && params.status !== "any") return { ok: false, reason: "status must be open, resolved or any" }; out.status = params.status; }
    if (params.partyId !== undefined) { if (!whole(params.partyId)) return { ok: false, reason: "partyId must be a record number" }; out.partyId = params.partyId; }
    if (params.assigneeId !== undefined) { if (!whole(params.assigneeId)) return { ok: false, reason: "assigneeId must be a record number" }; out.assigneeId = params.assigneeId; }
    if (params.q !== undefined) { if (typeof params.q !== "string" || params.q.length > 200) return { ok: false, reason: "q must be a few words (up to 200 characters)" }; out.q = params.q; }
    if (params.limit !== undefined) { if (!whole(params.limit) || params.limit > 100) return { ok: false, reason: "limit must be a number from 1 to 100" }; out.limit = params.limit; }
    if (params.asOf !== undefined) { const d = dateParam(params, "asOf", false); if (!d.ok) return d; out.asOf = d.value as string; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, value) {
    const r = await allCases(env, value, value.asOf ?? businessToday());
    return { count: r.cases.length, cases: r.cases, truncated: r.truncated, openCount: r.openCount, note: "A case is a customer's report that needs attention; it is in no figure of the books.", derivedBy: "cases.allCases" };
  },
};
export const assetsFind: ReadCapability<{ status?: "active" | "retired" | "any"; dueBy?: string; q?: string; limit?: number; asOf?: string }> = {
  id: "assets.find", label: "Assets and their servicing", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["status", "dueBy", "q", "limit", "asOf"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { status?: "active" | "retired" | "any"; dueBy?: string; q?: string; limit?: number; asOf?: string } = {};
    if (params.status !== undefined) { if (params.status !== "active" && params.status !== "retired" && params.status !== "any") return { ok: false, reason: "status must be active, retired or any" }; out.status = params.status; }
    if (params.dueBy !== undefined) { const d = dateParam(params, "dueBy", false); if (!d.ok) return d; out.dueBy = d.value as string; }
    if (params.q !== undefined) { if (typeof params.q !== "string" || params.q.length > 200) return { ok: false, reason: "q must be a few words (up to 200 characters)" }; out.q = params.q; }
    if (params.limit !== undefined) { if (!whole(params.limit) || params.limit > 100) return { ok: false, reason: "limit must be a number from 1 to 100" }; out.limit = params.limit; }
    if (params.asOf !== undefined) { const d = dateParam(params, "asOf", false); if (!d.ok) return d; out.asOf = d.value as string; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, value) {
    const r = await allAssets(env, value, value.asOf ?? businessToday());
    return { count: r.assets.length, assets: r.assets, truncated: r.truncated, serviceDueCount: r.dueCount, note: "What an asset cost is not here: buying it is an ordinary expense or bill. When a service is due is worked out from the last service (or the day it was got) and how often it is serviced.", derivedBy: "assets.allAssets" };
  },
};
export const capacityFind: ReadCapability<{ from?: string; to?: string; assigneeId?: number; asOf?: string }> = {
  id: "capacity.find", label: "Who is free, booked or off", permissions: ["job.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["from", "to", "assigneeId", "asOf"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { from?: string; to?: string; assigneeId?: number; asOf?: string } = {};
    for (const k of ["from", "to", "asOf"] as const) { if (params[k] !== undefined) { const d = dateParam(params, k, false); if (!d.ok) return d; out[k] = d.value as string; } }
    if (params.assigneeId !== undefined) { if (!whole(params.assigneeId)) return { ok: false, reason: "assigneeId must be a record number" }; out.assigneeId = params.assigneeId; }
    if (out.from !== undefined && out.to !== undefined && out.to < out.from) return { ok: false, reason: "to cannot be before from" };
    if (out.from !== undefined && out.to !== undefined && Math.round((Date.parse(out.to) - Date.parse(out.from)) / 86_400_000) + 1 > MAX_RANGE_DAYS) return { ok: false, reason: `the range can be at most ${MAX_RANGE_DAYS} days` };
    return { ok: true, value: out };
  },
  async run(env, _viewer, value) {
    const today = value.asOf ?? businessToday();
    const from = value.from ?? today;
    const to = value.to ?? addDaysIso(from, DEFAULT_RANGE_DAYS - 1);
    if (to < from || Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 > MAX_RANGE_DAYS) throw new EngineError("invalid_input", `The range must run forwards and be at most ${MAX_RANGE_DAYS} days.`);
    const r = await capacityFor(env, { from, to, assigneeId: value.assigneeId }, today);
    return { ...r, note: "Each day is off (time off), free, booked (one job) or double-booked (more than one). A clash is shown, never fixed for you. Days are calendar days; weekends are not treated differently.", derivedBy: "capacity.capacityFor" };
  },
};
export const partyOverviewRead: ReadCapability<{ partyId?: number; partyName?: string; asOf?: string }> = {
  id: "party.overview", label: "How a customer or supplier is doing", permissions: ["party.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["partyId", "partyName", "asOf"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const hasId = params.partyId !== undefined, hasName = params.partyName !== undefined;
    if (hasId === hasName) return { ok: false, reason: "give either partyId or partyName" };
    const out: { partyId?: number; partyName?: string; asOf?: string } = {};
    if (hasId) { if (!whole(params.partyId)) return { ok: false, reason: "partyId must be a record number" }; out.partyId = params.partyId; }
    else { if (typeof params.partyName !== "string" || !params.partyName.trim()) return { ok: false, reason: "partyName must be text" }; out.partyName = params.partyName.trim(); }
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, viewer, value) {
    let party: Awaited<ReturnType<typeof partyProfile>>;
    if (value.partyId !== undefined) party = await partyProfile(env, value.partyId);
    else {
      const rows = (await allProfiles(env)).filter((p) => sameName(p.name, value.partyName!));
      if (rows.length > 1) throw new Ambiguous(rows.map((p) => ({ id: p.id, name: p.name })));
      party = rows[0] ?? null;
    }
    if (!party) throw new EngineError("not_found", "There is no such customer or supplier.");
    return { ...(await partyOverview(env, viewer, party, value.asOf ?? businessToday())), note: "Every figure names the records it was added up from. A section is only here if you may read that part of the business. Nothing is stored or estimated.", derivedBy: "overview.partyOverview" };
  },
};
// ---- the review: a model writes suggestions over the engine's own attention list (review.ts, docs/decisions/ai-review.md). Read-only: it records nothing and approves nothing. ----------------------------------------
export const reviewRun: ReadCapability<{ asOf?: string }> = {
  id: "review.run", label: "Review my business", permissions: [],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["asOf"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (params.asOf === undefined) return { ok: true, value: {} };
    const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d;
    return { ok: true, value: { asOf: d.value } };
  },
  async run(env, viewer, value) { return await runReview(env, viewer, value.asOf ?? businessToday()); },
};

// Which kept file belongs to a message this viewer may see (the door that serves it is engine-capture.ts; docs/decisions/inbox.md). A message the viewer may not see answers exactly like a missing one.
export const inboxFile: ReadCapability<{ messageId: number; file?: number }> = {
  id: "inbox.file", label: "The file kept with a message", permissions: [],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["messageId", "file"]);
    if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(params.messageId)) return { ok: false, reason: "messageId must be a record number" };
    if (params.file !== undefined && !(typeof params.file === "number" && Number.isInteger(params.file) && params.file >= 0 && params.file < 20)) return { ok: false, reason: "file must be the number of an attachment, counting from 0" };
    return { ok: true, value: { messageId: params.messageId, ...(params.file !== undefined ? { file: params.file as number } : {}) } };
  },
  async run(env, viewer, value) {
    const m = await messageById(env, value.messageId);
    if (!m || !(await mayView(env, viewer, m))) throw new EngineError("not_found", "There is no such message.");
    if (value.file !== undefined) {   // an attachment kept with the message (an email's): the message's own event says where it is
      const ev = await env.OFFICE_DB.prepare("SELECT payload_json FROM eng_event WHERE id = ?").bind(m.eventId).first<{ payload_json: string }>();
      const f = filesOf(ev?.payload_json ?? "{}")[value.file];
      if (!f) throw new EngineError("not_found", "There is no such attachment.");
      return { messageId: m.id, key: f.key, name: f.name, mime: f.mime, derivedBy: "inbox.messageById" };
    }
    if (m.captureId === null) throw new EngineError("not_found", "No file was kept with this message.");
    return { messageId: m.id, captureId: m.captureId, channel: m.channel, derivedBy: "inbox.messageById" };
  },
};


// ---- supplier prices (docs/decisions/supplier-prices.md, piece A) ----------------------------------------------------------------------------------------------------------------------------------------
export const supplierPricesImport: CapabilityContract<SupplierPriceInput> = {
  id: "supplier_prices.import", heldType: "engine.supplier_prices.import", label: "Recording a supplier's price list", requires: [], permissions: ["stock.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkSupplierPriceInput(payload); },
  async check(env, value) { await planSupplierPrices(env, value); },
  async execute(env, v, c) { const r = await facts.importSupplierPrices(env, v, ctxOf(c, "supplier_prices.import")); return { eventId: r.eventId, recorded: r.recorded }; },
};
export const priceListLoad: CapabilityContract<PriceListInput> = {
  id: "price_list.load", heldType: "engine.price_list.load", label: "Loading a supplier's price list", requires: [], permissions: ["stock.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkPriceListInput(payload); },
  async check(env, value) { await planPriceList(env, value); },
  async execute(env, v, c) { const r = await facts.loadPriceList(env, v, ctxOf(c, "price_list.load")); return { eventId: r.eventId, added: r.added, recorded: r.recorded }; },
};
export const priceListCheck: ReadCapability<ListCheckInput> = {
  id: "price_list.check", label: "Checking a price list against the books", permissions: ["stock.manage"],
  validate: (params) => checkListInput(params),
  async run(env, _viewer, v) { return { ...(await checkPriceList(env, v)), derivedBy: "price-list.checkPriceList" }; },
};
export const supplierPricesPreview: ReadCapability<{ supplierId: number; rows: import("./supplier-prices").PreviewRowIn[] }> = {
  id: "supplier_prices.preview", label: "Checking a supplier's price list", permissions: ["stock.manage"],
  validate(params) { return checkPreviewInput(params); },
  async run(env, _viewer, v) { return { ...(await previewSupplierPrices(env, v)), derivedBy: "supplier-prices.previewSupplierPrices" }; },
};
export const supplierPricesCompare: ReadCapability<{ itemId: number; asOf?: string }> = {
  id: "supplier_prices.compare", label: "Comparing what suppliers charge for an item", permissions: ["stock.manage"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["itemId", "asOf"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (!whole(params.itemId)) return { ok: false, reason: "itemId must be a record number" };
    const out: { itemId: number; asOf?: string } = { itemId: params.itemId as number };
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, v) { return { measure: "supplier_price_comparison", ...(await comparePrices(env, v.itemId, v.asOf)), derivedBy: "supplier-prices.comparePrices" }; },
};
export const supplierPricesFind: ReadCapability<{ supplierId?: number; itemId?: number; asOf?: string; history?: boolean }> = {
  id: "supplier_prices.find", label: "What suppliers charge", permissions: ["stock.manage"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["supplierId", "itemId", "asOf", "history"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    const out: { supplierId?: number; itemId?: number; asOf?: string; history?: boolean } = {};
    for (const k of ["supplierId", "itemId"] as const) if (params[k] !== undefined) { if (!whole(params[k])) return { ok: false, reason: `${k} must be a record number` }; out[k] = params[k] as number; }
    if (params.asOf !== undefined) { const d = checkDate(params.asOf, "asOf"); if (!d.ok) return d; out.asOf = d.value; }
    if (params.history !== undefined) { if (typeof params.history !== "boolean") return { ok: false, reason: "history must be true or false" }; out.history = params.history; }
    return { ok: true, value: out };
  },
  async run(env, _viewer, v) {
    const hist = await supplierPriceHistory(env, { ...(v.supplierId !== undefined ? { supplierId: v.supplierId } : {}), ...(v.itemId !== undefined ? { itemId: v.itemId } : {}) });
    const names = new Map<number, string>(); const nameOf = async (id: number) => { if (!names.has(id)) names.set(id, (await itemProfile(env, id))?.name ?? ""); return names.get(id)!; };
    const prices = []; for (const p of inForce(hist, v.asOf)) prices.push({ ...p, itemName: await nameOf(p.itemId) });
    return { measure: "supplier_prices", prices, ...(v.history ? { history: hist } : {}), derivedBy: "supplier-prices.inForce" };
  },
};

export const quotesCost: ReadCapability<QuoteCostInput> = {
  id: "quotes.cost", label: "What a quote costs and what it keeps", permissions: ["quotation.read", "stock.value"],
  validate: (params) => checkQuoteCostInput(params),
  async run(env, _viewer, v) { return { ...(await quoteCost(env, v)), derivedBy: "quote-cost.quoteCost" }; },
};
export const itemSystemSet: CapabilityContract<SystemInput> = {
  id: "item.system.set", heldType: "engine.item.system", label: "Recording what a product needs around it", requires: [], permissions: ["stock.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkSystemInput(payload); },
  async check(env, value) { await planSystem(env, value); },
  async execute(env, v, c) { const r = await facts.recordItemSystem(env, v, ctxOf(c, "item.system.set")); return { eventId: r.eventId }; },
};
export const itemSystemsFind: ReadCapability<{ itemId?: number }> = {
  id: "item_systems.find", label: "What products need around them", permissions: ["quotation.read"],
  validate(params) {
    if (!isObj(params)) return { ok: false, reason: "the request must be an object" };
    const s = stray(params, ["itemId"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (params.itemId !== undefined && !whole(params.itemId)) return { ok: false, reason: "itemId must be a record number" };
    return { ok: true, value: params.itemId === undefined ? {} : { itemId: params.itemId as number } };
  },
  async run(env, _viewer, v) {
    if (v.itemId !== undefined) { const s = await systemOf(env, v.itemId); return { measure: "product_systems", systems: s ? [await describeSystem(env, s)] : [], ...(s ? {} : { note: "No system is recorded for this item: nothing is assumed about what goes with it." }), derivedBy: "product-systems.systemOf" }; }
    const all = await allSystems(env); return { measure: "product_systems", systems: await Promise.all(all.map((s) => describeSystem(env, s))), derivedBy: "product-systems.allSystems" };
  },
};
export const itemSystemsBuild: ReadCapability<BuildInput> = {
  id: "item_systems.build", label: "Everything it takes to do a quantity of a product", permissions: ["quotation.read", "stock.value"],
  validate: (params) => checkBuildInput(params),
  async run(env, _viewer, v) { return { ...(await buildSystem(env, v)), derivedBy: "product-systems.buildSystem" }; },
};
export const quotesCompare: ReadCapability<CompareInput> = {
  id: "quotes.compare", label: "A quote beside its what-if options", permissions: ["quotation.read", "stock.value"],
  validate: (params) => checkCompareInput(params),
  async run(env, _viewer, v) { return { ...(await compareQuote(env, v)), derivedBy: "quote-scenarios.compareQuote" }; },
};
export const quotesDraft: ReadCapability<DraftInput> = {
  id: "quotes.draft", label: "A quote while it is being made", permissions: ["quotation.manage"],
  validate: (params) => checkDraftInput(params),
  async run(env, viewer, v) { return { ...(await quoteDraft(env, v, showValue(viewer))), derivedBy: "quote-draft.quoteDraft" }; },
};
export const quotesReopen: ReadCapability<{ quotationId: number }> = {
  id: "quotes.reopen", label: "A made quote, opened again to work on", permissions: ["quotation.manage"],
  validate: (params) => checkQuoteReopen(params),
  async run(env, _viewer, v) { return { ...(await reopenQuote(env, v.quotationId)), derivedBy: "quote-reopen.reopenQuote" }; },
};
export const quotesPhotos: ReadCapability<Record<string, never>> = {
  id: "quotes.photos", label: "Photos that can go on a quote", permissions: ["quotation.manage"],
  validate: (params) => (params === undefined || params === null || (isObj(params) && Object.keys(params).length === 0) ? { ok: true, value: {} } : { ok: false, reason: "this takes nothing" }),
  async run(env) { return { work: await workPhotos(env), samples: await sampleList(env), derivedBy: "quote-photos.workPhotos" }; },
};
export const quotesProducts: ReadCapability<ProductsInput> = {
  id: "quotes.products", label: "Finding a product to quote", permissions: ["quotation.manage"],
  validate: (params) => checkProductsInput(params),
  async run(env, viewer, v) { return { ...(await quoteProducts(env, v, showValue(viewer))), derivedBy: "quote-draft.quoteProducts" }; },
};
export const READS: readonly ReadCapability<any>[] = [quotesNext, quotesPath, jobsNowRead, marketingRead, weatherFind, jobsWeekRead, jobSignOff, quotesMaterial, priceListCheck, quotesPhotos, quotesDraft, quotesReopen, quotesProducts, recordsFind, ...STORY_READS, ...INSIGHT_READS, businessCardRead, papersFind, quotesCompare, stockOrderPlan, stockLineRead, placeFind, itemSortsFind, itemSystemsFind, itemSystemsBuild, quotesCost, supplierPricesPreview, supplierPricesFind, supplierPricesCompare, calendarFind, remindersFind, helpTryIt, memoryGlossary, inboxFile, reviewRun, recordHistoryRead, partyOverviewRead, capacityFind, assetsFind, casesFind, leadsFind, inboxFind, memoryRecall, memoryAbout, documentShares, businessBrandRead, reportsAgedReceivables, reportsCustomerSales, reportsAgedPayables, reportsJobProfit, reportsMargin, reportsMarginHistory, reportsMarginSuggestions, partiesImportPreview, itemsImportPreview, setupStatusRead, reportsMorningNote, reportsPriceChange, reportsChange, reportsMonthly, measuresList, attentionFind, jobsFind, ledgerBankAccounts, invoicesFind, ledgerCashFlowIndirect, ledgerYears, ledgerBankReconciliation, ledgerCashFlow, ledgerBankSuggestions, ledgerTrialBalance, ledgerAccount, ledgerProfitAndLoss, ledgerBalanceSheet, ledgerSuspense, ledgerReconciliation, receivablesQuery, recordsGet, partiesFind, quotationsFind, businessGet, creditsFind, vatSummaryRead, expensesFind, purchaseOrdersFind, supplierInvoicesFind, itemsFind, stockOnHand, stockLedgerRead, stockReservationsFind, stockReorderRead, stockCountPlanRead, goodsUnbilledRead, pricesFind, stockFulfilmentRead, salesMarginRead, stockWriteDownsRead, stockValuationRead, stockRollforwardRead];

// Provenance (invariant 6): every engine contract records what was understood at the door (an interpretation naming the capture and the held action) and finds the capture again at the confirm.
const withProvenance = <P>(c: CapabilityContract<P>): CapabilityContract<P> => ({
  ...c,
  recordUnderstood: async (env, info) => { await facts.recordInterpretation(env, { captureId: info.captureId, interpreter: info.interpreter, capability: c.id, actionId: info.actionId }); },
  captureOf: async (env, actionId) => (await env.OFFICE_DB.prepare("SELECT capture_id FROM eng_interpretation WHERE json_extract(payload_json, '$.actionId') = ? AND capability = ? ORDER BY id DESC LIMIT 1").bind(actionId, c.id).first<{ capture_id: number }>())?.capture_id ?? null,
});
export const leadCreate: CapabilityContract<LeadInput> = {
  id: "lead.create", heldType: "engine.lead.create", label: "Noting a lead", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkLeadInput(payload); },
  async check(env, value) { await planLead(env, value); },
  async execute(env, v, c) { const r = await facts.createLead(env, v, ctxOf(c, "lead.create")); return { leadId: r.leadId, eventId: r.eventId }; },
};
export const leadAdvance: CapabilityContract<{ leadId: number; stage: (typeof STAGES)[number] }> = {
  id: "lead.advance", heldType: "engine.lead.advance", label: "Moving a lead along", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkAdvanceInput(payload); },
  async check(env, value) { await planAdvance(env, value); },
  async execute(env, v, c) { const r = await facts.advanceLead(env, v, ctxOf(c, "lead.advance")); return { eventId: r.eventId }; },
};
export const leadWin: CapabilityContract<{ leadId: number; partyId: number }> = {
  id: "lead.win", heldType: "engine.lead.win", label: "A lead became a customer", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkWinInput(payload); },
  async check(env, value) { await planWin(env, value); },
  async execute(env, v, c) { const r = await facts.winLead(env, v, ctxOf(c, "lead.win")); return { eventId: r.eventId }; },
};
export const leadLose: CapabilityContract<{ leadId: number; reason: string }> = {
  id: "lead.lose", heldType: "engine.lead.lose", label: "A lead did not go ahead", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkLoseInput(payload); },
  async check(env, value) { await planLose(env, value); },
  async execute(env, v, c) { const r = await facts.loseLead(env, v, ctxOf(c, "lead.lose")); return { eventId: r.eventId }; },
};
export const leadEdit: CapabilityContract<Record<string, unknown>> = {
  id: "lead.edit", heldType: "engine.lead.edit", label: "Correcting a lead's details", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { const c = checkLeadEditInput(payload); return c.ok ? { ok: true, value: payload as Record<string, unknown> } : c; },
  async check(env, value) { await planLeadEdit(env, value as { leadId: number }); },
  async execute(env, v, c) { const r = await facts.editLead(env, v, ctxOf(c, "lead.edit")); return { eventId: r.eventId }; },
};
export const caseEdit: CapabilityContract<Record<string, unknown>> = {
  id: "case.edit", heldType: "engine.case.edit", label: "Correcting a service case", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { const c = checkCaseEditInput(payload); return c.ok ? { ok: true, value: payload as Record<string, unknown> } : c; },
  async check(env, value) { await planCaseEdit(env, value); },
  async execute(env, v, c) { const r = await facts.editCase(env, v, ctxOf(c, "case.edit")); return { eventId: r.eventId }; },
};
export const assetEdit: CapabilityContract<Record<string, unknown>> = {
  id: "asset.edit", heldType: "engine.asset.edit", label: "Correcting a vehicle or tool", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { const c = checkAssetEditInput(payload); return c.ok ? { ok: true, value: payload as Record<string, unknown> } : c; },
  async check(env, value) { await planAssetEdit(env, value); },
  async execute(env, v, c) { const r = await facts.editAsset(env, v, ctxOf(c, "asset.edit")); return { eventId: r.eventId }; },
};
export const caseOpen: CapabilityContract<CaseInput> = {
  id: "case.open", heldType: "engine.case.open", label: "Opening a service case", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkCaseInput(payload); },
  async check(env, value) { await planCase(env, value); },
  async execute(env, v, c) { const r = await facts.openCase(env, v, ctxOf(c, "case.open")); return { caseId: r.caseId, eventId: r.eventId }; },
};
export const caseAssign: CapabilityContract<{ caseId: number; assigneeId: number | null }> = {
  id: "case.assign", heldType: "engine.case.assign", label: "Putting someone on a service case", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkCaseAssignInput(payload); },
  async check(env, value) { await planCaseAssign(env, value); },
  async execute(env, v, c) { const r = await facts.assignCase(env, v, ctxOf(c, "case.assign")); return { eventId: r.eventId }; },
};
export const caseResolve: CapabilityContract<{ caseId: number; resolution: string }> = {
  id: "case.resolve", heldType: "engine.case.resolve", label: "Resolving a service case", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkResolveInput(payload); },
  async check(env, value) { await planResolve(env, value); },
  async execute(env, v, c) { const r = await facts.resolveCase(env, v, ctxOf(c, "case.resolve")); return { eventId: r.eventId }; },
};
export const assetRegister: CapabilityContract<AssetInput> = {
  id: "asset.register", heldType: "engine.asset.register", label: "Registering an asset", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkAssetInput(payload); },
  async check(env, value) { await planAsset(env, value); },
  async execute(env, v, c) { const r = await facts.registerAsset(env, v, ctxOf(c, "asset.register")); return { assetId: r.assetId, eventId: r.eventId }; },
};
export const assetService: CapabilityContract<{ assetId: number; on: string; note?: string }> = {
  id: "asset.service", heldType: "engine.asset.service", label: "Recording a service", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkServiceInput(payload); },
  async check(env, value) { await planService(env, value); },
  async execute(env, v, c) { const r = await facts.serviceAsset(env, v, ctxOf(c, "asset.service")); return { eventId: r.eventId }; },
};
export const assetRetire: CapabilityContract<{ assetId: number; reason: string }> = {
  id: "asset.retire", heldType: "engine.asset.retire", label: "Retiring an asset", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkRetireInput(payload); },
  async check(env, value) { await planRetire(env, value); },
  async execute(env, v, c) { const r = await facts.retireAsset(env, v, ctxOf(c, "asset.retire")); return { eventId: r.eventId }; },
};
export const timeOffRecord: CapabilityContract<TimeOffInput> = {
  id: "timeoff.record", heldType: "engine.timeoff.record", label: "Recording time off", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkTimeOffInput(payload); },
  async check(env, value) { await planTimeOff(env, value); },
  async execute(env, v, c) { const r = await facts.recordTimeOff(env, v, ctxOf(c, "timeoff.record")); return { timeOffId: r.timeOffId, eventId: r.eventId }; },
};
export const timeOffCancel: CapabilityContract<{ timeOffId: number; reason: string }> = {
  id: "timeoff.cancel", heldType: "engine.timeoff.cancel", label: "Cancelling time off", requires: [], permissions: ["job.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkTimeOffCancelInput(payload); },
  async check(env, value) { await planTimeOffCancel(env, value); },
  async execute(env, v, c) { const r = await facts.cancelTimeOff(env, v, ctxOf(c, "timeoff.cancel")); return { eventId: r.eventId }; },
};
export const ENGINE_CONTRACTS: readonly CapabilityContract<any>[] = ([quotationInvoice, saleHandover, stockOrder, jobLoad, jobReturned, jobSourced, quotationOrder, businessCardSet, paperRecord, deliveryArrive, stockRelot, openingBalances, itemSystemSet, itemSortSet, quotationTakeOption, quotationReprice, quotationLinkLines, supplierPricesImport, priceListLoad, partiesImport, itemsImport, leadEdit, caseEdit, assetEdit, timeOffRecord, timeOffCancel, assetRegister, assetService, assetRetire, caseOpen, caseAssign, caseResolve, leadCreate, leadAdvance, leadWin, leadLose, businessBrandSet, jobCreate, jobSchedule, jobPlace, jobAssign, jobCancel, jobLink, jobComplete, jobSnagRaise, jobSnagChange, jobSnagClose, jobLogTime, jobVoidTime, paymentRecord, paymentCorrect, invoiceIssue, partyCreate, partyEdit, quotationCreate, quotationRevise, quotationAccept, creditNoteIssue, businessProfileSet, taxLockSet, booksLockSet, journalPost, journalReverse, bankAccountAdd, bankTransfer, yearEndSet, yearClose, yearReopen, bankStatementImport, bankMatchConfirm, bankMatchUndo, creditApply, refundRecord, creditNoteVoid, debitNoteIssue, allocationRemove, refundVoid, paymentAllocate, paymentRefund, expenseRecord, expenseVoid, purchaseOrderCreate, goodsReceive, purchaseOrderCancel, supplierInvoiceRecord, supplierInvoiceVoid, supplierPaymentRecord, itemCreate, itemRevise, locationCreate, stockReceive, stockIssue, stockTransfer, stockAdjust, stockReverse, stockReserve, stockRelease, stockCount, stockReceiveDelivery, itemPrice, stockReturn, stockWriteDown] as CapabilityContract<any>[]).map((c) => withProvenance(c));
export const CAPABILITY_IDS: readonly string[] = [...READS.map((r) => r.id), ...ENGINE_CONTRACTS.map((c) => c.id)];
