> **Status:** unaudited. **Verified:** not yet. **Owns:** `tools/engine-postdeploy-check.py`, `tools/engine-postdeploy.test.js`.

# The authenticated post-deploy check (2026-12-08, go-live gate 2 in `WHERE_WE_ARE.md`)

**Status:** BUILT, tested in CI against a stand-in server (11 checks, three deliberate breakages caught), and RUN for real on staging 2026-12-08 (all eight checks passed; record in `ops/staging-postdeploy-check-last.json`). WIRED into `deploy.yml` 2026-12-08 on Pierre's word, but INERT: the step runs only after the smoke test passes and only when the repository variable `POSTDEPLOY_BUSINESS` is set, so today production deploys are unchanged.

## Why
The deploy smoke test only asks `/health`, which answers even when one business's object is broken, so a deploy can look green while a customer's business is down. This check asks, as a real member and as the admin, what a broken object cannot answer.

## What it checks (all reads, nothing is written, no model is called)
1. `/health` answers, and (when `EXPECT_COMMIT` is set) it is the commit that was deployed.
2. A member's own session is accepted.
3. The member can read the engine: the attention list and the aged receivables report answer 200. This is the check that sees an object-level failure.
4. The admin status of the business's own object answers, the engine mode is the expected one, and the integrity verifier reports OK with no problems. Warnings are shown, never failed.
5. Every engine table has a readable row count.

Run: `SESSION_TOKEN=... ADMIN_KEY=... [ADMIN_CONFIRM=...] [EXPECT_COMMIT=sha] python3 tools/engine-postdeploy-check.py BASE BUSINESS`. Exit 0 only when every check passes.

## Wiring it in (done, inert until armed)
`deploy.yml` has a step after the smoke test. When it fails, the existing automatic rollback runs and the run ends red. To arm it, once a production business is in engine mode: set the repository variable `POSTDEPLOY_BUSINESS` to that business and add the secret `POSTDEPLOY_SESSION_TOKEN` (a member's bearer for it). It also uses the existing `PROD_ADMIN_KEY` and `PROD_CONFIRM_KEY`. Until then it is skipped. It is not part of the rollback drill. Arming it is Pierre's step, because production is not on the engine yet and a business that is not in engine mode would fail it by design.

## Not in this check
Writes of any kind (a held proposal approved, a restore), a model call, tenant isolation (`tools/isolation-check.py` and `tools/engine-isolation.test.js` do that), and any business other than the one named.
