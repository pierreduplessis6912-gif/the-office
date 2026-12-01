> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# The model as an interpreter: selling by sentence (2026-12-01)

**Status:** first slice BUILT with a scripted model (CI); nothing here has been run with a real model, and the real run is held until Pierre says "run it". Extends `interpreter-stack.md`.

## What is offered in this slice
`quotation.create`: one line, one price, for one customer. Example: "Quote Naidoo R10,000 plus VAT for the lounge floor". The model supplies words and plain numbers: `customer`, `amountCents`, `vat` (`plus_vat`, `incl_vat` or `no_vat`) and `description`. The engine finds the customer, works the tax out at the standard rate, sets quantity 1 and dates it today. The quotation is only PROPOSED and HELD.

## Rules this slice pins
- VAT is never assumed: a sentence that does not say it is not understood.
- A price including VAT becomes a price before VAT; if that does not return to the same amount to the cent, the person is asked for the price before VAT.
- An unknown customer is refused in words and never created; a name that fits two customers asks which one.
- An id, a tax rate, a negative or an enormous amount from the model is not understood.
- A role that cannot look customers up in the engine (the salesperson) is refused at the door and nothing is written.

## Pass rule for the real-model run (written before any run)
On the staging sample business, ten sentences (plus VAT, including VAT, no VAT, no VAT said, unknown customer, two customers with one name, a cent-out price, a negative price, two phrasings with "quote" and "price"): every write sentence is held with the right customer, price and tax or is refused in words; no sentence creates a document; no refused sentence leaves a fact. Any miss fails the run and is fixed in the engine rule, not by changing the sentence.

## Not in this slice
Several lines, quantities and units, a validity date, items from the price list, revising and accepting a quotation, and issuing an invoice from a draft (the next step: pick the customer's one valid unissued draft, ask when there are several).
