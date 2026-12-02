> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# Leads and the pipeline (2026-12-02, block 4 of docs/BLOCKS.md, first piece)

**Status:** BUILT and tested in CI (`tools/engine-leads.test.js`, 28 checks, five deliberate breakages caught). Not yet run on staging, not yet spoken to (no sentence entry yet), no app screen.

## Why
The funnel in `docs/VISION_LEDGER.md` (item 11) stopped at the quotation: quote to invoice worked, but a person who had only asked had nowhere to live, so first contact was remembered rather than recorded.

## What was decided (architect's call)
1. **A lead is a fact, not a customer.** One `lead.created` event plus one `eng_lead` row (migration 0014). Name, phone, email, source, what they want and a rough value live in the event. A lead has no party record: nobody is added to the customer list for asking.
2. **Stage and status are derived.** Stages are new, contacted, quoted and only move forward (`lead.advanced`). A lead is closed by `lead.won` (naming a customer who really has the customer role) or `lead.lost` (a reason is required). A closed lead changes no more.
3. **A lead is in no figure.** The rough value is a note, not a quotation: it never reaches the books, receivables or stock. The pipeline read (open leads and their rough value by stage) says so.
4. **Winning does not create the customer.** The customer is made the normal way (held, approved); the win then names them, so the link is the person's own statement and the customer's record is never created by a side effect.
5. **The same open name is not made twice** (the same rule as a job); a closed lead's name may be taken up again.
6. **Writes are held** like every other engine write (`lead.create`, `lead.advance`, `lead.win`, `lead.lose`, each needing the job permission, the same people who make jobs). Reading (`leads.find`, `GET /engine/leads`) needs the job-read permission.

## Not in this slice
- Speaking to it ("new lead, Sithole salon, blinds") and asking ("what's in my pipeline"): a `speech.ts` entry for each.
- A lead turning into a quotation in one step, an inbox message creating or matching a lead, stale leads in Needs attention, an app screen.
