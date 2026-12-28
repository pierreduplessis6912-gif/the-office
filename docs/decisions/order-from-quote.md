> **Status:** real. **Verified:** 2026-12-28. **Owns:** worker/src/engine/quote-order.ts, worker/src/engine/quote-order-capability.ts, app/lib/features/quoting/material_card.dart, app/lib/features/quoting/material_choice.dart, app/lib/data/material.dart

# Ordering what an accepted quote needs

## What was missing (2026-12-28)
Pierre, 11:41: "a gap I found was the ordering in the workflow path". After the deposit the page went straight to the job. What the job needs was worked out again by hand from a quote that already said it, down to the boxes, the underlay and the glue. He said yes to a step that works it out, takes off what is in stock and promised to nobody, makes one order for each supplier at their list price, and keeps the delivery for that job.

## What there is now
- **The material**, a step between the deposit and the job on the page after a yes. One line for each thing the quote needs says where it comes from: so much from your stock, so many boxes from this supplier, and what it costs. A line is tapped to change how much, who supplies it, or to leave it out.
- The red button gets to it when the deposit is paid, or when none was asked for. "Order it now" does it sooner. "Nothing to order" passes it by.
- One approval keeps the stock and makes the orders, all or nothing. The button then offers to send each order.
- What arrives on such an order is kept for that quotation, and its job can take it without saying which reservation it is.

## The rules
1. **Needed** is what the quotation's lines name, in each product's own unit, a kit as its parts. A line that names no product, or a product nobody sells to the business and that was never on a shelf (labour), is not ordered.
2. **To order** is what is needed, less what its job took, less what is kept for it, less what is still to come on orders made for it, less what is in stock and promised to nobody. All of it is derived each time. So a cancelled order needs ordering again, and an approval given twice orders once.
3. **Whole packs.** What is priced by the roll or box is ordered in whole ones. What is priced by the metre and sold in boxes is ordered in the metres of whole boxes, and the line says how many boxes. What the last box holds beyond the job is free stock when it arrives.
4. **Who supplies it** is the preferred supplier if they list it, or the only one that lists it. When several do and none was chosen, it is asked, with what each would cost. What nobody has a price for is said, and ordered by hand.
5. **VAT** on top of the list prices is what the last order had. While nothing was ever ordered it is asked, never assumed. It is changed with one tap.
6. The prices are the list in force today. If the stock or a price changes while the request waits, it is refused and shown again.
7. An order carries which quotation it is for (`forQuotation` in its terms) and says "Quotation #13" as its reference.
8. Nothing is sent to a supplier by itself.
9. Costs are shown only to whoever may buy.

## Found on the way
- Stock kept for a job could not be taken out for that same job unless the reservation was named. An issue to a job now uses what is kept for it first (`drawn` on the event). Another job still cannot.
- The books check reported goods bought by the roll or box as more than the line received, because it compared metres with rolls. It now counts the line in its own unit.
- `/engine/quotes/next` was in no gate rule, so the page after a yes opened only for the owner. It now opens for whoever makes quotes. Jobs, the calendar, reminders, leads and some reports are still open to the owner only for the same reason. That fails safe, and opening them is a decision not taken yet.

## Not built
- Choosing another colour or product at this step: change the quote.
- A day by which it is needed, worked back from the day of the job.
- Delivery to the customer's address.
- Asking the orb to order it.
