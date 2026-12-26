> **Status:** unaudited. **Verified:** 2026-12-26 (against `tools/capability-quote-draft.test.js` and `tools/capability-quote-reopen.test.js`; the app side by GitHub only). **Owns:** `worker/src/engine/quote-draft.ts`, `worker/src/engine/quote-reopen.ts`, `app/lib/features/quoting/making.dart`, `app/lib/data/quote_made.dart`, `app/lib/features/quoting/quote_maker_page.dart`, `app/lib/features/quoting/margin_wheel.dart`, `app/lib/data/quote_draft.dart`.

# A quote is made on the page it is worked on

Pierre, 2026-12-26: "If however you generate from the create quote on the system, it feels flat even with an uploaded pricelist from azura, edits and costs are only available after generation where the dail lives and even that feels a bit lanky". He played with a prototype ("way better and user friendly") and approved the first piece: "Yes lets do it".

## What is built
"New quotation" opens one page: who it is for, the lines, and a foot that is always in view with the total, what is kept, the margin wheel and one button. A product is found by a few letters of its name, code, brand or supplier. It brings its wastage, whole boxes and what goes with it (the product systems of quote-cost.md, section 8). One approval makes the ordinary `quotation.create`; nothing new is recorded. The old form stands in only for the recorded demo, which has no engine to work things out.

## One page for the whole life of a quote
Pierre, 2026-12-26: "the addition of lines the editing, finalizing, next, comparison quote all feels like tap and hope for the best". He played with a second prototype ("much more user friendly", "I like the red button idea") and said "Yes start it" to this step.
- **The red button says what comes next**, one step at a time: add the first line, say how much, give it a price, choose the customer, say if VAT is added, check and approve, send, mark it accepted. After a change to a made quote: check the changes, then send the new one.
- **A new line asks how much.** Nothing goes on at an amount nobody said. The measure of the line above is offered, never taken.
- **Every tap says what it did, with Undo**: a line, a margin, VAT, the customer. While a line is open everything typed on it is one change. Undo stops at an approval: what is approved is changed, not undone.
- **The wheel turns the whole quote** until the person taps "Only ..." for the open line. Opening a line used to change that by itself.
- **VAT is a switch beside the total**, for this quote. It starts from the business's registration. Pierre: "Vat should be optional". A registered business that leaves it off is told on the approval card, and only there, how much of the price SARS still counts as VAT (VAT Act, sections 64 and 65: a vendor's price is taken to have the VAT in it). It stops nothing.
- **The total stands beside Approve** on every card that has one, however long the card.
- **After approval the page stays**, now about the quote on the books: 1 made, 2 approved, 3 sent. "Sent" is only said when the link was handed to WhatsApp or copied; otherwise it says a link was made, or that it was opened.

## Opening a made quote again
From the quotes list a quote opens on this page. `quotes.reopen` gives back what the PERSON said and not only what came of it. For that a quote made here keeps a note beside its lines (`made` in the document's terms): what was asked for, and which line a line goes with. The note is believed only where the engine still works out the very lines the customer was shown; otherwise (corrected on its card, or the product changed since) the line is opened exactly as quoted (`exact`: nothing added for cutting, nothing brought along). The prices are the ones quoted: a supplier's dearer list moves what is kept, never the customer's price. A change is one held `quotation.revise`, whose card says the new total and what it was. Asked for by an old number, the quote as it stands now is opened. Lines with different VAT cannot be changed here; the page says so and shows the quote. An accepted quote is final.

## Where a price comes from
In this order: what the person typed, the margin they set, the price list, the usual margin of the product, the margin of the quote (for what goes with a product: the margin of that product). A product with none of these has no price and the quote cannot be made until it has one: nothing is ever sold at cost by itself. The rule that a usual margin is only a marker still holds on a finished quote; here the person sees the price it gives before choosing the product.

## The cost behind a line
The preferred supplier's listed cost, as before. New: when no supplier was preferred and only ONE lists the product, that list is the cost, here and on a finished quote. With two or more and none preferred it is not guessed.

## Whole boxes
A product with a box, pack or carton is bought in whole ones and charged so; a roll or a sheet may be cut, so it is charged by the measure unless the person says whole rolls. The person can turn either around on the line.

## The wheel
A ruler under a fixed mark, one thumb wide, sideways only. It turns the whole quote, or, when the person says so, the open line and what follows it. The engine sends the price of every line and every total for each half percent from 0 to 60 with the answer, so turning it is instant and asks nothing, and the app still works out no figure. It took the place of the round dial on a finished quote too.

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
- Charging only what was measured while what is bought for cutting comes out of what is kept: asked, not answered.
- The comparison is still the older page, opened by "Compare another product" on a made quote.
- The customer still gets a picture and a link that opens a PDF; a page where they choose is its own step. Photos on a quote likewise.
