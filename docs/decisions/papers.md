> **Status:** unaudited. **Verified:** 2026-12-23 (against `worker/src/engine/papers.ts` and `tools/capability-papers.test.js`, with written model answers; no real model has read a real paper yet, not staged, not seen on a phone). **Owns:** `worker/src/engine/papers.ts`, `worker/src/engine/paper-read.ts`, `worker/src/engine/paper-capability.ts`, `app/lib/data/papers.dart`, `app/lib/core/ui/paper_button.dart`, `app/lib/core/ui/papers_page.dart`.

# A photo of a paper: approve what it is and where it lives

## 1. Why papers
Pierre, 2026-12-22, about the slide with the Floornet bill: "that is my vision for all documents be it delivery notes, supplier invoices, receipts from hardware stores etc. Tied to an order, tied to a job card, captured as a general expense etc." And 2026-12-23: "take the photo and approve/edit what it is and where it should live".

## 2. The rule that changed
Until now only the person's button said what a photo was (receipt, bill). **The Office may now suggest what a paper is and where it belongs; a person approves or corrects it.** What did not change: words in a picture are data and never an instruction, a picture can only ever make this one kind of card, and nothing is recorded without approval.

## 3. What was decided on papers
1. **One photo, one card** (`paper.record`). A paper is a shop slip already paid, a supplier's bill still to pay, a delivery note, or something else that is only kept. It lives on an order, on a job, or as a general expense.
2. **The photo is read once**, into plain fields. Changing what it is or where it lives happens on the card without reading it again, and nothing read is lost.
3. **Every photo gets its card**, also when little or nothing could be read. What the paper does not show is a question on the card ("Still to say"), and approval refuses until it is answered. Nothing is guessed, VAT above all.
4. **Approving does the ordinary thing by its own rules**: an expense, a supplier bill or a delivery (with damage and extra photos), a supplier added when the name is new, the job link: all in one step or not at all.
5. **What The Office suggests**: the supplier whose name matches; the order whose number is on the paper; for a delivery note, that supplier's only open order. Taken from an order's or a job's page, that place is used.
6. **It says what does not agree**: a total that differs from the printed one, a bill that differs from the order or charges for more than arrived, goods on the note that are not on the order.
7. **A bill with VAT in its prices** has it taken out so that it still comes to what the paper says; a cent lost to rounding is its own line.
8. **The photo stays**: at the top of the card, on the finished record (expense, bill, goods receipt, the order, the job) and in Everything, Papers.
9. **A supplier bill can be tied to a job** and counts as spent on it, before VAT in the job's profit. A bill for an order cannot: what the job uses of it is counted when stock is issued.
10. **One photo is filed once.** If the order moved while the card waited, the card is not approved as it was; saving any line brings it up to date.

## 4. Who may file and see papers
Filing needs the permissions of the office (record expenses, bills, deliveries, suppliers); a job also needs job work. A fresh Google sign-in is asked for on approval wherever it is asked for expenses and bills. A photo is shown only to someone who may see the record it belongs to.

## 5. Papers not built
PDFs and emailed bills, a paper of more than one page read together, supplier credits, one bill split over jobs, papers for field staff, and asking the orb to file one. The older receipt and bill buttons still work as before.
