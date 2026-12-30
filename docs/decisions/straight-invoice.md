> **Status:** real. **Verified:** 2026-12-30. **Owns:** worker/src/engine/sale-stock.ts

# A straight invoice and the stock

Pierre, 2026-12-30, 15:55: "lets say its a straight invoice bypassing the whole quote, order, job system, in my mind it will be invoiced out and whatever is in stock gets booked out, if the quantity is zero it will go into a negative and flag to order?" 15:58, on doing that or insisting on the quote route: "I need pros and cons", then "Yes good call" to keeping the straight invoice, letting it book out stock, and offering a quote instead.

Before this a straight invoice never touched the stock. What was invoiced and not issued could be read (`stock.fulfilment`), but nothing asked anybody to do something about it.

## What it does
- **The yes that issues the invoice takes what is on the shelf** for every line that names a product (`worker/src/engine/sale-stock.ts`, event `sale.stock`). The card says what goes out, and it can be changed there to "Leave my stock alone".
- **What is not there is owed, never a minus.** "0 here, 4 owed to Mrs Naidoo". What was not bought yet has no cost, so a minus would make the profit on that invoice a guess, and a minus does not say whether it is a sale, a wrong count or a delivery nobody recorded.
- **Owed goes along the same line as a job's material**: to order, on the way, here. It is ordered with everything else (`invoiceId` on a line of `stock.order`), kept for that customer when it comes, and shown in what needs attention.
- **Handed over** (`sale.handover`) takes it out against the invoice. **They have it all**: the count is put right first, at the average cost, else what the last of it cost, else the supplier's price, and nothing is ordered. Without any of those it is refused.
- **Make it a quote instead** is offered on the card when something has to be ordered, or when there is work or plain words on it. It puts the invoice away and opens the quote page filled in. It is never forced.

## What it leaves alone
- An invoice made from a quote: its stock goes out through the job. When a customer said yes to a quote with the same product and nothing was taken for it yet, the card of a straight invoice says so.
- Labour and plain words. Invoices from before this (they owe nothing). Kits, lots and serial numbers: the card says to take them out on their own page.
- A line in boxes goes by the whole box; an opened box on the shelf is not here for them.

## Known
- **By voice** a draft invoice is still one line of plain words with one price, so it names no product and takes no stock. "Dube fetched his boxes" is not understood yet.
- A credit note takes away what is still owed. It does not put back what already went out: that is still a return, by hand.
- The same shelf stock can be promised in one breath to an owed invoice and to a quote until one of them is ordered or taken.
- Found on the way and fixed: the check of the books held boxes on an invoice against square metres that were issued.

Staged: `live-apk`, run 52784004762, commit `06a1b6e`, 2026-12-30, passed. Not yet tried on a phone.
