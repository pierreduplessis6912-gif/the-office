export { TrialObject } from "./trial";
import { businessProfile } from "./engine/business";
import { isWholeRefusal, type Refusal } from "./refusals";
import { checkContextRequest, contextFromHeader, parseContext } from "./context";
import { decisionOf, parseHistoryParams, readHistory, recordDecision, recordInteraction, recordUpload, resolveScope } from "./history";
import { agedCreditorsData, agedDebtorsData, customerReceivablesData, parseCustomerParam, parsePeriodParams, profitAndLossData } from "./reports-data";
import { withExperience } from "./experience";
import { followUpReply, tryFollowUp } from "./followup";
import { interpretedFor, tryMoonshot } from "./converse-moonshot";
import { tryReadLayer } from "./read-layer";
import { tryConverse } from "./converse";
import { handleMcp } from "./mcp";
import { taggingEnv } from "./mcp-tags";
import { listCreated, undoCall, undoTagged } from "./mcp-undo";
import { listChanges, revertChange } from "./mcp-changes";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { heldIdsOf, listHeld, mcpDecision } from "./mcp-pending";
import { actThroughApp } from "./mcp-act";
import { receiveUpload, uploadPage } from "./mcp-upload";
import { continueOAuthSignIn, handleOAuthRoute } from "./mcp-oauth-routes";
import { issueKey, listKeys, revokeKey } from "./mcp-keys";
import { analysisData, parseAnalysisParams } from "./analysis";
import { businessLapsed } from "./access";
import { bulkImportRoute, similarNameTracker } from "./imports";
import { INVOICE_COLUMNS, matchColumns, parseMoney, readCsv } from "./csv-import";
import { onboardingRoute } from "./onboarding";
import { atomically } from "./atomic";
import { contractForHeldType, executeThroughContract } from "./capability-contract";
import { actionModeRefusal, engineModeGate, isEngineMode } from "./engine/boundary";
import { handleWhatsapp } from "./engine/whatsapp";
import { handleSms } from "./engine/sms";
import { handleEmail } from "./engine/email";
import { handleEngineRoute } from "./engine/routes";
import { REPLAY, SENT_ONCE, sentOnce } from "./sent-once";
import { handleFaults, isFaultDoor } from "./fault-reports";
import { handleProblem, serverFailed } from "./app-problems";
import { withCards } from "./engine/held-card";
import { editHeld } from "./engine/held-edit";
import { CHANGED_SINCE, seenMark } from "./engine/seen";
import { handlePrintDoor, handleShareRevoke, handleSharedPage, handleSignedPrint, isPrintDoor, isShareRevokeDoor } from "./engine-print";
import { handleBrandLogo, isBrandLogoDoor } from "./engine-brand";
import { enginePriceListFile } from "./engine-list";
import { engineCapturePaper, engineMessagePaper } from "./engine-paper";
import { engineCaptureAudio, engineCaptureImage, engineEvidencePhoto, engineMessageFile } from "./engine-capture";
import { capAfter, capBefore, isCountable } from "./limits";
import { recordModelUsage } from "./usage";
import { takeSnapshot } from "./backup";
import { readOnlyRefusal } from "./freeze";
import { adminTargetBusiness, callBusiness, forwardToBusiness, routeRequest } from "./routing";
import { isBusinessId, lookupAccessForEmail, normaliseEmail } from "./directory";
import { answerShort, expand, isShortPath } from "./short-links";
import { cardOff, expandCard, isCardPath } from "./card-link";
import { expandPost, isPostPath } from "./post-link";
import { keepUpToDate } from "./engine/admin";
import { handleMarketing, handlePostLink, handlePublicPost, isPublicPost } from "./engine-post";
import { handlePlace } from "./map-place";
import { handleCardDoor, handleCardPhoto, handlePublicCard, isCardDoor, isCardPhotoDoor, isPublicCard } from "./engine-card";
import { handleJoinPost, handleSignupPost, handleUnknownAccount, maybeHandoverPage } from "./signup";
import { cancelledPage, createOrder, handleNotification, payPage, returnPage } from "./billing";
import { cardUpdatedPage, cardUpdatePage, plansPage, startPost } from "./plans";
import { addTeamMember, changeTeamRole, inviteTeamMember, listTeam, revokeTeamInvitation, setTeamMemberStatus, updateTeamProfile } from "./team";
import { handleSignInExchange, handleStepUpExchange, handleStepUpStart, signedInRedirect, stepUpCallback } from "./signin";
import { listDevices, revokeAllDevices, revokeDevice } from "./devices";
import { handleBackupDoor, isBackupDoor, watch } from "./watch";
import { changesBank, handlePush, isPushDoor, tellBankChanged, tellSaidPaid, tellOfAsk, tellOfWork, tellSaidYes } from "./push";
import { makeBusinessObject } from "./business-object";
import { adminTierOf, hashSource, recordAdminCall } from "./admin-gate";
import { runGuarded } from "./frontdoor";
import { composeReply } from "./intents/reply";
import { handlePayments } from "./intents/payments";
import { handleFactsAndNotes } from "./intents/facts-notes";
import { breakdown, instrumentEnv, mcpTimingPath, newTally, recordTiming, shouldRecordTiming } from "./timing";
import { handleOpeningStep } from "./intents/opening";
import { handleJobPricing } from "./intents/job-pricing";
import { handleProcurement } from "./intents/procurement";
import { handleSnagsAndLeads } from "./intents/snags-leads";
import { handleStock } from "./intents/stock";
import { handleOrderHolds, handleOrderRecords } from "./intents/order-admin";
import { resolveUploadCaption } from "./intents/upload-caption";
import { decideSupplierDocument } from "./intents/supplier-document";
import { Env, Extraction, HistoryTurn, LineItemWithTotal, ProcessResult, WorkObservationExtraction } from "./types";
import {
  arrayBufferToBase64,
  classifyDashboardIntent,
  containsBackwardReference,
  describeImage,
  extractIntent,
  extractMultipleIntents,
  extractSupplierInvoice,
  extractWorkObservation,
  resolveFollowUpEntity,
  splitIntoTopics,
  transcribe,
  classifyExpenseCategory,
} from "./ai";
import { listAudit, listPermissions, resetRole, setPermission } from "./permissions";
import { checkCrossRoleCollision, findExistingEntityByName, logInteractionEdge, reconcileCharacter, reconcileCustomer, reconcilePerson, reconcileCustomerForImport } from "./identity";
import { completeTask, getCompletedToday, getEmberCounts, getOpenTasks, nowInBusinessTimezone, recordWorkObservation, resolveScheduledDate, schedulingContinuation } from "./scheduler";
import { applyCharacterFact, applyStructuredFact, logCapture, runConsolidation } from "./memory";
import {
  authGate,
  checkIdempotencyKey,
  completeIdempotencyKey,
  runIdempotentMigration,
  corsHeadersFor,
  webSignInOriginAllowed,
  isCodeChallenge,
  readStepUpStart,
  minAppBuild,
  signDocumentPath,
  resolveCapabilities,
  getMemberContext,
  getJobScope,
  denyForRole,
  verifySession,
  getSessionToken,
  readSessionPayload,
  getCookie,
  base64UrlEncode,
  ROLE_CAPABILITIES,
  ENFORCE_CAPABILITIES,
  ACTION_TYPE_CAPABILITY,
  ROUTE_RULES,
  SIGNABLE_DOCUMENT_PATHS,
  intentCreationRefusal, refusalFromCreationMessage, isAdminPath, CUSTOMER_LINK_TTL_MS, signBillingToken } from "./auth";
import {
  buildDocumentResponse,
  checkForJobScopeAmendment,
  convertQuoteToInvoice,
  generateAgedCreditorsPdf,
  generateAgedDebtorsPdf,
  generateDocumentPdf,
  generateProfitAndLossPdf,
  generateStatementPdf,
  getAgedCreditorsReport,
  getCustomerFinancialSummary,
  getJobProfitability,
  getOpenDiscrepanciesForSupplier,
  getTrackedStockItems,
  holdForConfirmation,
  markLeadLost,
  recordExpense,
  addDeliveredItemsToStock,
  getDeliveryExceptions,
  getOutstandingOrderLines,
  proposeStockAdditions,
  recordDelivery,
  recordGoodsReceived,
  recordInvoice,
  recordPayment,
  recordQuotation,
  recordSupplierInvoice,
  recordSupplierPayment,
  recordVarianceDisposition,
  resolveCrossCaptureAttachment,
  resolveSnag,
  cancelPurchaseOrder,
  checkDeliveryUnits,
  deliveryUnitQuestion,
  duplicateInvoiceMessage,
  normalizeInvoiceReference,
  reopenPurchaseOrder,
  linkPurchaseOrderAndMoveCosts,
  classifyForSupplierInvoice,
  classifyForVarianceDisposition,
} from "./finance";
import { resolvePDFJS } from "pdfjs-serverless";
import { handleDebugRoute } from "./debug";
import { deliveryRecordedMessage } from "./documents";

// Second layer of defense against storing questions as facts — never
// trust intent classification alone for this, since it's been
// observed to misfire twice now, in two different storage paths
// (customer notes yesterday, life events today). A dumb, deterministic
// check can't be talked out of being right by an off day from the
// model. Not a replacement for the intent check — an extra one.
const QUESTION_STARTERS = [
  "what", "who", "when", "where", "why", "how", "do ", "does ", "did ",
  "is ", "are ", "was ", "were ", "can ", "could ", "would ", "should ",
];


// Real, careful, hand-rolled CSV parser - deterministic, no AI
// inference. Independently verified against 6 real edge cases (plain
// fields, a comma inside a quoted field, an escaped quote inside a
// quoted field, no trailing newline, an empty trailing field, CRLF
// line endings) before being placed here - a naive split(",") would
// have broken on the first two of those.
// Real, deterministic parser for Invoice Simple's "Payment details"
// column: "amount; date; method" per payment, multiple payments
// separated by |. Independently verified against every one of 295
// real rows in the actual uploaded export - the parsed sum matched
// the file's own "Paid" column exactly, with zero mismatches - before
// being placed here.
function parsePaymentDetails(raw: string): Array<{ amount: number; date: string | null; method: string | null }> {
  if (!raw || !raw.trim()) return [];
  return raw
    .split("|")
    .map((entry) => {
      const parts = entry.split(";").map((p) => p.trim());
      const amount = parseFloat(parts[0]);
      return { amount, date: parts[1] || null, method: parts[2] || null };
    })
    .filter((p) => !isNaN(p.amount));
}

// Real feature 2026-07-13 — the reusable core of what used to be the
// whole of processTranscript, now callable once per item in a
// multi-intent message instead of once per raw message. Internal
// logic is otherwise UNCHANGED from the single-intent version proven
// correct all session — this is a wrapping change, not a rewrite, to
// keep the real risk of this refactor as small as it can be.
async function processOneExtraction(
  env: Env,
  transcript: string,
  extraction: Extraction | null,
  history: HistoryTurn[],
  ctx: ExecutionContext,
  captureId: number | null,
  capabilities: string[],
  recordingUserEmail: string | null = null,
  chosenCustomerId: number | null = null
): Promise<{
  customer: { id: number; name: string; matched: boolean } | null;
  character: { id: number; name: string; matched: boolean } | null;
  pendingActionId: number | null;
  factPendingActionId: number | null;
  message: string;
  jobScopeIdForProjectResolution: number | null;
  // Real, new field, per direct instruction: the raw candidate list
  // for a genuinely multi-candidate ambiguous_person hold, so the
  // client can render a real picker instead of the names only ever
  // existing inside a prose sentence. null everywhere except the two
  // real ambiguous_person branches below.
  pendingCandidates: Array<{ id: number; name: string }> | null;
  pendingActionType: string | null;
  // Real, new field, per direct instruction: the real, structured
  // list of changed fields for a job_scope_amendment hold, so the
  // client has something concrete to show and tap-to-edit instead of
  // the values only ever existing inside prose. null for every other
  // type — the one type actually reviewed and given this treatment.
  // The real shape, as produced by checkForJobScopeAmendment. This used to be declared as { field, oldValue, newValue },
  // which is not what the function returns, and two "tolerated" type errors were exactly that disagreement.
  pendingChanges: Array<{ field: string; label: string; displayValue: string }> | null;
  // Present only where a segment creates TWO holds (an invoice held, then an amendment question returned instead): the
  // earlier one, which has no field of its own above. Absent everywhere else, so no other result is touched.
  alsoPending?: Array<{ id: number; type: string }>;
  refusals?: Refusal[];
}> {
  // Rewrite Phase 3, step 9: the opening step (who the sentence is about, and what may be done about them) lives in intents/opening.ts. It either
  // finishes the whole result (a refusal, an identity question, forget-last) or hands back the five values and the extraction the rest needs.
  const opening = await handleOpeningStep(env, ctx, { extraction, transcript, history, captureId, capabilities, recordingUserEmail, chosenCustomerId });
  if (!("opening" in opening)) return opening;
  extraction = opening.extraction;
  let { customer, character, pendingActionId, pendingActionType, canManageInvoicesForWrites } = opening;

  // Rewrite Phase 3, step 12: money said out loud (a customer paid, an expense, a payment to a supplier), each HELD for confirmation, lives in intents/payments.ts.
  const payments = await handlePayments(env, { extraction, transcript, customer, character, pendingActionId, pendingActionType });
  pendingActionId = payments.pendingActionId;
  pendingActionType = payments.pendingActionType;
  const { supplierPaymentNoSupplier } = payments;

  // Rewrite Phase 3, step 2: cancelling, reopening and linking an existing order (held actions) live in intents/order-admin.ts.
  const orderHoldsResult = await handleOrderHolds(env, { extraction, transcript, character, customer });
  if (orderHoldsResult && orderHoldsResult.pendingActionId !== null) {
    pendingActionId = orderHoldsResult.pendingActionId;
    pendingActionType = orderHoldsResult.pendingActionType;
  }

  // Rewrite Phase 3, step 6: procurement by dictation (purchase order, goods received, supplier invoice, variance disposition) lives in intents/procurement.ts.
  const procurementResult = await handleProcurement(env, { extraction, transcript, character, customer, recordingUserEmail });
  if (procurementResult && procurementResult.pendingActionId !== null) {
    pendingActionId = procurementResult.pendingActionId;
    pendingActionType = procurementResult.pendingActionType;
  }

  // Rewrite Phase 3, step 4: stock (register an item, usage, stocktake) lives in intents/stock.ts.
  const stockResult = await handleStock(env, { extraction, transcript });

  // Rewrite Phase 3, step 2: a supplier's statement and a unit conversion (recorded directly) live in intents/order-admin.ts.
  const orderRecordsResult = await handleOrderRecords(env, { extraction, transcript, character, recordingUserEmail });


  // Rewrite Phase 3, step 5: snags and leads (raise and resolve a snag, raise and lose a lead) live in intents/snags-leads.ts.
  const snagsLeadsResult = await handleSnagsAndLeads(env, { extraction, transcript, customer, captureId });

  // Rewrite Phase 3, step 8: job pricing by dictation (invoice and its job part, quotation, price scope, convert quote, work observation) lives in
  // intents/job-pricing.ts. It can finish the whole result early, find a customer the sentence did not name, and hold an action; the ten values the
  // reply code below reads come back under their original names.
  const jobPricing = await handleJobPricing(env, { extraction, transcript, customer, character, captureId, canManageInvoicesForWrites, pendingActionId, pendingActionType });
  if (jobPricing.terminal) return jobPricing.terminal;
  customer = jobPricing.customer;
  pendingActionId = jobPricing.pendingActionId;
  pendingActionType = jobPricing.pendingActionType;
  const jobState = jobPricing.state!;

  // Rewrite Phase 3, step 11: facts, notes and reminders (what a sentence leaves behind besides its main effect) live in intents/facts-notes.ts.
  const { factPendingActionId, sensitiveKind, sensitiveFactRefused, sensitiveNoteKeptOut } = await handleFactsAndNotes(env, ctx, { extraction, transcript, capabilities, customer, character });

  // Rewrite Phase 3, step 13: what the person is told lives in intents/reply.ts. Everything the steps above decided goes in; one message comes out.
  const refusals: Refusal[] = [];
  const message = await composeReply(env, {
    refusals,
    extraction, transcript, history, capabilities, customer, character, pendingActionId, pendingActionType, supplierPaymentNoSupplier,
    facts: { factPendingActionId, sensitiveKind, sensitiveFactRefused, sensitiveNoteKeptOut },
    jobPricing: jobState,
    orderHoldsResult, procurementResult, stockResult, orderRecordsResult, snagsLeadsResult,
  });

  return {
    customer,
    character,
    pendingActionId,
    factPendingActionId,
    message,
    jobScopeIdForProjectResolution: jobState.workObservationResult?.jobScopeId ?? jobState.jobScopeIdForPricing ?? null,
    pendingCandidates: null,
    pendingActionType: pendingActionType,
    pendingChanges: null,
    ...(refusals.length > 0 ? { refusals } : {}),
  };
}
// through processOneExtraction, same result. The only real difference
// for a single-topic message is the one extra split-check call.
// A held action that REPLAYS its original dictation (a name that collides with someone who does the work, or that sounds like
// someone already on file) is answered later by whoever opens it, and the replay runs with THAT person's permissions. If they
// could not have dictated the original, the old behaviour was to consume the question, create the customer or person, and
// let the replay be refused, so the owner's payment was silently lost (found by the characterization recordings 2026-10-04).
// Now the question is put back untouched and the answerer is told why.
async function refuseReplayIfNotPermitted(
  request: Request,
  env: Env,
  actionId: number,
  extraction: Extraction | null
): Promise<Response | null> {
  const { capabilities } = await resolveCapabilities(request, env);
  const refusal = intentCreationRefusal(extraction?.intent, capabilities);
  if (!refusal) return null;
  await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'pending' WHERE id = ?").bind(actionId).run();
  return Response.json(
    { error: refusal, detail: "This question holds something you may not record, so it was left for someone who can answer it." },
    { status: 403 }
  );
}

// A claimed action (marked 'processing' so two taps cannot both run) must go back to 'pending' on every early return that did
// not complete it. A missing or invalid choice used to return a 400 without doing so, which left the question 'processing' for
// ever: the next answer, even a correct one, was told "action already processing" (found 2026-10-04).
async function releaseClaim(env: Env, actionId: number): Promise<void> {
  await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'pending' WHERE id = ?").bind(actionId).run();
}

async function processTranscript(
  env: Env,
  transcript: string,
  ctx: ExecutionContext,
  history: HistoryTurn[] = [],
  source: string = "text",
  r2Key: string | null = null,
  capabilities: string[] = ROLE_CAPABILITIES.owner,
  recordingUserEmail: string | null = null,
  onCapture?: (id: number | null) => void,
  onHeldFacts?: (ids: number[]) => void   // like onCapture: lets a caller learn the held FACT actions (a detail about a customer) WITHOUT them being added to the reply
): Promise<ProcessResult> {
  const captureId = await logCapture(env, transcript, source, r2Key);
  onCapture?.(captureId);   // lets a caller learn the capture id WITHOUT it being added to the reply

  const items = await extractMultipleIntents(env, transcript);

  const results: Array<{
    customer: { id: number; name: string; matched: boolean } | null;
    character: { id: number; name: string; matched: boolean } | null;
    pendingActionId: number | null;
    factPendingActionId: number | null;
    message: string;
    jobScopeIdForProjectResolution: number | null;
    pendingCandidates: Array<{ id: number; name: string }> | null;
    pendingActionType: string | null;
    pendingChanges: Array<{ field: string; label: string; displayValue: string }> | null;
    alsoPending?: Array<{ id: number; type: string }>;
    refusals?: Refusal[];
  }> = [];

  for (const item of items) {
    // A later part that is only "schedule for the 17th" is read as scheduling, in code (see schedulingContinuation).
    const continuation = item.extraction ? schedulingContinuation(item.segment, item.extraction, results, nowInBusinessTimezone()) : null;
    const outcome = await processOneExtraction(env, item.segment, continuation ?? item.extraction, history, ctx, captureId, capabilities, recordingUserEmail);
    results.push(outcome);
  }

  // Real fix 2026-07-25, found live — Layer 2's cross-capture
  // attachment (the ask-when-2-plus rung included) is deliberately
  // resolved here, only now that every real segment of this whole
  // message has been processed and same-breath assembly has already
  // had its full, complete chance to group whatever it's going to
  // group. Doing this per-segment, inside recordWorkObservation
  // itself, was the real bug: the first segment of a multi-segment
  // message could find an open project and attach to it before its
  // own real sibling — which should have formed a brand new project
  // together with it — ever existed to correct that. Only job scopes
  // that are still genuinely undecided (project_id null) at this
  // point get resolved; anything same-breath assembly already handled
  // is left untouched.
  const jobScopeIdsToResolve = [
    ...new Set(results.map((r) => r.jobScopeIdForProjectResolution).filter((id): id is number => id !== null)),
  ];
  const projectResolutionMessages: string[] = [];
  const projectResolutionActionIds: number[] = [];
  for (const jsId of jobScopeIdsToResolve) {
    const scope = await env.OFFICE_DB.prepare("SELECT project_id, customer_id FROM job_scopes WHERE id = ?")
      .bind(jsId)
      .first<{ project_id: number | null; customer_id: number | null }>();
    if (scope && scope.project_id === null && scope.customer_id !== null) {
      const resolved = await resolveCrossCaptureAttachment(env, jsId, scope.customer_id);
      if (resolved.pendingProjectChoice) {
        const { pendingActionId: ppId, candidates } = resolved.pendingProjectChoice;
        projectResolutionMessages.push(
          `This customer has ${candidates.length} open projects (${candidates.join(", ")}) — which one is job scope #${jsId}? (action #${ppId})`
        );
        projectResolutionActionIds.push(ppId);
      }
    }
  }

  // Real, deterministic merge — never another AI call to summarize,
  // which would just reintroduce the exact relevance-judgment risk
  // Principle 24 already had to correct once tonight. Each segment's
  // own message already says the real, complete thing that happened
  // to it; multiple segments just get joined, not resynthesized.
  const message =
    (results.length === 1
      ? results[0].message
      : results.map((r) => `- ${r.message}`).join("\n")) +
    (projectResolutionMessages.length > 0 ? "\n" + projectResolutionMessages.join("\n") : "");

  const pendingActions: Array<{ id: number; type: string | null }> = [
    ...results.flatMap((r) => (r.pendingActionId !== null ? [{ id: r.pendingActionId, type: r.pendingActionType }] : [])),
    ...results.flatMap((r) => r.alsoPending ?? []),
    ...projectResolutionActionIds.map((id) => ({ id, type: "project_ambiguity" as string | null })),
  ];
  const pendingActionIds = pendingActions.map((a) => a.id);
  const factPendingActionIds = results.map((r) => r.factPendingActionId).filter((id): id is number => id !== null);
  onHeldFacts?.(factPendingActionIds);
  const primary = results[0];
  // Structured role refusals (refusals.ts), kept only where some segment refused. "whole" when EVERY segment refused and nothing else was added to the message; otherwise "part".
  const allRefusals: Refusal[] = results.flatMap((r) => r.refusals ?? []).slice(0, 10);
  const refusalScope: "whole" | "part" = results.every((r) => (r.refusals ?? []).some(isWholeRefusal)) && projectResolutionMessages.length === 0 ? "whole" : "part";

  const embers = await getEmberCounts(env);
  return {
    extraction: items[0]?.extraction ?? null,
    extractionRaw: items[0]?.raw ?? null,
    extractionRawText: items[0]?.rawText ?? null,
    customer: results.find((r) => r.customer)?.customer ?? primary?.customer ?? null,
    pendingActionId: pendingActionIds[0] ?? null,
    pendingActionIds,
    pendingActions,
    factPendingActionId: factPendingActionIds[0] ?? null,
    message,
    rewrittenQuery: transcript,
    embers,
    // Real, new field, per direct instruction: the raw candidate list
    // for a genuinely multi-candidate ambiguous_person hold, so the
    // client can render a real picker. Same "primary result" pattern
    // already used for customer above — the common real case is one
    // ambiguous hold in an otherwise simple message, not several.
    pendingCandidates: primary?.pendingCandidates ?? null,
    // Real, new field, per direct instruction: the real pending_actions
    // type string, same "primary result" pattern as customer and
    // pendingCandidates above — so the client can grade its own
    // confirm/reject gesture by real stakes.
    pendingActionType: primary?.pendingActionType ?? null,
    // Real, new field, per direct instruction: the real, structured
    // changed-field list for a job_scope_amendment hold, same
    // "primary result" pattern as everything else above.
    pendingChanges: primary?.pendingChanges ?? null,
    ...(allRefusals.length > 0 ? { refusals: allRefusals, refusalScope } : {}),
  };
}

// Real, new, per direct instruction — structured logging with a real
// request correlation ID. Cloudflare's live log stream already exists
// (used directly, by hand, many times tonight to debug a live issue as
// it happened) — this doesn't replace that, it makes it genuinely
// searchable afterward instead of only useful if someone happened to
// be watching at the exact moment something broke. One real JSON shape
// per line, not an ad-hoc string, specifically so a real log platform
// (or a plain text search) can filter by requestId and see every line
// from one real request together, even when Cloudflare interleaves
// many concurrent requests in the same stream.
function log(level: "info" | "error", requestId: string, message: string, fields?: Record<string, unknown>): void {
  const line = { timestamp: new Date().toISOString(), level, requestId, message, ...fields };
  if (level === "error") {
    console.error(JSON.stringify(line));
  } else {
    console.log(JSON.stringify(line));
  }
}

async function handleRequest(request: Request, env: Env, ctx: ExecutionContext, requestId: string): Promise<Response> {
  // A read-only freeze (the final copy of a migration): refuse anything that would change data. Off unless READ_ONLY is "1".
  const frozen = readOnlyRefusal(request, env);
  if (frozen) return frozen;
    const url = new URL(request.url);

    // Inside handleRequest, not the outer fetch wrapper, so a 401/403
    // still passes through the wrapper and picks up CORS headers — the
    // web preview shows a readable "sign in required" instead of an
    // opaque blocked-by-CORS failure.
    const gate = await authGate(request, env, url);
    if (gate) return gate;

    // The engine / legacy BOUNDARY (worker/src/engine/boundary.ts, branch engine-phase1): in an engine business every legacy business-write route is refused here, before it runs, and in a legacy
    // business the engine's own routes are. Everything the engine does not touch (reads, the platform routes, the held-action lifecycle) falls through unchanged.
    const modeGate = await engineModeGate(request, env, url);
    if (modeGate) return modeGate;
    // Sent twice, done once (sent-once.ts): behind the gates, so an answer that was kept is only given to somebody who may still ask for it.
    if (request.headers.has(SENT_ONCE)) { const once = await sentOnce(request, env, (again) => handleRequest(again, env, ctx, requestId)); if (once) return once; }
    // A ten-minute printed page, opened by a signed link (the Worker's gate has already checked the signature against this exact path): no sign-in, the link carries who it was made for (engine/print-door.ts).
    if (request.method === "GET" && /^\/engine\/print\/[A-Za-z0-9_-]+\/pdf$/.test(url.pathname)) return handleSignedPrint(env, url);
    // A customer's page, opened by a 60-day signed link: one document, no sign-in, nothing about who made it (engine/print-door.ts).
    // A POST is the one thing they can say there: which option of a quotation they would like (engine/quote-door.ts).
    if ((request.method === "GET" || (request.method === "POST" && (url.searchParams.has("choose") || url.searchParams.has("paid") || url.searchParams.get("work") === "1"))) && /^\/engine\/share\/[A-Za-z0-9_-]+\/pdf$/.test(url.pathname)) return handleSharedPage(env, url, request.headers.get("User-Agent"), { method: request.method, short: request.headers.get("X-Short-Link"), said: (id) => ctx.waitUntil(tellSaidYes(env, id).catch(() => 0)), form: () => request.formData(), paid: (id) => ctx.waitUntil(tellSaidPaid(env, id).catch(() => 0)), work: (id, said) => ctx.waitUntil(tellOfWork(env, id, said).catch(() => 0)) });
    // The business card, opened by its own address (card-link.ts): no sign-in, and only what the business chose to show (engine-card.ts).
    if (request.method === "GET" && isPublicCard(url.pathname)) return handlePublicCard(env, url);
    // The page behind a post of finished work (post-link.ts): no sign-in; only photos the customer agreed to, and a request for a quote (engine-post.ts).
    if ((request.method === "GET" || request.method === "POST") && isPublicPost(url.pathname)) return handlePublicPost(request, env, url, (a, jobId) => ctx.waitUntil(tellOfAsk(env, a, jobId).then(() => undefined, () => undefined)));
    if (url.pathname === "/channels/sms") return handleSms(request, env);   // the provider's own calls: signed, checked by the door itself (engine/sms.ts)
    if (url.pathname === "/channels/whatsapp") return handleWhatsapp(request, env);   // Meta's own calls: signed, checked by the door itself (engine/whatsapp.ts)
    if (url.pathname === "/engine" || url.pathname.startsWith("/engine/")) {
      const engineMember = await getMemberContext(request, env);
      if (!engineMember) return Response.json({ error: "sign in required" }, { status: 401 });
      await keepUpToDate(env);   // staging only: what new code can do (engine/admin.ts)
      if (isShareRevokeDoor(url.pathname)) return handleShareRevoke(request, env, { email: engineMember.email, caps: engineMember.caps });   // stop a customer link (engine-print.ts)
      if (request.method === "GET" && url.pathname === "/engine/marketing") return handleMarketing(env, { email: engineMember.email, caps: engineMember.caps });   // every finished job, and what was shown of it (engine-post.ts)
      if (request.method === "GET" && url.pathname === "/engine/marketing/link") return handlePostLink(env, url, { email: engineMember.email, caps: engineMember.caps });   // the address in a post (engine-post.ts)
      if (request.method === "GET" && isCardDoor(url.pathname)) return handleCardDoor(env, url, { email: engineMember.email, caps: engineMember.caps });   // the business card and its address (engine-card.ts)
      if (request.method === "GET" && isBackupDoor(url.pathname)) return handleBackupDoor(env, { caps: engineMember.caps });   // is it copied, and is anything wrong (watch.ts)
      if (isFaultDoor(url.pathname)) return handleFaults(request, env, url, { email: engineMember.email, caps: engineMember.caps });   // what a person says is wrong, with the picture of that page (fault-reports.ts)
      if (url.pathname === "/engine/problem" && request.method === "POST") return handleProblem(request, env);   // a screen that broke says so itself, with nothing of the business in it (app-problems.ts)
      if (request.method === "GET" && url.pathname === "/engine/business/place") return handlePlace(url, { email: engineMember.email, caps: engineMember.caps }, async () => (await businessProfile(env)).mapPin ?? null);   // the spot a pasted map link stands for, and streets while somebody types (map-place.ts, map-suggest.ts)
      if (isCardPhotoDoor(url.pathname)) return handleCardPhoto(request, env, { email: engineMember.email, caps: engineMember.caps });   // the photo of their own printed card (engine-card.ts)
      if (isBrandLogoDoor(url.pathname)) return handleBrandLogo(request, env, { email: engineMember.email, caps: engineMember.caps });   // the logo picture (engine-brand.ts)
      if (request.method === "GET" && isPrintDoor(url.pathname)) return handlePrintDoor(env, url, { email: engineMember.email, caps: engineMember.caps });   // a printed page, or a link to one (engine-print.ts)
      if (url.pathname === "/engine/inbox/file" && request.method === "GET") return engineMessageFile(env, { email: engineMember.email, caps: engineMember.caps }, url);   // the kept voice note or photo (engine-capture.ts)
      if (url.pathname === "/engine/evidence" && request.method === "GET") return engineEvidencePhoto(env, { email: engineMember.email, caps: engineMember.caps }, url);   // a photo on a delivery (engine-capture.ts)
      if (url.pathname === "/engine/capture/paper" && request.method === "POST") return engineCapturePaper(request, env, { email: engineMember.email, caps: engineMember.caps });   // the pages of one paper (engine-paper.ts)
      if (url.pathname === "/engine/price-lists/read" && request.method === "POST") return enginePriceListFile(request, { email: engineMember.email, caps: engineMember.caps });   // a supplier's price list, read and not kept (engine-list.ts)
      if (url.pathname === "/engine/inbox/paper" && request.method === "POST") return engineMessagePaper(request, env, { email: engineMember.email, caps: engineMember.caps });   // a message's file, filed as a paper (engine-paper.ts)
      if (url.pathname === "/engine/capture/audio" && request.method === "POST") return engineCaptureAudio(request, env, { email: engineMember.email, caps: engineMember.caps });   // voice (engine-capture.ts)
      if ((url.pathname === "/engine/capture/photo" || url.pathname === "/engine/capture/document") && request.method === "POST") return engineCaptureImage(request, env, { email: engineMember.email, caps: engineMember.caps }, url.pathname.endsWith("photo") ? "photo" : "document");
      return handleEngineRoute(request, env, url, { email: engineMember.email, caps: engineMember.caps });
    }


    if (url.pathname === "/" || url.pathname === "/health") {
      return Response.json({ status: "ok", service: "office-api", commit: env.GIT_SHA ?? null });
    }

    // Real, complete auth routes are implemented further down
    // (/auth/google/login, /auth/google/callback, /auth/me,
    // /auth/logout) — the placeholder that used to catch every
    // /auth/* path here has been removed; it was shadowing them.

    // --- Debug routes. Left in deliberately during this experimentation
    // phase. Strip these before anything resembling real customer data
    // goes through.
        // Every /debug and /admin route but one (119 of 120 -- the
    // one exception, /debug/reprocess, genuinely needs
    // processTranscript, which stays here; moving it too would
    // have meant a real circular import between this file and
    // debug.ts for the sake of one route, not worth the risk)
    // now lives in debug.ts, dispatched from one real function
    // call here instead of separate branches inline.
    const debugResponse = await handleDebugRoute(request, env, url, ctx);
    if (debugResponse) return debugResponse;


    if (url.pathname === "/debug/reprocess" && request.method === "GET") {
      const key = url.searchParams.get("key");
      if (!key) return Response.json({ error: "missing ?key=" }, { status: 400 });
      const object = await env.OFFICE_VAULT.get(key);
      if (!object) return Response.json({ error: "key not found in R2" }, { status: 404 });
      const audioBuffer = await object.arrayBuffer();

      const { transcript, transcriptionError } = await transcribe(env, audioBuffer);
      const processed = transcript ? await processTranscript(env, transcript, ctx, [], "voice", key) : null;

      return Response.json({ key, transcript, transcriptionError, ...processed });
    }

    // Real, read-only comparison, per direct instruction, before
    // committing anything about the live transcription path. Never
    // calls processTranscript — this must never be able to create or
    // touch a real record, the same discipline findExistingEntityByName
    // already follows for lookups. Runs the real, currently-live
    // base model and the untested whisper-large-v3-turbo +
    // initial_prompt path side by side against the same real, already-
    // stored audio, so the two can be judged on real evidence rather
    // than assumed. knownNames pulled fresh from D1 each call, not
    // hardcoded — a real, current list, same discipline as everything
    // else in this codebase that refuses to guess where a database
    // already has the answer.
    

    

    // Inspect the actual primary memory now — the KV blob for one
    // customer, not Vectorize (which lags behind, batched, on cron).
    

    // The write-back counterpart to /debug/customer-notes GET — for
    // correcting a KV entry directly (e.g. removing a fact that got
    // filed under the wrong entity) without needing wrangler access.
    // Deliberately generic (any key, any JSON value) rather than one
    // narrow "remove a fact" endpoint — the same reasoning as every
    // other debug tool here: general enough to be useful again, not
    // custom-built for one cleanup.
    

    // Debug counterpart to resolveFollowUpEntity, the closed-form
    // replacement for the abandoned prose-rewriting approach (see the
    // 2026-07-10 bug log in STATUS.md for why). Takes the same
    // {history, text} shape as /messages/text so a real drill-down
    // conversation can be replayed exactly.
    

    // Scoped cleanup for a customer row created in error (e.g. a
    // supplier that should have been a character) — removes the D1
    // row, its KV notes, and any pending_memory_flush entries so
    // nothing dangling gets embedded into Vectorize afterward. Not a
    // general SQL executor on purpose — this only ever does exactly
    // these three deletes, scoped to one customer id.
    

    // Same shape as delete-customer, for a character created in error
    // — e.g. a staff contact that fragmented off a supplier
    // relationship instead of staying attached to it. No
    // pending_memory_flush cleanup needed here: characters never
    // queue into Vectorize consolidation in the first place.
    

    // One-time schema init for the new tasks table (2026-07-10) — real,
    // demonstrated need: a checkable personal errand needs a done state
    // that the narrative life-event log never had, and guard()-confirmed
    // items already have their own done state (pending_actions.status)
    // that this deliberately doesn't duplicate. IF NOT EXISTS makes this
    // safe to call more than once.
    

    // Real feature 2026-07-11: the actual prerequisite for a future
    // [Call] ember action — tasks linked to a real customer/character
    // record, not just a loose name in text. Same idempotent ALTER
    // pattern as the captures FK migration.
    

    // Real feature 2026-07-11 — the first concrete piece of the
    // expense side of the accounting-capability roadmap. Deliberately
    // minimal: a bare table, no category, no VAT, no job linking yet.
    

    // Real feature 2026-07-12 — the real prerequisite for eventually
    // distinguishing cost of sales from operating expenses in a
    // formal P&L. Idempotent, same pattern as every other ALTER here.
    

    // Real feature 2026-07-12 — the real prerequisite for job
    // profitability (getJobProfitability). Idempotent, same pattern
    // as every other ALTER here.
    

    // Real feature 2026-07-12 — the real prerequisite for team
    // support: linking a job to who's actually assigned to do it.
    // Idempotent, same pattern as every other ALTER here.
    

    // Real feature 2026-07-13 — the operational HR primitive's real
    // schema, scoped deliberately: role, skill, qualification,
    // license, site permit. Medical records and disciplinary history
    // are explicitly not here — regulated, need real consent/access
    // thinking first, pinned separately in STATUS.md.
    

    // Real feature 2026-07-14 — step 2 of the phased auth scope
    // (Constitution Principles 25-27): Membership as a real, separate
    // entity, proven on this single existing instance before any
    // multi-instance routing exists. One membership per real Google
    // account per Office (UNIQUE on google_email) — Office x Person x
    // Role, exactly as designed, nothing inferred from an HR fact.
    

    // Real feature 2026-07-15 — Layer 1, Stage 0 (Constitution
    // Principle 28): the schema for real retry safety. key is the
    // primary key deliberately — it's what makes a genuine race
    // between two near-simultaneous requests with the same key safe,
    // since the database itself rejects the second INSERT rather than
    // needing an application-level lock.
    

    // Real feature 2026-07-17 (Constitution Principle 28's own
    // sequencing) — deliberately deferred until basic multi-line
    // totaling was proven correct, which it now is. SQLite has no
    // ADD COLUMN IF NOT EXISTS, so this is wrapped to stay safe to
    // re-run rather than fail if it's ever called twice.
    

    // Real feature 2026-07-20 (Layer 2 / Project design, verified via
    // the Fable 5 design pass): the concrete first step toward
    // same-breath Project assembly — a real, deterministic signal that
    // turned out not to exist in stored data despite the
    // infrastructure (captureId) already flowing through the whole
    // processing pipeline. This is the honest prerequisite, not the
    // whole design.
    

    // Real feature 2026-07-22 — Layer 2 (Project), same-breath
    // assembly. The first, fully-specified piece of the design pinned
    // in DECISIONS.md, built directly on the Fable 5 design pass
    // (verified and corrected the same night) and tonight's own
    // capture_id prerequisite.
    

    // Real feature 2026-07-22 — Layer 2 (Project): the real, missing
    // link back to the job scope a quotation or invoice was actually
    // priced from, closing the exact gap the Fable 5 design review
    // correctly identified in the Layer 2 design pin.
    

    // Real fix 2026-07-24 — found live: an invoice created via
    // convertQuoteToInvoice before this fix never carried forward its
    // source quotation's real job_scope_id, so it silently dropped
    // out of a project's real totals. A real, safe backfill — only
    // touches invoices genuinely missing the link but able to
    // recover it from their own quotation, idempotent and safe to
    // re-run.
    

    

    // Real, new endpoint, per direct instruction, part of the real
    // discoverability-plus-audit pass, third and final domain: projects
    // has been a real, working feature since 2026-07-22 (job scopes
    // linked through project_id, with a real total quoted/invoiced
    // value already computed) with no discoverable surface anywhere in
    // the app. Same real enriched shape as /debug/projects just above,
    // without the debug-only LIMIT — this is a real, production
    // endpoint, not a debug one. Read-only, deliberately: there's no
    // real "resolve" or "complete" action for a project anywhere in
    // this backend to wire up, unlike Snags or Leads — a project's own
    // completeness is implied by its job scopes', not tracked
    // separately, so building a UI action here would be inventing
    // capability that doesn't actually exist server-side.
    if (url.pathname === "/projects" && request.method === "GET") {
      const jobScope = await getJobScope(request, env);
      const { results: projects } = await env.OFFICE_DB.prepare(
        `SELECT p.id, p.customer_id, c.name as customer_name, p.description, p.created_at
         FROM projects p
         LEFT JOIN customers c ON c.id = p.customer_id
         WHERE (?2 = 0 OR p.customer_id IN (SELECT customer_id FROM job_scopes WHERE installer_id = ?1))
         ORDER BY p.created_at DESC`
      )
        .bind(jobScope.characterId, jobScope.scoped ? 1 : 0)
        .all();
      const enriched = await Promise.all(
        (projects as Array<{ id: number }>).map(async (project) => {
          const { results: jobScopes } = await env.OFFICE_DB.prepare(
            "SELECT id, description, capture_id, created_at FROM job_scopes WHERE project_id = ?"
          )
            .bind(project.id)
            .all();
          const totalQuoted = await env.OFFICE_DB.prepare(
            `SELECT COALESCE(SUM(q.amount), 0) as total FROM quotations q
             JOIN job_scopes js ON js.id = q.job_scope_id
             WHERE js.project_id = ?`
          )
            .bind(project.id)
            .first<{ total: number }>();
          const totalInvoiced = await env.OFFICE_DB.prepare(
            `SELECT COALESCE(SUM(i.amount), 0) as total FROM invoices i
             JOIN job_scopes js ON js.id = i.job_scope_id
             WHERE js.project_id = ?`
          )
            .bind(project.id)
            .first<{ total: number }>();
          return {
            ...project,
            totalQuoted: totalQuoted?.total ?? 0,
            totalInvoiced: totalInvoiced?.total ?? 0,
            jobScopes,
          };
        })
      );
      return Response.json({ projects: enriched });
    }

    // Real feature 2026-07-21 — closing a real, verified gap: tasks
    // only ever had open/done, no due time at all. Same
    // scheduled_date_raw/scheduled_date pattern already proven for
    // job_scopes, reused here rather than inventing a new one.
    

    // Real feature 2026-07-21 — closing a real, known gap with real,
    // concrete evidence behind it (Zululand Flooring genuinely
    // operates with VAT for some clients, not others), not
    // speculative. A customer's own standing exempt status now
    // overrides the business-wide VAT default entirely for their
    // documents.
    

    // Real feature 2026-07-21 — a real, urgent need: an active
    // two-year contract in its final stage, needing historical
    // reconciliation soon. A customer's real, standing retention
    // rate, plus the real, computed withheld amount stored on every
    // invoice it applies to.
    

    // Real feature 2026-07-21 — Purchase Orders, the first stage of
    // the real, three-way PO/GRN/Supplier Invoice design already
    // pinned in DECISIONS.md, built incrementally. supplier_id
    // references characters (suppliers), never customers — the same
    // isolation already proven for every other supplier relationship
    // in this project.
    

    // Real, new list endpoint for ERP mode's Suppliers module, per
    // ERP_MODE_ARCHITECTURE.md: same real search/pagination shape as
    // /debug/finance-list. Reuses the exact, already-proven document-
    // completeness status and line-item enrichment already verified
    // working in /debug/purchase-orders above - no new status logic
    // invented, just made searchable and paginated.
    

    

    // Real feature 2026-07-21 — Goods Received Notes, the second
    // stage of the real, three-way PO/GRN/Supplier Invoice design
    // pinned in DECISIONS.md.
    

    // Real feature 2026-07-21 — a separate migration since the table
    // already exists from earlier tonight; CREATE TABLE IF NOT EXISTS
    // alone won't add a new column to a table that's already there.
    // Real design decision: who actually recorded a delivery is now a
    // real, permanent, traceable fact.
    

    // Real feature 2026-07-24 — Variance Disposition, the real, first
    // piece of the design pinned in DECISIONS.md, reason codes
    // validated against real ERP research before being finalized.
    

    

    // Real feature 2026-07-25 — Consumables Stock, the idea-tank
    // review's first real, unlocked item, sequenced explicitly after
    // PO/GRN in the original design and built now that PO/GRN is real
    // and proven.
    

    

    // Real, new endpoint, per direct instruction, part of the real
    // discoverability-plus-audit pass — Stock, the fifth real domain.
    // Deliberately scoped to current levels only: the related
    // discrepancy-resolution piece (getOpenDiscrepanciesForSupplier,
    // recordVarianceDisposition) is naturally per-supplier, so it
    // belongs as a real extension of the existing Suppliers room, not
    // folded into this one — a separate, later piece of real work,
    // not built here. Reuses getTrackedStockItems directly, the exact
    // same function the debug endpoint above already calls.
    if (url.pathname === "/stock" && request.method === "GET") {
      const items = await getTrackedStockItems(env);
      return Response.json({ stockItems: items });
    }

    

    // Real feature 2026-07-25 — Snags, the smallest, most immediately
    // useful piece of the job-completion/warranty/snags design.
    if (url.pathname.match(/^\/debug\/pending-action\/\d+$/) && request.method === "GET") {
      const id = Number(url.pathname.split("/")[3]);
      const action = await env.OFFICE_DB.prepare(
        "SELECT id, type, payload, source_transcript, status FROM pending_actions WHERE id = ?"
      )
        .bind(id)
        .first();
      return Response.json({ action });
    }

    

    

    // Real, new endpoints, per direct instruction, part of the real
    // discoverability-plus-audit pass: snags has been a real, working
    // feature since 2026-07-25 (voice-only raise_snag/resolve_snag,
    // already tied into real retention release) with no discoverable
    // surface anywhere in the app — the exact class of gap named
    // earlier tonight. Reuses resolveSnag directly rather than
    // duplicating its logic — one real resolution path, whether it's
    // reached by voice or by a tap here.
    if (url.pathname === "/snags" && request.method === "GET") {
      const jobScope = await getJobScope(request, env);
      const { results } = await env.OFFICE_DB.prepare(
        `SELECT sn.id, sn.description, sn.status, sn.created_at, sn.resolved_at, sn.customer_id, c.name as customer_name
         FROM snags sn
         JOIN customers c ON c.id = sn.customer_id
         WHERE (?2 = 0 OR sn.customer_id IN (SELECT customer_id FROM job_scopes WHERE installer_id = ?1))
         ORDER BY (sn.status = 'open') DESC, sn.created_at DESC`
      )
        .bind(jobScope.characterId, jobScope.scoped ? 1 : 0)
        .all();
      return Response.json({ snags: results });
    }

    if (url.pathname.match(/^\/snags\/\d+\/resolve$/) && request.method === "POST") {
      const id = Number(url.pathname.split("/")[2]);
      const snag = await env.OFFICE_DB.prepare("SELECT customer_id, status FROM snags WHERE id = ?")
        .bind(id)
        .first<{ customer_id: number; status: string }>();
      if (!snag) {
        return Response.json({ error: "no such snag" }, { status: 404 });
      }
      if (snag.status === "resolved") {
        return Response.json({ error: "already resolved" }, { status: 400 });
      }
      const jobScope = await getJobScope(request, env);
      if (jobScope.scoped) {
        const ownsJob = await env.OFFICE_DB.prepare(
          "SELECT 1 FROM job_scopes WHERE installer_id = ? AND customer_id = ? LIMIT 1"
        )
          .bind(jobScope.characterId, snag.customer_id)
          .first();
        if (!ownsJob) return denyForRole();
      }
      const result = await resolveSnag(env, id, snag.customer_id);
      return Response.json({ status: "resolved", ...result });
    }

    // Real feature 2026-07-25 — the lead/enquiry stage, the fourth
    // real gap named from the full lead-to-warranty lifecycle walk.
    

    

    // Real, new endpoints, per direct instruction, part of the real
    // discoverability-plus-audit pass: leads has been a real, working
    // feature since 2026-07-25 (voice-only, with a real, automatic
    // enquired -> quoted transition once a real quotation is recorded
    // for the same name) with no discoverable surface anywhere in the
    // app. Reuses markLeadLost directly rather than duplicating its
    // logic — one real path, whether it's reached by voice or a tap.
    if (url.pathname === "/leads" && request.method === "GET") {
      const { results } = await env.OFFICE_DB.prepare(
        `SELECT id, name, interest, source, status, customer_id, created_at FROM leads
         ORDER BY (status IN ('enquired', 'quoted')) DESC, created_at DESC`
      ).all();
      return Response.json({ leads: results });
    }

    if (url.pathname.match(/^\/leads\/\d+\/mark-lost$/) && request.method === "POST") {
      const id = Number(url.pathname.split("/")[2]);
      const lead = await env.OFFICE_DB.prepare("SELECT status FROM leads WHERE id = ?").bind(id).first<{ status: string }>();
      if (!lead) {
        return Response.json({ error: "no such lead" }, { status: 404 });
      }
      if (lead.status === "lost") {
        return Response.json({ error: "already marked lost" }, { status: 400 });
      }
      await markLeadLost(env, id);
      return Response.json({ status: "lost" });
    }

    // The permission grid (2026-10-04, per direct instruction): the owner switches a role's capabilities on and off.
    // Owner only, by ROUTE_RULES in auth.ts (nothing a restricted role holds includes can_manage_settings). PATCH, not PUT,
    // to match every other update here and the allowed methods in the CORS headers.
    // The owner's own team (team.ts): list, add, change a role, deactivate, reactivate. Owner only: every route needs can_invite_members (ROUTE_RULES in auth.ts), which no other role can ever hold. The handlers learn who is acting from the
    // session, so "yourself" and "who added them" are real.
    // The owner's read-only keys for outside assistants (mcp-keys.ts; MCP_ARCHITECTURE.md). Owner only (can_invite_members, which can never be granted to another role). A key is in the answer to POST ONCE and nowhere else: only its hash is stored, and the list never shows it.
    // The read-only MCP endpoint (mcp.ts): opened by its own key, never by a session. The gate has already refused a request with no well-formed key; the handler verifies the key on every call.
    // The upload link an assistant asked for (mcp-upload.ts): the page, and the file, both behind a signed link for one ticket. The file is handed to the app's own photo or document route.
    if (url.pathname.match(/^\/upload\/\d+$/) && request.method === "GET") return uploadPage(env, Number(url.pathname.split("/")[2]), `${url.pathname}${url.search}`);
    if (url.pathname.match(/^\/upload\/\d+$/) && request.method === "POST") return receiveUpload(env, request, Number(url.pathname.split("/")[2]), (sink) => (inner) => serveRequest(inner, taggingEnv(env, sink), ctx));

    if (url.pathname === "/mcp") {
      // The one thing an assistant with a write key may do is tell The Office something, through the SAME pipeline as a typed message, with the member's own capabilities (mcp.ts, stage 2).
      let captureId: number | null = null;
      return handleMcp(request, env, {
        // The assistant's confirm or reject goes through the app's OWN route (mcp-act.ts), so the app's own rules, atomic write and decision log all apply.
        act: (kind, actionId, who) => actThroughApp(env, (inner) => serveRequest(inner, env, ctx), request.url, kind, actionId, who),
        tell: async (text, who, sink) => { captureId = null; let factIds: number[] = []; const r = await processTranscript(taggingEnv(env, sink), text, ctx, [], "text", null, who.capabilities, who.email, (id) => { captureId = id; }, (ids) => { factIds = ids; }); return { message: r.message, pendingActionIds: heldIdsOf(r.pendingActionIds, factIds), captureId }; } });
    }
    if (url.pathname === "/mcp-keys" && request.method === "GET") {
      return Response.json({ keys: await listKeys(env) });
    }
    if (url.pathname === "/mcp-keys" && request.method === "POST") {
      if (env.MCP === "off") return Response.json({ error: "Keys for outside assistants are switched off." }, { status: 409 });
      if (!isBusinessId(env.BUSINESS_ID)) return Response.json({ error: "Keys need a business of their own." }, { status: 409 });
      const asked = (await request.json().catch(() => null)) as { label?: unknown; email?: unknown; scope?: unknown } | null;
      const { email: issuer } = await resolveCapabilities(request, env);
      const made = await issueKey(env, { businessId: env.BUSINESS_ID, email: asked?.email ?? issuer, label: asked?.label, createdBy: issuer, ...(asked && "scope" in asked ? { scope: asked.scope } : {}) });
      if (!made.ok) return Response.json({ error: made.error }, { status: 400 });
      return Response.json({ id: made.id, key: made.key, label: made.label, email: made.email, shownOnce: true, note: "Copy this key now. It cannot be shown again: if it is lost, revoke it and issue another." }, { status: 201, headers: { "Cache-Control": "no-store" } });
    }
    // What connected assistants created, and the owner's undo of it (mcp-undo.ts; MCP_ARCHITECTURE.md). Owner only (can_invite_members). Works even when MCP is switched off, so the owner can always clean up. The undo is by the TAG's id, never a bare record id.
    if (url.pathname === "/mcp-created" && request.method === "GET") {
      const limit = Number(url.searchParams.get("limit") ?? 50);
      return Response.json({ items: await listCreated(env, limit), changes: await listChanges(env, limit), held: await listHeld(env, limit) });
    }
    if (url.pathname === "/mcp-created/undo" && request.method === "POST") {
      const asked = (await request.json().catch(() => null)) as { id?: unknown; call_id?: unknown; change_id?: unknown } | null;
      const { email: undoer } = await resolveCapabilities(request, env);
      if (asked && "change_id" in asked && !("id" in asked) && !("call_id" in asked)) {
        const reverted = await revertChange(env, asked.change_id, undoer ?? "owner");
        if (reverted.ok) return Response.json(reverted);
        return Response.json(reverted, { status: reverted.reason === "not_found" ? 404 : reverted.reason === "error" ? 500 : 409 });
      }
      if (asked && "call_id" in asked && !("id" in asked)) {
        const done = await undoCall(env, asked.call_id, undoer ?? "owner");
        if (!done.found) return Response.json({ error: "That is not something a connected assistant created." }, { status: 404 });
        return Response.json({ results: done.results });
      }
      const result = await undoTagged(env, asked?.id, undoer ?? "owner");
      if (result.ok) return Response.json(result);
      return Response.json(result, { status: result.reason === "not_found" ? 404 : result.reason === "error" ? 500 : 409 });
    }
    if (url.pathname === "/mcp-keys/revoke" && request.method === "POST") {
      const asked = (await request.json().catch(() => null)) as { id?: unknown } | null;
      if (typeof asked?.id !== "string" || !/^[0-9a-f]{16}$/.test(asked.id)) return Response.json({ error: "id must be the 16-character key id." }, { status: 400 });
      const done = await revokeKey(env, asked.id);
      return done.found ? Response.json({ revoked: true, id: asked.id }) : Response.json({ error: "No such key." }, { status: 404 });
    }
    if (url.pathname === "/team" && request.method === "GET") {
      return Response.json(await listTeam(env));
    }
    if (url.pathname === "/team" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as { email?: unknown; role?: unknown } | null;
      const { email: actor } = await resolveCapabilities(request, env);
      const added = await addTeamMember(env, actor ?? "", body?.email, body?.role, body);
      return added.ok ? Response.json({ member: added.member, healed: added.healed ?? false }, { status: added.status }) : Response.json({ error: added.error }, { status: added.status });
    }
    // The link to the plans page for an owner signed in to the app: made for THEIR address and THIS business, short-lived. Owner only (can_manage_settings).
    if (url.pathname === "/billing/plans-link" && request.method === "POST") {
      const { email: who } = await resolveCapabilities(request, env);
      if (!who) return Response.json({ error: "sign in required" }, { status: 401 });
      if (!env.BUSINESS_ID) return Response.json({ error: "not available" }, { status: 404 });   // the original single-business mode has no directory to pay for
      return Response.json({ url: `${url.origin}/billing/plans?t=${encodeURIComponent(await signBillingToken(env, who, env.BUSINESS_ID))}` });
    }

    // Choosing a plan: an ORDER whose amount comes from our own price table, and the address of the page that sends the owner to PayFast. Owner only (can_manage_settings). Nothing changes until PayFast's notification is confirmed.
    if (url.pathname === "/billing/checkout" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as { plan?: unknown; interval?: unknown; seats?: unknown } | null;
      const { email: payer } = await resolveCapabilities(request, env);
      const made = await createOrder({ ...env, OFFICE_DB: (env.SHARED_DB ?? env.OFFICE_DB) as D1Database }, { businessId: env.BUSINESS_ID, payerEmail: payer, plan: body?.plan, interval: body?.interval, seats: body?.seats });
      return made.ok
        ? Response.json({ orderId: made.order.id, amountCents: made.order.amountCents, itemName: made.order.itemName, payUrl: `${url.origin}/billing/pay?order=${made.order.id}` }, { status: 201 })
        : Response.json({ error: made.error }, { status: made.status });
    }

    // Inviting (the person accepts on sign-in), and withdrawing an invitation. Owner only, like the rest.
    if (url.pathname === "/team/invite" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as { email?: unknown; role?: unknown } | null;
      const { email: actor } = await resolveCapabilities(request, env);
      const invited = await inviteTeamMember(env, actor ?? "", body?.email, body?.role, body);
      return invited.ok ? Response.json({ invitation: invited.invitation }, { status: invited.status }) : Response.json({ error: invited.error }, { status: invited.status });
    }
    if (url.pathname.match(/^\/team\/invitations\/\d+\/revoke$/) && request.method === "POST") {
      const { email: actor } = await resolveCapabilities(request, env);
      const revoked = await revokeTeamInvitation(env, actor ?? "", url.pathname.split("/")[3]);
      return revoked.ok ? Response.json({ revoked: true }, { status: revoked.status }) : Response.json({ error: revoked.error }, { status: revoked.status });
    }

    // A member's PERSON: first name and surname, and the profile (nickname, phone, strengths). Owner only. (team.ts updateTeamProfile)
    if (url.pathname.match(/^\/team\/\d+\/profile$/) && request.method === "PATCH") {
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      const { email: actor } = await resolveCapabilities(request, env);
      const updated = await updateTeamProfile(env, actor ?? "", url.pathname.split("/")[2], body);
      return updated.ok ? Response.json({ member: updated.member }, { status: updated.status }) : Response.json({ error: updated.error }, { status: updated.status });
    }

    // One condition per route (not one combined pattern) so the route policy can see each of them and pin that only an owner reaches it.
    if (url.pathname.match(/^\/team\/\d+$/) && request.method === "PATCH") {
      const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
      const { email: actor } = await resolveCapabilities(request, env);
      const changed = await changeTeamRole(env, actor ?? "", url.pathname.split("/")[2], body?.role);
      return changed.ok ? Response.json({ member: changed.member }, { status: changed.status }) : Response.json({ error: changed.error }, { status: changed.status });
    }
    if (url.pathname.match(/^\/team\/\d+\/deactivate$/) && request.method === "POST") {
      const { email: actor } = await resolveCapabilities(request, env);
      const changed = await setTeamMemberStatus(env, actor ?? "", url.pathname.split("/")[2], false);
      return changed.ok ? Response.json({ member: changed.member }, { status: changed.status }) : Response.json({ error: changed.error }, { status: changed.status });
    }
    if (url.pathname.match(/^\/team\/\d+\/reactivate$/) && request.method === "POST") {
      const { email: actor } = await resolveCapabilities(request, env);
      const changed = await setTeamMemberStatus(env, actor ?? "", url.pathname.split("/")[2], true);
      return changed.ok ? Response.json({ member: changed.member }, { status: changed.status }) : Response.json({ error: changed.error }, { status: changed.status });
    }
    if (url.pathname === "/settings/permissions" && request.method === "GET") {
      return Response.json(await listPermissions(env));
    }
    if (url.pathname === "/settings/permissions" && request.method === "PATCH") {
      const body = (await request.json().catch(() => null)) as { role?: unknown; capability?: unknown; granted?: unknown } | null;
      if (!body || typeof body !== "object") return Response.json({ error: "Send a role, a permission and true or false." }, { status: 400 });
      const { email } = await resolveCapabilities(request, env);
      const result = await setPermission(env, body?.role, body?.capability, body?.granted, email);
      return result.ok ? Response.json({ changed: result.changed, role: result.role }) : Response.json({ error: result.error }, { status: result.status });
    }
    if (url.pathname === "/settings/permissions/reset" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
      if (!body || typeof body !== "object") return Response.json({ error: "Send the role to reset." }, { status: 400 });
      const { email } = await resolveCapabilities(request, env);
      const result = await resetRole(env, body?.role, email);
      return result.ok ? Response.json({ changed: result.changed, reverted: result.reverted ?? 0, role: result.role }) : Response.json({ error: result.error }, { status: result.status });
    }
    if (url.pathname === "/settings/permissions/audit" && request.method === "GET") {
      return Response.json(await listAudit(env, Number(url.searchParams.get("limit") ?? 20)));
    }

    // Real feature 2026-07-24 — the real prerequisite for Aged
    // Creditors, mirroring the payments table exactly, just for
    // suppliers. Built in certain anticipation of a real, recurring
    // need (a monthly supplier statement), not speculative
    // completeness.
    

    

    

    // Real feature 2026-07-21 — Supplier Invoices, the third and
    // final stage of the real, three-way PO/GRN/Supplier Invoice
    // design pinned in DECISIONS.md.
    

    

    // Real fix 2026-07-21 — closing a real gap found incidentally
    // during PDF extraction testing: every PDF generator has always
    // expected a real business_profile row (id=1), and none ever
    // existed — every generated document silently showed "[Business
    // name not set]" instead. No route existed anywhere to actually
    // set it. A real UPSERT, keyed on the fixed singleton id every
    // other query already assumes.
    

    

    // Real feature 2026-07-25 — Corporate Stationary, the grounded
    // core: a real business logo, captured via photo upload during
    // onboarding rather than typed in by hand. Reuses the exact same
    // R2 storage pattern already proven for every other photo
    // ingested tonight — no new mechanism, just a new, dedicated use
    // of one already working.
    if (url.pathname === "/business-profile/logo" && request.method === "POST") {
      // Real fix, found live: the ALTER TABLE migration for this
      // column lived only inside the separate /debug/business-profile
      // route, which was never called again after the schema change —
      // the column genuinely didn't exist yet here, causing a real
      // SQL error on the UPDATE below. Run here too, idempotent and
      // safe to re-run, so this route never depends on another one
      // having been called first.
      await runIdempotentMigration(env, "ALTER TABLE business_profile ADD COLUMN logo_r2_key TEXT");
      const formData = await request.formData();
      const logo = formData.get("logo");
      if (!(logo instanceof File)) {
        return Response.json({ error: "missing logo file" }, { status: 400 });
      }
      const logoBuffer = await logo.arrayBuffer();
      const mimeType = logo.type || "image/png";
      const extension = mimeType.includes("jpeg") || mimeType.includes("jpg") ? "jpg" : "png";
      const key = `logos/business-logo-${Date.now()}.${extension}`;
      await env.OFFICE_VAULT.put(key, logoBuffer, { httpMetadata: { contentType: mimeType } });
      await env.OFFICE_DB.prepare(
        "INSERT INTO business_profile (id, logo_r2_key) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET logo_r2_key = excluded.logo_r2_key"
      )
        .bind(key)
        .run();
      return Response.json({ status: "saved", logoKey: key });
    }

    if (url.pathname === "/business-profile/logo" && request.method === "GET") {
      const profile = await env.OFFICE_DB.prepare("SELECT logo_r2_key FROM business_profile WHERE id = 1").first<{
        logo_r2_key: string | null;
      }>();
      if (!profile?.logo_r2_key) {
        return Response.json({ error: "no logo on file" }, { status: 404 });
      }
      const object = await env.OFFICE_VAULT.get(profile.logo_r2_key);
      if (!object) {
        return Response.json({ error: "logo file missing from storage" }, { status: 404 });
      }
      const buffer = await object.arrayBuffer();
      return new Response(buffer, {
        headers: { "Content-Type": object.httpMetadata?.contentType ?? "image/png" },
      });
    }

    // Real, safe debug route — checks the real R2 object's own
    // metadata (size, etc.) without serving the full body, to
    // diagnose whether a 0-byte result is an upload-side problem
    // (empty buffer stored) or a retrieve-side problem (stream not
    // returned correctly).
    

    // Real, new, per direct instruction: linking a login to the installer
    // it actually is. A membership was only ever a Google email and a
    // role; "installers see their own jobs" needs to know that this login
    // is Liam.
    

    

    

    // Real, manual seed route until OAuth exists to create memberships
    // naturally through a real invite flow. Deliberately simple —
    // this is scaffolding to prove the schema and role map work, not
    // the real invite UX (which needs a real signed-in owner to
    // trigger it, matching the "Invite Sarah as our accountant"
    // conversational flow already designed, not yet built).
    

    // Real, needed now: a placeholder email used for early schema
    // testing needs correcting to a real, working Google account.
    

    

    

    // Real, new list endpoint for ERP mode's Tasks module. Same real
    // search/pagination shape as finance-list/suppliers-list. Tasks
    // link to either a customer or a character (never both, per the
    // real, existing schema) - joins whichever is actually set so the
    // list shows who/what a task relates to, not just its bare text.
    

    // Real, scoped action - marking a task done is a direct, human-
    // initiated action, not an edit to a financial record, so no
    // guard() question applies here the way it did for invoices.
    if (url.pathname.match(/^\/tasks\/\d+\/done$/) && request.method === "POST") {
      const taskId = Number(url.pathname.split("/")[2]);
      await env.OFFICE_DB.prepare("UPDATE tasks SET done = 1, completed_at = datetime('now') WHERE id = ?").bind(taskId).run();
      return Response.json({ status: "ok", id: taskId });
    }

    

    // The execution register's schema — see OFFICE_CONSTITUTION.md
    // Principle 16. Generic key/value on purpose: a future selection
    // type (quotation, invoice, task, a future department) never
    // needs a schema migration, just a new key.
    

    

    // Direct, tappable completion — no natural-language matching
    // needed. This is the real endpoint a future "tap to complete"
    // ember list would call.
    if (url.pathname.match(/^\/debug\/complete-task\/\d+$/) && request.method === "POST") {
      const id = Number(url.pathname.split("/")[3]);
      await completeTask(env, id);
      return Response.json({ status: "completed", id });
    }

    // Inspect a given day's life events directly — defaults to today.
    

    

    

    

    

    // Manual trigger for the same job the hourly cron runs — lets us
    // test consolidation and schema-candidate detection today instead
    // of waiting for the clock.
    

    

    // Real, scoped edit endpoint, per the real, reasoned decision:
    // voice remains the only way a document is born; this is purely
    // for editing a record that already exists. The human's
    // deliberate PATCH request is itself the guard() checkpoint - the
    // same real principle that already governs recordPayment/
    // recordInvoice, just satisfied by a direct human edit instead of
    // an AI-extracted confirm. Deliberately narrow: document-level
    // fields only (description, due_date, amount, retention_percent)
    // - not line items, a genuinely more complex, separate piece of
    // work given line_items is its own, normalized table.
    if (url.pathname.match(/^\/invoices\/\d+$/) && request.method === "PATCH") {
      const invoiceId = Number(url.pathname.split("/")[2]);
      try {
        const body = (await request.json()) as Record<string, unknown>;
        const existing = await env.OFFICE_DB.prepare("SELECT customer_id, amount, retention_percent FROM invoices WHERE id = ?")
          .bind(invoiceId)
          .first<{ customer_id: number; amount: number; retention_percent: number | null }>();
        if (!existing) {
          return Response.json({ error: "Invoice not found" }, { status: 404 });
        }

        const description = typeof body.description === "string" ? body.description : undefined;
        const amount = typeof body.amount === "number" ? body.amount : undefined;
        const dueDate = typeof body.due_date === "string" ? body.due_date : undefined;
        const retentionPercent = typeof body.retention_percent === "number" ? body.retention_percent : existing.retention_percent;

        // Real, deterministic re-derivation - the exact same formula
        // already proven in recordInvoice, never re-guessed by an AI.
        const effectiveAmount = amount ?? existing.amount;
        const retentionAmount = retentionPercent ? Math.round(effectiveAmount * (retentionPercent / 100) * 100) / 100 : 0;

        await env.OFFICE_DB.prepare(
          `UPDATE invoices SET
             description = COALESCE(?, description),
             amount = COALESCE(?, amount),
             due_date = COALESCE(?, due_date),
             retention_percent = ?,
             retention_amount = ?
           WHERE id = ?`
        )
          .bind(description ?? null, amount ?? null, dueDate ?? null, retentionPercent, retentionAmount, invoiceId)
          .run();

        return Response.json({ status: "ok", id: invoiceId });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
      }
    }

    if (url.pathname.match(/^\/quotations\/\d+$/) && request.method === "PATCH") {
      const quotationId = Number(url.pathname.split("/")[2]);
      try {
        const body = (await request.json()) as Record<string, unknown>;
        const existing = await env.OFFICE_DB.prepare("SELECT id FROM quotations WHERE id = ?").bind(quotationId).first();
        if (!existing) {
          return Response.json({ error: "Quotation not found" }, { status: 404 });
        }

        const description = typeof body.description === "string" ? body.description : undefined;
        const amount = typeof body.amount === "number" ? body.amount : undefined;

        await env.OFFICE_DB.prepare(
          `UPDATE quotations SET
             description = COALESCE(?, description),
             amount = COALESCE(?, amount)
           WHERE id = ?`
        )
          .bind(description ?? null, amount ?? null, quotationId)
          .run();

        return Response.json({ status: "ok", id: quotationId });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
      }
    }

    // Real, scoped edit endpoint - same principle as invoices/
    // quotations: a customer record already exists once voice
    // creates it (customers only ever gets a name at creation, per
    // the real, confirmed insert), so editing it is genuinely
    // different from creating one from nothing. Deliberately narrow
    // to the two fields confirmed to actually exist in the schema
    // (name, address, per generateStatementPdf's own real query).
    // Phone and email joined them with migration 0003 (2026-10-27): a
    // stated number or email is saved to the columns by memory.ts, and
    // here they can be set or CLEARED by hand (an empty string clears).
    if (url.pathname.match(/^\/customers\/\d+$/) && request.method === "PATCH") {
      const customerId = Number(url.pathname.split("/")[2]);
      try {
        const body = (await request.json()) as Record<string, unknown>;
        const existing = await env.OFFICE_DB.prepare("SELECT id FROM customers WHERE id = ?").bind(customerId).first();
        if (!existing) {
          return Response.json({ error: "Customer not found" }, { status: 404 });
        }

        const name = typeof body.name === "string" ? body.name : undefined;
        const address = typeof body.address === "string" ? body.address : undefined;
        // Phone and email: checked, never stored as typed. A phone number must be a real one (South African by default, any country code respected) and is kept in international form; an email must look like one. Anything else is refused whole, so nothing is changed.
        let phone: string | null | undefined;
        if ("phone" in body) {
          if (typeof body.phone !== "string") return Response.json({ error: "phone must be text" }, { status: 400 });
          if (body.phone.trim() === "") phone = null;
          else { const parsed = parsePhoneNumberFromString(body.phone.trim(), "ZA"); if (!parsed?.isValid()) return Response.json({ error: "that is not a valid phone number" }, { status: 400 }); phone = parsed.formatInternational(); }
        }
        let email: string | null | undefined;
        if ("email" in body) {
          if (typeof body.email !== "string") return Response.json({ error: "email must be text" }, { status: 400 });
          const e = body.email.trim().toLowerCase();
          if (e === "") email = null;
          else if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return Response.json({ error: "that is not a valid email address" }, { status: 400 });
          else email = e;
        }

        await env.OFFICE_DB.prepare(
          `UPDATE customers SET
             name = COALESCE(?, name),
             address = COALESCE(?, address)
           WHERE id = ?`
        )
          .bind(name ?? null, address ?? null, customerId)
          .run();
        if (phone !== undefined) await env.OFFICE_DB.prepare("UPDATE customers SET phone = ? WHERE id = ?").bind(phone, customerId).run();
        if (email !== undefined) await env.OFFICE_DB.prepare("UPDATE customers SET email = ? WHERE id = ?").bind(email, customerId).run();

        return Response.json({ status: "ok", id: customerId });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
      }
    }

    if (url.pathname.match(/^\/invoices\/\d+\/pdf$/) && request.method === "GET") {
      const invoiceId = Number(url.pathname.split("/")[2]);
      try {
        const pdfBytes = await generateDocumentPdf(env, invoiceId, "invoice");
        return new Response(pdfBytes, {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="invoice-${invoiceId}.pdf"`,
          },
        });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
      }
    }

    // Quotations never had a PDF route at all until now — found live
    // 2026-07-10 when asked for a real quotation document that simply
    // didn't exist yet, despite quotations having worked correctly
    // end to end (price_scope, plain quotations, line items) all
    // along. Same generator as invoices, just the other document type.
    if (url.pathname.match(/^\/quotations\/\d+\/pdf$/) && request.method === "GET") {
      const quotationId = Number(url.pathname.split("/")[2]);
      try {
        const pdfBytes = await generateDocumentPdf(env, quotationId, "quotation");
        return new Response(pdfBytes, {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="quotation-${quotationId}.pdf"`,
          },
        });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
      }
    }

    // Real feature 2026-07-12 — the first exportable report beyond a
    // single quotation/invoice, per the accounting-capability roadmap.
    // Real chronological transaction history with a real running
    // balance, same PDF pattern as invoices/quotations.
    if (url.pathname.match(/^\/customers\/\d+\/statement\/pdf$/) && request.method === "GET") {
      const customerId = Number(url.pathname.split("/")[2]);
      try {
        const pdfBytes = await generateStatementPdf(env, customerId, url.origin);
        return new Response(pdfBytes, {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="statement-${customerId}.pdf"`,
          },
        });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
      }
    }

    // Real feature 2026-07-12 — the aged debtors report, exportable.
    // Real FIFO allocation, disclosed directly on the page since
    // payments aren't linked to a specific invoice in this schema.
    if (url.pathname === "/reports/aged-debtors/pdf" && request.method === "GET") {
      try {
        const pdfBytes = await generateAgedDebtorsPdf(env);
        return new Response(pdfBytes, {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="aged-debtors.pdf"`,
          },
        });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
      }
    }

    // Real, new route, per direct instruction, part of the real
    // discoverability-plus-audit pass — the fourth real domain, Aged
    // Creditors, the direct mirror of the route right above.
    if (url.pathname === "/reports/aged-creditors/pdf" && request.method === "GET") {
      try {
        const pdfBytes = await generateAgedCreditorsPdf(env);
        return new Response(pdfBytes, {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="aged-creditors.pdf"`,
          },
        });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
      }
    }

    // The three reports as DATA (reports-data.ts): the same figures the PDFs use, with a period and a comparison, authorised exactly like the PDFs.
    if (url.pathname === "/reports/profit-and-loss" && request.method === "GET") {
      const parsed = parsePeriodParams(url.searchParams);
      if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
      try {
        return Response.json(await profitAndLossData(env, parsed));
      } catch {
        return Response.json({ error: "The report could not be built." }, { status: 500 });
      }
    }
    // The dry run for workspace context (context.ts): what WOULD be kept and what would be dropped. Changes nothing, reads nothing, open to every member like the message routes.
    if (url.pathname === "/context/check" && request.method === "POST") {
      const checked = checkContextRequest(await request.json().catch(() => null));
      return Response.json(checked.body, { status: checked.status });
    }
    // The history of what the person said and what The Office did (history.ts). A member reads only their OWN turns; everyone's needs can_manage_settings. Read-only.
    if (url.pathname === "/history" && request.method === "GET") {
      const parsed = parseHistoryParams(url.searchParams);
      if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
      const { email: viewer, capabilities: held } = await resolveCapabilities(request, env);
      const scope = resolveScope(parsed.who, held);
      if (!scope.ok) return Response.json({ error: scope.error }, { status: scope.status });
      return Response.json(await readHistory(env, { scope: scope.scope, viewer, limit: parsed.limit, before: parsed.before }));
    }
    // WHY a figure changed (analysis.ts): from the report's own figures, with the records behind them and no invented cause. Stateless and read-only, so the open report is never touched; authorised exactly like the profit and loss.
    if (url.pathname === "/reports/analysis" && request.method === "GET") {
      const parsed = parseAnalysisParams(url.searchParams);
      if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
      try {
        return Response.json(await analysisData(env, parsed.topic, { period: parsed.period, compare: parsed.compare }));
      } catch {
        return Response.json({ error: "The analysis could not be built." }, { status: 500 });
      }
    }
    // The drill-down from a debtor to their own invoices: the same route (so the same authorization as the report), taken first when a customer is named. The report's own handler below is unchanged.
    if (url.pathname === "/reports/aged-debtors" && request.method === "GET" && url.searchParams.get("customer") !== null) {
      const parsed = parseCustomerParam(url.searchParams.get("customer"));
      if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
      try {
        const detail = await customerReceivablesData(env, parsed.id);
        return detail === null ? Response.json({ error: "That customer was not found." }, { status: 404 }) : Response.json(detail);
      } catch { return Response.json({ error: "The report could not be built." }, { status: 500 }); }
    }
    if (url.pathname === "/reports/aged-debtors" && request.method === "GET") {
      try { return Response.json(await agedDebtorsData(env)); } catch { return Response.json({ error: "The report could not be built." }, { status: 500 }); }
    }
    if (url.pathname === "/reports/aged-creditors" && request.method === "GET") {
      try { return Response.json(await agedCreditorsData(env)); } catch { return Response.json({ error: "The report could not be built." }, { status: 500 }); }
    }

    // Real feature 2026-07-12 — the final report of the accounting-
    // capability roadmap. A formal, business-wide profit and loss,
    // built entirely from real data already sitting in real tables.
    if (url.pathname === "/reports/profit-and-loss/pdf" && request.method === "GET") {
      try {
        const pdfBytes = await generateProfitAndLossPdf(env);
        return new Response(pdfBytes, {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="profit-and-loss.pdf"`,
          },
        });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
      }
    }

    // Regression smoke test — zero side effects, tests extraction
    // classification alone (the piece that's actually broken most
    // often today), not the full write pipeline. Safe to rerun after
    // every future change without polluting KV or D1 with test data,
    // the exact mistake that broke retrieval twice yesterday.
    

    

    // Real, new list endpoint for ERP mode's People module, per
    // direct instruction: People becomes a real, searchable/indexed
    // room, the same pattern as every other module - no more
    // bubbles/orbs. Same real search/pagination shape as
    // finance-list/suppliers-list/tasks-list.
    

    // Real, new diagnostic endpoint, added directly in response to a
    // real, immediate need: customers had no visibility anywhere in
    // the system - not in the app's UI, not in any existing
    // diagnostic endpoint - confirmed by checking directly rather
    // than assumed. Same, exact proven pattern as /debug/characters.
    // Real, new diagnostic endpoint, added directly in response to a
    // real, direct request: separate whether the pipeline and output
    // actually work from whether the current data is coherent - the
    // data can always be reset later; the machinery needs verifying
    // now. Deterministic, structured, zero AI involved - reuses the
    // exact, already-existing, already-working SQL logic (the same
    // real functions already powering voice lookups), just exposed
    // directly as real numbers instead of formatted sentences fed to
    // a model.
    

    

    // Real, new endpoint, per direct instruction, part of the real
    // discoverability-plus-audit pass: customers had no real,
    // discoverable list anywhere in the app — confirmed directly, the
    // same real finding the comment above already made once for the
    // debug version. Same real search/pagination pattern as
    // /debug/characters-list, and the same real merged_into_customer_id
    // exclusion already proven in reconcileCustomer and
    // checkCrossRoleCollision — a merged, defunct duplicate should
    // never appear in a real list either, for the same real reason.
    // The owner's first-run journey (onboarding.ts). Owner-only: the gate denies by default and nothing lists these routes for another role.
    if (url.pathname === "/onboarding" && request.method === "GET") {
      const onboardingReply = await onboardingRoute(request, env, url, null);
      if (onboardingReply) return onboardingReply;
    }
    if (url.pathname === "/onboarding/step" && request.method === "POST") {
      const { email } = await resolveCapabilities(request, env);
      const onboardingReply = await onboardingRoute(request, env, url, email);
      if (onboardingReply) return onboardingReply;
    }

    if (url.pathname === "/customers" && request.method === "GET") {
      const search = url.searchParams.get("search")?.trim() || null;
      const limit = Math.min(Number(url.searchParams.get("limit")) || 50, 200);
      const offset = Number(url.searchParams.get("offset")) || 0;
      const like = search ? `%${search}%` : null;

      const jobScope = await getJobScope(request, env);
      const { results: customers } = await env.OFFICE_DB.prepare(
        `SELECT id, name, address, phone, email, created_at FROM customers
         WHERE merged_into_customer_id IS NULL AND (?1 IS NULL OR name LIKE ?2 OR address LIKE ?2 OR phone LIKE ?2 OR email LIKE ?2)
           AND (?6 = 0 OR id IN (SELECT customer_id FROM job_scopes WHERE installer_id = ?5))
         ORDER BY name ASC
         LIMIT ?3 OFFSET ?4`
      )
        .bind(search, like, limit, offset, jobScope.characterId, jobScope.scoped ? 1 : 0)
        .all<{ id: number; name: string; address: string | null; phone: string | null; email: string | null; created_at: string }>();

      return Response.json({ items: customers, limit, offset });
    }

    // Real, new endpoint, per direct instruction: getJobProfitability
    // has been real, working data since 2026-07-22, only ever
    // surfaced as the answer to one specific spoken business question
    // — never browsable for a given customer. Reuses it directly.
    // Real, second phase, per direct instruction: getCustomerFinancialSummary
    // folded into this same response rather than a second round-trip
    // — the natural, direct extension of the same real customer detail
    // this endpoint already serves.
    if (url.pathname.match(/^\/customers\/\d+\/profitability$/) && request.method === "GET") {
      const id = Number(url.pathname.split("/")[2]);
      const result = await getJobProfitability(env, id);
      const financialSummary = await getCustomerFinancialSummary(env, id);
      return Response.json({ profitability: result, financialSummary });
    }

    // Real, new endpoints, per direct instruction, real phase 2 of the
    // discoverability-plus-audit pass: the stock-discrepancy piece
    // deliberately deferred out of the new Stock room earlier tonight
    // — naturally per-supplier, so it belongs as a real extension of
    // the existing Suppliers room instead. Reuses
    // getOpenDiscrepanciesForSupplier and recordVarianceDisposition
    // directly, the exact same functions the voice intent already
    // calls — one real resolution path, not two.
    // The delivery exception report, decided 2026-10-03 (Pierre): every delivered item
    // that was not on an order, across suppliers. Gated in ROUTE_RULES.
    if (url.pathname === "/delivery-exceptions" && request.method === "GET") {
      const status = url.searchParams.get("status") === "all" ? "all" : "open";
      return Response.json({ exceptions: await getDeliveryExceptions(env, status) });
    }

    if (url.pathname.match(/^\/suppliers\/\d+\/discrepancies$/) && request.method === "GET") {
      const supplierId = Number(url.pathname.split("/")[2]);
      const discrepancies = await getOpenDiscrepanciesForSupplier(env, supplierId);
      return Response.json({ discrepancies });
    }

    if (url.pathname.match(/^\/suppliers\/discrepancies\/\d+\/resolve$/) && request.method === "POST") {
      const grnLineItemId = Number(url.pathname.split("/")[3]);
      const body = (await request.json().catch(() => ({}))) as {
        reason?: string;
        resolution?: string;
        creditAmount?: number;
      };
      if (!body.resolution) {
        return Response.json({ error: "requires resolution in the request body" }, { status: 400 });
      }
      const result = await recordVarianceDisposition(
        env,
        grnLineItemId,
        body.reason ?? null,
        body.resolution,
        body.creditAmount ?? null
      );
      return Response.json({ status: "resolved", ...result });
    }

    // Real, idempotent migration, per direct instruction after a
    // real, live fragmentation: one real business split into three
    // separate customer records in a single evening, because
    // REJECT-creates-new was the only usable path for a multi-
    // candidate ambiguous_person hold before this. Nullable — most
    // customers will never have this set.
    

    // Real, companion migration, per direct instruction after a real,
    // confirmed gap: customers.merged_into_customer_id alone wasn't
    // enough — the underlying people-table identity needed the exact
    // same treatment. Nullable, same as its customer-level twin.
    

    // Real, new migration, per direct instruction: the real products
    // entity for the BI-readiness audit, built the same real way as
    // every other identity-bearing table in this project — a name and
    // a merged_into column, ready for the same real merge tooling
    // already proven for customers and people, once real evidence
    // ever demands it. category is deliberately loose (a plain string,
    // not an enum) until real use shows what categories actually
    // matter — the same "don't invent structure ahead of evidence"
    // discipline as everything else built tonight.
    

    // Real, reusable merge, per direct instruction — not a one-off
    // fix for this specific case, since the underlying cause (no way
    // to resolve an already-created duplicate back into the real
    // record) will happen again. Repoints every real, live-state
    // table that references customer_id — payments, expenses,
    // invoices, quotations, stock_usage_log, snags, projects, leads,
    // job_scopes, tasks — from the losing id onto the surviving one.
    // Deliberately does NOT touch captures.customer_id: a capture is
    // the immutable record of what was actually believed true at the
    // time it was made, same discipline as everywhere else in this
    // project that refuses to rewrite raw history. The losing
    // customer row is never deleted — only marked via
    // merged_into_customer_id, so the fact a merge happened, and into
    // what, stays real and inspectable rather than silently erased.
    

    // Real, new migration, per direct instruction: the real, missing
    // merge column for characters — confirmed live duplicates exist
    // under different capitalisation (Jabulani/jabulani, Stylish/
    // stylish, Sipo/sipo), the same real fragmentation risk already
    // solved for customers, just never closed on this side.
    

    // Real, new, per direct instruction: the exact same real merge
    // mirrored for characters — a duplicate installer or supplier is
    // exactly as real a case as a duplicate customer, and this project
    // already knows how to do this properly: repoint every real table,
    // mark the loser via merged_into_*, never delete, and merge the
    // underlying people row too, the same real lesson learned the hard
    // way on the customer side (a customer-level merge alone left the
    // people-table identity behind, so the losing name kept surfacing
    // as its own candidate in future ambiguous-name checks).
    

    

    // Real diagnostic 2026-07-12 — isolating whether a name-lookup
    // bug lives in the lookup function itself or downstream in how
    // the result gets used, without going through the whole
    // extraction pipeline.
    // Real diagnostic 2026-07-13 — seeing exactly what the multi-
    // intent split produced for a real message, without guessing.
    

    

    

    // Real diagnostic 2026-07-13 — the exact live schema for a table,
    // via SQLite's own authoritative source, before writing any
    // migration that touches a constraint. Guessing at a schema from
    // memory of the code that reads it is exactly how a table
    // recreation migration could silently lose a real column.
// Real, new, per direct instruction — stage 2. The app calls this,
    // already signed in normally, right before opening any PDF link;
    // the signature it hands back is what actually lets that external-
    // browser tap through. A small allowlist of real, known document
    // paths, each with the capability that already governs it
    // elsewhere — never an open "sign anything" endpoint. Owner
    // always passes, same as ROUTE_RULES.
    if (url.pathname === "/documents/sign" && request.method === "GET") {
      const target = url.searchParams.get("path");
      if (!target) {
        return Response.json({ error: "requires path" }, { status: 400 });
      }
      const rule = SIGNABLE_DOCUMENT_PATHS.find((r) => r.pattern.test(target));
      if (!rule) {
        return Response.json({ error: "not a real, signable document path" }, { status: 400 });
      }
      if (ENFORCE_CAPABILITIES) {
        const ctx = await getMemberContext(request, env);
        if (!ctx) {
          return Response.json({ error: "sign in required" }, { status: 401 });
        }
        if (ctx.role !== "owner" && !rule.anyOf.some((c) => ctx.caps.includes(c))) {
          return denyForRole();
        }
      }
      // 10 minutes — this is for an immediate, interactive tap, not a
      // link meant to be reopened later. Customer-facing links (built
      // server-side when a quote or invoice is confirmed) sign with a
      // long expiry instead, in finance.ts, never through this route.
      const signed = await signDocumentPath(env, target, 10 * 60 * 1000);
      return Response.json({ url: `${url.origin}${target}?sig=${signed}` });
    }

    

    // Real, temporary diagnostic, per direct instruction: action #129
    // failed to confirm with only a generic "could not confirm" error
    // surfaced to the client — this calls recordQuotation directly,
    // with the exact same real payload, and returns the actual
    // underlying error instead of swallowing it, so the real cause can
    // be seen rather than guessed at.
    

    // Real, temporary diagnostic, per direct instruction, for a real
    // BI-readiness audit: checking whether line_items.description has
    // the same free-text fragmentation risk already confirmed and
    // solved for people's names ("Sipho"/"Sipo"/"Sepo") — here for
    // products instead. Real evidence before any aggregate (a "most
    // common product" query) gets built on top of this column.
    

    // Real, temporary diagnostic, per direct instruction: seeing the
    // actual product_id/room values on real, individual rows — not
    // just confirming the columns exist — to complete the real smoke
    // test for the product/room wiring.
    

    // Real, temporary diagnostic, per direct instruction: the same
    // real row-level check as /debug/recent-line-items, for the buy
    // side — real proof the two halves of the products foundation
    // actually connect, not just that the columns exist.
    

    

    // Real feature 2026-07-14 — step 1 of the phased auth scope
    // (Constitution Principles 25-27): real Google sign-in on the
    // existing instance. Google verifies who someone is; this Worker
    // only ever trusts an ID token it has independently verified with
    // Google itself, never anything the client claims on its own.
    // Assistant sign-in (mcp-oauth-routes.ts): discovery, registration, authorize, consent, token. Answered here, never by a business object.
    const oauthAnswer = await handleOAuthRoute(request, env);
    if (oauthAnswer) return oauthAnswer;

    if (url.pathname === "/auth/google/login" && request.method === "GET") {
      const state = base64UrlEncode(crypto.getRandomValues(new Uint8Array(24)));
      const redirectUri = `${url.origin}/auth/google/callback`;
      const googleUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      googleUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
      googleUrl.searchParams.set("redirect_uri", redirectUri);
      googleUrl.searchParams.set("response_type", "code");
      googleUrl.searchParams.set("scope", "openid email profile");
      googleUrl.searchParams.set("state", state);

      // Real feature 2026-07-27 — remembering which kind of client
      // asked, so the callback can build the real, correct redirect
      // target. flutter_web_auth_2's web implementation requires the
      // redirect to land on the exact same origin the app is running
      // on (its own postMessage security model) — genuinely
      // different from the native theoffice:// scheme. The app
      // itself is the only thing that knows its own real origin, so
      // it's passed here, not assumed.
      // The session token is handed to this address when the sign-in ends, so the link may only name a page the Office itself runs (auth.ts webSignInOriginAllowed). Anything else is refused before Google is involved:
      // a crafted link must never be able to send a person's session to someone else's site.
      const platform = url.searchParams.get("platform");
      const redirectOrigin = url.searchParams.get("redirect_origin");
      const isWeb = platform === "web";
      if (isWeb && !webSignInOriginAllowed(redirectOrigin, env)) {
        return Response.json({ error: "this sign-in link names a page the Office does not run" }, { status: 400 });
      }
      // An app that wants a CODE instead of the session in the address sends its challenge here (auth.ts, sign-in codes); a malformed one is refused, never ignored, so a broken app cannot quietly fall back to the older, weaker way.
      const challenge = url.searchParams.get("code_challenge");
      if (challenge !== null && !isCodeChallenge(challenge)) {
        return Response.json({ error: "code_challenge must be 43 characters of A-Z a-z 0-9 - _" }, { status: 400 });
      }
      // A step-up (a fresh check before a money approval) names the signed start the app was given; Google is asked to ask for the password again. A bad one is refused, never run as an ordinary sign-in.
      const stepUp = url.searchParams.get("stepup");
      if (stepUp !== null) {
        if (!(await readStepUpStart(env, stepUp))) return Response.json({ error: "this confirmation link is not valid or has expired" }, { status: 400 });
        googleUrl.searchParams.set("prompt", "login");
        googleUrl.searchParams.set("max_age", "0");
      }
      const headers = new Headers({ Location: googleUrl.toString() });
      if (stepUp !== null) headers.append("Set-Cookie", `oauth_stepup=${stepUp}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`);
      headers.append("Set-Cookie", `oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`);
      headers.append("Set-Cookie", challenge !== null ? `oauth_challenge=${challenge}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600` : "oauth_challenge=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
      if (isWeb) {
        headers.append("Set-Cookie", `oauth_platform=web; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`);
        headers.append("Set-Cookie", `oauth_redirect_origin=${encodeURIComponent(redirectOrigin as string)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`);
      }
      // A normal app sign-in drops any assistant request left over from a half-finished connect (its sealed cookie lives ten minutes), so it can never turn a sign-in into a consent page. /oauth/authorize comes here with mcp=1 and keeps it.
      if (url.searchParams.get("mcp") !== "1") headers.append("Set-Cookie", "oauth_mcp=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
      return new Response(null, { status: 302, headers });
    }

    if (url.pathname === "/auth/google/callback" && request.method === "GET") {
      const code = url.searchParams.get("code");
      const returnedState = url.searchParams.get("state");
      const expectedState = getCookie(request, "oauth_state");
      if (!code || !returnedState || !expectedState || returnedState !== expectedState) {
        return Response.json({ error: "invalid or missing OAuth state — possible CSRF, or the login link expired" }, { status: 400 });
      }

      const redirectUri = `${url.origin}/auth/google/callback`;
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) {
        return Response.json({ error: "token exchange with Google failed", detail: await tokenRes.text() }, { status: 502 });
      }
      const tokenData = (await tokenRes.json()) as { id_token?: string };
      if (!tokenData.id_token) {
        return Response.json({ error: "Google did not return an ID token" }, { status: 502 });
      }

      // Never trust a decoded JWT payload on its own — verify it
      // against Google directly, the same distrust-by-default
      // discipline this system applies everywhere else.
      const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${tokenData.id_token}`);
      if (!verifyRes.ok) {
        return Response.json({ error: "Google could not verify the ID token" }, { status: 502 });
      }
      const claims = (await verifyRes.json()) as { email?: string; email_verified?: string; aud?: string };
      if (claims.aud !== env.GOOGLE_CLIENT_ID) {
        return Response.json({ error: "token audience mismatch — refusing to trust it" }, { status: 401 });
      }
      if (claims.email_verified !== "true" || !claims.email) {
        return Response.json({ error: "Google account email is not verified" }, { status: 401 });
      }

      // A step-up ends here: Google has said who this is, and the answer goes back to the app as a code. No session is made.
      const stepUpReply = await stepUpCallback(request, env, claims.email);
      if (stepUpReply) return stepUpReply;

      let membership: { id?: number; google_email?: string; role: string; status: string } | null;
      let sessionEmail = claims.email;
      let sessionBusiness: string | undefined;
      let notAfterMs: number | undefined;
      let accessForHandover: Awaited<ReturnType<typeof lookupAccessForEmail>> = null;
      if (env.BUSINESS_MODE === "object") {
        // Object mode: the DIRECTORY says which business this member signs in to, and that business's own object says whether the membership is active and what role it has.
        sessionEmail = normaliseEmail(claims.email);
        const access = await lookupAccessForEmail(env, sessionEmail);
        accessForHandover = access;
        const businessId = access?.businessId ?? null;
        if (access?.trialEndsAt) notAfterMs = Date.parse(`${access.trialEndsAt.replace(" ", "T")}Z`);   // a trial's session ends with the trial
        const reply = businessId ? await callBusiness(env, businessId, "GET", `/debug/membership-check?email=${encodeURIComponent(sessionEmail)}`) : null;
        const found = reply && reply.ok ? ((await reply.json()) as { found: boolean; role: string | null; status: string | null }) : null;
        membership = found?.found && found.role && found.status ? { role: found.role, status: found.status } : null;
        sessionBusiness = businessId ?? undefined;
      } else {
        membership = await env.OFFICE_DB.prepare("SELECT * FROM memberships WHERE google_email = ?")
          .bind(claims.email)
          .first<{ id: number; google_email: string; role: string; status: string }>();
      }

      // An assistant asked to connect (a sealed cookie from /oauth/authorize): the owner sees the consent page, anyone else is sent back as access_denied. No session is issued on this path.
      const assistantStep = await continueOAuthSignIn(request, env, { email: sessionEmail, businessId: sessionBusiness, role: membership?.role ?? null, active: membership?.status === "active" });
      if (assistantStep) return assistantStep;

      if (!membership || membership.status !== "active") {
        // A BROWSER (the tab Google's sign-in opened) gets a page: start a business, or ask the owner to add you (signup.ts). Anything else keeps the JSON refusal.
        if (env.BUSINESS_MODE === "object" && (request.headers.get("Accept") ?? "").includes("text/html")) return handleUnknownAccount(request, env, sessionEmail);
        return Response.json(
          { error: "no active membership for this Google account", email: claims.email },
          { status: 403 }
        );
      }

      // An employee in their OWN empty self-started trial business who has been INVITED elsewhere is ASKED (signup.ts: join and close the empty one, or keep it). Only for a browser, and only when every condition holds; otherwise null.
      if (env.BUSINESS_MODE === "object" && (request.headers.get("Accept") ?? "").includes("text/html")) {
        const offer = await maybeHandoverPage(request, env, sessionEmail, accessForHandover);
        if (offer) return offer;
      }

      return signedInRedirect(request, env, { sessionEmail, displayEmail: claims.email, role: membership.role, businessId: sessionBusiness, notAfterMs });
    }

    // A new owner starting their own business (signup.ts): the form on the page the callback showed comes back here, carrying a short-lived signed proof that Google verified the address.
    // The app swaps the code from the sign-in address for the session (signin.ts). Public: the person has no session yet; the code and the secret the app kept are the proof.
    if (url.pathname === "/auth/stepup/start" && request.method === "POST") return await handleStepUpStart(request, env);
    if (url.pathname === "/auth/stepup/exchange" && request.method === "POST") return await handleStepUpExchange(request, env);

    if (url.pathname === "/auth/exchange" && request.method === "POST") {
      return await handleSignInExchange(request, env);
    }

    if (url.pathname === "/auth/signup" && request.method === "POST") {
      return await handleSignupPost(request, env);
    }

    // Accepting an invitation to a business (signup.ts): the Join button on the page the callback showed an invited address. Public like signup: the person has no session yet, only the signed proof.
    if (url.pathname === "/auth/join" && request.method === "POST") {
      return await handleJoinPost(request, env);
    }

    // PAYMENT (billing.ts). The owner's checkout is inside the business (below); these four are public and answered here: the pay page the app opens in a browser, PayFast's notification, and the pages the payer comes back to.
    if (url.pathname === "/billing/pay" && request.method === "GET") {
      return await payPage(env, url.searchParams.get("order") ?? "", url.origin);
    }
    if (url.pathname === "/billing/payfast/notify" && request.method === "POST") {
      const result = await handleNotification(env, await request.text(), request.headers.get("CF-Connecting-IP"), (u, init) => fetch(u, init));
      return new Response(result.outcome, { status: result.status });   // PayFast wants a 200; a 400 or 503 tells it the notification was not accepted
    }
    // The plans page and the form that starts an order (plans.ts): public, because the person arrives from the sign-in or the app with a signed link; the page and the form both re-check that the address is STILL the owner of that business.
    if (url.pathname === "/billing/plans" && request.method === "GET") return await plansPage(request, env);
    if (url.pathname === "/billing/start" && request.method === "POST") return await startPost(request, env);
    if (url.pathname === "/billing/update-card" && request.method === "GET") return await cardUpdatePage(request, env);   // the owner of a past-due business, to PayFast's own card page (live only)
    if (url.pathname === "/billing/card-updated" && request.method === "GET") return cardUpdatedPage();
    if (url.pathname === "/billing/return" && request.method === "GET") return returnPage();
    if (url.pathname === "/billing/cancelled" && request.method === "GET") return cancelledPage();

    if (url.pathname === "/auth/me" && request.method === "GET") {
      const session = await verifySession(env, getSessionToken(request));
      if (!session) return Response.json({ signedIn: false, ...minBuildField(env) });
      if (await businessLapsed(env)) return Response.json({ signedIn: false, code: "access_ended", ...minBuildField(env) });   // a business that has stopped paying (access.ts) is not signed in, and the app can say why
      const membership = await env.OFFICE_DB.prepare("SELECT * FROM memberships WHERE google_email = ?")
        .bind(session.email)
        .first<{ role: string; status: string }>();
      return Response.json({ signedIn: true, email: session.email, role: membership?.role ?? null, mode: (await isEngineMode(env)) ? "engine" : "legacy", ...minBuildField(env) });   // which shell the app should show (docs/decisions/app-connection.md, decision 2)
    }

    // A member's own devices (devices.ts): the list, and signing one or all out. The gate has already verified the session and the membership; these only ever touch the caller's own sessions.
    if (url.pathname === "/auth/devices" && request.method === "GET") {
      const me = await readSessionPayload(env, getSessionToken(request));
      if (!me) return Response.json({ error: "sign in required" }, { status: 401 });
      const devices = await listDevices(env, me.email);
      return Response.json({ devices: devices.map((d) => ({ id: d.sid, label: d.label || "A device", signedInAt: d.created_at, lastSeenAt: d.last_seen_at, thisDevice: d.sid === me.sid })) }, { headers: { "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/auth/devices/revoke" && request.method === "POST") {
      const me = await readSessionPayload(env, getSessionToken(request));
      if (!me) return Response.json({ error: "sign in required" }, { status: 401 });
      const body = (await request.json().catch(() => ({}))) as { id?: unknown };
      if (typeof body.id !== "string" || !body.id) return Response.json({ error: "id is required" }, { status: 400 });
      return (await revokeDevice(env, me.email, body.id)) ? Response.json({ status: "signed_out" }) : Response.json({ error: "no such device" }, { status: 404 });
    }
    if (url.pathname === "/auth/devices/revoke-all" && request.method === "POST") {
      const me = await readSessionPayload(env, getSessionToken(request));
      if (!me) return Response.json({ error: "sign in required" }, { status: 401 });
      const body = (await request.json().catch(() => ({}))) as { keepThisDevice?: unknown };
      return Response.json({ status: "signed_out", count: await revokeAllDevices(env, me.email, body.keepThisDevice === true ? me.sid : undefined) });
    }

    if (isPushDoor(url.pathname)) return handlePush(request, env, ctx, url.pathname);   // news to a closed app (push.ts)

    if (url.pathname === "/auth/logout" && request.method === "POST") {
      return new Response(null, {
        status: 200,
        headers: { "Set-Cookie": "office_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" },
      });
    }

    // Real testing tool 2026-07-14 — admin-gated, since minting a
    // valid session for any email is real access, not a cosmetic
    // debug convenience. Needed precisely because a real membership
    // (like the sipho.test placeholder) doesn't necessarily have a
    // real, controllable Google account to actually sign in with —
    // this lets that membership's real, restricted behavior be
    // genuinely verified end to end anyway.
    

    // Real tables discovered from the actual live schema, never a
    // manually-typed list — the exact discipline that caught the
    // job_scopes migration issue earlier tonight, applied here so a
    // real table is never silently missed from export or flush.

    // A genuine safety snapshot before anything irreversible happens
    // — costs nothing to have, even if never needed.
    // Real fix found live 2026-07-14, twice over: the first fix only
    // wrapped the per-table loop in a try/catch, but
    // which tables exist — was completely unprotected. If that
    // specific query throws for any reason, the whole thing still
    // crashes exactly as before. Wrapping the entire handler this
    // time, not just part of it, so a real, visible error comes back
    // no matter where the actual failure is, instead of another
    // blind guess at the exact cause.
    

    // Real, guarded deletion — the same two-factor discipline guard()
    // already applies to money and identity, now applied to erasure:
    // both a real admin key AND an explicit, exact confirmation
    // phrase are required, so this can never fire by accident. Clears
    // D1 (every real table, dynamically discovered), KV (customer and
    // character notes, life events), and R2 (every uploaded file) —
    // a genuine, complete flush, not a partial one that leaves real
    // data quietly behind.
    // Real fix applied before ever running this live 2026-07-14: the
    // export route's first fix only protected part of its code path
    // and missed the actual point of failure — applying that lesson
    // here before flush ever runs for real, since it's irreversible
    // and a partial, unclear failure state here would be a genuinely
    // worse outcome than the same class of bug in export was.
    

    // Real, careful migration 2026-07-13 — relaxing job_scopes.
    // customer_id's NOT NULL constraint, the confirmed real cause of
    // a live crash (a job with a real installer but no yet-known
    // customer must be recordable, not silently dropped nor crashing
    // outright). SQLite cannot relax a NOT NULL constraint via a
    // simple ALTER — this recreates the table with every real column
    // preserved exactly, verified first against the live schema via
    // /debug/table-schema rather than reconstructed from memory of
    // the code that reads it. IDs are preserved exactly (explicit
    // column list, not SELECT *) since job_scopes.id is referenced by
    // scope_components and scope_tasks. Idempotent: if the migration
    // already ran, job_scopes_new won't exist to conflict with, and
    // this can be safely re-run.
    

    // One-time schema migration for the new real, queryable date —
    // scheduled_date_raw has always been a free phrase; this is the
    // actual resolved calendar date. Same idempotent ALTER pattern as
    // every other schema-init route here.
    

    // Real feature 2026-08-09 — a genuine gap this whole debugging arc
    // ran into repeatedly: no way to see how a phrase actually gets
    // split into segments before intent classification runs, only the
    // final stored result several steps downstream. Read-only, calls
    // the real splitIntoTopics unchanged, touches no data at all —
    // meant to end guessing about this step, not just for tonight.
    

    // Real feature 2026-08-09 — the direct companion to split-test,
    // same real gap: no way to see what extractIntent actually returns
    // for a given segment, only the final downstream effect. Read-only,
    // calls the real extractIntent unchanged, touches no data.
    // Real, new diagnostic tool, added directly in response to
    // tonight's real, reported bug (a pure scheduling voice note being
    // silently discarded). The direct companion to intent-test/
    // split-test - same real gap those closed for extractIntent, now
    // closed for extractWorkObservation and the gate deciding whether
    // it actually gets recorded: no way to see either without writing
    // real data. Read-only, touches no D1 tables - safe to rerun after
    // every future change to this area, the same real, proven design
    // already established for the other diagnostic tools.
    // Real, new diagnostic tool, built per direct commitment in
    // LOOKUP_ROUTING_ARCHITECTURE.md: this classifier does not go live
    // in the real message pipeline without the same, proven,
    // zero-side-effect live-testing discipline as intent-test and
    // work-observation-test before it. Read-only, calls the real
    // classifyDashboardIntent unchanged, touches no data.
    // Real, new diagnostic tool, built before containsBackwardReference
    // ever touches the live register logic - same, proven,
    // zero-side-effect discipline as every other classifier tonight.
    // Real, new diagnostic tool, built specifically to test the real
    // identity-matching fix directly and safely: reconcileCustomer
    // itself has a real side effect (it inserts a new customer when
    // no match is found), so calling it directly here would risk
    // creating real, unwanted test data in the live database. This
    // runs only the real, now-fixed matching query itself - read-only,
    // no insert, ever.
    // Real, new diagnostic tool for reconcilePerson - genuinely
    // zero-side-effect since the function itself only ever reads,
    // never inserts. Calls the real function directly rather than
    // reimplementing its logic, so this is a true test of the actual
    // code path, not a simulation of it.
    // Real, minimal diagnostic - zero logic, no database call, no
    // function call. Built specifically to isolate whether a problem
    // affecting a brand-new route is specific to reconcilePerson/the
    // people table, or something structural affecting any new route
    // added right now.
    

    // Real backfill step from IDENTITY_ARCHITECTURE.md, per direct
    // instruction to build it. Deliberately conservative: only an
    // exact, case-insensitive full-name match links across tables;
    // anything else gets its own, separate people row rather than
    // guessing a merge - the same discipline as reconcilePerson
    // itself. Defaults to a real, safe dry-run mode (?commit=true to
    // actually write), per the architecture document's own explicit
    // caution: "run once, reviewed, not assumed correct silently."
    // Processes customers, then characters, then leads, in that
    // order, so an earlier table's newly-created person can be
    // correctly found and reused by an exact match in a later one.
    // Real, simple, direct way to find every flagged record later,
    // per direct instruction that this needs to persist rather than
    // be lost to a one-time API response.
    // Real, live schema audit, per direct instruction to continue the
    // capture_id audit - checks the actual, current database schema
    // via SQLite's own PRAGMA table_info, not static code, since many
    // real columns (leads.capture_id itself, tonight) were added via
    // separate ALTER TABLE migrations that the original CREATE TABLE
    // statements no longer reflect. Read-only.
    // Real, closing step of the capture_id audit named in tonight's
    // gameplan, per direct instruction to continue. Adds capture_id
    // to every real table the live schema audit confirmed missing it
    // - purely additive and nullable, the same low-risk, proven
    // pattern as every other migration tonight. Closes the same,
    // real structural gap leads had until tonight's fix, across every
    // other table that captures something from a live conversation.
    

    

    

    

    

    

    

    

    

    

    

    // Real, new migration, per direct instruction, matching the same
    // idempotent CREATE TABLE IF NOT EXISTS pattern already proven all
    // night. job_scopes itself stays "current truth" — every real
    // field-level change lives here permanently instead, tied to the
    // exact capture that caused it, per the amendment design just
    // logic'd out and now being built.
    

    // Real, read-only counterpart to the amendment log above — added
    // before any real amendment has happened, same "test before
    // trusting" discipline as interaction-edges' own read endpoint.
    

    // The actual calendar query — real, queryable dates, no cron
    // snapshot, no pre-computed briefing. Computed live, on request,
    // same "smallest honest version" discipline already applied to
    // the weekly-briefing gap. Defaults to the next 14 days.
    

    // Real feature 2026-07-21 — the actual, urgent need behind this
    // whole feature: reconciling retention withheld across an active,
    // two-year contract now in its final stage. Real, deterministic
    // totals — every figure summed directly from stored, real
    // invoices, never estimated.
    

    

    

    // One-time schema migration for the real captures FK columns —
    // real fix 2026-07-11, closing the gap named since day one
    // ("subject_hint is a loose text string, not a real foreign
    // key"). SQLite's ADD COLUMN has no IF NOT EXISTS, so each is
    // wrapped individually to stay safe to call more than once, same
    // as every other schema-init route here.
    // Real, deliberately narrow addition - a due_date on invoices,
    // per direct instruction: distinct in scope from payment-to-
    // invoice linking (a real business-logic decision, not attempted
    // here). This is just a real fact recorded once at creation, no
    // inference needed - makes "is this actually overdue" a real,
    // answerable question without fabricating per-invoice paid/unpaid
    // status the backend genuinely can't support yet.
    // Real, new list endpoint for ERP mode's Finance module, per
    // ERP_MODE_ARCHITECTURE.md: "one flat, searchable list per
    // module, not tabs per data type." Blends invoices and
    // quotations into one, real, searchable, paginated list -
    // replacing the old /debug/invoices and /debug/quotations'
    // arbitrary LIMIT 10 with real search and real pagination.
    // Deliberately honest about status: quotations.status is real and
    // meaningfully set (draft/converted); invoices never got a
    // meaningful status written anywhere, so due_date (now real,
    // added above) is surfaced instead of a fabricated paid/overdue
    // badge - a real, per-invoice fact, not an invented one.
    

    

    // Real, new migration, per direct instruction after a real,
    // confirmed bug: a scheduling segment ("Stylish and Charles will
    // install Monday") split away from an earlier segment that
    // created a real lead ("a call from Andre... 25m² of vinyl") had
    // no sibling job scope to attach to, since the lead never created
    // one - and no way to even find the lead, since job_scopes has
    // always had capture_id but leads never did. Same, exact proven
    // pattern as the due_date migration above.
    // Real, first, deliberately narrow step of IDENTITY_ARCHITECTURE.md,
    // per direct instruction to start building it. Purely additive -
    // creates a new, empty people table and adds nullable person_id
    // columns to customers/characters/leads. Nothing existing is
    // touched, read, or altered by this step - the real, safe
    // migration discipline already proven all night (due_date,
    // vat_exempt, leads.capture_id), applied to the identity layer's
    // own foundation before any reconciliation logic changes at all.
    

    

    // Real, first, deliberately narrow step of
    // RELATIONAL_IDENTITY_ARCHITECTURE.md, per direct instruction to
    // start building it. Stage 1 only — purely additive, creates a
    // new, empty interaction_edges table. Nothing existing is
    // touched, read, or altered by this step, the same safe migration
    // discipline already proven all night on the identity layer
    // itself. Not linked to any reconciliation decision yet — see
    // logInteractionEdge's own comment in identity.ts for why it's
    // deliberately entity-type/id based rather than person_id based.
    

    // Real, read-only counterpart to the write side above — added
    // before any real test data was fed in, per the project's own
    // "test before trusting" discipline. Joins back to customers and
    // characters by name only for readability; never writes, never
    // used by any reconciliation path.
    

    

    

    // --- end debug routes ---

    // List everything still waiting on a human decision.
    if (url.pathname === "/actions/pending" && request.method === "GET") {
      const { results } = await env.OFFICE_DB.prepare(
        "SELECT id, type, payload, source_transcript, created_at FROM pending_actions WHERE status = 'pending' ORDER BY created_at DESC"
      ).all();
      // A restricted member only sees the held actions they could act on.
      let visible = results;
      const ctx = await getMemberContext(request, env);
      if (ENFORCE_CAPABILITIES) {
        if (ctx && ctx.role !== "owner") {
          visible = results.filter((a) => {
            const needed = ACTION_TYPE_CAPABILITY[(a as { type: string }).type];
            return needed !== undefined && needed.some((c) => ctx.caps.includes(c));
          });
        }
      }
      // ?id=N: just that one (approving on the spot), so the cards of everything else waiting are not worked out for nothing.
      const only = url.searchParams.get("id");
      if (only !== null) visible = visible.filter((a) => String((a as { id: number }).id) === only);
      return Response.json({ pending: await withCards(env, visible, ctx?.caps ?? [], ctx?.email) });
    }

    // Real, new endpoint, per direct instruction: "tap and edit,"
    // not "send a new message." Deliberately scoped to
    // job_scope_amendment only, the one type actually reviewed
    // tonight — same default-deny discipline as gesture grading.
    // The real guarantee this whole endpoint exists to hold: an edit
    // can NEVER create a new pending action. It only ever updates the
    // one you're already looking at, in place, same id throughout.
    // The one bounded exception — a corrected name that's itself
    // ambiguous — is handled as a single, self-contained pick
    // (candidates returned directly in this response, resolved by a
    // second call to this same endpoint with a real personId), never
    // by spawning a second, separate pending action stacked on the
    // first.
    if (url.pathname.match(/^\/actions\/\d+\/edit-field$/) && request.method === "POST") {
      const id = Number(url.pathname.split("/")[2]);
      const body = (await request.json().catch(() => ({}))) as { field?: string; value?: string; personId?: number; seen?: unknown; changes?: unknown };
      // An engine action is corrected on its card (engine/held-edit.ts). Everything below is the earlier system's.
      const held = await env.OFFICE_DB.prepare("SELECT id, type, payload, status FROM pending_actions WHERE id = ?").bind(id).first<{ id: number; type: string; payload: string; status: string }>();
      if (held?.type.startsWith("engine.") && body.changes !== undefined) {
        const refused = await actionModeRefusal(env, held.type); if (refused) return refused;
        if (held.status !== "pending") return Response.json({ error: "not_waiting", message: "That is no longer waiting, so nothing was changed." }, { status: 409 });
        const member = await getMemberContext(request, env);
        const edited = await editHeld(env, held, { email: member?.email ?? null, caps: member?.caps ?? [] }, body);
        return Response.json(edited.body, { status: edited.status });
      }
      if (!body.field || (body.value == null && body.personId == null)) {
        return Response.json({ error: "requires field, and either value or personId, in the request body" }, { status: 400 });
      }

      const action = await env.OFFICE_DB.prepare("SELECT id, type, payload, status FROM pending_actions WHERE id = ?")
        .bind(id)
        .first<{ id: number; type: string; payload: string; status: string }>();
        { const modeRefusal = action ? await actionModeRefusal(env, action.type) : null; if (modeRefusal) return modeRefusal; }
      if (!action || action.status !== "pending") {
        return Response.json({ error: "no pending action with that id" }, { status: 404 });
      }
      if (action.type !== "job_scope_amendment") {
        return Response.json({ error: "editing isn't available for this action type yet" }, { status: 400 });
      }

      const payload = JSON.parse(action.payload) as {
        jobScopeId: number;
        jobScopeDescription: string;
        changes: Array<{ field: string; oldValue: string | null; newValue: string | null }>;
        customerId: number;
        observation: WorkObservationExtraction;
        installerId: number | null;
        transcript: string;
        captureId: number | null;
      };

      if (body.field === "scheduled_date_raw" && body.value) {
        // Real, deliberate simplicity: the client sends an exact date
        // from a real native date picker, not more natural language
        // to re-parse — nothing ambiguous here, so this updates
        // directly, no re-resolution needed.
        payload.observation.scheduled_date_raw = body.value;
        const existing = payload.changes.find((c) => c.field === "scheduled_date_raw");
        if (existing) {
          existing.newValue = body.value;
        } else {
          payload.changes.push({ field: "scheduled_date_raw", oldValue: null, newValue: body.value });
        }
        // Real, new, per direct instruction — edit-field's own real
        // race, a different shape from confirm/reject's: this route is
        // genuinely meant to be called more than once, editing
        // different fields before an eventual confirm, so the same
        // atomic-claim pattern doesn't fit here — it would refuse a
        // second, legitimate edit just as readily as a genuine race.
        // The real risk is a lost update: two edits reading the same
        // payload, each writing their own change, whichever writes
        // last silently erasing the other's. The original payload text
        // itself, read above, is the optimistic lock — this write only
        // succeeds if nothing else changed it in between.
        const result = await env.OFFICE_DB.prepare("UPDATE pending_actions SET payload = ? WHERE id = ? AND payload = ?")
          .bind(JSON.stringify(payload), id, action.payload)
          .run();
        if (result.meta.changes !== 1) {
          return Response.json({ error: "this action was edited by someone else just now — reload it and try again" }, { status: 409 });
        }
        return Response.json({
          status: "edited",
          field: "scheduled_date_raw",
          changes: [{ field: "scheduled_date_raw", label: "Date", displayValue: body.value }],
        });
      }

      if (body.field === "installer_id") {
        let resolvedId: number;
        let resolvedName: string;

        if (body.personId != null) {
          // Real, direct resolution: a specific candidate was already
          // picked (the bounded second step below), not a name to
          // re-check — skip straight to linking it, the same real
          // "does a real row already exist for this person" pattern
          // already used in the ambiguous_person CONFIRM handler.
          const existingCharacter = await env.OFFICE_DB.prepare("SELECT id, name FROM characters WHERE person_id = ?")
            .bind(body.personId)
            .first<{ id: number; name: string }>();
          if (existingCharacter) {
            resolvedId = existingCharacter.id;
            resolvedName = existingCharacter.name;
          } else {
            const person = await env.OFFICE_DB.prepare("SELECT name FROM people WHERE id = ?")
              .bind(body.personId)
              .first<{ name: string }>();
            const inserted = await env.OFFICE_DB.prepare(
              "INSERT INTO characters (name, relationship, person_id) VALUES (?, ?, ?) RETURNING id"
            )
              .bind(person?.name ?? "installer", "installer", body.personId)
              .first<{ id: number }>();
            resolvedId = inserted!.id;
            resolvedName = person?.name ?? "installer";
          }
        } else {
          // Real re-resolution, per direct instruction: a typed
          // correction to a name must go through the same real
          // reconciliation as anywhere else in this system, never
          // trusted at face value. If this is itself ambiguous, it's
          // returned here, bounded, on this same action id — never
          // spawning a new pending action of its own.
          const personCheck = await reconcilePerson(env, body.value!);
          if (personCheck?.status === "ambiguous") {
            return Response.json({ status: "ambiguous", field: "installer_id", candidates: personCheck.candidates });
          }
          const installer = await reconcileCharacter(env, body.value!, "installer");
          if (!installer) {
            return Response.json({ error: "couldn't resolve that name" }, { status: 400 });
          }
          resolvedId = installer.id;
          resolvedName = installer.name;
        }

        payload.installerId = resolvedId;
        payload.observation.installer_name = resolvedName;
        const existing = payload.changes.find((c) => c.field === "installer_id");
        if (existing) {
          existing.newValue = String(resolvedId);
        } else {
          payload.changes.push({ field: "installer_id", oldValue: null, newValue: String(resolvedId) });
        }
        // Real, new, per direct instruction — the same real, lost-update
        // protection as the scheduled_date_raw branch above, for the
        // same real reason: the original payload text read at the top
        // of this handler is the optimistic lock, so a concurrent edit
        // to a different field never gets silently erased by this one.
        const result = await env.OFFICE_DB.prepare("UPDATE pending_actions SET payload = ? WHERE id = ? AND payload = ?")
          .bind(JSON.stringify(payload), id, action.payload)
          .run();
        if (result.meta.changes !== 1) {
          return Response.json({ error: "this action was edited by someone else just now — reload it and try again" }, { status: 409 });
        }
        return Response.json({
          status: "edited",
          field: "installer_id",
          changes: [{ field: "installer_id", label: "Installer", displayValue: resolvedName }],
        });
      }

      return Response.json({ error: "unknown field" }, { status: 400 });
    }

    if (url.pathname.match(/^\/actions\/\d+\/confirm$/) && request.method === "POST") {
      // Real fix, found by the typecheck catching it before this ever
      // deployed: id was declared with const inside the try block,
      // genuinely out of scope in the catch block below where the new
      // error log needed it — the same category of scoping mistake
      // already caught once tonight elsewhere. Declared here instead,
      // in the scope both blocks actually share.
      const id = Number(url.pathname.split("/")[2]);
      try {
        const action = await env.OFFICE_DB.prepare(
          "SELECT id, type, payload, source_transcript, status FROM pending_actions WHERE id = ?"
        )
          .bind(id)
          .first<{ id: number; type: string; payload: string; source_transcript: string; status: string }>();
        { const modeRefusal = action ? await actionModeRefusal(env, action.type) : null; if (modeRefusal) return modeRefusal; }

        if (!action) return Response.json({ error: "no such pending action" }, { status: 404 });
        if (action.status !== "pending") {
          return Response.json({ error: `action already ${action.status}` }, { status: 409 });
        }

        // Real, new, per direct instruction — the real, named gap from
        // earlier tonight: the status check above only protects against
        // a retry arriving AFTER the original fully completed, not two
        // near-simultaneous requests racing DURING processing, before
        // either has updated the status yet. An atomic claim closes
        // that gap precisely: this UPDATE can only ever genuinely
        // affect one row for one real request, even if two requests for
        // the same id reach this exact point at the same instant — the
        // second one to actually execute finds status is no longer
        // 'pending' and claims nothing. Every one of the 17 real action
        // types below keeps its own existing 'confirmed' transition
        // unchanged; it already works correctly from 'processing' the
        // same as it always did from 'pending'.
        // What is approved is what the person saw: a card corrected since (engine/held-edit.ts) is refused, and the claim takes only the payload read above.
        const saw = (await request.clone().json().catch(() => null)) as { seen?: unknown } | null;
        if (saw?.seen !== undefined && saw.seen !== await seenMark(action.payload)) return Response.json({ error: "stale", message: CHANGED_SINCE }, { status: 409 });
        const claim = await env.OFFICE_DB.prepare(
          "UPDATE pending_actions SET status = 'processing' WHERE id = ? AND status = 'pending' AND payload = ?"
        )
          .bind(id, action.payload)
          .run();
        if (claim.meta.changes !== 1) {
          return Response.json({ error: "already being processed" }, { status: 409 });
        }

        if (action.type === "identity_collision") {
          const payload = JSON.parse(action.payload) as {
            name: string;
            intendedRole: "customer" | "character";
            extraction: Extraction;
            transcript: string;
            captureId: number | null;
          };
          const replayRefused = await refuseReplayIfNotPermitted(request, env, id, payload.extraction);
          if (replayRefused) return replayRefused;
          // Real feature 2026-07-25 — Identity Collision, given
          // directly by Pierre. Confirming means the name genuinely
          // needs a real, new record in its intended table — an
          // installer can also, separately, become a real customer.
          // Creating that record here means the original extraction
          // can simply be reprocessed: the collision check naturally
          // won't fire a second time, since the name now exists in
          // its own, intended table, and reconcileCustomer/
          // reconcileCharacter finds it normally from here on.
          // Decided by Pierre 2026-10-04: "is this the same person, now acting as a customer too?" and the answer yes means the SAME
          // person, so the new record is linked to the person the existing one already has, exactly as the near-match answer links
          // its record. It used to insert an unlinked record, leaving one human as two unrelated entries. If the existing record has
          // no person yet, one is created and linked to both.
          await atomically(env, async (env) => {
          const existingEntity =
            payload.intendedRole === "customer"
              ? await env.OFFICE_DB.prepare("SELECT id, person_id FROM characters WHERE name = ? COLLATE NOCASE AND merged_into_character_id IS NULL ORDER BY id LIMIT 1")
                  .bind(payload.name)
                  .first<{ id: number; person_id: number | null }>()
              : await env.OFFICE_DB.prepare("SELECT id, person_id FROM customers WHERE name = ? COLLATE NOCASE AND merged_into_customer_id IS NULL ORDER BY id LIMIT 1")
                  .bind(payload.name)
                  .first<{ id: number; person_id: number | null }>();
          let samePersonId: number | null = existingEntity?.person_id ?? null;
          if (existingEntity && samePersonId === null) {
            const created = await env.OFFICE_DB.prepare("INSERT INTO people (name) VALUES (?) RETURNING id").bind(payload.name).first<{ id: number }>();
            samePersonId = created?.id ?? null;
            if (samePersonId !== null) {
              await env.OFFICE_DB.prepare(payload.intendedRole === "customer" ? "UPDATE characters SET person_id = ? WHERE id = ?" : "UPDATE customers SET person_id = ? WHERE id = ?")
                .bind(samePersonId, existingEntity.id)
                .run();
            }
          }
          if (payload.intendedRole === "customer") {
            await env.OFFICE_DB.prepare("INSERT INTO customers (name, person_id) VALUES (?, ?)").bind(payload.name, samePersonId).run();
          } else {
            await env.OFFICE_DB.prepare("INSERT INTO characters (name, relationship, person_id) VALUES (?, ?, ?)")
              .bind(payload.name, payload.extraction.character_relationship ?? null, samePersonId)
              .run();
          }
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          });
          const { capabilities: reprocessCapabilities, email: reprocessEmail } = await resolveCapabilities(request, env);
          const outcome = await processOneExtraction(
            env,
            payload.transcript,
            payload.extraction,
            [],
            ctx,
            payload.captureId,
            reprocessCapabilities,
            reprocessEmail
          );
          return Response.json({ status: "confirmed", ...outcome });
        }

        // Real, new handler, per direct instruction after a real,
        // live UX bug: the message asks a genuine yes/no question
        // only when there's exactly one real candidate — enforced
        // here too, not just at hold-time, since a request could
        // still arrive for a genuinely multi-candidate action this
        // app has no picker UI for yet (same real gap project_ambiguity
        // already has). "Yes, same person" means creating a real, new
        // row under the AS-SPOKEN name, linked to the confirmed
        // person's id — the same real pattern identity_collision
        // already uses above, so this exact spoken name resolves by
        // literal match on every future mention, without ever
        // re-triggering this same ambiguous check again.
        if (action.type === "ambiguous_person") {
          const payload = JSON.parse(action.payload) as {
            name: string;
            intendedRole: "customer" | "character";
            candidates: Array<{ id: number; name: string }>;
            candidateKind?: "customer";
            extraction: Extraction;
            transcript: string;
            captureId: number | null;
          };

          // Real, new extension, per direct instruction after real,
          // live fragmentation: REJECT-creates-new was the only real
          // way to resolve a multi-candidate case, and using it
          // repeatedly split one real business across three separate
          // customer records in a single evening. personId, optional,
          // in the request body, lets CONFIRM specify exactly which
          // real candidate was meant — usable today via a direct call
          // even with no picker UI yet, and it's the same real
          // mechanism a picker would call once built. The
          // single-candidate case keeps its exact previous behavior,
          // unchanged, when no personId is sent.
          const replayRefused = await refuseReplayIfNotPermitted(request, env, id, payload.extraction);
          if (replayRefused) return replayRefused;

          const body = (await request.json().catch(() => ({}))) as { personId?: number };

          // The customer name guard (opening.ts): the candidates are CUSTOMERS, and "the same one" means use that customer. The original message is processed again with the existing customer's own name, which now matches exactly.
          if (payload.candidateKind === "customer") {
            const picked = body.personId != null ? payload.candidates.find((c) => c.id === body.personId) : payload.candidates.length === 1 ? payload.candidates[0] : undefined;
            if (!picked) {
              await releaseClaim(env, id);
              return Response.json({ error: "Say which one it is: pass personId (the id of one of the candidates) in the request body.", candidates: payload.candidates }, { status: 400 });
            }
            await atomically(env, async (env) => {
              await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?").bind(id).run();
            });
            const { capabilities: sameCapabilities, email: sameEmail } = await resolveCapabilities(request, env);
            const sameOutcome = await processOneExtraction(env, payload.transcript, { ...payload.extraction, customer_name: picked.name }, [], ctx, payload.captureId, sameCapabilities, sameEmail, picked.id);
            return Response.json({ status: "confirmed", usedCustomerId: picked.id, ...sameOutcome });
          }

          let chosenPersonId: number;
          if (body.personId != null && payload.candidates.some((c) => c.id === body.personId)) {
            chosenPersonId = body.personId;
          } else if (payload.candidates.length === 1) {
            chosenPersonId = payload.candidates[0].id;
          } else {
            await releaseClaim(env, id);
            return Response.json(
              {
                error: "More than one real candidate — pass personId in the request body to specify which one.",
                candidates: payload.candidates,
              },
              { status: 400 }
            );
          }

          await atomically(env, async (env) => {
          if (payload.intendedRole === "customer") {
            await env.OFFICE_DB.prepare("INSERT INTO customers (name, person_id) VALUES (?, ?)").bind(payload.name, chosenPersonId).run();
          } else {
            await env.OFFICE_DB.prepare("INSERT INTO characters (name, relationship, person_id) VALUES (?, ?, ?)")
              .bind(payload.name, payload.extraction.character_relationship ?? null, chosenPersonId)
              .run();
          }

          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          });

          const { capabilities: reprocessCapabilities, email: reprocessEmail } = await resolveCapabilities(request, env);
          const outcome = await processOneExtraction(
            env,
            payload.transcript,
            payload.extraction,
            [],
            ctx,
            payload.captureId,
            reprocessCapabilities,
            reprocessEmail
          );
          return Response.json({ status: "confirmed", linkedToPersonId: chosenPersonId, ...outcome });
        }

        // Real, new handler, per direct instruction: "yes, update the
        // existing job" writes one real, permanent audit row per
        // field that actually changes — job_scope_id, capture_id,
        // field_name, old_value, new_value — before touching
        // job_scopes itself, so the full real history survives
        // regardless of what happens next. Only ever the two real
        // fields that have actually come up so far (scheduled_date/
        // scheduled_date_raw, installer_id) — no speculative fields
        // for changes that haven't happened yet.
        if (action.type === "job_scope_amendment") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            jobScopeId: number;
            jobScopeDescription: string;
            changes: Array<{ field: string; oldValue: string | null; newValue: string | null }>;
            customerId: number;
            observation: WorkObservationExtraction;
            installerId: number | null;
            transcript: string;
            captureId: number | null;
          };

          for (const change of payload.changes) {
            await env.OFFICE_DB.prepare(
              "INSERT INTO job_scope_amendments (job_scope_id, capture_id, field_name, old_value, new_value) VALUES (?, ?, ?, ?, ?)"
            )
              .bind(payload.jobScopeId, payload.captureId, change.field, change.oldValue, change.newValue)
              .run();
          }

          if (payload.observation.scheduled_date_raw) {
            const scheduledDate = resolveScheduledDate(payload.observation.scheduled_date_raw, nowInBusinessTimezone());
            await env.OFFICE_DB.prepare("UPDATE job_scopes SET scheduled_date_raw = ?, scheduled_date = ? WHERE id = ?")
              .bind(payload.observation.scheduled_date_raw, scheduledDate, payload.jobScopeId)
              .run();
          }
          if (payload.installerId !== null) {
            await env.OFFICE_DB.prepare("UPDATE job_scopes SET installer_id = ? WHERE id = ?")
              .bind(payload.installerId, payload.jobScopeId)
              .run();
          }

          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();

          return Response.json({ status: "confirmed", amendedJobScopeId: payload.jobScopeId, changes: payload.changes });
          });
        }

        // Real feature 2026-07-25 — Layer 2 (Project), the
        // ask-when-2-plus rung. Unlike every other confirmation in
        // this project, this one genuinely needs a choice among
        // several real options, not a simple yes — the real project
        // id must be given in the request body.
        if (action.type === "project_ambiguity") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            jobScopeId: number;
            candidates: Array<{ id: number; description: string | null }>;
          };
          const body = (await request.json().catch(() => ({}))) as { projectId?: number };
          const chosen = payload.candidates.find((c) => c.id === body.projectId);
          if (!chosen) {
            await releaseClaim(env, id);
            return Response.json(
              {
                error: "a real projectId matching one of the candidates must be given",
                candidates: payload.candidates,
              },
              { status: 400 }
            );
          }
          await env.OFFICE_DB.prepare("UPDATE job_scopes SET project_id = ? WHERE id = ?")
            .bind(chosen.id, payload.jobScopeId)
            .run();
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({ status: "confirmed", jobScopeId: payload.jobScopeId, attachedToProject: chosen });
          });
        }

        if (action.type === "payment") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as { customerId: number; amount: number | null };
          const payment = await recordPayment(env, payload.customerId, payload.amount, action.source_transcript);
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({ status: "confirmed", payment });
          });
        }

        if (action.type === "expense") {
          const payload = JSON.parse(action.payload) as {
            characterId: number | null;
            characterName?: string;
            customerId: number | null;
            customerName?: string;
            amount: number | null;
            description: string;
          };
          const category = await classifyExpenseCategory(env, payload.description);
          return await atomically(env, async (env) => {
          const expense = await recordExpense(
            env,
            payload.characterId,
            payload.amount,
            payload.description,
            action.source_transcript,
            payload.customerId,
            category
          );
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({ status: "confirmed", expense });
          });
        }

        // Real branch, per direct reasoning worked through with real,
        // verified CSV data: a genuinely still-outstanding, imported
        // historical invoice - the one case from a bulk import that
        // actually changes a customer's live, current balance. Only
        // created here, on explicit confirmation - never written
        // directly by the CSV import itself.
        if (action.type === "imported_invoice") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            customerId: number;
            description: string;
            amount: number;
            date: string | null;
            payments: Array<{ amount: number; date: string | null; method: string | null }>;
          };
          await env.OFFICE_DB.prepare(
            "INSERT INTO invoices (customer_id, description, amount, source_transcript) VALUES (?, ?, ?, ?)"
          )
            .bind(payload.customerId, payload.description, payload.amount, action.source_transcript)
            .run();
          for (const payment of payload.payments) {
            await env.OFFICE_DB.prepare("INSERT INTO payments (customer_id, amount, source_transcript) VALUES (?, ?, ?)")
              .bind(payload.customerId, payment.amount, `${action.source_transcript}, paid ${payment.date ?? ""} via ${payment.method ?? "unknown"}`)
              .run();
          }
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({ status: "confirmed" });
          });
        }

        // Real feature 2026-07-24 — the real prerequisite for Aged
        // Creditors, mirroring the real, guard()d payment write
        // exactly, just for the supplier side of money moving.
        if (action.type === "supplier_payment") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            characterId: number;
            characterName?: string;
            amount: number | null;
          };
          const supplierPayment = await recordSupplierPayment(env, payload.characterId, payload.amount, action.source_transcript);
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({ status: "confirmed", supplierPayment });
          });
        }

        // Real feature 2026-07-21 — Goods Received Notes, the second
        // stage of the real, three-way PO/GRN/Supplier Invoice design
        // pinned in DECISIONS.md. The real point of confirming this:
        // a real, deterministic quantity variance, computed in
        // recordGoodsReceived, returned here so Peter sees it
        // immediately, not buried in a debug route.
        if (action.type === "link_order") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as { purchaseOrderId: number; customerId: number; customerName?: string; supplierName?: string | null };
          const linked = await linkPurchaseOrderAndMoveCosts(env, payload.purchaseOrderId, payload.customerId);
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({
            status: "confirmed",
            linked,
            message: `Linked ${payload.supplierName ? `${payload.supplierName} ` : ""}order #${payload.purchaseOrderId} to ${payload.customerName ?? "the customer"}'s job.${linked.moved > 0 ? ` ${linked.moved} cost${linked.moved === 1 ? "" : "s"} already recorded for it${linked.movedAmount > 0 ? ` (R${linked.movedAmount} of supplier invoices)` : ""} now count${linked.moved === 1 ? "s" : ""} toward the job.` : ""}${linked.unmatched > 0 ? ` ${linked.unmatched} supplier invoice${linked.unmatched === 1 ? "" : "s"} could not be matched to ${linked.unmatched === 1 ? "its" : "their"} cost with certainty, so ${linked.unmatched === 1 ? "it was" : "they were"} left as ${linked.unmatched === 1 ? "it was" : "they were"}.` : ""}`,
          });
          });
        }

        if (action.type === "reopen_order") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as { purchaseOrderId: number; supplierName?: string };
          const reopened = await reopenPurchaseOrder(env, payload.purchaseOrderId);
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({
            status: "confirmed",
            reopened,
            message: reopened.alreadyOpen
              ? `${payload.supplierName ?? "That"} order #${payload.purchaseOrderId} is already open.`
              : `Reopened ${payload.supplierName ?? "the"} order #${payload.purchaseOrderId}.${reopened.reopenedShortages > 0 ? ` ${reopened.reopenedShortages} shortage${reopened.reopenedShortages === 1 ? "" : "s"} the cancellation had closed ${reopened.reopenedShortages === 1 ? "is" : "are"} open again.` : ""}`,
          });
          });
        }

        if (action.type === "cancel_order") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as { purchaseOrderId: number; supplierName?: string };
          const { email: cancelledBy } = await resolveCapabilities(request, env);
          const cancelled = await cancelPurchaseOrder(env, payload.purchaseOrderId, cancelledBy);
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({
            status: "confirmed",
            cancelled,
            message: cancelled.alreadyCancelled
              ? `${payload.supplierName ?? "That"} order #${payload.purchaseOrderId} was already cancelled.`
              : `Cancelled ${payload.supplierName ?? "the"} order #${payload.purchaseOrderId}.${cancelled.closedShortages > 0 ? ` ${cancelled.closedShortages} open shortage${cancelled.closedShortages === 1 ? "" : "s"} on it closed with it.` : ""}`,
          });
          });
        }

        if (action.type === "stock_add") {
          // Decided 2026-10-03 (Pierre): "Add to stock?" on delivery. Confirming registers each item
          // that is not yet stock and adds what arrived; rejecting just leaves the question on record
          // as declined, which is what stops it being asked again.
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as { items?: Array<{ name: string; unit: string | null; quantity: number }> };
          const added = await addDeliveredItemsToStock(env, Array.isArray(payload.items) ? payload.items : []);
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({
            status: "confirmed",
            addedToStock: added,
            message:
              added.length > 0
                ? `Added to stock: ${added.map((a) => `${a.name} (${a.quantity}${a.unit ? ` ${a.unit}` : ""})`).join(", ")}.`
                : "Nothing to add to stock.",
          });
          });
        }

        if (action.type === "goods_received") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            purchaseOrderId: number;
            supplierId: number | null;
            supplierName?: string;
            // Set on every hold made since 2026-10-03: the lines are placed against the supplier's
            // outstanding orders when confirmed. Older held actions lack it and are recorded the old way.
            allocate?: boolean;
            lineItems: Array<{ matched_description: string | null; quantity_received: number; item_description?: string | null; unit?: string | null }>;
          };
          // Real design decision 2026-07-21 — GRN capture stays open
          // to anyone in the organisation on purpose (quantity-only,
          // no money involved), but who actually recorded it is a
          // real, permanent fact, not an anonymous action.
          const { email: recordedByEmail } = await resolveCapabilities(request, env);
          if (payload.allocate && payload.supplierId != null) {
            // A delivery held in another unit from its order, with no conversion known, is not recorded number against number (that
            // would log a false shortage, 20 boxes against 50 sqm). It goes back to waiting and the question is asked; once the
            // conversion is said, confirming converts it. New deliveries cannot reach here unconverted (the question is asked
            // when they are first said); this catches one held before that was so.
            const outstandingNow = await getOutstandingOrderLines(env, payload.supplierId);
            const unitCheckNow = await checkDeliveryUnits(env, outstandingNow, payload.lineItems);
            if (unitCheckNow.unconverted.length > 0) {
              await releaseClaim(env, id);
              return Response.json(
                { error: deliveryUnitQuestion(payload.supplierName ?? "the supplier", unitCheckNow.unconverted, "confirm this again"), held: true },
                { status: 409 }
              );
            }
            const delivered = await recordDelivery(env, payload.supplierId, action.source_transcript, payload.lineItems, recordedByEmail);
            await env.OFFICE_DB.prepare(
              "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
            )
              .bind(id)
              .run();
            // Decided 2026-10-03 (Pierre): items that arrived and are not stock are asked about, once, with
            // a tap. Asked only after the delivery is safely recorded, and never allowed to undo it.
            let stockAsk: { id: number; message: string } | null = null;
            try {
              stockAsk = await proposeStockAdditions(env, delivered.notInStock, payload.supplierName ?? null);
            } catch {
              // The delivery itself is already recorded; a failed question is not a failed delivery.
            }
            return Response.json({
              status: "confirmed",
              goodsReceived: delivered,
              message: stockAsk ? `${deliveryRecordedMessage(delivered)} ${stockAsk.message}` : deliveryRecordedMessage(delivered),
              pendingActionId: stockAsk ? stockAsk.id : null,
              pendingActionType: stockAsk ? "stock_add" : null,
            });
          }
          const recorded = await recordGoodsReceived(
            env,
            payload.purchaseOrderId,
            payload.supplierId,
            action.source_transcript,
            payload.lineItems,
            recordedByEmail
          );
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({
            status: "confirmed",
            goodsReceived: recorded,
            // Said in words so the app can show it (decided 2026-10-03): what was
            // received, and that anything not on the order was logged as an exception.
            message: `Delivery recorded (GRN #${recorded.grnId}).${
              recorded.exceptions.length > 0
                ? ` ${recorded.exceptions.length} item(s) weren't on the order and were logged as delivery exceptions.`
                : ""
            }`,
          });
          });
        }

        // Real feature 2026-07-21 — Supplier Invoices, the third and
        // final stage of the real, three-way PO/GRN/Supplier Invoice
        // design pinned in DECISIONS.md. Creates a real expense here,
        // on confirmation, and returns both real, computed
        // reconciliations — quantity and price — directly, not buried
        // in a debug route.
        if (action.type === "supplier_invoice") {
          const payload = JSON.parse(action.payload) as {
            purchaseOrderId: number | null;
            supplierId: number | null;
            supplierName?: string;
            supplierReference: string | null;
            lineItems: Array<{ matched_description: string | null; quantity_billed: number; unit_price_billed: number | null; po_line_item_id?: number | null }>;
          };
          // Backstop: two copies of one invoice may have been held before this check existed. The second is not recorded; it goes back to
          // waiting with the reason, and can be rejected.
          if (payload.supplierId != null && payload.supplierReference) {
            const recordedAlready = await env.OFFICE_DB.prepare("SELECT supplier_reference, amount, created_at FROM supplier_invoices WHERE supplier_id = ? AND supplier_reference IS NOT NULL")
              .bind(payload.supplierId)
              .all<{ supplier_reference: string; amount: number; created_at: string }>();
            const wanted = normalizeInvoiceReference(payload.supplierReference);
            const hit = (recordedAlready.results ?? []).find((r) => normalizeInvoiceReference(r.supplier_reference) === wanted);
            if (hit) {
              await releaseClaim(env, id);
              return Response.json(
                { error: duplicateInvoiceMessage(payload.supplierName ?? "the supplier", payload.supplierReference, { kind: "recorded", amount: hit.amount, date: String(hit.created_at).slice(0, 10) }), held: true },
                { status: 409 }
              );
            }
          }
          const category = await classifyForSupplierInvoice(env, payload.supplierReference);
          return await atomically(env, async (env) => {
          const recorded = await recordSupplierInvoice(
            env,
            payload.purchaseOrderId,
            payload.supplierId,
            payload.supplierReference,
            action.source_transcript,
            payload.lineItems,
            category
          );
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({ status: "confirmed", supplierInvoice: recorded });
          });
        }

        // Real feature 2026-07-24 — Variance Disposition, the real,
        // second half: a credit resolution's real financial write-off,
        // confirmed here since real money is moving. The confirming
        // user's identity is resolved directly here — the real,
        // guarded moment this matters, unlike raising a plain reason.
        if (action.type === "variance_disposition") {
          const payload = JSON.parse(action.payload) as {
            grnLineItemId: number;
            description: string;
            reason: string | null;
            resolution: string | null;
            creditAmount: number | null;
          };
          const { email: confirmedByEmail } = await resolveCapabilities(request, env);
          const category = await classifyForVarianceDisposition(env, payload.grnLineItemId, payload.reason, payload.resolution, payload.creditAmount);
          return await atomically(env, async (env) => {
          const recorded = await recordVarianceDisposition(
            env,
            payload.grnLineItemId,
            payload.reason,
            payload.resolution,
            payload.creditAmount,
            confirmedByEmail,
            category
          );
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({ status: "confirmed", disposition: recorded });
          });
        }

        if (action.type === "invoice") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            customerId: number;
            customerName?: string;
            description: string;
            amount: number;
            lineItems?: LineItemWithTotal[];
            jobScopeId?: number | null;
          };
          const invoice = await recordInvoice(
            env,
            payload.customerId,
            payload.description,
            payload.amount,
            action.source_transcript,
            payload.lineItems ?? [],
            payload.jobScopeId ?? null
          );
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          const { pdfUrl, shareMessage } = await buildDocumentResponse(
            env,
            url.origin,
            "invoice",
            invoice.id,
            payload.customerName,
            invoice.amount,
            (p) => signDocumentPath(env, p, CUSTOMER_LINK_TTL_MS),
            (await resolveCapabilities(request, env)).email
          );
          return Response.json({ status: "confirmed", invoice, pdfUrl, shareMessage });
          });
        }

        if (action.type === "quotation") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            customerId: number;
            customerName?: string;
            description: string;
            amount: number;
            lineItems?: LineItemWithTotal[];
            jobScopeId?: number | null;
          };
          const quotation = await recordQuotation(
            env,
            payload.customerId,
            payload.description,
            payload.amount,
            action.source_transcript,
            payload.lineItems ?? [],
            payload.jobScopeId ?? null
          );
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          const { pdfUrl, shareMessage } = await buildDocumentResponse(
            env,
            url.origin,
            "quotation",
            quotation.id,
            payload.customerName,
            quotation.amount,
            (p) => signDocumentPath(env, p, CUSTOMER_LINK_TTL_MS),
            (await resolveCapabilities(request, env)).email
          );
          return Response.json({ status: "confirmed", quotation, pdfUrl, shareMessage });
          });
        }

        if (action.type === "convert_quote") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            quotationId: number;
            customerId: number;
            customerName?: string;
            description: string;
            remainingBalance: number;
          };
          const result = await convertQuoteToInvoice(
            env,
            payload.quotationId,
            payload.customerId,
            payload.description,
            payload.remainingBalance,
            action.source_transcript
          );
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          // This path produces a real invoice too — often the more
          // meaningful message of the three ("your job is done, here's
          // the final balance") — same shared helper as the other two,
          // since it reports the same KIND of result (a document).
          const { pdfUrl, shareMessage } = await buildDocumentResponse(
            env,
            url.origin,
            "invoice",
            result.invoiceId,
            payload.customerName,
            payload.remainingBalance,
            (p) => signDocumentPath(env, p, CUSTOMER_LINK_TTL_MS),
            (await resolveCapabilities(request, env)).email
          );
          return Response.json({ status: "confirmed", invoice: result, pdfUrl, shareMessage });
          });
        }

        if (action.type === "customer_fact") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            customerId: number;
            key: string;
            value: string;
          };
          await applyStructuredFact(env, payload.customerId, payload.key, payload.value, action.source_transcript);
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({ status: "confirmed", key: payload.key, value: payload.value });
          });
        }

        if (action.type === "character_fact") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            characterId: number;
            key: string;
            value: string;
          };
          await applyCharacterFact(env, payload.characterId, payload.key, payload.value, action.source_transcript);
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({ status: "confirmed", key: payload.key, value: payload.value });
          });
        }

        if (action.type === "schema_candidate") {
          // Acknowledged only — this never runs a migration itself. The
          // actual ALTER TABLE / CREATE TABLE stays a deliberate, manual
          // step, the same way it has been all day.
          return await atomically(env, async (env) => {
          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'confirmed', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return Response.json({
            status: "acknowledged",
            note: "No migration was run. Add the column or table yourself when ready.",
            payload: JSON.parse(action.payload),
          });
          });
        }

        // A held type with a declared CAPABILITY CONTRACT (worker/src/capability-contract.ts, the proof on branch claim/proof-1): the contract's OWN permission, this business's
        // availability and the payload are checked here whatever the old confirm-permission map let through, and the execution and the confirmation are one atomic unit.
        // Every legacy type above is untouched. A refusal puts the claim back, exactly as the unknown-type case below does.
        const contract = contractForHeldType(action.type);
        if (contract) {
          const member = await getMemberContext(request, env);
          const decided = await executeThroughContract(env, contract, { id, payload: action.payload }, { email: member?.email ?? null, caps: member?.caps ?? [] });
          if (decided.status !== 200) await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'pending' WHERE id = ?").bind(id).run();
          else if (changesBank(action)) ctx.waitUntil(tellBankChanged(env).catch(() => 0));
          return Response.json(decided.body, { status: decided.status });
        }

        // Real, new, per direct instruction: this action was genuinely
        // claimed above (now 'processing'), but no real type matched,
        // so nothing actually happened — reverted back to 'pending'
        // rather than left stuck, so a future, correct confirm attempt
        // (after a real code fix adds support for this type, say)
        // isn't permanently blocked by a claim that did no real work.
        await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'pending' WHERE id = ?").bind(id).run();
        return Response.json({ error: `unknown pending action type: ${action.type}` }, { status: 400 });
      } catch (err) {
        // This handler never had error handling wrapped around it at
        // all — an uncaught exception here just produced Cloudflare's
        // generic crash page, with no way to see what actually broke.
        // Real, added tonight: also logged with the same requestId as
        // the request that triggered it, searchable afterward, not
        // only visible if someone happened to be watching the live
        // stream at the exact moment this specific confirm broke.
        //
        // Also reverted back to 'pending' here, per direct instruction
        // — a genuine failure partway through real work must not
        // leave the action permanently stuck at 'processing', unable
        // to ever be confirmed or retried again. Best-effort: if even
        // this revert fails, there's nothing further to do beyond
        // what's already logged above.
        const detail = err instanceof Error ? err.message : String(err);
        log("error", requestId, "confirm handler threw", { actionId: id, detail });
        try {
          await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'pending' WHERE id = ?").bind(id).run();
        } catch {
          // Nothing further to do if even the revert fails.
        }
        return Response.json({ error: "confirm handler threw", detail }, { status: 500 });
      }
    }

    if (url.pathname.match(/^\/actions\/\d+\/reject$/) && request.method === "POST") {
      const id = Number(url.pathname.split("/")[2]);
      try {
        // Real, deliberate difference from every other action type's
        // reject, per direct instruction after a real, live UX bug:
        // "no, it's a different person" must still complete the real
        // message it came from — discarding it entirely, this action
        // type's only behavior until now, would silently lose "Sepo
        // doing the install" along with the identity question, not just
        // decline the match. Every other action type keeps the real,
        // original discard-only behavior below, unchanged.
        const action = await env.OFFICE_DB.prepare(
          "SELECT id, type, payload, status FROM pending_actions WHERE id = ?"
        )
          .bind(id)
          .first<{ id: number; type: string; payload: string; status: string }>();
        { const modeRefusal = action ? await actionModeRefusal(env, action.type) : null; if (modeRefusal) return modeRefusal; }

        if (!action) return Response.json({ error: "no such pending action" }, { status: 404 });
        if (action.status !== "pending") {
          return Response.json({ error: `action already ${action.status}` }, { status: 409 });
        }

        // Real, new, per direct instruction — the same real gap as
        // confirm, found and fixed in the same pass: ambiguous_person
        // and job_scope_amendment below both do real, consequential
        // work (creating a real person/customer/character row, or a
        // real job scope) after only a non-atomic read of status, the
        // exact shape that let two near-simultaneous requests both
        // pass the check before either updated it. The plain fallback
        // path further down was already safe on its own (a direct
        // UPDATE ... WHERE status = 'pending'), but claiming here
        // first, for all three paths alike, is simpler and more
        // consistent than reasoning about two different protections
        // for two different shapes.
        const claim = await env.OFFICE_DB.prepare(
          "UPDATE pending_actions SET status = 'processing' WHERE id = ? AND status = 'pending'"
        )
          .bind(id)
          .run();
        if (claim.meta.changes !== 1) {
          return Response.json({ error: "already being processed" }, { status: 409 });
        }

        if (action.type === "ambiguous_person") {
          const payload = JSON.parse(action.payload) as {
            name: string;
            intendedRole: "customer" | "character";
            extraction: Extraction;
            transcript: string;
            captureId: number | null;
          };

          const replayRefused = await refuseReplayIfNotPermitted(request, env, id, payload.extraction);
          if (replayRefused) return replayRefused;

          const newPersonId = await atomically(env, async (env) => {
          const insertedPerson = await env.OFFICE_DB.prepare("INSERT INTO people (name) VALUES (?) RETURNING id")
            .bind(payload.name)
            .first<{ id: number }>();
          const newPersonId = insertedPerson!.id;

          if (payload.intendedRole === "customer") {
            await env.OFFICE_DB.prepare("INSERT INTO customers (name, person_id) VALUES (?, ?)").bind(payload.name, newPersonId).run();
          } else {
            await env.OFFICE_DB.prepare("INSERT INTO characters (name, relationship, person_id) VALUES (?, ?, ?)")
              .bind(payload.name, payload.extraction.character_relationship ?? null, newPersonId)
              .run();
          }

          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'rejected', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();
          return newPersonId;
          });

          const { capabilities: reprocessCapabilities, email: reprocessEmail } = await resolveCapabilities(request, env);
          const outcome = await processOneExtraction(
            env,
            payload.transcript,
            payload.extraction,
            [],
            ctx,
            payload.captureId,
            reprocessCapabilities,
            reprocessEmail
          );
          return Response.json({ status: "rejected_as_new_person", newPersonId, ...outcome });
        }

        // Real, new branch, per direct instruction: "no, it's a separate
        // new job" must actually create that job — exactly what would
        // have happened had the amendment check never fired — not just
        // discard the real content of the message the way this
        // action type's reject would otherwise do.
        if (action.type === "job_scope_amendment") {
          return await atomically(env, async (env) => {
          const payload = JSON.parse(action.payload) as {
            customerId: number;
            observation: WorkObservationExtraction;
            installerId: number | null;
            transcript: string;
            captureId: number | null;
          };

          const recorded = await recordWorkObservation(
            env,
            payload.customerId,
            payload.observation,
            payload.transcript,
            payload.installerId,
            payload.captureId
          );

          await env.OFFICE_DB.prepare(
            "UPDATE pending_actions SET status = 'rejected', resolved_at = datetime('now') WHERE id = ?"
          )
            .bind(id)
            .run();

          return Response.json({ status: "rejected_as_new_job", newJobScopeId: recorded.jobScopeId });
          });
        }

        await env.OFFICE_DB.prepare(
          "UPDATE pending_actions SET status = 'rejected', resolved_at = datetime('now') WHERE id = ?"
        )
          .bind(id)
          .run();
        if (action.type === "identity_collision") {
          // Decided by Pierre 2026-10-04: "no, someone else was meant" used to drop what was said without a word, and the person
          // had to notice and say it all again. Now the reply says what was not recorded.
          let said = "";
          try {
            said = String((JSON.parse(action.payload) as { transcript?: string }).transcript ?? "").trim();
          } catch {
            said = "";
          }
          const shown = said.length > 120 ? `${said.slice(0, 117)}...` : said;
          return Response.json({
            status: "rejected",
            id,
            message: shown
              ? `Okay, nothing was recorded. I didn't act on "${shown}". Say it again with the name you meant.`
              : "Okay, nothing was recorded. Say it again with the name you meant.",
          });
        }
        return Response.json({ status: "rejected", id });
      } catch (err) {
        // Real, new, per direct instruction — the same real gap as
        // confirm, fixed the same way: this handler never had error
        // handling wrapped around it at all before now. Logged with
        // the same requestId as the request that triggered it, and
        // reverted back to 'pending' rather than left stuck at
        // 'processing' forever if a genuine failure happens partway
        // through real work (creating the new person, recording the
        // new job scope).
        const detail = err instanceof Error ? err.message : String(err);
        log("error", requestId, "reject handler threw", { actionId: id, detail });
        try {
          await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'pending' WHERE id = ?").bind(id).run();
        } catch {
          // Nothing further to do if even the revert fails.
        }
        return Response.json({ error: "reject handler threw", detail }, { status: 500 });
      }
    }

    // The third way out of the customer name question (Pierre, 2026-10-29): "neither, here is the right name" (the original message is processed again with it: an exact match goes on, a near match asks again, nothing matching is a new
    // customer) or "forget it" (nothing is recorded). Authorized exactly like confirm and reject (auth.ts ACTION_ROUTE). Only for a customer name question; a name that is not usable is refused and the question stays open.
    if (url.pathname.match(/^\/actions\/\d+\/correct$/) && request.method === "POST") {
      const id = Number(url.pathname.split("/")[2]);
      try {
        const action = await env.OFFICE_DB.prepare("SELECT id, type, payload, status FROM pending_actions WHERE id = ?").bind(id).first<{ id: number; type: string; payload: string; status: string }>();
        if (!action) return Response.json({ error: "no such pending action" }, { status: 404 });
        if (action.status !== "pending") return Response.json({ error: `action already ${action.status}` }, { status: 409 });
        const payload = (() => { try { return JSON.parse(action.payload) as { intendedRole?: string; extraction: Extraction; transcript: string; captureId: number | null }; } catch { return null; } })();
        // Either near-match question about a CUSTOMER name: the one raised by the name guard (candidateKind "customer") and the older one raised by the canonical people check. A question about a character is not corrected here.
        if (action.type !== "ambiguous_person" || !payload || payload.intendedRole !== "customer") return Response.json({ error: "only a customer name question can be corrected" }, { status: 400 });
        const body = (await request.json().catch(() => ({}))) as { name?: unknown; discard?: unknown };
        const discard = body.discard === true;
        const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : null;
        if (!discard && (name === null || name.length < 2 || name.length > 80 || !/^[\p{L}][\p{L}\p{N} .'’&-]*$/u.test(name))) {
          return Response.json({ error: "Tell me the right name, or ask me to forget it. The question is still open." }, { status: 400 });
        }
        const claim = await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'processing' WHERE id = ? AND status = 'pending'").bind(id).run();
        if (claim.meta.changes !== 1) return Response.json({ error: "already being processed" }, { status: 409 });
        const replayRefused = await refuseReplayIfNotPermitted(request, env, id, payload.extraction);
        if (replayRefused) return replayRefused;
        await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'rejected', resolved_at = datetime('now') WHERE id = ?").bind(id).run();
        if (discard || name === null) {
          const said = String(payload.transcript ?? "").trim();
          const shown = said.length > 120 ? `${said.slice(0, 117)}...` : said;
          return Response.json({ status: "discarded", id, message: shown ? `Okay, nothing was recorded. I didn't act on "${shown}". Say it again with the name you meant.` : "Okay, nothing was recorded. Say it again with the name you meant." });
        }
        const { capabilities: fixCapabilities, email: fixEmail } = await resolveCapabilities(request, env);
        // A corrected name goes through the normal resolution: an exact name wins (reconcileCustomer), a near match asks again, nothing matching is new.
        const outcome = await processOneExtraction(env, payload.transcript, { ...payload.extraction, customer_name: name }, [], ctx, payload.captureId, fixCapabilities, fixEmail);
        return Response.json({ status: "corrected", correctedTo: name, ...outcome });
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        log("error", requestId, "correct handler threw", { actionId: id, detail });
        try { await env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'pending' WHERE id = ? AND status = 'processing'").bind(id).run(); } catch { /* nothing further to do */ }
        return Response.json({ error: "correct handler threw", detail }, { status: 500 });
      }
    }

    // "Talk" mode. Full pipeline: store audio, transcribe, extract,
    // reconcile, guard, remember.
    if (url.pathname === "/files/audio" && request.method === "POST") {
      const formData = await request.formData();
      const audio = formData.get("audio");
      const historyRaw = formData.get("history");
      // Real, per direct instruction — extending the same real
      // idempotency protection to the upload path: a real network drop
      // after the server has already stored the file and done real
      // work, but before the response reaches the client, looks
      // identical to total failure from the app's side — without this,
      // the same audio/photo/document would be captured and processed
      // twice.
      const idempotencyKey = (formData.get("idempotency_key") as string | null) ?? null;
      const idempotencyResult = await checkIdempotencyKey(env, idempotencyKey);
      if (idempotencyResult) return idempotencyResult;
      let history: HistoryTurn[] = [];
      if (typeof historyRaw === "string") {
        try {
          history = JSON.parse(historyRaw);
        } catch {
          history = [];
        }
      }

      if (!(audio instanceof File)) {
        return Response.json({ error: "missing audio file" }, { status: 400 });
      }

      const audioBuffer = await audio.arrayBuffer();
      const key = `voice-notes/${Date.now()}-${crypto.randomUUID()}.m4a`;

      const [, { transcript, transcriptionError }] = await Promise.all([
        env.OFFICE_VAULT.put(key, audioBuffer),
        transcribe(env, audioBuffer),
      ]);

      // Real feature 2026-07-17 — extending Principle 26 to the last
      // real, live entry point that didn't have it: voice upload was
      // still using the default (full-access) capabilities, unlike
      // /messages/text, which already resolves the real session.
      const { capabilities: voiceCapabilities, email: voiceEmail, role: voiceRole } = await resolveCapabilities(request, env);
      // Found by the characterization recordings 2026-10-04: when the transcription failed or came back empty, the audio was
      // stored but NOTHING was written to the database, so no record pointed at the file and it could never be found or
      // retried, while the person was told it had been received. Documents and photos have always logged a capture before
      // anything else; audio only did so inside a successful transcription.
      if (!transcript) await logCapture(env, "[voice note — transcription unavailable]", "voice", key);
      let captured: number | null = null;
      // The same read layer as the typed route (read-layer.ts).
      const spokenRead = transcript ? await tryReadLayer(env, transcript, { role: voiceRole }) : null;
      if (transcript && spokenRead) captured = await logCapture(env, transcript, "voice", key);
      // The same conversation front door as the typed route (converse-moonshot.ts).
      const spokenMoon = transcript && !spokenRead ? await tryMoonshot(env, transcript, { email: voiceEmail, role: voiceRole, capabilities: voiceCapabilities }, request.headers.get("X-Converse-Config")) : null;
      if (transcript && spokenMoon !== null && (spokenMoon.kind === "reply" || spokenMoon.kind === "fallback")) captured = await logCapture(env, transcript, "voice", key);
      let processed = transcript
        ? spokenRead ? followUpReply(transcript, spokenRead.message) : spokenMoon !== null && (spokenMoon.kind === "reply" || spokenMoon.kind === "fallback") ? followUpReply(transcript, spokenMoon.message) : await processTranscript(env, transcript, ctx, history, "voice", key, voiceCapabilities, voiceEmail, (id) => { captured = id; })
        : {
            extraction: null,
            extractionRaw: null,
            extractionRawText: null,
            customer: null,
            pendingActionId: null,
            factPendingActionId: null,
            message: "Voice note received (transcription unavailable).",
            rewrittenQuery: "",
          };

      // Same as the typed route: a spoken message with nothing to act on can be answered in words (converse.ts); anything else is untouched.
      const spoken = transcript && !spokenRead && !(spokenMoon !== null && (spokenMoon.kind === "reply" || spokenMoon.kind === "fallback")) ? await tryConverse(env, transcript, processed, { email: voiceEmail, capabilities: voiceCapabilities }) : null;
      if (spoken !== null) processed = { ...processed, message: spoken };
      await recordInteraction(env, { actorEmail: voiceEmail, source: "voice", captureId: captured, processed, viewing: contextFromHeader(request.headers.get("X-Office-Context")).context, ...(spokenRead ? { interpreted: { intent: "lookup", read_layer: spokenRead.kind } } : spokenMoon !== null && (spokenMoon.kind !== "pass" || spokenMoon.trace.outcome === "error") ? { interpreted: interpretedFor(spokenMoon, processed.extraction) } : {}) });   // swallowed on failure: it can never change a reply
      const audioResponseBody = JSON.stringify({ status: "stored", key, transcript, transcriptionError, ...withExperience(processed) });
      await completeIdempotencyKey(env, idempotencyKey, audioResponseBody);
      return new Response(audioResponseBody, { headers: { "Content-Type": "application/json" } });
    }

    // Photo capture. The raw image itself is what was actually
    // captured — same role a transcript plays for voice — so the
    // capture row and its real R2 key exist the instant it arrives,
    // before Kimi's vision description ever runs.
    // The third "sense" alongside voice and photos — a supplier
    // quote, an existing invoice, a scanned form. Same receptacle-
    // first discipline: the raw file is stored reliably before any
    // understanding is attempted, mirroring /files/photo exactly.
    // Honest limitation, not silently overclaimed: an image gets the
    // same real vision description photos already get; a genuine PDF
    // is captured and stored reliably but its text isn't extracted
    // yet — no PDF-parsing capability exists in this environment
    // today, and pdf-lib (already a dependency) is a generation/
    // manipulation library, not a text-extraction one. Named as a
    // real, explicit gap rather than pretended solved.
    // Real, separate, deterministic path for bulk customer
    // onboarding, per direct reasoning: a CSV has real, structured
    // columns - no AI inference needed, unlike a PDF's raw text. This
    // is genuinely different from - and does not touch - the existing
    // voice-first pipeline. Reuses reconcileCustomer directly, the
    // same, proven dedupe logic voice capture already uses, not
    // reinvented. V1 scope, deliberately narrow: customers only (name,
    // address) - no money, no guard() question, the simplest real
    // table to get right first.
    // Real, second half of bulk onboarding, per direct reasoning
    // worked through against the actual, real, uploaded file - not
    // assumed. Every row becomes a real invoice + its real payment
    // history unconditionally, since these are historical records,
    // not new financial decisions. But rows with a real, positive
    // balance due - genuinely still outstanding today, confirmed 24
    // of 295 real rows via direct verification against the real file
    // - are held via the same, already-proven guard()/pending
    // mechanism rather than silently, immediately changing a
    // customer's current balance. Reuses reconcileCustomer directly,
    // the same dedupe logic already proven for the customer import.
    if (url.pathname === "/files/invoices-csv-import" && request.method === "POST") {
      const formData = await request.formData();
      const csvFile = formData.get("csv");
      if (!(csvFile instanceof File)) {
        return Response.json({ error: "missing csv file" }, { status: 400 });
      }

      const text = await csvFile.text();
      const rows = readCsv(text);
      if (rows.length < 2) {
        return Response.json({ error: "CSV has no data rows" }, { status: 400 });
      }

      // The columns are found by NAME from lists of aliases (csv-import.ts), so an export from any invoicing tool works, not only Invoice Simple's: "Invoice No." or "Inv #", "Customer Name", "Amount (incl. VAT)", a
      // semicolon-separated file, a byte-order mark in front of the first header. A client and a total are needed; the invoice number, date, balance and payment details are used when they are there.
      const header = rows[0].map((h) => h.trim());
      const columns = matchColumns(rows[0], INVOICE_COLUMNS);
      const invoiceIdx = columns.index.invoice ?? -1;
      const dateIdx = columns.index.date ?? -1;
      const clientIdx = columns.index.client ?? -1;
      const totalIdx = columns.index.total ?? -1;
      const balanceIdx = columns.index.balance ?? -1;
      const detailsIdx = columns.index.details ?? -1;
      const paidIdx = columns.index.paid ?? -1;
      // The label an Invoice Simple export has always had (its three columns spelled exactly as it spells them); any other export is labelled as a CSV import.
      const invoiceSimple = header.includes("Invoice") && header.includes("Client") && header.includes("Total");
      if (clientIdx === -1 || totalIdx === -1) {
        return Response.json({ error: `I couldn't find the columns I need: the customer's name and the invoice total (a column that says EXCL. VAT is not used as the total). The columns I found are: ${header.filter(Boolean).join(", ")}`, found: header }, { status: 400 });
      }
      // Money is never guessed at: an invoice that is already paid and one that is still owed are handled differently (the first is record-keeping, the second changes a customer's balance and is held for confirmation), so a file
      // that gives no way to tell them apart is refused rather than assumed to be one or the other.
      if (balanceIdx === -1 && paidIdx === -1 && detailsIdx === -1) {
        return Response.json({ error: `I can't tell which invoices are already paid: the file has no balance, paid or payment column. Add a "Balance" (what is still owed) or "Paid" column and import it again. The columns I found are: ${header.filter(Boolean).join(", ")}`, found: header }, { status: 400 });
      }

      return await atomically(env, async (env) => {
let imported = 0;
      let heldForConfirmation = 0;
      let skipped = 0;
      const skippedRows: number[] = [];
      let alreadyImported = 0;
      const similar = similarNameTracker();
      // SAFE TO RETRY: what an earlier import already brought in (an invoice, or one still waiting for confirmation) is recognised by customer and description and is not brought in a second time. Before this, importing the
      // same file twice doubled every invoice.
      const alreadyThere = new Set<string>();
      for (const r of (await env.OFFICE_DB.prepare("SELECT customer_id, description FROM invoices WHERE description LIKE 'Imported invoice %'").all<{ customer_id: number; description: string }>()).results ?? []) alreadyThere.add(`${r.customer_id}|${r.description}`);
      for (const r of (await env.OFFICE_DB.prepare("SELECT payload FROM pending_actions WHERE type = 'imported_invoice' AND status IN ('pending', 'processing')").all<{ payload: string }>()).results ?? []) {
        try {
          const p = JSON.parse(r.payload) as { customerId?: number; description?: string };
          alreadyThere.add(`${p.customerId}|${p.description}`);
        } catch {
          // a payload that cannot be read cannot be a duplicate of anything
        }
      }

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const clientName = row[clientIdx]?.trim();
        const total = parseMoney(row[totalIdx]);
        // Without an invoice number column, the date and the amount stand in for it ("2026-10-01, R100.00").
        const invoiceNumber = invoiceIdx !== -1 ? row[invoiceIdx]?.trim() : [dateIdx !== -1 ? (row[dateIdx] ?? "").trim() : "", Number.isFinite(total) ? `R${total.toFixed(2)}` : ""].filter(Boolean).join(", ");

        // A total that is not a positive amount (a credit note, a blank, a word) is skipped and reported, never imported as an invoice.
        if (!invoiceNumber || !clientName || !(total > 0)) {
          skipped++;
          skippedRows.push(i + 1);
          continue;
        }

        const customer = await reconcileCustomerForImport(env, clientName);
        if (!customer) {
          skipped++;
          skippedRows.push(i + 1);
          continue;
        }

        similar.note(customer, clientName, i + 1);
        const payments = detailsIdx !== -1 ? parsePaymentDetails(row[detailsIdx]) : [];
        // What is still owed: the balance column if there is one; otherwise the total less what was paid (the paid column, or the payments listed).
        const paidFromFile = paidIdx !== -1 ? parseMoney(row[paidIdx]) || 0 : payments.reduce((sum, pay) => sum + pay.amount, 0);
        const balance = balanceIdx !== -1 ? parseMoney(row[balanceIdx]) || 0 : total - paidFromFile;
        const description = `Imported invoice ${invoiceNumber}${invoiceSimple ? " (Invoice Simple)" : " (CSV import)"}`;
        if (alreadyThere.has(`${customer.id}|${description}`)) {
          alreadyImported++;
          continue;
        }
        alreadyThere.add(`${customer.id}|${description}`);
        const sourceNote = `CSV import: ${invoiceNumber}, ${clientName}`;

        if (balance > 0.01) {
          // Real, genuinely still-outstanding invoice - held, not
          // written directly, per the real reasoning that this is the
          // one case that actually changes a customer's live balance.
          await holdForConfirmation(
            env,
            "imported_invoice",
            { customerId: customer.id, description, amount: total, date: row[dateIdx] || null, payments },
            sourceNote
          );
          heldForConfirmation++;
        } else {
          // Fully settled historical record - real, unconditional
          // import. Net effect on the live balance is zero either
          // way, so this is recordkeeping, not a new financial
          // decision requiring confirmation.
          await env.OFFICE_DB.prepare(
            "INSERT INTO invoices (customer_id, description, amount, source_transcript) VALUES (?, ?, ?, ?)"
          )
            .bind(customer.id, description, total, sourceNote)
            .run();
          for (const payment of payments) {
            await env.OFFICE_DB.prepare("INSERT INTO payments (customer_id, amount, source_transcript) VALUES (?, ?, ?)")
              .bind(customer.id, payment.amount, `${sourceNote}, paid ${payment.date ?? ""} via ${payment.method ?? "unknown"}`)
              .run();
          }
          // A settled invoice with no payments listed (the file gives the amount but not the details) still needs its payment, or the customer's balance would be inflated by the whole invoice.
          const settled = total - Math.max(balance, 0);
          if (payments.length === 0 && settled > 0.01) {
            await env.OFFICE_DB.prepare("INSERT INTO payments (customer_id, amount, source_transcript) VALUES (?, ?, ?)")
              .bind(customer.id, Math.round(settled * 100) / 100, `${sourceNote}, settled per the file`)
              .run();
          }
          imported++;
        }
      }

      return Response.json({ status: "ok", totalRows: rows.length - 1, imported, heldForConfirmation, skipped, skippedRows, alreadyImported, possibleDuplicateCount: similar.count(), possibleDuplicates: similar.list(), columns: { found: columns.found, ignored: columns.ignored } });
});
    }

    // Bulk import of a business's team, suppliers and materials (imports.ts). Owner-only by the gate's default, like the other imports.
    if (url.pathname === "/files/team-csv-import" && request.method === "POST") return await bulkImportRoute(request, env, "team");
    if (url.pathname === "/files/suppliers-csv-import" && request.method === "POST") return await bulkImportRoute(request, env, "suppliers");
    if (url.pathname === "/files/products-csv-import" && request.method === "POST") return await bulkImportRoute(request, env, "products");

    if (url.pathname === "/files/customers-csv-import" && request.method === "POST") {
      const formData = await request.formData();
      const csvFile = formData.get("csv");
      if (!(csvFile instanceof File)) {
        return Response.json({ error: "missing csv file" }, { status: 400 });
      }

      const text = await csvFile.text();
      const rows = readCsv(text);
      if (rows.length < 2) {
        return Response.json({ error: "CSV has no data rows" }, { status: 400 });
      }

      // Real, deterministic header mapping - matching known aliases,
      // never inferred. A column that doesn't match any known alias
      // is simply ignored, not guessed at.
      const header = rows[0].map((h) => h.trim().toLowerCase());
      const nameIndex = header.findIndex((h) => ["name", "customer", "customer name", "client", "client name"].includes(h));
      const addressIndex = header.findIndex((h) => ["address", "customer address"].includes(h));

      if (nameIndex === -1) {
        return Response.json({ error: "No recognizable name column found in the CSV header" }, { status: 400 });
      }

      return await atomically(env, async (env) => {
let created = 0;
      let matched = 0;
      let skipped = 0;
      const skippedRows: number[] = [];
      const similar = similarNameTracker();

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const rawName = row[nameIndex]?.trim();
        if (!rawName) {
          skipped++;
          skippedRows.push(i + 1);
          continue;
        }

        const customer = await reconcileCustomerForImport(env, rawName);
        if (!customer) {
          skipped++;
          skippedRows.push(i + 1);
          continue;
        }

        similar.note(customer, rawName, i + 1);
        if (customer.matched) {
          matched++;
        } else {
          created++;
        }

        const address = addressIndex !== -1 ? row[addressIndex]?.trim() : undefined;
        if (address) {
          await env.OFFICE_DB.prepare("UPDATE customers SET address = COALESCE(address, ?) WHERE id = ?")
            .bind(address, customer.id)
            .run();
        }
      }

      return Response.json({ status: "ok", totalRows: rows.length - 1, created, matched, skipped, skippedRows, possibleDuplicateCount: similar.count(), possibleDuplicates: similar.list() });
});
    }

    if (url.pathname === "/files/document" && request.method === "POST") {
      const formData = await request.formData();
      const document = formData.get("document");
      const caption = formData.get("caption");
      // Real, per direct instruction — same real protection as audio:
      // a network drop after real work is already done but before the
      // response arrives looks identical to total failure client-side.
      const idempotencyKey = (formData.get("idempotency_key") as string | null) ?? null;
      const idempotencyResult = await checkIdempotencyKey(env, idempotencyKey);
      if (idempotencyResult) return idempotencyResult;

      if (!(document instanceof File)) {
        return Response.json({ error: "missing document file" }, { status: 400 });
      }

      const docBuffer = await document.arrayBuffer();
      const mimeType = document.type || "application/octet-stream";
      const isImage = mimeType.startsWith("image/");
      const isPdf = mimeType === "application/pdf";
      const extension = isPdf ? "pdf" : mimeType.includes("png") ? "png" : mimeType.includes("jpeg") || mimeType.includes("jpg") ? "jpg" : "bin";
      const key = `documents/${Date.now()}-${crypto.randomUUID()}.${extension}`;

      await env.OFFICE_VAULT.put(key, docBuffer);
      const captureId = await logCapture(env, "[document — description pending]", "document", key);

      let description: string;
      if (isImage) {
        const base64 = arrayBufferToBase64(docBuffer);
        description = await describeImage(env, base64, mimeType);
      } else if (isPdf) {
        // Real feature 2026-07-19 — replacing unpdf's own wrapper,
        // which failed at runtime with "Serverless PDF.js bundle
        // could not be resolved" despite type-checking and bundling
        // cleanly — a genuinely runtime-only failure that local
        // type-checking couldn't have caught. Using pdfjs-serverless
        // directly instead, the lower-level package unpdf itself
        // wraps, avoiding whatever dynamic resolution step inside
        // unpdf's own layer was failing. Two genuinely different
        // failure modes handled distinctly: a real parse failure
        // (corrupted file) versus a PDF that parses fine but has no
        // real text layer at all (a scanned document with no OCR).
        try {
          const { getDocument } = await resolvePDFJS();
          const doc = await getDocument({ data: new Uint8Array(docBuffer) }).promise;
          const pageTexts: string[] = [];
          for (let i = 1; i <= doc.numPages; i++) {
            const page = await doc.getPage(i);
            const textContent = await page.getTextContent();
            const pageText = textContent.items.map((item) => ("str" in item ? item.str : "")).join(" ");
            pageTexts.push(pageText);
          }
          const trimmed = pageTexts.join("\n").trim();
          description =
            trimmed.length > 0
              ? trimmed
              : `PDF document uploaded (${document.name || "untitled"}) — no extractable text layer found (likely a scanned document with no OCR).`;
        } catch (err) {
          description = `PDF document uploaded (${document.name || "untitled"}, ${docBuffer.byteLength} bytes) — text extraction failed: ${err instanceof Error ? err.message : String(err)}.`;
        }
      } else {
        description = `File uploaded (${document.name || "untitled"}, ${mimeType}, ${docBuffer.byteLength} bytes).`;
      }

      // Shared with the other upload handler (intents/upload-caption.ts, rewrite Phase 3, step 1b): never guess a subject from the file itself, only
      // from something actually said about it. A caption gets the same permission check as dictation, before anyone is created.
      const captionSubject = await resolveUploadCaption(request, env, { caption, description, captureId, label: "Document" });
      let { subjectHint, subjectCustomerId, subjectCharacterId, captionIntent, captionRefusal, rawText } = captionSubject;

      // Real feature 2026-07-21 — Supplier Invoices, real document
      // ingestion. A supplier invoice very often arrives as a real
      // PDF, not narrated — the caption naming the supplier is the
      // same trigger already proven above; if that supplier has a
      // real, open PO, the document's own real, extracted text (not
      // the caption) is run through the exact same extraction and
      // guard()'d confirmation as the spoken path.
      // Real fix 2026-07-25, found live via a genuinely poor-quality
      // real photo test: this always assumed a photographed supplier
      // document was an invoice. A real delivery note has no pricing
      // at all — extractSupplierInvoice correctly refused to invent a
      // price (every unit_price_billed came back null), but the
      // result still got held as a real "supplier_invoice" action,
      // which would have created an invalid expense if confirmed.
      // Checked here now: if every matched line item has no real
      // price at all, this is a delivery note, not an invoice — GRN
      // is the correct, real path, unguarded and recorded directly,
      // matching GRN's own precedent exactly (quantity-only, no money
      // moving, traceable rather than gated).
      // Shared with the other upload handler: the supplier-document decision lives in intents/supplier-document.ts (rewrite Phase 3, step 1).
      const documentDecision = await decideSupplierDocument(request, env, { subjectCharacterId, subjectCustomerId, subjectHint, description, rawText, captionIntent, captionRefusal }, "document");
      ({ subjectCharacterId, subjectHint, rawText, captionIntent } = documentDecision);
      let { uploadRefusal, uploadMessage, uploadHeldActionId, supplierInvoiceAction, goodsReceivedAction, supplierStatementAction, inferredFromDocument, documentKindLabel, documentKind } = documentDecision;

      const documentEmail = (await resolveCapabilities(request, env)).email;
      const documentExperience = await recordUpload(env, { source: "document", actorEmail: documentEmail, captureId, message: uploadRefusal ?? uploadMessage, refusals: uploadRefusal !== null ? [refusalFromCreationMessage(uploadRefusal) as Refusal] : undefined, heldActionId: uploadHeldActionId, kind: documentKind, subjectHint, viewing: contextFromHeader(request.headers.get("X-Office-Context")).context });   // swallowed on failure: it can never change a reply
      const docResponseBody = JSON.stringify({ status: "stored", refusal: uploadRefusal, message: uploadRefusal ?? uploadMessage, pendingActionId: uploadHeldActionId, ...(uploadRefusal !== null ? { refusals: [refusalFromCreationMessage(uploadRefusal)], refusalScope: "whole" } : {}), key, captureId, description, subjectHint, supplierInvoiceAction, goodsReceivedAction, supplierStatementAction, ...(documentExperience ? { experience: documentExperience } : {}) });
      await completeIdempotencyKey(env, idempotencyKey, docResponseBody);
      return new Response(docResponseBody, { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/files/photo" && request.method === "POST") {
      const formData = await request.formData();
      const photo = formData.get("photo");
      const caption = formData.get("caption");
      // Real, per direct instruction — same real protection as audio:
      // a network drop after real work is already done but before the
      // response arrives looks identical to total failure client-side.
      const idempotencyKey = (formData.get("idempotency_key") as string | null) ?? null;
      const idempotencyResult = await checkIdempotencyKey(env, idempotencyKey);
      if (idempotencyResult) return idempotencyResult;

      if (!(photo instanceof File)) {
        return Response.json({ error: "missing photo file" }, { status: 400 });
      }

      const photoBuffer = await photo.arrayBuffer();
      const mimeType = photo.type || "image/jpeg";
      const extension = mimeType.includes("png") ? "png" : "jpg";
      const key = `photos/${Date.now()}-${crypto.randomUUID()}.${extension}`;

      await env.OFFICE_VAULT.put(key, photoBuffer);
      const captureId = await logCapture(env, "[photo — description pending]", "photo", key);

      const base64 = arrayBufferToBase64(photoBuffer);
      const description = await describeImage(env, base64, mimeType);

      // Shared with the other upload handler (intents/upload-caption.ts, rewrite Phase 3, step 1b): never guess a subject from the file itself, only
      // from something actually said about it. A caption gets the same permission check as dictation, before anyone is created.
      const captionSubject = await resolveUploadCaption(request, env, { caption, description, captureId, label: "Photo description" });
      let { subjectHint, subjectCustomerId, subjectCharacterId, captionIntent, captionRefusal, rawText } = captionSubject;

      // Real feature 2026-07-21 — Supplier Invoices, real document
      // ingestion. A photo of a paper invoice is just as real a case
      // as an uploaded PDF — same trigger, same guard()'d confirmation.
      // Real fix 2026-07-25, found live via a genuinely poor-quality
      // real photo test: a real delivery note has no pricing at all,
      // and this always assumed a photographed supplier document was
      // an invoice. Checked here now: no real, non-null pricing on
      // any matched line item means this is a delivery note, not an
      // invoice — GRN is the correct, real path, unguarded and
      // recorded directly, matching GRN's own precedent exactly.
      // Shared with the other upload handler: the supplier-document decision lives in intents/supplier-document.ts (rewrite Phase 3, step 1).
      const photoDecision = await decideSupplierDocument(request, env, { subjectCharacterId, subjectCustomerId, subjectHint, description, rawText, captionIntent, captionRefusal }, "photo");
      ({ subjectCharacterId, subjectHint, rawText, captionIntent } = photoDecision);
      let { uploadRefusal, uploadMessage, uploadHeldActionId, supplierInvoiceAction, goodsReceivedAction, supplierStatementAction, inferredFromDocument, documentKindLabel, documentKind } = photoDecision;

      const photoEmail = (await resolveCapabilities(request, env)).email;
      const photoExperience = await recordUpload(env, { source: "photo", actorEmail: photoEmail, captureId, message: uploadRefusal ?? uploadMessage, refusals: uploadRefusal !== null ? [refusalFromCreationMessage(uploadRefusal) as Refusal] : undefined, heldActionId: uploadHeldActionId, kind: documentKind, subjectHint, viewing: contextFromHeader(request.headers.get("X-Office-Context")).context });   // swallowed on failure: it can never change a reply
      const photoResponseBody = JSON.stringify({ status: "stored", refusal: uploadRefusal, message: uploadRefusal ?? uploadMessage, pendingActionId: uploadHeldActionId, ...(uploadRefusal !== null ? { refusals: [refusalFromCreationMessage(uploadRefusal)], refusalScope: "whole" } : {}), key, captureId, description, subjectHint, supplierInvoiceAction, goodsReceivedAction, supplierStatementAction, ...(photoExperience ? { experience: photoExperience } : {}) });
      await completeIdempotencyKey(env, idempotencyKey, photoResponseBody);
      return new Response(photoResponseBody, { headers: { "Content-Type": "application/json" } });
    }

    // Real, permanent production routes — not debug — behind each
    // ember. Tapping one should show the actual real register: what's
    // really open, really scheduled, really outstanding. No Weather
    // route exists because no external weather API exists anywhere
    // in this project yet — deliberately not stubbed.
    if (url.pathname === "/embers/tasks" && request.method === "GET") {
      const openTasks = await getOpenTasks(env);
      // Real feature 2026-07-26 — Tasks folds in Snags per the agreed
      // five-ember scheme (both a real, open thing to do), broadened
      // without adding a sixth ember to the masthead.
      const snagCountRow = await env.OFFICE_DB.prepare(
        "SELECT COUNT(*) as count FROM snags WHERE status = 'open'"
      ).first<{ count: number }>();
      return Response.json({ tasks: openTasks, openSnagsCount: snagCountRow?.count ?? 0 });
    }

    if (url.pathname === "/embers/scheduler" && request.method === "GET") {
      const pad = (n: number) => String(n).padStart(2, "0");
      const now = nowInBusinessTimezone();
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      // Real feature 2026-07-24 — connecting the scheduler ember to
      // real project context, the missing link Pierre pointed out
      // directly: scheduling has always been captured correctly on
      // every job scope, but nothing in Layer 2 ever touched it.
      // Added additively — project_id/project_description are new
      // fields alongside the existing ones, so any existing consumer
      // of this route keeps working exactly as before.
      const { results } = await env.OFFICE_DB.prepare(
        `SELECT js.id, js.description, c.name as customer_name, js.project_id, p.description as project_description
         FROM job_scopes js
         JOIN customers c ON c.id = js.customer_id
         LEFT JOIN projects p ON p.id = js.project_id
         WHERE js.scheduled_date = ?`
      )
        .bind(today)
        .all();
      // Real feature 2026-07-26 — Scheduler folds in Projects per the
      // agreed five-ember scheme, since a project is just grouped job
      // scopes, the same underlying entity. No real "open/closed"
      // status exists on projects themselves yet, so this is honestly
      // a simple, total count for now rather than an invented status.
      const projectCountRow = await env.OFFICE_DB.prepare("SELECT COUNT(*) as count FROM projects").first<{
        count: number;
      }>();
      return Response.json({ scheduledToday: results, projectsCount: projectCountRow?.count ?? 0 });
    }

    if (url.pathname === "/embers/finance" && request.method === "GET") {
      const { results } = await env.OFFICE_DB.prepare(
        `SELECT c.id, c.name,
                COALESCE(SUM(i.amount), 0) as invoiced,
                COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.customer_id = c.id), 0) as paid
         FROM customers c JOIN invoices i ON i.customer_id = c.id
         GROUP BY c.id HAVING invoiced > paid
         ORDER BY (invoiced - paid) DESC`
      ).all();
      return Response.json({ outstanding: results });
    }

    // Real feature 2026-07-12 — the actual register behind the new
    // expenses ember. Today's real spend, not folded into Finance —
    // opposite direction of money, same as getEmberCounts keeps them
    // separate. Uses the same SAST-computed "today" as every other
    // today query here, not SQLite's own date('now') (which is raw
    // UTC) — that exact inconsistency was already found and fixed
    // once for getCompletedToday; not repeating it here.
    if (url.pathname === "/embers/expenses" && request.method === "GET") {
      const pad = (n: number) => String(n).padStart(2, "0");
      const now = nowInBusinessTimezone();
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const { results } = await env.OFFICE_DB.prepare(
        `SELECT e.id, e.amount, e.description, e.category, c.name as supplier_name, e.created_at
         FROM expenses e LEFT JOIN characters c ON c.id = e.character_id
         WHERE date(e.created_at) = ?
         ORDER BY e.created_at DESC`
      )
        .bind(today)
        .all();
      return Response.json({ todaysExpenses: results });
    }

    // Real feature 2026-07-26 — Suppliers, broadening Expenses per the
    // agreed five-ember scheme to cover everything money-going-out:
    // today's real expenses plus the real, aged-creditors outstanding
    // balance, mirroring Finance exactly on the opposite direction of
    // money.
    if (url.pathname === "/embers/suppliers" && request.method === "GET") {
      const pad = (n: number) => String(n).padStart(2, "0");
      const now = nowInBusinessTimezone();
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const { results: todaysExpenses } = await env.OFFICE_DB.prepare(
        `SELECT e.id, e.amount, e.description, e.category, c.name as supplier_name, e.created_at
         FROM expenses e LEFT JOIN characters c ON c.id = e.character_id
         WHERE date(e.created_at) = ?
         ORDER BY e.created_at DESC`
      )
        .bind(today)
        .all();
      const agedCreditors = await getAgedCreditorsReport(env);
      return Response.json({ todaysExpenses, agedCreditors });
    }

    // Real feature 2026-07-26 — Pending, a genuinely new ember: the
    // real, direct fulfillment of the original 2026-07-10 "actions
    // needed" ember concept (DECISIONS.md) — proposed then, never
    // actually wired into a UI until now. A real, deterministic count
    // of every guard()-held action genuinely still awaiting Peter's
    // own confirm or reject, across every domain.
    if (url.pathname === "/embers/pending" && request.method === "GET") {
      const { results } = await env.OFFICE_DB.prepare(
        "SELECT id, type, source_transcript, created_at FROM pending_actions WHERE status = 'pending' ORDER BY created_at DESC"
      ).all();
      return Response.json({ pending: results });
    }

    // "Type" mode. Same pipeline, no transcription step needed since
    // the text is already text.
    if (url.pathname === "/messages/text" && request.method === "POST") {
      const body = (await request.json()) as { text?: string; history?: HistoryTurn[]; idempotency_key?: string; context?: unknown };
      const text = body.text?.trim();
      const history = Array.isArray(body.history) ? body.history : [];
      const idempotencyKey = body.idempotency_key ?? null;

      if (!text) {
        return Response.json({ error: "missing text" }, { status: 400 });
      }

      // Real fix — Layer 1, Stage 0 (Constitution Principle 28): retry
      // safety. Found live 2026-07-15 — a request that looked like it
      // had failed to the client (a blank response) had actually kept
      // running server-side and written real data; retrying on the
      // assumption of failure silently duplicated it. Refactored to
      // the shared checkIdempotencyKey/completeIdempotencyKey helpers
      // (found by a later audit: no client anywhere actually sent this
      // key, for this route or any other, so this protection had been
      // sitting dormant, unused, since it was written) — same real
      // logic, now reusable for every other retryable write.
      const idempotencyResult = await checkIdempotencyKey(env, idempotencyKey);
      if (idempotencyResult) return idempotencyResult;

      const { capabilities, email: textEmail, role: textRole } = await resolveCapabilities(request, env);
      let captured: number | null = null;
      const onScreen = parseContext(body.context).context;
      // A follow-up on the analysis the app says is open ("why did it drop?", "which customers caused that?", "show me their outstanding invoices") is answered from the analysis itself, in words, and never goes near the model or writes anything. Anything else (or no analysis on screen) is null here and goes down the ordinary pipeline exactly as before.
      const followUp = await tryFollowUp(env, text, onScreen, capabilities);
      if (followUp) captured = await logCapture(env, text, "text", null);
      // The read layer (read-layer.ts): the OWNER's question about today's date, the schedule, quotes or stock is answered in words from the same read-only data the MCP tools return, with no model call; anything else is untouched.
      const readAnswer = followUp ? null : await tryReadLayer(env, text, { role: textRole });
      if (readAnswer) captured = await logCapture(env, text, "text", null);
      // The conversation front door (converse-moonshot.ts, OFF unless CONVERSE_MODE is "moonshot" and a key is set): a Kimi model called directly at Moonshot decides to talk or to hand the message to the engine below. It sees only the person's words and what
      // it said itself, never a business fact; work never reaches it; any failure passes the message on untouched.
      const moonOut = followUp || readAnswer ? null : await tryMoonshot(env, text, { email: textEmail, role: textRole, capabilities }, request.headers.get("X-Converse-Config"));
      const viaMoon = moonOut !== null && (moonOut.kind === "reply" || moonOut.kind === "fallback");
      if (viaMoon) captured = await logCapture(env, text, "text", null);
      let processed = followUp ? followUpReply(text, followUp.message, followUp.refusals) : readAnswer ? followUpReply(text, readAnswer.message) : moonOut !== null && (moonOut.kind === "reply" || moonOut.kind === "fallback") ? followUpReply(text, moonOut.message) : await processTranscript(env, text, ctx, history, "text", null, capabilities, textEmail, (id) => { captured = id; });
      // The conversational layer (converse.ts): only when the pipeline found nothing to act on (never after a follow-up, never for an instruction). It can only replace the words of the reply, nothing else; null leaves it exactly as it was.
      const talked = followUp || readAnswer || viaMoon ? null : await tryConverse(env, text, processed, { email: textEmail, capabilities });
      if (talked !== null) processed = { ...processed, message: talked };
      await recordInteraction(env, { actorEmail: textEmail, source: "text", captureId: captured, processed, viewing: parseContext(body.context).context, ...(followUp ? { interpreted: followUp.interpreted } : readAnswer ? { interpreted: { intent: "lookup", read_layer: readAnswer.kind } } : moonOut !== null && (moonOut.kind !== "pass" || moonOut.trace.outcome === "error") ? { interpreted: interpretedFor(moonOut, processed.extraction) } : {}) });   // swallowed on failure: it can never change a reply
      const responseBody = JSON.stringify({ status: "processed", transcript: text, ...withExperience(processed) });

      await completeIdempotencyKey(env, idempotencyKey, responseBody);
      return new Response(responseBody, { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname.startsWith("/files")) {
      return new Response("files: reserved, not yet implemented", { status: 501 });
    }

    return new Response("not found", { status: 404 });
}


// The application's whole request pipeline: request id, CORS, the front door, timing, the admin audit, and every route. Both the Worker (as it always has) and a business's
// Durable Object (business-object.ts) run THIS function, so there is exactly one copy of the pipeline and the object cannot drift from the Worker.
export async function serveRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const corsHeaders = corsHeadersFor(request, env);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  // Real, new, per direct instruction: one real ID per request,
  // generated here — the one place every real request genuinely
  // passes through — and threaded into handleRequest so any deeper
  // logging (the confirm handler's own real error log, for one) can
  // tie back to the exact same request without re-deriving anything.
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const url = new URL(request.url);
  log("info", requestId, "request start", { method: request.method, path: url.pathname });

  // Where the time goes (timing.ts): off unless RECORD_TIMINGS is "1". It only observes; recording happens after the response has gone.
  const timingOn = env.RECORD_TIMINGS === "1";
  // What the model costs is metered for every request (usage.ts), independently of the timing history: only the model binding is wrapped for it. METER_USAGE = "0" switches it off.
  const meterOn = env.METER_USAGE !== "0";
  const tally = newTally();
  // The front door (frontdoor.ts): an error nothing else caught is logged with this request's id and answered with a small JSON 500, never a bare failure.
  // Cost caps (limits.ts): for a message that would use the model, the member's day and the business's spend are checked BEFORE the model is called. In warn mode nobody is stopped; in enforce mode a member or
  // business over the limit gets a clear 429. The check is fail-open: any error in it lets the request through.
  // The connector's calls are told apart by tool in the timing history (timing.ts); the body is read from a CLONE, so the handler still gets its own.
  const mcpBody = timingOn && request.method === "POST" && url.pathname === "/mcp" ? request.clone().text().catch(() => "") : null;
  const cap = await capBefore(env, request);
  // A decision on a held action a CONNECTION proposed runs with a database that reports what the confirmation creates, so the record is tagged to that connection exactly (mcp-pending.ts); every other request is untouched.
  const decision = await mcpDecision(request, env);
  if (decision) env = decision.env;
  const response = cap.block ?? (await runGuarded(request, requestId, () => handleRequest(request, timingOn ? instrumentEnv(env, tally) : meterOn ? instrumentEnv(env, tally, "ai") : env, ctx, requestId), log));
  const replayed = response.headers.has(REPLAY);   // the answer to something already done (sent-once.ts): it is not decided, counted or tagged a second time
  if (decision && !replayed) await decision.finish(response);
  if (response.status === 500 && !isAdminPath(url.pathname)) ctx.waitUntil(serverFailed(env, request.method, url.pathname).catch(() => undefined));
  if (cap.countable && cap.over && !cap.block) response.headers.set("X-Usage-Warning", cap.over === "messages" ? "daily-message-limit" : "daily-spend-limit");
  if (cap.countable && !cap.block && isCountable(response)) ctx.waitUntil(capAfter(env, cap).catch(() => undefined));
    // A decision on a held action (confirm, reject, edit-field) is recorded with who and the outcome, from the response STATUS alone; swallowed, so it can never change a response.
    if (!replayed && decisionOf(request.method, new URL(request.url).pathname)) {
      try { const { email } = await resolveCapabilities(request, env); await recordDecision(env, { method: request.method, pathname: new URL(request.url).pathname, status: response.status, actorEmail: email }); } catch { /* never changes a response */ }
    }
  const totalMs = Date.now() - startedAt;
  log("info", requestId, "request end", { status: response.status, durationMs: totalMs, ...(timingOn ? breakdown(tally) : {}) });
  // Every admin call is recorded (route, tier, outcome, hashed source; never the key), after the response has gone. A call refused only because the source
  // is locked out (429) is not recorded, so a flood of guesses cannot fill the table.
  if (isAdminPath(url.pathname) && response.status !== 429) {
    ctx.waitUntil(
      hashSource(env, request)
        .then((source) => recordAdminCall(env, { method: request.method, path: url.pathname, tier: adminTierOf(request.method, url.pathname), status: response.status, source }))
        .catch(() => undefined)
    );
  }
  if (meterOn && tally.ai.n > 0) {
    ctx.waitUntil(recordModelUsage(env, tally).catch(() => undefined));
  }
  if (timingOn && shouldRecordTiming(request.method, url.pathname)) {
    ctx.waitUntil(recordTiming(env, { method: request.method, pathname: mcpBody ? mcpTimingPath(await mcpBody) : url.pathname, status: response.status, totalMs, tally }).catch(() => undefined));
  }

  const newHeaders = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders)) {
    newHeaders.set(key, value);
  }
  // Real fix, found live via the logo-retrieval feature: streaming
  // response.body directly here silently truncated every binary
  // response to 0 bytes, even though the inner route already read
  // its own full buffer correctly — the headers (including a
  // correct Content-Length) came through fine, but the body itself
  // never did. Never surfaced before, since every prior response in
  // this Worker was JSON; this is the first binary response ever
  // produced. Reading the full buffer here, at the one real place
  // that wraps every response, is the correct, permanent fix.
  const bodyBuffer = await response.arrayBuffer();
  return new Response(bodyBuffer, {
    status: response.status,
    statusText: response.statusText,
    headers: newHeaders,
  });
}

export const BusinessObject = makeBusinessObject(serveRequest, { consolidate: runConsolidation, backup: (env) => takeSnapshot(env), watch: (env) => watch(env) });

// The oldest app build still served, shown to the app on /auth/me (nothing when there is no minimum).
function minBuildField(env: Env): { minAppBuild?: number } {
  const n = minAppBuild(env);
  return n === undefined ? {} : { minAppBuild: n };
}

async function answerRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  // Before the switch to object mode: an administrator naming a business (with the admin key) reaches that business's object, so data can be copied into it and checked while everyone else is still served
  // from the database. Without the key, the header, or business objects on this deployment, nothing changes.
  if (env.BUSINESS_MODE !== "object") {
    const targeted = await adminTargetBusiness(request, env);
    if (targeted) return forwardToBusiness(request, env, targeted);
  }
  if (env.BUSINESS_MODE === "object" && env.BUSINESS) {
    // A preflight needs no data, so it never goes to an object.
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeadersFor(request, env) });
    const route = await routeRequest(request, env);
    if (route.kind === "business") return forwardToBusiness(request, env, route.businessId);
    if (route.kind === "refuse") return Response.json({ error: route.error }, { status: route.status, headers: corsHeadersFor(request, env) });
    // Otherwise the Worker answers it itself: a public route, a refusal (no usable session, a wrong admin key) or a shared-layer admin route. No object is woken.
  }
  return serveRequest(request, env, ctx);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // A short link to a customer's document (short-links.ts): the same request with its long address, checked exactly as the long one is. Whatever stops it, the person reads plain words.
    if (isShortPath(new URL(request.url).pathname)) {
      const long = await expand(request, env), opened = long === null ? null : await answerRequest(long, env, ctx);
      return answerShort(request, env, opened);
    }
    if (isCardPath(new URL(request.url).pathname)) {
      const card = await expandCard(request, env), opened = card === null ? null : await answerRequest(card, env, ctx);
      return opened?.ok ? opened : cardOff(env);
    }
    if (isPostPath(new URL(request.url).pathname)) {
      const post = await expandPost(request, env), opened = post === null ? null : await answerRequest(post, env, ctx);
      return opened && (opened.ok || opened.status === 303 || opened.status === 422) ? opened : cardOff(env);
    }
    return answerRequest(request, env, ctx);
  },

  // Mail sent to the business's own address (Cloudflare Email Routing, engine/email.ts): kept in the inbox, never acted on. A refusal bounces with a plain reason. In object mode this Worker's database holds no business data, so the door says it is not connected there yet.
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    if (env.BUSINESS_MODE === "object") { message.setReject("Email is not connected to this business."); return; }
    const outcome = await handleEmail({ from: message.from, to: message.to, rawSize: message.rawSize, raw: message.raw }, env, async (key, bytes, mime) => { await env.OFFICE_VAULT.put(key, bytes, { httpMetadata: { contentType: mime } }); });
    if (outcome.status === "refused") message.setReject(outcome.reason);
  },

  // The real hourly consolidation — same job the manual
  // /admin/flush-memory debug route triggers, running on its own
  // schedule now (see [triggers] in wrangler.toml).
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    // In object mode each business's own object runs the hourly job (an alarm, business-object.ts); this Worker's database holds no business data, so there is nothing for it to consolidate.
    if (env.BUSINESS_MODE === "object") return;
    ctx.waitUntil(runConsolidation(env).then(() => undefined));
  },
};

































