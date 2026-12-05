> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# DECISIONS: capture to inbox

Written 2026-12-05. Voice notes and photos can now be filed as inbox messages.

- **Only on the person's word.** `POST /engine/capture/audio` and `/engine/capture/photo` accept `intent=inbox` (documents are not offered). Without it nothing changes.
- **Never acted on.** The transcript or the picture's reading is kept as the message body and is NEVER given to the interpreter, so words inside a note or photo cannot make a held action.
- **Linked.** The message's event carries the `captureId`, so the file and its row stay attached (provenance).
- **Matching is a person's act.** Optional `partyId` (and `jobId`, which needs a customer) on the form match the message through the existing match path. Whole numbers only, checked before anything is stored. If the match is refused (unknown customer) the message is kept unmatched and the answer says why. No guessing a customer from what was said.
- **Honest when not understood.** An unheard note is filed labelled "could not be heard"; an unread photo is filed as "not yet read".
- **App:** the assistant panel has "Voice note to inbox" and "File a photo in the inbox" buttons that send `intent=inbox`; a `filed` answer is shown as kept. Each button first asks "Who is it about?" (a customer, or "No customer yet"); the person's choice is sent as `partyId`, so a chosen customer is matched by that person and "none" waits in the inbox. Checked by CI only (no local Flutter).
- **Not built:** serving the file back from a message, choosing a job at capture time, document filing.
