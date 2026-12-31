> **Status:** unaudited. **Verified:** 2026-12-13 (written against `ui-vision-map.md`, Pierre's words of 2026-12-13 and the published prototype; nothing built; waiting for Pierre's "Yes"). **Owns:** none.

# The UI target: one design the layers can be measured against (2026-12-13)

**The look and Home changed on 2026-12-31** (Pierre: closer to a calm chat app; "of the 3 home screens C. feels right"): the lighter ground, near-black for what is tapped, red for the orb alone, amber for what waits, green for what is done, one bar on every page instead of the five lights and Everything. The colours are in `app/lib/core/office_theme.dart`, the bar in `orb-everywhere.md`. Where this document says otherwise, those are newer.

**Why this exists.** `ui-vision-map.md` found four conflicts between the design layers. This file proposes one answer to each, taken from what Pierre said and chose on 2026-12-13. It governs the engine app until Pierre changes it. The prototype is the mockup of record (https://claude.ai/artifact/FQymQ2YjDkuekK2iVcEWHU); the 2026-10-31 "orb that stays" mockup, which was never in the repo, is superseded by it.

## The look
Warm daylight: a warm paper background, dark warm ink, one red-orange orb, amber embers, a serif for the few big words and a plain sans for everything else. Not a dark screen. Dark is an option, not the default. Calm: few things on a screen, large touch targets, motion that means something and respects reduced-motion.

## The shape
- **Home** is the orb with four embers. It shows no history and no greeting copy. Its job is to be the place you come back to.
- **Embers** are quiet doors to lists, not counts or badges: Needs you, Today, Inbox, Capture. An ember glows brighter when something in it needs a person. That is all it says.
- **A list** opens from an ember. A list item opens **one document** (a room: an invoice, a quotation, a customer).
- **The small orb** is on every screen except home. It is the voice button: tap, talk, tap to finish. It asks about the page you are on, or anything else (`orb-everywhere.md`). A back arrow in the top bar goes back; the orb never goes home.
- **Typing** is a plain input beside the orb, for when talking is not possible.

## The browsing door (for people who like to look around)
The rooms and drill-downs that the staging preview has today (invoices, quotations, customers, jobs, stock, the books and the rest of the roughly 30 rooms) stay. They are the same rooms the orb's answers open, so nothing is built twice. A quiet door on the home screen, "Everything", opens the full menu; from there a person browses, filters and drills down as before. The orb is the fast way in and the menu is the second door, and both lead to the same records. Nobody has to give up browsing to get the orb, and the orb is not hidden behind the menu.

## How each conflict is resolved
| # | Conflict | Resolution |
|---|---|---|
| 1 | Home keeps nothing, or home, list, one document? | Both, in order: home keeps nothing; the Needs you ember opens a list; an item opens one document. The list is not on home. |
| 2 | What is an ember? | A quiet door to a list. Not atmosphere only, not a count, not a notification badge. |
| 3 | Conversation or rooms? | The conversation is the way in, and rooms are what it shows. An answer is a card that can open a room for evidence; follow-ups come through the orb. No separate chat screen. |
| 4 | Proactivity | Quiet and rare. The Office never interrupts with a dialog or a checklist. It brightens an ember, or says something in the morning note. Suggestions are given when the orb is asked, and the unprompted ones go in the morning note (`orb-conversational-bi.md`). |

## What an answer looks like
A card with the figure big, a plain sentence, and the records behind it a tap away. Facts and advice are kept visibly apart: advice has its own label, shows the evidence it rests on, and records nothing. Anything that would change the business becomes a held card ("Held for you", "Nothing is sent until you approve") and is approved or declined by a person. Speed rules are in `app-architecture.md`.

## First run
A single welcome screen: the orb, "Hello. I'm The Office.", one sentence on what it does and that it records only what the owner approves, and one question: the business's name. No starting checklist and no tour. Setup after that arrives as an item in Needs you, one thing at a time, when it becomes useful.

## What this changes in the onboarding scope
`engine-onboarding.md` is rewritten against this file: O2 (the app on the engine) and O3 (first run) follow the shape above; the "starting list" and the always-docked nudging orb are dropped; O5 (the persistent orb) becomes the scoped tap-and-talk orb. O1 (the way in), O4's try-it-now ideas (offered as things the orb can answer, not a tutorial) and O6 (the journey proof) stay.

## Not yet settled
1. The empty states (a new business with nothing in any list) need a design; the prototype shows only a business with data.
2. How the morning note is delivered (a notification at 06:00 exists in the legacy and engine app; its link to the home screen is undesigned).
3. The legacy "word field" and "five embers" are not carried over; whether any of the word field returns is not decided.
4. Accessibility beyond reduced motion (screen-reader order for the orb and embers, text size) has not been designed.
