> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# The SMS door (2026-12-07, block 3 of docs/BLOCKS.md)

**Status:** BUILT and tested in CI (`tools/engine-sms.test.js`, 15 checks, four deliberate breakages caught). Not connected to a real number and not run on staging: that needs an SMS provider account and a number, which only the owner can set up (see "Connecting the number").

## Why
A customer's text to the business number should land in the inbox on its own, matched when it is certain and asked about when it is not, the same as an email and a WhatsApp message.

## What was decided (architect's call, on "best practice and move on")
1. **One provider shape: Twilio's webhook, called at `/channels/sms`.** Twilio, and the aggregators that copy its webhook, POST the text as form fields and sign the call (`X-Twilio-Signature`: base64 of HMAC-SHA1 with the account's auth token over the public address followed by every field's name and value, fields sorted by name). A provider that signs differently needs its own small door; nothing else changes. Choosing the provider is the owner's, and South African coverage for inbound numbers differs by provider, so this door asks only for that shape.
2. **Same rules as the WhatsApp door.** The door is open without a session, so it proves itself: no signature, a wrong one, one made for another address, or fields changed after signing are refused before anything is read. It decides nothing about the business: it hands the text to the inbox (`addMessage`, channel `sms`), which matches only on the sender's own number on file. A stranger waits for a person.
3. **A text sent twice is kept once** (its `MessageSid`, the same per-channel number as WhatsApp's).
4. **A sender must be a full international number** (`+` then digits). A local number is refused, never guessed at, because a wrong guess would match the text to the wrong customer.
5. **Pictures are a line saying so** ("[2 pictures came with this text, not kept yet]"), never pretended kept. A text for another number is answered and ignored so the provider does not send it again. A text the inbox refuses is answered ok; anything else is an error so the provider sends it again.
6. **One business per deployment.** Three settings belong to one business's worker: `SMS_AUTH_TOKEN`, `SMS_NUMBER`, and `SMS_WEBHOOK_URL` (the exact public address the provider is told to call, because it is part of what is signed). With any missing, the door answers "not set up".

## Connecting the number (the owner's steps)
With a provider that uses Twilio's webhook: get a number that can receive texts, set its incoming-message webhook to `https://<the business's worker>/channels/sms` (POST), and set the three settings on the worker. The address in `SMS_WEBHOOK_URL` must be character for character the one the provider calls.

## Not in this slice
Sending (every text here is incoming), keeping a picture, other providers' signing schemes, and a text arriving in a business that has two numbers.
