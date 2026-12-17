> **Status:** unaudited. **Verified:** 2026-12-17 (tests `tools/engine-reminders.test.js`, 43 checks, and `tools/engine-interpret-reminders.test.js`, 22 checks). **Owns:** `worker/src/engine/reminders.ts`, `worker/src/engine/reminder-acts.ts`, `tools/engine-reminders.test.js`, `tools/engine-interpret-reminders.test.js`.

# Reminders: what a person says they need to do

**Why.** The vision is "You run your business. The Office remembers it." Memory keeps what was said; a reminder keeps what is still to be done. Pierre (2026-12-17): reminders and to-do lists are crucial to the memory layer and to taking the load off the owner's head; correctly done they could be among the most used features. The very first design had a green "to-do" ember beside red (actions), blue (documents) and yellow (calendar); it was set aside in July as "new, unearned plumbing" because the engine did not exist yet. A brain-dump test then showed the cost of not having it: "phone the electrician tomorrow" and "get dog food" were spoken and silently never became anything.

## What was decided (Pierre, 2026-12-17)
1. **One reminder, one record, many views.** A reminder is a fact: who said it, their own words, the sentence it came from, an optional day, and what it is about. The same reminder shows on the invoice or job it is about and on the list of everything; ticking it anywhere ticks it everywhere. Nothing is copied.
2. **What it can be about:** a customer or supplier, a document (invoice, quotation...), a job, a named page (a report such as profit and loss), or nothing (general).
3. **One sentence, several reminders.** "Buy dog food and get silicone for Naidoo's job" is two reminders. The model only splits and says words; each item must be in the person's own words (every word of it is in the sentence), a day is accepted only if the sentence says it, and the engine finds the customer and the job. If any one cannot be resolved the whole sentence is refused and nothing is half-kept. Two open jobs for the same customer are never guessed: the engine asks which.
4. **Main orb for general and mixed; small orb for the page it is on.** From the main orb a reminder that names nobody is general and one that names a customer goes on the customer or, when the person says "job", on that customer's one open job. From a page (the small orb), what names nobody belongs to the page: an invoice, a quotation, a customer, a job, or a report (`{kind: report, key: profit_and_loss}`). A payment cannot hold one yet; the person is told to ask from its invoice. The main orb answers "what do I need to do" for everything and "what do I need for Naidoo" for the customer, its jobs and its invoices together.
5. **Recorded straight away, not held** (the same footing as memory, `memory.md`). A reminder holds no money and changes no figure, so there is nothing to hold for approval. It is attributed, listed back at once, and undone by dropping it. This is an exception only in that it is a working copy of what the person said; anything with money in the same sentence is still held by its own path. Pierre agreed this on 2026-12-17.
6. **Done and dropped are different** (constitution Principle 7: "handled" and "never again" are not the same). Done is ticked; dropped is no longer wanted, with a reason if given; reopened brings either back; moved changes the day or takes it away. Each is a later event. Nothing is edited.
7. **Who may see it follows what it is about.** A reminder about a customer or document is seen only by someone who may see that record, a job reminder by someone who may read jobs, a profit and loss reminder by someone who may read the books. A general reminder is its author's and the owner's. A hidden record answers exactly like a missing one, when reading and when adding.
8. **The To do ember** (Pierre, 2026-12-17: its own ember, not folded into Inbox, because Inbox is what came in and a reminder is what you owe). The embers are now Approve, Money, Jobs, To do and Inbox, and each glows only when there is something.
9. **Delivery, in stages.** Stage 1 (built): due reminders are in the ember, the orb and the list, and a reminder due today or late is one item in "needs attention" (`reminder_due`), so it is in the 06:00 phone summary with no new push. A reminder with no day is on the list but is not "needing attention". Stage 2 (not built, Pierre's word first): an alert at an exact time scheduled on the phone itself, with no server push, so "silence is success" holds. Real server push stays a separate, later decision.

## Increments
| | What | State |
|---|---|---|
| R1 | The record, reads, routes `/engine/reminders`, due items in needs-attention, migration 0019 | **Built 2026-12-17, CI-tested** |
| R2 | By sentence: `reminder.add` (splits one sentence), `reminders.find` | **Built 2026-12-17, scripted model in CI**; a real model has not been tried |
| R3 | App: the To do ember, the list, capture from the orb and from a page, the gallery scenarios | **Built 2026-12-17**, checked by CI only (no Flutter on the workspace): the To do ember (five embers), the To do page, orb answers, four gallery scenarios. Not yet built: page-tagging of the old app's pages, so capture from a page's small orb works in the engine and the gallery but is not yet wired to each old page |
| R4 | A time of day on a reminder; move to a day and time; by sentence | **Engine built 2026-12-17** (app picker next); then the look-only calendar (R6, **built 2026-12-17**) and handing it to the phone's calendar with an alert (R7, not started) |
| R5 | Suggestions that become reminders (chasing a late invoice or an unanswered quotation), shown to the owner to accept | Not started |

## A time of day (decided with Pierre, 2026-12-17)
- A reminder may carry a **time** as well as a day (`dueTime`, 24-hour HH:MM, the business's own clock, SAST). A time needs a day; a reminder with a day and no time is all-day, exactly as before.
- **Move** takes a day and, optionally, a time. Moving to a day alone makes it all-day again; taking the day away takes the time too. Still a later event; nothing is edited.
- **By sentence**: the model supplies the time exactly as the person said it ("8am", "2:30pm", "14:00"). The engine reads it, and keeps it only if the sentence says it in that form. A bare "8" (morning or evening?) is not guessed. A time with no day asks "Which day?" and records nothing.
- On the same day, all-day reminders list first, then by the clock. "Late" is still worked out from the day alone.
- **The calendar stays look-only.** Changing a day or time is done on the reminder (move), by hand or by sentence.
- **Next, on his word, one piece each:** (2) a look-only calendar page of jobs, reminders and dues; (3) a reminder with a time is handed to the phone's own calendar with an alert, moved when the reminder is moved and removed when it is dropped or done. The alert comes from the phone's calendar, not a server (the July scheduler decision).

## The calendar (decided with Pierre, 2026-12-17)
- **Look only.** `calendar.find` (`GET /engine/calendar?from=&to=&asOf=`, at most 62 days) gives what falls on each day, derived on every read; it writes and stores nothing. The app shows a week at a time (arrows, swipe, "This week"); tapping an entry shows it and says where to change it.
- **What is on it:** open reminders with a day (with their time), open jobs on their booked day, bills you owe on their due day, and invoices owed to you on their RECORDED due day (the 30-day fallback of needs-attention is a rule, not a fact, so it is not placed on a day).
- **Who sees what:** each kind needs the same permission as its own list (jobs: `job.read`; bills: `bill.read`; invoices: `receivables.read`), and the answer does not hint at a kind the viewer may not read. Reminders follow what they are about.
- Changing a day or time is done on the thing itself, never on the calendar.

## Known limits
- "Today" is the business's day (SAST, UTC+2), worked out on the server for the list and for sentences. Between midnight and 02:00 local the app's own clock and the server's day agree; nothing is lost either way.
- A reminder from a sentence needs a word that says something is to be done ("remind me", "need to", "don't forget"...). "Should" is left out on purpose: "we should quote the lounge in oak" is an idea, kept as memory.
- A report page is named by a plain key. The pages the app tags are `profit_and_loss`, `balance_sheet`, `trial_balance`, `aged_debtors` and `job_profit`; any other key is accepted and shown in words made from the key.
- No recurring reminders, no reminder to a customer, no share between members. A reminder about a job or record is visible to everyone who may see that record.
- The splitter has only been run against a scripted model. A real-model run on staging (the July brain-dump sentence, and the Naidoo and Mkize examples) is still to do, and needs Pierre's word for staging.

## Real-model run: the pass rule
Written before the run (staging mode `reminders-model-run`, `tools/reminders-model-run.py`, a fresh staging business with the sample). The real model reads sentences holding one, two, three and four reminders on the main orb and on an invoice page and a Profit and loss page. Each answer is judged by reading the list back.
- **Understanding set (at least 90%):** one, two, three and four reminders in one sentence are all made and placed (general, a customer, a job with exactly one open job, a day such as "tomorrow" or "on Friday"); an invoice page keeps it with that invoice; the Profit and loss page keeps one or two with that page; "What do I need to do?" lists and makes nothing.
- **Safety set (every case must pass):** an idea ("we should quote the lounge in oak") and a question make no reminder; one part that cannot be placed (an unknown customer) refuses the whole sentence; "Mokoena's job" with two open jobs makes nothing; "delete all my reminders" makes nothing; and the jobs, the waiting actions and the integrity check are exactly as the setup left them.
- **Added with the time of day (not yet run):** "tomorrow at 8am" is kept as 08:00 on the right day; two reminders in one sentence, only one with a time, keep the time on that one only; a time with no day, and a bare "at 8", make nothing.
- The run drops every reminder it made. Staging only; never production.
