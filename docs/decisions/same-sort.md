> **Status:** real. **Verified:** 2026-12-29. **Owns:** worker/src/engine/sorts.ts, worker/src/engine/ranges.ts, worker/src/engine/sort-capability.ts, worker/src/engine/sort-speech.ts.

# The same sort of thing

Pierre, 2026-12-29, 12:46: "compare supplier A to Supplier B on like for like items on margin for the last 2 years"; 17:42 "Yes" to building this. Two suppliers never call a thing by one name, so until now only a product both of them list could be compared.

## What it is
- A **sort** is a name and the products in it, whoever sells them. One event, `item.sort`, the latest per sort standing; `off` ends it. No table (`worker/src/engine/sorts.ts`).
- It is a business fact, so it is held and approved like one (`item.sort.set`). The card shows each supplier's products and what they charge.
- A product is in one sort at most, all of them in one stock unit. Tubs of 5 and of 20 litres are refused: a price for one says nothing about the other. Working out a price for each litre is not built.
- It says nothing about stock, cost or quotes. Those stay per product.

## It asks about ranges, not pairs
- A real list has one board in twenty colours. Asked pair by pair, 950 products would be hundreds of questions; as ranges they are 8 (the made-up lists of `tools/heavy`).
- `worker/src/engine/ranges.ts` reads ranges from the names alone, for any trade: what changes while the rest of the name, the unit and nearly the price (12%) stay the same is the colour. Words that stay put in a large range (vinyl, click) are what a thing is, never its colour.
- Two ranges are asked about when they are of different suppliers, in one unit, with no size against it, no more than double in price, and share the words for what they are. A word only one supplier uses (a brand) counts neither way. When only one gives a size, the page says to check it.
- The closest match of each comes first, then what most money went through in two years.
- "No, different" is the person's own answer: recorded at once (`item.sort_no`), never asked again, no approval, because it changes no figure.

## What it changes
- `insight.suppliers`: a sort counts as one thing, on everything sold of it, whoever it came from; the notes say it is so because the person said so. What only looks alike is counted and said, and left out.
- With no purchases in the period the price in force at its end is used, as before.
- The order page after a yes: when another supplier has the same sort for at least 5% less, it says who, what and how much, the nearest name first (the same colour). Nothing is changed by it, and it says to ask the customer first.

## Where
- `app/lib/core/ui/same_sort_page.dart`: from Stock ("Same sort"), from a comparison ("8 things look alike"), and by asking the orb to open it.
- By voice: "Midlands click from Umvoti is the same as Tides click from Berg River" (`sort-speech.ts`). The model only passes on the two names; which products those are is worked out from the lists, and a name that fits several is asked about.

## Not done, not proven
- No real model has read the spoken sentence yet, and nobody has used the page on a phone.
- Names from real price lists are untidier than the made-up ones. Azura and FINFloor are the test.
- Quotes do not yet offer the other supplier's product as an option.
