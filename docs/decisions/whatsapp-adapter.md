> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# The WhatsApp door (2026-12-03, block 3 of docs/BLOCKS.md)

**Status:** BUILT and tested in CI (`tools/engine-whatsapp.test.js`, 23 checks, five deliberate breakages caught). Not connected to a real number and not run on staging: that needs the business's number registered with Meta, which only the owner can do (see "Connecting the number").

**Parked 2026-12-05 (Pierre):** Meta's business verification is not worth the trouble now. The door stays in place and does nothing until the three settings are set; nothing else depends on it.

## Why
The inbox could keep a message, but only if a person typed it in. The promise of the Office is that the owner keeps using the tool he already uses: a customer's WhatsApp to the business number has to land in the inbox on its own, matched when it is certain and asked about when it is not.

## What was decided (architect's call)
1. **Meta's WhatsApp Cloud API, called at `/channels/whatsapp`.** Meta calls that address with every message sent to the business's number. It is the one door that needs no sign-in, so it proves itself instead: every call carries a signature (`X-Hub-Signature-256`) over the exact bytes, made with the app secret, and anything unsigned or wrongly signed is refused before it is read. Without all three settings (`WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`) the door answers "not set up" and keeps nothing.
2. **It decides nothing about the business.** It turns each message into the plain words it arrived in and hands it to the inbox (`addMessage`), which keeps it as a fact and matches it only on what is certain: the sender's own number on file. A stranger, or a number two customers share, waits for a person. The event records that it came through this door (`whatsapp@channel`, contract `whatsapp.webhook`).
3. **A message Meta sends twice is kept once.** Meta repeats a call that is not answered quickly. The channel's own message number is kept (migration 0018, `eng_message.external_id`, unique per channel) and a repeat is recognised and answered as a repeat. Messages a person enters have no such number and are never merged.
4. **What cannot be kept as words is said so.** A photo, a voice note, a document, a video or a location becomes one line saying it came ("[a photo came, not kept yet] the caption"), on the photo or voice channel where there is one. The picture or sound itself is not kept yet. Status notices (delivered, read) and reactions are not messages. A message for a different number of Meta's is ignored.
5. **A failure is ours or theirs.** A message the inbox refuses is skipped so Meta does not send it again for ever; anything else answers with an error so Meta sends it again.
6. **One business per deployment.** The three settings belong to one business's own worker; the door only works in a business that uses the engine.

## Connecting the number (the owner's steps)
The number must be registered with the WhatsApp Business Platform (Cloud API) in Meta Business. A number that is already on the ordinary WhatsApp app has to be removed from it first, or a different number used. In Meta's developer console: create an app with the WhatsApp product, add and verify the number, note its **phone number ID**, and note the app's **app secret**. Choose any long random word as the **verify token**. Set the three settings on the business's worker, then give Meta the address `https://<the business's address>/channels/whatsapp` and the verify token, and subscribe to `messages`.

## Not in this slice
Sending (replies and templates; every message here is incoming), keeping the picture, sound or document (attachments are their own slice), email and SMS adapters, an app screen for the inbox, and a message arriving in a business that has two numbers.
