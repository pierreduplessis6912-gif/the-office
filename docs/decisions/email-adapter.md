> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# The email door (2026-12-05)

**Status:** BUILT and tested in CI (`tools/engine-email.test.js`). Not connected to a real address: it does nothing until the two settings are set and Cloudflare Email Routing sends an address to the worker.

**Parked 2026-12-06 (Pierre):** with WhatsApp, email waits. The door stays in place and does nothing until it is switched on. A Resend alternative (a free `.resend.app` address calling a signed webhook on the worker, the body fetched with an API key) was considered; it removes the domain and Cloudflare steps but still needs a deployed test worker. Neither route has been tried live.

## Why
Email is the one channel that needs no verification by a third party: the owner forwards a customer's email (or a customer writes to the business address) and it lands in the inbox like any other message.

## What was decided (architect's call)
1. **Cloudflare Email Routing hands the message to the worker** (the `email` handler). The door decides nothing about the business: it keeps the message in the inbox (`addMessage`, channel email) and stops.
2. **Only the owner's list may write.** `EMAIL_INBOX_ADDRESS` (the business's address) and `EMAIL_ALLOWED_SENDERS` (exact addresses or `@domain`, comma separated) must both be set, or every email is refused with a plain reason (the sender sees a bounce). Mail for another address, from anyone not on the list, empty, or over 2 MB is refused whole and writes nothing. The list is checked against the envelope sender, which can be forged by a determined sender: it keeps casual strangers out, it is not a proof of who wrote the mail.
3. **What an email says is data.** Never given to the interpreter, so nothing in it can make a held action.
4. **Plain words.** The first text part is kept (else the html with its tags removed); encoded subjects and names, quoted-printable and base64 are read. An attachment is NAMED in one line ("[an attachment came, not kept yet: plan.pdf]"), never dropped silently and never pretended kept.
5. **Matched only on what is certain.** The sender's own address is matched to a customer or supplier by the inbox's existing rule; a forwarded email shows the owner as sender, so it waits for a person to say whose it is (the app's match button).
6. **Once.** The email's own Message-ID is kept once (same duplicate rule as WhatsApp).
7. **Not in object mode yet.** In object mode this worker's database holds no business data, so the door refuses there.

## Connecting it (the owner's steps)
In Cloudflare, enable Email Routing on the domain, add a custom address (for example office@yourdomain) with action "Send to a Worker" naming this worker, and set the two settings. Not done.

## Not in this slice
Sending email, keeping attachments, replying from the app, object mode, checking SPF/DKIM results.

## Attachments are kept (2026-12-07)
The first five attachments of an email that arrive as base64 (the usual way, a PDF, a photo, a spreadsheet) are put in the vault under a key made from the email's own Message-ID and each file's own fingerprint, so the same email again finds the same files and is still kept once, and a replay with the same Message-ID but different bytes can never overwrite a file already kept (found and fixed 2026-12-08). The message's own `message.received` event records each file's name, type, size and key, so the fact says what arrived with it. The message line says `[an attachment kept: quote.pdf]`; anything that could not be kept (not base64, past five, or no vault on this business) is still named as `came, not kept yet`, never claimed as kept. `inbox.find` shows the name, type and size only; `GET /engine/inbox/file?messageId=N&file=K` serves attachment K (from 0) to a member who may see the message, as the type it came as, as a download, with `nosniff` and a sandbox policy, so the browser never runs it. CI-tested; not run on staging; the app (2026-12-07, CI-checked) lists each kept attachment in the inbox row's menu: an image opens in the viewer, any other kind shows its name, type and size and says this phone cannot open it yet (there is no document viewer in the app).
