> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# The inbox: what arrives, and where it belongs (2026-12-02, block 3 of docs/BLOCKS.md)

**Status:** BUILT and tested in CI (`tools/engine-inbox.test.js`, 37 checks, four deliberate breakages caught). Not yet run on staging. Channel adapters (a real WhatsApp, email or text feeding it) are NOT built: the door below is what they will call.

## Why
The owner's day arrives as messages: a WhatsApp from a customer, an email from a supplier, a text, a missed call, a photo. Today the engine keeps what the owner SAYS (memory) and what he DOES (documents), but not what ARRIVES. Without it the Office cannot know what a customer asked for, and cannot answer "what did Mokoena send?".

## What was decided (architect's call)
1. **A message is a recorded fact.** One `message.received` event plus one `eng_message` row, in the words it arrived in (only blank lines are tidied). Nothing is edited. Channels: whatsapp, email, sms, call, voice, photo, app; direction in or out.
2. **Where it belongs is a separate, later fact.** `message.matched` plus an `eng_message_match` row; the newest row is the current match, the earlier ones stay in the history.
3. **The engine matches only on what is certain.** The sender's own phone number (compared on its last nine digits, so +27 82..., 082... and 27 82... meet) or email (lower case) is exactly ONE customer's or supplier's on file; and a job the message itself names ("job 12", "job #12") that belongs to that customer. A number two parties share is never guessed. A sender known only by name is a SUGGESTION shown to a person, never recorded as a match.
4. **A person decides the rest** (`POST /engine/inbox/match`, basis "person", attributed). It is direct, not held: it records where a message belongs and changes no figure, like memory.
5. **Seeing is derived.** A message matched to a customer or supplier is seen only by someone who may see that record; an unmatched message only by whoever manages the business; a hidden message answers like a missing one. The count of messages still waiting for a person is part of every answer.
6. **No model decides any of this.** Matching and finding are plain code. The assistant can be asked "what did Mokoena send?" or "what messages are not matched yet?" (`inbox.find`, declared in `speech.ts`).
7. **Two additive tables** (`eng_message`, `eng_message_match`, migration 0013), declared as fact tables. A customer's messages also appear in the customer's history.

## Door
`POST /engine/inbox {channel, direction?, fromName?, fromAddress?, subject?, body, receivedAt?}` (any member; direct and attributed). `GET /engine/inbox?party=&job=&status=matched|unmatched|all&channel=&q=&limit=`. `POST /engine/inbox/match {messageId, partyId, jobId?}`.

## Not in this slice
- Channel adapters: email, WhatsApp and SMS are all built (see `email-adapter.md`, `whatsapp-adapter.md`, `sms-adapter.md`).
- Email attachments in the app (they are kept and served from 2026-12-07, see `email-adapter.md`; the app lists none yet). The voice note or photo kept with a message IS served back from 2026-12-06: `GET /engine/inbox/file?messageId=N` (engine-capture.ts, through the read `inbox.file`), for a member who may see that message; a hidden message answers like a missing one. The app shows a photo from the inbox menu ("See the photo"); a voice note has no player yet. Capture-to-inbox itself is built: see `capture-to-inbox.md`.
- Search by meaning (this is words, any case, every word present).
- An app screen for the inbox.

**Needs attention.**
Each received message still matched to nobody is listed in "what needs my attention" (kind `message_unmatched`, one item per message, newest first, at most 20), only for a viewer who may see unmatched messages (the owner). It leaves the list when a person matches it. Derived on every read; nothing is stored.

## Voice notes can be played back (2026-12-07)
The inbox row of a kept voice note offers "Play the voice note": the app fetches the file from `GET /engine/inbox/file` (the engine decides who may hear it) and plays it on the phone (`audioplayers`, behind `lib/engine/voice_player.dart` so tests use a recorded player). Playing records and sends nothing. CI-checked only (no local Flutter SDK); it reaches the phone only after a merge to main.
