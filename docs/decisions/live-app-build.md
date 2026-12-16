> **Status:** unaudited. **Verified:** 2026-12-16 (written and tested here; no Flutter SDK, so the app code is proven only by the CI compile and tests). **Owns:** none.

# The live engine app and its build (2026-12-16)

**Why this exists.** Pierre agreed the scope doc's decisions A to D on 2026-12-16 and asked that the build be done deliberately for maintainability, with no return of a bloated Codemagic config.

## The live app
`app/lib/live_main.dart` starts a new app that signs in to a real business and opens the engine (`EngineLiveHome`). The earlier app, `app/lib/main.dart`, is untouched and keeps building for Zululand until it moves.
Everything the new app owns lives in `app/lib/features/auth/`, one job per file: `session_store.dart` (keep, read, forget the token), `sign_in_flow.dart` (the browser step, with the PKCE secret), `auth_controller.dart` (the only place that decides what is shown first), `sign_in_screen.dart` (the waiting, sign-in and dead-end screens), `live_app.dart` (the app). The two server calls (swap a code for a session; ask what kind of business this is) are in `lib/data/auth_api.dart`, where the structure rules keep all network code. The orb is put around every page by `live_main.dart`, because one feature does not import another. Each part has a stand-in for tests.
A business that is not on the engine never sees the engine: the person is told it still runs on the earlier app. An answer that cannot be read is treated as offline, never as the engine.

## The build
`codemagic.yaml` only calls two scripts in `tools/build/` (`android_scaffold.sh`, `build_apk.sh`); no build logic is written in it. A new app is one more workflow of the same shape. `tools/codemagic-structure.test.js` fails when the file grows past 70 lines, when a command is written inline, when two workflows repeat the same steps, or when a script is missing or unused. The GitHub Android check calls the same scaffold script, so the two cannot drift apart.
Three workflows: the earlier app (on every push to `main`, as before), the live app (by hand, own app id `za.co.websitehub.the_office_live`), and the recorded-answers demo (by hand).

## Known limits
- **Both apps answer `theoffice://`.** While the earlier app and the live app are installed together, Android may ask which one should receive the sign-in. The code is useless without the secret only the starting app holds, so the wrong choice cannot sign anyone in; the person just taps again. Fixed by giving the live app its own sign-in address when the earlier app is retired or the server learns a second one.
- **Flutter is not pinned yet.** The scripts print the Flutter version in every build log; the pin follows once a good build shows which version to hold.
- **Not yet done:** Android signing and Play internal testing (needs the Google Play account confirmed), per-device sessions and the approval step-up.

## Retiring the older sign-in, and the minimum build (2026-12-16)
Two switches on the server, both off until you say so (nothing changes on production by merging alone). `REQUIRE_SIGNIN_CHALLENGE=1` makes a sign-in that sends no challenge end with `error=update_required` instead of the session in the address; the browser cookie flows are unchanged. `MIN_APP_BUILD=<n>` is shown on `/auth/me`; an app whose own build (`--dart-define=APP_BUILD`, `app/lib/core/app_build.dart`) is lower shows "Please update" before and after sign-in. Turn the first on only after the earlier app (`main.dart`, which now sends a challenge) has been rebuilt and installed everywhere it is used.

## Per-device sessions (2026-12-16)
Each sign-in now has its own session id (`sid`), the time it was made (`iat`) and the name of the device, all inside the signed token. A sign-in lasts two weeks, not thirty days. The id is written to the business's own database when the session is made (`device_sessions`); every request only reads it. Three routes, open to every role because they touch only the caller's own sessions: `GET /auth/devices`, `POST /auth/devices/revoke` (one device), `POST /auth/devices/revoke-all` (all, or all but this one). A signed-out device is refused within five seconds on any machine and at once on the machine that handled the sign-out. "Sign out everywhere" also ends sessions that were never recorded, by their time of making (`device_floor`). An unreadable revocation table refuses the session rather than letting it through; a missing one means nothing was ever signed out.
Sessions made before this carry no id and stay valid until they expire (at most 30 days); changing `SESSION_SECRET` still ends everything at once. The app does not show the devices list yet: that is a screen in a later slice.

## Step-up: a fresh Google sign-in before a money approval (2026-12-16)
Off until `REQUIRE_STEP_UP=1` (the earlier app cannot do it, so it is turned on only once that app has moved). When on, `POST /actions/:id/confirm` for a money-moving kind (payments, invoices, credit and debit notes, refunds, expenses and supplier bills and payments, bank matching and transfers, journals, year close and locks; one list, `STEP_UP_ACTION_TYPES` in `auth.ts`) is refused with `step_up_required` unless the request carries a pass in `X-Step-Up`. The owner is not exempt. Everything else is approved as before.
How a pass is got: the app asks `POST /auth/stepup/start` (signed in, with a challenge) and opens `/auth/google/login?stepup=<state>`; Google is told to ask for the password again (`prompt=login`, `max_age=0`); the callback checks it is the SAME Google account as the session and hands the app a 60-second code (no new session is made); the app swaps the code and its secret at `POST /auth/stepup/exchange` for a pass. The pass is signed for one session of one person, lasts 15 minutes, and works for any money approval inside that time. The app keeps it in memory only and retries a refused approval once with it (`app/lib/data/step_up.dart`, `HttpEngineApi.confirm`).
A different Google account grants nothing. A session from before sessions had ids cannot step up and signs in again. This proves the person at the moment of approval, which a stolen session token cannot.
