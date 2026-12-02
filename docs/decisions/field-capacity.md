> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# Field capacity and time off (2026-12-02, block 4 of docs/BLOCKS.md, fourth piece)

**Status:** BUILT and tested in CI (`tools/engine-capacity.test.js`, 25 checks, five deliberate breakages caught). Not yet run on staging, no app screen.

## Why
Jobs already carry a date and an installer, but nothing said when an installer was NOT available, and nothing showed the week across installers. Double bookings and jobs booked on a day off were found by the owner remembering, or by the customer.

## What was decided (architect's call)
1. **Time off is a fact.** One `timeoff.recorded` event plus one `eng_timeoff` row (migration 0017) naming the installer; first day, last day and a note live in the event. Only an installer can have it, and one person's periods never overlap. `timeoff.cancelled` withdraws it, with a reason.
2. **Who is free is derived, never stored.** For each installer and day: off, free, booked (one job) or double-booked (more than one), from open jobs and time off. Done and cancelled jobs are nobody's day. A dated job with no installer is listed separately; an undated one is on no day.
3. **A clash is shown, never fixed.** A job on a day off, or two jobs in one day, appears in the read and in Needs attention (kind `capacity_clash`, next fourteen days) saying nothing was moved. Nothing is refused: booking and time off stay the person's call. No job is rescheduled or reassigned by this.
4. **Calendar days only.** Weekends and public holidays are not modelled; a person who does not work Saturdays records no job on a Saturday. A day's capacity is not a number of hours.
5. Writes are held (`timeoff.record`, `timeoff.cancel`, job permission); reading (`capacity.find`, `GET /engine/capacity`, at most 62 days, default the next 14) needs job-read. It can be asked in a sentence ("who is free this fortnight?").

## Not in this slice
- A sentence to record time off ("Themba is off Friday"): needs a date and person slot in `speech.ts`.
- Working hours, travel time, skills, a job's expected length, refusing a clash, an app screen.
