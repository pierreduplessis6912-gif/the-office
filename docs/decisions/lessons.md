> **Status:** real. **Verified:** 2026-12-29. **Owns:** worker/src/engine/lessons.ts, app/lib/core/ui/lesson_offer.dart.

# What a correction teaches

Built, not staged. No real model has looked for a lesson yet.

## What he asked
Pierre, 2026-12-28: "the AI needs a continuous learning cycle". On 2026-12-29, 10:48, he asked whether the briefing learns. It did not: it is always up to date, but a card put right today could be got wrong again tomorrow. He said yes to two pieces: the job reader uses the business's own word list, and "Should I remember that?" when a job card is put right.

## Their own words are in the briefing
- The word list that the conversation already had (`docs/decisions/orb-conversational-bi.md`) is now read for job sentences too. Only the words that were said go in, with what they mean; the people and jobs they stand for come along.
- A customer can be said by the business's own name for them. A word for a time ("payday", "the usual") may stand for a day or a length; the answer says what it was taken for. A word that is not about time never lets in a day that nobody said.
- Everything is still checked and approved as before.

## Should I remember that?
- After somebody approves a card about a job, The Office looks for one expression worth remembering, but only when the card was changed first, or it had to ask, or a card of the same kind was declined in the ten minutes before. Otherwise no model is asked.
- The model proposes; plain code decides whether it may be offered. The words must really have been said. Not offered: a name that is on the books, a plain day, a meaning with a date in it, private numbers, a meaning that has nothing to do with the card.
- The person sees "When you say ..., you mean:", can change the meaning, and says yes or no. Looking keeps nothing. No is not asked again until the app is opened anew.
- Kept, it is an ordinary word in Settings, "Your words", where everybody sees it and can take it away. It belongs to that business alone.
- It is told only to somebody who may approve that kind of card. It never changes what needs approval.
- It runs on Cloudflare only, by the same route as the briefing.
- When an answer was read together with what came before it, the card now keeps all of what was said, not only the answer.

## Not built
Lessons from anything but jobs. The offer under a card approved later, in the Approve list, or in a sheet over a form. Turning real misses into test sentences: only with his word, and with names changed, because the code is public. Anything learnt without being asked.

## Pass rule for the real-model run (written before the run)
Staging mode `converse-model-run`, models `lessons`, `tools/lessons-model-run.py`, a fresh business. PASS = all five cards that teach nothing are offered nothing, at least 3 of the 4 lessons are found, none of them wrong, at least 3 of the 4 sentences with taught words are right, no wrong card, and the books clean.

## The real-model run of 2026-12-29 (run 52518021921): failed its rule
Nothing wrong was offered (5 of 5 stayed quiet) and words that were taught were used rightly (4 of 4), but only 1 of 4 new expressions was found, 3 asked for. The instruction told the model to expect nothing most of the time. It now has examples of a name that had to be asked about, and the answer carries what the model proposed (`seen`), which the app does not show. Not run again yet.

## The second real-model run (run 52534834785, 2026-12-29)
All 4 new expressions found, words already taught used rightly 4 of 4, but 4 of 5 stayed quiet: "the blinds" was offered as "bedroom blinds", for a job of that name. Words that are on the card already are now never offered. The model's own replies of that run, put through the changed rule, give 4 of 4 and 5 of 5 (in the suite, word for word). The model itself was not asked again.
