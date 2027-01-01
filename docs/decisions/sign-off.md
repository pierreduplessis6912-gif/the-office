> **Status:** unaudited. **Verified:** 2027-01-01 (against `worker/src/engine/sign-off.ts`, `worker/src/work-page.ts`, `tools/engine-sign-off.test.js` and `app/test/finished_work_test.dart`). **Owns:** `worker/src/engine/sign-off.ts`, `worker/src/engine/sign-off-capability.ts`, `worker/src/engine/sign-off-door.ts`, `worker/src/engine-work.ts`, `worker/src/work-page.ts`, `app/lib/data/sign_off.dart`, `app/lib/features/finished/finished_card.dart`, `app/lib/features/finished/post_page.dart`, `app/lib/features/finished/post_picture.dart`.

# Finished work: the sign-off, the rating and the post

## 1. What Pierre decided
2026-12-31: "My plan was that the sign off is tied to a google business page rating". Of the drawing: "I like that, but i wouldn't wait for sign off for money". And: "small things shouldnt hold up money, but also we hardly ever leave things to get worse". 2027-01-01: "You can include all in the next pass even the photos with the tap to share to fb, insta and whatsapp".

2027-01-01, 03:10, after trying the first version: "the sign off didnt do what we agreed on in the mock ups, go back to the screens and see whats missing". The first version was one long page with parts left out. The drawing ("What the customer sees", "What you approve") is the measure; sections 2 and 3 follow it.

## 2. The customer's page
- It is one more part of the link of the job's invoice or quotation (`…/work`), there only once the work is done. The message that carries the paper says it first, the page of the invoice or quotation leads to it with "Your work is finished", and its picture in a chat says "Your finished work". Stopping the link stops all of it.
- One question at a time, each with its own address (`/work/rate` and so on), so it works without its script: are you happy (their name, "Yes, I'm happy with it", "Something isn't right"), would you rate us, may we show it, thank you. Nobody gets ahead of the first question.
- On top the logo, or the letters of the name. They see the first photo from before and up to six from after, never those from during; the first two lie under one slider.
- What is not right is a step of its own, with a photo if they add one (at most 10 MB, a picture by its own first bytes). It waits as an ordinary snag for a person to approve, with "Mrs Ward says something is not right" and the photo on the card. Neither this nor the signature changes a figure, and neither is needed for the invoice. They can sign afterwards: "It is put right".
- The way to rate on Google is shown to everybody who said something, happy or not. That is Google's rule against asking only happy customers, and nothing is offered for it. The link is pasted once under Your business details; only an address of Google's is taken. Without it that step is left out, and the card on the job's page says so.
- "There is no option for google rating" (2027-01-01): without that link the step is left out, and only Settings said so. Now the Marketing page and the finished job both say that customers cannot rate yet, with a button: Google Maps opens on their own business, they copy its link, paste and save it. Google gives that address only to the business, so The Office cannot fetch it. Links already sent show the rating from then on.
- Whether the photos may be shown is asked of somebody who signed off, and can be changed on the page. Photos of a home are personal (POPIA), so without a yes there is no post. A member who asked them says so in their own name; a customer's own no cannot be passed by in the app.
- The last page keeps what they said, "Looking after it" and "Your warranty" (the business's own words, under Your business details, left out while empty), and the paper.
- The letter types are held by the page itself (`worker/src/page-fonts.ts`), so it fetches nothing from anybody else.
- The owner's phone is told of each. Their yes to showing is on Today under Jobs for two weeks ("Show the work at Mrs Ward?"), and opens the post.

- "The sign off seems to drown in there" (2027-01-01): the message asked for money, showed the work, asked for the sign-off and carried two links. Now one link, the last thing in it, to the finished work; what is still to be paid is said before it, and the invoice is a line with its amount on that page from the first step. Under the link in a chat stands their own finished floor. Once they signed it off, the invoice goes with its own message again.

## 3. The post
- It is seen the way each place shows it: on Facebook with its words above, before and after beside each other, and "Ask us for a quote" when the business card is on; on Instagram the finished work large with the one from before behind it, as two pictures; on WhatsApp Status one above the other, with a few words between that can be changed.
- The pictures are drawn on the phone from the job's photos, and what is seen is exactly what is shared. The words are three to choose from, made from what the work was, without the customer's name or address, and the person can change them. On Facebook and WhatsApp the address of the business card goes with them.
- One place at a time, through the phone's own share screen. The words are copied as well, because Facebook and Instagram may leave out words that come with a picture. The drawing had one button that posts to Facebook and Instagram by itself: that needs Meta's approval (section 4).
- It is noted as shown only when an app took it.

## 4. Not built
- Posting straight to Facebook and Instagram: it needs Meta's approval of the app. WhatsApp Status has no way in for an app, so that stays the share screen.
- Telling the customer that it was fixed, taking a post down when they change their mind (it must be done where it stands).
