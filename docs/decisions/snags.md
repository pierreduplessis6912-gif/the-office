> **Status:** unaudited. **Verified:** 2026-12-31 (against `worker/src/engine/snag-needs.ts`, `tools/engine-snag-needs.test.js` and `app/test/snag_card_test.dart`). **Owns:** `worker/src/engine/snag-needs.ts`, `worker/src/engine/snag-speech.ts`, `app/lib/data/snag.dart`, `app/lib/features/stock/snag_page.dart`, `app/lib/features/stock/snag_card.dart`.

# Snags, and what they need

## 1. What Pierre said about snags
- 2026-12-31: "small things shouldnt hold up money, but also we hardly ever leave things to get worse". So work can be done and invoiced with a snag open, and the snag is not forgotten (`jobs-and-scheduling.md`, J3).
- 2026-12-31: "more often than not a snag needs an order of some kind, a trim , a box or whatever". Until then a snag was a note, and an order could be for a quote, an invoice or the shelf, never for a job; what arrived after a job was done was free stock.

## 2. How a snag gets what it needs
- **Noting it asks what it needs:** nothing, products from the list, or a few words for what is not on it. One yes notes the snag and keeps what is free on the shelf.
- **It is kept for the snag, not the job** (the reservation carries "Snag N"), so it never mixes with what the job itself was quoted, and marking the job done does not take it.
- **The rest is ordered** from the page that orders everything else, with the customer on the order ("Snag for Mr Dube"); what arrives on that line is kept for the snag. Or it is **got locally**: it is on the shopping list until somebody taps "Got it". What is not on the list can only be got locally, because no supplier has a price for it.
- **Where it stands** (to order, on the way, here) is worked out, never stored. The card on the job's page has one button, for what comes next: Order it, It came, Choose the day, It is fixed.
- **The day it is fixed** is on the calendar and on Today, also when the job was done long ago.
- **"It is fixed"** takes the material, by the same yes, onto that job at its cost. An amount can be put right on the card; what was not used stays in stock.
- A cancelled job lets go of what was kept.

## 3. When a snag speaks up
Quiet while what it needs is on its way, and while a day is planned. It speaks up when something is still to be ordered or fetched, when the order is late (its day passed, or seven days with no day given), when everything is here and no day was chosen, and when its day has passed. After three days, or when late, it stands above late bills.

## 4. Said by voice
`job.snag_raise` ("Koos has a loose strip at the door, it needs one trim"), `job.snag_change` for the day, `job.snag_close` ("Koos's snag is fixed"). A product is taken only when exactly one fits; two are asked; none keeps the person's words. Only a snag on an open job, or on the last finished one. The rules are tested; NO REAL MODEL has read these sentences yet.

## 5. Not built for snags
A photo on the snag itself (photos go on the job), "reported by the customer", telling the customer it is fixed (`claude/MARKETING.md` in the project), choosing who goes from the app (the engine takes it), and what a customer is charged for when the damage is theirs.

## 6. What he found on the phone (2027-01-01)
- "Once snags are complete it doesnt get logged on the job card, even additional orders, just wondering where it goes?" Nothing was lost, the job's page never said it. Now a snag that was put right stays on the job, with the day, who, what went in, what that cost and what was bought in a shop; every order with something on it for the job is listed with where it stands (its quotation, an invoice of it, or a snag); and what the snags took from stock is a line under Money. Derived (`worker/src/engine/job-card.ts`), nothing new is stored.
- "the order locally button, it appears before you place the order does nothing, then on the confirmation page if you change your mind you cant". It was one chip that hardly showed it was on. Now two choices beside each other, "Order it" and "Get it locally" (`app/lib/core/ui/order_or_local.dart`), where a snag is noted, on its card, on the page before ordering and on the material after a yes. Like the same choice for a quotation it is a plan, so the tap is kept at once, without a card (`POST /engine/jobs/snag-local`).
- On order already: the order is cancelled by its ordinary card when nothing else is on it, and the message to the supplier is ready to send. An order that holds other things is never cancelled for one of them; it is opened.
- "Got it" asks for the slip right after: without it the job looks as if that cost nothing. Not built: typing the amount there instead.
