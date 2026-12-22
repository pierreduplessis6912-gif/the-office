> **Status:** unaudited. **Verified:** 2026-12-22 (against `worker/src/engine/held-card.ts` and `tools/capability-held-cards.test.js`; sections 1 to 6 staged and used by Pierre on his phone 2026-12-22; section 7 not staged). **Owns:** `worker/src/engine/held-card.ts`, `worker/src/engine/card-edit.ts`, `worker/src/engine/held-edit.ts`, `app/lib/core/ui/card_lines.dart`, `app/lib/data/held_card.dart`, `app/lib/data/approvable.dart`, `app/lib/core/ui/approval_here.dart`.

# Approval cards: the engine says what is being approved

## 1. Why
Found 2026-12-22 while reviewing how complicated the app had become: the app worded each approval itself, knew 19 of the action types, and for the rest skipped any list or nested part. A purchase order, a delivery or a stock count could be approved without its lines being shown.

## 2. The rule
The engine turns every held action into a card (a title and lines), sent as `card` on each engine row of `GET /actions/pending`. Nothing in the payload is dropped quietly: a field is drawn, or it is listed as bookkeeping (`INTERNAL`), or a fuller form of the same thing is drawn instead (`SHOWN_BY`). A field nobody has thought of is drawn from its own name. A list over 40 rows says how many more there are.

## 3. Names and money
Record numbers become names (customer, item, place, invoice, job, what a movement moved). A name the person may not see stays a number, and a stock value they may not see says "Not shown to you". A payment says what is left over. An invoice to be issued shows the draft itself, and says so when the draft changed since.

## 4. The app
The app draws the card as sent and adds no words. A card that cannot be read whole is not used; the app's older wording then stands in, and it now says when part of an action could not be shown.

## 5. Proof
`capability-held-cards.test.js` draws payloads the other suites really produced (`tools/fixtures/held-payloads.json`, a few written by hand) and checks that every value is on the card; every action the engine can hold must have a title and a sample. A new capability fails the suite until it has both.

## 6. Approve on the spot (2026-12-22)
Pierre: having to leave what you are busy with, find the approvals page and come back "is a major trip up". Now every change is offered for approval where it was asked for; the approvals list is only for what was left for later or belongs to someone else.
- **One way for all of it** (`sendAndDecide`): send, read that one card (`GET /actions/pending?id=N`), show it over the page with Approve, "Change it" (a form keeps what was typed; what was sent is declined) or "Decline", and "Decide later". No screen words this for itself.
- **Something said** to the main orb or the small orb shows the card in the answer.
- **Nothing is weaker:** the change is still held first and recorded only by the tap; the engine checks it again at that moment, a refusal keeps the card open and says why, and a change that moves money still asks for the fresh sign-in. A member who may not approve it is not given the card and is told where it waits.
- **The page follows:** quotations, records, jobs and stock read themselves again when something is recorded while they are open.
- The place is called "Approve" everywhere (it was also "Pending" and "To approve").

## 7. Correcting a card (2026-12-22)
Pierre, after using section 6: "could we make the cards editable, in case there is a typo, then you can just do it on the card?"
- **A line with a pencil opens where it stands.** Save sends what was typed; the engine answers with the whole card as it now is. Approve waits while a line is open.
- **It is the same action.** It keeps its number, stays waiting, and nothing is approved by saving. What was typed goes through the checks a new request goes through (validate, stamp, check), so totals, VAT, stock values and the match against an order are worked out again. A correction that breaks a rule is refused with the reason and the card stands as it was.
- **What may be corrected is a list** (`EDITABLE` in `card-edit.ts`): words, dates, quantities, prices and amounts. Never who or which item it is about, a choice from a list, or a figure The Office works out; for those, "Change it" goes back to the form. A cost the person may not see is not offered to them.
- **Figures that belong together move together:** a payment stays on the invoices it was for, never more than they owe; what was paid follows the slip on an expense; a price typed by hand on an order is no longer "the supplier's listed price".
- **Nobody approves what they did not see.** The card carries a mark of the reading it shows (`seen`), given back with a correction or an approval; if the action changed since, both are refused and the card is read again.
- **What stood there before is kept** as a `proposal.edited` event: who, which field, from what, to what.
- **Not yet:** a stock count's lines, a quantity typed in another unit (3 rolls), serial numbers, adding a line or a note that is not there, and correcting by voice.
