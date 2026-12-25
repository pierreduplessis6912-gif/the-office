> **Status:** unaudited. **Verified:** 2026-12-23 (against `worker/src/engine/papers.ts` `tools/capability-papers.test.js`, `tools/capability-paper-pages.test.js` and `tools/capability-paper-jobs.test.js`, with written model answers; no real model has read a real paper yet, not staged, not seen on a phone). **Owns:** `worker/src/engine/papers.ts`, `worker/src/engine/paper-read.ts`, `worker/src/engine/paper-capability.ts`, `worker/src/engine/paper-pages.ts`, `worker/src/engine/job-shares.ts`, `worker/src/engine-paper.ts`, `worker/src/paper-pdf.ts`, `app/lib/core/ui/paper_pages.dart`, `app/lib/core/ui/kept_file.dart`, `app/lib/core/ui/message_file_page.dart`, `app/lib/data/papers.dart`, `app/lib/core/ui/paper_button.dart`, `app/lib/core/ui/papers_page.dart`.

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
Approving needs the permissions of the office (record expenses, bills, deliveries, suppliers); a job, or several, also needs job work. Field staff may send one (section 8). A fresh Google sign-in is asked for on approval wherever it is asked for expenses and bills. A photo is shown only to someone who may see the record it belongs to.

## 5. Several pages are one paper
Pierre, 2026-12-23: "multiple pages should be photographed and linked".
1. Up to ten pages (photos or PDFs) are photographed one after the other, a bad one can be taken off, and they are sent together. They are ONE paper: one card, one approval, and all pages stay on the finished record in order.
2. The pages are read together, four pictures at a time, and what they say is put together. The printed total is the last page's. A group that cannot be read is tried page by page, and pages that gave nothing are said on the card.
3. A forgotten page can be added on the card while it waits ("Add a page"). It adds its lines, fills only what is still empty and brings its printed total; what a person corrected stands. On a delivery note, what the page lists counts as arrived.
4. A page of a recorded paper cannot be filed again.

## 6. PDFs
A PDF is read by the words in it. A page without words (a scan) is read by the photograph inside it, up to 12 of them; the first 30 pages are read. Anything not read is said on the card. The phone draws a PDF's pages itself. A scan stored in another way than as a photograph (JPEG) is not read: its card opens with the questions.

## 7. A bill that came by email
A file kept with an inbox message has "File this as a paper". A person has to say so: an email still never makes a card by itself. What the file is goes by its own first bytes, not by what the email calls it. Saying it twice opens the same card. The email door itself is still parked (`email-adapter.md`: not connected, and it keeps attachments up to 1.5 MB); until it is switched on, a bill saved from email onto the phone goes in with "Choose a photo or PDF".

## 8. Field staff send papers to the office
Someone who works with orders, goods or jobs but may not record costs can photograph a paper, from the same buttons, with a note. It waits for the office to approve; the card says who sent it, taken from the sign-in and not from anything typed. The sender is told it was sent and cannot see, change or approve the card.

## 9. One bill over several jobs
Pierre, 2026-12-23: "do the remaining two gaps".
1. "Where it belongs" has "Several jobs, line by line". Each line then says its job, or that it is for no job. Approval waits until every line has said so.
2. Part of a line can be moved to a line of its own (6 of 10 tubs, or part of an amount), so that each part goes to its own job.
3. The card shows what counts on each job, with VAT. Approving records ONE bill or slip and one event (`job.shared`) with each job's part. The parts are the lines' own sums, so they are never more than the whole.
4. A job's money and profit count only its part. The bill and each job name each other. A bill that is voided leaves every job. A shared bill cannot also be tied whole to a job.
5. A bill for an order is not shared: its cost reaches a job when the stock is issued.
6. The shares are fixed at approval. A wrong share is put right by voiding the bill and filing it again.

## 10. A page added after approval
"Add a page" stands under each paper in Everything, Papers. The page is kept as the paper's next page, shown on the record, with who added it in the history. It is the member's own act, not a held action, because it changes no amount: if the page shows lines that were never recorded, the bill itself has to be put right. Ten pages is still the most, and only those who may approve papers can add one.

## 11. Papers not built
Supplier credits, changing a share after approval, and asking the orb to file a paper. The older receipt and bill buttons still work as before.

## 12. Somebody else's business card

Pierre, 2026-12-25: "What happens if I take a picture of someone elses business card? Can we add them as a supplier or a customer from it?" Until then such a photo was only kept as "Something else".

- A business card is one more kind of paper (`what: card`, `worker/src/engine/contact-card.ts`): photographed anywhere a paper is, or with "From a business card" in the People room, which already knows whether customers or suppliers were on the screen. The back can be photographed as a second page.
- One card to check: business, person, phone, email, address, what they are (customer, supplier or both), and whether they are already on the books. What the photo does not say is asked. One approval adds them; no money is touched.
- Somebody already on the books is found by name, or by the same phone or email. Then only what the books do not have is added. A detail the books already hold is never replaced by a photo: the card says so, and it is changed on their own page. "New, add them" is there for when it is somebody else. The same name is never added twice.
- The photo stays with them, on their page and among the papers. A customer or supplier now also has a "person to ask for" (`contactPerson`).
- Not proven until it is tried: a real card read by the real model. Only one phone number is kept; the photo holds the rest.
