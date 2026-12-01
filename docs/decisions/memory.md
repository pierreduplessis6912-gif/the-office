> **Status:** unaudited. **Verified:** 2026-11-30 (tests `tools/engine-memory.test.js`, 39 checks, seven deliberate breakages caught). **Owns:** `worker/src/engine/memory.ts`, `tools/engine-memory.test.js`.

# Memory: what the business remembers

**Why.** The vision is "You run your business. The Office remembers it." The engine held the truth of transactions and forgot everything else the owner says (a decision, an idea, a measurement, what a customer asked for). See [VISION_LEDGER.md](../VISION_LEDGER.md): memory, search and relationships were the biggest gap between the vision and the engine. Pierre (2026-11-30): use the legacy system for ideas, but do not be bound to it; build what slots into the engine best.

## What was decided (architect's call, 2026-11-30)
1. **A memory is a recorded fact.** One `memory.noted` event (who said it, in what words, about which record, through which door) plus one row and its search words, all in one transaction. Nothing is edited. A mistake is withdrawn by `memory.voided`; a correction is a new memory that names the one it replaces. The legacy design (plain note lines appended with a read-modify-write) is not carried over: it had no history, no author on a line, no lock.
2. **Remembering is direct, not held.** A note is the owner's own words, not a consequential act; holding every note for approval would make the product visible and slow. It is attributed, withdrawable, and never changes a figure. (Money and documents stay held.)
3. **A memory is about a customer, supplier or document, or about nothing.** Visibility follows the subject: a memory is seen only by someone who may see that record, and a hidden one answers exactly like a missing one. A memory about nothing is its author's and the owner's.
4. **Pay and bank details are the owner's alone** (kept from the legacy rule): a memory that looks like them is marked sensitive and shown only to whoever manages the business.
5. **Recall is plain code, not judgment** (constitution principles 13 to 15). Words are tidied and reduced to a stem when indexed; a question is tidied the same way; a stored synonym list widens a word; every word of a question must be found; nothing matching returns nothing. No model is involved. Meaning-based (vector) search is deliberately left out of this slice: it is the legacy approach, it lags, and it cannot be permission-filtered as cleanly. It can be added later behind the same read.
6. **Two additive tables** (`eng_memory`, `eng_memory_term`, migration 0012), declared as fact tables.

## Increments
| | What | State |
|---|---|---|
| M1 | Remember, withdraw, replace; recall by words; about a record; routes `/engine/memory`; MCP-ready reads (`memory.recall`, `memory.about`) | **Built 2026-11-30, CI-tested** |
| M2 | App: a "Remember" box and a search on the web preview; a Notes block on a customer and a document | Not started |
| M3 | Sentences: "remember that Mokoena wants grey grout", "what did Mokoena say about the grout"; voice and photo captures kept as memories (the photo is the memory, its caption the words) | Sentences built 2026-12-01 (scripted model, CI): `memory.note` keeps THE PERSON'S OWN WORDS (never a model's paraphrase) and only for a sentence that says to remember; `memory.recall` finds by key words, scoped to what the asker may see. Voice and photo captures as memories: not started. Real-model run: not yet |
| M4 | A timeline for a customer or job: notes, photos, quotes, invoices and payments together | Not started |
| M5 | Learning: patterns noticed from memories, proposed to the owner (never silently applied) | Not started |

## Known limits of M1
- Recall finds words, not meaning: "the colour they wanted" will not find "grey grout". That is by design for now.
- The synonym list is a short fixed list for the flooring and blinds trade; it will become the business's own list.
- A memory can be about a customer, supplier or document, not yet a job, item or photo.
- Search scans the index per word; fine for thousands of memories, to be measured before it is trusted at much larger size.
