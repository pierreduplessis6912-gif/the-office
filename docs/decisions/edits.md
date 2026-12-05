> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# Correcting a lead, a service case, a vehicle or tool (2026-12-06)

**Status:** BUILT and tested in CI (`tools/engine-edits.test.js`, 18 checks, five deliberate breakages caught). In the app as a "Correct details" action on each row (2026-12-06); not spoken.

## Why
A typo in a lead's name or a wrong service interval could only be fixed by closing the record and starting again. The records are made by one event and were never changed afterwards; corrections need to be recorded the same way, as facts, with the old details still in the history.

## What was decided (architect's call)
1. **One correcting event per record kind:** `lead.edit`, `case.edit`, `asset.edit` (events `lead.edited`, `case.edited`, `asset.edited`). Each is HELD for approval like every other write and needs the job permission.
2. **Only what changes is recorded.** The event names the record and just the fields that change; the current details are derived by folding the events in order (the same way a lead's stage is). The earlier details stay in the history.
3. **Checked exactly as when the record is made.** The same rules run on each changed field (a name that is only "new lead" is refused, an email must look like one, a service interval is 1 to 3,650 days).
4. **What can change.** A lead: name, phone, email, source, what they want, the rough value. A case: what is wrong and the site. A vehicle or tool: name, kind, number, service interval. A case's customer and job, and an asset's first-on-the-books date, cannot be changed here.
5. **Nothing is cleared.** A field is replaced, never emptied.
6. **Closed records are closed.** A won or lost lead, a resolved case and a retired asset are not changed. A name cannot be changed to another open lead's or active asset's name.

## Not in this slice
Saying a correction by voice (no sentence entry), clearing a field, moving a case to another customer.
