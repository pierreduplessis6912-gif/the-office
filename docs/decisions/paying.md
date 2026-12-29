> **Status:** real. **Verified:** 2026-12-28. **Owns:** worker/src/engine/pay-to.ts, worker/src/engine/pay-door.ts, worker/src/engine/pay-claims.ts, worker/src/pay-page.ts, app/lib/features/settings/pay_accounts_page.dart, app/lib/features/settings/pay_account_form.dart, app/lib/data/pay_accounts.dart

# Where customers pay, and saying that they did

## What he decided (2026-12-28)
Pierre, 18:49: should the step after the 80% be set off "with a tap from the whatsapp link or a upload of a proof of payment? Either way it will come for confirmation and we will only place orders once the money reflects", and "multiple banking details on the quote or deposit invoice and final invoice with a toggle". 18:53: "We can order without payment sometimes", "A warning if lets say a quote and a deposit invoice has different banking details", and yes to the same page for the final invoice.

## Where they pay
1. Up to six bank accounts, under Settings, "Where customers pay". Each has a switch for quotes, deposit invoices, and final and other invoices. The first one starts on for both kinds of invoice, every other one starts off, and none starts on for quotes.
2. They are kept with the stationery (`bankAccounts` in `business.brand.set`), so only the owner proposes and approves a change. The card gives every number in full. Every owner's phone is told when a change is approved.
3. The one text box from before still prints on invoices, as it was typed, until an account is added.
4. A paper shows the accounts as they stand now, also behind a link that was sent earlier, with the invoice as the reference.
5. **Other details than they saw before** are said before anything goes out: on the card of an invoice made from a quote, and on the send screen of any quote or invoice. What a paper showed when it was sent is the brand as it stood when its link was made; nothing is stored for it. It is a warning, never a block. An account that was there before is no news. The settings page warns while the switches are being set.

## I've paid this
6. The link to an invoice opens a page, not the bare PDF: what is owed, the accounts with a Copy button, the reference, what it is for, and the PDF one tap away. Links sent earlier open it too.
7. The customer taps "I've paid this" and may add a photo or a PDF of the proof (10 MB; judged by its first bytes, never by its name). A proof is never asked for as a condition.
8. **Their word records nothing.** An ordinary held payment of all that is owed waits for approval, under the title "Is this money in your bank?", with the proof on it and "Yes, it is in" or "Not yet". Only that approval records the money, and only then does ordering come up. "Not yet" lets the customer say it again, five times for one invoice at most.
9. It stands on Home and first under what needs attention, and comes as a notification without an amount.
10. No model reads the proof. A proof can be made up or not yet through, so nothing in the app calls it paid.
11. Only somebody who may record payments can open a proof.
12. The material can still be ordered sooner. The card then says that the deposit is not paid and how much is owed.

## Not built
- Reading the amount and reference off a proof to point out a difference.
- Paying by card or instant EFT on the page.
- Another choice of accounts for one single invoice.

## After the tap (2026-12-29)
Pierre, 16:54, with a picture: a customer who tapped "Yes, please go ahead" or "I've paid this" read "This link no longer works".
- **Cause.** The answer was kept, and the reply was "go and look at the page again". That is for the customer's browser. Cloudflare follows it by itself when a request to a business's object does not say otherwise, and inside the business a short address means nothing, so it came back as not found. Checked on Cloudflare's own runtime: `follow` gives 404, `manual` gives the 303. What they said was not lost. `forwardToBusiness` (`worker/src/routing.ts`) now always says `manual`.
- **Why no test saw it.** The stand-in for the object handed the reply back as it was. In `tools/front-door-links.test.js` it now follows it as Cloudflare does.
- **Found beside it, same words.** A proof that is too big or no picture now says so on the page. The address an answer was sent to, opened again (a reload), is the page. Trouble on our side says "Nothing is wrong with your link. Please open it again in a minute." Only a link that has ended, was stopped or never was says "no longer works" (`answerShort`, `worker/src/short-links.ts`).
- Not proven: on a real phone.
