> **Status:** unaudited. **Verified:** 2026-12-23 (against `worker/src/engine/finder.ts` and `tools/engine-finder.test.js`; not staged, not seen on a phone). **Owns:** `worker/src/engine/finder.ts`, `worker/src/engine/finder-capability.ts`, `app/lib/data/finder.dart`, `app/lib/core/ui/found_list.dart`, `app/lib/features/finding/find_page.dart`, `app/lib/features/money/money_page.dart`.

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

## 4. Still to do on finding
The People room (a customer's or supplier's page still shows only invoices and payments, not bills and orders), orders and jobs as rooms of their own, inbox messages in Find, and retiring the older lists once every room has moved.
