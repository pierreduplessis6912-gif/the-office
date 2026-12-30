> **Status:** real. **Verified:** 2026-12-29. **Owns:** worker/src/engine/stock-line.ts, worker/src/engine/stock-order.ts, worker/src/engine/job-material.ts, worker/src/engine/job-ready.ts, worker/src/engine/local-choice.ts, app/lib/features/stock/short_page.dart, worker/src/engine/stock-line-capability.ts, worker/src/engine/stock-line-speech.ts, app/lib/features/stock/now_page.dart, app/lib/features/stock/order_page.dart, app/lib/features/stock/stage_page.dart, app/lib/features/stock/back_page.dart, app/lib/features/stock/item_line.dart, app/lib/features/stock/stock_acts.dart, app/lib/core/ui/stock_track.dart, app/lib/data/stock_line.dart.

# Stock on one line: to order, on the way, here, on the job

Pierre, 2026-12-29, 21:16: "Stock, the ordering of stock, the receiving of stock the issuing of stock, all of it feels disjointed". A clickable mock-up of one line was made first; 21:49: "That looks great and ties everything together".

## What was wrong

Every piece was there and each page knew only its own. "Low" led nowhere; a product did not say what was on the way; an order in the list did not say for whom it was; "A delivery arrived" was far down on an order; goods kept for a job told nobody that the job could start; and a job was loaded one product at a time.

## What there is now

- **Stock opens on "Now"**: the line with how many things stand at each stop, what needs doing with one button each, and every job with where its material stands. The red button names the first thing. Items, Orders and Deliveries stay beside it.
- **What needs doing**, in this order: a job of the next days that lacks something, an order made and not sent, a delivery due or late, what to order, a finished job whose leftovers were not asked about, then other orders on the way.
- **What to order** is one page: what accepted quotes need and what the shelf runs short of, under each supplier. One approval makes **one order for each supplier**, also when it is for several customers and the shelf. Each line keeps whose it is (`forLines` on the order), so what arrives is kept for that customer and the rest is free.
- **It came**: asks whether all of it came or to read the delivery note (`deliveries.md`, section 5), then the delivery card there was already, from Stock, from the stop "On the way", or first on the order's page.
- **Load it** (only when somebody wants to say so before the day, see below): everything kept for the job on one card, amounts to be changed there, taken from wherever it lies.
- **What came back**: every product that went out, starting at none, by whole boxes. It goes back at the cost it went out at and comes off what the job cost. "Nothing came back" is an answer too, so it is asked once.
- **A product's page** shows the same line for that product, for whom and on which order, and "Order more". Taking some out for a job now chooses the job instead of typing its reference.

## The rules

1. Nothing about where a thing stands is stored. It is worked out from the quotes, orders, deliveries, what is kept and what was taken.
2. A quote is to be ordered when its deposit is in. One whose deposit is not in is offered with a switch, off by itself: he orders "once the money reflects", "sometimes" without.
3. Two quotes never claim the same free stock in one order.
4. What arrives for a customer is kept for them up to what their quote needs, also while the rest is still to come. What a whole box holds beyond that is free.
5. Loading never takes what is kept for somebody else. What is tracked by lot or serial number is taken out on its own page, because which one must be said.
6. What came back is not ordered or kept for that quote again.
7. A job long over and never marked done (30 days) is not listed here. Its own page still says what it took.
8. Costs are shown only to whoever may buy; they are also the only ones asked to order.

## By voice

"What must I order?", "Is Ward's vinyl here yet?" (`stock.line`); "The Midland delivery came" (`delivery.arrive`); "Load Adams's job" (`job.load`); "Two boxes came back from Botha", "Nothing came back from Ward's job" (`job.returned`); "Order everything we need" (`stock.order`). An amount is only ever what was said; a box is turned into metres by what the product's box holds, and when that is not known it is asked.

## Found on the way

- What came back from a job was not taken off the job's cost or off what it had used. It is now, on the job's page and in the margins.
- Material kept for a quote before its job was made did not show on the job.

## Not done, not proven

- None of it was tried on a real phone, or with a real voice.
- Saying when a delivery is expected after the order was made: an order made here has no day, so it is "waiting for", never "late".

## Pass rule for the real-model run (written before the run)
Staging mode `converse-model-run`, models `line`, `tools/line-model-run.py`, a fresh business; it judges the sentences of `on-the-map.md` too. PASS = at least 4 of 5 about where somebody is, at least 3 of 4 questions about stock look at the line, at least 5 of 6 things that happened put up exactly the right card, all 6 that must not do so put up nothing wrong, at least 3 of 4 that belong elsewhere go there, no wrong card, no crash, and the books still agree. When it fails the phone app is not built.

## The real-model run (run 52615675998, 2026-12-29)
PASSED: where somebody is 4 of 5, stock 4 of 4, the right card 6 of 6, nothing wrong put up 6 of 6, elsewhere 4 of 4, no wrong card, about 1.6 seconds. The miss: "take me to Mrs Adams" opened her page. Fixed by a rule and proved on that same reading (`tools/engine-on-the-map.test.js`); the model was not asked again.
Staged with the Jobs list, addresses on the map and delivery photos: `live-apk`, run 52620366996, commit `9d43fd0`, 2026-12-29, passed.

## Assumed on the day
Pierre, 2026-12-30, 07:59, on the three questions: suppliers delivering straight to the customer: "mostly no, but there are exceptions"; whether a person says that a job is loaded: "assume on the day with reports whats outstanding or to be sourced local"; whether opened boxes are counted: "no". `job-ready.ts`, `app/lib/features/stock/short_page.dart`.

- **On its first day a job is taken to have its material**: what is kept for it, and what its quotation needs that lies free on the shelf. Nobody is asked. It is worked out and not written, because nothing goes in the books without a person's yes.
- **The books follow with "the work is done"**: that card names the material and how much, and an amount can be put right there. One yes marks the job done and takes the material, on the job's last day. Saying first that something came back books all of it before that. What was loaded by hand is never taken twice.
- **What is missing** is said from two days before (a Friday sees Monday): first in Stock, under what needs attention, and so in the morning's notification. **Get it locally**: not ordered and the job starts by the next working day, or the supplier is late, or gave a day after the job starts. **Still to come**: the rest.
- **Got it** (`job.sourced`) says that somebody has it: it is not missed or ordered again. It records no cost: the slip does, photographed on the job from the same page. The list to fetch can be sent on WhatsApp.
- **Straight to the job**: a delivery on an order for a planned job asks where the driver took it, "Here, to us" unless said otherwise. Straight to the job is received like any other, and on the job at once.
- **Only full boxes come back.** What was opened is not counted as stock and stays in what the job cost.
- What arrives after a job is done is free stock, no longer kept for it.

By voice: "What must I get locally?", "What is missing for tomorrow's jobs?" (`stock.line`), "I got the glue for Ward's job" (`job.sourced`), "The Midland delivery went straight to Ward" (`delivery.arrive`).

Not done, not proven: a stock count on the day of a job finds less than the books say until the job is marked done (load it by hand first, or count another day); a job without a quotation has nothing to compare with, so only what is kept for it is assumed; what is tracked by lot or serial number is still taken out by hand; there is no undo for "Got it". No real model has read these sentences and nothing of it was tried on a real phone.

## Pass rule for the day of the job (written before the run)
The same run (`line`), with six sentences more: what must be got locally, what tomorrow's jobs lack, trims that were got, trims still to get, a question about them, and a delivery that went straight to the customer. PASS = the rule above, and at least 5 of these 6, with no wrong card.

## The second real-model run (run 52698010297, 2026-12-30)
PASSED: where somebody is 4 of 5, stock 4 of 4, the right card 6 of 6, nothing wrong put up 6 of 6, elsewhere 4 of 4, the day of the job 6 of 6, no wrong card, about 1.6 seconds. The one counted as a miss was right: "take me to Mrs Adams" gave her address, and the check looked only at the name of the action. The check is put right. Changed after it, words only: "7 each of Aluminium trim" is now "7 Aluminium trim".

Staged: `live-apk`, run 52698437279, commit `9b17157`, 2026-12-30, passed.

## Chosen by a person
Pierre, 2026-12-30, 10:13, with the page after a yes: "I dont see the source locally button and the whatsapp shopping list". They were only in Stock, and only for jobs of the next two days.

- On the page after a yes, everything that is not here yet has **Get it locally**, ordered or not, however far off the job is. What was chosen is on no order made after that and is not asked to be ordered; an order that already went stays, and the line says so. Tapping again takes it back.
- As soon as one thing is chosen: **Send the shopping list** (WhatsApp), and **Got it** on each once the job is planned.
- Stock lists it too, also for a job of next month; the morning's list only when the job is near.
- It is a plan (`material.local`), recorded at once with who and when; it moves no stock and no money.

Not done: by voice; "Got it" before a job is planned.

## Done asks what became of the material
Pierre, 2026-12-30, 14:53: "I found a bit of a disconnect, work can get done without delivery received, this is a gap, because the whole loading of stock and returning of stock for a job gets bypassed".

He was right, in two ways. A job was marked done while its order was still out: nothing was booked to it, what it lacked left every list, and "Something came back" was refused because nothing had gone out. And a job whose balance was paid counted as done by itself once its days were over, so nobody was ever asked.

- **A job is not marked done while its quotation still needs something nobody has spoken for** (engine refusal `material_open`, so by tap, by voice and through an assistant alike). Each thing is asked: **It came** (the ordinary delivery card, with photos and damage), **Got it elsewhere** (`job.sourced`, the slip carries the cost), or **Not used** (`without` on `job.complete`: said on the card, kept with the event; an order for it stays open and what arrives later is free stock).
- **What came** is booked to the job by the same yes that says the work is done, as before.
- **What came back is asked right after that yes**, not only in Stock.
- **A payment no longer says that the work is done** when the quotation names products and none was ever booked to the job. Work with labour only is as it was.

`job-ready.ts` (`unaccounted`, `checkAccounted`), `jobs.ts` (`materialUnsaid`), `app/lib/features/stock/work_done.dart`.

Known: older jobs that were paid and never marked done come back into the list of open jobs once, if they had material. A job without a quotation has nothing to compare with, so nothing is asked. "The job did without the glue" cannot be said by voice yet. Staged: `live-apk`, run 52784004762, commit `06a1b6e`, 2026-12-30, passed. Not yet tried on a phone.
