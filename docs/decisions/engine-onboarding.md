> **Status:** unaudited. **Verified:** not yet (a plan; nothing here is built). **Owns:** none.

# The engine's onboarding journey and the persistent assistant (scoped 2026-12-12)

> **Superseded in part 2026-12-13:** the "persistent assistant" and "journey" sections were written against the July Design Constitution alone. Pierre asked that the whole UI vision be read first; the layers and their conflicts are in `ui-vision-map.md`. Do not build O2, O3 or O5 from this file until that is settled.

**Decided (Pierre, 2026-12-12):** the legacy system stays out of it. Before anything is merged, the engine needs the COMPLETE onboarding journey, and that surfaces UI work: a persistent orb in the manner of the Clippy reference. This file scopes both; it builds nothing. The older legacy design is `ONBOARDING_JOURNEY.md` (still the source for the showcase ideas below).

## What is true today (checked 2026-12-12)
- The only route into engine mode is the staging-only `provision-sample` (`worker/src/engine/admin.ts`, needs `ENGINE_REHEARSAL=1`, which production does not have). No import, no first-run, no way for a real business to start on the engine.
- The app's own screens call legacy routes; the engine app is a separate entry point (`app/lib/engine_main.dart`: persistent orb, typed question, answer card, approval card). The staging web preview shows it.
- Legacy onboarding (progress record, CSV imports, business creation workflow) exists on the server for legacy businesses only and is not carried over.

## The decision that keeps this small: a new engine business starts empty
The pilot is a NEW business created in engine mode from the first moment. Nothing is migrated from a legacy business (Zululand stays on legacy and untouched). That removes the migration plan from the path to merge; it stays parked.

## The journey, as the owner meets it
1. **Sign in, land in the engine.** Sign-in tells the app the business's mode and opens the engine app; no legacy screen is ever shown for an engine business.
2. **Welcome (once).** The Office introduces itself in two or three sentences, says that it records nothing until the owner approves, and asks one thing: the business name. Everything after is "now, or later".
3. **The starting list.** One resumable list of steps, each a conversation and each skippable: business profile (name, VAT number, address, logo), people (team and their roles), customers, suppliers, products or materials, bank account, opening balances (what customers owe, what is owed to suppliers, stock on hand). A step is DONE because the business's own records say so, never because a flag was ticked (the legacy design's rule, kept). Imports (a CSV of customers, suppliers, products) arrive as HELD PROPOSALS the owner approves, with the header matching shown, never silently applied.
4. **Try it now.** Prompts that work on day one with no data (a quotation for a made-up name, "what is my cash position?" showing honest zeros, "forget that"), and milestone tips that appear only once relevant (after the first quotation: you can photograph a written quote). The checklist and the tips are ONE list with two triggers, as the legacy design decided.
5. **Never a wall.** Talking works at every point; the list is additive and can be dismissed and recalled by asking.

## The persistent assistant (the orb, in the manner of Clippy, minus Clippy's faults)
The orb is on every screen, docked at an edge, and is the one way in to talk, type or send a photo. It knows what the owner is looking at (the open customer, quotation, list) and offers the next sensible thing there. Rules, taken from why Clippy failed:
- **It speaks rarely and only when it has something concrete.** At most one nudge per screen visit, none during typing or speaking, none in the first minute of a session. Each nudge names its evidence ("two invoices passed 30 days: Dube, Khumalo").
- **A dismissal is remembered.** Dismiss the same kind of nudge twice and it stops until asked; the owner can switch nudges off, and the orb still answers.
- **It never blocks.** It can be moved, docked, minimised to a dot, and never covers the thing being done (the approval card always wins).
- **It never acts alone.** A nudge opens a question or a held proposal; nothing is recorded without approval.
- **One voice, one name.** No separate agents are shown; the same words everywhere (the vision's rule).
- **Accessible:** respects the reduced-motion setting (`app/lib/accessibility.dart`), full screen-reader labels, works one-handed (Pierre builds from a phone).
What stays open is its look and its motion; that is a design pass with Pierre looking at it on the staging preview, not a decision made here.

## Blocks, in order, each proven before the next
- **O1. The way in.** A guarded admin route that creates a NEW engine business (object, owner membership, mode set, `eng_config`), idempotent, refusing any business that already has legacy data or already exists, existing in production (it is the production door, so it needs Pierre's word each time it is used, the same as staging runs). Tests first: refuses a legacy business with data; creating twice changes nothing; the owner can sign in and read; a second business cannot see it. Evidence on staging with a real object.
- **O2. The app on the engine.** Sign-in reads the mode; an engine business opens the engine app (the engine shell grows to hold what the legacy screens did for the engine's capabilities: the rooms already built are the start). CI compile check plus the web preview.
- **O3. First run and the starting list.** The welcome, the list derived from records, the import proposals (customers, suppliers, products first; opening balances after), "do it later" and recall by asking. Tests: each step turns done from data; an import is a proposal and changes nothing until approved; skipping everything leaves a working business.
- **O4. Try it now and the tips.** The day-one prompts and milestone tips as one list, with the conversation entries generated from the capability definitions (block 2's method).
- **O5. The persistent assistant.** The orb docked on every screen, context-aware, the nudge rules above enforced in code and tested (a rate cap, a dismissal memory, never during input).
- **O6. The journey proof.** A staging story from an EMPTY new business: sign in, welcome, profile, import customers and suppliers, a first quotation through to a payment, with the books check green, run once through the real routes and once with a real model reading the sentences. Then Pierre uses it on his phone through the staging preview, and only then does the pilot start.

## Merge condition (new, replaces "gates closed" as sufficient)
The three go-live gates are closed (recovery, post-deploy check, security review), but merging also waits for O1 to O6. Merge stays Pierre's word.

## Not in this scope
Migrating any legacy business; WhatsApp, email and SMS doors (parked or awaiting a number); a PDF viewer; proactive server pushes; the legacy app screens.
