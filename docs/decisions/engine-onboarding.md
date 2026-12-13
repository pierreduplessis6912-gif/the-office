> **Status:** unaudited. **Verified:** not yet (a plan; nothing here is built). **Owns:** none.

# The engine's onboarding journey and the persistent assistant (scoped 2026-12-12, rewritten 2026-12-13)

> **Rewritten 2026-12-13** against `ui-target.md` (the UI Pierre chose), `orb-conversational-bi.md` and `app-architecture.md`. The first version (2026-12-12) was written against the July Design Constitution alone and proposed a starting checklist and an always-docked nudging orb; both are dropped. Pierre's go-ahead for this rewrite: "Yes" (2026-12-13).

**Decided (Pierre, 2026-12-12):** the legacy system stays out of it. Before anything is merged, the engine needs the COMPLETE onboarding journey, and that surfaces UI work. This file scopes both; it builds nothing. The older legacy design is `ONBOARDING_JOURNEY.md` (still a source for the showcase ideas below).

## What is true today (checked 2026-12-12)
- The only route into engine mode is the staging-only `provision-sample` (`worker/src/engine/admin.ts`, needs `ENGINE_REHEARSAL=1`, which production does not have). No import, no first-run, no way for a real business to start on the engine.
- The app's own screens call legacy routes; the engine app is a separate entry point (`app/lib/engine_main.dart`: orb, typed question, answer card, approval card, about 30 rooms). The staging web preview shows it.
- Legacy onboarding (progress record, CSV imports, business creation workflow) exists on the server for legacy businesses only and is not carried over.

## The decision that keeps this small: a new engine business starts empty
The pilot is a NEW business created in engine mode from the first moment. Nothing is migrated from a legacy business (Zululand stays on legacy and untouched). That removes the migration plan from the path to merge; it stays parked.

## The journey, as the owner meets it
1. **Sign in, land in the engine.** Sign-in tells the app the business's mode and opens the engine app; no legacy screen is ever shown for an engine business.
2. **Welcome (once).** One screen: the orb, "Hello. I'm The Office.", one sentence on what it does and that it records only what the owner approves, and one question: the business name. No tour.
3. **Setup arrives one item at a time, in Needs you.** There is no starting checklist. Each setup item is a short conversation, offered when it becomes useful and skippable: business profile (name, VAT number, address, logo), people and their roles, customers, suppliers, products or materials, bank account, opening balances (what customers owe, what is owed to suppliers, stock on hand). An item is DONE because the business's own records say so, never because a flag was ticked (the legacy design's rule, kept). Imports (a CSV of customers, suppliers, products) arrive as HELD PROPOSALS the owner approves, with the header matching shown, never silently applied. The embers carry the glow; nothing interrupts.
4. **Try it now.** Things the orb can answer on day one with no data are offered as examples when the orb is first tapped (a quotation for a made-up name, "what is my cash position?" showing honest zeros, "forget that"), not as a tutorial. Milestone tips appear only once relevant (after the first quotation: you can photograph a written quote) and ride in the morning note or the Needs you list, in the same quiet voice. The setup items and the tips are ONE list with two triggers, as the legacy design decided.
5. **Never a wall.** Talking works at every point; setup is additive and can be skipped and recalled by asking. A new business sees empty rooms that say honestly that nothing is recorded yet (the empty-state design is open in `ui-target.md`).

## The persistent orb (scoped tap and talk)
The persistent orb is the small orb on every screen except home, mounted once above the navigator. It is tap and talk, scoped to the page, and it carries conversational BI (`orb-conversational-bi.md`). It does not offer, nag or dock at an edge. The Clippy reference is kept for its discipline, not its behaviour; the rules that survive:
- **The Office speaks rarely and only with something concrete.** Anything unprompted goes through an ember brightening or the morning note, never a dialog or a bubble. Each names its evidence.
- **A dismissal is remembered.** Dismiss the same kind of item twice and it stops until asked; the owner can switch unprompted items off, and the orb still answers when asked.
- **It never blocks.** It hides when the keyboard is up or a form is open and never covers the approval card.
- **It never acts alone.** An answer may offer an action; the action becomes a held proposal and nothing is recorded without approval.
- **One voice, one name.** No separate agents shown.
- **Accessible:** respects the reduced-motion setting (`app/lib/accessibility.dart`), full screen-reader labels, works one-handed (Pierre builds from a phone).

## Blocks, in order, each proven before the next
- **O1. The way in.** A guarded admin route that creates a NEW engine business (object, owner membership, mode set, `eng_config`), idempotent, refusing any business that already has legacy data or already exists, existing in production (it is the production door, so it needs Pierre's word each time it is used, the same as staging runs). Tests first: refuses a legacy business with data; creating twice changes nothing; the owner can sign in and read; a second business cannot see it. Evidence on staging with a real object. **Built 2026-12-13, proved in CI and on staging (run 49131614175):** `docs/decisions/engine-start.md`, `tools/engine-start.test.js`.
- **O2. The app on the engine.** Sign-in reads the mode; an engine business opens the engine app, restructured as in `app-architecture.md` (core, data, features; CI rules first; the repository and cache on two rooms as the pattern). The warm daylight look and the home screen of `ui-target.md`, with the "Everything" door to the existing rooms. CI compile check plus the web preview.
- **O3. First run and setup.** The welcome screen and the setup items in Needs you, derived from records, the import proposals (customers, suppliers, products first; opening balances after), skip and recall by asking. Tests: each item turns done from data; an import is a proposal and changes nothing until approved; skipping everything leaves a working business.
- **O4. Try it now and the tips.** The day-one examples and milestone tips as one list, with the conversation entries generated from the capability definitions (block 2's method).
- **O5. The persistent orb.** The overlay with page tags on five screens (invoice, quotation, customer, job, payment), tap-and-talk, then the scoped answer (slice 1 of `orb-conversational-bi.md`), with the unprompted rules above enforced in code and tested (a rate cap, a dismissal memory, never during input). Speed budgets from `app-architecture.md` apply.
- **O6. The journey proof.** A staging story from an EMPTY new business: sign in, welcome, profile, import customers and suppliers, a first quotation through to a payment, one scoped orb question on the invoice, with the books check green, run once through the real routes and once with a real model reading the sentences. Then Pierre uses it on the staging preview, and only then does the pilot start.

## Merge condition (new, replaces "gates closed" as sufficient)
The three go-live gates are closed (recovery, post-deploy check, security review), but merging also waits for O1 to O6. Merge stays Pierre's word.

## Not in this scope
Migrating any legacy business; WhatsApp, email and SMS doors (parked or awaiting a number); a PDF viewer; proactive server pushes; the legacy app screens; the later slices of the orb's BI (own-history comparison, supplier price change, rule-based suggestions, follow-ups, unprompted morning-note items), which follow O6 unless Pierre moves them up.
