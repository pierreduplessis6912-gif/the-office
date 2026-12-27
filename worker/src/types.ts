// Shared types across every module — Env (Cloudflare bindings) and every
// extraction/data shape used by more than one primitive. No logic here,
// deliberately — this file only ever grows by adding a shape, never a function.


export interface Env {
  OFFICE_DB: D1Database;
  OFFICE_VAULT: R2Bucket;
  AI: Ai;
  MEMORY: VectorizeIndex;
  CUSTOMER_NOTES: KVNamespace;
  // Real feature 2026-07-13 — the minimal, immediate protection layer
  // for admin routes (export, flush) before the full Google-auth
  // system exists. A genuine deletion capability, unprotected, would
  // be a real security exposure the moment it existed — this doesn't
  // wait for the larger auth build, it's the smallest correct
  // safeguard available now, checked on every admin request.
  ADMIN_KEY: string;
  // The second secret that privileged admin routes need (see admin-gate.ts). While it is not set, those routes are switched off.
  ADMIN_CONFIRM_KEY?: string;
  // Real feature 2026-07-14 — step 1 of the phased auth scope
  // (Constitution Principles 25-27). Google handles identity; these
  // are what the Worker needs to verify a real sign-in actually
  // happened and complete the token exchange.
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  // A session needs its own secret, separate from the OAuth client
  // secret — this one signs the session cookie itself, so a session
  // can be verified on every subsequent request without re-running
  // the OAuth dance each time.
  SESSION_SECRET: string;
  // Set to "1" in wrangler.toml to time every request by kind of call (see timing.ts). Absent everywhere else, including the tests, which therefore run unchanged.
  RECORD_TIMINGS?: string;
  // The architecture trial's Durable Object (trial.ts): admin-only, holds nothing but a scratch table.
  TRIAL: DurableObjectNamespace;
  // Architecture stage 1: when BUSINESS_MODE is "object" and BUSINESS exists, every request is served by the business's own Durable Object (business-object.ts) instead of the
  // Worker itself. Absent everywhere else, so nothing changes unless a deployment asks for it (staging does; production does not).
  BUSINESS?: DurableObjectNamespace;
  BUSINESS_MODE?: string;
  BUSINESS_OBJECT_NAME?: string;
  // Set by a business's object for each request it serves (never by a client): which business this is. See business-object.ts.
  BUSINESS_ID?: string;
  // The name this business's object was addressed by (objectNameFor(business)) as the runtime reports it; absent where the runtime exposes none. Set by the object itself, never by a client (business-object.ts, health.ts).
  OBJECT_NAME?: string;
  CONVERSE_MODE?: string;   // "moonshot" turns the conversation front door on (converse-moonshot.ts): a Kimi model called directly at Moonshot decides to talk or to hand the message to the Office. Unset = off.
  CONVERSE_MODEL?: string;   // the Moonshot model; default kimi-k2.6
  MODEL_ROUTES?: string;   // the model switch (model-routes.ts, set by the "Staging model secrets" workflow): JSON mapping a route, a route prefix or "*" to a catalogue model; absent = the default route (Kimi at Moonshot, DeepSeek on Cloudflare as the fallback)
  CONVERSE_THINKING?: string;   // "on" runs the front door model with thinking on; default off (the fastest, and enough for routing)
  MOONSHOT_API_KEY?: string;   // a Worker secret; absent = the front door is off
  ENVIRONMENT?: string;   // "staging" or "production" (a wrangler var); a per-request config header is honoured ONLY where this is "staging"
  NAME_GUARD?: string;   // "off" restores the old silent first-and-last-word customer match (opening.ts); otherwise a near-match customer name is asked about
  MCP?: string;   // "off" switches off issuing keys for outside assistants (and, later, the /mcp endpoint)
  READ_LAYER?: string;   // "off" switches off the read layer (read-layer.ts): the owner's questions about the date, schedule, quotes and stock go back to the pipeline
  CONVERSE?: string;   // "off" switches off the conversational layer (converse.ts): a message with nothing to act on gets the old "I didn't catch anything" again
  // The ONE business that owns the document links customers already hold (issued before the move, so they carry no business). Set only for the business that was migrated from the single-business deployment.
  LEGACY_LINK_BUSINESS?: string;
  // A SEPARATE bucket for backups (backup.ts): snapshots and a mirror of the files, kept apart from the business's own file storage. Absent where no backup bucket is configured.
  BACKUPS?: R2Bucket;
  // The SHARED database (the directory and the plans), handed to a business's object, whose own OFFICE_DB is its private data. Absent on the single-business deployment, where OFFICE_DB holds both.
  SHARED_DB?: D1Database;
  // True inside atomically() (atomic.ts): the operation is already running as one transaction, so a wrapped function does its work instead of wrapping itself again.
  __atomic?: boolean;
  // Handed to the pipeline inside a business's object: runs its schema steps again and says what happened (the admin retry route). Absent outside an object.
  RETRY_SCHEMA?: () => Promise<{ applied: string[]; pending: string[]; error: { name: string; message: string } | null }>;
  // How long a business's plan is remembered, in seconds (limits.ts). 300 by default; "0" reads it every time (staging, so a rehearsal sees a change at once).
  PLAN_CACHE_SECONDS?: string;
  // New businesses a visitor may start from the app per day, across everyone, and per network address (signup.ts). Unset means 50 and 10. A safety rail against a flood, not a product limit: raise or lower it in wrangler.toml.
  // The commit this Worker was deployed from (the deploy workflows pass it with `wrangler deploy --var GIT_SHA:...`). /health reports it, and the pipeline asks production for it to decide what has changed since (deployed-base.sh).
  GIT_SHA?: string;
  OFFICE_SITE?: string;   // where "Powered by The Office" leads if not to the address in made-with.ts
  SIGNUP_DAILY_CAP?: string;
  SIGNUP_IP_DAILY_CAP?: string;
  // One plain sentence shown to an owner whose trial has ended, finishing "To keep using The Office, ...": for example "call Pierre on 082 ...". Unset: "please contact us".
  SUPPORT_CONTACT?: string;
  // PayFast (billing.ts). Sandbox is the default; live needs PAYFAST_MODE=live and the live merchant. The secrets are set by the deploy, never committed; PAYFAST_SKIP_CONFIRM is a staging-only test seam that live mode ignores.
  PAYFAST_MODE?: string;
  PAYFAST_MERCHANT_ID?: string;
  PAYFAST_MERCHANT_KEY?: string;
  PAYFAST_PASSPHRASE?: string;
  PAYFAST_SANDBOX_MERCHANT_ID?: string;
  PAYFAST_SANDBOX_MERCHANT_KEY?: string;
  PAYFAST_SANDBOX_PASSPHRASE?: string;
  PAYFAST_SKIP_CONFIRM?: string;
  // "1" only on a REHEARSAL deployment (a staging wrangler var; production has none): enables POST /admin/engine/provision-sample (worker/src/engine/admin.ts).
  ENGINE_REHEARSAL?: string;
  REQUIRE_SIGNIN_CHALLENGE?: string;   // "1": a sign-in that sends no challenge is no longer handed the session in the address (auth.ts, sign-in codes)
  REQUIRE_STEP_UP?: string;   // "1": a money-moving approval needs a pass from a fresh Google sign-in made in the last 15 minutes (auth.ts, step-up)
  MIN_APP_BUILD?: string;   // the oldest app build the Office still serves; /auth/me tells the app, which then asks for an update
  // WhatsApp Cloud API (engine/whatsapp.ts): the app secret that signs every call, the word Meta's one-off check must repeat, and the id of the business's own number. All three, or the door answers "not set up".
  FIREBASE_SERVICE_ACCOUNT?: string;   // a Worker secret: the service account key file, whole (push.ts); absent = no news to a closed app
  FIREBASE_APP_CONFIG?: string;        // the app's google-services.json, whole
  WHATSAPP_APP_SECRET?: string;
  WHATSAPP_VERIFY_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  // SMS (engine/sms.ts): the provider's auth token that signs every call, the business's own number, and the exact public address the provider is told to call (it is part of what is signed). All three, or the door answers "not set up".
  SMS_AUTH_TOKEN?: string;
  SMS_NUMBER?: string;
  SMS_WEBHOOK_URL?: string;
  // Email into the inbox (engine/email.ts): the address the business receives on, and who may send to it (exact addresses or @domain, comma separated). Both, or the door refuses everything.
  EMAIL_INBOX_ADDRESS?: string;
  EMAIL_ALLOWED_SENDERS?: string;
  // How long (seconds) the per-request "has this business stopped paying" answer is remembered. Default 60; 0 turns the memory off (the staging rehearsal does, so a change is seen at once).
  ACCESS_CACHE_SECONDS?: string;
  // "0" switches off the per-business model usage metering (usage.ts). On by default.
  METER_USAGE?: string;
  // "1" freezes every request that changes something (for the final copy of a migration). See freeze.ts.
  READ_ONLY?: string;
}

export interface Extraction {
  customer_name: string | null;
  character_name: string | null;
  character_relationship: string | null;
  intent: "payment" | "invoice" | "quotation" | "convert_quote" | "price_scope" | "work_observation" | "lookup" | "reminder" | "task_complete" | "expense" | "note" | "purchase_order" | "goods_received" | "supplier_invoice" | "variance_disposition" | "supplier_payment" | "register_stock_item" | "stock_usage" | "stocktake" | "raise_snag" | "resolve_snag" | "raise_lead" | "lose_lead" | "supplier_statement" | "cancel_order" | "reopen_order" | "link_order" | "set_unit_conversion" | "forget_unit_conversion" | "forget_last" | "other";
  amount: number | null;
  fact_key: string | null;
  fact_value: string | null;
  personal_note: string | null;
  query_scope: "customer" | "personal" | "business" | "character" | "material_price" | "unit_conversions" | "supplier_statements" | "open_orders" | null;
  deposit_percent: number | null;
  scope_document_type: "quotation" | "invoice" | null;
  // Real feature 2026-07-21 - a real, stated due time for a reminder
  // ("remind me by Friday", "tomorrow"), extracted exactly as said -
  // never resolved into an actual date by the model, the same
  // discipline already proven for job_scopes.scheduled_date_raw.
  due_date_raw: string | null;
}

// Real feature 2026-07-21 — Purchase Orders, Goods Received Notes,
// and Supplier Invoices, built incrementally starting with POs, per
// the real, three-way design already pinned in DECISIONS.md. A PO is
// a real commitment, not yet a transaction — the mirror image of a
// Quotation, Peter → Supplier instead of Peter → Customer.
export interface PurchaseOrderLineItem {
  description: string;
  quantity_ordered: number;
  unit: string | null;
  unit_price_expected: number | null;
  // Real, new field, per direct instruction: the real, missing other
  // half of the products foundation — the sell side (recordInvoice/
  // recordQuotation) already resolves this; the buy side needs the
  // exact same treatment, or "profit margin on vinyl" can never be
  // answered, since only what it sells for would ever be known, never
  // what it actually cost. Additive, nullable, never guessed.
  product?: string | null;
}

export interface PurchaseOrderExtraction {
  supplier_name: string | null;
  description: string;
  line_items: PurchaseOrderLineItem[];
}

export interface ProcessResult {
  extraction: Extraction | null;
  extractionRaw: unknown;
  extractionRawText: string | null;
  customer: { id: number; name: string; matched: boolean } | null;
  pendingActionId: number | null;
  // Real feature 2026-07-13 — a compound message can hold more than
  // one item needing guard() confirmation (e.g. an invoice AND a
  // separate expense in the same message). pendingActionId above
  // stays for backward compatibility (the first one, or null); this
  // is the real, complete list.
  pendingActionIds: number[];
  factPendingActionId: number | null;
  message: string;
  rewrittenQuery: string;
  embers: { tasks: number; scheduler: number; finance: number; expenses: number };
  // Real, new field, per direct instruction: the raw candidate list
  // for a genuinely multi-candidate ambiguous_person hold, so the
  // client can render a real picker instead of names only ever
  // existing inside a prose sentence.
  pendingCandidates: Array<{ id: number; name: string }> | null;
  // Real, new field, per direct instruction: the real pending_actions
  // type string (e.g. "job_scope_amendment", "ambiguous_person",
  // "invoice"), so the client can grade its own confirm/reject
  // gesture by real stakes instead of treating every pending action
  // identically.
  pendingActionType: string | null;
  // Real, new field, per direct instruction: the real, structured
  // changed-field list for a job_scope_amendment hold — a label a
  // person recognizes and the actual typed value, not a raw id —
  // so the client has something concrete to show and tap-to-edit.
  pendingChanges: Array<{ field: string; label: string; displayValue: string }> | null;
  // Decided by Pierre 2026-10-04: EVERY action waiting for an answer after this message, in order (the first is the primary one
  // above), with its type, so the app can show a Confirm and Reject for each instead of for the primary one only. Before this a
  // message that held an invoice and an amendment question exposed only the amendment's id, and the invoice existed but the
  // app could not offer it. pendingActionIds above stays, as the ids of these.
  pendingActions: Array<{ id: number; type: string | null }>;
}

export interface LineItemExtraction {
  description: string;
  note: string | null;
  quantity: number;
  unit: string | null;
  unit_price: number;
  // Real feature 2026-07-17 — deliberately deferred until basic
  // multi-line totaling was proven, which it now is (a real R9,000
  // quotation, correctly calculated, confirmed live). A stated
  // discount rate, extracted directly since recognizing "10% off"
  // already said aloud is transcription, not arithmetic — the actual
  // discounted total is always computed afterward, in code, never by
  // the model. Optional, not required — line items built by other
  // paths (the price_scope/work_observation pricing flow) have no
  // discount concept at all and shouldn't be forced to set one.
  discount_percent?: number | null;
  // Real, new fields, per direct instruction, part of the real
  // BI-readiness work: additive only — description keeps working
  // exactly as it always has for everything that already reads it
  // (PDFs, existing displays). These are new, optional, separate
  // fields, not a replacement for anything. product is the specific
  // material this line item is for ("vinyl", "screed"), extracted
  // separately so reconcileProduct has something real to resolve
  // against instead of a whole job narrative. room is the specific
  // room or area, real structure instead of being smeared into the
  // same free-text description as everything else. Both null when
  // genuinely not stated — never guessed.
  product?: string | null;
  room?: string | null;
}

export interface ScopePricingItem {
  matched_name: string | null; // must match a given component/task name exactly, or null if it doesn't
  description: string;
  pricing_type: "per_sqm" | "flat";
  rate: number;
}

export interface WorkComponent {
  name: string;
  width: number | null;
  length: number | null;
  unit: "mm" | "m" | null; // the model's job: recognize the unit; conversion always happens in code
  // Real fix 2026-07-15 — Layer 1 (Constitution Principle 28): a
  // directly-stated total area ("160 square meters", no width/length
  // breakdown) had nowhere to go before this — every prior success
  // required width-by-length. Extracting the number here is
  // transcription, not arithmetic — the model never calculates an
  // area, it only recognizes when one was already stated whole.
  area_sqm: number | null;
}

export interface WorkTask {
  description: string;
  component_name: string | null; // e.g. "Theatre 2" — null if it applies to the whole job, not one part
}

export interface WorkObservationExtraction {
  // True only when the reader itself failed (the model errored or answered with something unreadable), so a reply can say
  // that part was not read. Absent when the reader worked and simply found nothing to record.
  readFailed?: boolean;
  job_description: string;
  components: WorkComponent[];
  tasks: WorkTask[];
  scheduled_date_raw: string | null;
  installer_name: string | null; // who's assigned to actually do this job — e.g. "Sipho is doing Jenny's install"
}

// Same guarded pattern again — a quotation is a real, standing figure
// Peter's given a customer, and getting it wrong (wrong amount, wrong
// customer) is exactly as consequential as getting a payment wrong,
// even though no money has moved yet.
export interface LineItemWithTotal extends LineItemExtraction {
  line_total: number;
}

export interface CustomerNote {
  text: string;
  storedAt: string;
}

export interface LifeEntry {
  text: string;
  storedAt: string;
}

export interface HistoryTurn {
  role: "user" | "office";
  text: string;
}

// Real feature 2026-07-21 — Goods Received Notes, the second stage of
// the real, three-way PO/GRN/Supplier Invoice design pinned in
// DECISIONS.md. A GRN is a distinct, separate event from the PO it
// fulfills — the delivery actually arriving, reconciled against real,
// already-ordered quantities. Reuses the same matched_name pattern
// already proven for extractScopePricing — the model's only job is
// recognizing which given PO line item a delivered quantity belongs
// to, never inventing one.
export interface GoodsReceivedLineItem {
  matched_description: string | null;
  quantity_received: number;
  // The item as written on the delivery itself (added 2026-10-03). Without it
  // an item that is not on the order has no name at all, which is why such
  // a line used to be recorded as the literal text "unmatched item". Set for
  // every line, matched or not; optional so older held actions still load.
  item_description?: string | null;
  unit?: string | null;
}

export interface GoodsReceivedExtraction {
  supplier_name: string | null;
  line_items: GoodsReceivedLineItem[];
}

// Real feature 2026-07-21 — Supplier Invoices, the third and final
// stage of the real, three-way design pinned in DECISIONS.md. This is
// where real money moves, and where both real reconciliations this
// whole arc was built for actually happen: quantity billed against
// quantity received, and price billed against price expected. Unlike
// PO and GRN, this stage also needs to work from a real, uploaded
// document's text (a PDF or a photo of a paper invoice), not just a
// spoken transcript — supplier invoices very often arrive that way,
// not narrated.
export interface SupplierInvoiceLineItem {
  matched_description: string | null;
  quantity_billed: number;
  unit_price_billed: number | null;
  // The unit the quantity was BILLED in, as stated ("boxes"), or absent/null when none was. Decided by Pierre 2026-10-04.
  unit?: string | null;
}

export interface SupplierInvoiceExtraction {
  supplier_name: string | null;
  supplier_reference: string | null;
  line_items: SupplierInvoiceLineItem[];
}

// Real feature 2026-07-24 — Variance Disposition, what happens after a
// real, computed GRN discrepancy is found. Reason codes validated
// against real ERP research (SAP's own quantity/price split, Oracle's
// established reason-code taxonomy) before being finalized. Two
// genuinely different resolution paths, not one problem with two
// names — back order (still owed, expected later) and credit (a real
// financial write-off).
export interface VarianceDispositionExtraction {
  matched_description: string | null;
  reason: "short_delivered" | "incorrectly_dispatched" | "damaged" | "over_receipt" | null;
  resolution: "back_order" | "credit" | null;
  credit_amount: number | null;
}

// Real feature 2026-07-25 — Consumables Stock, the idea-tank review's
// first real, unlocked item, sequenced explicitly after PO/GRN in the
// original design and built now that PO/GRN is real and proven.
// Deliberately opt-in — a material only ever becomes a tracked stock
// item because Peter said so, never guessed by matching a name
// against a list of "generic-sounding" materials.
export interface StockItemRegistrationExtraction {
  name: string | null;
  unit: string | null;
}

export interface StockUsageExtraction {
  matched_item_name: string | null;
  quantity_used: number | null;
  job_customer_name: string | null;
  // The unit the quantity was SAID in, exactly as stated ("boxes"), or null when none was said. Decided by Pierre 2026-10-04: so a quantity
  // in another unit from the one the item is kept in can be converted, or asked about.
  unit?: string | null;
}

export interface StocktakeExtraction {
  matched_item_name: string | null;
  quantity_counted: number | null;
  unit?: string | null;
}

// Real feature 2026-07-25 — Snags, the smallest, most immediately
// useful piece of the job-completion/warranty/snags design, built
// first per the design's own sequencing guidance. Deliberately
// bounded: raises and resolves a real quality issue against a real
// job, and surfaces a real, informational connection to retention
// when one exists — never automatically triggers a financial write.
export interface SnagExtraction {
  description: string | null;
}

export interface SnagResolutionExtraction {
  matched_description: string | null;
}

// Real feature 2026-07-25 — the lead/enquiry stage, the fourth real
// gap named from the full lead-to-warranty lifecycle walk. Converts
// into a real customer and quotation once priced, reusing existing
// machinery rather than duplicating data.
export interface LeadExtraction {
  name: string | null;
  interest: string | null;
  source: string | null;
}

export interface LeadLostExtraction {
  matched_name: string | null;
}

// Real feature 2026-07-25 — Supplier Statement Reconciliation, the
// real, buildable version of the original ERP research example.
// Deliberately bounded: extracts only the real, claimed closing
// balance from a real supplier statement, rather than attempting
// complex, fuzzy matching against every individual historical line.
export interface SupplierStatementExtraction {
  claimed_closing_balance: number | null;
}

// Pipeline drill (2026-10-17): this comment is the Worker change used to prove that a red run followed by a tests-only fix still deploys. It changes nothing.
