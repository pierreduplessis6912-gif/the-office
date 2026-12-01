> **Status:** real. **Verified:** 2026-11-30 (read against git, the capability map, the roadmap, the vision and the open-questions list on that day). **Owns:** none.

# Where we are (the one page)

Written 2026-11-30 after Pierre said he was losing track. **If another document disagrees with this one about what exists, check git and the capability map, then fix whichever is wrong in the same commit.** This page is short on purpose: it points, it does not repeat.

## What The Office is for
A business run by talking to it. The Office remembers; the owner does not. Every figure traces to its records, every action is held until approved, and the owner's identity (not ours) is on everything a customer sees. Sources: [PRODUCT_VISION.md](PRODUCT_VISION.md), [ROADMAP.md](ROADMAP.md).

## The two systems (this is the source of most confusion)
| | Legacy system | Engine |
|---|---|---|
| Where | `main`, **live in production** (Zululand, the app Pierre builds from Codemagic) | branch `engine-phase1` |
| State | Works; AI-heavy; guarded by many patches | Event-sourced, permissioned, tested, **not merged, not live** |
| Docs | the root-level `*_ARCHITECTURE.md`, `DECISIONS.md`, `docs/decisions/` (older half), `docs/runbook/` | `docs/CAPABILITY_MAP.md`, the engine files in `docs/decisions/` (banner "unaudited"), `docs/audit/` |

Facts checked in git on 2026-11-30: `engine-phase1` is 574 commits ahead of `main` and `main` contains no engine files. The only recent thing live in production is the **model-router hotfix** (2026-11-28). An earlier statement in this project that the engine "was merged on 28 Nov" was wrong.

## What the engine can do today (CI: 12,362 of 12,362 checks)
Customers and suppliers, quotations, invoices, payments and corrections, credit and debit notes, expenses, purchase orders and goods received, supplier invoices with three-way match, stock (five increments), several bank accounts and reconciliation, general ledger, year-close, jobs and scheduling, "what needs attention", PDF output with three templates, logo, customer links with tracked opens and revoke, voice and photo capture into held proposals. Detail per capability: [CAPABILITY_MAP.md](CAPABILITY_MAP.md).

## What is proven, and what is not
- **Proven on real staging objects:** customers, quotations, credit notes, expenses, stock, bank, print and brand stories, capture (run 3).
- **Not proven on a real object:** a payment **approved** (only held and declined), invoice issue, ledger, purchase orders, supplier invoices, jobs, tenant isolation, recovery at size (one table above about 18 MB cannot be snapshotted).
- **Conversation (a real model reads the sentence):** reads, payments, customers, expenses, stock. Not covered: quotes, credit notes, issuing invoices, supplier bills, jobs, ledger.
- **App:** about half the rooms use the real client; the rest are engine-only. Tested on the web preview, not on a phone.
- **Outside assistants (MCP):** customers, expenses, bank, invoice list. Little else.
- **Not started at all:** leads and campaigns, customer-service cases, assets, communications log, field-service capacity, governed reports beyond receivables, WhatsApp and other channels, proactive pushes, external integrations.

## What blocks "go live" (these are the real gates)
1. **Recovery-gate acceptance.** Pierre's alone. A restore at real size has not been accepted.
2. **Authenticated post-deploy health check.** Not built; the deploy smoke test cannot see an object-level failure.
3. **Review of commit `da55997`** and the "recorded, not endorsed" ownership behaviours in `docs/decisions/engine-foundation.md`. Open security-contract questions.
4. **A payment approved on a real object**, and the app connected to a real engine business (staging preview, then pilot, then merge). Approved in principle 2026-11-14; each step needs his word.
5. **Hard rules still stand:** never merge to `main` (that deploys production), never touch production, staging runs only on his word.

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
The capability map tracks engine rows only. The full list of what was designed and agreed, against what the engine has, is [VISION_LEDGER.md](VISION_LEDGER.md). Its finding: the engine is the strong truth layer; memory, search, relationships, follow-up triggers and the WhatsApp channel are not in it.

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

## Beyond the plan: where this could become more than it set out to be
These are ideas that follow from what is already built. **None is approved or scheduled.**
1. **The owner never opens the app.** "What needs attention" already exists as one proactive list. Pushed to WhatsApp or a notification each morning, it turns The Office from something you consult into something that tells you. Smallest step: send that list as a message.
2. **Trust as the product.** Provenance, held approvals, tracked customer links and an integrity verifier are already rare. A "show me why" on every figure and a one-page accountant pack (the accountant review doc is the seed) would make The Office the system an accountant asks a client to use.
3. **Documents that reach the other side.** Customer links already open without sign-in and record views. Letting a customer accept a quote or pay from that same page closes the loop without a second system.
4. **Learning the business, with consent.** The vision says observed behaviour must never silently become policy. The extension: The Office notices a pattern (this customer always pays at 45 days, this supplier is always short) and proposes a rule for the owner to approve. Memory that earns its keep.
5. **One engine, many trades.** The 16-domain blueprint and cross-industry rule mean the engine is a platform. A second trade (the logistics proof was proposed) would show whether the core really generalises, and is the path to the "million Peters".
