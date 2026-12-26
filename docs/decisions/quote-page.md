> **Status:** unaudited. **Verified:** 2026-12-26 (against `tools/capability-quote-draft.test.js`; the app side by GitHub only). **Owns:** `worker/src/engine/quote-draft.ts`, `app/lib/features/quoting/quote_maker_page.dart`, `app/lib/features/quoting/margin_wheel.dart`, `app/lib/data/quote_draft.dart`.

# A quote is made on the page it is worked on

Pierre, 2026-12-26: "If however you generate from the create quote on the system, it feels flat even with an uploaded pricelist from azura, edits and costs are only available after generation where the dail lives and even that feels a bit lanky". He played with a prototype ("way better and user friendly") and approved the first piece: "Yes lets do it".

## What is built
"New quotation" opens one page: who it is for, the lines, and a foot that is always in view with the total, what is kept, the margin wheel and one button. A product is found by a few letters of its name, code, brand or supplier. It brings its wastage, whole boxes and what goes with it (the product systems of quote-cost.md, section 8). One approval makes the ordinary `quotation.create`; nothing new is recorded. The old form stands in only for the recorded demo, which has no engine to work things out.

## Where a price comes from
In this order: what the person typed, the margin they set, the price list, the usual margin of the product, the margin of the quote (for what goes with a product: the margin of that product). A product with none of these has no price and the quote cannot be made until it has one: nothing is ever sold at cost by itself. The rule that a usual margin is only a marker still holds on a finished quote; here the person sees the price it gives before choosing the product.

## The cost behind a line
The preferred supplier's listed cost, as before. New: when no supplier was preferred and only ONE lists the product, that list is the cost, here and on a finished quote. With two or more and none preferred it is not guessed.

## Whole boxes
A product with a box, pack or carton is bought in whole ones and charged so; a roll or a sheet may be cut, so it is charged by the measure unless the person says whole rolls. The person can turn either around on the line.

## The wheel
A ruler under a fixed mark, one thumb wide, sideways only. It turns the whole quote, or the line that is open and what follows it. The engine sends the price of every line and every total for each half percent from 0 to 60 with the answer, so turning it is instant and asks nothing, and the app still works out no figure. It took the place of the round dial on a finished quote too.

## Who sees what
Cost, margin, supplier and the wheel need `stock.value`. Somebody without it makes quotes with prices only, and is refused if they ask for a margin, since a margin of nothing is the cost.

## What is half made
Kept on the phone, encrypted, until the quote is made, started over or the person signs out. One at a time. The customer, if new, is recorded only when the quote is approved.

## Not built
Teaching what goes with a product and loading a supplier's list are built: price-list-load.md.
- Swapping a product and keeping both options (the page already holds a list of options, with one in it).
- Sending both options for the customer to choose on the link.
- Suggestions of what often goes with a product; typing the total; a spoken quote landing on this page.
- Prices said with VAT already in them (the approval card can still take them from a sentence).
