> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# The review: a model writes suggestions (2026-12-06)

**Status:** BUILT and tested in CI with a stand-in model (`tools/engine-review.test.js`). NOT yet run against the real model: that needs Pierre's word for a staging run.

## What was decided (Pierre's choice)
1. **A language model writes the review** (Pierre chose this over a rules-only version). It reads the engine's own list of what needs attention and, for the items it picks, writes one plain sentence of what to do and one of why.
2. **On demand and every morning.** One read, `review.run` (GET `/engine/review`), runs it on a button. The morning run is the phone's own 06:00 daily summary (it already asks the engine for the attention list): when something needs attention it also asks for the review, waits up to 40 seconds, and words the notification with the model's sentences (the engine's title and count unchanged). If the review is down, slow, empty or unreadable the plain list is posted as before. Nothing is stored on the server.

## The guards (architect's call)
1. **It only suggests.** It writes nothing, approves nothing, and says nothing is done. A suggestion becomes real only when a person opens the record and uses an existing action, which is held for approval as always.
2. **Only real facts.** The model sees numbered facts and answers with a number. The kind, title and record come from the ENGINE's fact, never from the model; a number that was not given is dropped, a fact is suggested once, and at most 10 are kept.
3. **No new figures.** A rand amount in the model's words must be one the fact itself names, or the suggestion is dropped.
4. **Honest when down.** No model, no answer: it says so, with no suggestions, and the plain list of what needs attention is still there.
5. **Facts only from what the viewer may read** (the same list as "what needs attention").

## The pass rule for the real-model run (written before the run, 2026-12-06)
Staging mode `review-model-run`, on a fresh staging business with the sample plus one overdue job; the review is run three times. It PASSES only if all hold: the attention list is not empty; all three reviews come from a real model with at least one suggestion; every suggestion names an item the engine listed; no suggestion carries a rand figure its item lacks; no suggestion has empty words; and nothing was held or recorded (the pending list is unchanged). The suggestions are kept in the record for Pierre to read; whether they are GOOD advice is his judgment, not a check.

## Not in this slice
Turning a suggestion into a held proposal: left out ON PURPOSE, because the model would be choosing the parameters (who, how much, which supplier). Instead a suggestion about a service case, asset or lead has an Open button to its history page (2026-12-06); the rest, with no page yet, are read as worded and the person acts through the normal rooms and forms; the real-model run on staging.
