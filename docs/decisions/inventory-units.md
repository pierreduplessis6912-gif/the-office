> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

> **Status:** design (2026-12-19), written before any build, on Pierre's "lets move on" after the standards map. **Verified:** unit codes confirmed against published UN/ECE Recommendation 20 code lists (metre MTR, square metre MTK, cubic metre MTQ, litre LTR, kilogram KGM, one C62, piece H87, hour HUR, tonne TNE, millilitre MLT, gram GRM). **Owns:** how an item's unit of measure, its alternative units and conversions work. `inventory-standards.md` owns which standard governs it and the order; `inventory.md` owns the ledger invariants this must not break.

# Units of measure and conversions

## 1. What exists today
An item has one free-text `unit` ("sheet", "m", "box") and optional named packs (`{name, unitsMilli, barcode}`: how many of the item's unit a pack holds). All quantities are whole thousandths of that one unit; the ledger, reservations, counts and valuation all use it. Nothing says what "m" means, and a roll bought by length cannot be sold by area.

## 2. DECISIONS (design; each is approved before it is built)
1. **One stock unit per item, never changed.** The ledger keeps storing thousandths of the item's stock unit. A conversion happens once, at the edge, and nothing inside the engine ever sees another unit. This is what keeps every existing invariant, test and report valid.
2. **A standard code on the stock unit.** `unitCode` holds a UN/ECE Recommendation 20 code (MTR, MTK, LTR, KGM, C62 and so on). The existing free-text `unit` stays as the label the owner reads. An item without a code behaves exactly as today.
3. **Alternative units are listed on the item card** (additive; the card is already optional JSON): each has a Recommendation 20 code, a name the owner reads, and a **factor**: how many stock units one of it holds, written in millionths so a roll width such as 3.66 m is exact. Packs become a special case of the same list.
4. **Conversion may cross kinds, per item.** A factor is the item's own fact, so it can link length to area (roll width), volume to mass (a cubic metre of sand weighs so many tonnes) or a container to its contents (a 20 L tin). The engine does not know physics; it multiplies by the factor the owner set.
5. **Money is carried as total value, never per-unit rounding.** A receipt in tins gives a total value for the tins; the engine stores the quantity in stock units and the same total value, so a conversion can never move a cent. Cost per stock unit stays a derived figure.
6. **Inexact conversions are rounded half up to the thousandth and the rounding is recorded (changed by Pierre, 2026-12-19; the first design refused them).** Every conversion records what was entered, the unit, its size and `roundingMicro`: entered quantity times factor, less the converted thousandths times a million. So the exact figure can always be rebuilt from the record, and nothing is silently adjusted. A quantity that would round to less than one thousandth of the stock unit is still refused, because it would be recorded as nothing. Costs convert the same way (`costRoundingMicro`), and the total value of a movement is never changed by the unit.
7. **Where it is accepted.** Receive, issue, adjust, count lines, reservations and transfers may name a unit (`unitCode`) and a quantity in it; the engine converts and records both what was entered and what it became on the event, so a line reads back as the owner said it ("10 rolls" and the 366.0 m² they are). Piece 2 does the same for purchase-order and invoice lines and the price list. Reads always report the stock unit, plus the alternative units on the item card for display.
8. **Offcuts are not a units problem.** A per-roll remaining balance and offcut pieces need to know which roll a piece came from; that is lot identity (step 5 of the order). Until then an owner who wants offcuts keeps them as their own item. The standards-map order is corrected accordingly: step 2 is units and conversions; offcuts arrive with lots.
9. **Coverage rates are not conversions.** "One litre covers 10 m²" is an estimating figure for quotes, not a stock conversion, and stays out of stock.

## 3. Checked against other trades (Pierre: building, plumbing, painting)
| Trade | Case | Handled by |
|---|---|---|
| Flooring | roll bought by length, sold by area (width 3.66 m) | stock unit MTK; alternative unit MTR factor 3.66 |
| Building | sand bought by the tonne, sold by the cubic metre; bricks by the pallet | per-item cross-kind factor; pack of 500 |
| Plumbing | pipe bought in 6 m lengths, cut and sold by the metre; fittings each | stock unit MTR; alternative unit "6 m length" factor 6; fittings C62 |
| Painting | paint in 5 L and 20 L tins, used by the litre | stock unit LTR; alternative units 5 and 20 |
| Blinds | fabric by the metre of a given width; chain, brackets each | as flooring; kits (step 4) later |
Not covered, on purpose: colour batches and offcut origin (lots, step 5) and coverage rates (quotes).

## 4. How it is built and proved
1. This note approved by Pierre.
2. Pure conversion functions first (exactness, refusal of inexact, cross-kind factors, total value preserved), then the stock capabilities that accept a unit, with a deliberate breakage for every rule above.
3. The standard code list is a small table of the codes the engine accepts, each taken from the published list, never typed from memory; a code outside it is refused with the list.
4. Additive only: fields on the item card and on the event; no existing row changes; an item without units behaves exactly as today.
5. App: the Stock room shows the unit codes; entering stock in another unit comes with the receiving piece.
6. Staging proof run on a real business before it is called done.

## 5. Decided by Pierre (2026-12-19)
"Rounding is fine but must be traceable, offcuts can wait for lots. Build it." So: decision 6 is rounding with a recorded trace; decision 8 stands (offcuts wait for lots, step 5); build step 2. Purchase order lines, invoice lines and the price list in other units are a second piece that needs his separate approval.

## 6. Step 2 built
The engine accepts `inUnit` (a unit's name or its code) on receive, issue, transfer, adjust, reserve and on each count line. At the door the request is converted to the item's stock unit and the engine's record (`entered`) is put beside it; at approval the record is recomputed against the item as it is then, so a unit resized in between makes the approval stale and a hand-made record is refused. The record is stored on the event and shown on each ledger row. Items carry `unitCode` (a published Recommendation 20 code) and up to 8 other `units`. Proved by `tools/capability-stock-units.test.js` (42 checks) with 7 deliberate breakages, over flooring, painting and plumbing cases.

## 7. Part two built: orders, invoices and the price list
A purchase order line or an invoice line may be in any unit the item has, not only its stock unit; a unit the item does not have is still refused, naming the item's units. Delivery into stock: the money is the line's own (quantity times price in its unit); the stock quantity is converted once and the rounding recorded; how much of a receipt line is stocked is counted in the line's unit, so nothing is converted back and forth. Stock on order is shown in the stock unit. Issue against an invoice line in rolls must be made in rolls (otherwise the line could not be counted exactly); issued, fulfilment, margin and reversals count in the line's unit, and shortage is judged in the stock unit. Putting a roll line into stock as a plain stock receipt is refused (use the delivery, which converts). The price list keeps one price per item, per stock unit; the price per other unit is derived each time it is asked for (with its rounding), never stored. Proved by `tools/capability-stock-units-purchasing.test.js` (20 checks) and `tools/capability-stock-units-sales.test.js` (19 checks) with 8 more deliberate breakages. Not covered: quotations (they keep no link to stock), and the supplier price-rise measure, which compares costs per stock unit.

## 8. Scanning a code (2026-12-21)
`items.find` takes a `barcode`: the code is matched whole (never in part, spaces round it ignored, case ignored) against the item's own barcode and each pack's. A hit says what was scanned (`scanned`: the item itself, or a named pack with how many of the item's unit it holds, so a scanned box is "the Box, 2.6 of the unit"). A code is unique across items already (section 6), so a scan never finds two. This is the engine side only: the camera or scanner door in the app comes with the scanner decision, and a code with no match is simply an empty answer, never a guess. Tests: `engine-item-card.test.js` (7 checks), three breakages "scan: ..." all caught.

## 9. The usual margin of a product (2026-12-21)
An item card may carry `usualMarginPercent`: what the owner normally makes on the product, a margin from 0 up to, not including, 100, in tenths of a percent (null clears it). It is a note, not a price: nothing is ever priced by it. `quotes.compare` hands it back on each option, from the product swapped in, beside the margin the option is priced at, and the dial shows it as a second marker with a "try your usual" button that only previews (what-if, then apply, as before).

## 10. Landed cost (2026-12-21)
Decided with Pierre: the average cost the books use stays; freight, duty and the like that came with goods are added into it when the goods are put into stock. No FIFO layers. `stock.receive` takes `landedMinor` (whole cents, more than 0) and `landedKind` (freight, duty, clearing, insurance, other), both or neither. The stock value is goods plus landed, so the average cost rises; the unit cost stamped stays the supplier's price and the event keeps the landed part and its kind, so it is traceable. The ledger debits inventory the whole value and credits goods received not invoiced the goods part and suspense the landed part, because the freight has no bill behind it yet; suspense lists it until it is journalled. A reversal takes the whole value back out. Not yet: landed cost on a whole delivery into stock, and spreading one freight bill across several lines (next).

## 11. Kits (2026-12-21)
Decided with Pierre: a kit is a stock item made of components. The item card carries `components` (`[{itemId, quantityMilli}]`, up to 20; an empty list on a revision makes it ordinary again). The parts must exist, be active and be ordinary items: a kit cannot be made of itself or of another kit, a part is listed once, and an item already used as a part cannot become a kit. Issuing a kit (against a job, in its own unit) issues every part as an ordinary issue of its own, quantity times what one kit takes, at that part's average cost, all in one transaction; if any part is short nothing is issued. The kit never holds stock itself, and each part's event names the kit it was for. Issuing a kit against an invoice line, a reservation or in another unit is refused for now. On a quote the kit costs the sum of its parts, each at its preferred supplier's listed cost (a part with no listed cost means the kit has none), and the quote line is priced from that like any other. Not yet: receiving a kit, a fixed quote-time price that differs from cost plus margin, and the app.

