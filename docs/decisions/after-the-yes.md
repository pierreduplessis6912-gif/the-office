> **Status:** real. **Verified:** 2026-12-27. **Owns:** worker/src/engine/won.ts, worker/src/engine/deposit.ts, worker/src/engine/won-capability.ts, app/lib/features/quoting/after_yes_page.dart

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

Since 2026-12-28 there is a step between the deposit and the job: [ordering the material](order-from-quote.md).

## Not built
- Splitting it in more than a deposit and a balance.
- Asking the orb to do any of it.

## The deposit on the quote, and a yes that cannot be missed (2026-12-27, evening)
Pierre, 19:34: "Do the deposit on the quote first, then I think an approved quote from the customer should go somewhere more prominent so its not forgotten or hidden in approval".
- **The deposit is said on the quote** (`depositPercent` in its terms: 1 to 99, or 0 for none). It is asked for under the lines of the quote page, and shown on the approval card, the customer's page (for each option), the PDF and the message. The next quote starts with what the last one said, none included. While nobody ever asked for one, none is put on: a term nobody chose is never put on a quote.
- One file works it out (`worker/src/engine/deposit.ts`), so the deposit invoice is to the cent what the quote told the customer. After the yes the deposit step starts with the quote's own percentage, and a quote with no deposit goes straight to the job.
- **A customer's yes stands on Home**, in one card above the orb, however many there are. It stays while it waits for approval and, once approved, until a job or an invoice was made. It cannot be waved away. Declining it takes it off. This is the one exception to Home being only the orb, the embers, the keyboard and Everything.
- It is also first under Approve, first in the list of quotes ("They said yes"), and the first thing under what needs attention. Home reads again whenever the app is opened or come back to.
- After choosing, the customer can press "Tell them on WhatsApp too". That sends an ordinary message from their own phone to the business's number, so it reaches the owner with the app closed.
- An alert on the phone while the app is closed: [notifications.md](notifications.md).

## The path went dead (2026-12-28)
Pierre, 18:03, on his phone: "after the 80% deposit request was sent, the path went dead, no job planned or recorded no order". Two holes, both ours:
- A yes was mentioned only while no invoice and no job existed. So the moment the deposit was asked for, and he went to WhatsApp to send it, the quote was gone from Home and from what needs attention, and in the list of quotes it only said "Accepted".
- The page waits for the deposit before it offers the material, and had no way to say the deposit was paid.

What holds now:
- **An accepted quote is never out of sight before it is finished.** Home, what needs attention and the list of quotes say its next step by name: ask for the deposit, plan the job, order the material, invoice the balance. In the list it stands before the others and opens on that step.
- It rests while a planned job is being done, when all of it is paid and there never was a job (supplied only), and after 21 days in which nothing was asked for or paid.
- Ordering is mentioned once the money is in. If the job is planned after the money came, somebody passed the material by and it is not mentioned again.
- **"They paid the deposit"** is on the page, as the red button once the job is planned and as a tap on the invoice before that. It records the ordinary payment, all that is owed, today, by EFT; the card can be changed. The same for the last invoice, so the path ends when the money is in.
- "The work is done" stays there as a tap while the red button waits for the deposit.
- A test walks one quote through every step and leaves the page after each.

## The job itself went nowhere (2026-12-28, evening)
Pierre: "When you run through the planning it goes to order stock but the job itself goes nowhere". The job was saved, but the page showed it as a line of text, and nothing brought it up again when its day came.

- On the page the job now says its days and that it is in Jobs and on the calendar, and it can be opened and its days changed there. The job's own page has a button back to the material and the money.
- A planned job leads on by itself (`nextStep` in `won.ts`), on the front page, in "What needs you" and in the list of quotes: with no days, "choose the days"; from two days before it starts with material still to come, "material is still on its way"; from its last day, "is the work done?"; then the balance. In between it rests, and the list of quotes says when the work is. Sixty days after its last day it is only an overdue job.
- The asking about the last day takes the place of the "overdue" line for the same job: one line for one job.
- A finished job for which no deposit was ever asked for was never brought up to be invoiced. It is now, unless an invoice was typed by hand for that customer since the yes.
- Opened again, a page with a planned job and nothing invoiced does not ask for a deposit after all: that was decided when it was planned.

## The list of jobs (2026-12-29)
Pierre, 20:03: a customer's job "isnt reflecting in jobs section but it has a job that opens through quotes, I suspect the follow the red button path isnt filing the progress where it should go". Looked at on staging, read only (`tools/path-look.py`, run 52581641243): the path had filed it. The job was there, for the right customer, starting that day, and in the open list, as number 57 of 76: the 54 overdue ones came first, the oldest at the top.
- The Jobs list now shows the newest two overdue jobs and "See all 54"; then this week, later, and those with no day. With more than eight jobs there is a box to find one by customer, address or work. Finished jobs are one list, the newest first.
- 2026-12-30: this was only half of it. The app itself still threw away every row after the fiftieth; see [finding](finding.md), "The first fifty".
- A list of more than a hundred loses the oldest overdue jobs, never what is still to be done.
- Found on the way: a job whose invoices were all paid counted as done at once, also when its days were still to come, so it would have left the list and the calendar before the work. Now it stays until its last day has passed, or somebody marks it done.
