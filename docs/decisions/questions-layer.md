> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# The questions layer: "how is this customer doing?" (2026-12-02, block 5 of docs/BLOCKS.md, first piece)

**Status:** BUILT and tested in CI (`tools/engine-overview.test.js`, 18 checks, six deliberate breakages caught; best customers, 14 checks, five). Not yet run on staging, not yet put to the real model, no app screen.

## Why
Every area already answered its own question and named its records (`derivedBy`, record references). What the ledger (item 27) said was missing is the question that crosses areas: "how's Dube doing?" meant six reads and the owner doing the joining in their head.

## What was decided (architect's call)
1. **One read, no new facts.** `party.overview` (`GET /engine/overview`) takes a record number or an exact name (never a guess; a name two people share is refused as ambiguous) and returns, for that one customer or supplier: what is owed, open quotations, jobs, open cases, the lead they came from, and their latest messages. Nothing is stored; each section is the same derivation its own read uses.
2. **Every figure names its records.** A money or quotation total carries `from`: the records it was added up from. The test opens each one (`records.get`, `invoices.find`, `quotations.find`) and checks they add up to the figure and agree with `receivables.query`. A list says which read gives the rest (`readWith`).
3. **A section appears only if the viewer may read that area.** Money needs receivables-read, quotations need quotation-read, jobs, cases and leads need job-read; messages follow the inbox's own visibility. An area the viewer may not read is absent, not mentioned or hinted at, so the answer for a salesperson without money access has no money and no trace of it.
4. **No judgement.** It does not score, rank or say a customer is "good" or "at risk": it states what is recorded. "Overdue" is only a recorded due date before today. Turning this into words is the interpreter's job and uses these figures.
5. **It can be asked in a sentence** ("how is Dube doing?", "tell me about Mokoena").

## Second piece: best customers (same day)
`reports.customer_sales` (`GET /engine/reports/customer-sales`, measure `customer_sales` in `measures.ts`, listed by `measures.list`, `tools/engine-customer-sales.test.js`, 14 checks, five breakages caught). What each customer was invoiced in a period (default this year so far), VAT included, invoices still in force and issued in the period only, biggest first; beside it paid and owing, share of the total, and the invoices behind each row (each opens with `records.get`). Credit notes are not taken off; a quotation is not a sale. Needs the money permission. Top debtors already exist as `reports.aged_receivables`, and the month by month view as `reports.monthly`, so no new report was made for them.

## Not in this piece
- Cited prose answers to free questions (the AI loop's job), supplier-specific sections (what we owe them), an app screen.
