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
