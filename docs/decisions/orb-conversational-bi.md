> **Status:** unaudited. **Verified:** 2026-12-13 (measures and read capabilities read in `worker/src/engine/measures.ts` and `capabilities.ts`; nothing here is built or run; waiting for Pierre's "Yes"). **Owns:** none.

# The orb as the business-intelligence layer (2026-12-13)

**Why this exists.** Pierre's vision (2026-12-13): the small orb, tap and talk, carries the whole of conversational BI, so the owner never digs through reports, drill-downs and filters. On any page it means "ask about what I am looking at". It answers in the business's own figures, shows where each one comes from, and says what the business's own history suggests. This file scopes that against what the engine has. It replaces the thin "persistent orb" line in `engine-onboarding.md` (O5), which was written as a nudging helper.

## The promise, in one paragraph
Tap the orb on invoice 0412 and say "what was the margin on this sale, and what can we do to increase it?" The Office answers with the margin, the working behind it (sold, materials, labour), the records each figure came from, how it compares with the business's own history, and a short list of suggestions that follow from that history. Facts and advice are kept apart. Advice never records anything. Anything that would change the business is held for approval as before.

## What the engine already has (read, not run)
| Need | Built | Where |
|---|---|---|
| Job income, cost, profit and margin | Yes. Cost is expenses tied to the job plus stock issued at cost plus logged time at the entered hourly cost; warns when materials and stock may be counted twice; hidden from anyone who may not see stock values | `measures.jobProfit`, read `reports.job_profit` |
| This period against the one before | Yes. Says nothing about why | `measures.periodChange`, `reports.period_change` |
| Month by month trend | Yes | `measures.monthlyTrend`, `reports.monthly` |
| Aged debtors and creditors | Yes | `reports.aged_receivables`, `reports.aged_payables` |
| Best customers, one customer overview | Yes, each figure naming its records | `reports.customer_sales`, `party.overview` |
| Price history | Yes, nothing offers it while pricing | `prices.find` |
| Definitions, so the Office can say how a figure is worked out | Yes | `measures.list` |
| A sentence read into a read, and the answer worded with no figure the result lacks | Yes, single question only | `explain.read`, `interpret` |
| Suggestions over the attention list | First slice; today's needs, not history | `review.run` |

## What the promise needs that does not exist
1. **Page scope.** The app tells the engine what the owner is looking at (a record kind and id), so the question never needs "which invoice?". Nothing carries this today.
2. **Follow-ups.** "Why?", "and last quarter?", "compare it to August". There is no multi-turn state. `CONVERSATIONAL_BI_ARCHITECTURE.md` leaves the persistence design open; this file proposes one below.
3. **Comparison against the business's own history.** "Your last three vinyl jobs averaged 38%" needs a measure that groups finished jobs by what was sold and returns the average and the jobs behind it. Category is an empty column by design, so group by product (the architecture file's own rule), not category.
4. **Change in a cost over time.** "Floorworld's vinyl is up 6% since August" needs a measure over supplier invoice lines per product. Price history exists; this comparison does not.
5. **Mix and rate by line.** "Skirting made a better rate than the vinyl" needs margin per invoice line, not only per job. The inventory design lists margin per line as planned.
6. **A suggestion rule set.** Suggestions must come from named rules over measures (for example "this job is under your recent average for its product and a cost rose"), never from the model's general opinion.
7. **A voice front door for scoped asks.** The prototype's tap-to-talk, with speech turned into the question and the page scope attached.

## The answer contract (what the engine must return)
One structure, whether the answer is a number or a long analysis, so the app can draw it and the guard can check it:
- **facts:** figures, each with its measure id and the records behind it (the existing `derivedBy` and refs). The explanation guard stays: a number appears in the words only if it is in the result.
- **comparisons:** the business's own earlier figures, each with its records.
- **suggestions:** each names the rule that produced it and the facts it rests on, so tapping one shows its evidence. A suggestion with no evidence is not shown. When there is too little history the answer says so ("only one finished vinyl job so far").
- **offers:** actions the owner may take ("draft a note to the supplier"). An offer opens a normal held proposal; it never acts.
- The words are written by the model over the structure and checked by the guard. The model never computes a figure.

## Rules that do not change
- Facts are derived by code, one derivation each; advice is labelled advice and records nothing.
- A hidden record answers exactly like a missing one. A viewer who may not see stock values gets no margin and is told why, as now.
- Both model routes stay records routes on Cloudflare.
- No invented figures, no invented history. Where the business has too little data, say so.
- Start from real questions and grow the vocabulary from them, not from a speculative list (the architecture file's warning).

## Proposed slices (each proven whole, in order)
1. **Scoped single answer.** Page scope plus tap-to-talk, answering from measures that already exist: margin on this job, owed on this invoice, how this customer is doing. Source rows drill down as in the prototype. No suggestions yet.
2. **Own-history comparison.** Measure 3 (finished jobs by product) and the comparison line, with its records.
3. **Supplier price change and line margin.** Measures 4 and 5.
4. **Suggestions from rules.** Rule set (6), each rule tested against fixed data, suggestions tappable to evidence.
5. **Follow-ups.** Short conversation state (below).
6. **Unprompted.** The same rules feed the morning note, so the orb and the home screen are one intelligence.

## Proposed conversation state (for slice 5)
A short-lived record per member, not business truth: the last question's capability, its parameters, and the page scope, kept for a few minutes and used only to resolve "that", "why" and "compare it to". It is never written to the event log and never trusted as a fact. A follow-up is read into the same kind of structured read as a first question.

## Decided by Pierre (2026-12-13: "Yes go ahead with the scope")
1. **Labour.** The margin can be shown more than one way, and the owner can choose: with labour, or materials only. If no labour has been logged on the job, the answer says in plain words that labour has not been factored into the margin, and does not present the figure as the final margin.
2. **Comparisons** group by product (Claude's call, accepted as "whatever feels natural"). Category stays unpopulated until its own piece of work.
3. **Suggestions** appear only when the orb is asked; the morning note carries the unprompted ones.
4. **Costs a viewer may not see.** The orb answers the parts the viewer may see and says what was left out.

## Decided by Pierre (2026-12-14): predefined text now, full conversation later
5. **Predefined wording is fine for now.** The orb's answers stay engine-written sentences over tapped questions until the structure under them is complete. **The destination is a full conversational AI in the persistent orb**, tied to the BI for the screen the owner is on, and eventually across screens (cross references: an invoice to its customer, to the product, to the supplier, to the month). What this commits the build to, so the later step is wiring and not a rewrite: every answer stays a structure (figures, records, notes, rules, evidence) with the wording written on top; the model will choose which reads to call and word the result, but never compute or add a figure (the explanation guard already enforces that digits must be in the result); suggestions stay rule-based with evidence, and the model may only phrase them; cross-references go through the same page scope and the same reads, so the member's permissions apply to every hop; asking still records nothing, and anything the model offers to do becomes a held proposal. Slice 5 (follow-ups with short conversation state) is the first step toward this and is not started.

## Slice 1: what is built (2026-12-13, first part)
The first scoped question, margin on an invoice's sale. Engine: `reports.margin` read (`marginFor` in `measures.ts`, route `GET /engine/reports/margin?documentId=` or `?jobId=`, MCP description added). It resolves an invoice to the job it is tied to and returns income before VAT, a materials-only view, a with-labour view only when time is logged, `notFactored: ["labour"]` when none is, the job's double-count warnings, and the records behind each figure (documents, stock issued, time entries). A member who may not see stock values gets the income and a `withheld` statement, never a cost figure. An invoice with no job says so. Tests: `tools/engine-measures.test.js` (12 new checks), five `margin:` mutations in `tools/engine-breakage.js`. App: `lib/data/margin_answer.dart` reads the result, `lib/core/orb_answer.dart` holds the answer shape, the orb panel (`features/orb/orb_overlay.dart`) offers the question on an invoice page, draws the views as a choice, lines open to their records, and carries the notes. **Tapped, not spoken:** there is no microphone and no model wording yet, so the answer is the engine's figures drawn directly. Not built in slice 1 yet: the spoken front door, model-worded answers over the structure (with the guard), owed-on-this-invoice and customer questions, suggestions. Proved on staging 2026-12-13 (web-preview run 49153355347, `tools/margin-story.py`): the Dlamini lounge invoice resolves to its job; materials only equals the job's expenses plus stock issued; with no time logged labour is named as not factored in; a held time entry changes nothing until approved; after approval the with-labour figure appears and agrees with the job profit report; asking by job or invoice and asking twice give the same answer; an untied invoice says so. Not yet seen on a phone.

## Slice 2: what is built (2026-12-13)
The comparison with the business's own earlier jobs, grouped by product. Engine: `reports.margin_history` read (`marginHistory` in `measures.ts`, route `GET /engine/reports/margin-history?documentId=` or `?jobId=`, MCP description). For each product issued to the job (stock moves), it lists the OTHER FINISHED jobs that issued the same product, each with its materials-only margin and, when time was logged, its with-labour margin, and an overall figure: total profit over total income of those jobs (not an average of percents). With fewer than two earlier jobs there is no overall figure and a plain sentence says so ("only one other finished job used Vinyl, so this is one comparison, not a pattern"; none: nothing to compare with yet). The with-labour overall needs at least two of them to have logged time. Never compares a job with itself, never counts an open job or another product. A member who may not see stock values gets none of it and is told why. Tests: 13 checks in `tools/engine-measures.test.js`, six `history:` mutations in `tools/engine-breakage.js`. Proved on staging 2026-12-13 (`tools/margin-story.py`, structure checks; the staging business has too little stock history for a real comparison, so the figures are proved by the local tests). Not yet in the app.


## Slice 3: what is built (2026-12-14)
**Margin per invoice line already existed** (`sales.margin`, from the inventory work: revenue, cost of sales and margin per invoice line for lines issued in full), so slice 3 added only the missing measure, supplier price change. Engine: `reports.price_change` read (`priceChange` in `measures.ts`, route `GET /engine/reports/price-change?itemId=&since=`, MCP description). For each product AND supplier (a receipt that came in on a supplier's bill names the supplier; a hand-received one has none and is its own group) it gives the latest unit cost against the one before it, or against the last receipt on or before `since`, with the receipts behind both, the change in rand and in percent (one decimal), and up, down or same. A reversed receipt is ignored. One receipt, or none before `since`, gives no change figure and a sentence saying why. Suppliers are never mixed. A member who may not see stock values gets no prices and is told why. Tests: 14 checks in `tools/engine-measures.test.js`, six `pricechange:` mutations in `tools/engine-breakage.js`, structure checks in the staging story. Not yet in the app. Still to do in the orb: ask `sales.margin` for the lines of the page's invoice, and show history and price change in the answer.

## Slice 4: what is built (2026-12-14)
Suggestions from named rules, asked for and never unprompted. Engine: `reports.margin_suggestions` read (`marginSuggestions` in `measures.ts`, route `GET /engine/reports/margin-suggestions?documentId=` or `?jobId=`, MCP description). It composes the margin (slice 1), the own-history comparison (slice 2) and the supplier price change (slice 3). Rules, each returned with its name and the evidence it rests on (job, earlier jobs, receipts): `below_own_average` (materials-only margin at least 5 points under what earlier finished jobs of the same product made overall), `labour_heavier_than_usual` (with-labour margin at least 5 points under the same for jobs that logged time), `supplier_price_rose` (a supplier's price for a product on this job rose at least 3%, with both receipts), `labour_not_logged` (no hours logged: the margin has no labour in it), and `better_than_usual` (an observation, not advice: at least 5 points over). The words are written in the engine from the figures, so no figure can appear that the result does not hold; no model is involved yet. The thresholds are returned with the answer. A rule that finds nothing says nothing, and when no rule applies the answer says so; a member who may not see stock values gets none and is told why; asking records nothing. Tests: 11 checks in `tools/engine-measures.test.js`, six `suggest:` mutations in `tools/engine-breakage.js`, structure checks in the staging story. Not yet in the app. A rule set this small is a start: more rules come from real questions, not a speculative list.