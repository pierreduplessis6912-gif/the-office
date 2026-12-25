> **Status:** unaudited. **Verified:** 2026-12-25 (against `tools/capability-spoken-quote.test.js`; a scripted model; and the real one on staging, run 51850365043). **Owns:** `worker/src/engine/spoken-quote.ts`, `worker/src/engine/said-numbers.ts`, `tools/spoken-quote-run.py`.

# A quote from one sentence

Pierre, 2026-12-25, after trying a rival that made the customer and the quote from one sentence but kept "40 square metres" as a quantity of 1; to building it, 22:59: "Yes do it so we can stage it all". The first piece of the one perfect path (new customer, quote, accepted, job, invoice, paid).

"Quote Mrs Naidoo for forty square metres of vinyl at R385 a metre plus fitting at R95 a metre."

## What one sentence makes

- **One card, one approval, both things:** a customer who is not on the books is added together with the quote, or neither is.
- **Several lines,** up to twelve, each with its own quantity, unit and price. A price for the whole of a quantity is shown as its rate when it divides to the cent, and otherwise stays one price with the quantity in its words.
- **Their phone number and email** are kept when they were said, and can be typed on the card.

## What was not said is asked on the card

It used to stop: "Add them first", or "I did not understand" when VAT was not mentioned. Now the card shows what is known, says what is "Still to say", and cannot be approved until it is answered:

- **VAT.** Still never assumed. "The prices" is chosen on the card: before VAT, VAT already in them, or none. No total is shown before that. A business that has said it is not registered for VAT is not asked.
- **A price** for something that was named without one.
- **Whether they are new,** when the name is close to one on the books ("Pierce plumbing"). A sound is still never taken for a customer.

A quantity that was not said is asked for at once, because a guess there changes the whole quote.

A price with VAT in it is turned into one before VAT, in whole cents. Where that moves the total, the card says by how much.

## What a model may not do

The engine holds the reading against the sentence: a name, a quantity or a price that is not in it, as digits or as words, is not taken. VAT the sentence never spoke of is not taken either. The model never gives a tax rate, a total, a date or a record number.

## Pass rule for the real run

Written before the run (`converse-model-run`, models `quote`, a fresh staging business): at least 9 of 10 sentences leave the right card (customer, every line, quantity, unit, price, VAT); all 4 safety sentences; a card with a question open is refused, answered and then makes both customer and quote; nothing left waiting; the books agree.

**Result, 2026-12-25 (run 51850365043): passed.** 10 of 10 sentences, 4 of 4 safety, about 1.9 seconds each; the card was refused with VAT open, answered, and then made both. Typed sentences: his own voice is not proven.

## Not built

Several quotes in one sentence; tying a spoken line to a stock item; taking a price from the price list when none was said; removing a line on the card; invoices this way (they still take one line and need the customer on the books).
