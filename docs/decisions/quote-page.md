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

Pierre, 2026-12-27: it "feels very natural and responsive" but "it is very big and in your face". So it folds into what is kept ("Keep 39.0%, R7,741.82"), a button that carries a small picture of the wheel and the word Change, since a bare figure does not say it can be tapped ("how would they now to tap it"). Whole quote: tap that button. One line: tap its "keeps 39.0%", or "Change its margin" when it is open; this replaced the two chips. The wheel is there by itself in two cases: while nothing on the quote has a margin, because then it is needed, and on the first quote on a phone until it is folded away once, after which the button beats twice to show where it went.

## Who sees what
Cost, margin, supplier and the wheel need `stock.value`. Somebody without it makes quotes with prices only, and is refused if they ask for a margin, since a margin of nothing is the cost.

## What is half made
Kept on the phone, encrypted, until the quote is made, started over or the person signs out. One at a time. The customer, if new, is recorded only when the quote is approved.

## Two options on one quote
Pierre, 2026-12-26: "I like the send both options, that is mainly how I win jobs anyway". A quotation's own lines are option 1; a second option stands beside them, whole, in the document's terms (`worker/src/engine/quote-other.ts`): its lines, the products they are, what was measured and its photos. Two at most.
- The quotation counts once, at option 1. One approval makes or changes both, and its card shows both with their totals. A change that does not speak of the second leaves it.
- On the page: "Compare another product" stands under the main product. Each other product is shown with what the whole quote would come to; the two are seen side by side before anything is on the quote. "Offer both" makes two tabs.
- The room is measured once: its size, what is added, what is removed and the typed price of the same work go for both. The margin wheel turns only the option in view.
- An option goes by the first thing on it that the other has not, on the page, the card, the PDF and the customer's page alike.
- Accepting the second makes it the quotation: a revision with its lines, accepted in the same step. The other stays on the document it replaced.

## The customer's page
The link and its message are as they were; for a quotation it now opens a page (`quote-door.ts` for what is on it, `worker/src/quote-page.ts` for how it looks): the options, the photos, a button for each, and the PDF to keep. Invoices still open as the PDF.
- Choosing records the customer's word (`quotation.chosen`) and puts an ordinary acceptance up for approval. Nothing is accepted by itself. One choice a quotation; to change it they talk to the business.
- A quotation that was replaced, accepted, or is past its last day has no button and says why.
- No script, nothing loaded from elsewhere, everything written on it escaped; no cost, no margin, no staff. The signature on the link is checked for a choice as it is for opening.

## Photos on a quote
`worker/src/engine/quote-photos.ts`. A product has one sample photo, set once, that comes along whenever it is quoted; taken off a quote it stays off that quote. Finished work goes on with a caption of the room and the product.
- A photo of somebody's place is only kept when the person says the owner agreed to it being shown. Without that yes it does not leave the phone. This rule was proposed to Pierre twice and not answered; the safe one was built.
- Taking a photo of finished work away takes it off every quote, also ones already sent.
- No model looks at these photos, and no other picture the business keeps can be put on a quote.

## Speaking onto the page
Pierre: "I feel a disconnect between how a quote gets spoken and how it gets generated by hand". A quote said to the orb now opens this page, filled in, and nothing is held until the red button (`worker/src/engine/quote-said.ts`). An app that does not say it has the page still gets the approval card.
- One clear product is tied to the books (its boxes, what goes with it, its cost). Several: the line keeps his words and asks which. None: it stays as he said it. A price that was said is kept.
- On the page, a sentence to the orb changes the quote: add, how much, price, margin, leave out, swap, compare, VAT, who it is for. It is one thing to take back. Anything else is answered as everywhere.
- The model sees only the sentence. Every number must be in it; lines and products are found by the engine.
- A quote that was being made when another is said is not lost: Undo brings it back.

## Charging for what is cut away
Pierre, 2026-12-27: "Charge for the offcuts". The customer pays for what must be bought (44 for 40 measured), also when a price is said.

## Not built
- Suggestions of what often goes with a product; typing the wanted total; signing or paying a deposit on the customer's page; more than two options.
- Not proven: any of it on a real phone, in his own voice, or with the real model on a sentence said on the page.

### Seen on Pierre's phone, first real quote with two options (2026-12-27)
He sent quotation 13, opened it and chose option 2: the loop works on a real phone. Put right from his screenshots:
- The WhatsApp message gave option 1's total as "the total". It now names both options, each with its own total, and asks them to open it and choose.
- WhatsApp made a telephone link of the "761.34" in R16,761.34. Amounts in messages now carry an invisible joiner before the cents (`amount` in `payment-reminder.ts`). Not proven until it is seen on a phone.
- After choosing, the page still said "Choose the one you like". It now says "The two options" and marks "your choice".
- With a photo on only one option, the other card had a large empty space. They now stand one under the other in that case.
