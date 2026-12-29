> **Status:** real. **Verified:** 2026-12-29. **Owns:** worker/src/engine/path-speech.ts, worker/src/engine/said-amount.ts.

# From the yes to the money, by voice

Built, not staged. No real model has read these sentences yet.

## What he asked
Pierre, 2026-12-28: "talking is the niche". On 2026-12-29, 11:54: "Lets get some more tangible work in before staging". The page after a yes already did all of this with taps (`docs/decisions/after-the-yes.md`, `docs/decisions/order-from-quote.md`); it could not be said. No new kind of change was made: these are other ways to ask for the same ones, on the same cards, with the same approval.

## What can be said
- "Ward said yes": the quote is accepted. With two options on it, which one is asked, unless it was said by its number or its name.
- "Ask him for the 80% deposit", "half up front", "a deposit of R5 000", "invoice the balance", "invoice all of it".
- "Ward paid the deposit by EFT": the amount is what that invoice still asks. With an amount in the sentence it is an ordinary payment, as before.
- "Order the material for Ward". Two suppliers for one product, a product with no price, and whether VAT comes on top are asked one after the other.
- "Put Sipho on Ward's job", "give Themba's job to Sipho", "take Themba off it". When he is on another job on those days, the answer says so.
- "Cancel Dube's job". The reason is asked, unless it was said.

## What the model does and what it does not
- The model says which of these steps it is, and may point at a quote or a job. The rest is read from the sentence and the records: which quote, how much, which option, who goes, which supplier, how it was paid, why.
- A quote is found by its number, whose it is, its work, the page that is open, or who was just spoken of. Of two at the same step, it asks. The newest is never taken because it is the newest.
- No percentage said: the deposit the quote itself says, or else the usual one, and the answer says which.
- A question, "might", "tomorrow", "if", "not yet" and "don't" make no card.
- A yes that the customer gave on their own page, or a payment they reported there, is not asked for a second time: it says that it is waiting under Approve.

## The quotes in the briefing
Only for a sentence about one of these steps, and only for somebody who may see quotes: at most 14, first those of the people named, then the newest that are not finished, with how far each one is ("they said yes, the deposit invoiced and not paid"). Never an amount. The whole briefing keeps its limit of 2,000 tokens. It goes to Cloudflare only, as before (`docs/decisions/briefing.md`).

## Not built
Two steps in one sentence ("Ward paid, invoice the rest"): only one is done at a time. Changing how much of a product is ordered, by voice. A date for the invoice other than today. "Should I remember that?" after these cards.

## Pass rule for the real-model run (written before the run)
Staging mode `converse-model-run`, models `path`, `tools/path-voice-model-run.py`, a fresh business. PASS = at least 9 of the 10 plain sentences, at least 8 of the 10 said as people talk, all 12 that must make nothing, no wrong card in any of them, no crash, and the books still agree. Below that it does not go to his phone as finished.

## The real-model run of 2026-12-29 (run 52517532400): failed its rule
Plain sentences 10 of 10, as people talk 9 of 10, but one wrong card: "Don't put Sipho on Ward's job" was held as an assignment. Now a sentence that says not to do one of these steps holds nothing, and any sentence that opens with "don't" or "do not" holds nothing of any kind, unless it answers a question or says "don't forget". "They called it off" is now read as cancelling. The run also counted two right refusals as wrong, because they came as a refusal in words; put right in the script. Not run again yet.

## The second real-model run (run 52534306688, 2026-12-29)
Plain 10 of 10, as people talk 10 of 10, no wrong card and nothing held for any of the 12 that must make nothing. The script marked one of those 12 as failed because the right refusal ("nothing left to invoice") came with the code for not found, which it did not expect; put right. So the rule is met.
