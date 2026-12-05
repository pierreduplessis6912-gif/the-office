> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# The history of one record (2026-12-06)

**Status:** BUILT and tested in CI (`tools/engine-history.test.js`). In the app as a "History" action on each lead, case and vehicle row.

## What was decided (architect's call)
1. **One read, `record.history` (GET `/engine/history?kind=lead|case|asset&id=N`).** It lists every event recorded about that one record, oldest first, each with when, who recorded it, and a plain sentence made by the engine ("Moved along to contacted", "Details corrected: phone, rough value", "Serviced on 2026-11-30: oil and filters").
2. **Straight from the events.** Nothing is summarised away: a correction shows next to what it corrected. The sentences are made here, not in the app, so the app only displays them.
3. **Read-only,** needs the job-read permission, and writes nothing.

## Not in this slice
Customers, jobs and money documents have their own history elsewhere; a combined timeline across record kinds.
