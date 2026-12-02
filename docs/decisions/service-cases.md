> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# Service cases (2026-12-02, block 4 of docs/BLOCKS.md, second piece)

**Status:** BUILT and tested in CI (`tools/engine-cases.test.js`, 26 checks, five deliberate breakages caught). Not yet run on staging, no app screen.

## Why
A snag is a note on a job. A customer's report after the job ("the tile by the door is lifting", "the blind cord snapped") is not always about a job the office can point to, and had nowhere to live: it was remembered, not recorded.

## What was decided (architect's call)
1. **A case is a fact.** One `case.opened` event plus one `eng_case` row (migration 0015) naming the customer. What was reported, where and the job it is about (which must be that customer's) live in the event.
2. **Status and person are derived.** `case.assigned` puts an installer on it or takes them off (only an installer, as for a job); `case.resolved` closes it with what was done (required). A closed case changes no more; one that comes back is a new case.
3. **The same open report is not made twice** for the same customer.
4. **It is seen without being asked for.** Every open case is an item in Needs attention (kind `case_open`) for anyone who may read jobs, saying how long it has waited and whether anyone is on it.
5. **A case is in no figure of the books.** Writes are held like every other engine write (`case.open`, `case.assign`, `case.resolve`, job permission); reading (`cases.find`, `GET /engine/cases`) needs job-read. It can be spoken to ("Dube says the blind cord snapped", "any open cases?").

## Not in this slice
- An inbox message turning into a case in one step, a case raising a snag on its job, a warranty or time limit, an app screen.
