> **Status:** real. **Verified:** 2026-12-28. **Owns:** worker/src/engine/once.ts, worker/src/engine/shelf.ts, tools/heavy/

# A business with years of work in it

## Why, and what was found (2026-12-28)
Pierre, 11:37: "I was playing with the app, and was surprised at how responsive it was but then again its a lightweight version without bulky paths to follow right now". 11:41: "What i would realy like to see especially with the 5 year heavy business is the full stock lists and how the system picks the right product".
A made-up business was recorded through the engine's own contracts: eight supplier lists (958 products), and five years of work (5,478 quotations, 3,284 jobs, their invoices, payments, orders, deliveries and bills: 112,000 events). Times are of one machine, reading cold; a phone adds the network and Cloudflare's machine may be slower.
| | Before, with 1,300 quotations | Now, with 1,300 | Now, with 5,478 |
|---|---|---|---|
| What needs attention (Home asks for it) | 70 s | 0.4 s | about 1.2 s |
| Jobs | 22 s | 0.07 s | 0.3 s |
| Find a name in everything | 23 s | 0.09 s | 0.4 s |
| Supplier orders | 1.7 s | 0.15 s | 0.4 s |
| 1,300 quotations and all their work recorded, the last hundred | 32 s | 13 s | |
The cause was one shape in many places: to say something about one job, all quotations were read, for each job again. It grew with the square of the business, so a small one never showed it.
The answers did not change: 1,368 answers on a business of 200 quotations were compared with the code of the day before, every one the same to the letter.

## Worked out once, until something changes
`worker/src/engine/once.ts`. A business's database lives in one object and every statement goes through `worker/src/storage/do-d1.ts`, which now counts everything that is not a plain read, and the end of every transaction. What was worked out is kept only while that count stands still.
1. No figure is stored. What is kept is thrown away whole at the first write, whoever made it, and when a transaction is undone.
2. Only what follows from the records alone may be kept: never the clock, the person asking, or anything outside the database.
3. What is kept is frozen.
4. A thing looked up by its number is read alone; when a list is being walked, they all come out of one read (`oneOfMany`, `eventsAbout`, `rowsOf`). Both give the same answer.
5. A new read that walks a list uses these. `tools/engine-once.test.js` fails when twice the business is more than about twice the work.
6. No index was added on what is inside an event. It was tried: saving got a few hundredths of a second quicker, and an event whose text was damaged could no longer be written, which would stop a restore.

## Which product somebody means
`worker/src/engine/shelf.ts`. Before: only words as they stand on the list. 16 of the first 52 phrases found nothing ("savannah smoked oak", "80 mil white skirting", "vinyl glue", "install vinyl"). None was ever wrong.
1. Every word said must be on the product: its name, codes, brand, kind or supplier. As it stands, as the trade's other word for it, or one letter away.
2. A word that only sounds like one is asked about, never taken. So is a sentence with one word nobody knows ("callout FEE"), and only when next to nothing is left to choose from.
3. A number is never guessed. 5mm is not the end of 25mm, and a size nobody has finds nothing.
4. Several that fit are asked about, the one with the least unsaid first.
122 phrases in three sets, two of them written after the finder was: 111 right, 8 asked with the right one offered, 3 not found, none wrong. The words were typed as a phone might write them: no real voice was used, and not the step before this, where a model takes the words out of the sentence.

## Making it again
`node tools/heavy/world.js 1825 3 five.db` (about 15 minutes), `node tools/heavy/time.js five.db`, `node tools/heavy/pick.js [later|last] [-v]`. The names are invented. Nothing of it is on staging.

## Not covered
- A real phone and Cloudflare's own machine with that much work in it.
- Real supplier lists: names there are less tidy than these.
- The app drawing very long lists.
- The older system on `main`.
