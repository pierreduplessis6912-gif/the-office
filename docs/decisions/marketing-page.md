> **Status:** unaudited. **Verified:** 2027-01-01 (against `worker/src/engine/marketing.ts`, `worker/src/engine-post.ts`, `tools/engine-marketing.test.js` and `app/test/marketing_test.dart`). **Owns:** `worker/src/engine/marketing.ts`, `worker/src/engine/post-ask.ts`, `worker/src/engine-post.ts`, `worker/src/post-link.ts`, `worker/src/post-page.ts`, `app/lib/data/marketing.dart`, `app/lib/features/marketing/marketing_page.dart`.

# Marketing: every finished job, the stop on the path, and what a post brings in

## 1. What Pierre decided
2027-01-01, 12:00: "one thing you mentioned on marketing was tracking responses, is there a way back into a recent job thats less cumbersome". A finished job was five taps away. 12:03, in place of a list of done jobs under Jobs: "I suggest a marketing page, all jobs go there when done, marketing gets a spot on the path as well, even if no marketing was done its still there".

## 2. The Marketing page
- A room of its own. A job is on it because it is done, and for no other reason; nobody puts it there or takes it off. The last one done stands first.
- Three groups: ready (the customer said yes, there is a photo, nothing was posted), not yet (why not stands on the card: no photo, not signed off, not asked, kept private), shown (and where). A tap on the card opens the job, which makes this the short way back to one that was just done; the button opens the post when it may be shown.
- Where a job stands is derived from its photos, the customer's word and what was posted. Nothing is stored for it.
- At most sixty of each group are listed, and the page says how many more there are.

## 3. The stop on the path
- Marketing is the last stop on "Quote to paid" and the last step on each customer's own path. It is always there, also when nothing was shown.
- It stands beside the money: it carries no amount, never counts in what is still to come, and is never the question a path asks. So a customer whose last payment is out can stand at both.
- On the line stand the jobs finished in the last thirty days, and any older one that is ready to show.

## 4. The link in a post, and who asked
- A post on Facebook or WhatsApp carries an address of its own (`/p/oak-vinyl-…`), one for each job and each place. It can only be made while the customer's yes stands. Instagram gets none: a link in its words cannot be tapped.
- Behind it: the first photo from before and the first from after, what was done without the customer's name, and a name, a phone number and what they need. Nothing else of the business or the customer is there. When the customer changes their mind the photos are gone from it at once; whoever taps can still ask.
- What they ask waits as an ordinary new lead for a person to approve, with "Post on Facebook: …" as where it came from, and the phones of whoever makes quotes are told. A field no person can see catches robots; the same number twice in a day is there once; thirty in a day is the most.
- The page counts how often it was opened (not the robots that draw a preview), and nothing about who opened it. From a request on, it is followed: the lead, the customer they became, the quotations made for them from that day, and the money that came in on those. Money shows only to whoever may see what is owed.

## 5. Not built
- Likes and comments, and requests made in a comment: they need Meta's approval of the app.
- Saying by hand that somebody who phoned came from a post.
- Opening a job by its customer's name through the orb ("open Koos's job").

## 6. What the first try on the phone found (2027-01-01)
"Marketing page is empty". The staging run had switched new abilities on before the business itself was on the new code: it was told there was nothing new, and the page was refused. Now new code switches on what it brings at the first request it answers, on staging only; on production a person still does that. The page also says the reason when it cannot be read, in the engine's words.
