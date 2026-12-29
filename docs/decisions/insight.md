> **Status:** real. **Verified:** 2026-12-29. **Owns:** worker/src/engine/insight.ts, worker/src/engine/insight-facts.ts, worker/src/engine/insight-suppliers.ts, worker/src/engine/insight-dream.ts, worker/src/engine/insight-capability.ts, worker/src/engine/insight-speech.ts.

# Questions about the business, and what if

The engine is built, not staged. No real model has been asked these questions yet, and the page that shows the answers is not built.

## What he asked
Pierre, 2026-12-29. 12:25: "We need to take it a step further to the BI layer". 12:29: "I find those built reports that open now to be flat and not really business intelligence thats intuitive so we need to relook at those too". 12:46, after a drawing: "I like that idea", and a question to test it on: "compare supplier A to Supplier B on like for like items on margin for the last 2 years". 12:53: "I think this is the place where we could find real value, business intelligence and insights should surface from the info at hand but should also allow an owner to dream hypotheticals".

## One question instead of a report for each
`insight.ask`: what to look at (kept, margin, sales, jobs, quotes that got a yes, days to pay), split by what (month, customer, product, installer, size of quote), over which days, against which, and only whose. The model works out the question; every figure is worked out from the records, so a new way of asking needs no new report. A pair that means nothing is refused in words.
- Kept is on finished jobs, each on the day of its last invoice. A job with no costs recorded is left out and said, never counted as pure profit. The old Insights page showed "100% margin" on such a job; it now says "no costs in yet".
- A quote is a no when it is older than 30 days and nobody accepted it; a newer one is still waiting and is not counted.
- By product, a cost is known only where stock was issued to the job. What is not known is left out and said.

## Why a figure moved
The parts of a difference in what was kept: work that came or went, at what was left of each rand before, and what materials and labour took of each rand now. They add up to the difference to the cent. Customers are named when a few of them carry it. On five years of made-up work, where most customers buy once, the largest part came out as "everybody else together", which says nothing: there it is how many jobs there were, and how big. The parts are arithmetic, not a cause: why a customer left is only known if somebody wrote it down.

## One supplier against another
`insight.suppliers`: only products both have; on the same quantities, those that were sold. What each charged is what was paid on goods received from them in that time, or their list price where nothing was. A sale does not know whose goods went out, because stock is held at average cost; the answer says so. It also says when the better one is no longer the better one at today's prices.

## What if
`insight.what_if` works the finished jobs out again with something changed: price, materials, labour, how much work, a new cost every month, a customer who is gone. It also says what that takes: how many more jobs a new cost asks for, how many jobs a higher price can afford to lose, how many jobs or how much more a goal for the year needs. It is a sum on work that was done, never called a forecast, and it records nothing.

## Who sees what, and how fast
What was kept, margins, suppliers and what if are only for somebody who may see stock values. The web addresses (`/engine/insight/...`) are in no gate rule, so for now only the owner reaches them, like the other reports. On five years of made-up work the first question takes about half a second and the next ones a few hundredths.

## Not built
The page that shows these answers in place of Insights (drawing: "How is business"). A run with the real model. "The same sort of thing" from two suppliers (one brand of 5 mm vinyl against another): it has to be told once and remembered. A product and an installer in one question. Findings that come up by themselves.
