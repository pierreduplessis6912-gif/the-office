> **Status:** unaudited. **Verified:** 2026-12-23 (against `worker/src/engine/finder.ts`, `app/lib/live_home.dart` and `tools/engine-finder.test.js`; not staged, not seen on a phone). **Owns:** `app/lib/core/ui/room_page.dart`, `app/lib/core/ui/office_rooms.dart`, `app/lib/core/ui/person_records.dart`, `app/lib/features/people/people_page.dart`, `app/lib/features/jobs/jobs_page.dart`, `app/lib/features/stock/stock_room_page.dart`, `app/lib/features/settings/settings_page.dart`, `worker/src/engine/finder.ts`, `worker/src/engine/finder-capability.ts`, `app/lib/data/finder.dart`, `app/lib/core/ui/found_list.dart`, `app/lib/features/finding/find_page.dart`, `app/lib/features/money/money_page.dart`.

# Finding: if it was recorded, it can be reached

## 1. Why finding
Pierre, 2026-12-23, after approving a paper: "it opens in expenses as expenses #8... that is not somewhere I can navigate to after the fact, and I have a suspicion there are a lot of these unreachable nooks and crannies". He was right. Lists had been built to show what needs doing: a bill left its list when it was paid, an order when it arrived, a lead when it was won or lost; cancelled jobs, voided expenses, payments, credit notes and deliveries had no list; tapping a supplier did nothing; long lists stopped without a word.

## 2. The rule of finding
**If it was recorded, a person can find it in two taps or by searching.** A list may offer "only what is open", but its first view is everything, with its state said on the row. A list that has more says so and brings it.

## 3. What was decided on finding
1. **One read, `records.find`**, over every kind of record: by name, phone, number (#8), the supplier's own number, amount, date, or a word on a line; or one kind after the other, newest first. Every word typed has to fit. "345" is a number or any amount from R345.00 to R345.99.
2. **Find** is one box at the top of Everything. People, stock items and jobs by that name come before their papers.
3. **Money** is a room on Everything: invoices, bills, expenses, payments, credit and debit notes, each a full list with its number, plus the forms that already existed. The totals are the engine's.
4. **No row without a page.** The list asks the same question the record itself asks (`maySeeDocument`), so nobody is shown a row they cannot open.
5. **The standing check** (`tools/engine-finder.test.js`): a kind of document or fact that the engine writes and the finder cannot reach, or that has no page in the app, fails the build. A fact that is only part of another record says which.

6. **A page for everything in the app** (the same test): every page that exists is reached from the live app's own start, or is named as belonging to the earlier app.

## 4. The rooms
Pierre, 2026-12-23: "Leave staging until after all rooms are complete". Everything now holds Find, six rooms and what comes in. One frame for all (`RoomPage`): the way back, the room's lists as chips, and one more chip that brings the finished ones in.

| Room | What is in it |
|---|---|
| People | everyone, customers, suppliers, leads, service cases |
| Quotes | quotations, and every replaced one |
| Jobs | jobs by date, every job, who is off, vehicles and tools |
| Money | invoices, bills, expenses, payments, credit and debit notes, the bank, the books, insights |
| Stock | items (issue, move, edit, write down), counts, orders, deliveries |
| Settings | business and logo, team, memory, words, what can be said, adding a list, daily summary, signing out |
| Beside them | Papers, Inbox, Calendar, What needs attention (with the review) |

1. **A customer's or supplier's page** lists everything recorded with them, by kind, and what is owed either way.
2. **The Money, Jobs and Inbox embers** lead to the whole room, not only what is waiting.
3. **The earlier app** (`EngineLiveHome`) is no longer behind Everything in the live app. Its files stay, because `main.dart`, which production runs, still uses them. Removing them goes with the day `main.dart` is retired.
4. **Found on the way:** the inbox asked for its messages with one parameter each, and the database takes at most 100, so it would have stopped opening after the hundredth message. It now sends one list.

## 5. The first fifty (2026-12-30)
Pierre, 21:56: Home asked "Koos: is the work done?", the quote said "In Jobs and on the calendar", and the Jobs room had no Koos, not even when he typed the name. "Why is that?" The job was filed. Three things hid it.
1. **The app kept the first 50 rows of every list it was sent**, whatever the engine sent, and said nothing. Jobs come oldest first, so with fifty old overdue ones everything newer was thrown away. The work of 2026-12-29 (`after-the-yes.md`, "The list of jobs") repaired the engine's own cut and missed this second one. The cut is gone; how long a list is, is the engine's to say.
2. **The box looked only through the rows on the screen.** `jobs.find` now takes words, and looks through every job, finished and cancelled ones too, before the list is cut. The box asks it.
3. **The Jobs dot left him out**, because the question was already counted under Money and shown on Home. A next step that is about a job (choose the days, material on its way, is the work done?) now counts under Jobs. It is still one line for one job.

What needs attention was cut at 50 over all kinds together, so the later kinds and part of the overdue jobs were never counted. The app now asks for its whole lists: people, quotations, invoices, what needs attention. A sentence is still answered from the first 50, and says when there are more. Still cut, and said so: stock items at 200, jobs, bills, orders and expenses at 100 (Money's own lists bring the rest page by page).

## 6. Not carried over
The earlier app's "keep a voice note as a recording" button. The orb listens and acts on what is said, but the recording itself is not kept from the new home. Not yet decided.

## 7. The name leads to the person (2027-01-01)
"From here there is no way back to Mr Wards info card." Whose page it is stands at the top as a button to their card, with call, WhatsApp and directions beside it for what is on file (`app/lib/core/ui/person_heading.dart`): on the path from quote to paid, on a job and on a quotation that was made. In a list the row keeps its own tap.
