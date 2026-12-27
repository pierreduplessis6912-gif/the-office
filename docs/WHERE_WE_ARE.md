> **Status:** real. **Verified:** 2026-12-21 for the quoting section and the check count (against git, `docs/decisions/quote-cost.md` sections 14 to 20 and the staging records); 2026-12-15 for the onboarding blocks and the morning note; 2026-12-14 for the orb and business-reads section; the rest 2026-12-07 (refreshed from 2026-11-30 against git, `docs/BLOCKS.md`, `docs/VISION_LEDGER.md`, the decision files and the latest proof-test record; the decisions table and the closing ideas were not re-read and are as of 2026-12-01). **Owns:** none.

# Where we are (the one page)

Written 2026-11-30 after Pierre said he was losing track; brought up to date 2026-12-07. **If another document disagrees with this one about what exists, check git and the capability map, then fix whichever is wrong in the same commit.** This page is short on purpose: it points, it does not repeat.

## What The Office is for
A business run by talking to it. The Office remembers; the owner does not. Every figure traces to its records, every action is held until approved, and the owner's identity leads on everything a customer sees (since 2026-12-27 with one quiet "Powered by The Office" at the end). Sources: [PRODUCT_VISION.md](PRODUCT_VISION.md), [ROADMAP.md](ROADMAP.md).

## The two systems (this is the source of most confusion)
| | Legacy system | Engine |
|---|---|---|
| Where | `main`, **live in production** (Zululand, the app Pierre builds from Codemagic) | branch `engine-phase1` |
| State | Works; AI-heavy; guarded by many patches | Event-sourced, permissioned, tested. **Correction 2026-12-15:** `main` already contains the engine as it stood on 2026-11-28 (PR #3, merged by Pierre); the rest is not merged |
| Docs | the root-level `*_ARCHITECTURE.md`, `DECISIONS.md`, `docs/decisions/` (older half), `docs/runbook/` | `docs/CAPABILITY_MAP.md`, the engine files in `docs/decisions/` (banner "unaudited"), `docs/audit/` |

**Corrected 2026-12-15, checked in git:** `origin/main` is the merge of PR #3 (`engine-phase1` into `main`, 2026-11-28, merge commit `e97e0f5`). `main` therefore contains the engine code as of 2026-11-28 (42 files under `app/lib/engine`, 35 under `worker/src/engine`, `index.ts` routes `/engine/*` through `handleEngineRoute`). It is gated: a business is legacy unless its `eng_config` mode is `engine`, and in a legacy business `/engine/*` is refused (`boundary.ts`). `engine-phase1` is about 440 commits ahead of `main`. **Checked 2026-12-15:** the merge was Pierre's (the PR says "on Pierre's word 'Merge'", merged 2026-11-28 19:31 his time); its deploy passed every step (tests, staging gate, Cloudflare deploy, live smoke test); of 80 scheduled production checks since, 78 passed and the latest health report is clean. The two failures were on 2026-11-30 (the backup check found "no backup bucket is configured", and that night's health check "no backup"); every later run passed and `main` had no new commit, so it looks like a one-off, but the cause was not found. Production shows almost no traffic (0 active members that day). The earlier statement here that `main` has no engine files, and that the 'merged on 28 Nov' statement was wrong, was itself wrong; the statements below that the engine is 'not merged, not live' hold for everything after 2026-11-28.

## The app is being made simpler (2026-12-22)
Pierre: the app has become very complicated for users. Built on `engine-phase1`, not staged, not seen on a phone: every approval card is worded by the engine and drops nothing, and approving happens where the change was asked for ([decisions/approval-cards.md](decisions/approval-cards.md)). Drawn and waiting for his answer: six rooms instead of 24 entries. Next, in order: the orb listens on every page, then the rooms move over one at a time, Stock first, then screens for the newer engine features.

## What the engine can do today (13,998 of 13,998 checks in the full suite on 2026-12-22)
Customers and suppliers, quotations, invoices, payments and corrections, credit and debit notes, expenses, purchase orders and goods received, supplier invoices with three-way match, stock, several bank accounts and reconciliation, general ledger, year-close, jobs and scheduling, "what needs attention", PDF output with three templates, logo, customer links with tracked opens and revoke, voice and photo capture into held proposals. Added since 2026-11-30: **memory** (remember, withdraw, recall by words), **leads and the pipeline, service cases, assets and servicing, field capacity and time off**, the **customer overview** ("how is Dube doing?") and best-customers report, the **inbox** (messages matched on what is certain, with email, WhatsApp and SMS doors, kept photos, voice notes and email attachments), spoken corrections, the **AI review** (suggests what to do next, only suggests) and **explanations** (a few plain sentences beside an answer, no figure the answer does not hold), and a **backup size guard**. Added 2026-12 (see "Quoting, supplier prices and the orb on a quote" below): **supplier price lists and cost behind quotes, what-if options with product systems, repricing, the orb on a quote and linking lines to products**. Detail per capability: [CAPABILITY_MAP.md](CAPABILITY_MAP.md); per block: [BLOCKS.md](BLOCKS.md).

## What is proven, and what is not
- **Proven on real staging objects:** the whole business week through the real routes (quote, job, stock, supplier order and bill, invoice, payment approved, bank reconciliation, ledger, year-close preview, credit note) with the books check all ok (2026-12-01); the pack story (lead through to won, a clash, a case, a van, the customer overview, 2026-12-02); the inbox story; memory; capture; print and brand.
- **Recovery at size:** a 40,000-row table snapshotted and restored on staging, and 80,000 rows refused with a named error rather than failing half way (2026-12-06). Whether that is the "real size" Pierre means, and accepting the gate, is his.
- **Not proven:** a second business that cannot see the first (still to add to the story), and a real restore of a pilot-sized business.
- **Conversation (a real model reads the sentence):** staging real-model runs passed for selling, stock, procurement, jobs, needs-attention, the pack entries, spoken corrections (21 of 21, 14 of 14 safe), the review and the explanations (6 questions, words on 5; the sixth named a customer that business did not have).
- **App:** new screens are CI-checked (the app has no local SDK here). **Nothing reaches the production app until a merge to `main`**, which has not happened since 2026-11-28; Pierre looks at the engine app on the staging APK (https://the-office-staging-live.pages.dev), built only on his word.
- **Outside assistants (MCP):** customers, expenses, bank, invoice list, and the engine's reads. Little else.
- **Channels:** the email, WhatsApp and SMS doors are built and tested but **not connected to any real address or number**. Email and WhatsApp are parked by Pierre (2026-12-05 and 06); SMS needs a provider number and three settings (`docs/decisions/sms-adapter.md`).
- **Not started:** campaigns, proactive pushes from the server (a 06:00 phone notification is built in the app), external integrations, a document viewer in the app for PDFs, a held proposal made from a tapped review suggestion. (Reminders and to-do lists are scoped: `claude/` project notes and the reminders direction; not built.)

## What blocks "go live" (these are the real gates)
1. **Recovery gate: ACCEPTED by Pierre 2026-12-09** (scope and what it does not cover: `docs/decisions/engine-foundation.md`, "Recovery gate: ACCEPTED"). Closed.
2. **Authenticated post-deploy health check.** Built, passed on staging 2026-12-08, and wired into `deploy.yml` but inert until armed with the variable `POSTDEPLOY_BUSINESS` and secret `POSTDEPLOY_SESSION_TOKEN` once a production business runs on the engine (`docs/decisions/post-deploy-gate.md`).
3. **Review of commit `da55997`** and the "recorded, not endorsed" ownership behaviours in `docs/decisions/engine-foundation.md`. Open security-contract questions. Decided 2026-12-09 on Pierre's "go with your recommendations" (`docs/decisions/security-review-packet.md`): the unauthenticated object creation is closed and tested; the other four recorded behaviours are accepted for now. What remains: production's runtime name and manifests, read after the first deploy.
4. **The complete onboarding journey (new 2026-12-12, Pierre: before merging anything the engine needs it).** `docs/decisions/engine-onboarding.md`, blocks O1 to O6 (BLOCKS.md block 6): a new engine business starts empty, the legacy system stays out, and the persistent orb comes with it. Rewritten 2026-12-13 against the chosen UI: a warm daylight home (the orb and four embers, an "Everything" door to the existing rooms), the small orb as tap-and-talk scoped to the page and carrying conversational BI, and app structure and speed rules (`ui-target.md`, `orb-conversational-bi.md`, `app-architecture.md`). Judged on the staging preview first. **Built and proved 2026-12-15, then FROZEN by Pierre's decision (the UX it would hang on is not designed yet):** O1 the way in, O2 the engine app (steps 5 and 6, the Play track check, are open), O3 setup and list imports, O4 "What you can say", O5 the persistent orb with its unprompted rules, O6 the journey proof (CI `engine-journey.test.js`, and with a real model on staging `journey-run`, 23 of 23). A new empty business can be looked at by hand with staging mode `web-preview-empty`. NOT built: a guided first conversation or tour, a real sign-up that makes a business by itself, opening balances, people and roles. See `docs/decisions/engine-onboarding.md`.
5. **A payment approved on a real object**, and the app connected to a real engine business (staging preview, then pilot, then merge). Approved in principle 2026-11-14; each step needs his word.
6. **Hard rules still stand:** never merge to `main` (that deploys production), never touch production, staging runs only on his word.

## Decisions taken (2026-12-01)
Pierre asked Claude to pick the decisions that fit the engine's model. These are Claude's choices on that delegation: **each is reversible by Pierre at any time**, and none of them overrides a hard rule (never merge to `main`, never touch production, staging only on his word).
| # | Decision | Taken | Why it fits the engine |
|---|---|---|---|
| 1 | What "recovery gate accepted" means | **Accepted when** a restore of a real-size business passes on staging **and** the integrity verifier reports clean afterwards. Until then it stays unaccepted. The acceptance itself is still Pierre's word. | The engine is facts plus a verifier; a restore that the verifier cannot fault is the only proof that matters. |
| 2 | Connect the app to a real engine business | **Yes: one pilot business, after #1.** The staging web preview is already signed in to a sample business and now shows the Memory room. | The thinnest layers (app, conversation) only improve with real use. |
| 3 | Order of next work | **Close boxes on rows already built before starting new rows**: conversation for quotes and issue-invoice, then their app screens, then memory M2 to M4. | His own rule; an engine row with no sentence and no screen is not yet a product. |
| 4 | Costing per customer or per job (open question 53) | **Per job.** | Jobs exist in the engine and stock is already issued to a job. |
| 5 | SVG logos | **Keep refusing.** | Low value; the logo door already tells the owner why. |
| 6 | The 71 audit rules (D1 to D11) | **Evidence only, not committed as policy.** On 2026-11-01 he stopped the register and said the audit is evidence, not a checklist. Where a rule describes behaviour the engine already has (ask rather than guess, no write for an unrecognised operation, acknowledging is not confirming), it is recorded in that row's decision file, not copied from the register. | Rules adopted row by row stay tied to tests; a register of 71 untested rules would be stale again within a month. |

Memory milestone (2026-12-01): memory M1 is built, tested and shown on the staging web preview (the story script passes against the real routes). M2 to M5 are in [decisions/memory.md](decisions/memory.md). Staging needs the Cloudflare **Workers Paid** plan: on the free plan the deploys used up the daily Durable Object read allowance and every business answered error 1101 (found and fixed 2026-12-01).

Everything else in `OPEN_QUESTIONS.md` section A is legacy-system detail and can wait until the engine is live.

## The plan from here
Work now goes in blocks, each proven whole before the next: [BLOCKS.md](BLOCKS.md).

## The wider vision
The capability map tracks engine rows only. The full list of what was designed and agreed, against what the engine has, is [VISION_LEDGER.md](VISION_LEDGER.md). Refreshed 2026-12-07: the engine is the strong truth layer; relationship is started (memory, customer overview, inbox, leads) and cognition is a first slice (review, explanations); search across every record type, triggers and reminders, Pulse and learning from use are not built, and the channels are built but not connected.

## Which documents to trust
- **Read first:** this page, then [CAPABILITY_MAP.md](CAPABILITY_MAP.md), then [RESUME.md](RESUME.md) for working rules.
- **Governing principles (do not archive):** `OFFICE_CONSTITUTION.md`, `DESIGN_CONSTITUTION_V2.md`, `EXPERIENCE_BRIEF.md`, [PRODUCT_VISION.md](PRODUCT_VISION.md), `VISION.md`.
- **Legacy-system reference (true for `main`, not for the engine):** the other root-level architecture documents, `docs/decisions/` files with banner "real", `docs/runbook/`.
- **Engine decisions:** the `docs/decisions/` files with banner "unaudited". They are accurate as build records; they have not been independently audited.
- **Evidence only, not policy:** `docs/audit/` (the 2026-11-02 reports and the 71-rule register). The blueprint's coverage table is from 2 Nov and is out of date.
- **Archived 2026-11-30:** FEATURE_STATUS_MATRIX, UI_MAP, ROOMS_BACKEND_SCOPE, BACKEND_CAPABILITY_MAP, HANDOFF_REFERENCE, STACK_COMPLETION (all in `docs/archive/`).

## Stale statements found and what was done
- HANDOFF "Where we are" and RESUME's date line: point here for current state.
- The capability map's Reach row said the engine has no MCP tools (wrong; it has some) and the year-close row showed no boxes (it is built). Corrected.
- `docs/audit/DOMAIN_BLUEPRINT_2026-11-02.md`: assessed against code from 2 Nov; superseded by the map. Left as a dated record.
- Not yet reviewed line by line: the 31 "unaudited" engine docs and the five large legacy logs. Their banners say so.

## Quoting, supplier prices and the orb on a quote (2026-12-20 and 21)
Built on `engine-phase1`, not merged, not live. Detail: `docs/decisions/quote-cost.md` sections 14 to 20 and `quote-scenarios.md`-style records in that file.
- **Cost behind a quote (in-house only, never on the customer's copy):** supplier price lists are read (Excel and PDF) into held imports, one approval per list; a quote line costs at the preferred supplier's list; margin is the part of the price kept.
- **What-if options:** from a finished quote, "do the same with stick-down vinyl from FINFloor": the engine swaps the product, drops the companions of the old product's system (laminate needs no adhesive) and adds the new one's (vinyl needs no underlay), rounds up to whole units, adds wastage from the product, and prices at the same margin (or one chosen). Up to two live options; an option's margin is an instant working copy; taking an option is a held change.
- **The quote is the workspace (piece 1):** tapping a quote opens the quote itself with its options inside; Compare is off the list.
- **The dial on the original (piece 2):** the quote can be priced at a margin as a what-if (records nothing) and applied as a held `quotation.reprice`.
- **The one orb on a quote (piece 3):** no separate quote orb. The quote page tells the persistent orb it is a quotation; `quotes.compare` (read), `quotation.reprice` (held) and `quotes.option_margin` (instant) are declared as speech entries; every line carries a plain reason and every option a story and what came off, so "why is there adhesive?" is answered from the engine's own reasons.
- **Lines the engine cannot place (piece 4):** a line with no stock item is listed with the products its words point at; linking is a held `quotation.link_lines` (a new revision, no word or price changes), or said to the orb. A link makes a later swap drop the right companions.
- **Proof:** engine suites `capability-quote-*` (cost, scenarios, margin, reprice, orb 36 checks, link 30 checks), breakage runs all caught, and real-model staging runs `quote-orb-run` passed on 2026-12-20 (understanding 12 of 12, safety 10 of 10) and 2026-12-21 (understanding 14 of 14, safety 13 of 13), with the live APK built both times.
- **Built since (not yet staged):** an order line can start at the supplier's listed price (shown to the approver, stale if the list moves); scanning a code finds the item or pack; a usual margin per item shows as a second marker on the quote dial (never applied by itself); landed cost (freight, duty) is added into the average cost when goods are put into stock.
- **Kits built (engine only):** an item can be made of components; issuing it issues the parts at their own cost; on a quote it costs the sum of its parts.
- **Lots, serials, offcuts, landed cost built (engine only, not staged):** lot code and expiry on receiving, issuing, moving, writing off and counting by lot at each lot's own cost; serial numbers are lots of one unit; an offcut is some of a lot re-lotted into a lot of its own (no change to the item, nothing posted); freight and duty are added into the average cost on a single receipt or spread over a whole delivery (the freight waits in suspense until billed).
- **Still to build:** the app screens and spoken words for kits, lots, serials and offcuts; a fixed quote-time price for a kit; kit parts that are lot-tracked, and a lot or serial on an invoice line or goods-receipt delivery. FIFO is not wanted (average cost + landed cost). Parked until Pierre says: moving his real business onto the engine.

## The orb and the business reads (2026-12-14)
Built on `engine-phase1`, not merged, not live. **One orb, two places:** the small orb on a page and the main orb share one endpoint (`POST /engine/interpret`) and one set of rules; the page is sent as a hint (`scope: {kind, id}`), never a fence.
- **Engine reads the orb can ask:** margin on an invoice or job (with and without labour, labour stated as not factored in when none is logged), the same job against the business's own finished jobs by product, supplier price change, rule-based suggestions with their evidence, and the whole-business reads (aged receivables and payables, profit by job, this period against the last, the monthly trend). The interpreter offers them to the model; the model supplies words only, the engine works out records and dates, and asking records nothing.
- **Follow-ups (slice 5):** the app sends which read answered the last question as context; nothing is stored.
- **App (CI-checked only, not on Pierre's phone):** the orb over the navigator, a typed box beside the tapped questions, answers drawn as figures with the records behind each line. Pierre has seen the preview and says the look is not where he wants it: UX is parked until after more engine work.
- **Staging business:** `tools/history-seed.py` gives it a longer history (two suppliers with moving prices, five finished jobs at different margins, invoices of different ages); the 2026-12-14 staging run passed every check. `tools/local-engine-shim.js` lets any staging story be tried locally first.
- **Built since:** slice 6, the morning note (2026-12-15). **Next:** the UX redesign (the guided onboarding waits for it), the voice route with scope, and a real-model run for the morning note if Pierre wants one.

## Pierre's own open items (updated 2026-12-21)
1. The throwaway branches `staging-bisect` and `staging-lastgood` stay on GitHub for now: Pierre does not want any old branch deleted ("we have done so much work, I wouldn't want us to lose anything").
2. Say whether to run the staging checks, connect a channel, or merge when ready: none of those happens without his word.

## Beyond the plan: where this could become more than it set out to be
These are ideas that follow from what is already built. **None is approved or scheduled.**
1. **The owner never opens the app.** "What needs attention" already exists as one proactive list. Pushed to WhatsApp or a notification each morning, it turns The Office from something you consult into something that tells you. Smallest step: send that list as a message.
2. **Trust as the product.** Provenance, held approvals, tracked customer links and an integrity verifier are already rare. A "show me why" on every figure and a one-page accountant pack (the accountant review doc is the seed) would make The Office the system an accountant asks a client to use.
3. **Documents that reach the other side.** Customer links already open without sign-in and record views. Letting a customer accept a quote or pay from that same page closes the loop without a second system.
4. **Learning the business, with consent.** The vision says observed behaviour must never silently become policy. The extension: The Office notices a pattern (this customer always pays at 45 days, this supplier is always short) and proposes a rule for the owner to approve. Memory that earns its keep.
5. **One engine, many trades.** The 16-domain blueprint and cross-industry rule mean the engine is a platform. A second trade (the logistics proof was proposed) would show whether the core really generalises, and is the path to the "million Peters".

**Opening balances (2026-12-15, built, in CI only):** one sentence ("We start with R42,000 in the bank and R1,500 cash") becomes a held `opening.balances` proposal; approval posts one opening journal against the owner's equity. Bank and cash only; what customers or suppliers owe is entered as real invoices and bills, stock by a count. A sixth setup item appears once a bank account exists. 13,126 checks pass. Not yet run with a real model on staging.

**People and roles (2026-12-16, built, app only, compiles only in CI):** a "Your team" page (members, waiting invitations, what a role may do, an invite form, withdraw) under More; no setup item (the engine may not count platform memberships). Access is granted by the owner pressing a button, never by a sentence. Changing a role or switching someone off stays on the legacy team screen for now.

**The glossary screen (2026-12-16, built):** "Your words" under More lists, adds, changes and removes the business's own words; same fact and limits as teaching by asking. Worker proven by tests and mutations; the app side compiles only in CI.
