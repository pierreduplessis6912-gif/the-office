> **Status:** real. **Verified:** 2026-12-01 (written the day it was agreed; the blocks are a plan, nothing in them is built unless marked). **Owns:** none.

# The blocks (agreed with Pierre 2026-12-01)

**Why.** Building one sentence at a time, each with its own proof, is too small a step to close the gaps in [VISION_LEDGER.md](VISION_LEDGER.md). Work now goes in **blocks**: each is built whole, proven once by a scenario that runs the real business flow end to end, then closed. The AI that works the business (it proposes, a person approves) comes after the blocks, because it is only as good as the records it can read.

| Block | What | Done when | State |
|---|---|---|---|
| 1. Prove what exists | One "business week" story on staging through the real routes: quote, accepted, job, stock, supplier order, goods in, supplier bill, invoice issued, payment approved, bank reconciliation, ledger, year-close; a real-size restore; one business cannot see another's data | The story runs green on staging and the recovery gate has its evidence | Started 2026-12-01: `tools/books-check.py` runs inside the staging story (trial balance, balance sheet, control accounts, aged reports, stock valuation, VAT, suspense, integrity all agree after the stories). Run on staging 2026-12-01 (run 46722350856): all 10 checks ok. Built and run on staging 2026-12-01 (run 46739506879, whole story finished, books check all ok after it): `tools/week-story.py` (credit note, customer payment, supplier bill and payment, bank statement import and match, year close previewed and rejected). Still to add: a second business that cannot see the first, a real-size restore |
| 2. Conversation, built generally | The assistant's menu is generated from the engine's own capability definitions; one generic safety suite runs on every entry (VAT unsaid, an invented id, a negative amount, a missing permission); one real-model run covers it | Adding a capability needs no hand-written sentence handling | Started 2026-12-02: `speech.ts` declares entries as data with one generic runner (all 36 entries declared, no per-capability handler left, all existing interpreter and capture checks unchanged) and `tools/engine-speech-safety.test.js` attacks every entry generically (see `docs/decisions/speech-table.md`). Still to do: one real-model run over the whole catalogue (needs Pierre's word) |
| 3. The inbox | Messages, voice notes, photos, emails and WhatsApp become recorded items matched to a customer or job | An item sent on any channel lands, is matched or asked about, and is findable | Not started |
| 4. The missing business areas | Leads and pipeline, service cases and snags, assets, field-service capacity, built as one pack | One end-to-end scenario passes for the pack | Not started |
| 5. The questions layer | Governed reports and a safe way to ask questions across the data, every figure traceable to its records | A question about the business is answered with the records behind each figure | Not started |
| Then: the AI loop | The Office reviews the business and proposes work for approval, with its reasons and records | Built on blocks 3 and 5 | Not started |

**Order:** 1, 2, 3, 4, 5, then the AI loop. Block 1 first because everything after it stands on proven ground; block 2 early because it removes the per-sentence work.

**Rules that do not change:** never merge to `main`, never touch production, staging only on Pierre's word, nothing is recorded as a business fact without a person's approval unless a decision file says it is a working copy.
