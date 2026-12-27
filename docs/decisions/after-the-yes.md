> **Status:** real. **Verified:** 2026-12-27. **Owns:** worker/src/engine/won.ts, worker/src/engine/won-capability.ts, app/lib/features/quoting/after_yes_page.dart

# After the yes: the deposit, the job and the balance

## What was wrong and what he decided (2026-12-27)
Pierre, 18:51: "What happens after approval". Nothing did: the quote became final and the red button said "Back to your quotes". The job and the invoice had to be made by hand from words the quote already held. Of the deposit he said: "Yeah I normally take 80% deposit upfront, this should be editable".

## What there is now
- An accepted quote leads to one page with three steps: the deposit, the job, the balance. The red button says the next one, and every step is approved on the spot. Any step can be left out. It opens by itself after an acceptance on the quote page, and from "What comes next" on the record of an accepted quotation.
- **The deposit** starts at 80%, or at the percentage asked for last. It is changed by fives, typed, or given as an amount in rand. "No deposit" and "Invoice all of it now" are there too. It is due on the day it is made.
- **The job** is filled in from the quote (what, where) and asks when and who. The quote and its invoices are tied to it in the same step (`job.create` with `quotationId`).
- **The balance** is offered once the job is marked done, and can be invoiced earlier.
- Money and Jobs mention a yes with nothing done about it (for 21 days) and finished work with a balance still to be invoiced.

## The rules
1. An invoice for part of a quotation has one line for each VAT rate and says "Deposit of 80% on quotation #13: Stick-down vinyl", with the number the customer knows. Taking the second of two options makes a new version in the same step, and they never saw that number. Its PDF lists the work and what the whole came to.
2. The deposit and the balance come to the quotation to the cent. VAT is rounded on each line, so a percentage may move by a few cents. An amount a person names is kept exactly where a whole cent gives it, and the balance then may carry a "Rounding" line of one cent.
3. How far it is, is derived from the invoices that name the quotation and never stored. A credited invoice no longer counts, so it can be made again. Nothing is invoiced twice or past the whole.
4. A deposit is not work done. A job whose only invoices were made before the work is not shown as done because they are paid; somebody marks it done.
5. Sales by product still know what was sold: an invoice for part of a quotation keeps what of each product it stands for. The cost of those goods is not matched to it, so the margin by product leaves them out and says so. The job's own margin has them.
6. Nothing is sent to the customer by itself. The message for the deposit thanks them for what they chose.

## Not built
- Ordering the material from the quote (what it needs, less what is in stock).
- Showing the deposit on the quote itself, before they say yes.
- Splitting it in more than a deposit and a balance.
- Asking the orb to do any of it.
