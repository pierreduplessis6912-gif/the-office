> **Status:** unaudited. **Verified:** 2027-01-01 (against `worker/src/engine/jobs-now.ts`, `tools/engine-jobs-now.test.js` and `app/test/jobs_now_test.dart`). **Owns:** `worker/src/engine/jobs-now.ts`, `app/lib/data/jobs_now.dart`, `app/lib/features/jobs/jobs_now_list.dart`.

# The jobs that need somebody now

## 1. Three lists, and a job in one of them
Drawn 2026-12-31 and asked for on 2027-01-01 ("You can include all in the next pass"). Jobs opens on it; "All jobs" is the list beside it, unchanged.
- **To answer**: up to seven days past its last day ("Finished?"), material still on its way as it starts ("It came"), no day yet ("New day"), and a snag that waits for somebody, also on a job whose work is done.
- **Late**: more than seven days past its last day, the newest first. It needs another day.
- **Today**: what is being worked on, with which day of how many, and a snag somebody goes to fix today.
- A snag that waits for what is on its way, or for a day still to come, is quiet.
- Every card asks one thing. Finished and New day go through the ordinary approval; the others open the job.
- It is sorted by the engine each time; nothing is stored.

## 2. Rooms as tiles, and answers under their question
- Rooms: a tile for each room he works in, with the number of things in it that wait for him (the engine's needs-attention items, each counted in one room); To do, To approve, What needs attention, Calendar and Settings are a short row under them. With very large letters the tiles stand under each other.
- An answer stands under the question in a bubble, its sentence large, its figures on a card, and Close and the orb at the bottom.
