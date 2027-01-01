> **Status:** real. **Verified:** 2026-12-27 (asleep until the keys exist). **Owns:** worker/src/push.ts, app/lib/data/push_news.dart, app/lib/data/push_phone_android.dart, app/lib/features/settings/news_rows.dart

# Notifications while the app is closed

## What he asked and what there is now (2026-12-27)
Pierre, 20:29: "Lets build the notification system for closed app". Until now a customer's yes was seen only when the app was opened.
- A customer presses yes on their page, and within moments the phone says "Naidoo said yes to Stick-down vinyl", with "Quotation #13. Tap to approve it." under it. A tap opens that quote.
- Every phone and tablet of every active member who may manage quotes is told. Nobody else is.
- With the app open Android shows nothing, so the app says it at the bottom of whatever page is open, with "Open".
- Permission is asked once ever, after the first quote is sent: that is when a person sees why. Settings has a switch, "When a customer says yes", and a test that comes ten seconds later so the app can be closed first.
- Android only lets Google's message service (Firebase Cloud Messaging) wake a closed app, so it goes through that. Without the two keys nothing is shown, asked or sent.

## The rules
1. The news says who, to what, and the quotation number. Never an amount, a phone number or an address: it passes through Google and may stand on a locked screen.
2. The customer's page answers first. The news goes afterwards, and nothing that goes wrong with it can reach the customer.
3. One yes is told once. Pressing again tells nobody.
4. The phone's address is kept with its sign-in (`device_sessions.push_token`). Signing out, or being signed out from the list of devices, ends it. A sign-in that only ran out of time is still told, for at most 60 days. A phone somebody else signs in on goes with them.
   The staging app is built already signed in, without a number of its own, so the server works one out for it, on staging only.
5. A phone where the app was removed is forgotten when Google says so. A busy Google is asked once more. There is no queue after that: Home shows the yes anyway.
6. The key signs only for sending messages (scope `firebase.messaging`). The app is given Firebase's public names by the engine after sign-in, so neither the repository nor the build holds them.
7. The older message form of Google (`android`, priority HIGH) is used. Google recommends a newer one (`android_v2`), whose own app library was still an early release on this date.

## Turning it on for staging
Only the owner of the accounts can do steps 1 to 4. Never put a file or its contents in a chat, an issue or the repository: this repository is public.
1. console.firebase.google.com: make a project (Analytics is not needed), and add an Android app with the package name `za.co.websitehub.the_office_live_staging`. Download `google-services.json`; the further steps on that screen are not needed.
2. Project settings, Service accounts, Generate new private key. That downloads the second file.
3. On GitHub, Settings, Secrets and variables, Actions: `FIREBASE_APP_CONFIG` holds the whole text of `google-services.json`.
4. `FIREBASE_SERVICE_ACCOUNT` holds the whole text of the second file.
5. The workflow "Staging model secrets" with action `news-check` says whether both files are right and changes nothing. With action `news-set`, on `engine-phase1`, it puts both on the staging Worker after checking them. Then a staging run with the new app.

Production has an app of its own (`za.co.websitehub.the_office_live`), so it must be added to the same Firebase project as a second Android app. The file downloaded after that names both, and each deployment takes its own by name (`appConfig`, `worker/src/push.ts`, 2027-01-01).

## Not built and not proven
- Other news (a quote was opened, an invoice is late, somebody else approved). The same door carries it: `tell` in `worker/src/push.ts`.
- iPhones.
- That Google delivers it and a real phone shows it, asleep and with battery saving on: only the test in Settings on a phone shows that.
