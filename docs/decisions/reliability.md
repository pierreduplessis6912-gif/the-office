> **Status:** unaudited. **Verified:** 2026-12-25 (against `tools/sent-once.test.js` and `app/test/sent_once_test.dart`; not on a real phone with a real dropped signal). **Owns:** `worker/src/sent-once.ts`, `worker/src/app-problems.ts`, `app/lib/data/sent_once.dart`, `app/lib/data/problem_report.dart`, `app/lib/core/ui/trouble.dart`.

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
