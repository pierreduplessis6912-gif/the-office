> **Status:** unaudited. **Verified:** 2026-12-13 (app and worker read, nothing run; no Flutter SDK here, so every app claim about behaviour is from reading the code). **Owns:** none.

# The engine app: structure, speed and updates (2026-12-13)

**Why this exists.** Pierre (2026-12-13) asked that the Flutter code be made manageable, as another chat had flagged, and that this be the place to optimise for speed: how fast a tap answers and how fast a request comes back. The orb scope (`orb-conversational-bi.md`) makes this urgent, because a spoken question must feel quicker than digging through reports, or the whole promise fails.

## Goals, in order
1. **A tap answers at once.** Something visible changes within about 100 ms of every tap, even when the data is still coming.
2. **A room opens with something real.** Opening a screen shows the last known data immediately, then refreshes it. A bare spinner is the exception.
3. **A spoken question comes back fast.** Target: the figures within about 2 s of the end of speaking, the wording a moment later. These are targets to measure against, not promises; none has been measured yet.
4. **A person can change one screen without reading the rest.** Small files, one place per kind of code, rules a machine checks.
5. **An update reaches the phone without a rebuild ritual.**

## What the code is today (read, not run)
- The engine app is 61 files in `app/lib/engine/`, mostly one room per file, plus a 10,325-line legacy `app/lib/main.dart` the engine app does not use.
- One `HttpEngineApi` holds one reused `http.Client` with a 20 s timeout. I found no response cache in it.
- About 74 `initState` calls and 14 spinners: most screens fetch their own data when they open. Roughly 266 `setState` calls. About 11 files build their own `Scaffold` (corrected 2026-12-13; I first said 19) and screens open by pushing routes.
- `EngineOrb` (shader, any size) and `DeviceVoiceRecorder` already exist.
- A spoken or typed ask goes through the engine's interpreter (a model call) to a read, then `explain.read` (a second model call) words the result. Two model calls in a row is the likely slowest part. That is an inference from reading the route; no timings exist.

## Structure: three layers, feature-first
- `core/`: the HTTP client, caching, theme, the orb overlay, the page-scope mechanism. No screens.
- `data/`: repositories (one per area: invoices, parties, jobs, money, memory, ask) that return plain objects and own caching. Screens never call HTTP.
- `features/<area>/`: the screens and one small view model each (`ChangeNotifier`). A view model asks a repository and exposes state. A screen draws state.
- Rules a machine checks in CI: no screen file over about 400 lines; no `http` import outside `data/`; no feature imports another feature (they share through `core/` and `data/`); every repository has a fake so widget tests need no network.
- Most record rooms are alike (a list, a record, a held proposal). Build one generic room from the engine's own capability definitions, and keep bespoke screens for quotations, invoices, customers, jobs and payments only. This removes most of the duplicated code.
- The legacy runtime pieces (`app/lib/runtime/`) are ported on purpose when the home screen needs them; `main.dart` is never reused.

## Speed rules
1. **Show, then refresh.** Repositories keep the last answer per read (memory, and a small file on disk for the home screen). A room paints the stored answer at once and swaps in the fresh one. Stored answers are marked with their age so a stale figure is never shown as current beyond a short limit.
2. **Visible feedback on every tap** (pressed state, orb change, skeleton), before any network call.
3. **Warm what is likely next.** When a list loads, fetch the first few records behind it in the background; opening one is then instant. Cap the number so the phone and the engine are not flooded.
4. **One request per page.** A page's data comes in a single read (a page bundle), not four calls in a row.
5. **Reuse one connection.** Keep the single client, keep the connection alive, and compress responses.
6. **Do not block on words.** For an ask, show the figures and their sources as soon as the read returns, then fill in the wording when the second model call finishes.
7. **Skip the interpreter when the scope already says what is meant.** "What was the margin on this?" asked on an invoice page maps straight to the known measure for that page. The model is for unfamiliar questions, not scoped ones. This is the biggest single saving for the orb.
8. **Nothing is faked.** Showing stored data early, or a pressed state, is fine. Showing an approval as done before the engine has held and recorded it is not. Business facts are only ever shown as recorded when the engine says so.
9. **Measure.** The app times every tap-to-visible and request-to-answer, keeps the figures per screen, and sends them with the next request so a slow screen shows up in the engine's own logs. Budgets live in a table in this file, checked by a test against fixed fake delays.

## The orb above every screen
The orb is mounted once, above the navigator, so it floats over every screen; screens do not each add it. A screen tags itself with what it is about ("invoice 4126"); an untagged screen means "the business". The orb hides when the keyboard is up or a form is open. Tagging goes in five screens first (invoice, quotation, customer, job, payment). See `orb-conversational-bi.md` for what an answer returns.

## Updates and distribution
- Today the phone gets a new app only by installing a new APK, and engine app changes reach no phone until a merge to `main`. I found no minimum-version check.
- Proposed: a Play internal-testing track instead of a sideloaded APK; a minimum-version answer from the engine so an old app is told to update instead of failing; engine changes stay additive within a major version; Flutter and the four pinned plugins upgraded on a schedule in their own commit, with the CI build check as the gate.
- Optional later: Shorebird code push (patches Dart only, not native). Its pricing and fit are unchecked; decide after the first Play release.

## Order of work (each step proven in CI before the next)
1. Rules in CI (file size, no http in screens, no cross-feature imports) set against today's code as a baseline that may only improve. **Built 2026-12-13** (`tools/app-structure.test.js`, `tools/app-structure-baseline.json`): five rules, with seven files over 400 lines and one network file (`http_engine_api.dart`) recorded as today's baseline; the 61 flat `lib/engine/` files are frozen, so every new file must go in `core/`, `data/` or `features/`. The legacy `main.dart` is outside its scope.
2. `core/` with the cache and the timing record. **Built 2026-12-13 (CI only; the app has no local SDK):** `lib/data/read_cache.dart` (memory only, 200s only, 10-minute limit, 64 entries, cleared by every write), `lib/core/request_timings.dart`, `HttpEngineApi` keeps and times its reads, and the invoices room and the record page show a held answer at once and refresh behind it (the invoices room says "Updating…", and says when a refresh failed and the last answer stays). Tests: `app/test/read_cache_test.dart`, `request_timings_test.dart`, additions to `http_engine_api_test.dart` and `invoices_room_test.dart`. Not yet measured on a device; the timing record is kept but not yet sent anywhere. The record page has no widget test of its own for this yet.
3. The orb overlay with the tag mechanism and a stubbed answer, on five screens. **Built 2026-12-13 (CI only):** `lib/core/page_scope.dart` (the registry and the `PageTag` wrapper), `lib/features/orb/orb_overlay.dart` (the orb above the navigator, installed through `MaterialApp.builder` in `engine_main.dart`; tap opens a panel naming the page and saying plainly that talking is not connected yet; no microphone, no answer). Tagged so far: the record page (invoice, quotation and the other documents, and customers) and the job page, not yet payments. Tests: `app/test/orb_overlay_test.dart`. Not yet checked: where the orb sits against each page's own buttons on a phone screen.
4. Scoped answer, slice 1 of `orb-conversational-bi.md`, on the staging web preview.
5. Port the rest of the rooms, most used first; the generic room replaces the duplicates.
6. Play track and minimum-version check.

## Decided by Pierre (2026-12-13)
1. **Judge on staging for now.** Speed and design are judged on the staging web preview. The architecture is researched and settled first, then the app build follows.
2. **Stored data on the phone** starts with the home screen only, but is not a binding decision: the whole BI suite should eventually be covered, so the choice is reopened when that is built. Recommended default until then: keep it in memory only for anything beyond the home screen.
3. **Google Play developer account:** Pierre thinks he has one (to be confirmed before the Play track is set up).
