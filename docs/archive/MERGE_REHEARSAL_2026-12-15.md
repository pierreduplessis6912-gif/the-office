> **Status:** archived. **Verified:** 2026-12-15. **Owns:** none.

# Merge rehearsal note, 2026-12-15 (read only, nothing in production touched)

**State:** `main` already carries the engine as merged on 2026-11-28 (PR #3, `e97e0f5`; deploy passed all steps). `engine-phase1` is 444 commits ahead of `main` and has not been merged since. This note says what the next merge would give production.

**Conflicts:** none. `git merge-tree` against `main` reports 0 conflicts (merge base `eb939ba`).

## What production would get
- App: 64 files under `app/lib`, 42 under `app/test`.
- Worker: 59 files under `worker/src`, including new engine, print, brand, capture and logo-prep files; changes to `auth` (new engine route and permission entries), `routing`, `index`, `health`, `backup`, `admin-routes`, `migration`, `schema-steps` (versions 12 to 18).
- Migrations 0012 to 0018: additive only (no DROP, DELETE or UPDATE found).
- `worker/wrangler.toml`: adds an `[images]` binding `IMAGES` (Cloudflare Images, used by logo prep; staging already deploys with it).
- Workflows: `deploy.yml` gains an authenticated post-deploy check step, inert until the `POSTDEPLOY_BUSINESS` variable and `POSTDEPLOY_SESSION_TOKEN` secret are set; small changes to migration-rehearsal, provision, staging-moonshot-key; staging.yml (staging only).
- Docs: 28 decision files, 6 archive files.
- Zululand Flooring and Blinds is a legacy business; engine routes are refused for it (`boundary.ts`).

## Gates still open before a merge
1. Pierre's word.
2. Play track and minimum-version check (needs his Play account).
3. Opening balances (no capability yet).
4. People and roles.
5. Arm the post-deploy check (variable and secret above).
6. Production: two backup-check failures on 2026-11-30 have no found cause (one-off; all later runs pass); the production object runs in LHR, not a South African colo (pre-existing warning).

## Checks
Full suite 13,115/13,115 on `0a50d89`; typecheck 0 errors; staging `journey-run` 23/23.
