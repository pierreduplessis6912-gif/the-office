> **Status:** unaudited. **Verified:** 2026-12-26 (against `tools/capability-price-list.test.js`; the app side by GitHub only). **Owns:** `worker/src/list-file.ts`, `worker/src/engine-list.ts`, `worker/src/engine/price-list.ts`, `worker/src/engine/product-cards.ts`, `app/lib/features/stock/price_list_page.dart`, `app/lib/core/ui/goes_with.dart`.

# Loading a supplier's price list, and saying what goes with a product

Found on 2026-12-26 while building the quote page: the engine could record a price list and what a product needs around it, but nobody could do either from the app. Pierre: "Yes" to building both, before swapping products on a quote.

## The list
Stock, "Price list". The person says whose list it is (a new supplier is added there), and chooses an Excel file, a PDF or a CSV. The file is read once and not kept. No model reads it: the columns are found from where the words stand and what the headings say, so the same file always gives the same answer.

## What is asked and never guessed
Which price is paid, when the headings do not say so (nett, dealer, trade, cost and the like do); two prices on one line are never both taken as paid. Whether VAT is in the prices, when the list does not say. What a price is for (a square metre, each, a roll), for lines that do not say. Three of the list's own lines are shown under the chosen price, so a wrong column is seen at once, and the page warns when what is paid is more than the price they suggest selling at.

## Beside the books
Each line is known (with what changed, and a mark at 15% or more), new, close to something already there, or no use, with the reason. A close one is asked about and left out until it is answered. Any line can be left out. Codes are remembered, so next month's list finds the same products even when the names change.

## What one approval records
The new products, each with a code of its own, this supplier as its preferred one and its box or roll as another unit, and every price before VAT from the list's date. All of it or nothing (`price_list.load`). A product added this way has no stock; it can be quoted at once. A price for a box of 2.292 m² and a price for a square metre both end up as a cost per square metre.

## What goes with a product
On the product's page and from a line on a quote: the extra for cutting, and what it needs with it, said in a sentence ("1 roll for every 15 m²"). A thing sold in a roll that is measured like the product itself needs nothing typed. It is one approval per product (`item.system.set`), and quotes bring it along from then on.

## Limits
- 500 lines and 60 pages in one go; a longer list says so.
- A PDF that is a picture (a scan) is not read, nor an old .xls or a file with a password: each says what to ask the supplier for. A photograph of a list is not read either.
- Proven on made-up lists in five layouts, not yet on a real supplier's file. A layout that is not a table (prices in running text, a price per colour across the page) may come out wrong; it is seen before approval.
- VAT is taken out at the standard rate. A business that is not registered still pays that VAT, and its cost is then a little higher than shown.
- What goes with a product is worked out from what must be bought, cutting included. That is right for underlay and adhesive; labour should be charged on the measured floor, so it is better put on the quote as its own line.
- Not built: saying either of these to the orb; suggestions of what others often add.
