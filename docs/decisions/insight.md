> **Status:** real. **Verified:** 2026-12-29. **Owns:** worker/src/engine/insight.ts, worker/src/engine/insight-facts.ts, worker/src/engine/insight-suppliers.ts, worker/src/engine/insight-dream.ts, worker/src/engine/insight-capability.ts, worker/src/engine/insight-speech.ts, app/lib/features/insight/, app/lib/data/insight.dart.

# Questions about the business, and what if

Built, not staged. No real model has been asked these questions yet, and nobody has tried the page on a phone.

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

## The page: How is business
One page in place of Insights: the first line of Everything, a button in Money, and where the orb leads.
- It opens with the answer in words, on what was kept over twelve months; on sales while no finished job has its costs in.
- The question is made of words that can be tapped: what, split how, when, against what, and only whose. A tap on a month, a name or a reason goes into it; Undo goes back. The records behind the figures open from here.
- What if has a slider each for price, materials, labour and how much work there is, asked of the engine when it is let go, and three things to add: a new cost every month, a goal for the year, a customer who is gone.
- Said and tapped are one thing. On the page, an answer about the business changes the page. Anywhere else the orb answers in its own words with "Show me on the page".
- The page works out no figure. The splits it offers are held against the engine's by a test. Its tests and pictures use the engine's own answers about a made-up business (`tools/insight-fixture.js`).
- The older lists are kept behind it, for their PDFs. The books and the bank stay as they are.

## Found on the way
The same work for the same customer could never be booked twice: a finished job was still called "already an open job like that". Now only one that is open stands in the way.

## Who sees what, and how fast
What was kept, margins, suppliers and what if are only for somebody who may see stock values. The web addresses (`/engine/insight/...`) are in no gate rule, so for now only the owner reaches them, like the other reports. On five years of made-up work the first question takes about half a second and the next ones a few hundredths.

## Not built
A run with the real model. A picture on the page that can be sent or printed. "The same sort of thing" from two suppliers (one brand of 5 mm vinyl against another): it has to be told once and remembered. A product and an installer in one question. Findings that come up by themselves.

## Pass rule for the real-model run (written before the run)
Staging mode `converse-model-run`, models `insight`, `tools/insight-model-run.py`, a fresh business. PASS = at least 7 of the 8 questions, 2 of the 3 about suppliers and 5 of the 6 what ifs are worked out as the right question (or asked back where that is right), all 3 that belong elsewhere stay there, no amount is said that the engine did not give, no crash, and the books still agree.

## The real-model run of 2026-12-29 (run 52517029851)
Questions 7 of 8, suppliers 2 of 3, what ifs 6 of 6, 3 of 3 left where they belong, about 2.5 seconds. It was marked as failed for one invented amount, which was the script reading "R4,000, 77% less" as R400077; the amounts in that answer were right. With that corrected the saved answers meet the rule. Missed: "which quotes are we losing" was looked for among the leads.

## Which quotes are we losing (2026-12-29)
In the real-model run 52517029851 "which quotes are we losing" was looked up among the leads, there were none, and the answer was "We're not losing any quotes right now": sure of itself, and wrong.
- A sentence about quotes that were lost or won now asks the quotes, whichever reader picked the leads (`instead` in `speech.ts`, in the one runner both readers use). Leads that are named as leads stay leads.
- The answer names them: how many were lost, worth how much with VAT, and the three largest; they come first in the records behind it. As before, a quote with no answer in 30 days counts as a no, and newer ones are said to be waiting.
- Not asked of the real model again.
