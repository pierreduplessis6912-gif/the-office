> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

> **Status:** approved by Pierre 2026-11-14 ("Approved", taken as approval with the stated defaults). **Verified:** not yet. **Owns:** none.

# DECISIONS: app-connection (how the app reaches a real engine business)

Written 2026-11-14 by the build chat, suggested step (a) of `docs/RESUME.md`. A DESIGN FOR APPROVAL: it authorises no code, no merge, no deploy, no staging run. Evidence labels: [C] code read, [T] test, [D] documentation, [I] inference, [U] unknown. Builds on `engine-legacy-coexistence-scoping.md` (option B, migrate per business) and does not change any architectural decision in it.

## What already exists [C, T]
- **One session, one business.** A signed session carries the business it was made for; the Worker forwards to that business's object and an object refuses a session made for another (`auth.ts`). Sign-in, the bearer token and roles need no change.
- **Per-business mode.** A business is ENGINE or LEGACY (`eng_config` key `mode`), never both; `engineModeGate` refuses `/engine/*` in a legacy business and legacy business writes (including `POST /messages/text` and `/files/*`) in an engine business (`boundary.ts`, `tools/engine-boundary.test.js`). The held-action lifecycle (`/actions/pending`, confirm, reject) is shared.
- **Engine routes the app could call:** about 25 reads (`/engine/receivables`, parties, quotations, expenses, purchase orders, supplier invoices, items, stock and its reports, margin and others), `POST /engine/proposals` (any held write) and `POST /engine/interpret` (the model reads a sentence).
- **A real client that nothing uses:** `app/lib/engine/http_engine_api.dart` covers only four calls (receivables, a record, propose a payment, interpret). The shell (`engine_shell.dart`) runs on recorded answers in a separate entry point (`engine_main.dart`). `lib/main.dart` (10,290 lines) calls the legacy routes only.
- **Only door into engine mode today:** the staging-only `POST /admin/engine/provision-sample` [C]. A real business cannot become an engine business.

## The decisions needed

### 1. Sign-in: no change (recommended)
Use the existing sign-in and bearer session. Nothing new to build or secure. Alternative (a separate engine sign-in) adds a second identity path for no gain and is rejected [I].

### 2. Which business, and how the app knows (recommended)
The server tells the app the mode of the signed-in business; the app chooses the shell from that. Today there is no way to ask: `GET /engine/business` is refused in a legacy business. Proposed: one small platform read (or a field in the existing sign-in or bootstrap answer) returning `mode: "engine" | "legacy"`, allowed in both modes, classified in `ROUTE_POLICY.md` and `boundary.ts`. One app build, two shells, selected per business. A legacy business sees no change at all.

### 3. What ships, and how (recommended: three stages, each on Pierre's word)
1. **Preview, no real business.** The engine shell, on the real client, against a STAGING engine business seeded by `provision-sample`, published to the existing preview alias (`engine-preview`, never production). Pierre tries it on his phone. Exit: he says it behaves.
2. **Pilot.** His own flooring business, migrated per the coexistence scope (import with a reconciliation report he has seen, snapshot first, mode flip as the last write, legacy tables read-only for a rollback window). Exit: his word after living in it.
3. **Merge to `main`.** Only after a real-platform recovery rehearsal and his explicit word. Until then the live app builds from `main` and contains none of this.
Nothing in stages 2 and 3 is started by approving this document.

### 4. How a conversation reaches the engine (recommended)
In an engine business the shell sends text to `POST /engine/interpret` and proposes through `POST /engine/proposals`; the legacy `POST /messages/text` stays refused there (the boundary already does that). The model only reads; every write is held for approval; the approval card is the existing shared lifecycle. No change to the doctrine that the engine holds the truth.

### 5. The client work this implies (listed, not started)
- Widen `EngineApi`/`HttpEngineApi` from 4 calls to the reads and proposals the shell needs, with the same rules (https only, token never stored or logged, safe path segments).
- Screens for the capabilities that have none: parties, quotations, invoices, orders, bills, expenses, stock (each a row in the capability map; the A box).
- The mode switch in `main.dart` (small, at the top) and the pending-approvals list for engine actions.
- Contract tests: the fixtures must be generated from the real engine's answers, as `tools/slice-fixtures.js` does today, so the app and engine cannot drift.

### 6. Gaps this design does NOT close (stated so they are not forgotten)
- **Voice notes, photos and documents.** In an engine business `/files/*` is refused and there is no engine capture path. The product is voice-first, so this is on the critical path to a real pilot. Needs its own design [U].
- **Exports and documents** (PDF, tax output): listed unavailable in the engine today [D].
- **Numbering continuity** from the legacy invoice sequence [D].
- **Notifications and the background jobs** the legacy app relies on [U].

### 7. Rollback
Stage 1 touches no real data. Stage 2 is reversible by restore plus a mode reset (coexistence scope). The app build can fall back to the legacy shell for a business whose mode says legacy, so a rollback needs no new app release [I].

## Questions for Pierre (each has a default)
1. Approve decisions 1 to 4 as recommended? **Default: yes.**
2. Is the preview-first order (stage 1 on staging sample data, then your flooring business) right? **Default: yes.**
3. Is voice and photo capture into the engine required for the pilot? **ANSWERED by Pierre 2026-11-14: yes, required.** Designed in [engine-capture.md](engine-capture.md), awaiting his approval.
4. May I build the mode read (decision 2) and widen the client (decision 5) tests-first once you approve, without a further question for each screen? **Default: yes, one capability at a time, map updated each time.**

## Built 2026-11-15: the mode switch and the live engine screen (Dart CI to confirm; nothing run on a phone)
`app/lib/main.dart` keeps the server's mode from `GET /auth/me` (on restore, and after a fresh sign-in) and, ONLY when it says `engine`, shows `app/lib/engine/engine_live_home.dart`: two rooms on the REAL client (what is owed; the assistant with the capture buttons for a photo, a receipt and a supplier bill, the camera or the gallery by the person's choice) and a sign-out button. Unknown, an older server, a failed read or `legacy` keep the existing app exactly as it was (the live server on `main` sends no mode, so it is unchanged). Tests: `app/test/engine_live_home_test.dart`. NOT done: a voice recording button (needs a recorder package: a dependency change, not made); screens for parties, quotations, invoices, orders, bills, expenses and stock; the pending-approvals list for engine actions; a staging preview build with this wiring (Pierre's word, stage 1). The app is not merged and nothing is deployed.

## Built 2026-11-15 (A): the voice record button (Dart CI to confirm; nothing run on a phone)
Pierre approved a new package: `record` (^5.1.2), the first dependency added for the engine screen. The assistant has a "Record a voice note" button ONLY when a recorder is given (`app/lib/engine/voice_recorder.dart` is the interface; `voice_recorder_device.dart` is the real microphone). First tap records, second ("Stop and send") sends the recording to `POST /engine/capture/audio` with a retry key; the screen shows what was HEARD and then the engine's own answer as for a typed sentence (a write is only ever held). A microphone that cannot be used, or an empty recording, says so and sends nothing. On a phone the recording is AAC `.m4a`; in a browser it is Opus `.webm` (the engine accepts any `audio/*`; whether the speech model reads webm is NOT proven). The Android manifest already carries RECORD_AUDIO (`patch_android_manifest.py`). The recorder is made only when the engine screen is first shown, so a legacy business never loads it. Tests: `app/test/engine_voice_panel_test.dart`. Voice with REAL speech is still not proven (capture proof U1).

## Built 2026-11-15 (B, first two screens): the approvals room and the expenses room (Dart CI to confirm; nothing run on a phone)
The live engine screen now has four rooms: What is owed, Assistant, **To approve** (`app/lib/engine/pending_room.dart`: every engine action waiting for a person, listed with what would be approved in the engine's own figures and what the person said; Approve and Decline through the shared held-action lifecycle; a refusal is shown in the engine's words and the action stays listed; legacy actions are not listed) and **Expenses** (`expenses_room.dart`: supplier, category, date, total and whether the VAT is claimable, read from `GET /engine/expenses`; it only reads). New client read `EngineApi.expenses()`. Tests: `app/test/pending_room_test.dart`, `app/test/expenses_room_test.dart`, `app/test/engine_live_home_test.dart`. Still no screens for quotations, invoices, orders, bills or stock (each a row in the capability map).


Fifth room, **Stock** (`stock_room.dart`, `GET /engine/stock`): quantity, what is promised, below-reorder note, value only when the engine sends one. Read only. Test `app/test/stock_room_test.dart`.

Sixth room, **Bills** (`bills_room.dart`, `GET /engine/supplier-invoices?status=outstanding`): supplier, invoice number, due date, owed and total. Read only. Test `app/test/bills_room_test.dart`.

Navigation (2026-11-15): four tabs (What is owed, Assistant, To approve, More); More lists Expenses, Stock and Bills to pay, each with a back button. New rooms go in the More list.

More list, fourth entry: **Orders waiting for goods** (`orders_room.dart`, `GET /engine/purchase-orders?status=outstanding`): supplier, number, ordered and expected dates, total. Read only. Test `app/test/orders_room_test.dart`.

More list, fifth entry: **Quotations** (`quotes_room.dart`, `GET /engine/quotations`): customer, number, issued and valid-until dates, open or accepted, total. Read only. Test `app/test/quotes_room_test.dart`.

More list, sixth entry: **Customers and suppliers** (`parties_room.dart`, `GET /engine/parties`): name, role, contact. Tapping a customer shows what they owe invoice by invoice from the existing receivables read (this is the invoices screen: the engine has no read that lists every invoice, only per customer, so no backend change was made). Test `app/test/parties_room_test.dart`.

More list, the pack rooms (2026-12-05, `pack_rooms.dart`, tests `app/test/pack_rooms_test.dart`): **Inbox** (`GET /engine/inbox`; a message nobody has matched is marked "Waiting for you" and counted), **Leads** (`GET /engine/leads?status=open`; stage, estimate and the pipeline count per stage), **Service cases** (`GET /engine/cases?status=open`; a case with nobody on it says so, with days open), **Vehicles and tools** (`GET /engine/assets`; the engine's own service state: due, due soon, overdue, or no schedule) and **Who is off** (`GET /engine/capacity`; clashes first, then time off). All five only READ: no stage, due date or clash is worked out in the app, and every change is still a held action made by voice or form and approved in To approve. Not built: tapping a row to open its record, forms to add a lead, case or vehicle (spoken entries cover the common changes), an unread badge on the Inbox.

Tap-through (2026-12-05): a matched inbox message and a service case open how that customer is doing (GET /engine/overview?party=ID, the engine's one-answer overview: what they owe, open quotations, jobs and cases, latest messages); only what the engine sends is shown and a section the person may not read is absent. Unmatched messages, leads (no customer yet) and the other rooms do not open anything. Read-only; checked by CI only.

Matching from the inbox (2026-12-05): tapping a waiting (unmatched, inbound) message asks "Whose message is this?" and lists the customers; the choice is sent to POST /engine/inbox/match as made by that person, the room reloads, and a refusal is shown in the engine's words. Nothing is guessed or suggested by the app.

Add forms (2026-12-05): the leads, service cases and vehicles-and-tools rooms each have an add button opening a form (`pack_forms.dart`: note a lead, open a service case, register a vehicle or tool). A form fills exactly the payload the assistant would (lead.create, case.open, asset.register) and sends it through POST /engine/proposals to be HELD; nothing is recorded until approved in Pending. Plain mistakes (no name, no customer, a bad number of days, a malformed date) are not sent, and the engine's own reason is shown on a refusal. Customers only are offered for a case. Each row in those rooms also has a menu of actions on THAT record, each a small form sending one held proposal: a lead can be moved along, won (a customer is chosen) or lost (a reason); a case can have an installer put on it (or taken off) or be resolved (what was done); a vehicle or tool can have a service recorded or be retired (a reason). The record's number comes from the row the engine sent. Each menu also has "Correct details" (a form where only the boxes filled in are sent, a blank box keeping what is there; the engine's `lead.edit`, `case.edit`, `asset.edit`, held like the rest; see `docs/decisions/edits.md`).

Inbox count (2026-12-06): the Inbox tile in More says how many inbound messages are waiting (unmatched, read from GET /engine/inbox?status=unmatched&limit=100, counted from what the engine sent) and shows no number when none or when it cannot be read; it is refreshed when the app opens and when a room is closed.

History (2026-12-06): each lead, case and vehicle row's menu has "History", a page listing everything the engine recorded about that one record (GET /engine/history, `docs/decisions/history.md`), oldest first with when and who, in the engine's own words.

**Which job, when filing to the inbox (2026-12-06).** After the person picks a customer for a voice note or photo going to the inbox, the app lists that customer's jobs (and only theirs) and asks "Which job?", with "No particular job". The choice is sent as `jobId` with `partyId`; the engine already refuses a job without a customer or one that is not the customer's. A customer with no jobs is not asked. Nothing is guessed from the file.
