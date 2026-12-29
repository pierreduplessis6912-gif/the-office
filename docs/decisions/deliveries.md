> **Status:** unaudited. **Verified:** 2026-12-29 (against `worker/src/engine/deliveries.ts` and `tools/capability-deliveries.test.js`; section 5 is not staged and not seen on a phone). **Owns:** worker/src/engine/delivery-photos.ts, app/lib/core/ui/photo_kinds.dart, `worker/src/engine/deliveries.ts`, `worker/src/engine/delivery-capability.ts`, `app/lib/core/ui/evidence_photos.dart`.

# A delivery arrived: one card, with what was wrong

## 1. Why
Pierre, 2026-12-22: "the delivery arrived, put in stock is another great place to do this, especially a note, 1 box damaged". Until then a delivery took two approvals, and damage could not be said: it was left off (and looked short) or counted as good and written off later at the business's own cost.

## 2. What was decided
1. **One card, one approval** (`delivery.arrive`): the goods are received on the order and put into stock together, or not at all. The card is also the form: it opens with everything still to come as arrived, and each line can be corrected on it.
2. **Each line asks** how much arrived, how much of that was damaged or wrong, what happened to it (sent back with the driver, or kept to claim: Pierre, "it depends, sometimes we accept and claim, sometimes we send it back"), and a note.
3. **Damaged or wrong goods are not received and not stocked**, whichever of the two happened. So the order still waits for them, a replacement is taken in like any other delivery, and a supplier's bill that charges for them does not agree with the order.
4. **Photos** use the capture that already existed, with a new purpose (`evidence`): kept as they are, read by no model, shown only to people who may see orders, at most ten to a delivery. A photo sent for anything else cannot be attached or fetched here.
5. **Still to be put right** is derived, never stored: as much of the damaged goods as the order still waits for. It shows under what needs attention (the Money ember) until a replacement arrives or the rest of the order is cancelled.
6. **A delivery sent back whole** is kept with its reason and photos, and makes no goods receipt.
7. **Extra goods** are refused beyond what was ordered; the message says to put them in the note or order them.

## 3. Who
It puts stock away, so it needs both permissions. Field staff who may only say what came still use `goods.receive`, which a manager approves; that form does not ask about damage yet.

## 4. Not built
Credit from a supplier (a supplier credit note, money owed back), damage and photos for field staff, saying it to the orb, goods that need a lot or serial number going into stock on the same card, and freight on the same card.

## 5. The signed note, and what a photo shows (2026-12-29)
Pierre, 22:44, on photographing damage: "The same goes for a signed delivery note". Until then "It came" did not offer to read the note, photos stood on a delivery without saying what they showed, and none could be added once it was approved.

1. **"It came" asks one thing first**: "All of it came", or "Photograph the delivery note", which The Office reads and fills in. Both end on one card, where damage and photos are added.
2. **A photo says what it shows**, by the button it was taken with: "Signed delivery note", or "Damage", to a line that was said to be damaged (asked when there are several). The words stand under it, on the card and on the order's page and the delivery's. A page the delivery was read from is marked "Delivery note"; that it was signed is only ever said by a person.
3. **Later too.** The order's page and the delivery's have the same buttons after approval: the driver's copy signed afterwards, or damage found when the box was opened. That is the member's own act, kept at once with who and when (event `delivery.photo_added`), and changes no figure. Damage found later does not take the goods out of stock by itself.
4. Whoever may receive goods may add them, so also somebody in the field.

Not built: a note signed by the customer when goods are delivered to them; saying that the signed note is still missing; claiming damage found later from the supplier.
