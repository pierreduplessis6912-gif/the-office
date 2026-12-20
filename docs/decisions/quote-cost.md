> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# Quoting with the listed cost and margin (supplier prices, piece C)

## 1. What exists today
Quotation lines can already name a stock item. Supplier prices (pieces A and B) give each item a listed cost per supplier, compared per stock unit. Margin is already worked out after the fact on invoices and jobs. Nothing yet puts the cost behind a quote line while it is being written.

## 2. Decided by Pierre (2026-12-20)
- The cost behind a quote line is the preferred supplier's listed price in force.
- It is said as margin (the part of the selling price kept), not markup.
- Cost and margin are in-house only: never on anything the customer sees.
- The feel: tactile, spoken-word, fidget-toy like. Built around a dial or slider on the margin (price and rand profit move live as it is dragged) and saying it ("make it 30 percent"), the number springing to the new value.
- Pierre's own words: he wants this feature to pop.

## 3. Proposed build (each piece approved on its own)
C1. Engine, read only, no schema change: for a quote (or draft lines) return, per line, the listed cost in the line's unit, the cost of the line, the profit and the margin percent, the line total, and a price for a wanted margin (so a dial or a spoken percent is one question to the engine). Lines with no listed cost say so and carry no margin. Shown only to people who may see stock value.
C2. The app: the margin dial and the spoken nudge, with the feel designed and shown to Pierre before it is wired.
C3. Later: a usual margin per item or trade that the dial can snap to; the supplier's recommended retail as a reference.

## 4. Open
- What the office does when a line has no listed cost: shows the price alone, marked "no cost listed".
- Whether a usual margin is set per item, per trade, or learned from past quotes (C3).

## 5. Alternative scenarios on a finished quote (Pierre, 2026-12-20)
Once a quote is done (his example: laminate from Azura), the quote is frozen as a snapshot. He then says "do the same but use stick-down vinyl from FINFloor" and a scenario is built from the same job (same measurements, same rooms) with the main product swapped, and the two are shown side by side: lines, cost, price, profit, margin.
- **The system knows what each product needs.** Laminate needs underlay and no adhesive; stick-down vinyl needs adhesive and no underlay. Swapping the main product swaps its companions too; nothing is left over from the first scenario and nothing is missed.
- **Where that knowledge lives:** a product system, recorded once per main product: the companion items it needs and the rule for each (per square metre of the main product with a coverage and wastage allowance, per length for trims, one per job). A product with no recorded companions is flagged "no companions recorded" rather than assumed to need none.
- **The snapshot is the existing quote.** A scenario is a draft variant that is never sent to the customer; accepting one makes it the quote and supersedes the first, through the existing revision path.
- **Same rules as the rest:** cost and margin in-house only; nothing is a recorded fact until a person approves it; the listed supplier cost is used, so the comparison is only as good as the lists behind it.

## 6. Build order, revised
C1. Cost, profit and margin per quote line (section 3).
C2. Product systems: the companion items and rules per main product, taught by saying it and approved once.
C3. Scenarios: the freeze, "do the same but with X", the side-by-side read.
C4. The app: the margin dial, the spoken nudge, the side-by-side that feels like a fidget toy; designed and shown to Pierre before it is wired.
Later: a usual margin the dial can snap to; the supplier's recommended retail as a reference.

## 7. C1 built (2026-12-20)
`quotes.cost` (read only, derived, nothing stored, no schema change; `POST /engine/quotes/cost`; needs `quotation.read` and `stock.value`). Each quote line that names a stock item is costed at the preferred supplier's listed cost in force, in the line's own unit (a roll, a box, a metre), worked exactly and rounded once. It returns per line the cost, profit and margin (part of the price kept); for the quote the totals of the costed lines, with the uncosted part stated separately so the margin is never mistaken for the whole quote. Lines with no item, no preferred supplier, an unknown unit or no listed cost say why and carry no margin. With `marginPercent` (or per line) it also returns the price that keeps that margin, which is what a dial or a spoken "make it 30 percent" will ask for. A cheaper supplier who is not the preferred one never changes the cost.

## 8. C2 design: product systems (decided with Pierre 2026-12-20)
**What it is.** A product system is what one main product needs around it, recorded once per main item: its wastage allowance and its companions, each with a rule. Event-only (`item.system`, the latest per item stands), held for one approval, taught by saying it ("laminate needs underlay, no adhesive"), no schema change.
**Rules for a companion (the first three; more only when a real job needs them):**
- per main unit: a quantity for each unit of the main product (underlay: 1 m2 for every m2 of laminate).
- coverage: one companion unit covers a stated amount of the main product (a tub of adhesive covers 20 m2), so the quantity is main quantity divided by coverage.
- per job: a fixed quantity (a tube of sealant).
Trims and skirting need a perimeter, which is a measurement the quote does not yet carry; for now they are a per job quantity or typed.
**Decided by Pierre:** companion quantities round UP to whole units (you buy whole tubs and rolls), so cost and price use what would actually be bought. Wastage lives on the product (laminate 10%, sheet vinyl 15%), added to the main quantity before companions are worked out.
**Explicit "none".** A product is either "no system recorded" (the office says so and assumes nothing) or has a system, and a system may list no companions on purpose. Laminate has underlay and no adhesive; stick-down vinyl has adhesive and no underlay. Swapping the main product swaps its companions with it, and nothing from the old product is left behind.
**What C2 delivers.** Record a system; read a system; and a read that, given a main item and an area, returns the full list of lines it would take (main with wastage, then each companion rounded up) with each line's listed cost and margin from C1. C3 builds the freeze and the side-by-side on top of exactly that.

## 9. C2 built (2026-12-20)
Event-only `item.system` (the latest per item stands; no schema change). `item.system.set` is held for one approval (perm `stock.manage`); reads `item_systems.find` (`GET /engine/item-systems`) and `item_systems.build` (`POST /engine/item-systems/build`, needs `quotation.read` and `stock.value`). A system is a wastage allowance plus up to 12 companions, each in one of its own units with a rule: per_main, coverage or per_job. The build takes a main item and a quantity (in its own unit or in a pack): the main product plus wastage (whole packs when asked in a pack), then each companion worked from that and rounded up to whole units, each costed at the preferred supplier's listed cost from C1, and with a margin the price that keeps it. A product with no system recorded lists only itself and says nothing is assumed; a system with no companions is recorded on purpose and is different. Re-recording replaces the earlier system entirely. Rules are set in thousandths: a coverage of 15,000 means one roll covers 15 of the main unit.

## 10. C3 design: scenarios and the side-by-side (decided with Pierre 2026-12-20)
**What it is.** From a finished quote, "do the same but use stick-down vinyl from FINFloor" makes a scenario: the same job, one flooring product swapped for another. Up to three options sit side by side: the original and two alternatives.
**The original is the freeze-frame.** The quote is never touched. A scenario keeps only what was asked: the quote it is from, which product is swapped for which (and in which unit), and the date whose supplier lists were used. Everything else is derived, so the numbers are reproducible and nothing is stored twice. Event-only (`quote.scenario`), no schema change.
**What swaps.** The lines of the quote that name the swapped-out product and the companions of its system are removed, and the new product is built from its own system (C2) for the same quantity (the original main line's quantity, in the product's own unit): its wastage, its companions rounded up, each costed at the preferred supplier's list (C1). A product with no system recorded is flagged and only the product itself is listed.
**What carries over (decided):** every other line (labour, travel, skirting) carries over unchanged, same lines and prices in every option.
**How the new option is priced (decided):** at the SAME MARGIN as the part it replaces. The margin of the swapped-out costed lines in the original sets the margin for the new lines, so the options are like for like and the price moves with cost. Lines with no listed cost are shown at no price and flagged. The option carries the tax rate of the line it replaces.
**Each option shows:** its lines, price, cost, profit, margin, and its difference from the original in rand and percent.
**Working copies, recorded at once.** A scenario is a working copy that is never sent to a customer and changes nothing on the books, so by this note it is recorded without a held approval (this is what lets it feel instant). Proposed here for Pierre's word: he may instead want it held like everything else.
**Accepting one is held.** It makes a revision of the quote with the scenario's lines, through the existing quotation revision path, which supersedes the original. Nothing reaches the customer until the quote is sent, as today.
**Build order.** C3a: record a scenario, discard it, and the `compare` read for up to three options. C3b: accept a scenario as a revision. Then C4, the app: the dial, the spoken nudge and the side-by-side, shown to Pierre before it is wired.

## 11. C3a built (2026-12-20)
Scenarios on a finished quote, as section 10 decided. Event-only (`scenario.added`, `scenario.dropped`; no schema change). Adding and dropping are the member's own acts (`POST /engine/quotes/scenarios`, `/drop`): recorded at once, attributed, never held, and they change nothing on the books (as Pierre chose: instant). The side-by-side is the read `quotes.compare` (`POST /engine/quotes/compare`, needs `quotation.read` and `stock.value`): the original and up to two options. For each option the lines of the quote that name the swapped-out product and the companions of its system come off; the new product is built from its own system for the same quantity (the swapped-out product's lines, in its own unit); the new lines are priced at the margin the replaced costed lines kept (a margin below cost is carried as cost; no costed lines to carry means the new lines show cost and no price, and the option says why); every other line carries over unchanged. Each option has its lines, totals (price, cost, profit, margin) and its difference from the original in rand and percent. An option keeps the day whose supplier lists it used (`listsAsOf`), so a price rise dated later does not move it; the original is costed at today's lists. Both products must be measured the same way (square metres for square metres). Not yet: accepting an option as a revision of the quote (C3b), and the quantity when the swapped-out line was already sold with wastage included (it is taken as the amount to cover).

## 12. C3b built (2026-12-20)
`quotation.take_option` (held, perm `quotation.manage`, same approvers as a revision): takes a what-if option as the quotation. At the door it works the option out to its lines and totals (what the approver sees: the lines, their stock links, the totals before and after VAT) and records the version of the quote it is based on. At approval it works the option out again and refuses if the quote changed or the option now works out to different lines (for example a system was re-recorded): the approver only ever approves what was shown. Executing makes the ordinary revision of the quotation (a new document that supersedes the original, through `reviseQuotation`) and records `scenario.taken` (which option made which revision). An option with any line that has no price cannot be taken, and a quote that has been accepted cannot be replaced (the existing revision rule). The option taken no longer shows beside the old quote; the new revision starts with none. Nothing reaches the customer until the quote is sent, as before.


## 13. C4 step 1: the side-by-side screen (2026-12-20)
Pierre saw the feel mock-up (margin dial, spoken change, side-by-side, warm daylight look) and said "I like it", then approved step 1. Built in the app: a Compare button on each quotation opens a screen that reads POST /engine/quotes/compare and shows the original beside one chosen option (up to two options), with price, cost, what it keeps, the difference from the original and the lines. It is marked in-house only. Taking an option is the held proposal `quotation.take_option` the person approves; an option with an unpriced line cannot be taken. The app computes nothing. Not in this step: the margin dial (step 2), the spoken change (step 3), and making an option from the app (today options are made by the engine's scenario routes). Checked by the Dart tests in app/test/quote_compare_test.dart and GitHub's compile check, since this workspace has no Flutter SDK.

## 14. C4a built: the margin on an option (2026-12-20)
Pierre approved this engine piece ("Yes") so the dial and the spoken "make it 30 percent" have something to move. An option remembers its own margin: event `scenario.margin_set` (latest wins), recorded at once, attributed, never held, through `POST /engine/quotes/scenarios/margin` {scenarioId, marginPercent} (a margin from 0 up to, not including, 100, in tenths of a percent). With none set an option keeps the margin it carries from the part it replaces. A preview prices an option at a margin WITHOUT recording it: `POST /engine/quotes/compare` takes `preview: {scenarioId, marginPercent}` for the dial while it is being dragged. A chosen margin also prices an option that had nothing to carry a margin from. Taking an option takes the price at its set margin; if the margin changes after the proposal, approval is refused like any other change to the option. The engine works every price out; the app only shows it. Proved by capability-quote-margin.test.js (26 checks) and 6 breakages.

## 15. C4 step 2: the margin dial and making options from the app (2026-12-20)
Built in the app under lib/features/quoting/ (the app's structure rules keep new screens out of the flat engine/ folder and files under 400 lines). On the compare screen: "Try a different product" makes an option (swap out a product on the quote, pick the replacement from stock; the engine checks the rest), "Put this option away" drops one, and the dial sets the margin of the chosen option. Turning the dial asks the engine for a PREVIEW (nothing recorded) about 160 ms after the last movement and shows the engine's figures; letting go records the margin through the engine (section 14). The percentage shown while turning is the person's own input; every price, cost and profit still comes from the engine. A tick of the phone marks each whole point. Not yet: the spoken "make it 30 percent" (step 3).

## 16. C4 step 3: the spoken margin (2026-12-20)
The compare screen has its own orb (the mic): tap it and say "make it 30 percent", "add five points", "take it down to 25" or "match the quote". The phone's own speech recognition hears it (the existing SpeechInput); lib/data/spoken_margin.dart works out only the margin asked for (an absolute number, a step from where the dial is, or the quoted margin), in half points from 0 to 60. The dial then glides to it and the margin is recorded and priced by the engine exactly as a dial let go. What was heard stays on screen, and words with no margin in them change nothing and say so. Nothing is priced in the app. This closes the quoting feel Pierre asked for (dial, spoken word, side by side); still open: the other what-ifs by voice ("do the same but use ..."), usual margins per product the dial can snap to, and a staging phone build to try it.
