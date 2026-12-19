> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

> **Status:** design (2026-12-19), written on Pierre's instruction: "We should go trade holistically not just flooring and blinds, we should work toward international standard and close gaps systematically", then "Yes lets do it". **Verified:** sources opened or searched 2026-12-19; each standard is confirmed against its publisher before a build relies on it. **Owns:** which international standard governs each stock area, the principle that stock is built for every trade, and the order the gaps are closed in. `docs/decisions/inventory.md` still owns what stock is and its invariants; `docs/decisions/inventory-integration.md` owns how stock joins the other domains.

# Stock to international standards, for every trade

## 1. The principle
Stock is built for any trade that holds materials (flooring, blinds, plumbing, electrical, building, joinery, and others). Flooring and blinds are the first test case and never the design: every new piece is checked against building, plumbing and painting before it is built. Each area below names the standard it follows, so a gap is measured against something outside this repo.

## 2. The standards map
| Area | Standard followed | What it means for the engine | Status |
|---|---|---|---|
| Costing and write-downs | IAS 2 Inventories (https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/): lower of cost and net realisable value; cost by FIFO or weighted average (specific identification for items not interchangeable); LIFO not allowed | Weighted average is built; write-downs carry a reason and evidence; FIFO and specific identification are gaps; LIFO is never offered | Built, with gaps |
| Tax in South Africa | Income Tax Act s22(1)(a) and SARS Interpretation Note 140 (see `inventory.md` section 2) | Valuation is a starting point for an accountant, never a tax position | Built |
| Units of measure | UN/CEFACT Recommendation No. 20, codes for units of measure used in international trade (https://digitallibrary.un.org/record/431844) | Every item unit and every conversion carries a Recommendation 20 code, so a unit means the same in every document, export and partner system | Gap |
| Item and barcode identity | GS1 General Specifications, GTIN-8, 12, 13 and 14 (https://ref.gs1.org/standards/genspecs) | A barcode stored on an item or pack is validated as a GTIN with its check digit; packs map to the GTIN levels; scanning follows later | Partial (barcodes stored, not validated) |
| Lots, serials and traceability | ISO 9001:2015 clause 8.5.2, identification and traceability, required where a customer, regulation or the business needs it (https://www.thecoresolution.com/clause-8-5-2-iso-9001-2015-explained) | Lot and serial identity is optional per item, never forced on an item that does not need it; once on, every movement carries it so a job traces back to its source | Gap |
| Dates | ISO 8601 | Already the engine's date form | Built |
| Money and currency | ISO 4217 currency codes | Already carried with prices | Built |
| Documents between businesses | Peppol and UBL for invoices and orders, to be confirmed against the publisher before use | Out of scope for stock until documents are exported; noted so item and unit identity are chosen compatibly | Later |

## 3. Rules every gap closure follows
1. **A decision note first, tests next, deliberate breakages, then the engine**, as for every increment; each piece is approved by Pierre before it starts.
2. **Additive only.** New columns or tables, never a change to existing rows. The 2026-11-01 restore-drill gate was waived by Pierre on 2026-11-11 for additive engine tables on the branch (`inventory-integration.md`).
3. **Optional per item.** A trade that does not need lots, kits or conversions never sees them; an item without them behaves exactly as today.
4. **One mechanism, many trades.** Units and offcuts, kits, and lots are general: a roll cut to a job, a pipe cut to length and a cable drum are the same problem.
5. **Never invent a standard's detail from memory.** A build quotes the standard's own code list or rule, fetched from the publisher.

## 4. The order the gaps close
1. **Make what exists tangible** in the app (the Stock room); no engine change.
2. **Units of measure with Recommendation 20 codes, conversions and offcuts.**
3. **Barcode validation as GTIN**, then scanning on the phone.
4. **Kits and assembly** (a product made of parts, issued as parts).
5. **Lots and serials with traceability**, then landed cost and price variance, then FIFO and specific identification only if the business or its accountant needs them.
6. **Control and reach:** reorder suggestion to purchase order in one step, van refill from job use, overdue-count alerts, supplier returns, drop-ship and consignment, bins and pick lists.

## 5. Decided by Pierre (2026-12-19)
1. **The order in section 4 is right.**
2. **Every new piece is checked against building, plumbing and painting** before it is built (painting brings paint by the litre, mixed colours and batches, which tests units of measure and lots early).
3. **Still open:** whether the Stock room (step 1) starts next; it needs his "Go".
