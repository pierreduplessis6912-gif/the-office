> **Status:** real. **Verified:** 2026-12-29. **Owns:** worker/src/engine/findings.ts, worker/src/engine/findings-known.ts.

# What is worth knowing, without being asked

Pierre, 2026-12-29, 12:53: "business intelligence and insights should surface from the info at hand"; 18:59 "Yes" to building this, one or two at a time, each with its figures.

## The six rules
No model has a part in it. Each rule works on the facts behind "How is business" and speaks only when there is enough to go on.
1. **A price that went up, and yours did not.** A supplier's price rose 5% or more within a year and stayed up, and what is charged since is not higher than before. It says what that came to on what was sold since, and the price that keeps the same share.
2. **Fewer yeses.** Quotes of one size get a yes 20 points less often than in the half year before, with at least five on each side. Quotes that still have time to be answered do not count.
3. **A regular customer gone quiet.** At least four purchases and a tenth of a year's sales; quiet for 45 days, two and a half times their usual gap, and longer than they ever were before.
4. **Somebody pays later.** The last three paid invoices took ten days and 40% longer than the ones before.
5. **Less kept of each rand.** Five cents or more, the last three months against the half year before, five jobs on each side with their costs in.
6. **For less elsewhere.** What was bought in a year costs 5% less from another supplier: the same product, or one a person said is the same sort (`same-sort.md`).
Rules 1 and 6 leave out what comes to less than R250, or a thousandth of a year's sales.

## What is told
- At most two, the most money first, never two of a kind. The rest is counted, not shown.
- It says what changed, never why: the records do not know why.
- "I know" is kept (`finding.known`), a direct act that changes no figure. It is said again when it has become half as much again, or after a quarter of a year.
- What rests on costs is left out for whoever may not see them.
- A made-up business of five busy years in which nothing changes gets nothing. That is as important as the rest.

## Where
- The top of "How is business", when it is opened without a question. "Show me" asks the question behind it on the same page.
- The line under "How is business" on Everything. Home stays bare.
- The morning note, which feeds the morning notification, "Worth a look" and the orb's glow: only what was not there a week ago, so the first week and then no more. The old rule about a price that rose steps back when the finding says it better.
- By voice: "What am I missing?" (`insight.worth_knowing`).

## Not done, not proven
- No real model has read the spoken question yet, and nobody has seen it on a phone.
- The limits above are chosen, not learned from real use. They stand in one file and are easy to move.
- It notices; it does not yet offer the next step (a message to the quiet customer, the new price on the product).
- First reading on five years of work takes about 1.7 seconds, after that it is kept until something is recorded.

## Pass rule for the real-model run (written before the run)
Staging mode `converse-model-run`, models `standout`, `tools/standout-model-run.py`, a fresh business; it judges the spoken sentence of `same-sort.md` too. PASS = at least 3 of the 4 "the same as" sentences put up exactly the right products, all 5 that must not do so put up nothing wrong, at least 3 of the 4 ways of asking what stands out look there, both questions about lost quotes ask the quotes, all 3 that belong elsewhere stay there, no wrong card, no crash, and the books still agree. When it fails the phone app is not built.

## The real-model run (run 52576905949, 2026-12-29)
PASSED: "the same as" 4 of 4, nothing wrong put up 5 of 5, what stands out 4 of 4, lost quotes 2 of 2, elsewhere 3 of 3, about 1.9 seconds. The test business had nothing that stands out, so what was read is the question, not a finding in words. Seen, not fixed: "the same customer phoned again about the click floor" looked up three things and came back with no sentence of its own.
STAGED straight after: run 52577457414, commit `2ecaec7`, `live-apk`, passed.
