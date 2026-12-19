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

