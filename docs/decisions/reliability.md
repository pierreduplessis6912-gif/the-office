> **Status:** unaudited. **Verified:** 2026-12-25 (against `tools/sent-once.test.js` and `app/test/sent_once_test.dart`; not on a real phone with a real dropped signal). **Owns:** `worker/src/watch.ts`, `worker/src/shared-rows.ts`, `app/lib/features/settings/backup_page.dart`, `worker/src/sent-once.ts`, `worker/src/app-problems.ts`, `app/lib/data/sent_once.dart`, `app/lib/data/problem_report.dart`, `app/lib/core/ui/trouble.dart`.

# Reliability: the safety net

Pierre, 2026-12-25: "prioritize look and feel, user experience and reliabilty ... I am assured that it works and it works well. I want that peace of mind for the office". On his "Yes" (19:04) the first step is a safety net: nothing is done twice, words are kept when the signal drops, and what breaks reports itself.

## Sent twice, done once
**Before.** Only uploads carried a key. Everything else sent from the app (a change, an approval, a sentence to the orb) did not. When the connection dropped after the request had arrived, trying again made a second card.

**Now.** Everything the app sends carries a key (`X-Sent-Once`, `app/lib/data/sent_once.dart`). With no answer it is sent again by itself with the same key (after 1 and 2 seconds; longer while the engine says it is still busy). The engine gives a repeat the first answer and does nothing again (`worker/src/sent-once.ts`, behind the sign-in and permission gates).
- The key counts only together with the session, the address and the exact words. Another person never gets the kept answer, and a corrected form is a new request.
- Answers are kept in the business's own database for a day. A failure on our side (5xx) is not kept, so it may be tried again.
- A repeat is not counted, tagged or logged as a second decision.
- If there is still no answer the app remembers the key for an hour, so the person's own "try again" with the same words is the same request. Two quick taps are one request.
- Not covered: closing the app before the answer comes and then typing the same thing again. That is a new request, and its card still needs approval.

## A lost connection keeps your words
**Before.** An approval whose answer was lost said "The Office could not be reached. Nothing was changed." That could be untrue.

**Now.** The app says what it knows: "nothing was sent" only when the phone never reached the network; otherwise that the connection dropped before an answer, and that trying again does nothing twice.
- The home orb shows the words that were said, with "Send it again". The small orb puts them back in its box; one tap sends them.
- A photographed paper is kept with all its pages, with "Send it again".
- Forms already kept what was typed; that is unchanged.
- Not covered: working without signal altogether. Nothing is stored to be sent later, and voice needs a connection to be answered.

## What breaks reports itself
**Before.** A screen that broke on somebody's phone showed an empty grey box and nobody was told.

**Now.** `watchForTrouble` (`app/lib/core/ui/trouble.dart`) shows a calm line in place of the broken part and sends a report (`POST /engine/problem`, any member). A request the server itself fails on is put in the same list (`worker/src/app-problems.ts`).
- **What is sent:** the kind of error, the kind of page, the build, and which lines of our own code. **Never the error's own words:** they can hold a name or an amount. The server drops anything that does not look like that, whatever a phone sends.
- One row for each kind of problem with how often it happened, in the shared layer, at most 500 kinds.
- Read with the admin key: `GET /debug/app-problems`; on staging `converse-model-run` with models `problems`.
- Not covered: nobody is alerted by a message yet, the list has to be looked at. A crash that takes the whole app down before it can send is lost.

## A fault, reported by a person
Pierre, 2027-01-01: "Report an issue with a screenshot... any screenshots on the app pops up with report a fault?"
- Android 14 and later tells an app that a picture was taken of it, and never gives the picture. So the app draws its own of the same page (`app/lib/features/faults/fault_catcher.dart`) and never looks among the person's photos. One quiet bar, "Something wrong here? Report it", goes by itself after nine seconds.
- What goes, and only when they press send: their words (typed or said), the picture with the spot circled, the page, the pages before it, the build, and what the server last refused with its reason.
- It holds names and amounts, unlike what reports itself. So the picture lies in the business's private vault and the row names its business (`worker/src/fault-reports.ts`); somebody on the team reads their own, whoever runs the business reads all of them and says how far they are. Nothing of it is logged, and nothing of it ever goes into the public repository.
- Settings, "Reported faults": the list, and the way in on a phone that does not tell. "Share it" hands the picture and the words on through the phone's share screen.
- The phone's own half is written when the app is built (`patch_android_manifest.py`, MainActivity). Not proven until a real phone tries it. Not built: reading the reports from outside the app, and telling somebody by notification that theirs is fixed.

## A backup that holds for years
Pierre, 2027-01-01, on making The Office ready for his own business: "Okay great lets start getting ready". The daily copy was tried on a made-up business of five years with a quote a day (142,000 rows, 300 photos). It worked that day, and would have let him down in five ways.

| Found | Now |
|---|---|
| A table over 19 MB was refused, and with it the whole backup, every day from then on. The events reach that in about five and a half years with a quote a day, in two with three a day. | A table goes up in parts of at most 1 MB of text (4 MB ran a restore out of a 24 MB memory), so there is no size at which it stops (`PART_TEXT`, `worker/src/backup.ts`). A manifest with parts says version 2, which older code refuses instead of bringing back half. |
| Every photo was fetched from storage again every night, twice asked for, only to count it. | The mirror is listed once, and a file is counted by its name and size: a file never changes once written. Only new ones are copied. |
| People work while the copy is made, so it could hold half of something. | What was written is read back from storage and must give exactly what the business has afterwards. If not it is taken again, up to three times, and then refused rather than kept. |
| The team's sign-ins, invitations, plan payments, the business card, and the short links customers hold live in a register all businesses share, and were in no backup. A restored business would have been complete and closed. | They are in the snapshot (`worker/src/shared-rows.ts`). Going back only ADDS what is missing. It never changes or removes a row, and refuses one that names another business. |
| A restore of that business took 20 seconds of processor time on a fast machine. The platform stops at 30. | `[limits] cpu_ms = 300000` in `worker/wrangler.toml`, the most there is. The rehearsal deployment has the same in `staging.yml` (on Pierre's word, 2027-01-01). |

Measured after: a copy 14 s, a restore 29 s, every row the same. A business four times as busy (7,300 quotes, 561,000 rows, 146 MB of text, in 110 MB of memory): a copy 61 s with 37 s of processor time, a restore 124 s with 89 s, every row the same. So without the longer limit a business of that size would be cut off; the health report warns at 150 MB (`SNAPSHOT_WARN_BYTES`). **Not done:** a copy outside Cloudflare (a decision for Pierre); a restore of this size on Cloudflare itself. Held by `tools/backup.test.js`.

**The notes store shows a change late (2027-01-02).** The first rehearsal in the Kulooma account ended a restore with "notes: 1 in the source, 0 in the target": the note had been deleted by another restore 70 seconds earlier and written back a moment before the check, and Cloudflare's notes store still showed the old state (taken from the timing; the lag itself was not measured). A restore now looks at the notes again for up to two minutes before it believes such a difference (`notesSettle`, `worker/src/backup.ts`). A note that never appears is still a failed restore.

## It tells you when something stops
Until now a failed backup was known to GitHub, by email, for one business. Every hour, after its own work, a business looks after itself (`worker/src/watch.ts`) and tells the phones of whoever runs it when:

- 30 hours went by without a copy;
- the work it does by itself every hour has failed for more than six hours;
- three or more requests failed on our side within an hour.

It is said when it starts, once a day while it lasts, and once more when copying works again. No error text goes to a phone. If no phone was reached it is tried again the next hour. The same stands under **Settings, Your backup**, with the last copy, how many are kept and the oldest; a notification opens that page.

The next hour is now armed before any work begins. It was armed afterwards, so work cut off for its memory or its time would have left a business with no next hour, and no copy ever again. A copy that was cut off is written down as failed.

**Not covered:** the whole of Cloudflare being down, when nothing of ours runs. The GitHub check from outside stays for that. Held by `tools/watch.test.js`, `tools/business-object.test.js`, `app/test/backup_page_test.dart`.
