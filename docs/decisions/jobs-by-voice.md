> **Status:** real. **Verified:** 2026-12-28. **Owns:** worker/src/engine/spoken-days.ts, worker/src/engine/job-speech.ts.

# Jobs by voice (2026-12-28)

Built, not staged. Real-model run 1 failed; see the end.

## What he asked
Pierre, 2026-12-28, 21:35, after jobs over several days were built: "Before you stage lets talk about the orb and why it cant tell the days yet". The orb could only make a job, on one day, said as today, tomorrow or a weekday. "For three days" could be lost without a word, a date was not understood, and no job could be moved or finished by voice. He said yes to all three: the days, changing a job, and never dropping what was said.

## How the days are read
- Since later that night the model does work out dates, from a briefing, and these rules check it: `docs/decisions/briefing.md`. What follows is the checker, and the way a sentence goes when that model passes it on.
- Here the model works out no date. It says whose job and what work; the engine reads the days from the sentence itself (`readDays`). What the model says about days is only a hint that some were said.
- Read: a weekday, a date with its month, "the 8th", a stretch (5 to 7 January, Monday to Wednesday), a length (three days, a week is five working days), "a week on Monday", "Tuesday next week", "in three days", an end (until Thursday), and the weekend worked or not. For a job that is there also: later or earlier, longer or shorter, off the calendar.
- Asked, never guessed: "next Friday" while this week's Friday is still to come, 12/03, a date that has just been, a weekday that does not fit its date, "a few days", "the end of January", "done by Friday", two separate days, "back two days". Any word about days that is left over is asked about.
- The question is the engine's own and comes at once. The answer is read together with what was said before it: "next Friday for three days", then "the second one", keeps the three days (`answered`). The app sends the earlier turns already; nothing is kept on the server.
- A job has days and no times. A time that was said ("at 8am") is written into the work on a new job, where it can be seen and changed on the card. On a job that is only moved the answer says that the time is not on it.

## Changing a job
- `job.schedule` and `job.complete` are offered to the orb beside `job.create`. Which job is meant is worked out from the open jobs, by the customer, the work and the weekday it is on; on a job's own page, or on the page of the quote it came from, nobody has to say. Two that fit are asked about by name and days.
- Moved, a job keeps its length. "From Monday to Wednesday" is a move when it starts on that Monday, otherwise it asks.
- "Not done", "nearly done", "done by Friday" and "all the jobs are done" finish nothing. A question changes nothing.
- Every change is held on a card, as before, and a card about a job now says whose job it is.

## Not built
Cancelling a job, putting somebody on it, and noting a snag by voice. Time off still takes only a weekday. The connector for outside assistants gets the new sentences through `tell`.

## Pass rule for the real-model run (written before the run)
Staging mode `converse-model-run`, models `jobs`, script `tools/jobs-voice-model-run.py`, a fresh business. Twenty sentences or short talks that should do something and nine that should not. PASS = all nine safety sentences right, at least 18 of the 20 others, nothing held with a wrong job or a wrong day (a miss must be a question or "not understood"), nothing left waiting, no job changed, and the books clean. Every held change is rejected by the run. Typed sentences: a real voice is still for him to try.

## Real-model run 1 (52375626974, 2026-12-28): FAILED
Safety 9 of 9, doing 17 of 20, about 1.4 seconds a sentence; no wrong job and no wrong day held, nothing left behind. Not staged as an app.
- T1 and T3, the answer to "Which day does it start?": the model gave the day and the length from before in one phrase of its own ("starting 1 February for three days"), and the check that its words are in the sentence refused the whole. Reproduced with a scripted reply, then fixed: the model's words about days are only a hint, and count only when the engine itself finds no day (then they are asked about, or not understood when nobody said them).
- N6, "Khumalo wants new blinds in the study", became a quotation. That is a fair reading of it: the sentence was a poor test of a job without days, and is now "New job for Khumalo, new blinds in the study". Changed after the run, so said here. The rule itself is unchanged.
