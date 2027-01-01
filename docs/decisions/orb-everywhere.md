> **Status:** unaudited. **Verified:** 2026-12-24 (against `worker/src/engine/page-look.ts`, `app/lib/core/page_scope.dart`, `tools/engine-page.test.js` and `app/test/orb_everywhere_test.dart`; a scripted model). **Owns:** `worker/src/engine/page-look.ts`, `app/lib/core/page_scope.dart`, `app/lib/features/orb/orb_overlay.dart`.

# The orb on every page

## 1. Why the orb was disappearing
Pierre, 2026-12-24: "the orb should be persistent on all pages or rooms and be able to answer whats on that page specifically but also anything else in general, I am seeing less and less of the persistence". He was right. A page had the orb only when somebody remembered to tag it, and only four did; every new room, list and Find had none, and on a bill or an order it said it was not connected.

## 2. What was decided on the orb being everywhere
- **Every page has it, without asking.** `OrbRoutes` watches the navigator, so a page that says nothing about itself still has the orb, asking about the business. It is absent only on Home (which is the orb), the sign-in, a dialog or a sheet, a decision (it never covers Approve), and while the page's own box is typed in.
- **A page says what it is, never what is on it.** A record gives its kind and number; a room gives its short key, whether only what is open shows, and the words it is narrowed to. No figure is sent from the screen.
- **The engine looks for itself.** `page.look` (`page-look.ts`) reads the page again through the same reads and the same permissions, so the orb never shows a person what the page would not. Amounts are shown to the model as rand.
- **The page is a hint, never a fence.** On a page a question goes to the conversation, which may look at the page or use any other read. Something to record ("spent R50 on fuel") and the quick words of a quote still go to the quick reader.
- **One bar (2026-12-31).** Pierre, of the three drawings of Home: "C. feels right". The orb no longer floats in a corner. It stands in the middle of one bar at the bottom of every page: Today, Rooms, the orb, Find, Type (`app/lib/features/orb/office_bar.dart`). The bar is drawn once, above the navigator, and a page ends where it begins, so it covers nothing. On Today the orb is Home's own; on any other page it is that page's. It waits, greyed, under a dialog and while a decision is on the screen; it makes way for the keyboard, and while Home listens and answers. Home hands it what it does (`BarWays`), so nobody signed in means no bar. Today is `home_view.dart`: the jobs of the day, a customer's yes, then one line for each thing that waits. The five lights and Everything are gone; To do and To approve are also under Rooms, because a line with nothing waiting is not shown.
- **Tap and talk**, as on Home: tap, talk, tap to finish. It can be typed too. A line of the answer opens its record, and a statement opens as a PDF.
- **One conversation.** What was said on Home is still known on the invoice it led to, for five minutes. Before, each page began again.
- The last line of every list can be scrolled clear of the orb.

## 3. What fails when a page is left out
`tools/engine-page.test.js` fails when the app names a room the engine cannot look at; `app/test/orb_everywhere_test.dart` opens every room and every list in it and fails when the orb is not there or does not know where it is.

## 4. Not built yet on pages
- The waiting approvals, the settings and what is behind them can be asked from, but the orb cannot read what they show.
- A list longer than 40 is seen as its first 40, and the conversation is told there is more.
- It does not act on "open the second one" by voice; its lines are tapped.

## 5. Opening a page by saying so
Pierre on his phone, 2026-12-24: "can we open the full debtors page". There was no such page in the new app, and the orb could not open any. Now:
- **Who owes whom** is a page in Money (`app/lib/features/money/aged_page.dart`): everybody, the largest first, how late, the papers behind each name, only what is late, and a PDF; the same for what the business owes.
- `page.open` (`worker/src/engine/page-open.ts`): the engine says which page is meant, by a short key, a customer or supplier, or a paper's number; the app opens it and the panel makes way. Only a sentence that asks for a page opens one; a question is answered. A test fails when the engine names a page the app cannot open.
- Tapping the orb with words waiting in its box sends them; it used to listen over them and say it had heard nothing.
- The box stays in sight under a long answer, and the page's own questions step aside once something was asked.
- A list too long for the model is shortened to its first entries and stays whole (`fitted`). It used to be cut in the middle, and the answer then said "there may be others behind it" about a total that was complete.
- Amounts in The Office's sentences are written as on the pages (R14,375).

## 6. What the phone found on the one bar (2027-01-01)
- "Tapping the orb on any page opens the controll panel but if you opt to type the keyboard crashes". With the keyboard the bar steps aside, and then two things went wrong: the panel was as wide as the screen with no left edge to hold to, which breaks the drawing; and it took the bar's place in the tree and was made anew with its box, which drops the keyboard. It keeps its edge now, and both have a name of their own (`orb_overlay.dart`), and the keyboard tests run with the bar there.
- A hint about Koos stood in the panel of Mr Ward. A hint is about the business: it never shows on the page of one customer, job or paper.
- "some of the pages are slightly big and you have to scroll down just a bit". Seventy-six lists still left room for an orb that floated over them, though the bar has room of its own. Taken away, and a structure rule (R7) keeps it away. The picture run writes down every page that only just does not fit (`nearly.json` on the branch `screens`).
