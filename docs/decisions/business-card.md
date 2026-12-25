> **Status:** unaudited. **Verified:** 2026-12-24 (against `worker/src/engine/card.ts`, `worker/src/card-page.ts`, `worker/src/card-link.ts`; the three designs looked at in a browser, not on a real phone). **Owns:** `worker/src/engine/card.ts`, `worker/src/engine/card-capability.ts`, `worker/src/card-page.ts`, `worker/src/card-link.ts`, `worker/src/engine-card.ts`, `app/lib/features/card/card_page.dart`, `app/lib/features/card/card_face.dart`, `app/lib/data/business_card.dart`.

# The business card

Pierre, 2026-12-24, 23:20: "Lets build the business card as a template that any new business can customize during onboarding."

## 1. What a business card is here

A small page a business sends instead of a paper card: its logo and name, what it does, and buttons to call, message, email, find and save it to the phone's contacts. Three designs (clean, bold, dark), the business's own colour, no script, nothing loaded from anywhere else.

- **One truth.** The name and address are the business's details; the logo, colour, phone, email and website are the ones its invoices use. Changing one changes both. Only what a card says besides is kept for it (`business.card_set`).
- **It has one address for good,** `/c/sample-floors-k7mq2xp9wd`, whatever the business is called later. The code is in the shared database; opening it is a request to that business signed for five minutes and that page only.
- **Private until switched on,** and gone as soon as it is switched off. It needs a name and one way to be reached.
- **The business address is off unless asked for:** for many it is their home.
- **Changing it is held and approved** like every other change, by whoever manages the business. Anybody in the business may send it, field staff too.

## 2. The business card while setting up

- After the welcome has the business's name, it offers the card at once: "Make my card" or "Not now".
- It is the second setup step, as soon as there is a name, and done when the card can be opened. Later it is under Settings, and the orb opens it ("open my business card") or changes its words ("put on my business card that we work in Zululand").
- **Words to start from** for eight trades, so nobody faces an empty page. Nothing of them is on the card until the person saves it.
- This changes onboarding, which was frozen at O6, on Pierre's word above.

## 3. Not built for the business card

- How often it was opened or saved. A link to it in the invoice message or on the PDF. A photo of the person or of work done. Its own web name.
- It says South African numbers (+27) until businesses have a country (`claude/COUNTRY_SETTINGS.md`).

## 4. Every customer link on the staging phone business was dead

Pierre sent the card to himself on WhatsApp: plain text and a link, no card, and the link said "This card is not available". His invoice links did the same.

- **Cause (found 2026-12-25):** the front door opens a signed link only for a business in the shared register (`routing.ts`, `businessExists`). A business that signs up is put there; the staging sample business was made by an administrator and never was. The app worked because a signed-in request does not ask the register.
- **Fix:** on a rehearsal deployment only, making or refreshing a sample business also registers it (`registerRehearsal`, `debug.ts`). The next staging run does the refresh, so links already sent open again. Production is unchanged.
- **Why no test saw it:** each step was tested alone. `tools/front-door-links.test.js` now opens a card, its contact and an invoice from the short address through the real front door.

## 5. The card goes as a picture

Pierre, 2026-12-25, of the first card he sent himself: "Not really the card I was hoping for"; of the drawing of this one: "That looks so smart".

- **Send my card** makes a picture the shape of a printed card (`app/lib/features/card/card_picture.dart`): logo or first letters, name, line, person, phone, WhatsApp when it is another number, email, website, area, and a code to scan. The link goes under it. The three designs, the hidden email and the home address follow the same choices as the page.
- The same painter draws it on the screen and into the file, at one size on every phone. Long names and addresses are made smaller until they fit whole.
- It goes through the phone's own share screen (`app/lib/data/share_picture.dart`, package `share_plus`): the person picks WhatsApp and who it is for. A picture cannot be put straight into one customer's chat by a link. Where sharing is not possible, the link alone still goes.
- An unsaved change must be saved before sending, so the picture and the page say the same.
- Not proven until he tries it: WhatsApp keeping the words and link under the picture on his phone.

## 6. The printed card a business already has

Pierre, 2026-12-25: "what if a new company in onboarding has corporate stationary already can he not take a pic of his business card that becomes the business card on the phone?"

- **Already have a printed card?** on the card's screen (offered while setting up, and later under Settings): photograph it, or choose a picture or PDF from whoever designed it. The person drags a dot onto each corner and the phone makes it straight (`app/lib/features/card/straighten.dart`). Nothing but the straight card is sent.
- It becomes a fourth look, "My own card" (`design: own`, `picture`): that photo is what goes out in a chat, the picture under the link, and the top of the page behind it, with the buttons below. The other looks stay available.
- The photo is read once (`worker/src/engine/card-read.ts`, `POST /engine/card/photo`). What it says fills only places that are still empty. A phone, email or website already on record stays, and the screen says where the printed card differs. Its main colour is taken only when no colour was chosen yet.
- The photo is kept when it is sent, but nothing about the card changes until it is saved and approved.
- The printed card has no code to scan; the link under it does that work.
- Not proven until it is tried: a real card read by the real model, and dragging the corners on a real phone.

## 7. Where the business is: its details, and Directions to the door

Pierre, 2026-12-25: Directions on the card "is an awesome feature however I dont see business address field in the main business setting so the map opens as close to but not exact". True twice: the address could only be told to the orb, and maps was given words to search for.

- **Your business details** (`app/lib/features/business/details_page.dart`), first under Settings, from the card's screen, and by asking the orb: name, trading name, address, VAT, company registration, and the exact spot. "Your business and logo" is now called "Logo and documents", which is what it holds.
- **The exact spot** (`mapPin` on the business profile, "latitude,longitude") is set by standing there and tapping "I'm there now", or by pasting what Google Maps copies: numbers or a link. It can be looked at on the map before it is saved. With a spot, Directions start a route to it; without one, the address is searched for as before.
- A pasted link is read by the server (`worker/src/map-place.ts`), which follows only Google's own map addresses. A link that only says what part of the map was on the screen is refused, because that is only close by.
- A new address takes the old spot off, and the approval card says so, unless the spot is said again. The details page says it again, because the person sees both.
- The spot follows the address on the card: a business that does not show its address does not show its spot, on the page or in the saved contact.
- The phone app now asks for location, only when "I'm there now" is tapped, once, never in the background (package `geolocator`).
- Not proven until it is tried: the phone's own location, and a real shared Google Maps link.

## 8. The picture under a link, and a card that opens when it is tapped

Pierre, 2026-12-25, after trying both on his phone: "the link for quotations show only the logo, it looks a little bare. Then on the business card can we look at embedding the link on to card so tapping the actual card opens the options".

- **A photo in a chat cannot carry a link; the picture a chat app shows under a link can be tapped, and opens it.** So "Send my card" sends the link again, and the picture under it is now the card itself, in the look the business chose, with "Tap to call or save" where the photo has its code. Tapping it opens the page with Call, WhatsApp, Email, Directions and Save. "Send it as a photo" stays for where links show no picture, with the code to scan.
- **Quotes, invoices and other shared documents** get a card of their own under the link: the business's colour, logo or first letters and name, what it is and its number, and its dates. No amount and no customer name is on it: chat apps' own machines fetch it too, and the message says the amount already.
- Every link has a picture now, with or without a logo. A photographed printed card is shown whole.
- The Worker draws them itself (`worker/src/preview-picture.ts` on `worker/src/picture.ts`, about 60 ms, under 100 KB), from what is on record when it is asked, with the app's own two typefaces kept as small pictures of letters (`picture-letters.ts`, made by `tools/build/make-letters.py`). A name in an alphabet it does not have is left to the words under the picture.
- The sender's phone draws the picture, so it needs a moment before Send is pressed, and "Disable link previews" in WhatsApp must be off. A chat may keep an old picture of a link for a while; the picture's address changes with the card to shorten that.

## 9. The picture is ready before the chat is open

Pierre, 2026-12-25, 15:43: "The invoice link doesnt show a pic". The words had come under the link without it. The server answered with the right picture when asked the way WhatsApp asks, but drew it only then, his logo of 1024 x 2000 dots included. A chat app gives it a moment and then goes without. (That it was the time and not something else is the most likely reading, not proven.)

- A picture is now drawn when the link is made, or when the card's screen is opened, and kept (`worker/src/kept-picture.ts`). When the chat asks, it is only handed over.
- It is kept under a name made from everything that is on it: a new due date, name, logo or colour asks for a new one.
- A link's picture has a short address too: the link with `/picture` behind it.

Also on 2026-12-25 ("Yes" to it): invoice 54's message said "due on 14 January 2027" and neither the invoice nor its picture did. A document's own page now carries the due date of an invoice and the last day of a quotation, so the PDF, the picture under the link and the screen all say it. Only a date that was recorded is shown: where none was given, none is made up.
