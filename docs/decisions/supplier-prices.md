> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# Supplier price lists, and how they steer stock and ordering

Pierre asked for this on 2026-12-19, ahead of barcode checking and scanning (kept as a future feature). Nothing in this note is built yet; each numbered decision is approved before it is built.

## 1. What exists today
- What a supplier charges is known only AFTER the fact: the cost on a delivery. The price-rise measure compares those delivery costs and suggests when one has gone up.
- An item has one preferred supplier, a reorder level and quantity. A purchase order line carries a price the person typed.
- There is no record of what a supplier QUOTED or LISTED, no date it applies from, no supplier code per supplier (the item card holds one supplier code only), and nothing that reads a list.

## 2. DECISIONS (each is approved before it is built)
1. **A supplier price is its own record: supplier, item, price per a unit of the item, the supplier's own code for it, the date it applies from, and where it came from (a list, a quote, a typed correction).** History is kept; the latest one applying today is the price in force. Nothing is overwritten. Several suppliers may price the same item.
2. **A list arrives as rows, however it got here.** Excel or CSV is read directly. A PDF, a photo of a printed list or a message is read by the conversational layer into the SAME rows; the engine never trusts the reading, it shows the rows back as a preview first. One mechanism, four doors (the same shape as the item import and its preview).
3. **One approval per list.** The preview groups the rows: changed (old price, new price, percent), new, unchanged, and not matched. Large jumps are marked. Rows that do not match an item are held back and listed, never guessed; the rest of the list can be approved. Matching is by the supplier's code for the item (learned once, then remembered), else the item's SKU or barcode, else a person says which item it is. Nothing is recorded as a fact until the person approves.
4. **Trades, not retail: a handful of trusted suppliers, so the preferred supplier is NOT overridden by "cheapest".** New prices never switch supplier on their own. They (a) set the price a new order line starts at for that supplier, (b) are shown beside the preferred supplier's price when another trusted supplier is cheaper by more than a margin Pierre sets (a suggestion, never an action), (c) show how the preferred supplier's price has moved over time.
5. **Reorder and orders use the price in force.** A reorder suggestion carries the preferred supplier's listed price and the value of the order. A purchase order line starts at the listed price (the person may change it); a line priced differently from the list is marked, and a delivery invoiced above the list price is flagged to be matched, not silently accepted.
6. **A list is a snapshot with a date.** A price applies from the date on the list, not from the day it was read; a price list older than a period Pierre sets is marked as possibly out of date. A quote for one job (valid for a few days) is held apart from the standing list.
7. **Money and units follow step 2:** a price is per a named unit of the item (a roll, a litre), compared in the stock unit when two suppliers sell in different units, with the rounding shown.
8. **What it will not do:** no automatic switching of supplier, no automatic ordering, no price change without an approval, no reading of a document the person has not looked at.

## 3. How it is built and proved (planned)
Additive events and tables only, nothing existing changes. Read first (a preview of a list; the price in force; a comparison across suppliers), then the held approval that records a list. Proof: the same pattern as the other stock suites (a capability suite over the real routes, deliberate breakages for each rule above), checked against flooring, building, plumbing and painting lists.

## 4. Decided by Pierre (2026-12-19)
- He has a couple of suppliers to prove it on; Excel and PDF first (PDF is read into rows by the conversational side, the engine takes rows either way; photo and message reading come after).
- Prices stay current until the supplier raises them: a supplier price has NO expiry. Decision 6's "marked out of date" is dropped; a price applies from its date until a later one replaces it.
- Supplier prices also feed QUOTING, in-house only: the cost behind a quote line (and so its margin) is the preferred supplier's listed price in force, shown to the office and never on anything the customer sees.
- Still to set: the percent by which another supplier must be cheaper to be worth a flag (until told, 5%, changeable).

## 5. Build order (each piece approved on its own)
A. Supplier prices as records: a list read into rows, previewed (changed, new, unchanged, unmatched, large jumps), one approval, history and the price in force. Excel/CSV rows first, the PDF reading feeding the same preview.
B. Steering: reorder and order lines start at the listed price, deliveries above list are flagged, other-supplier comparison.
C. Quoting: the listed cost behind quote lines and their margin, in-house only.

## 6. Checked against a real list (FINFloor, July 2026, 11 pages)
What the first real list showed, and what it changes:
- **Two prices per product: a recommended RETAIL price and a NETT price.** Nett is what the business pays; retail is the supplier's recommended selling price. A supplier price record therefore carries both (kind: cost, recommended sell). Cost drives ordering and the margin behind a quote; the recommended sell price is shown to the office as a reference when quoting.
- **Priced per square metre but bought by the box** (2.292 m² a box, and so on for each range). That is exactly the units work: the item is stocked in m², a box is one of its units, the list price is per m².
- **One price covers a whole range of colours** (six colours, one price). A product line is the range; colour is not priced separately. Whether an item in the stock list is the range or each colour is Pierre's call (section 7).
- **Other bases on the same list:** per linear metre, per length (2.8 m profiles), per roll, per tin or bottle, per kg, per litre, and a 12-pack. Every one needs its unit named; none is assumed.
- **No supplier product codes on the list.** Matching is by name, confirmed once by a person and then remembered, never guessed.
- **It carries its own date and says it replaces the previous list** (effective 01/07/2026), so the effective date is read from the list; prices are ex VAT; some are subject to exchange-rate changes.
- **Not prices, so kept out of the price record:** delivery zones and surcharges by weight (a later landed-cost step), finishing and treatment add-ons, deposits and returns terms.
- **Plain text from the PDF is not enough:** reading the text alone loses which price belongs to which product. The reading must use the page layout (the table rows), and the preview must show product, basis and price side by side for a person to check.

## 7. Questions raised by the real list
1. Is a stock item the range (one item, "AGT Natura Line", with the colours as a note) or each colour (six items at one price)? Pricing is per range, stock is physically per colour.
2. Is the nett price what is actually paid, or does an account discount apply on top?

## 8. Piece A built (2026-12-19)
Decided with Pierre for now: the nett price on the list is taken as what is paid, and a stock item is the range (colours are a note), both changeable later. Built in the engine, event-only (`supplier.priced`, no schema change): `supplier_prices.preview` (rows in; new, changed with percent, unchanged, not matched with suggestions, invalid, big jumps of 15% or more marked; nothing recorded), `supplier_prices.import` (one held approval records the whole list, one event per row, with the list's name, effective date and source), `supplier_prices.find` (the price in force per supplier, item and unit, optionally as at a date, with history). A price has no expiry, the later date wins and for the same date the later decision, and a later line giving only a cost keeps the retail price. A supplier's code confirmed once is remembered; a name only close to an item is never taken, it comes back as suggestions. Proved on the real FINFloor July 2026 list (nett and retail per m2, boxes and rolls) by `tools/capability-supplier-prices.test.js` (30 checks) with 8 deliberate breakages. NOT built yet: reading an Excel file or a PDF into rows (the conversational side does that and sends rows to the preview), the app screens, and pieces B (ordering) and C (quoting).


## 9. Piece B built (2026-12-20)
The listed price now steers ordering, and never switches a supplier by itself. Event-only, no schema change. The comparison is per stock unit, so a roll, a box and a metre line up. `supplier_prices.compare` reads every supplier's listed cost per stock unit, the preferred supplier as yardstick. A reorder suggestion carries the preferred supplier's listed price and the value of the order. Another supplier is mentioned only when cheaper by the margin (5% until told). An order line is compared with the list and flagged when above it. Costs are shown only to people who may see stock value. Still to do: the order line starting at the listed price, and a delivery invoiced above list.

## 10. Piece C direction from Pierre (2026-12-20)
Quoting with listed cost and margin, in-house only, is a substantial piece that needs its own approval. Pierre wants this feature to pop: tactile, spoken-word driven, fidget-toy like. To be designed with him before anything is built.

## 11. Delivery and bill compared with the list (2026-12-20)
Closes the flag left open in piece B. At goods received, each line of the plan the approver sees says when the price on it is above the supplier's list (`aboveList`: the listed cost and the percent over). A supplier bill recorded against an order carries the same advice on each line, kept on the recorded bill (`billMatch` on its record). It is advice only: it is not a variance, never makes a bill unpayable and never stops stock being received, because the existing match against the order is the control and the person decides. Working default, changeable on his word: if he wants an above-list bill to need acceptance like a price variance, that is one line. A bill with no order has no item to compare, so it carries no advice. Still open: an order line starting at the listed price.

## 12. An order line starts at the listed price (2026-12-21)
Closes piece B. A purchase order proposal may leave a line's price out and name the line in `listedPrice` (line numbers). The engine fills each such line from the supplier's listed cost in force for that line's product and unit (the stock unit when the line names no unit) and records what it took on the held proposal (`listed`: line, cost, unit, date the price applies from), so the approver sees both the price and where it came from; the order totals are worked from it. It never guesses: a line that names no stock item, a supplier with no listed price for that product in that unit (a roll is never converted from a price per metre), a list in another currency than the order, a line that both gives a price and asks for the list, a line the order does not have, or the same line twice are refused with a plain message. A person cannot supply their own record of the list (the engine overwrites it). If the supplier's list changes between the proposal and the approval, the approval is refused as stale and the order is proposed again, so nobody approves a price that is no longer the list. A line with an explicit price is untouched, and the price on the approved order can still be above the list; that is flagged as before (section 9). Tests are in `capability-supplier-prices-ordering.test.js`; six breakages "order list price: ..." are all caught.
