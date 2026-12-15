> **Status:** archived. **Verified:** 2026-12-15. **Owns:** none.

# Old branches on GitHub (record only, nothing deleted)

Written 2026-12-15 at Pierre's instruction: **no branch is deleted**. This is a list so the work is findable, not a cleanup. Sorted newest first. Columns: last commit date, branch, last commit author (the CI bot is "proof-tests-workflow"), last commit subject.

Two branches are Pierre's own to remove when he chooses: `staging-bisect`, `staging-lastgood`.
Ancestry counts against `main` are unreliable for these (history was rewritten or squashed), so "merged or not" is deliberately not claimed here.

| Date | Branch | Author | Last commit |
|---|---|---|---|
| 2026-12-14 | `engine-preview` | proof-tests-workflow | Proof test record (commit, outcomes, counts, failing checks and output tail only) |
| 2026-11-30 | `staging-bisect` | proof-tests-workflow | Proof test record (commit, outcomes, counts, failing checks and output tail only) |
| 2026-11-30 | `staging-lastgood` | Claude | Customer links are recorded shares: opens by a person are tracked (not robots, throttled), |
| 2026-11-28 | `model-router-docs` | Claude | Docs: status banner for MODEL_ROUTES.md (the docs check failed the deploy of #1) |
| 2026-11-28 | `model-router-hotfix` | proof-tests-workflow | Proof test record (commit, outcomes, counts, failing checks and output tail only) |
| 2026-11-01 | `claim/handover-2` | Claude | Handover brought up to date after the restore memory fix deployed: the last code deploy is |
| 2026-11-01 | `claim/restore-1` | Claude | Record the signup check cause and fix: a stale list of eleven tools after three were added |
| 2026-11-01 | `claim/proof-1` | proof-tests-workflow | Proof test record (commit, outcomes, counts, failing checks and output tail only) |
| 2026-10-31 | `claim/audit-1` | Claude | Audit Stage B part 3: traces of order to job, supplier balances and upload read-back; thre |
| 2026-10-30 | `claim/front-door-1` | Claude | Handover brought fully up to date for the next chat: production state, the conversation la |
| 2026-10-29 | `moonshot-ship` | Claude | Moonshot front door, production form: dormant unless CONVERSE_MODE=moonshot and a key are  |
| 2026-10-29 | `claim/moonshot-ship-1` | Claude | Conversation layer wrap-up: final state, decisions taken, the name question contract, the  |
| 2026-10-29 | `conversation-release` | Claude | Conversation layer wrap-up: final state, decisions taken, the name question contract, the  |
| 2026-10-29 | `name-guard` | Claude | Name guard wrap-up: an exact customer name always wins (otherwise 'a new customer' defeats |
| 2026-10-29 | `claim/name-guard-1` | Claude | Docs: correct the identity finding: guards exist (cross-role collision, held money actions |
| 2026-10-29 | `office-reads-date-fix` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-29 | `claim/office-reads-1` | Claude | Docs: parity matrix and Office read baseline run 1: findings by stage, method limits. Run: |
| 2026-10-29 | `converse-agent-spike` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-28 | `claim/agent-spike-1` | Claude | Docs: HANDOVER State names production 23cee53 (lookup hardening live); conversational laye |
| 2026-10-28 | `lookup-hardening` | Claude | Lookup hardening: a no-answer lookup says only that, a failed or empty answer model says a |
| 2026-10-28 | `claim/lookup-hardening-1` | Claude | Docs: conversational layer staging smoke result, observed latency and the lookup-routing l |
| 2026-10-28 | `converse-layer` | Claude | Conversational layer: doctrine approved by Pierre (his wording), constitution Principle 2  |
| 2026-10-28 | `claim/conv-1` | Claude | Docs: HANDOVER State after job scope amendment (deploy 3c581ed, eight confirmable kinds, a |
| 2026-10-28 | `mcp-confirm-scope` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-28 | `claim/mcp-confirm-scope` | Claude | Docs: HANDOVER State names f4d6b5c (timing: per-tool MCP labels, per-call detail) |
| 2026-10-28 | `timing-per-mcp-tool` | Claude | Timing: label MCP calls by tool name in the timing history (observation only; tests added) |
| 2026-10-28 | `mcp-confirm-yesno` | Claude | MCP: Claude may confirm link order, reversible (mcp-effects.ts: copy of each cost's custom |
| 2026-10-28 | `claim/mcp-confirm-yesno` | Claude | Docs gate: HANDOVER must name the commit production runs (docs-state.js, 9 tests, a delibe |
| 2026-10-28 | `docs-state-gate` | Claude | Docs gate: HANDOVER must name the commit production runs (docs-state.js, 9 tests, a delibe |
| 2026-10-28 | `claim/docs-state-gate` | Claude | Docs third pass: HANDOVER state, rules and MCP sections brought up to date; README pointer |
| 2026-10-28 | `docs-third-pass` | Claude | Docs third pass: HANDOVER state, rules and MCP sections brought up to date; README pointer |
| 2026-10-27 | `claim/docs-third-pass` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-27 | `mcp-link-facts` | Claude | MCP fix: the held fact actions of a tell are linked to the key (customer details proposed  |
| 2026-10-27 | `claim/mcp-link-facts` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-27 | `mcp-confirm-more` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-27 | `claim/mcp-confirm-more` | Claude | Docs: HANDOVER.md refreshed after the ledger read tools (21 MCP tools, deploy b0da2a5, pho |
| 2026-10-27 | `mcp-read-tools` | Claude | MCP: owner-only read tools for expenses, payments and held actions (list_expenses, list_pa |
| 2026-10-27 | `claim/mcp-read-tools` | Claude | Docs: HANDOVER.md refreshed for 2026-10-27: current state, the 18 MCP tools and what is pr |
| 2026-10-27 | `claim/handover-refresh` | Claude | Docs: FUTURE_CAPABILITIES.md, the strategic capability register (proposed), listed in the  |
| 2026-10-27 | `claim/docs-future-capabilities` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-27 | `pdf-contact` | Claude | Docs: contact details on documents. Run: 6f2b8d19 |
| 2026-10-27 | `claim/pdf-contact` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-27 | `customer-contact` | Claude | Golden recordings: a new customer row has phone and email (null). Reviewed: 18 rows, only  |
| 2026-10-27 | `claim/customer-contact` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-27 | `fix-title-matching` | Claude | Docs: a title is not a name (identity and core architecture). Run: 3d5b9e08 |
| 2026-10-26 | `claim/fix-title-matching` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-26 | `mcp-upload-attach` | Claude | Tests: the scheduling test uses the business's own today (UTC+2), not UTC. Run: 2b6d8f31 |
| 2026-10-26 | `claim/mcp-upload-attach` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-26 | `mcp-upload-clarity` | Claude | MCP upload: a file that was only stored is said plainly (not recognised, nothing recorded, |
| 2026-10-26 | `claim/mcp-upload-clarity` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-26 | `mcp-upload` | Claude | Tests: the signed-link count and the pinned owner comparisons include the upload link. Run |
| 2026-10-26 | `claim/mcp-upload` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-26 | `mcp-confirm` | Claude | Tests: the session test restores the real Response in the suite; breakage guard for the fr |
| 2026-10-26 | `claim/mcp-confirm` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-26 | `fix-consent-form` | Claude | Fix: the consent choice sat outside the form and was never sent, so every connection was r |
| 2026-10-26 | `mcp-stage3` | Claude | Docs: MCP stage 3 in the architecture, the decisions log and the handover; mcp_changes cla |
| 2026-10-26 | `claim/fix-consent-form` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-26 | `claim/mcp-stage3` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-26 | `mcp-undo-void` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-25 | `claim/mcp-undo-void` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-25 | `mcp-stage2-scope` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-25 | `claim/mcp-stage2-scope` | Claude | Docs: the handover records MCP stage 1 merged and live in c78633d. Run: 7f3a9c21 |
| 2026-10-25 | `claim/mcp-stage1-reads` | Claude | Docs: the handover records MCP stage 1 on its branch (staging 83/83) and that Pierre's dif |
| 2026-10-25 | `fix-consent-origin` | Claude | MCP OAuth: accept Origin null on the consent post unless the browser says cross-site (foun |
| 2026-10-25 | `claim/fix-consent-origin` | Claude | Docs: the handover says OAuth is live on production (a02b180), staging 83/83, and slice 4  |
| 2026-10-25 | `handover-oauth-live` | Claude | Docs: the handover says OAuth is live on production (a02b180), staging 83/83, and slice 4  |
| 2026-10-25 | `claim/handover-oauth-live` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-25 | `mcp-oauth-2` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-25 | `mcp-oauth-1` | Claude | Merge main (handover) |
| 2026-10-25 | `claim/mcp-oauth-2` | Claude | Docs: the handover is current for a fresh chat (OAuth slice 1 on mcp-oauth-1 and what come |
| 2026-10-25 | `claim/mcp-oauth-1` | Claude | Docs: the real MCP client is proven on production; the pasted key should be revoked. Run:  |
| 2026-10-25 | `mcp-f-prod-client` | Claude | MCP: a dispatch-only workflow runs the real client against the live read-only endpoint wit |
| 2026-10-25 | `claim/mcp-f-prod-client` | Claude | Docs: the handover records the real MCP client proof on staging (82/82) and what is still  |
| 2026-10-25 | `mcp-e-real-client` | Claude | Docs: the handover records the real MCP client proof on staging (82/82) and what is still  |
| 2026-10-25 | `claim/mcp-e-real-client` | Claude | Docs: finished history moved out of the root (security progress log, the executed extracti |
| 2026-10-25 | `docs-archive-1` | Claude | Docs: finished history moved out of the root (security progress log, the executed extracti |
| 2026-10-25 | `claim/docs-archive-1` | Claude | Docs: OPEN_QUESTIONS read against the code (hardening items marked closed); the handover l |
| 2026-10-25 | `docs-audit-9` | Claude | Docs: OPEN_QUESTIONS read against the code (hardening items marked closed); the handover l |
| 2026-10-25 | `claim/docs-audit-9` | Claude | Docs: IDENTITY_ARCHITECTURE and ONBOARDING_JOURNEY read against the code; built and unbuil |
| 2026-10-25 | `docs-audit-8` | Claude | Docs: IDENTITY_ARCHITECTURE and ONBOARDING_JOURNEY read against the code; built and unbuil |
| 2026-10-25 | `claim/docs-audit-8` | Claude | Docs: ATLAS creation sites re-counted (invoices four, job scopes two); invariants scoped t |
| 2026-10-25 | `docs-audit-7` | Claude | Docs: ATLAS creation sites re-counted (invoices four, job scopes two); invariants scoped t |
| 2026-10-25 | `claim/docs-audit-7` | Claude | Docs: FEATURES read against the code; roles, refusal wording and the closed no-session gap |
| 2026-10-25 | `docs-audit-6` | Claude | Docs: FEATURES read against the code; roles, refusal wording and the closed no-session gap |
| 2026-10-25 | `claim/docs-audit-6` | Claude | Docs: the security checklist read against the code (auth fails closed, CORS allowlist, loc |
| 2026-10-25 | `docs-audit-5` | Claude | Docs: the security checklist read against the code (auth fails closed, CORS allowlist, loc |
| 2026-10-25 | `claim/docs-audit-5` | Claude | Docs: SHIP_CHECKLIST checked line by line against the code; route, tier and transaction co |
| 2026-10-25 | `docs-audit-4` | Claude | Docs: SHIP_CHECKLIST checked line by line against the code; route, tier and transaction co |
| 2026-10-25 | `claim/docs-audit-4` | Claude | Docs: the handover says slice 12 drew the refusal screen; SHIP_CHECKLIST token entries mat |
| 2026-10-25 | `docs-audit-3` | Claude | Docs: the handover says slice 12 drew the refusal screen; SHIP_CHECKLIST token entries mat |
| 2026-10-25 | `claim/docs-audit-3` | Claude | Docs: the handover names the commit production runs and the new token's expiry. Run: c61f9 |
| 2026-10-25 | `front/refusal` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-25 | `claim/frontend-12-refusal` | Claude | Docs: the handover header no longer pins a commit, and records the second docs pass and wh |
| 2026-10-24 | `frontend-11-envelope-v2` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-24 | `claim/frontend-11-envelope-v2` | Claude | Claude Docs: the handover names the commit production runs (cab87c8, confirmed by the prod |
| 2026-10-24 | `handover-v2-state` | Claude | Claude Docs: the handover names the commit production runs (cab87c8, confirmed by the prod |
| 2026-10-24 | `claim/handover-v2-state` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-24 | `envelope-v2b` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-24 | `claim/envelope-v2b` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-24 | `envelope-v2` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-24 | `claim/envelope-v2` | Claude | Claude Docs: the handover names the commit production runs (6cc898f, confirmed by the prod |
| 2026-10-24 | `handover-prod` | Claude | Claude Docs: the handover names the commit production runs (6cc898f, confirmed by the prod |
| 2026-10-24 | `upload-envelope` | Claude | Claude Backend: photo and document uploads carry the reply envelope and are recorded in th |
| 2026-10-24 | `claim/upload-envelope` | Claude | Claude Docs: docs-check ignores inline code when looking for broken links (my handover exa |
| 2026-10-24 | `log-split-fix` | Claude | Claude Docs: docs-check ignores inline code when looking for broken links (my handover exa |
| 2026-10-24 | `claim/log-split-fix` | Claude | Claude Docs: DECISIONS.md and RUNBOOK.md split into indexes over part files (224 and 19 se |
| 2026-10-24 | `log-split` | Claude | Claude Docs: DECISIONS.md and RUNBOOK.md split into indexes over part files (224 and 19 se |
| 2026-10-24 | `claim/log-split` | Claude | Claude Docs: the audit finished (no document unaudited), stale claims corrected in nine do |
| 2026-10-24 | `docs-audit-2` | Claude | Claude Docs: the audit finished (no document unaudited), stale claims corrected in nine do |
| 2026-10-24 | `claim/docs-audit-2` | Claude | Claude Docs: the route policy generator writes the status banner itself, so ROUTE_POLICY.m |
| 2026-10-24 | `docs-audit-fix` | Claude | Claude Docs: the route policy generator writes the status banner itself, so ROUTE_POLICY.m |
| 2026-10-24 | `claim/docs-audit-fix` | Claude | Claude Docs: a status banner on every document, tools/docs-check.js as a CI step, INDEX.md |
| 2026-10-24 | `docs-audit` | Claude | Claude Docs: a status banner on every document, tools/docs-check.js as a CI step, INDEX.md |
| 2026-10-24 | `claim/docs-audit` | Claude | Docs: a current handover (replaces the August one) with the measured document sizes and th |
| 2026-10-20 | `front/assistants` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-20 | `claim/mcp-d-app-keys` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-20 | `feat/mcp-endpoint` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-20 | `claim/mcp-c-endpoint` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-20 | `feat/mcp-key-routes` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-20 | `claim/mcp-b-key-routes` | Claude | MCP slice A: the read-only adapter's credential core, with tests and a deliberate-breakage |
| 2026-10-20 | `feat/mcp-key-core` | Claude | MCP slice A: the read-only adapter's credential core, with tests and a deliberate-breakage |
| 2026-10-20 | `claim/mcp-a-key-core` | Claude | Docs: the read-only MCP adapter, shape decided and designed (nothing built yet). Run: 0dfc |
| 2026-10-20 | `feat/spoken-followups` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-20 | `claim/bi-4-spoken-followups` | Claude | Docs: front-end slice 9, revenue and a customer's outstanding invoices. Run: 8dce4d78 |
| 2026-10-20 | `front/revenue-drill` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-20 | `claim/bi-3-app-revenue-drill` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-20 | `feat/customer-receivables` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-20 | `claim/bi-2-customer-receivables` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-20 | `feat/revenue-analysis` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-20 | `claim/bi-1-revenue-by-customer` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-20 | `fix/marker` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-20 | `front/contract` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-20 | `front/context2` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-20 | `claim/frontend-8-context` | Claude | Docs: front-end slice 7 (the analysis workspace). Run: 8d0441e3 |
| 2026-10-20 | `front/analysis` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-20 | `claim/frontend-7-analysis-workspace` | Claude | Docs: front-end slice 6 (the Activity room). Run: 9a8c6df7 |
| 2026-10-20 | `front/history` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-20 | `claim/frontend-6-history-view` | Claude | Docs: park front-end slice 5 (workspace context) and say why. Run: 7684adb0 |
| 2026-10-20 | `claim/frontend-5-context` | Claude | Docs: front-end slice 4 (reading the reply envelope). Run: 7d9ed403 |
| 2026-10-20 | `front/envelope` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-20 | `claim/frontend-4-envelope` | Claude | Docs: front-end slice 3 (reduced motion and labels). Run: fe9b67e8 |
| 2026-10-20 | `front/motion-a11y` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-20 | `claim/frontend-3-motion-a11y` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-20 | `fix/lapse-wording` | Claude | Sign-in page for an ended business: the contact line reads as the other way back when a bu |
| 2026-10-20 | `claim/fix-lapse-wording` | Claude | Docs: device check of front-end slices 1 and 2 and the lapse rehearsal. Run: 6ed3ec5f |
| 2026-10-20 | `ops/lapse-check` | Claude | Ops: a one-off workflow to rehearse and restore a test business's subscription state. Run: |
| 2026-10-20 | `claim/ops-lapse-check` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-20 | `frontend-plans-button` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-19 | `claim/frontend-2-plans-button` | Claude | Docs: front-end slice 1 (the audit, the lapsed-business handling, the CI record, the lesso |
| 2026-10-19 | `frontend-access-ended` | app-compile-workflow | App compile record (commit, step outcomes, analyzer errors and test tail only) |
| 2026-10-19 | `claim/frontend-1-audit` | production-workflow | Production signup check record (booleans and status codes only) |
| 2026-10-19 | `workspace-context` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `claim/point-4-context` | Claude | Merge: the history and audit record, backend wrap-up point 3 (rehearsal 74 of 74 on real C |
| 2026-10-19 | `history-audit` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `claim/point-3-history` | Claude | Coordination: correct the 'two sessions' story (not established; Pierre uses one chat on o |
| 2026-10-19 | `analysis-layer` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `ops-alerts` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `reports-as-data` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `reply-envelope` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `card-update` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `payfast-api-client` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `billing-plans-page` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `billing-cutoff` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `billing-double` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `billing-notices` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `billing-columns` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-19 | `billing-operator` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-18 | `billing-payments` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-18 | `billing` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-18 | `team-people` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-18 | `team-people-screen` | Claude | Team screen: first name and surname (both required) on add and invite, the person's name l |
| 2026-10-18 | `team-screen` | Claude | Compile check: analyze only lib/ (the sample test flutter create adds in CI is not the app |
| 2026-10-18 | `team-log` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-18 | `quotes-split` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-18 | `handover` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-18 | `roles` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-18 | `invitations` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-18 | `team-management` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-17 | `profile-name` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-17 | `deploy-base` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-17 | `trial-convert` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-10-17 | `signup-front-door` | staging-workflow | Staging run record (no secrets: ids and results only) |
| 2026-08-14 | `experiment/kimi-ab-test` | pierreduplessis6912-gif | Real ember-ignition sequence, per direct instruction: the test is not does the ember grow, |
