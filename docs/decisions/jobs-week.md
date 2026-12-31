> **Status:** unaudited. **Verified:** 2027-01-01 (against `worker/src/engine/jobs-week.ts`, `tools/engine-jobs-week.test.js` and `app/test/week_test.dart`). **Owns:** `worker/src/engine/jobs-week.ts`, `app/lib/data/jobs_week.dart`, `app/lib/features/jobs/week_page.dart`, `app/lib/features/jobs/week_board.dart`.

# The week, who is where

## 1. A board that is slid
Drawn 2026-12-31 as one of the things to touch. A line for each person who does the work and one for nobody yet; a column for each working day, and the weekend when somebody works on it; a block for each job; who is off; the rain.
- A block slides under the finger at once. While it slides the page says what is in the way: the person is off, is at another customer, or it rains on work outside. Those can be planned anyway; a day that is past cannot.
- Sliding asks for nothing. "Plan it" is the ordinary change of days (`job.schedule`), held and approved. When the person changes too, both are in it, so it is one card and one yes (`assigneeId` on `job.schedule`, since 2027-01-01).
- Everything can be done without sliding: tap the job, a day earlier or later, somebody else, best day.
- Best day is the first spot of the week with nothing in the way, with whoever has the job first.
- Jobs with no day yet stand under the board; a tap puts one on the best day, to be planned.

## 2. The months, the sentence and the ruler
- How is business: the months are a line that is read with a finger; the light line is the time before. The row under it goes into that month. Kept, Sales and Of each rand are beside each other.
- All quotes: the list is narrowed by changing words in a sentence. It keeps the engine's order until another is said, and adds nothing up: the engine makes every figure.
- The margin wheel says its percentage large between less and more, with "you keep" or "your usual" under it, and a way back to the usual one. A usual margin is still only a marker.

## 3. Not built
- Money that was owed at the end of each month, as one of the lines: the engine does not keep that month by month yet.
- What the quotes in the sentence come to together.
