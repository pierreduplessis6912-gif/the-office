> **Status:** real. **Verified:** 2027-01-02 (the code and its checks; staging was built in the new account the same evening, mode live-apk, run 53334309022, passed; the full rehearsal and a test restore there are still to do). **Owns:** none.

# RUNBOOK: kulooma-account

## 19. Two homes: building The Office in Kulooma's own Cloudflare account

Kulooma gets its own Cloudflare account and its own address, kulooma.com. The first account (websitehub.co.za) keeps the live app and everything else that runs there, unchanged.

**One choice.** The workflows "Staging environment" and "Staging model secrets" have a field `home`: `websitehub` (what you get when nobody chooses) or `kulooma`. It decides the address, the names of the download pages, and which secrets are used. Nothing else in those workflows may name an address; `tools/staging.test.js` holds that.

| | websitehub | kulooma |
|---|---|---|
| Staging address | office-staging.websitehub.co.za | office-staging.kulooma.com |
| App download | the-office-staging-live.pages.dev | kulooma-staging-live.pages.dev (Cloudflare adds letters if somebody has that name) |

**One can never be taken for the other.** A missing Kulooma secret is empty; it never falls back on the first account's. Before anything is made, the run checks that its secrets are there and that the address really is in that account.

**Not changed, on purpose:** `deploy.yml`, `worker/wrangler.toml` and the `prod-*` workflows belong to the live app in the first account and are fixed to it by tests. Kulooma's own live deployment gets its own workflow after staging has passed there.

## 20. Secrets for the Kulooma home

GitHub, the repository, Settings, Secrets and variables, Actions, New repository secret. Straight from the source into GitHub, never through a chat or a file.

| Secret | What | Needed for |
|---|---|---|
| `KULOOMA_CF_ACCOUNT_ID` | The new account's ID | staging |
| `KULOOMA_CF_TOKEN` | A key limited to the new account and kulooma.com. Edit: Workers Scripts, Workers KV Storage, Workers R2 Storage, D1, Vectorize, Cloudflare Pages, and for the address Workers Routes and DNS. Read: Account Settings and Zone | staging |
| `KULOOMA_KEY_SEED` | A long random text, 64 characters or more; the admin keys are worked out from it. Losing it means new keys, not lost data | staging |
| `KULOOMA_GOOGLE_CLIENT_ID`, `KULOOMA_GOOGLE_CLIENT_SECRET` | Google sign-in under the Kulooma name | real sign-in; the sample app works without |

Not needed: a Moonshot key (without one, those sentences go to DeepSeek on Cloudflare, `worker/src/model-routes.ts`), PayFast, WhatsApp. Firebase: staging keeps the files that are there; the real app needs new ones once its permanent ID is chosen.

The account also needs paid Workers, R2 switched on once by hand in the dashboard, and kulooma.com active on it.

## 21. The order of the move

1. Staging in the new account: `home` kulooma, the normal rehearsal, then `restore-proof`, then `live-apk`. Each run on Pierre's word.
2. Only when those pass: the real one, with its own workflow, its own secrets and a permanent app ID.
3. No customer's data is moved. The old account is cleaned up afterwards, one thing at a time.

Still naming websitehub.co.za in the code: the app's default address (`app/lib/core/config.dart`; `tools/build/build_apk.sh` takes `OFFICE_API_BASE` instead), the contact address given to the weather and map services, the app IDs (waiting for the permanent one), and comments.
