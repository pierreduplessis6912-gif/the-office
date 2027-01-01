// THE ONE WRITE PATH for the engine's facts (that no OTHER code writes these tables is observed by code inspection, not yet pinned by a test: the static ownership-boundary test is outstanding). Everything that records a party, a document, a payment, an allocation or a reversal comes through here, and every function here only INSERTS: no function
// updates, deletes or replaces a fact (tools/engine-ledger.test.js scans this folder for it), so a mistake is corrected by a new fact that reverses the old one, never by changing it. Each operation is
// ONE transaction (it all happens or none of it does; an operation called from inside another joins it), and each records an EVENT carrying who did it, under which contract version, from which
// capture and approval, plus a snapshot of the fact, which the integrity verifier compares for payments, allocations and documents (partial detection after the fact; integrity.ts says what it does and does not cover). Rules about what a document KIND means are not here: they belong to
// the capability that issues it. What IS here is structural: whole-number money, real relationships, conservation (a payment is never over-allocated, a document is never over-paid).
import { applyBrand, checkBrandChange, currentBrand, type BrandChange } from "./brand";
import { checkCardInput, planCard } from "./card";
import { SHAREABLE_KINDS, shareFor, shouldRecordOpen } from "./shares";
import { CHANNELS, DIRECTIONS, MAX_BODY_CHARS, decide, messageById, type Channel, type Suggestion } from "./inbox";
import { ABOUT_KINDS, MAX_PER_SENTENCE, MAX_REMINDER_CHARS, isClock, isPageKey, isoDay, reminderById, type About, type AboutKind } from "./reminders";
import { MEMORY_KINDS, MOMENT_CHANNEL, MAX_MEMORY_CHARS, SUBJECT_KINDS, looksSensitive, memoryById, terms, type MemoryKind, type SubjectKind } from "./memory";
import type { Env } from "../types";
import { atomically } from "../atomic";
import { EngineError } from "./errors";
import { documentTotals as sumTotals, positiveMinor, wholeNumber, type Totals } from "./money";
import { readConfig } from "./config";
import { isEffective, outstandingForDocument, unallocatedForMovement } from "./ledger";
import { allProfiles, applyRevision, checkContact, checkName, checkRoles, partyProfile } from "./parties";
import { madeCarried, type Made } from "./quote-reopen";
import { offerOf, takenOption, type OtherOption } from "./quote-other";
import { showFile, workPhotos, type PhotoAct, type QuotePhoto } from "./quote-photos";
import { planQuotationAcceptance, planQuotationRevision, quotationLineItems } from "./quotations";
import { inputTaxWith, planExpense, planExpenseVoid, type ExpenseInput } from "./expenses";
import { planCancel, planOrder, planReceipt, receiptInfo, receiptLineSource, type ReceiptLineInput } from "./purchasing";
import { todayHere } from "./job-days";
import { keepArrived } from "./quote-order";
import { checkNeedsExist, checkTook, keepWhatIsHere, letGo, takeForSnag } from "./snag-needs";
import { issueDraft } from "./drafts";
import { handOver, takeSale, type HandoverInput } from "./sale-stock";
import { planLaterPhoto, type LaterPhoto } from "./delivery-photos";
import { bookBeforeBack, planSourced, takeAssumed, takeStraight } from "./job-ready";
import { planJobPhoto, type JobPhotoAct } from "./job-photos";
import { planMaterial } from "./quote-order";
import { chosenLocal, requireNeeded, type LocalInput, type SnagLocal } from "./local-choice";
import { backFromJob, loadJob, type JobMaterialInput } from "./job-material";
import { makeStockOrder, type StockOrderInput } from "./stock-order";
import { planArrival, requirePhotos, type ArrivalInput } from "./deliveries";
import { drawFor, itemProfile } from "./stock";
import { checkWriteDownInput, planWriteDown, type WriteDownInput } from "./stock";
import { planPrice, planReturn, type PriceInput, type ReturnInput } from "./stock";
import { planDelivery, planLineItems, type DeliveryInput, type OrderLineItem } from "./stock";
import { planCount, planRelease, planReserve, type CountInput, type ReleaseInput, type ReserveInput } from "./stock";
import { planAdjust, planRelot, planIssue, planItem, planItemRevision, planLocation, planReceive, planReverse, planTransfer, type AdjustInput, type RelotInput, type IssueInput, type ItemInput, type ItemRevision, type LocationInput, type ReceiveInput, type StockReverseInput, type TransferInput } from "./stock";
import { planSystem, type SystemInput } from "./product-systems";
import { planPlace, type PlaceInput } from "./job-place";
import { planSort, type NotAlike, type SortInput } from "./sorts";
import { kindOfName, partyOf, type NewCustomer } from "./spoken-quote";
import { liveScenarios, planMargin, planScenario, scenarioById, type MarginInput, type ScenarioInput } from "./quote-scenarios";
import { arrivalOf, billOf, expenseOf, picturesOf, placeOf, planPages, stampPaper, type PaperInput } from "./papers";
import { planBill, planBillVoid, planSupplierPayment, type BillInput, type PaymentInput } from "./bills";
import { planCreditApplication, planCreditNote, planDebitNote, planPaymentAllocation, planPaymentRefund, planRefund, planVoid, refundMovementOrThrow, checkReason, type CreditLineInput } from "./credits";
import { applyProfile, businessProfile, checkProfileChange, taxLockDate, type ProfileChange } from "./business";
import { checkDate } from "./quotations";
import { planSupplierPrices, type SupplierPriceInput } from "./supplier-prices";
import { planPriceList, type PriceListInput } from "./price-list";
import { closedYears, yearEndMonth } from "./periods";
import { planClose, planReopen, type CloseInput, type ReopenInput } from "./year-close";
import { checkedBankAccount, planAdd } from "./bank-accounts";
import { planTimeOff, planTimeOffCancel, type TimeOffInput } from "./capacity";
import { planAsset, planAssetEdit, planRetire, planService, type AssetInput } from "./assets";
import { planCase, planCaseAssign, planCaseEdit, planResolve, type CaseInput } from "./cases";
import { planAdvance, planLead, planLeadEdit, planLose, planWin, type LeadInput } from "./leads";
import { papersOfQuotation, planAssign, planComplete, planJob, planJobCancel, planLink, planSchedule, planSnagChange, planSnagClose, planSnagRaise, planTimeLog, planTimeVoid, jobOrThrow, openSnagJobs, type CompleteInput, type JobInput, type ScheduleInput, type SnagChange, type SnagClose, type SnagInput, type TimeLogInput } from "./jobs";
import { planMatches, planStatement, planUnmatch, type MatchInput, type StatementInput } from "./bank";
import { CHART_TEMPLATE, accountForRole, assertBooksOpen, booksLockDate, planJournal, planJournalReversal, type JournalInput, checkedLines, documentLines, documentPosting, grniAvailable, stockMoveLines, paymentOutLines, paymentOutPosts, planContra, purchaseLines, receiptLines, receiptPosts, refundLines, refundPosts, type PostLine } from "./journal";

export interface Ctx {
  actorEmail?: string | null;
  captureId?: number | null;
  proposalId?: number | null;
  approvedBy?: string | null;
  contract?: string | null;
  contractVersion?: number | null;
}

const one = <T>(env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).first<T>();
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const run = (env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).run();

// One transaction; an operation called from inside another joins it.
async function inTransaction<T>(env: Env, body: (env: Env) => Promise<T>): Promise<T> {
  if ((env as unknown as { __atomic?: boolean }).__atomic) return body(env);
  return atomically(env, body);
}

function text(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) throw new EngineError("invalid_input", `${label} is required`);
  return value.trim();
}
function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) throw new EngineError("invalid_input", `${label} must be one of ${allowed.join(", ")}`);
  return value as T;
}
function date(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new EngineError("invalid_input", `${label} must be a calendar date (YYYY-MM-DD)`);
  const d = new Date(value + "T00:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw new EngineError("invalid_input", `${label} is not a real calendar date`);
  return value;
}
function currencyCode(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Z]{3}$/.test(value)) throw new EngineError("invalid_input", "currency must be a 3-letter code such as ZAR");
  return value;
}
function id(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new EngineError("invalid_input", `${label} must be a record number`);
  return value;
}

async function appendEvent(env: Env, type: string, ctx: Ctx, payload: Record<string, unknown>, reason: string | null = null): Promise<number> {
  const row = await one<{ id: number }>(env,
    "INSERT INTO eng_event (type, actor_email, capture_id, proposal_id, approved_by, contract, contract_version, reason, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
    type, ctx.actorEmail ?? null, ctx.captureId ?? null, ctx.proposalId ?? null, ctx.approvedBy ?? null, ctx.contract ?? null, ctx.contractVersion ?? null, reason, JSON.stringify(payload));
  return Number(row!.id);
}

async function requireParty(env: Env, partyId: number): Promise<void> {
  if (!(await one(env, "SELECT 1 AS ok FROM eng_party WHERE id = ?", partyId))) throw new EngineError("not_found", `party ${partyId} does not exist in this business`);
}

// ---- the general ledger: journal.ts has the rules and the reads; THIS is the only place its tables are written --------------------------------------------------------------------------------------------------
// The chart is seeded ONCE, on the business's first posting, by ONE event that every account and role mapping points at.
async function ensureChart(tx: Env, ctx: Ctx): Promise<void> {
  if (await one(tx, "SELECT 1 AS ok FROM eng_account LIMIT 1")) return;
  const eventId = await appendEvent(tx, "ledger.chart_seeded", ctx, { accounts: CHART_TEMPLATE.map((a) => ({ code: a.code, name: a.name, type: a.type, roles: a.roles })) });
  for (const a of CHART_TEMPLATE) {
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_account (code, name, type, event_id) VALUES (?, ?, ?, ?) RETURNING id", a.code, a.name, a.type, eventId);
    for (const role of a.roles) await run(tx, "INSERT INTO eng_account_role (role, account_id, event_id) VALUES (?, ?, ?)", role, Number(row!.id), eventId);
  }
}

// One balanced entry for a financial fact, carried by that fact's own event. Nothing is written for a fact worth nothing.
async function writeEntry(env: Env, input: { date: string; sourceKind: "document" | "movement" | "stock_move" | "manual"; sourceId: number; memo: string; eventId: number; lines: PostLine[] }): Promise<void> {
  const lines = checkedLines(input.lines);
  if (lines.length === 0) return;
  await assertBooksOpen(env, input.date);   // invariant 7: nothing posts into a locked period; the whole fact is refused, atomically
  const entry = await one<{ id: number }>(env, "INSERT INTO eng_journal_entry (entry_date, source_kind, source_id, memo, event_id) VALUES (?, ?, ?, ?, ?) RETURNING id", input.date, input.sourceKind, input.sourceId, input.memo, input.eventId);
  let no = 0;
  for (const l of lines) {
    const account = l.accountId !== undefined ? { id: l.accountId } : await accountForRole(env, l.role);
    if (!account) throw new EngineError("ledger_unmapped", `the ledger has no account for ${l.role}`);
    no += 1;
    await run(env, "INSERT INTO eng_journal_line (entry_id, line_no, account_id, debit_minor, credit_minor) VALUES (?, ?, ?, ?, ?)", Number(entry!.id), no, account.id, l.debitMinor ?? 0, l.creditMinor ?? 0);
  }
}

// A reversed fact's entry (if it wrote one) is turned round, dated the day the reversal was recorded; the original is never touched.
async function writeContra(env: Env, sourceKind: "document" | "movement" | "stock_move" | "manual", sourceId: number, eventId: number, date?: string): Promise<void> {
  const plan = await planContra(env, sourceKind, sourceId);
  if (!plan) return;
  const day = await one<{ d: string }>(env, "SELECT substr(occurred_at, 1, 10) AS d FROM eng_event WHERE id = ?", eventId);
  await assertBooksOpen(env, date ?? day!.d);
  const entry = await one<{ id: number }>(env, "INSERT INTO eng_journal_entry (entry_date, source_kind, source_id, memo, reverses_entry_id, event_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id", date ?? day!.d, sourceKind, sourceId, "Reversal", plan.originalId, eventId);
  let no = 0;
  for (const l of plan.lines) {
    no += 1;
    await run(env, "INSERT INTO eng_journal_line (entry_id, line_no, account_id, debit_minor, credit_minor) VALUES (?, ?, ?, ?, ?)", Number(entry!.id), no, l.accountId, l.debitMinor, l.creditMinor);
  }
}

// A new bank account: an ordinary asset account in the chart, said to be a bank account. The engine picks its code; the default account stays the one with the bank role.
export async function addBankAccount(env: Env, input: { name: string }, ctx: Ctx): Promise<{ eventId: number; accountId: number; code: string }> {
  return inTransaction(env, async (tx) => {
    await ensureChart(tx, ctx);
    const plan = await planAdd(tx, input);
    const eventId = await appendEvent(tx, "bank_account.added", ctx, { name: plan.name, code: plan.code });
    const acct = await one<{ id: number }>(tx, "INSERT INTO eng_account (code, name, type, event_id) VALUES (?, ?, 'asset', ?) RETURNING id", plan.code, plan.name, eventId);
    await run(tx, "INSERT INTO eng_bank_account (account_id, event_id) VALUES (?, ?)", Number(acct!.id), eventId);
    return { eventId, accountId: Number(acct!.id), code: plan.code };
  });
}

// JOBS (jobs.ts, docs/decisions/jobs-and-scheduling.md): a job is made by one job.created event and the eng_job row it points at; the date, the person and cancelling are later events. Nothing is edited.
export async function createJob(env: Env, input: JobInput, ctx: Ctx): Promise<{ jobId: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const v = await planJob(tx, input);
    const eventId = await appendEvent(tx, "job.created", ctx, { partyId: v.partyId, description: v.description, ...(v.siteAddress !== undefined ? { siteAddress: v.siteAddress } : {}), ...(v.mapPin !== undefined ? { mapPin: v.mapPin } : {}), ...(v.reference !== undefined ? { reference: v.reference } : {}), ...(v.scheduledOn !== undefined ? { scheduledOn: v.scheduledOn } : {}), ...(v.endsOn !== undefined ? { endsOn: v.endsOn } : {}), ...(v.weekends ? { weekends: true } : {}), ...(v.assigneeId !== undefined ? { assigneeId: v.assigneeId } : {}) });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_job (party_id, event_id) VALUES (?, ?) RETURNING id", v.partyId, eventId);
    if (v.quotationId !== undefined) for (const documentId of await papersOfQuotation(tx, v.quotationId)) await linkToJob(tx, { jobId: Number(row!.id), documentId }, ctx);
    return { jobId: Number(row!.id), eventId };
  });
}
/** Where it is, as it now stands: its address and its exact spot (job-place.ts). */
export async function placeJob(env: Env, input: PlaceInput, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planPlace(tx, input); return { eventId: await appendEvent(tx, "job.placed", ctx, { ...p }) }; });
}
export async function scheduleJob(env: Env, input: ScheduleInput, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const p = await planSchedule(tx, input);
    // who does it, said in the same breath: one yes for both
    const who = p.assigneeId === undefined ? null : await appendEvent(tx, "job.assigned", ctx, { jobId: p.jobId, assigneeId: p.assigneeId, previousId: p.previousId ?? null }); if (p.sameDays && who !== null) return { eventId: who };
    return { eventId: await appendEvent(tx, "job.scheduled", ctx, { jobId: p.jobId, scheduledOn: p.scheduledOn, ...(p.endsOn ? { endsOn: p.endsOn } : {}), ...(p.weekends ? { weekends: true } : {}), previousOn: p.previousOn, ...(p.previousEnd ? { previousEnd: p.previousEnd } : {}) }) };
  });
}
export async function assignJob(env: Env, input: { jobId: number; assigneeId: number | null }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const p = await planAssign(tx, input);
    return { eventId: await appendEvent(tx, "job.assigned", ctx, { jobId: p.jobId, assigneeId: p.assigneeId, previousId: p.previousId }) };
  });
}
export async function cancelJob(env: Env, input: { jobId: number; reason: string }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const p = await planJobCancel(tx, input); for (const s of (await jobOrThrow(tx, p.jobId)).snags) if (s.open) await letGo(tx, s.id, todayHere(), "The job was cancelled", ctx);
    return { eventId: await appendEvent(tx, "job.cancelled", ctx, { jobId: p.jobId }, p.reason) };
  });
}

export async function completeJob(env: Env, input: CompleteInput, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planComplete(tx, input); await takeAssumed(tx, p.jobId, input.material, ctx); return { eventId: await appendEvent(tx, "job.completed", ctx, { jobId: p.jobId, ...(input.without?.length ? { without: input.without } : {}) }) }; });
}
export async function logJobTime(env: Env, input: TimeLogInput, ctx: Ctx): Promise<{ eventId: number; timeId: number }> {
  return inTransaction(env, async (tx) => { const p = await planTimeLog(tx, input); const eventId = await appendEvent(tx, "job.time_logged", ctx, { ...p }); return { eventId, timeId: eventId }; });
}
export async function voidJobTime(env: Env, input: { jobId: number; timeId: number }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planTimeVoid(tx, input); return { eventId: await appendEvent(tx, "job.time_voided", ctx, { jobId: p.jobId, timeId: p.timeId }) }; });
}
export async function raiseSnag(env: Env, input: SnagInput, ctx: Ctx): Promise<{ eventId: number; snagId: number }> {
  return inTransaction(env, async (tx) => {
    const p = await planSnagRaise(tx, input); await checkNeedsExist(tx, p.needs ?? []); const eventId = await appendEvent(tx, "job.snag_raised", ctx, { jobId: p.jobId, note: p.note, ...(p.needs ? { needs: p.needs } : {}) });
    if (p.needs) await keepWhatIsHere(tx, eventId, p.needs, todayHere(), ctx); return { eventId, snagId: eventId };
  });
}
export async function changeSnag(env: Env, input: SnagChange, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const p = await planSnagChange(tx, input); await checkNeedsExist(tx, p.needs ?? []); const eventId = await appendEvent(tx, "job.snag_changed", ctx, { ...p });
    if (p.needs) await keepWhatIsHere(tx, p.snagId, p.needs, todayHere(), ctx); return { eventId };
  });
}
/** Put right. What was here for it goes to the job by the same yes. */
export async function closeSnag(env: Env, input: SnagClose, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planSnagClose(tx, input), took = input.material ?? []; await checkTook(tx, p.snagId, took); await takeForSnag(tx, p.jobId, p.snagId, took, todayHere(), ctx); return { eventId: await appendEvent(tx, "job.snag_closed", ctx, { jobId: p.jobId, snagId: p.snagId, ...(took.length ? { material: took } : {}) }) }; });
}
export async function linkToJob(env: Env, input: { jobId: number; documentId: number }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const p = await planLink(tx, input);
    const eventId = await appendEvent(tx, "job.linked", ctx, { jobId: p.jobId, documentId: p.documentId, kind: p.kind });
    await tx.OFFICE_DB.prepare("INSERT INTO eng_job_link (job_id, document_id, event_id) VALUES (?, ?, ?)").bind(p.jobId, p.documentId, eventId).run();
    return { eventId };
  });
}

// The books lock (journal.ts): ONE date, a recorded fact. Moving it BACK is unlocking, which needs a reason; both directions are held and approved like everything else.
export async function setBooksLock(env: Env, input: { lockDate: string; reason?: string | null }, ctx: Ctx): Promise<{ eventId: number }> {
  const d = checkDate(input.lockDate, "lockDate"); if (!d.ok) throw new EngineError("invalid_input", d.reason);
  return inTransaction(env, async (tx) => {
    const now = await booksLockDate(tx);
    if (now !== null && d.value === now) throw new EngineError("invalid_state", `The books are already locked up to ${now}.`);
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (now !== null && d.value < now && reason.length < 5) throw new EngineError("invalid_input", `Unlocking (moving the lock back from ${now} to ${d.value}) needs a reason of at least 5 characters.`);
    return { eventId: await appendEvent(tx, "books_lock.set", ctx, { lockDate: d.value, ...(now !== null ? { previous: now } : {}) }, reason || null) };
  });
}

// A MANUAL JOURNAL (an accrual, a prepayment, depreciation, or the opening balances): one event, one balanced entry whose source is that event. Never edited: a mistake is reversed by a second journal event that turns it round.
export async function postJournal(env: Env, input: JournalInput, ctx: Ctx): Promise<{ eventId: number; entryId: number }> {
  return inTransaction(env, async (tx) => {
    await ensureChart(tx, ctx);
    const planned = await planJournal(tx, input);
    const eventId = await appendEvent(tx, "journal.posted", ctx, { date: input.date, kind: input.kind, reason: input.reason, lines: input.lines }, input.reason);
    const entry = await one<{ id: number }>(tx, "INSERT INTO eng_journal_entry (entry_date, source_kind, source_id, memo, event_id) VALUES (?, 'manual', ?, ?, ?) RETURNING id", input.date, eventId, input.kind === "opening" ? "Opening balances" : `Journal: ${input.reason}`.slice(0, 200), eventId);
    let no = 0;
    for (const l of planned) { no += 1; await run(tx, "INSERT INTO eng_journal_line (entry_id, line_no, account_id, debit_minor, credit_minor) VALUES (?, ?, ?, ?, ?)", Number(entry!.id), no, l.accountId, l.debitMinor, l.creditMinor); }
    return { eventId, entryId: Number(entry!.id) };
  });
}
// A BANK STATEMENT brought in: one event, one statement fact, and a line fact for each line not already imported (a line already there is skipped and counted). It writes nothing to the ledger.
export async function importStatement(env: Env, input: StatementInput, ctx: Ctx): Promise<{ eventId: number; statementId: number; added: number; skipped: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planStatement(tx, input);
    const eventId = await appendEvent(tx, "bank_statement.imported", ctx, { periodFrom: input.periodFrom, periodTo: input.periodTo, openingMinor: input.openingMinor, closingMinor: input.closingMinor, added: plan.fresh.length, skipped: plan.skipped, source: input.sourceName, ...(plan.storedAccountId !== null ? { bankAccountId: plan.storedAccountId } : {}) });
    const st = await one<{ id: number }>(tx, "INSERT INTO eng_bank_statement (period_from, period_to, opening_minor, closing_minor, file_total_minor, file_line_count, skipped_count, source_name, bank_account_id, event_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id", input.periodFrom, input.periodTo, input.openingMinor, input.closingMinor, plan.fileTotalMinor, input.lines.length, plan.skipped, input.sourceName, plan.storedAccountId, eventId);
    for (const l of plan.fresh) await run(tx, "INSERT INTO eng_bank_line (statement_id, line_no, line_date, description, amount_minor, balance_minor, fingerprint, event_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", Number(st!.id), l.lineNo, l.date, l.description, l.amountMinor, l.balanceMinor, l.fingerprint, eventId);
    return { eventId, statementId: Number(st!.id), added: plan.fresh.length, skipped: plan.skipped };
  });
}
// MATCHES a person approved between statement lines and entries on the bank account: one event, and a row for each entry matched. It writes nothing to the ledger.
export async function confirmMatches(env: Env, input: MatchInput, ctx: Ctx): Promise<{ eventId: number; matched: number }> {
  return inTransaction(env, async (tx) => {
    const planned = await planMatches(tx, input);
    const eventId = await appendEvent(tx, "bank_match.confirmed", ctx, { matches: planned });
    for (const m of planned) for (const j of m.journalLineIds) await run(tx, "INSERT INTO eng_bank_match (bank_line_id, journal_line_id, reverses_match_id, event_id) VALUES (?, ?, NULL, ?)", m.bankLineId, j, eventId);
    return { eventId, matched: planned.length };
  });
}
// Unmatching is a second fact for each row, pointing at the first; the history of the match stays.
export async function undoMatch(env: Env, input: { bankLineId: number; reason: string }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const rows = await planUnmatch(tx, input.bankLineId);
    const eventId = await appendEvent(tx, "bank_match.undone", ctx, { bankLineId: input.bankLineId }, input.reason);
    for (const r of rows) await run(tx, "INSERT INTO eng_bank_match (bank_line_id, journal_line_id, reverses_match_id, event_id) VALUES (?, ?, ?, ?)", r.bankLineId, r.journalLineId, r.id, eventId);
    return { eventId };
  });
}
// WHERE THE FINANCIAL YEAR ENDS: one event, no table (the latest event is the setting, like the books lock). Setting the month it already is would change nothing, so it is refused.
export async function setYearEnd(env: Env, input: { month: number; reason: string | null }, ctx: Ctx): Promise<{ eventId: number }> {
  if (!Number.isInteger(input.month) || input.month < 1 || input.month > 12) throw new EngineError("invalid_input", "month must be a whole number from 1 (January) to 12 (December)");
  return inTransaction(env, async (tx) => {
    const now = await yearEndMonth(tx);
    if ((await closedYears(tx)).length > 0) throw new EngineError("invalid_state", "A financial year is closed, so the year-end cannot move: reopen the closed years first.");
    if (now.month === input.month && !now.isDefault) throw new EngineError("invalid_state", "The financial year already ends in that month.");
    return { eventId: await appendEvent(tx, "year_end.set", ctx, { month: input.month, previous: now.month }, input.reason) };
  });
}
// CLOSING A YEAR: one event; the closing journal (if the year earned or cost anything); the books lock moved to the last day of the year. All or nothing.
export async function closeYear(env: Env, input: CloseInput, ctx: Ctx): Promise<{ eventId: number; profitMinor: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planClose(tx, input);
    const eventId = await appendEvent(tx, "year.closed", ctx, { start: plan.start, end: plan.end, profitMinor: plan.profitMinor, entryWritten: plan.lines.length > 0, lockBefore: plan.lockBefore }, input.reason);
    if (plan.lines.length > 0) {
      const entry = await one<{ id: number }>(tx, "INSERT INTO eng_journal_entry (entry_date, source_kind, source_id, memo, event_id) VALUES (?, 'manual', ?, ?, ?) RETURNING id", plan.end, eventId, `Year-end close ${plan.end}`, eventId);
      let no = 0;
      for (const l of plan.lines) { no += 1; await run(tx, "INSERT INTO eng_journal_line (entry_id, line_no, account_id, debit_minor, credit_minor) VALUES (?, ?, ?, ?, ?)", Number(entry!.id), no, l.accountId, l.debitMinor, l.creditMinor); }
    }
    if (plan.lockBefore === null || plan.lockBefore < plan.end) await appendEvent(tx, "books_lock.set", ctx, { lockDate: plan.end, ...(plan.lockBefore !== null ? { previous: plan.lockBefore } : {}) }, "year closed");
    return { eventId, profitMinor: plan.profitMinor };
  });
}
// REOPENING the latest closed year: the closing journal is turned round by a contra entry (nothing is deleted) and the lock moves back to the end of the year before it (or off, when none is closed).
export async function reopenYear(env: Env, input: ReopenInput, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planReopen(tx, input);
    const eventId = await appendEvent(tx, "year.reopened", ctx, { yearEnd: plan.end, closedEventId: plan.closedEventId }, input.reason);
    if (plan.originalEntryId !== null) {
      const entry = await one<{ id: number }>(tx, "INSERT INTO eng_journal_entry (entry_date, source_kind, source_id, memo, reverses_entry_id, event_id) VALUES (?, 'manual', ?, ?, ?, ?) RETURNING id", plan.end, plan.closedEventId, `Year-end close ${plan.end} reopened`, plan.originalEntryId, eventId);
      let no = 0;
      for (const l of plan.lines) { no += 1; await run(tx, "INSERT INTO eng_journal_line (entry_id, line_no, account_id, debit_minor, credit_minor) VALUES (?, ?, ?, ?, ?)", Number(entry!.id), no, l.accountId, l.debitMinor, l.creditMinor); }
    }
    const lock = await booksLockDate(tx);
    if (lock !== null && (plan.previousEnd === null || lock > plan.previousEnd)) await appendEvent(tx, "books_lock.set", ctx, { lockDate: plan.previousEnd, previous: lock }, `year ending ${plan.end} reopened: ${input.reason}`);
    return { eventId };
  });
}
export async function reverseJournal(env: Env, input: { journalEventId: number; date: string; reason: string }, ctx: Ctx): Promise<{ eventId: number }> {
  const d = checkDate(input.date, "date"); if (!d.ok) throw new EngineError("invalid_input", d.reason);
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reason.length < 5) throw new EngineError("invalid_input", "Reversing a journal needs a reason of at least 5 characters.");
  return inTransaction(env, async (tx) => {
    const plan = await planJournalReversal(tx, { journalEventId: input.journalEventId, date: d.value });
    const eventId = await appendEvent(tx, "journal.reversed", ctx, { journalEventId: input.journalEventId, date: d.value, reason }, reason);
    const entry = await one<{ id: number }>(tx, "INSERT INTO eng_journal_entry (entry_date, source_kind, source_id, memo, reverses_entry_id, event_id) VALUES (?, 'manual', ?, 'Reversal', ?, ?) RETURNING id", d.value, input.journalEventId, plan.originalId, eventId);
    let no = 0;
    for (const l of plan.lines) { no += 1; await run(tx, "INSERT INTO eng_journal_line (entry_id, line_no, account_id, debit_minor, credit_minor) VALUES (?, ?, ?, ?, ?)", Number(entry!.id), no, l.accountId, l.debitMinor, l.creditMinor); }
    return { eventId };
  });
}

// ---- parties -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export async function recordParty(env: Env, input: { kind: string; name: string; roles?: string[]; contact?: Record<string, string> }, ctx: Ctx): Promise<{ id: number; eventId: number }> {
  const kind = oneOf(input.kind, ["person", "organisation"] as const, "kind");
  const name = text(input.name, "name");
  const roles = (input.roles ?? []).map((r) => text(r, "role"));
  let contact: Record<string, string | null> | undefined;
  if (input.contact !== undefined) { const c = checkContact(input.contact, false); if (!c.ok) throw new EngineError("invalid_input", c.reason); contact = c.value; }
  return inTransaction(env, async (tx) => {
    const eventId = await appendEvent(tx, "party.created", ctx, { kind, name, roles, ...(contact && Object.keys(contact).length ? { contact } : {}) });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_party (kind, name, event_id) VALUES (?, ?, ?) RETURNING id", kind, name, eventId);
    for (const role of roles) await run(tx, "INSERT INTO eng_party_role (party_id, role, event_id) VALUES (?, ?, ?)", row!.id, role, eventId);
    return { id: Number(row!.id), eventId };
  });
}

/** The customer of a quote said in one sentence: added, or taken from the books (and then also a customer). Runs in the quote's own transaction, so there is never one without the other. */
export async function customerForQuote(env: Env, w: NewCustomer, ctx: Ctx): Promise<number> {
  const contact = { ...(w.phone ? { phone: w.phone } : {}), ...(w.email ? { email: w.email } : {}) }, there = partyOf(w.on), p = there === null ? null : await partyProfile(env, there);
  if (p === null) return (await recordParty(env, { kind: kindOfName(w.name), name: w.name, roles: ["customer"], ...(Object.keys(contact).length ? { contact } : {}) }, ctx)).id;
  const missing = Object.fromEntries(Object.entries(contact).filter(([k]) => !(p.contact as Record<string, string>)[k])), addRoles = p.roles.includes("customer") ? [] : ["customer"];
  if (addRoles.length || Object.keys(missing).length) await reviseParty(env, { partyId: p.id, ...(addRoles.length ? { addRoles } : {}), ...(Object.keys(missing).length ? { contact: missing } : {}) }, ctx);
  return p.id;
}

// An EDIT to a party is a NEW FACT, never an update: the party's rows stay as they were created, and a party.revised event carries only what changed. What the party is now is derived from both (parties.ts).
export async function reviseParty(env: Env, input: { partyId: number; name?: string; addRoles?: string[]; removeRoles?: string[]; contact?: Record<string, string | null> }, ctx: Ctx): Promise<{ eventId: number }> {
  const partyId = id(input.partyId, "party");
  const change: { name?: string; addRoles?: string[]; removeRoles?: string[]; contact?: Record<string, string | null> } = {};
  if (input.name !== undefined) { const n = checkName(input.name); if (!n.ok) throw new EngineError("invalid_input", n.reason); change.name = n.value; }
  if (input.addRoles !== undefined) { const r = checkRoles(input.addRoles, "addRoles", 1); if (!r.ok) throw new EngineError("invalid_input", r.reason); change.addRoles = r.value; }
  if (input.removeRoles !== undefined) { const r = checkRoles(input.removeRoles, "removeRoles", 1); if (!r.ok) throw new EngineError("invalid_input", r.reason); change.removeRoles = r.value; }
  if (input.contact !== undefined) { const c = checkContact(input.contact, true); if (!c.ok) throw new EngineError("invalid_input", c.reason); change.contact = c.value; }
  return inTransaction(env, async (tx) => {
    await requireParty(tx, partyId);
    const now = await partyProfile(tx, partyId);
    const plan = applyRevision(now!, change);
    if (!plan.ok) throw new EngineError(plan.code, plan.reason);
    const eventId = await appendEvent(tx, "party.revised", ctx, { partyId, ...change });
    return { eventId };
  });
}

// ---- documents ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface DocumentLineInput { description: string; quantityMilli: number; unit?: string | null; unitPriceMinor: number; taxBp: number }
export interface DocumentInput { kind: string; direction: string; partyId: number; currency: string; reference?: string | null; issuedOn: string; terms?: Record<string, unknown>; lines: DocumentLineInput[] }

export async function recordDocument(env: Env, input: DocumentInput, ctx: Ctx): Promise<{ id: number; number: number; eventId: number; totals: Totals }> {
  const kind = text(input.kind, "kind");
  const direction = oneOf(input.direction, ["sell", "buy"] as const, "direction");
  const partyId = id(input.partyId, "party");
  const currency = currencyCode(input.currency);
  const issuedOn = date(input.issuedOn, "issue date");
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new EngineError("invalid_input", "a document needs at least one line");
  const lines = input.lines.map((l) => ({
    description: text(l.description, "line description"),
    quantityMilli: wholeNumber(l.quantityMilli, "quantity", 1),
    unit: l.unit ?? null,
    unitPriceMinor: wholeNumber(l.unitPriceMinor, "unit price", 0),
    taxBp: wholeNumber(l.taxBp, "tax rate", 0, 10000),
  }));
  const totals = sumTotals(lines);   // refuses what cannot be held exactly, before anything is written
  return inTransaction(env, async (tx) => {
    await requireParty(tx, partyId);
    const posting = await documentPosting(tx, kind, direction, currency);   // the ledger (journal.ts): a sale or a credit note posts its balanced entry in this same transaction
    if (posting) await ensureChart(tx, ctx);
    const eventId = await appendEvent(tx, "document.issued", ctx, { kind, direction, partyId, currency, issuedOn, reference: input.reference ?? null, lines, totals });
    const doc = await one<{ id: number }>(tx, "INSERT INTO eng_document (kind, direction, party_id, currency, reference, issued_on, terms_json, event_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
      kind, direction, partyId, currency, input.reference ?? null, issuedOn, JSON.stringify(input.terms ?? {}), eventId);
    let no = 0;
    for (const l of lines) {
      no += 1;
      await run(tx, "INSERT INTO eng_document_line (document_id, line_no, description, quantity_milli, unit, unit_price_minor, tax_bp) VALUES (?, ?, ?, ?, ?, ?, ?)", doc!.id, no, l.description, l.quantityMilli, l.unit, l.unitPriceMinor, l.taxBp);
    }
    const next = await one<{ n: number }>(tx, "SELECT COALESCE(MAX(number), 0) + 1 AS n FROM eng_document_number WHERE kind = ?", kind);
    await run(tx, "INSERT INTO eng_document_number (kind, number, document_id) VALUES (?, ?, ?)", kind, Number(next!.n), doc!.id);
    if (posting === "sale" || posting === "credit") await writeEntry(tx, { date: issuedOn, sourceKind: "document", sourceId: Number(doc!.id), memo: posting === "sale" ? "Sale" : "Credit note", eventId, lines: documentLines(posting, totals) });
    if (posting === "expense" || posting === "bill") {   // a purchase: the category and the VAT facts travel in the document's terms (recordExpense and recordSupplierInvoice both put them there); anything older falls into "other"
      const t = (input.terms ?? {}) as Record<string, unknown>;
      const category = typeof t.category === "string" && (await accountForRole(tx, `expense:${t.category}`)) ? t.category : "other";
      const tax = await inputTaxWith(tx, Number(doc!.id), { supplierId: partyId, taxInvoiceHeld: t.taxInvoiceHeld === true, category, claimDate: issuedOn, capital: t.capital === true });
      const grni = posting === "bill" && typeof t.orderId === "number" ? Math.min(await grniAvailable(tx, t.orderId), totals.netMinor) : 0;
      await writeEntry(tx, { date: issuedOn, sourceKind: "document", sourceId: Number(doc!.id), memo: posting === "expense" ? "Expense" : "Supplier bill", eventId, lines: purchaseLines(category, totals, tax.claimable, grni) });
    }
    return { id: Number(doc!.id), number: Number(next!.n), eventId, totals };
  });
}

// A REVISION of a quotation is a NEW document (its own number) plus a quotation.revised event saying which one it replaces; the old document is never touched. Customer, currency and direction stay as they were.
/** Whether a change touches what stands beside the lines: the second option or the photos. */
export async function offerChanged(env: Env, input: { quotationId: number; other?: OtherOption | null; photos?: QuotePhoto[] }): Promise<boolean> {
  if (input.other === undefined && input.photos === undefined) return false;
  const was = await offerOf(env, input.quotationId), say = (v: unknown) => JSON.stringify(v ?? null);
  return (input.other !== undefined && say(input.other) !== say(was.other)) || (input.photos !== undefined && say(input.photos) !== say(was.photos));
}
export async function reviseQuotation(env: Env, input: { quotationId: number; lines?: DocumentLineInput[]; lineItems?: OrderLineItem[]; made?: Made[]; photos?: QuotePhoto[]; other?: OtherOption | null; validUntil?: string | null; reference?: string | null; issuedOn?: string; depositPercent?: number }, ctx: Ctx): Promise<{ documentId: number; number: number; eventId: number; totals: Totals }> {
  const quotationId = id(input.quotationId, "quotation");
  return inTransaction(env, async (tx) => {
    const naming = (x: Array<{ lineNo: number; itemId: number }>) => JSON.stringify([...x].sort((a, b) => a.lineNo - b.lineNo).map((e) => [e.lineNo, e.itemId]));
    const namingChanged = (await offerChanged(tx, { quotationId, other: input.other, photos: input.photos })) || input.lines !== undefined && input.lineItems !== undefined && naming(input.lineItems) !== naming(await quotationLineItems(tx, quotationId));
    const plan = await planQuotationRevision(tx, { ...input, quotationId, namingChanged });
    // item naming: new lines carry only what the revision says they name (the old line numbers may not mean the same lines now); lines left alone carry the old naming forward
    const lineItems: OrderLineItem[] = input.lines !== undefined ? (input.lineItems ?? []) : await quotationLineItems(tx, quotationId);
    if (input.lineItems && input.lines) await planLineItems(tx, input.lineItems, input.lines.map((l) => ({ unit: l.unit ?? null })));
    const made = input.made ?? await madeCarried(tx, quotationId, plan.lines), was = await offerOf(tx, quotationId);
    const other = input.other === undefined ? was.other : input.other, photos = input.photos ?? was.photos;   // what a change does not speak of stays
    const doc = await recordDocument(tx, { kind: "quotation", direction: plan.direction, partyId: plan.old.partyId, currency: plan.old.currency, reference: plan.reference, issuedOn: plan.issuedOn, terms: { ...(plan.validUntil ? { validUntil: plan.validUntil } : {}), ...(plan.depositPercent !== null ? { depositPercent: plan.depositPercent } : {}), ...(lineItems.length ? { lineItems } : {}), ...(made.length ? { made } : {}), ...(photos.length ? { photos } : {}), ...(other ? { other } : {}) }, lines: plan.lines }, ctx);
    const eventId = await appendEvent(tx, "quotation.revised", ctx, { documentId: doc.id, supersedes: quotationId });
    return { documentId: doc.id, number: doc.number, eventId, totals: doc.totals };
  });
}

// ACCEPTANCE is an event about the current revision: no fact row, nothing edited. What state a quotation is in is derived (quotations.ts).
// Of two options, the second becomes the quotation in the same step: a revision with its lines, and that revision accepted. The one not taken stays on the document it replaced.
export async function acceptQuotation(env: Env, input: { quotationId: number; option?: 1 | 2 }, ctx: Ctx): Promise<{ documentId: number; eventId: number }> {
  const quotationId = id(input.quotationId, "quotation");
  return inTransaction(env, async (tx) => {
    await planQuotationAcceptance(tx, quotationId);
    let documentId = quotationId;
    if (input.option === 2) { const o = await takenOption(tx, quotationId); documentId = (await reviseQuotation(tx, { quotationId, lines: o.lines, lineItems: o.lineItems ?? [], made: o.made ?? [], photos: o.photos ?? [], other: null }, ctx)).documentId; }
    return { documentId, eventId: await appendEvent(tx, "quotation.accepted", ctx, { documentId }) };
  });
}

/** The customer's own choice, from the page behind their link (quote-page.ts): recorded as what they said, beside the acceptance that waits for a person ([actionId]). It changes nothing about the quotation. */
export async function noteChosen(env: Env, input: { documentId: number; shareId: string; option: 1 | 2; actionId: number | null }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => ({ eventId: await appendEvent(tx, "quotation.chosen", ctx, { ...input }) }));
}

/** The customer's word, from the page behind the invoice's link, that it is paid (pay-door.ts). It moves no money: the payment itself waits for a person. */
export async function notePaidSaid(env: Env, input: { documentId: number; shareId: string; amountMinor: number; photoId: number | null; actionId: number }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => ({ eventId: await appendEvent(tx, "invoice.paid_said", ctx, { ...input }) }));
}

// Photos to show with a quote (quote-photos.ts): said directly by a person, like a page added to a paper; they change no figure.
export async function setPhoto(env: Env, act: PhotoAct, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    if (act.do !== "remove" && act.photoId !== null && (await showFile(tx, act.photoId)) === null) throw new EngineError("not_found", "There is no such photo.");
    if (act.do !== "remove" && act.itemId !== null && !(await itemProfile(tx, act.itemId))) throw new EngineError("not_found", "There is no such product.");
    if (act.do === "sample") return { eventId: await appendEvent(tx, "item.photo_set", ctx, { itemId: act.itemId, photoId: act.photoId }) };
    if (act.do === "work") return { eventId: await appendEvent(tx, "work.photo_added", ctx, { photoId: act.photoId, caption: act.caption, itemId: act.itemId, mayShow: true }) };
    if (!(await workPhotos(tx)).some((w) => w.photoId === act.photoId)) throw new EngineError("not_found", "There is no such photo.");
    return { eventId: await appendEvent(tx, "work.photo_removed", ctx, { photoId: act.photoId }) };
  });
}

// A CREDIT NOTE credits an invoice (credits.ts has the rules). It records four facts in ONE transaction: the credit_note document, a non-cash "in" movement (method "credit") for its total, an allocation of the part that is
// still owed on the invoice (the rest stays UNAPPLIED on the customer; nothing is refunded here), and a credit_note.issued event that ties them to the invoice. The invoice itself is never touched.
export async function issueCreditNote(env: Env, input: { invoiceId: number; reason: string; issuedOn: string; lines: CreditLineInput[] }, ctx: Ctx): Promise<{ documentId: number; number: number; movementId: number; appliedMinor: number; unappliedMinor: number; eventId: number; totals: Totals }> {
  const invoiceId = id(input.invoiceId, "invoice");
  return inTransaction(env, async (tx) => {
    const plan = await planCreditNote(tx, { ...input, invoiceId });
    const doc = await recordDocument(tx, { kind: "credit_note", direction: "sell", partyId: plan.partyId, currency: plan.currency, reference: plan.invoiceNumber !== null ? `Credit for invoice #${plan.invoiceNumber}` : "Credit note", issuedOn: plan.issuedOn, terms: { creditsDocumentId: invoiceId, reason: plan.reason }, lines: plan.docLines }, ctx);
    const pay = await recordPayment(tx, { direction: "in", partyId: plan.partyId, amountMinor: doc.totals.grossMinor, currency: plan.currency, occurredOn: plan.issuedOn, method: "credit", allocations: plan.appliedMinor > 0 ? [{ documentId: invoiceId, amountMinor: plan.appliedMinor }] : [] }, ctx);
    const eventId = await appendEvent(tx, "credit_note.issued", ctx, { documentId: doc.id, invoiceId, movementId: pay.movementId, appliedMinor: plan.appliedMinor, unappliedMinor: plan.unappliedMinor, reason: plan.reason, lines: plan.eventLines }, plan.reason);
    return { documentId: doc.id, number: doc.number, movementId: pay.movementId, appliedMinor: plan.appliedMinor, unappliedMinor: plan.unappliedMinor, eventId, totals: doc.totals };
  });
}

/** The business card (card.ts): its own words as one event, and what it shares with the invoices (phone, colour) as a change of the brand, both or neither. */
export async function setCard(env: Env, input: Record<string, unknown>, ctx: Ctx): Promise<{ eventId: number }> {
  const c = checkCardInput(input); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  return inTransaction(env, async (tx) => {
    const p = await planCard(tx, c.value);
    if (!p.ok) throw new EngineError("invalid_state", p.reason);
    const brand = p.brand ? await appendEvent(tx, "business.brand_set", ctx, p.brand) : 0, card = p.card ? await appendEvent(tx, "business.card_set", ctx, p.card) : 0;
    return { eventId: card || brand };
  });
}

// The business's own particulars and its tax lock are EVENTS, never edited rows (business.ts derives the current profile and lock from them). The lock only moves FORWARD.
export async function setBrand(env: Env, change: BrandChange, ctx: Ctx): Promise<{ eventId: number }> {
  const c = checkBrandChange(change); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  return inTransaction(env, async (tx) => {
    const a = applyBrand(await currentBrand(tx), c.value);
    if (!a.ok) throw new EngineError("invalid_state", a.reason);
    return { eventId: await appendEvent(tx, "business.brand_set", ctx, c.value) };
  });
}
// ---- links sent to customers (shares.ts has the rules and the reads; THIS writes). Making and stopping a link are the business's own acts; an open is the customer's, recorded with no actor.
export async function createShare(env: Env, input: { documentId: number; shareId: string; expiresAt: string }, ctx: Ctx): Promise<{ eventId: number }> {
  const documentId = id(input.documentId, "documentId");
  if (typeof input.shareId !== "string" || !/^[0-9a-f]{16}$/.test(input.shareId)) throw new EngineError("invalid_input", "shareId must be 16 hexadecimal characters");
  if (typeof input.expiresAt !== "string" || Number.isNaN(Date.parse(input.expiresAt))) throw new EngineError("invalid_input", "expiresAt must be a date and time");
  const doc = await one<{ kind: string }>(env, "SELECT kind FROM eng_document WHERE id = ?", documentId);
  if (!doc) throw new EngineError("not_found", "There is no such document.");
  if (!SHAREABLE_KINDS.includes(doc.kind)) throw new EngineError("invalid_state", "That kind of document is the business's own paperwork and is not sent to customers.");
  return inTransaction(env, async (tx) => {
    if (await shareFor(tx, input.shareId, documentId)) throw new EngineError("invalid_state", "That link already exists.");
    return { eventId: await appendEvent(tx, "document.shared", ctx, { documentId, shareId: input.shareId, expiresAt: input.expiresAt }) };
  });
}
export async function revokeShare(env: Env, input: { documentId: number; shareId: string; reason?: string | null }, ctx: Ctx): Promise<{ eventId: number }> {
  const documentId = id(input.documentId, "documentId");
  return inTransaction(env, async (tx) => {
    const s = await shareFor(tx, String(input.shareId), documentId);
    if (!s) throw new EngineError("not_found", "There is no such link.");
    if (s.status === "revoked") throw new EngineError("invalid_state", "That link is already stopped.");
    const reason = typeof input.reason === "string" && input.reason.trim() ? input.reason.trim().slice(0, 200) : null;
    return { eventId: await appendEvent(tx, "document.share_revoked", ctx, { documentId, shareId: s.shareId }, reason) };
  });
}
/** Records that the person opened a link, unless that should not count (a robot, too soon after the last recorded open, or past the cap). Returns whether it was recorded. */
export async function noteShareOpened(env: Env, input: { documentId: number; shareId: string; userAgent: string | null }, ctx: Ctx): Promise<boolean> {
  return inTransaction(env, async (tx) => {
    const s = await shareFor(tx, input.shareId, input.documentId);
    if (!s || !shouldRecordOpen(s, input.userAgent)) return false;
    await appendEvent(tx, "document.share_opened", ctx, { documentId: input.documentId, shareId: s.shareId });
    return true;
  });
}
export async function setBusinessProfile(env: Env, change: ProfileChange, ctx: Ctx): Promise<{ eventId: number }> {
  const c = checkProfileChange(change); if (!c.ok) throw new EngineError("invalid_input", c.reason);
  return inTransaction(env, async (tx) => {
    const a = applyProfile(await businessProfile(tx), c.value);
    if (!a.ok) throw new EngineError("invalid_state", a.reason);
    return { eventId: await appendEvent(tx, "business.profile_set", ctx, c.value) };
  });
}
export async function setTaxLock(env: Env, input: { lockDate: string }, ctx: Ctx): Promise<{ eventId: number }> {
  const d = checkDate(input.lockDate, "lockDate"); if (!d.ok) throw new EngineError("invalid_input", d.reason);
  return inTransaction(env, async (tx) => {
    const now = await taxLockDate(tx);
    if (now !== null && d.value <= now) throw new EngineError("invalid_state", `The tax lock is already at ${now}; it can only move forward.`);
    return { eventId: await appendEvent(tx, "tax_lock.set", ctx, { lockDate: d.value }) };
  });
}

// APPLY a leftover credit to another invoice of the same customer: ONE allocation of the credit note's movement to the invoice, plus a credit.allocated event. No new money, no new document. It carries its own date and is not
// blocked by the tax lock (it changes no VAT). credits.ts has the rules.
export async function applyCredit(env: Env, input: { creditNoteId: number; invoiceId: number; amountMinor: number; appliedOn: string }, ctx: Ctx): Promise<{ allocationId: number; eventId: number }> {
  const creditNoteId = id(input.creditNoteId, "credit note"), invoiceId = id(input.invoiceId, "invoice");
  return inTransaction(env, async (tx) => {
    const plan = await planCreditApplication(tx, { ...input, creditNoteId, invoiceId });
    const al = await insertAllocation(tx, { movementId: plan.movementId, documentId: invoiceId, amountMinor: plan.amountMinor }, ctx);
    const eventId = await appendEvent(tx, "credit.allocated", ctx, { creditNoteId, movementId: plan.movementId, invoiceId, allocationId: al.id, amountMinor: plan.amountMinor, appliedOn: plan.appliedOn });
    return { allocationId: al.id, eventId };
  });
}

// REFUND a leftover credit: a separate money-OUT movement to the customer (nothing is allocated) plus a credit.refunded event naming the credit's movement, so the credit left (credits.ts) and the customer's account fall by it.
export async function refundCredit(env: Env, input: { creditNoteId: number; amountMinor: number; refundedOn: string; method: string; bankAccountId?: number }, ctx: Ctx): Promise<{ movementId: number; eventId: number }> {
  const creditNoteId = id(input.creditNoteId, "credit note");
  return inTransaction(env, async (tx) => {
    const plan = await planRefund(tx, { ...input, creditNoteId });
    const bankAccountId = await checkedBankAccount(tx, input.bankAccountId, plan.method);
    const posts = await refundPosts(tx, plan.currency);
    if (posts) await ensureChart(tx, ctx);
    const mv = await insertMovement(tx, { direction: "out", partyId: plan.partyId, amountMinor: plan.amountMinor, currency: plan.currency, occurredOn: plan.refundedOn, method: plan.method, bankAccountId }, ctx, true);
    if (posts) await writeEntry(tx, { date: plan.refundedOn, sourceKind: "movement", sourceId: mv.id, memo: "Refund to customer", eventId: mv.eventId, lines: refundLines(plan.method, plan.amountMinor, bankAccountId) });
    const eventId = await appendEvent(tx, "credit.refunded", ctx, { creditNoteId, movementId: plan.movementId, refundMovementId: mv.id, amountMinor: plan.amountMinor, refundedOn: plan.refundedOn, method: plan.method });
    return { movementId: mv.id, eventId };
  });
}

// VOID a credit note: reverse its movement (which reverses its allocation) and then the document itself, and record a credit_note.voided event. Refused once any of its credit has been applied elsewhere or refunded, and once it
// falls in a locked tax period. Nothing is deleted: the reversals are new facts, and a voided credit note simply stops being effective.
export async function voidCreditNote(env: Env, input: { creditNoteId: number; reason: string; voidedOn: string }, ctx: Ctx): Promise<{ eventId: number; reversalIds: number[] }> {
  const creditNoteId = id(input.creditNoteId, "credit note");
  return inTransaction(env, async (tx) => {
    const plan = await planVoid(tx, { ...input, creditNoteId });
    const m = await reverse(tx, { movementId: plan.movementId, reason: plan.reason }, ctx);
    const d = await reverse(tx, { documentId: creditNoteId, reason: plan.reason }, ctx);
    const eventId = await appendEvent(tx, "credit_note.voided", ctx, { documentId: creditNoteId, invoiceId: plan.invoiceId, reason: plan.reason, voidedOn: plan.voidedOn }, plan.reason);
    return { eventId, reversalIds: [m.id, d.id] };
  });
}

// A DEBIT NOTE increases an invoice already issued: a document of kind debit_note (owed by the customer like an invoice) whose lines inherit the tax rate of the invoice line they add to, and a debit_note.issued event.
export async function issueDebitNote(env: Env, input: { invoiceId: number; reason: string; issuedOn: string; lines: CreditLineInput[] }, ctx: Ctx): Promise<{ documentId: number; number: number; eventId: number; totals: Totals }> {
  const invoiceId = id(input.invoiceId, "invoice");
  return inTransaction(env, async (tx) => {
    const plan = await planDebitNote(tx, { ...input, invoiceId });
    const doc = await recordDocument(tx, { kind: "debit_note", direction: "sell", partyId: plan.partyId, currency: plan.currency, reference: plan.invoiceNumber !== null ? `Debit for invoice #${plan.invoiceNumber}` : "Debit note", issuedOn: plan.issuedOn, terms: { debitsDocumentId: invoiceId, reason: plan.reason }, lines: plan.docLines }, ctx);
    const eventId = await appendEvent(tx, "debit_note.issued", ctx, { documentId: doc.id, invoiceId, reason: plan.reason, lines: plan.eventLines }, plan.reason);
    return { documentId: doc.id, number: doc.number, eventId, totals: doc.totals };
  });
}

// UNDO is a new fact, never an edit: removing an allocation or voiding a refund records a reversal, and every derived figure (the credit left, the credit owed back, whether a credit note can be voided) honours it. Neither changes VAT,
// so neither is blocked by the tax lock.
export async function removeAllocation(env: Env, input: { allocationId: number; reason: string }, ctx: Ctx): Promise<{ reversalId: number }> {
  const allocationId = id(input.allocationId, "allocation");
  const reason = checkReason(input.reason, "removal"); if (!reason.ok) throw new EngineError("invalid_input", reason.reason);
  return inTransaction(env, async (tx) => ({ reversalId: (await reverse(tx, { allocationId, reason: reason.value }, ctx)).id }));
}
export async function voidRefund(env: Env, input: { movementId: number; reason: string }, ctx: Ctx): Promise<{ reversalId: number }> {
  const movementId = id(input.movementId, "refund");
  const reason = checkReason(input.reason, "void"); if (!reason.ok) throw new EngineError("invalid_input", reason.reason);
  return inTransaction(env, async (tx) => { await refundMovementOrThrow(tx, movementId); return { reversalId: (await reverse(tx, { movementId, reason: reason.value }, ctx)).id }; });
}
// An unapplied OVERPAYMENT is allocated to another invoice of the same customer, or refunded, exactly as a credit is (credits.ts).
export async function allocatePayment(env: Env, input: { paymentId: number; invoiceId: number; amountMinor: number; allocatedOn: string }, ctx: Ctx): Promise<{ allocationId: number; eventId: number }> {
  const paymentId = id(input.paymentId, "payment"), invoiceId = id(input.invoiceId, "invoice");
  return inTransaction(env, async (tx) => {
    const plan = await planPaymentAllocation(tx, { ...input, paymentId, invoiceId });
    const al = await insertAllocation(tx, { movementId: paymentId, documentId: invoiceId, amountMinor: plan.amountMinor }, ctx);
    const eventId = await appendEvent(tx, "overpayment.allocated", ctx, { movementId: paymentId, invoiceId, allocationId: al.id, amountMinor: plan.amountMinor, allocatedOn: plan.allocatedOn });
    return { allocationId: al.id, eventId };
  });
}
export async function refundPayment(env: Env, input: { paymentId: number; amountMinor: number; refundedOn: string; method: string; bankAccountId?: number }, ctx: Ctx): Promise<{ movementId: number; eventId: number }> {
  const paymentId = id(input.paymentId, "payment");
  return inTransaction(env, async (tx) => {
    const plan = await planPaymentRefund(tx, { ...input, paymentId });
    const bankAccountId = await checkedBankAccount(tx, input.bankAccountId, plan.method);
    const posts = await refundPosts(tx, plan.currency);
    if (posts) await ensureChart(tx, ctx);
    const mv = await insertMovement(tx, { direction: "out", partyId: plan.partyId, amountMinor: plan.amountMinor, currency: plan.currency, occurredOn: plan.refundedOn, method: plan.method, bankAccountId }, ctx, true);
    if (posts) await writeEntry(tx, { date: plan.refundedOn, sourceKind: "movement", sourceId: mv.id, memo: "Refund to customer", eventId: mv.eventId, lines: refundLines(plan.method, plan.amountMinor, bankAccountId) });
    const eventId = await appendEvent(tx, "overpayment.refunded", ctx, { movementId: paymentId, refundMovementId: mv.id, amountMinor: plan.amountMinor, refundedOn: plan.refundedOn, method: plan.method });
    return { movementId: mv.id, eventId };
  });
}

// An EXPENSE is a paid purchase: ONE expense document (direction buy, from a supplier) and the money-out movement that paid it, tied by an expense.recorded event. No payable and no allocation. The VAT claim date is fixed
// here (the invoice date, or the first open day after the tax lock). expenses.ts has the rules and derives the input tax.
export async function recordExpense(env: Env, input: ExpenseInput, ctx: Ctx): Promise<{ documentId: number; number: number; movementId: number; eventId: number; totals: Totals; claimDate: string }> {
  return inTransaction(env, async (tx) => {
    const plan = await planExpense(tx, input);
    const doc = await recordDocument(tx, { kind: "expense", direction: "buy", partyId: input.supplierId, currency: input.currency, reference: input.supplierInvoiceNumber ?? null, issuedOn: input.incurredOn, terms: { category: input.category, taxInvoiceHeld: input.taxInvoiceHeld, capital: input.capital === true, amountsIncludeTax: input.amountsIncludeTax, ...(input.receiptRef ? { receiptRef: input.receiptRef } : {}) }, lines: plan.docLines }, ctx);
    const mv = await insertMovement(tx, { direction: "out", partyId: input.supplierId, amountMinor: input.amountPaidMinor, currency: input.currency, occurredOn: plan.paidOn, method: input.method, bankAccountId: input.bankAccountId ?? null }, ctx);
    const eventId = await appendEvent(tx, "expense.recorded", ctx, { documentId: doc.id, movementId: mv.id, supplierId: input.supplierId, category: input.category, amountPaidMinor: input.amountPaidMinor, paidOn: plan.paidOn, method: input.method, incurredOn: input.incurredOn, claimDate: plan.claimDate, taxInvoiceHeld: input.taxInvoiceHeld, supplierInvoiceNumber: input.supplierInvoiceNumber ?? null, receiptRef: input.receiptRef ?? null, capital: input.capital === true });
    return { documentId: doc.id, number: doc.number, movementId: mv.id, eventId, totals: doc.totals, claimDate: plan.claimDate };
  });
}
// VOID an expense: reverse the money-out movement and then the document, and record expense.voided. Nothing is deleted. Refused if its claimed input tax is in a locked tax period.
export async function voidExpense(env: Env, input: { expenseId: number; reason: string; voidedOn: string }, ctx: Ctx): Promise<{ eventId: number; reversalIds: number[] }> {
  const expenseId = id(input.expenseId, "expense");
  return inTransaction(env, async (tx) => {
    const plan = await planExpenseVoid(tx, { ...input, expenseId });
    const m = await reverse(tx, { movementId: plan.movementId, reason: plan.reason }, ctx);
    const d = await reverse(tx, { documentId: expenseId, reason: plan.reason }, ctx);
    const eventId = await appendEvent(tx, "expense.voided", ctx, { documentId: expenseId, movementId: plan.movementId, reason: plan.reason, voidedOn: plan.voidedOn }, plan.reason);
    return { eventId, reversalIds: [m.id, d.id] };
  });
}

// A PURCHASE ORDER is a document of kind purchase_order (a commitment: no payable, not a tax document, no money); a GOODS RECEIPT is a document of kind goods_receipt tied to ONE order by a goods.received event; a CANCELLATION of the
// remainder is a purchase_order.cancelled event. Nothing is edited: what state an order is in is derived (purchasing.ts). The receipt takes the order's own price and tax rate for each line, never a new one.
export async function recordPurchaseOrder(env: Env, input: { supplierId: number; orderedOn: string; currency: string; expectedOn?: string; reference?: string | null; lines: DocumentLineInput[]; lineItems?: OrderLineItem[]; /** The accepted quotation it is for (quote-order.ts): what arrives on it is kept for that one. */ forQuotation?: number; /** Or line by line (stock-order.ts). */ forLines?: Array<{ lineNo: number; quotationId?: number; invoiceId?: number; snagId?: number; jobId?: number }> }, ctx: Ctx): Promise<{ documentId: number; number: number; eventId: number; totals: Totals }> {
  const supplierId = id(input.supplierId, "supplier");
  return inTransaction(env, async (tx) => {
    await planOrder(tx, { supplierId, orderedOn: input.orderedOn, expectedOn: input.expectedOn });
    if (input.lineItems) await planLineItems(tx, input.lineItems, input.lines.map((l) => ({ unit: l.unit ?? null })));
    const doc = await recordDocument(tx, { kind: "purchase_order", direction: "buy", partyId: supplierId, currency: input.currency, reference: input.reference ?? null, issuedOn: input.orderedOn, terms: { ...(input.expectedOn ? { expectedOn: input.expectedOn } : {}), ...(input.lineItems ? { lineItems: input.lineItems } : {}), ...(input.forQuotation !== undefined ? { forQuotation: input.forQuotation } : {}), ...(input.forLines?.length ? { forLines: input.forLines } : {}) }, lines: input.lines }, ctx);
    return { documentId: doc.id, number: doc.number, eventId: doc.eventId, totals: doc.totals };
  });
}
export async function receiveGoods(env: Env, input: { orderId: number; receivedOn: string; lines: ReceiptLineInput[]; deliveryNote?: string | null; note?: string | null }, ctx: Ctx): Promise<{ documentId: number; number: number; eventId: number }> {
  const orderId = id(input.orderId, "order");
  return inTransaction(env, async (tx) => {
    const plan = await planReceipt(tx, { ...input, orderId });
    const doc = await recordDocument(tx, { kind: "goods_receipt", direction: "buy", partyId: plan.partyId, currency: plan.currency, reference: input.deliveryNote ?? null, issuedOn: plan.receivedOn, terms: { orderId, ...(input.note ? { note: input.note } : {}) }, lines: plan.docLines }, ctx);
    const eventId = await appendEvent(tx, "goods.received", ctx, { documentId: doc.id, orderId, receivedOn: plan.receivedOn, lines: plan.eventLines, ...(input.deliveryNote ? { deliveryNote: input.deliveryNote } : {}), ...(input.note ? { note: input.note } : {}) });
    return { documentId: doc.id, number: doc.number, eventId };
  });
}
export async function cancelPurchaseOrder(env: Env, input: { orderId: number; reason: string; cancelledOn: string }, ctx: Ctx): Promise<{ eventId: number }> {
  const orderId = id(input.orderId, "order");
  return inTransaction(env, async (tx) => {
    const plan = await planCancel(tx, { ...input, orderId });
    return { eventId: await appendEvent(tx, "purchase_order.cancelled", ctx, { documentId: orderId, reason: plan.reason, cancelledOn: plan.cancelledOn, receivedValueMinor: plan.receivedValueMinor }, plan.reason) };
  });
}

// A BILL is a supplier_invoice document (a payable) plus a supplier_invoice.recorded event that keeps what the document cannot: the order it bills, the three-way match result AT THE TIME OF RECORDING (never taken from the proposal), whether a
// variance was accepted, the category and the claim date. Paying it is a money-out movement allocated to bills. Nothing is edited (bills.ts derives status, payable and what is owed).
export async function recordSupplierInvoice(env: Env, input: BillInput, ctx: Ctx): Promise<{ documentId: number; number: number; eventId: number; totals: Totals; matchStatus: string; claimDate: string }> {
  return inTransaction(env, async (tx) => {
    const plan = await planBill(tx, input);
    const doc = await recordDocument(tx, { kind: "supplier_invoice", direction: "buy", partyId: input.supplierId, currency: input.currency, reference: input.supplierInvoiceNumber, issuedOn: input.invoicedOn, terms: { ...(input.dueOn ? { dueOn: input.dueOn } : {}), ...(input.orderId !== undefined ? { orderId: input.orderId } : {}), category: input.category, taxInvoiceHeld: input.taxInvoiceHeld, capital: input.capital === true }, lines: plan.docLines }, ctx);
        const eventId = await appendEvent(tx, "supplier_invoice.recorded", ctx, { documentId: doc.id, supplierId: input.supplierId, ...(input.orderId !== undefined ? { orderId: input.orderId } : {}), supplierInvoiceNumber: input.supplierInvoiceNumber, invoicedOn: input.invoicedOn, ...(input.dueOn ? { dueOn: input.dueOn } : {}), category: input.category, taxInvoiceHeld: input.taxInvoiceHeld, capital: input.capital === true, claimDate: plan.claimDate, matchStatus: plan.match.status, varianceAccepted: input.varianceAccepted === true, lines: plan.match.lines });
    return { documentId: doc.id, number: doc.number, eventId, totals: doc.totals, matchStatus: plan.match.status, claimDate: plan.claimDate };
  });
}
export async function voidSupplierInvoice(env: Env, input: { billId: number; reason: string; voidedOn: string }, ctx: Ctx): Promise<{ eventId: number; reversalId: number }> {
  const billId = id(input.billId, "bill");
  return inTransaction(env, async (tx) => {
    const plan = await planBillVoid(tx, { ...input, billId });
    const d = await reverse(tx, { documentId: billId, reason: plan.reason }, ctx);
    const eventId = await appendEvent(tx, "supplier_invoice.voided", ctx, { documentId: billId, reason: plan.reason, voidedOn: plan.voidedOn }, plan.reason);
    return { eventId, reversalId: d.id };
  });
}
// PAY a supplier: a money-out movement allocated IN FULL to the supplier's payable bills (no overpayment, no unapplied supplier credit), plus a supplier_payment.recorded event.
export async function recordSupplierPayment(env: Env, input: PaymentInput, ctx: Ctx): Promise<{ movementId: number; allocationIds: number[]; eventId: number }> {
  const supplierId = id(input.supplierId, "supplier");
  return inTransaction(env, async (tx) => {
    const plan = await planSupplierPayment(tx, { ...input, supplierId });
    const pay = await recordPayment(tx, { direction: "out", partyId: supplierId, amountMinor: input.amountMinor, currency: input.currency, occurredOn: plan.paidOn, method: input.method, bankAccountId: input.bankAccountId ?? null, allocations: plan.allocations.map((a) => ({ documentId: a.billId, amountMinor: a.amountMinor })) }, ctx);
    const eventId = await appendEvent(tx, "supplier_payment.recorded", ctx, { movementId: pay.movementId, supplierId, paidOn: plan.paidOn, method: input.method, allocations: plan.allocations });
    return { movementId: pay.movementId, allocationIds: pay.allocationIds, eventId };
  });
}

// STOCK (stock.ts): items, locations and one immutable movement ledger. Every write is one transaction: the event, then the row that carries it. Cost is stamped here, once, and never changes. The same plan functions that the contracts check with
// decide here, so the fact layer cannot be used to record what the door would refuse.
async function insertMove(tx: Env, m: { lot?: { code: string; expiresOn?: string }; landedMinor?: number; itemId: number; locationId: number; kind: string; quantityMilli: number; valueMinor: number; occurredOn: string; sourceDocumentId?: number | null; sourceLineNo?: number | null; reason?: string | null; jobRef?: string | null; pairId?: number | null; reversesMoveId?: number | null; eventId: number }, ctx: Ctx): Promise<number> {
  // LOTS: an item tracked by lot has every movement in a lot (a reversal goes back into the lot it came out of); a stock count names the lot of every variance
  const tracked = (await itemProfile(tx, m.itemId))?.card.tracksLots === true;
  let lot: { code: string; expiresOn: string | null } | null = m.lot ? { code: m.lot.code, expiresOn: m.lot.expiresOn ?? null } : null;
  if (m.reversesMoveId) { const o = await one<{ lot: string | null; e: string | null }>(tx, "SELECT lot, lot_expires_on AS e FROM eng_stock_move WHERE id = ?", m.reversesMoveId); lot = o?.lot ? { code: o.lot, expiresOn: o.e } : null; }
  if (tracked && (await itemProfile(tx, m.itemId))?.card.tracksSerials && m.quantityMilli !== 1000) throw new EngineError("invalid_state", "An item tracked by serial number moves one unit at a time: each serial number is exactly one.");
  if (tracked && !lot) throw new EngineError("invalid_state", "An item tracked by lot needs a lot on every movement (count it lot by lot).");
  if (!tracked && lot && !m.reversesMoveId) throw new EngineError("invalid_state", "That item is not tracked by lot.");
  const row = await one<{ id: number }>(tx, "INSERT INTO eng_stock_move (item_id, location_id, kind, quantity_milli, value_minor, occurred_on, source_document_id, source_line_no, reason, job_ref, pair_id, reverses_move_id, event_id, lot, lot_expires_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id", m.itemId, m.locationId, m.kind, m.quantityMilli, m.valueMinor, m.occurredOn, m.sourceDocumentId ?? null, m.sourceLineNo ?? null, m.reason ?? null, m.jobRef ?? null, m.pairId ?? null, m.reversesMoveId ?? null, m.eventId, lot?.code ?? null, lot?.expiresOn ?? null);
  const moveId = Number(row!.id);
  if (m.reversesMoveId) await writeContra(tx, "stock_move", m.reversesMoveId, m.eventId, m.occurredOn);   // a reversal turns round the entry the original wrote (a transfer wrote none)
  else {
    const lines = stockMoveLines(m.kind, m.reason ?? null, m.sourceDocumentId != null, m.valueMinor, m.landedMinor ?? 0);
    if (lines && m.valueMinor > 0) {
      await ensureChart(tx, ctx);
      await writeEntry(tx, { date: m.occurredOn, sourceKind: "stock_move", sourceId: moveId, memo: `Stock ${m.kind.replace("_", " ")}`, eventId: m.eventId, lines });
    }
  }
  return moveId;
}
/** The stock-card fields of an item input, exactly as given, for its event. */
const cardOf = (i: ItemInput) => ({ ...(i.tracksSerials !== undefined ? { tracksSerials: i.tracksSerials } : {}), ...(i.tracksLots !== undefined ? { tracksLots: i.tracksLots } : {}), ...(i.components !== undefined ? { components: i.components } : {}), ...(i.usualMarginPercent !== undefined ? { usualMarginPercent: i.usualMarginPercent } : {}), ...(i.description !== undefined ? { description: i.description } : {}), ...(i.category !== undefined ? { category: i.category } : {}), ...(i.brand !== undefined ? { brand: i.brand } : {}), ...(i.barcode !== undefined ? { barcode: i.barcode } : {}), ...(i.supplierCode !== undefined ? { supplierCode: i.supplierCode } : {}), ...(i.origin !== undefined ? { origin: i.origin } : {}), ...(i.packs !== undefined ? { packs: i.packs } : {}), ...(i.unitCode !== undefined ? { unitCode: i.unitCode } : {}), ...(i.units !== undefined ? { units: i.units } : {}) });
export async function createItem(env: Env, input: ItemInput, ctx: Ctx): Promise<{ itemId: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    await planItem(tx, input);
    const eventId = await appendEvent(tx, "item.created", ctx, { sku: input.sku, name: input.name, unit: input.unit, ...(input.reorderLevelMilli !== undefined ? { reorderLevelMilli: input.reorderLevelMilli } : {}), ...(input.reorderQtyMilli !== undefined ? { reorderQtyMilli: input.reorderQtyMilli } : {}), ...(input.preferredSupplierId !== undefined ? { preferredSupplierId: input.preferredSupplierId } : {}), ...cardOf(input) });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_item (sku, name, unit, event_id) VALUES (?, ?, ?, ?) RETURNING id", input.sku, input.name, input.unit, eventId);
    return { itemId: Number(row!.id), eventId };
  });
}
// IMPORTS (import.ts): the rows of an approved list, recorded together or not at all, each as the same fact a single customer, supplier or product would be.
export async function importParties(env: Env, input: { role: string; rows: Array<{ kind: string; name: string; contact?: Record<string, string> }> }, ctx: Ctx): Promise<{ added: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    let last = 0;
    for (const r of input.rows) {
      const eventId = await appendEvent(tx, "party.created", ctx, { kind: r.kind, name: r.name, roles: [input.role], ...(r.contact && Object.keys(r.contact).length ? { contact: r.contact } : {}) });
      const row = await one<{ id: number }>(tx, "INSERT INTO eng_party (kind, name, event_id) VALUES (?, ?, ?) RETURNING id", r.kind, r.name, eventId);
      await run(tx, "INSERT INTO eng_party_role (party_id, role, event_id) VALUES (?, ?, ?)", row!.id, input.role, eventId);
      last = eventId;
    }
    return { added: input.rows.length, eventId: last };
  });
}
export async function importItems(env: Env, input: { rows: Array<{ sku: string; name: string; unit: string }> }, ctx: Ctx): Promise<{ added: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    let last = 0;
    for (const r of input.rows) {
      await planItem(tx, { sku: r.sku });
      const eventId = await appendEvent(tx, "item.created", ctx, { sku: r.sku, name: r.name, unit: r.unit });
      await run(tx, "INSERT INTO eng_item (sku, name, unit, event_id) VALUES (?, ?, ?, ?)", r.sku, r.name, r.unit, eventId);
      last = eventId;
    }
    return { added: input.rows.length, eventId: last };
  });
}
export async function reviseItem(env: Env, input: ItemRevision, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    await planItemRevision(tx, input);
    return { eventId: await appendEvent(tx, "item.revised", ctx, { ...input }) };
  });
}
export async function createLocation(env: Env, input: LocationInput, ctx: Ctx): Promise<{ locationId: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    await planLocation(tx, input);
    const eventId = await appendEvent(tx, "location.created", ctx, { name: input.name, kind: input.kind });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_location (name, kind, event_id) VALUES (?, ?, ?) RETURNING id", input.name, input.kind, eventId);
    return { locationId: Number(row!.id), eventId };
  });
}
export async function receiveStock(env: Env, input0: ReceiveInput, ctx: Ctx): Promise<{ moveId: number; valueMinor: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const each: ReceiveInput[] = input0.serials ? input0.serials.map((code) => ({ ...input0, serials: undefined, quantityMilli: 1000, lot: { code } })) : [input0];
    let last: { moveId: number; valueMinor: number; eventId: number } | null = null; let total = 0;
    for (const input of each) {
    const plan = await planReceive(tx, input);
    const eventId = await appendEvent(tx, "stock.received", ctx, { itemId: input.itemId, locationId: input.locationId, quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.receivedOn, ...(input.entered ? { entered: input.entered } : {}), ...(plan.landedMinor ? { landedMinor: plan.landedMinor, landedKind: input.landedKind } : {}), ...(input.lot ? { lot: input.lot } : {}), ...(plan.source ? { receipt: plan.source } : { unitCostMinor: plan.unitCostMinor }) });
    const moveId = await insertMove(tx, { itemId: input.itemId, locationId: input.locationId, kind: "receive", quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.receivedOn, sourceDocumentId: plan.source?.documentId, sourceLineNo: plan.source?.lineNo, reason: plan.source ? "goods receipt" : "received", landedMinor: plan.landedMinor, ...(input.lot ? { lot: input.lot } : {}), eventId }, ctx);
    total += plan.valueMinor; last = { moveId, valueMinor: plan.valueMinor, eventId };
    }
    return { moveId: last!.moveId, valueMinor: total, eventId: last!.eventId };
  });
}
export async function issueStock(env: Env, input: IssueInput, ctx: Ctx): Promise<{ moveId: number; valueMinor: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planIssue(tx, input);
    if ("parts" in plan && Array.isArray(plan.parts)) {   // a kit: each part comes out of stock as an issue of its own, and each event says which kit it was for
      let first: { moveId: number; eventId: number } | null = null;
      for (const x of plan.parts as Array<{ input: IssueInput; plan: { valueMinor: number; jobRef?: string } }>) {
        const drawn = await drawFor(tx, x.input), ev = await appendEvent(tx, "stock.issued", ctx, { ...(drawn.length ? { drawn } : {}), itemId: x.input.itemId, locationId: x.input.locationId, quantityMilli: x.input.quantityMilli, valueMinor: x.plan.valueMinor, occurredOn: x.input.issuedOn, reason: x.input.reason, ...(x.input.itemId !== input.itemId ? { kitItemId: input.itemId, kitQuantityMilli: input.quantityMilli } : {}), ...((x.plan as { lot?: string }).lot ? { lot: (x.plan as { lot?: string }).lot } : {}), ...(x.plan.jobRef ? { jobRef: x.plan.jobRef } : {}), ...(x.input.jobId !== undefined ? { jobId: x.input.jobId } : {}) });
        const partLot = (x.plan as { lot?: string }).lot;
        const mv = await insertMove(tx, { ...(partLot ? { lot: { code: partLot } } : {}), itemId: x.input.itemId, locationId: x.input.locationId, kind: "issue", quantityMilli: x.input.quantityMilli, valueMinor: x.plan.valueMinor, occurredOn: x.input.issuedOn, reason: x.input.reason, jobRef: x.plan.jobRef, eventId: ev }, ctx);
        first = first ?? { moveId: mv, eventId: ev };
      }
      return { moveId: first!.moveId, valueMinor: plan.valueMinor, eventId: first!.eventId };
    }
    const drawn = await drawFor(tx, input);   // what was kept for this very job is used first
    const eventId = await appendEvent(tx, "stock.issued", ctx, { ...(drawn.length ? { drawn } : {}), itemId: input.itemId, locationId: input.locationId, quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.issuedOn, reason: input.reason, ...(input.entered ? { entered: input.entered } : {}), ...(plan.jobRef ? { jobRef: plan.jobRef } : {}), ...(input.jobId !== undefined ? { jobId: input.jobId } : {}), ...(input.documentId !== undefined ? { documentId: input.documentId, lineNo: input.lineNo } : {}), ...(input.reservationId !== undefined ? { reservationId: input.reservationId } : {}), ...((plan as { lot?: string }).lot ? { lot: (plan as { lot?: string }).lot } : {}) });
    const lotOf = (plan as { lot?: string }).lot;
    const moveId = await insertMove(tx, { ...(lotOf ? { lot: { code: lotOf } } : {}), itemId: input.itemId, locationId: input.locationId, kind: "issue", quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.issuedOn, sourceDocumentId: input.documentId, sourceLineNo: input.lineNo, reason: input.reason, jobRef: plan.jobRef, eventId }, ctx);
    return { moveId, valueMinor: plan.valueMinor, eventId };
  });
}
export async function transferStock(env: Env, input: TransferInput, ctx: Ctx): Promise<{ outMoveId: number; inMoveId: number }> {
  return inTransaction(env, async (tx) => {
    const tplan = await planTransfer(tx, input); const tlot = tplan.lot;
    const outEvent = await appendEvent(tx, "stock.transferred_out", ctx, { itemId: input.itemId, locationId: input.fromLocationId, toLocationId: input.toLocationId, quantityMilli: input.quantityMilli, valueMinor: 0, occurredOn: input.movedOn, ...(tlot ? { lot: tlot.code } : {}), ...(input.entered ? { entered: input.entered } : {}) });
    const outMoveId = await insertMove(tx, { ...(tlot ? { lot: tlot } : {}), itemId: input.itemId, locationId: input.fromLocationId, kind: "transfer_out", quantityMilli: input.quantityMilli, valueMinor: 0, occurredOn: input.movedOn, reason: "transfer", eventId: outEvent }, ctx);
    const inEvent = await appendEvent(tx, "stock.transferred_in", ctx, { itemId: input.itemId, locationId: input.toLocationId, fromLocationId: input.fromLocationId, quantityMilli: input.quantityMilli, valueMinor: 0, occurredOn: input.movedOn, ...(input.entered ? { entered: input.entered } : {}), outMoveId, ...(tlot ? { lot: tlot.code } : {}) });
    const inMoveId = await insertMove(tx, { ...(tlot ? { lot: tlot } : {}), itemId: input.itemId, locationId: input.toLocationId, kind: "transfer_in", quantityMilli: input.quantityMilli, valueMinor: 0, occurredOn: input.movedOn, reason: "transfer", pairId: outMoveId, eventId: inEvent }, ctx);
    return { outMoveId, inMoveId };
  });
}
export async function relotStock(env: Env, input: RelotInput, ctx: Ctx): Promise<{ outMoveId: number; inMoveId: number; valueMinor: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planRelot(tx, input);
    const why = input.note ?? "re-lot";
    const base = { itemId: input.itemId, locationId: input.locationId, quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.relottedOn, ...(input.note ? { note: input.note } : {}) };
    const outEvent = await appendEvent(tx, "stock.relotted_out", ctx, { ...base, lot: plan.from.code, toLot: input.toLot.code }, why);
    const outMoveId = await insertMove(tx, { lot: plan.from, itemId: input.itemId, locationId: input.locationId, kind: "adjust_out", quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.relottedOn, reason: "relot", eventId: outEvent }, ctx);
    const inEvent = await appendEvent(tx, "stock.relotted_in", ctx, { ...base, lot: input.toLot, fromLot: plan.from.code, outMoveId }, why);
    const inMoveId = await insertMove(tx, { lot: input.toLot, itemId: input.itemId, locationId: input.locationId, kind: "adjust_in", quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.relottedOn, reason: "relot", pairId: outMoveId, eventId: inEvent }, ctx);
    return { outMoveId, inMoveId, valueMinor: plan.valueMinor, eventId: outEvent };
  });
}
export async function adjustStock(env: Env, input: AdjustInput, ctx: Ctx): Promise<{ moveId: number; valueMinor: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planAdjust(tx, input);
    const eventId = await appendEvent(tx, "stock.adjusted", ctx, { itemId: input.itemId, locationId: input.locationId, direction: input.direction, quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.adjustedOn, reason: input.reason, ...(input.entered ? { entered: input.entered } : {}), ...(input.note ? { note: input.note } : {}), ...(plan.lot ? { lot: plan.lot.code } : {}) }, input.note ?? input.reason);
    const moveId = await insertMove(tx, { ...(plan.lot ? { lot: plan.lot } : {}), itemId: input.itemId, locationId: input.locationId, kind: input.direction === "in" ? "adjust_in" : "adjust_out", quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.adjustedOn, reason: input.reason, eventId }, ctx);
    return { moveId, valueMinor: plan.valueMinor, eventId };
  });
}
export async function reverseStockMove(env: Env, input: StockReverseInput, ctx: Ctx): Promise<{ moveId: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planReverse(tx, input);
    const m = plan.move;
    const eventId = await appendEvent(tx, "stock.move_reversed", ctx, { itemId: m.item_id, locationId: m.location_id, quantityMilli: m.quantity_milli, valueMinor: m.value_minor, occurredOn: input.reversedOn, reversesMoveId: m.id, reason: input.reason, direction: plan.kind === "reversal_in" ? "in" : "out" }, input.reason);
    const moveId = await insertMove(tx, { itemId: m.item_id, locationId: m.location_id, kind: plan.kind, quantityMilli: m.quantity_milli, valueMinor: m.value_minor, occurredOn: input.reversedOn, reason: input.reason, reversesMoveId: m.id, eventId }, ctx);
    return { moveId, eventId };
  });
}

export async function reserveStock(env: Env, input: ReserveInput, ctx: Ctx): Promise<{ reservationId: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planReserve(tx, input);
    const eventId = await appendEvent(tx, "stock.reserved", ctx, { itemId: input.itemId, quantityMilli: input.quantityMilli, reservedOn: input.reservedOn, ...(input.entered ? { entered: input.entered } : {}), ...(input.locationId !== undefined ? { locationId: input.locationId } : {}), ...(input.forDocumentId !== undefined ? { forDocumentId: input.forDocumentId } : {}), ...(plan.forRef ? { forRef: plan.forRef } : {}), ...(input.jobId !== undefined ? { jobId: input.jobId } : {}), ...(input.note ? { note: input.note } : {}) });
    return { reservationId: eventId, eventId };
  });
}
export async function releaseReservation(env: Env, input: ReleaseInput, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planRelease(tx, input);
    return { eventId: await appendEvent(tx, "stock.released", ctx, { reservationId: input.reservationId, itemId: plan.reservation.itemId, quantityMilli: plan.reservation.remainingMilli, reason: input.reason, releasedOn: input.releasedOn }, input.reason) };
  });
}
// A COUNT: ONE stock.counted event for the whole count (every line, including those with no difference), then an ordinary adjustment movement (reason stocktake) for each line that differs, each pointing back at the count.
export async function countStock(env: Env, input: CountInput, ctx: Ctx): Promise<{ countEventId: number; moveIds: number[]; variances: Array<{ itemId: number; differenceMilli: number }> }> {
  return inTransaction(env, async (tx) => {
    const plan = await planCount(tx, input);
    const countEventId = await appendEvent(tx, "stock.counted", ctx, { locationId: input.locationId, countedOn: input.countedOn, complete: input.complete === true, ...(input.note ? { note: input.note } : {}), lines: plan.variances.map((v) => { const e = input.lines.find((l) => l.itemId === v.itemId)?.entered; return { itemId: v.itemId, bookMilli: v.bookMilli, countedMilli: v.countedMilli, differenceMilli: v.differenceMilli, valueMinor: v.valueMinor, ...(e ? { entered: e } : {}) }; }) }, input.note ?? "stocktake");
    const moveIds: number[] = [];
    for (const m of plan.moves) {
      const eventId = await appendEvent(tx, "stock.adjusted", ctx, { itemId: m.itemId, locationId: input.locationId, direction: m.direction, quantityMilli: m.quantityMilli, valueMinor: m.valueMinor, occurredOn: input.countedOn, reason: "stocktake", countEventId, ...(m.lot ? { lot: m.lot.code } : {}) });
      moveIds.push(await insertMove(tx, { ...(m.lot ? { lot: m.lot } : {}), itemId: m.itemId, locationId: input.locationId, kind: m.direction === "in" ? "adjust_in" : "adjust_out", quantityMilli: m.quantityMilli, valueMinor: m.valueMinor, occurredOn: input.countedOn, reason: "stocktake", eventId }, ctx));
    }
    return { countEventId, moveIds, variances: plan.variances.map((v) => ({ itemId: v.itemId, differenceMilli: v.differenceMilli })) };
  });
}

// A DELIVERY into stock: every line of a goods receipt whose order line names an item goes into stock at that line's cost, as one transaction of ordinary stock.received movements, each pointing back at the receipt line it came from.
export async function receiveDelivery(env: Env, input: DeliveryInput, ctx: Ctx): Promise<{ moveIds: number[]; eventIds: number[] }> {
  return inTransaction(env, async (tx) => {
    const plan = await planDelivery(tx, input);
    const moveIds: number[] = [], eventIds: number[] = [];
    for (const l of plan.lines) {
      const eventId = await appendEvent(tx, "stock.received", ctx, { itemId: l.itemId, locationId: input.locationId, quantityMilli: l.quantityMilli, valueMinor: l.valueMinor, occurredOn: input.receivedOn, receipt: { documentId: input.receiptId, lineNo: l.lineNo }, ...(l.landedMinor ? { landedMinor: l.landedMinor, landedKind: input.landedKind } : {}), ...(l.entered ? { entered: l.entered } : {}) });
      eventIds.push(eventId);
      moveIds.push(await insertMove(tx, { itemId: l.itemId, locationId: input.locationId, kind: "receive", quantityMilli: l.quantityMilli, valueMinor: l.valueMinor, occurredOn: input.receivedOn, sourceDocumentId: input.receiptId, sourceLineNo: l.lineNo, reason: "goods receipt", ...(l.landedMinor ? { landedMinor: l.landedMinor } : {}), eventId }, ctx));
    }
    const from = await receiptInfo(tx, input.receiptId), came = []; for (const l of plan.lines) { const s = await receiptLineSource(tx, input.receiptId, l.lineNo); if (s) came.push({ lineNo: s.orderLineNo, itemId: l.itemId, quantityMilli: l.quantityMilli }); } if (from) await keepArrived(tx, from.orderId, came, input.receivedOn, ctx);   // an order made for a quotation: kept for it
    return { moveIds, eventIds };
  });
}

/** ALL OF IT AT ONCE (docs/decisions/stock-line.md): the orders for what quotes and the shelf need; a job's material loaded; and what came back, with that it was asked and answered. Each one unit: all of it or none of it. */
export const orderStock = (env: Env, input: StockOrderInput, ctx: Ctx) => inTransaction(env, (tx) => makeStockOrder(tx, input, ctx));
export const loadJobMaterial = (env: Env, input: JobMaterialInput, ctx: Ctx) => inTransaction(env, (tx) => loadJob(tx, input, ctx));
/** A straight invoice: issued, and what is here for it goes out of stock with the same yes (sale-stock.ts); or neither. */
export const issueInvoice = (env: Env, draftId: number, expectedVersion: number, stock: boolean, issuedOn: string, ctx: Ctx) => inTransaction(env, async (tx) => {
  const r = await issueDraft(tx, draftId, { expectedVersion }, ctx); if (!stock) return r;
  const lines = await takeSale(tx, r.documentId, issuedOn, ctx); if (lines.length) await appendEvent(tx, "sale.stock", ctx, { documentId: r.documentId, lines }); return r;
});
export const handoverSale = (env: Env, input: HandoverInput, ctx: Ctx) => inTransaction(env, (tx) => handOver(tx, input, ctx));
export const sourcedForJob = (env: Env, input: JobMaterialInput, ctx: Ctx) => inTransaction(env, async (tx) => ({ eventId: await appendEvent(tx, "job.sourced", ctx, { jobId: input.jobId, on: input.on, lines: (await planSourced(tx, input)).filter((l) => l.quantityMilli > 0) }) }));
export async function jobMaterialBack(env: Env, input: JobMaterialInput, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { await bookBeforeBack(tx, input.jobId, ctx); const lines = await backFromJob(tx, input, ctx); return { eventId: await appendEvent(tx, "stock.job_answered", ctx, { jobId: input.jobId, answeredOn: input.on, lines }) }; });
}

/** A DELIVERY ARRIVED (deliveries.ts): the good goods are received on the order and put into stock, and what was damaged or wrong is kept with why, what happened to it and the photos. One unit: all of it or none of it. */
export async function recordArrival(env: Env, input: ArrivalInput, ctx: Ctx): Promise<{ receiptId: number | null; moveIds: number[]; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const p = await planArrival(tx, input), good = p.plan.filter((l) => l.goodMilli > 0), says = new Map(p.lines.map((l) => [l.lineNo, l]));
    let receiptId: number | null = null, moveIds: number[] = [];
    if (good.length > 0) {   // when nothing that came was any good there is no goods receipt: the order simply still waits
      receiptId = (await receiveGoods(tx, { orderId: input.orderId, receivedOn: input.receivedOn, lines: good.map((l) => ({ lineNo: l.lineNo, quantityMilli: l.goodMilli })), deliveryNote: input.deliveryNote || null, note: input.note || null }, ctx)).documentId;
      const stock = good.map((l, i) => ({ lineNo: i + 1, quantityMilli: l.goodMilli, into: l.stock === "in" || l.stock === "job" })).filter((l) => l.into).map(({ lineNo, quantityMilli }) => ({ lineNo, quantityMilli }));   // a receipt numbers its own lines 1, 2, 3
      if (stock.length > 0 && p.locationId !== null) moveIds = (await receiveDelivery(tx, { receiptId, locationId: p.locationId, receivedOn: input.receivedOn, lines: stock }, ctx)).moveIds;
      const straight = good.filter((l) => l.stock === "job"); if (straight.length) await takeStraight(tx, input.orderId, straight.map((l) => ({ lineNo: l.lineNo, quantityMilli: l.goodMilli })), input.receivedOn, ctx);
    }
    const eventId = await appendEvent(tx, "delivery.arrived", ctx, { orderId: input.orderId, receiptId, receivedOn: input.receivedOn, deliveryNote: input.deliveryNote, note: input.note, photos: input.photos, ...(input.to === "job" ? { to: input.to } : {}), ...(input.photoOf ? { photoOf: input.photoOf } : {}), lines: p.plan.map((l) => ({ ...l, fate: says.get(l.lineNo)?.fate ?? "", note: says.get(l.lineNo)?.note ?? "" })) });
    return { receiptId, moveIds, eventId };
  });
}

// A PAPER (papers.ts): one approval records what the paper is by that thing's own rules, adds a supplier that is new, ties it to a job if it says so, and keeps the photo with all of it. All of it or none.
export async function recordPaper(env: Env, input: PaperInput, ctx: Ctx): Promise<{ eventId: number; documentId: number | null; orderId: number | null; jobId: number | null; supplierId: number | null; partyId?: number }> {
  return inTransaction(env, async (tx) => {
    const p = await stampPaper(tx, input), plan = p.plan!, at = placeOf(p.place), jobId = at.kind === "job" ? at.id : null, orderId = at.kind === "order" ? at.id : null;
    if (plan.needs.length > 0) throw new EngineError("invalid_state", `Before this can be approved, say: ${plan.needs.map((n) => n[0].toLowerCase() + n.slice(1)).join("; ")}.`);
    let supplierId = plan.supplierId, documentId: number | null = null, partyId: number | null = null;
    if (p.what === "card") {   // somebody's business card (contact-card.ts): added, or only what the books did not have yet
      const w = plan.who!, some = Object.keys(w.contact).length > 0; if (plan.problem) throw new EngineError("invalid_state", plan.problem);
      partyId = w.partyId ?? (await recordParty(tx, { kind: p.supplierName ? "organisation" : "person", name: w.name, roles: w.addRoles, ...(some ? { contact: w.contact } : {}) }, ctx)).id;
      if (w.partyId !== null && (w.addRoles.length > 0 || some)) await reviseParty(tx, { partyId, ...(w.addRoles.length ? { addRoles: w.addRoles } : {}), ...(some ? { contact: w.contact } : {}) }, ctx);
    }
    if ((p.what === "slip" || p.what === "bill") && supplierId === null) {
      const same = (await allProfiles(tx)).find((x) => x.name.trim().toLowerCase() === p.supplierName.toLowerCase());   // already there as a customer: the same business, now also a supplier
      if (same) { await reviseParty(tx, { partyId: same.id, addRoles: ["supplier"] }, ctx); supplierId = same.id; } else supplierId = (await recordParty(tx, { kind: "organisation", name: p.supplierName, roles: ["supplier"] }, ctx)).id;
    }
    if (p.what === "slip") documentId = (await recordExpense(tx, expenseOf(p, supplierId!), ctx)).documentId;
    if (p.what === "bill") documentId = (await recordSupplierInvoice(tx, await billOf(tx, p, supplierId!), ctx)).documentId;
    if (p.what === "delivery") documentId = (await recordArrival(tx, arrivalOf(p), ctx)).receiptId;
    if (jobId !== null && documentId !== null) await linkToJob(tx, { jobId, documentId }, ctx);
    const jobIds = jobId !== null ? [jobId] : plan.jobs.map((j) => j.jobId);
    if (at.kind === "split" && documentId !== null && plan.jobs.length > 0) await appendEvent(tx, "job.shared", ctx, { documentId, kind: p.what === "slip" ? "expense" : "supplier_invoice", shares: plan.jobs.map(({ name: _name, ...s }) => s) });
    const eventId = await appendEvent(tx, "paper.recorded", ctx, { captureId: p.captureId, what: p.what, from: p.what === "card" ? plan.who!.name : p.supplierName, number: p.number, date: p.date, note: p.note, pages: 1 + p.pages.length, photos: picturesOf(p), sentBy: plan.sentBy, documentId, orderId, jobId, jobIds, ...(partyId !== null ? { partyId } : {}) });
    return { eventId, documentId, orderId, jobId, supplierId, ...(partyId !== null ? { partyId } : {}) };
  });
}

/** A photo kept with a delivery that was already recorded (delivery-photos.ts): the signed note, or damage found when the box was opened. No figure changes. */
export async function addDeliveryPhoto(env: Env, input: LaterPhoto, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => ({ eventId: await appendEvent(tx, "delivery.photo_added", ctx, { ...(await planLaterPhoto(tx, input)), photoId: input.photoId, of: input.of }) }));
}

/** What was said of finished work, and that it was shown (sign-off.ts has the rules): events only, no figure changes. */
export async function noteOnJob(env: Env, type: "job.signed_off" | "job.signoff_problem" | "job.show_said" | "job.shown" | "job.post_asked", payload: { jobId: number } & Record<string, unknown>, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => ({ eventId: await appendEvent(tx, type === "job.signed_off" ? "job.signed_off" : type === "job.signoff_problem" ? "job.signoff_problem" : type === "job.show_said" ? "job.show_said" : type === "job.post_asked" ? "job.post_asked" : "job.shown", ctx, payload) }));
}
/** A photo of a job, before, during or after the work, kept or taken off (job-photos.ts); and what is to be got locally for a quotation (local-choice.ts). Each is the member's own act; no figure changes. */
export async function setJobPhoto(env: Env, v: JobPhotoAct, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { await planJobPhoto(tx, v); return { eventId: await appendEvent(tx, v.remove ? "job.photo_removed" : "job.photo_added", ctx, { jobId: v.jobId, photoId: v.photoId, ...(v.of ? { of: v.of } : {}) }) }; });
}
export async function setLocal(env: Env, v: LocalInput, ctx: Ctx): Promise<{ eventId: number | null }> {
  return inTransaction(env, async (tx) => { requireNeeded((await planMaterial(tx, { quotationId: v.quotationId })).rows, v.itemId); return { eventId: (await chosenLocal(tx, v.quotationId)).has(v.itemId) === v.local ? null : await appendEvent(tx, "material.local", ctx, { ...v }) }; });
}

export async function setSnagLocal(env: Env, v: SnagLocal, ctx: Ctx): Promise<{ eventId: number | null }> {
  return inTransaction(env, async (tx) => {
    const s = (await openSnagJobs(tx)).find((x) => x.snag.id === v.snagId); if (!s) throw new EngineError("invalid_state", "That snag is not open any more."); if (!s.snag.needs.some((n) => n.itemId === v.itemId)) throw new EngineError("invalid_input", "That product is not on that snag.");
    if (s.snag.needs.some((n) => n.itemId === v.itemId && (n.local === true) === v.local)) return { eventId: null };
    return { eventId: await appendEvent(tx, "job.snag_changed", ctx, { jobId: s.job.id, snagId: v.snagId, needs: s.snag.needs.map((n) => { if (n.itemId !== v.itemId) return n; const { local: _, ...rest } = n; return v.local ? { ...rest, local: true as const } : rest; }) }) };
  });
}

/** Pages photographed after the paper was approved: kept with it, in order, as the member's own act. No figure changes. */
export async function addPaperPages(env: Env, input: { paperId: number; captureIds: number[] }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    await planPages(tx, input.paperId, input.captureIds.length); await requirePhotos(tx, input.captureIds);
    return { eventId: await appendEvent(tx, "paper.page_added", ctx, { paperId: input.paperId, captureIds: input.captureIds }) };
  });
}

// A PRICE is an event only (item.priced): the price list is derived, every change is explained, and the one in force is the latest effective date (the later decision for the same date).
export async function setItemPrice(env: Env, input: PriceInput, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    await planPrice(tx, input);
    return { eventId: await appendEvent(tx, "item.priced", ctx, { itemId: input.itemId, unitPriceMinor: input.unitPriceMinor, currency: input.currency, effectiveFrom: input.effectiveFrom, ...(input.note ? { note: input.note } : {}) }, input.note ?? null) };
  });
}
// SUPPLIER PRICES: one supplier.priced event per row of an approved list, all in one transaction (docs/decisions/supplier-prices.md). An event only; the price in force is derived (supplier-prices.ts).
async function recordSupplierPrices(tx: Env, input: SupplierPriceInput, ctx: Ctx): Promise<{ recorded: number; eventId: number }> {
  const plan = await planSupplierPrices(tx, input);
  let last = 0;
  for (const r of plan.rows) last = await appendEvent(tx, "supplier.priced", ctx, { supplierId: input.supplierId, itemId: r.itemId, unit: r.unitName, factorMicro: r.factorMicro, ...(r.costMinor !== undefined ? { costMinor: r.costMinor } : {}), ...(r.retailMinor !== undefined ? { retailMinor: r.retailMinor } : {}), currency: input.currency, effectiveFrom: input.effectiveFrom, source: input.source, ...(input.listName ? { listName: input.listName } : {}), ...(r.supplierCode ? { supplierCode: r.supplierCode } : {}), ...(r.note ? { note: r.note } : {}) }, input.listName ?? null);
  return { recorded: plan.rows.length, eventId: last };
}
export async function importSupplierPrices(env: Env, input: SupplierPriceInput, ctx: Ctx): Promise<{ recorded: number; eventId: number }> {
  return inTransaction(env, (tx) => recordSupplierPrices(tx, input, ctx));
}
// A WHOLE PRICE LIST (docs/decisions/price-list-load.md): the products the books did not have, each the same fact a single new product is, and every price on the list. All of it or nothing.
export async function loadPriceList(env: Env, input: PriceListInput, ctx: Ctx): Promise<{ added: number; recorded: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planPriceList(tx, input), ids = new Map<number, number>();
    for (const { at, item } of plan.items) {
      await planItem(tx, item);
      const eventId = await appendEvent(tx, "item.created", ctx, { sku: item.sku, name: item.name, unit: item.unit, preferredSupplierId: item.preferredSupplierId, ...cardOf(item) });
      ids.set(at, Number((await one<{ id: number }>(tx, "INSERT INTO eng_item (sku, name, unit, event_id) VALUES (?, ?, ?, ?) RETURNING id", item.sku, item.name, item.unit, eventId))!.id));
    }
    const r = await recordSupplierPrices(tx, plan.pricesFor(ids), ctx);
    return { added: plan.items.length, recorded: r.recorded, eventId: r.eventId };
  });
}
// A PRODUCT SYSTEM (docs/decisions/quote-cost.md, C2): what one main product needs around it. One event; the latest per item stands.
export async function recordItemSystem(env: Env, input: SystemInput, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planSystem(tx, input);
    const eventId = await appendEvent(tx, "item.system", ctx, { itemId: input.itemId, wastageBp: plan.wastageBp, companions: plan.companions });
    return { eventId };
  });
}
// THE SAME SORT OF THING (docs/decisions/same-sort.md): the products a person said are the same sort, whoever sells them. One event; the latest per sort stands, and the first one's number is the sort's.
export async function recordSort(env: Env, input: SortInput, ctx: Ctx): Promise<{ eventId: number; sortId: number }> {
  return inTransaction(env, async (tx) => {
    const p = await planSort(tx, input), eventId = await appendEvent(tx, "item.sort", ctx, { ...(p.was ? { sortId: p.was.id } : {}), ...(input.off ? { off: true } : { name: p.name, unit: p.unit, itemIds: p.items.map((i) => i.id) }) });
    return { eventId, sortId: p.was?.id ?? eventId };
  });
}
/** "No, not the same": kept only so that it is never asked again. It is the member's own answer, recorded at once and attributed; it changes no figure. */
export async function recordNotAlike(env: Env, input: NotAlike, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => ({ eventId: await appendEvent(tx, "item.sort_no", ctx, { a: input.a, b: input.b }) }));
}
/** "Thanks, I know" about something The Office brought up (findings.ts): kept so that it is not said again. */
export async function recordKnown(env: Env, input: { key: string; worthMinor: number }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => ({ eventId: await appendEvent(tx, "finding.known", ctx, { key: input.key, worthMinor: input.worthMinor }) }));
}
// A SCENARIO on a finished quote (docs/decisions/quote-cost.md, C3): a working copy, recorded at once and attributed, never held; it changes nothing on the books. Only what was asked is kept (the quote, the swap, the day whose supplier lists apply); the figures are derived when read.
export async function addScenario(env: Env, input: ScenarioInput, ctx: Ctx): Promise<{ scenarioId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planScenario(tx, input);
    const scenarioId = await appendEvent(tx, "scenario.added", ctx, { quotationId: input.quotationId, fromItemId: input.fromItemId, toItemId: input.toItemId, ...(input.unit !== undefined ? { unit: input.unit } : {}), name: plan.name, listsAsOf: new Date().toISOString().slice(0, 10) });
    return { scenarioId };
  });
}
export async function setScenarioMargin(env: Env, input: MarginInput, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planMargin(tx, input);
    return { eventId: await appendEvent(tx, "scenario.margin_set", ctx, { scenarioId: input.scenarioId, quotationId: plan.quotationId, marginPercent: input.marginPercent }) };
  });
}
export async function dropScenario(env: Env, scenarioId: number, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => {
    const sc = await scenarioById(tx, scenarioId);
    if (!sc || !(await liveScenarios(tx, sc.quotationId)).some((x) => x.id === scenarioId)) throw new EngineError("not_found", "There is no such option to drop.");
    return { eventId: await appendEvent(tx, "scenario.dropped", ctx, { scenarioId, quotationId: sc.quotationId }) };
  });
}
// Taking a scenario: the revision it makes is the ordinary quotation revision (reviseQuotation); this records which option it came from, so the new revision traces to what was compared.
export async function markScenarioTaken(env: Env, input: { scenarioId: number; quotationId: number; documentId: number }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => ({ eventId: await appendEvent(tx, "scenario.taken", ctx, { scenarioId: input.scenarioId, quotationId: input.quotationId, documentId: input.documentId }) }));
}
// A customer RETURN: stock comes back at the ORIGINAL cost of the issue it reverses (an adjust_in movement with the reason customer return), tied to that issue by a stock.returned event.
export async function returnStock(env: Env, input: ReturnInput, ctx: Ctx): Promise<{ moveId: number; valueMinor: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const plan = await planReturn(tx, input);
    const eventId = await appendEvent(tx, "stock.returned", ctx, { itemId: plan.move.item_id, locationId: input.locationId, quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.returnedOn, returnsMoveId: input.issueMoveId, ...(input.creditNoteId !== undefined ? { creditNoteId: input.creditNoteId } : {}), ...(input.note ? { note: input.note } : {}) }, input.note ?? "customer return");
    const moveId = await insertMove(tx, { itemId: plan.move.item_id, locationId: input.locationId, kind: "adjust_in", quantityMilli: input.quantityMilli, valueMinor: plan.valueMinor, occurredOn: input.returnedOn, reason: "customer return", eventId }, ctx);
    return { moveId, valueMinor: plan.valueMinor, eventId };
  });
}

// A WRITE-DOWN (diminution): ALL the stock of an item is carried at less without a unit moving. At each place that holds the item, all of its units go out at their carrying value and come back at the lower one: ordinary movements, so the average, later issues,
// the ledger and the verifier all see them. Each carries a stock.written_down event; the first event names the write-down (its number), and each second event says its share, the total amount, why and on what evidence.
export async function writeDownStock(env: Env, input: WriteDownInput, ctx: Ctx): Promise<{ moveIds: number[]; eventIds: number[] }> {
  const ok = checkWriteDownInput(input); if (!ok.ok) throw new EngineError("invalid_input", ok.reason);   // validated before a transaction is opened
  return inTransaction(env, async (tx) => {
    const plan = await planWriteDown(tx, input);
    const moveIds: number[] = [], eventIds: number[] = []; let head: number | null = null;
    for (const part of plan.parts) {
      const common = { itemId: input.itemId, locationId: part.locationId, quantityMilli: part.quantityMilli, occurredOn: input.writtenDownOn };
      const outEvent = await appendEvent(tx, "stock.written_down", ctx, { ...common, direction: "out", valueMinor: part.carriedFromMinor, part: "out", reason: input.reason, ...(head === null ? {} : { groupEventId: head }) }, input.evidence);
      if (head === null) head = outEvent;
      const outMove = await insertMove(tx, { itemId: input.itemId, locationId: part.locationId, kind: "adjust_out", quantityMilli: part.quantityMilli, valueMinor: part.carriedFromMinor, occurredOn: input.writtenDownOn, reason: "write-down", eventId: outEvent }, ctx);
      const inEvent = await appendEvent(tx, "stock.written_down", ctx, { ...common, direction: "in", valueMinor: part.carriedToMinor, part: "in", outEventId: outEvent, groupEventId: head, amountMinor: part.shareMinor, totalAmountMinor: input.amountMinor, reason: input.reason, evidence: input.evidence }, input.evidence);
      const inMove = await insertMove(tx, { itemId: input.itemId, locationId: part.locationId, kind: "adjust_in", quantityMilli: part.quantityMilli, valueMinor: part.carriedToMinor, occurredOn: input.writtenDownOn, reason: "write-down", eventId: inEvent }, ctx);
      moveIds.push(outMove, inMove); eventIds.push(outEvent, inEvent);
    }
    return { moveIds, eventIds };
  });
}

// ---- money -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface MovementInput { direction: string; partyId: number; amountMinor: number; currency: string; occurredOn: string; method?: string | null; bankAccountId?: number | null }

// callerPosts: a refund to a customer is money out too, but it posts its own entry (against receivables), so it tells this function not to post the supplier-side one.
async function insertMovement(tx: Env, input: MovementInput, ctx: Ctx, callerPosts = false): Promise<{ id: number; eventId: number }> {
  const direction = oneOf(input.direction, ["in", "out"] as const, "direction");
  const partyId = id(input.partyId, "party");
  const amountMinor = positiveMinor(input.amountMinor, "amount");
  const currency = currencyCode(input.currency);
  const occurredOn = date(input.occurredOn, "date");
  await requireParty(tx, partyId);
  const bankAccountId = await checkedBankAccount(tx, input.bankAccountId, input.method);
  const receipt = await receiptPosts(tx, direction, input.method, currency);   // a customer's payment posts its entry here (journal.ts)
  const paidOut = !callerPosts && (await paymentOutPosts(tx, direction, currency));   // so does money paid out to a supplier or for an expense; a refund posts its own
  if (receipt || paidOut) await ensureChart(tx, ctx);
  const eventId = await appendEvent(tx, direction === "in" ? "payment.recorded" : "payment.made", ctx, { direction, partyId, amountMinor, currency, occurredOn, method: input.method ?? null, ...(bankAccountId !== null ? { bankAccountId } : {}) });
  const row = await one<{ id: number }>(tx, "INSERT INTO eng_money_movement (direction, party_id, amount_minor, currency, occurred_on, method, bank_account_id, event_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id", direction, partyId, amountMinor, currency, occurredOn, input.method ?? null, bankAccountId, eventId);
  if (receipt) await writeEntry(tx, { date: occurredOn, sourceKind: "movement", sourceId: Number(row!.id), memo: "Payment received", eventId, lines: receiptLines(input.method ?? null, amountMinor, bankAccountId) });
  if (paidOut) await writeEntry(tx, { date: occurredOn, sourceKind: "movement", sourceId: Number(row!.id), memo: "Payment made", eventId, lines: paymentOutLines(input.method ?? null, amountMinor, bankAccountId) });
  return { id: Number(row!.id), eventId };
}

export async function recordMovement(env: Env, input: MovementInput, ctx: Ctx): Promise<{ id: number; eventId: number }> {
  // validated before a transaction is opened, so a malformed request costs nothing
  oneOf(input.direction, ["in", "out"] as const, "direction"); positiveMinor(input.amountMinor, "amount"); currencyCode(input.currency); date(input.occurredOn, "date");
  return inTransaction(env, (tx) => insertMovement(tx, input, ctx));
}

async function insertAllocation(tx: Env, input: { movementId: number; documentId: number; amountMinor: number }, ctx: Ctx): Promise<{ id: number; eventId: number }> {
  const movementId = id(input.movementId, "payment");
  const documentId = id(input.documentId, "document");
  const amountMinor = positiveMinor(input.amountMinor, "amount");
  const mv = await one<{ direction: string; currency: string }>(tx, "SELECT direction, currency FROM eng_money_movement WHERE id = ?", movementId);
  if (!mv) throw new EngineError("not_found", `payment ${movementId} does not exist in this business`);
  const dc = await one<{ kind: string; direction: string; currency: string }>(tx, "SELECT kind, direction, currency FROM eng_document WHERE id = ?", documentId);
  if (!dc) throw new EngineError("not_found", `document ${documentId} does not exist in this business`);
  if (!(await isEffective(tx, "movement", movementId))) throw new EngineError("not_effective", "that payment has been reversed");
  if (!(await isEffective(tx, "document", documentId))) throw new EngineError("not_effective", "that document has been reversed");
  if (mv.currency !== dc.currency) throw new EngineError("currency_mismatch", `a ${mv.currency} payment cannot settle a ${dc.currency} document`);
  if ((mv.direction === "in") !== (dc.direction === "sell")) throw new EngineError("invalid_input", "money in settles what customers owe, money out settles what is owed to suppliers");
  const cfg = await readConfig(tx);
  if (!(dc.direction === "sell" ? cfg.receivableKinds : cfg.payableKinds).includes(dc.kind)) throw new EngineError("invalid_input", `a ${dc.kind} is not settled by payments in this business`);
  if (amountMinor > (await unallocatedForMovement(tx, movementId))) throw new EngineError("over_allocated", "that is more than the payment has left to allocate");
  if (amountMinor > (await outstandingForDocument(tx, documentId))) throw new EngineError("over_allocated", "that is more than the document still owes");
  const eventId = await appendEvent(tx, "payment.allocated", ctx, { movementId, documentId, amountMinor });
  const row = await one<{ id: number }>(tx, "INSERT INTO eng_allocation (movement_id, document_id, amount_minor, event_id) VALUES (?, ?, ?, ?) RETURNING id", movementId, documentId, amountMinor, eventId);
  return { id: Number(row!.id), eventId };
}

export async function allocate(env: Env, input: { movementId: number; documentId: number; amountMinor: number }, ctx: Ctx): Promise<{ id: number; eventId: number }> {
  positiveMinor(input.amountMinor, "amount");
  return inTransaction(env, (tx) => insertAllocation(tx, input, ctx));
}

// A payment and its allocations as ONE operation: the payment, then each allocation, all or nothing. Allocating more than the payment holds, or more than a document owes, refuses the whole thing.
export async function recordPayment(env: Env, input: MovementInput & { allocations?: Array<{ documentId: number; amountMinor: number }> }, ctx: Ctx): Promise<{ movementId: number; allocationIds: number[]; eventIds: number[] }> {
  oneOf(input.direction, ["in", "out"] as const, "direction"); positiveMinor(input.amountMinor, "amount"); currencyCode(input.currency); date(input.occurredOn, "date");
  for (const a of input.allocations ?? []) positiveMinor(a.amountMinor, "allocation amount");
  return inTransaction(env, async (tx) => {
    const mv = await insertMovement(tx, input, ctx);
    const allocationIds: number[] = [];
    const eventIds = [mv.eventId];
    for (const a of input.allocations ?? []) {
      const al = await insertAllocation(tx, { movementId: mv.id, documentId: a.documentId, amountMinor: a.amountMinor }, ctx);
      allocationIds.push(al.id);
      eventIds.push(al.eventId);
    }
    return { movementId: mv.id, allocationIds, eventIds };
  });
}

// ---- corrections -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface ReverseInput { movementId?: number; allocationId?: number; documentId?: number; reason: string; replacedByMovementId?: number | null }

// Reverse ONE thing, once, with a reason. Nothing is edited or removed: the reversal is a new fact, and from then on the reversed fact is simply not effective. Reversing a payment reverses its allocations
// with it (they are part of it); an allocation can be reversed alone; a document that still has effective allocations cannot be reversed until they are.
export async function reverse(env: Env, input: ReverseInput, ctx: Ctx): Promise<{ id: number; eventId: number; reversedAllocationIds: number[] }> {
  const targets = [input.movementId, input.allocationId, input.documentId].filter((x) => x !== undefined && x !== null);
  if (targets.length !== 1) throw new EngineError("invalid_input", "reverse exactly one thing: a payment, an allocation or a document");
  const reason = text(input.reason, "reason");
  return inTransaction(env, async (tx) => {
    const alreadyReversed = (column: string, target: number) => one(tx, `SELECT 1 AS ok FROM eng_reversal WHERE ${column} = ?`, target);
    if (input.movementId !== undefined && input.movementId !== null) {
      const movementId = id(input.movementId, "payment");
      if (!(await one(tx, "SELECT 1 AS ok FROM eng_money_movement WHERE id = ?", movementId))) throw new EngineError("not_found", `payment ${movementId} does not exist in this business`);
      if (await alreadyReversed("movement_id", movementId)) throw new EngineError("already_reversed", "that payment has already been reversed");
      const allocations = await many<{ id: number }>(tx, "SELECT a.id FROM eng_allocation a WHERE a.movement_id = ? AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.allocation_id = a.id) ORDER BY a.id", movementId);
      const eventId = await appendEvent(tx, "payment.reversed", ctx, { movementId, reason, replacedByMovementId: input.replacedByMovementId ?? null }, reason);
      const row = await one<{ id: number }>(tx, "INSERT INTO eng_reversal (movement_id, reason, replaced_by_movement_id, event_id) VALUES (?, ?, ?, ?) RETURNING id", movementId, reason, input.replacedByMovementId ?? null, eventId);
      await writeContra(tx, "movement", movementId, eventId);   // the entry this payment wrote (if it wrote one) is turned round, never edited
      for (const a of allocations) {
        const aEvent = await appendEvent(tx, "payment.allocation_reversed", ctx, { allocationId: a.id, movementId, reason }, reason);
        await run(tx, "INSERT INTO eng_reversal (allocation_id, reason, event_id) VALUES (?, ?, ?)", a.id, reason, aEvent);
      }
      return { id: Number(row!.id), eventId, reversedAllocationIds: allocations.map((a) => a.id) };
    }
    if (input.allocationId !== undefined && input.allocationId !== null) {
      const allocationId = id(input.allocationId, "allocation");
      if (!(await one(tx, "SELECT 1 AS ok FROM eng_allocation WHERE id = ?", allocationId))) throw new EngineError("not_found", `allocation ${allocationId} does not exist in this business`);
      if (await alreadyReversed("allocation_id", allocationId)) throw new EngineError("already_reversed", "that allocation has already been reversed");
      if (!(await isEffective(tx, "allocation", allocationId))) throw new EngineError("not_effective", "that allocation already stopped counting because its payment or document was reversed");
      const eventId = await appendEvent(tx, "payment.allocation_reversed", ctx, { allocationId, reason }, reason);
      const row = await one<{ id: number }>(tx, "INSERT INTO eng_reversal (allocation_id, reason, event_id) VALUES (?, ?, ?) RETURNING id", allocationId, reason, eventId);
      return { id: Number(row!.id), eventId, reversedAllocationIds: [allocationId] };
    }
    const documentId = id(input.documentId, "document");
    if (!(await one(tx, "SELECT 1 AS ok FROM eng_document WHERE id = ?", documentId))) throw new EngineError("not_found", `document ${documentId} does not exist in this business`);
    if (await alreadyReversed("document_id", documentId)) throw new EngineError("already_reversed", "that document has already been reversed");
    const live = await one<{ n: number }>(tx, `SELECT COUNT(*) AS n FROM eng_allocation a WHERE a.document_id = ?
       AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.allocation_id = a.id) AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.movement_id = a.movement_id)`, documentId);
    if (Number(live?.n ?? 0) > 0) throw new EngineError("has_dependents", "that document still has payments allocated to it; reverse those first");
    const eventId = await appendEvent(tx, "document.reversed", ctx, { documentId, reason }, reason);
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_reversal (document_id, reason, event_id) VALUES (?, ?, ?) RETURNING id", documentId, reason, eventId);
    await writeContra(tx, "document", documentId, eventId);
    return { id: Number(row!.id), eventId, reversedAllocationIds: [] };
  });
}

// Correct a payment: record the REPLACEMENT first (so the reversal can point at it), reverse the original (and with it its allocations), then allocate the replacement. One transaction.
export async function correctMovement(env: Env, input: { movementId: number; reason: string; replacement: { partyId: number; amountMinor?: number; occurredOn?: string; method?: string | null; allocations?: Array<{ documentId: number; amountMinor: number }> } }, ctx: Ctx): Promise<{ reversalId: number; replacementMovementId: number; allocationIds: number[]; eventIds: number[] }> {
  const reason = text(input.reason, "reason");
  return inTransaction(env, async (tx) => {
    const orig = await one<{ direction: string; amount_minor: number; currency: string; occurred_on: string; method: string | null; bank_account_id: number | null }>(tx, "SELECT direction, amount_minor, currency, occurred_on, method, bank_account_id FROM eng_money_movement WHERE id = ?", id(input.movementId, "payment"));
    if (!orig) throw new EngineError("not_found", `payment ${input.movementId} does not exist in this business`);
    if (!(await isEffective(tx, "movement", input.movementId))) throw new EngineError("already_reversed", "that payment has already been reversed");
    const repl = await insertMovement(tx, { direction: orig.direction, partyId: input.replacement.partyId, amountMinor: input.replacement.amountMinor ?? orig.amount_minor, currency: orig.currency, occurredOn: input.replacement.occurredOn ?? orig.occurred_on, method: input.replacement.method === undefined ? orig.method : input.replacement.method, bankAccountId: (input.replacement.method === undefined ? orig.method : input.replacement.method) === "cash" ? null : orig.bank_account_id }, ctx);
    const rev = await reverse(tx, { movementId: input.movementId, reason, replacedByMovementId: repl.id }, ctx);
    const allocationIds: number[] = [];
    const eventIds = [repl.eventId, rev.eventId];
    for (const a of input.replacement.allocations ?? []) {
      const al = await insertAllocation(tx, { movementId: repl.id, documentId: a.documentId, amountMinor: a.amountMinor }, ctx);
      allocationIds.push(al.id);
      eventIds.push(al.eventId);
    }
    return { reversalId: rev.id, replacementMovementId: repl.id, allocationIds, eventIds };
  });
}

/** A waiting action was corrected on its card (held-edit.ts): which fields, what stood there before and what stands there now. Written in the same unit as the correction itself (capability-contract.ts, replaceHeld). */
export async function recordCorrection(tx: Env, changes: Array<{ path: string; from: unknown; to: unknown }>, ctx: Ctx): Promise<void> { await appendEvent(tx, "proposal.edited", ctx, { changes }); }

/**
 * What an interpreter understood from a capture: a proposal, never business truth. The door writes it for an engine held type, so the trail runs capture, interpretation, proposal, approval, execution
 * (docs/decisions/first-slice.md part E, invariant 6), and the confirm step finds the capture again through it. The interpreter is 'script' unless the caller says 'model': today the only interpreter is the app's scripted one.
 */
export async function recordInterpretation(env: Env, input: { captureId: number; interpreter: "script" | "model"; capability: string; actionId: number }): Promise<{ id: number }> {
  const row = await env.OFFICE_DB.prepare("INSERT INTO eng_interpretation (capture_id, interpreter, capability, payload_json, status) VALUES (?, ?, ?, ?, 'proposed') RETURNING id")
    .bind(input.captureId, input.interpreter, input.capability, JSON.stringify({ actionId: input.actionId }))
    .first<{ id: number }>();
  return { id: row!.id };
}

// ---- the business's memory (memory.ts has the rules and the reads; THIS writes). Remembering is the business's own act, direct and attributable like a draft; a mistake is withdrawn by a later event, never edited.
export interface MemoryInput { text: string; kind?: MemoryKind; subject?: { kind: SubjectKind; id: number } | null; channel?: string | null; replaces?: number | null }
export async function addMemory(env: Env, input: MemoryInput, ctx: Ctx): Promise<{ memoryId: number; eventId: number; sensitive: boolean; words: number }> {
  const text = typeof input.text === "string" ? input.text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n") : "";
  if (!text) throw new EngineError("invalid_input", "There is nothing to remember: the note is empty.");
  if (text.length > MAX_MEMORY_CHARS) throw new EngineError("invalid_input", `A memory is at most ${MAX_MEMORY_CHARS} characters; this one is ${text.length}. Split it into two.`);
  const kind = input.kind ?? "note";
  if (!MEMORY_KINDS.includes(kind)) throw new EngineError("invalid_input", `kind must be one of ${MEMORY_KINDS.join(", ")}`);
  const subject = input.subject ?? null;
  if (subject) {
    if (!SUBJECT_KINDS.includes(subject.kind) || !Number.isInteger(subject.id) || subject.id <= 0) throw new EngineError("invalid_input", "A memory can be about a customer, supplier or document, named by its number.");
    const table = subject.kind === "party" ? "eng_party" : "eng_document";
    if (!(await one(env, `SELECT 1 AS ok FROM ${table} WHERE id = ?`, subject.id))) throw new EngineError("not_found", "There is no such record to attach it to.");
  }
  const channel = typeof input.channel === "string" && input.channel.trim() ? input.channel.trim().slice(0, 30) : null;
  const words = terms(text);
  if (!words.length) throw new EngineError("invalid_input", "That has no words to remember.");
  const sensitive = looksSensitive(text);
  return inTransaction(env, async (tx) => {
    let replaces: number | null = null;
    if (input.replaces != null) {
      const old = await memoryById(tx, Number(input.replaces));
      if (!old || (old.channel === MOMENT_CHANNEL && old.author !== ctx.actorEmail)) throw new EngineError("not_found", "There is no such memory to replace.");
      if (old.status === "voided") throw new EngineError("invalid_state", "That memory is already withdrawn.");
      replaces = old.id;
    }
    const eventId = await appendEvent(tx, "memory.noted", ctx, { text, kind, subject, channel, replaces });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_memory (kind, subject_kind, subject_id, sensitive, event_id) VALUES (?, ?, ?, ?, ?) RETURNING id", kind, subject?.kind ?? null, subject?.id ?? null, sensitive ? 1 : 0, eventId);
    const memoryId = Number(row!.id);
    for (const w of words) await run(tx, "INSERT INTO eng_memory_term (memory_id, term) VALUES (?, ?)", memoryId, w);
    if (replaces !== null) await appendEvent(tx, "memory.voided", ctx, { memoryId: replaces, replacedBy: memoryId }, "replaced by a newer memory");
    return { memoryId, eventId, sensitive, words: words.length };
  });
}
export async function voidMemory(env: Env, input: { memoryId: number; reason?: string | null }, ctx: Ctx): Promise<{ eventId: number }> {
  const mid = Number(input.memoryId);
  if (!Number.isInteger(mid) || mid <= 0) throw new EngineError("invalid_input", "memoryId must be a memory number");
  return inTransaction(env, async (tx) => {
    const m = await memoryById(tx, mid);
    if (!m || (m.channel === MOMENT_CHANNEL && m.author !== ctx.actorEmail)) throw new EngineError("not_found", "There is no such memory.");
    if (m.status === "voided") throw new EngineError("invalid_state", "That memory is already withdrawn.");
    const reason = typeof input.reason === "string" && input.reason.trim() ? input.reason.trim().slice(0, 200) : null;
    return { eventId: await appendEvent(tx, "memory.voided", ctx, { memoryId: mid }, reason) };
  });
}


// ---- reminders (reminders.ts): something a person says they need to do. Recorded straight away (no money, no figure), attributed, and never edited: done, dropped, reopened and moved are later events. ----------------------------------------------------
export interface ReminderInput { text: unknown; dueOn?: unknown; dueTime?: unknown; about?: { kind: unknown; id?: unknown; key?: unknown } | null }
async function checkedAbout(env: Env, raw: ReminderInput["about"]): Promise<About | null> {
  if (raw === undefined || raw === null) return null;
  if (!(ABOUT_KINDS as readonly unknown[]).includes(raw.kind)) throw new EngineError("invalid_input", "A reminder can be about a customer, supplier, document, job or page, or about nothing.");
  const kind = raw.kind as AboutKind;
  if (kind === "page") {
    if (!isPageKey(raw.key)) throw new EngineError("invalid_input", "A page is named by a short key such as profit_and_loss.");
    return { kind, id: null, key: raw.key };
  }
  const aid = raw.id;
  if (typeof aid !== "number" || !Number.isSafeInteger(aid) || aid < 1) throw new EngineError("invalid_input", "A reminder is about a record named by its number.");
  const table = kind === "party" ? "eng_party" : kind === "document" ? "eng_document" : "eng_job";
  if (!(await one(env, `SELECT 1 AS ok FROM ${table} WHERE id = ?`, aid))) throw new EngineError("not_found", "There is no such record to attach it to.");
  return { kind, id: aid, key: null };
}
/** One or several reminders from one sentence, all or none (one transaction). Each keeps the person's own words and the sentence it came from. */
export async function addReminders(env: Env, input: { items: ReminderInput[]; said?: string | null; channel?: string | null }, ctx: Ctx): Promise<{ reminders: Array<{ reminderId: number; eventId: number }> }> {
  if (!Array.isArray(input.items) || input.items.length === 0) throw new EngineError("invalid_input", "There is nothing to remind about.");
  if (input.items.length > MAX_PER_SENTENCE) throw new EngineError("invalid_input", `At most ${MAX_PER_SENTENCE} reminders at a time.`);
  const said = typeof input.said === "string" && input.said.trim() ? input.said.trim().slice(0, 1000) : null;
  const channel = typeof input.channel === "string" && input.channel.trim() ? input.channel.trim().slice(0, 30) : null;
  const checked: Array<{ text: string; dueOn: string | null; dueTime: string | null; about: About | null }> = [];
  for (const it of input.items) {
    if (typeof it.text !== "string" || !it.text.trim()) throw new EngineError("invalid_input", "A reminder needs words.");
    const text = it.text.trim();
    if (text.length > MAX_REMINDER_CHARS) throw new EngineError("invalid_input", `A reminder is at most ${MAX_REMINDER_CHARS} characters.`);
    if (!terms(text).length) throw new EngineError("invalid_input", "That has no words to remind about.");
    if (it.dueOn !== undefined && it.dueOn !== null && !isoDay(it.dueOn)) throw new EngineError("invalid_input", "The day must be a real date (YYYY-MM-DD).");
    const dueTime = (it.dueTime as string | null | undefined) ?? null;
    if (dueTime !== null && !isClock(dueTime)) throw new EngineError("invalid_input", "The time must be a real time of day (HH:MM, 24-hour).");
    if (dueTime !== null && (it.dueOn === undefined || it.dueOn === null)) throw new EngineError("invalid_input", "A time needs a day.");
    checked.push({ text, dueOn: (it.dueOn as string | null | undefined) ?? null, dueTime, about: await checkedAbout(env, it.about) });
  }
  return inTransaction(env, async (tx) => {
    const made: Array<{ reminderId: number; eventId: number }> = [];
    for (const c of checked) {
      const eventId = await appendEvent(tx, "reminder.added", ctx, { text: c.text, dueOn: c.dueOn, dueTime: c.dueTime, about: c.about, said, channel });
      const row = await one<{ id: number }>(tx, "INSERT INTO eng_reminder (about_kind, about_id, about_key, event_id) VALUES (?, ?, ?, ?) RETURNING id", c.about?.kind ?? null, c.about?.id ?? null, c.about?.key ?? null, eventId);
      made.push({ reminderId: Number(row!.id), eventId });
    }
    return { reminders: made };
  });
}
export type ReminderAction = "done" | "dropped" | "reopened" | "moved";
/** Tick it, drop it, bring it back, or move its day. Each is a later event; the reminder itself is never changed. */
export async function setReminderState(env: Env, input: { reminderId: unknown; action: ReminderAction; dueOn?: unknown; dueTime?: unknown; reason?: unknown }, ctx: Ctx): Promise<{ eventId: number }> {
  const rid = Number(input.reminderId);
  if (!Number.isSafeInteger(rid) || rid < 1) throw new EngineError("invalid_input", "reminderId must be a reminder number");
  return inTransaction(env, async (tx) => {
    const r = await reminderById(tx, rid);
    if (!r) throw new EngineError("not_found", "There is no such reminder.");
    const reason = typeof input.reason === "string" && input.reason.trim() ? input.reason.trim().slice(0, 200) : null;
    if (input.action === "done" || input.action === "dropped") {
      if (r.status !== "open") throw new EngineError("invalid_state", r.status === "done" ? "That reminder is already done." : "That reminder is already dropped.");
      return { eventId: await appendEvent(tx, input.action === "done" ? "reminder.done" : "reminder.dropped", ctx, { reminderId: rid }, input.action === "dropped" ? reason : null) };
    }
    if (input.action === "reopened") {
      if (r.status === "open") throw new EngineError("invalid_state", "That reminder is already open.");
      return { eventId: await appendEvent(tx, "reminder.reopened", ctx, { reminderId: rid }) };
    }
    if (input.action === "moved") {
      if (r.status !== "open") throw new EngineError("invalid_state", "Only an open reminder can be moved.");
      if (input.dueOn !== null && input.dueOn !== undefined && !isoDay(input.dueOn)) throw new EngineError("invalid_input", "The day must be a real date (YYYY-MM-DD), or none.");
      const day = (input.dueOn as string | null | undefined) ?? null;
      const time = (input.dueTime as string | null | undefined) ?? null;
      if (time !== null && !isClock(time)) throw new EngineError("invalid_input", "The time must be a real time of day (HH:MM, 24-hour).");
      if (time !== null && day === null) throw new EngineError("invalid_input", "A time needs a day.");
      return { eventId: await appendEvent(tx, "reminder.moved", ctx, { reminderId: rid, dueOn: day, dueTime: time }) };
    }
    throw new EngineError("invalid_input", "action must be done, dropped, reopened or moved");
  });
}


// ---- the inbox (inbox.ts): what arrived, and where it belongs ------------------------------------------------------------------------------------------------------------------------------------------------
/** A file kept in the vault with a message (an email's attachment): where it is, what it is called, what it is. */
export interface StoredFile { name: string; mime: string; size: number; key: string }
export interface MessageInput { files?: StoredFile[]; channel: unknown; direction?: unknown; fromName?: unknown; fromAddress?: unknown; subject?: unknown; body: unknown; receivedAt?: unknown; externalId?: unknown }
const trimmedOrNull = (v: unknown, max: number, label: string): string | null => {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string") throw new EngineError("invalid_input", `${label} must be text`);
  const t = v.trim();
  if (t.length > max) throw new EngineError("invalid_input", `${label} is at most ${max} characters`);
  return t || null;
};
/** Keep what arrived, exactly as it arrived. The engine then matches ONLY what is certain (the sender's own phone or email is exactly one customer's or supplier's; a job the message names that is theirs); otherwise the message waits for a person. */
export async function addMessage(env: Env, input: MessageInput, ctx: Ctx): Promise<{ messageId: number; eventId: number; matched: { partyId: number; jobId: number | null } | null; suggestions: Suggestion[]; duplicate?: true }> {
  if (typeof input.channel !== "string" || !(CHANNELS as readonly string[]).includes(input.channel)) throw new EngineError("invalid_input", `channel must be one of ${CHANNELS.join(", ")}`);
  const direction = input.direction === undefined ? "in" : input.direction;
  if (typeof direction !== "string" || !(DIRECTIONS as readonly string[]).includes(direction)) throw new EngineError("invalid_input", "direction must be in or out");
  if (typeof input.body !== "string") throw new EngineError("invalid_input", "There is nothing in this message: the body is empty.");
  const body = input.body.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
  if (!body) throw new EngineError("invalid_input", "There is nothing in this message: the body is empty.");
  if (body.length > MAX_BODY_CHARS) throw new EngineError("invalid_input", `A message is at most ${MAX_BODY_CHARS} characters; this one is ${body.length}.`);
  const fromName = trimmedOrNull(input.fromName, 120, "fromName"), fromAddress = trimmedOrNull(input.fromAddress, 120, "fromAddress"), subject = trimmedOrNull(input.subject, 200, "subject");
  let receivedAt = new Date().toISOString();
  if (input.receivedAt !== undefined && input.receivedAt !== null) {
    const t = typeof input.receivedAt === "string" ? Date.parse(input.receivedAt) : NaN;
    if (!Number.isFinite(t) || t > Date.now() + 86_400_000 || t < Date.now() - 3 * 365 * 86_400_000) throw new EngineError("invalid_input", "receivedAt must be a real date and time, not in the future");
    receivedAt = new Date(t).toISOString();
  }
  const externalId = trimmedOrNull(input.externalId, 200, "externalId");
  if (externalId !== null) {   // a channel that delivers on its own sends the same message again when it is not answered fast: the same number is kept once
    const seen = await one<{ id: number; event_id: number }>(env, "SELECT id, event_id FROM eng_message WHERE channel = ? AND external_id = ?", input.channel, externalId);
    if (seen) { const m = await messageById(env, Number(seen.id)); return { messageId: Number(seen.id), eventId: Number(seen.event_id), matched: m?.match?.partyId ? { partyId: m.match.partyId, jobId: m.match.jobId ?? null } : null, suggestions: [], duplicate: true }; }
  }
  const decision = await decide(env, fromAddress, fromName, body);
  return inTransaction(env, async (tx) => {
    const eventId = await appendEvent(tx, "message.received", ctx, { channel: input.channel as Channel, direction, fromName, fromAddress, subject, receivedAt, ...(externalId !== null ? { externalId } : {}), ...(input.files && input.files.length ? { files: input.files } : {}) });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_message (channel, direction, from_name, from_address, subject, body, received_at, event_id, external_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id", input.channel, direction, fromName, fromAddress, subject, body, receivedAt, eventId, externalId);
    const messageId = Number(row!.id);
    let matched: { partyId: number; jobId: number | null } | null = null;
    if (decision.partyId !== null && decision.basis !== null) {
      const mEvent = await appendEvent(tx, "message.matched", ctx, { messageId, partyId: decision.partyId, jobId: decision.jobId, basis: decision.basis }, "the sender's own contact detail is on file");
      await run(tx, "INSERT INTO eng_message_match (message_id, party_id, job_id, basis, event_id) VALUES (?, ?, ?, ?, ?)", messageId, decision.partyId, decision.jobId, decision.basis, mEvent);
      matched = { partyId: decision.partyId, jobId: decision.jobId };
    }
    return { messageId, eventId, matched, suggestions: decision.suggestions };
  });
}
/** A person says where a message belongs (a customer or supplier, and optionally one of that party's jobs). The newest decision is the current one; the earlier ones stay in the history. */
export async function matchMessage(env: Env, input: { messageId: number; partyId: number; jobId?: number | null }, ctx: Ctx): Promise<{ eventId: number }> {
  const mid = Number(input.messageId), pid = Number(input.partyId);
  if (!Number.isInteger(mid) || mid <= 0) throw new EngineError("invalid_input", "messageId must be a message number");
  if (!Number.isInteger(pid) || pid <= 0) throw new EngineError("invalid_input", "partyId must be a customer or supplier number");
  const jobId = input.jobId == null ? null : Number(input.jobId);
  if (jobId !== null && (!Number.isInteger(jobId) || jobId <= 0)) throw new EngineError("invalid_input", "jobId must be a job number");
  return inTransaction(env, async (tx) => {
    if (!(await messageById(tx, mid))) throw new EngineError("not_found", "There is no such message.");
    if (!(await one(tx, "SELECT 1 AS ok FROM eng_party WHERE id = ?", pid))) throw new EngineError("not_found", "There is no such customer or supplier.");
    if (jobId !== null && !(await one(tx, "SELECT 1 AS ok FROM eng_job WHERE id = ? AND party_id = ?", jobId, pid))) throw new EngineError("invalid_input", "That job is not this customer's.");
    const eventId = await appendEvent(tx, "message.matched", ctx, { messageId: mid, partyId: pid, jobId, basis: "person" }, "a person said where it belongs");
    await run(tx, "INSERT INTO eng_message_match (message_id, party_id, job_id, basis, event_id) VALUES (?, ?, ?, 'person', ?)", mid, pid, jobId, eventId);
    return { eventId };
  });
}

// ---- leads (leads.ts, docs/decisions/leads.md) ----------------------------------------------------------------------------------------------------------------------------------------------------------
export async function createLead(env: Env, input: LeadInput, ctx: Ctx): Promise<{ leadId: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const v = await planLead(tx, input);
    const eventId = await appendEvent(tx, "lead.created", ctx, { ...v });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_lead (event_id) VALUES (?) RETURNING id", eventId);
    return { leadId: Number(row!.id), eventId };
  });
}
export async function advanceLead(env: Env, input: { leadId: number; stage: "new" | "contacted" | "quoted" }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planAdvance(tx, input); return { eventId: await appendEvent(tx, "lead.advanced", ctx, { leadId: p.leadId, stage: p.stage, previous: p.previous }) }; });
}
export async function winLead(env: Env, input: { leadId: number; partyId: number }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planWin(tx, input); return { eventId: await appendEvent(tx, "lead.won", ctx, { leadId: p.leadId, partyId: p.partyId }) }; });
}
export async function editLead(env: Env, input: Record<string, unknown>, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planLeadEdit(tx, input as { leadId: number }); return { eventId: await appendEvent(tx, "lead.edited", ctx, { leadId: p.leadId, changes: p.changes }) }; });
}
export async function loseLead(env: Env, input: { leadId: number; reason: string }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planLose(tx, input); return { eventId: await appendEvent(tx, "lead.lost", ctx, { leadId: p.leadId }, p.reason) }; });
}

// ---- service cases (cases.ts, docs/decisions/service-cases.md) ------------------------------------------------------------------------------------------------------------------------------------------
export async function openCase(env: Env, input: CaseInput, ctx: Ctx): Promise<{ caseId: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const v = await planCase(tx, input);
    const eventId = await appendEvent(tx, "case.opened", ctx, { ...v });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_case (party_id, event_id) VALUES (?, ?) RETURNING id", v.partyId, eventId);
    return { caseId: Number(row!.id), eventId };
  });
}
export async function assignCase(env: Env, input: { caseId: number; assigneeId: number | null }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planCaseAssign(tx, input); return { eventId: await appendEvent(tx, "case.assigned", ctx, { caseId: p.caseId, assigneeId: p.assigneeId, previousId: p.previousId }) }; });
}
export async function editCase(env: Env, input: Record<string, unknown>, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planCaseEdit(tx, input); return { eventId: await appendEvent(tx, "case.edited", ctx, { caseId: p.caseId, changes: p.changes }) }; });
}
export async function resolveCase(env: Env, input: { caseId: number; resolution: string }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planResolve(tx, input); return { eventId: await appendEvent(tx, "case.resolved", ctx, { caseId: p.caseId }, p.resolution) }; });
}

// ---- assets and maintenance (assets.ts, docs/decisions/assets.md) ---------------------------------------------------------------------------------------------------------------------------------
export async function registerAsset(env: Env, input: AssetInput, ctx: Ctx): Promise<{ assetId: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const v = await planAsset(tx, input);
    const eventId = await appendEvent(tx, "asset.registered", ctx, { ...v });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_asset (event_id) VALUES (?) RETURNING id", eventId);
    return { assetId: Number(row!.id), eventId };
  });
}
export async function serviceAsset(env: Env, input: { assetId: number; on: string; note?: string }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planService(tx, input); return { eventId: await appendEvent(tx, "asset.serviced", ctx, { ...p }) }; });
}
export async function editAsset(env: Env, input: Record<string, unknown>, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planAssetEdit(tx, input); return { eventId: await appendEvent(tx, "asset.edited", ctx, { assetId: p.assetId, changes: p.changes }) }; });
}
export async function retireAsset(env: Env, input: { assetId: number; reason: string }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planRetire(tx, input); return { eventId: await appendEvent(tx, "asset.retired", ctx, { assetId: p.assetId }, p.reason) }; });
}

// ---- time off and field capacity (capacity.ts, docs/decisions/field-capacity.md) ----------------------------------------------------------------------------------------------------------------
export async function recordTimeOff(env: Env, input: TimeOffInput, ctx: Ctx): Promise<{ timeOffId: number; eventId: number }> {
  return inTransaction(env, async (tx) => {
    const v = await planTimeOff(tx, input);
    const eventId = await appendEvent(tx, "timeoff.recorded", ctx, { ...v });
    const row = await one<{ id: number }>(tx, "INSERT INTO eng_timeoff (party_id, event_id) VALUES (?, ?) RETURNING id", v.partyId, eventId);
    return { timeOffId: Number(row!.id), eventId };
  });
}
export async function cancelTimeOff(env: Env, input: { timeOffId: number; reason: string }, ctx: Ctx): Promise<{ eventId: number }> {
  return inTransaction(env, async (tx) => { const p = await planTimeOffCancel(tx, input); return { eventId: await appendEvent(tx, "timeoff.cancelled", ctx, { timeOffId: p.timeOffId }, p.reason) }; });
}
