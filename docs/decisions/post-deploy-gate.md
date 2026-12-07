> **Status:** unaudited. **Verified:** not yet. **Owns:** `tools/engine-postdeploy-check.py`, `tools/engine-postdeploy.test.js`.

# The authenticated post-deploy check (2026-12-08, go-live gate 2 in `WHERE_WE_ARE.md`)

**Status:** the check is BUILT and its logic is tested in CI against a stand-in server (11 checks, three deliberate breakages caught). It has NOT been run against staging or production, and it is NOT wired into any deploy: both need Pierre's word (a deploy workflow touches production).

## Why
The deploy smoke test only asks `/health`, which answers even when one business's object is broken, so a deploy can look green while a customer's business is down. This check asks, as a real member and as the admin, what a broken object cannot answer.

## What it checks (all reads, nothing is written, no model is called)
1. `/health` answers, and (when `EXPECT_COMMIT` is set) it is the commit that was deployed.
2. A member's own session is accepted.
3. The member can read the engine: the attention list and the aged receivables report answer 200. This is the check that sees an object-level failure.
4. The admin status of the business's own object answers, the engine mode is the expected one, and the integrity verifier reports OK with no problems. Warnings are shown, never failed.
5. Every engine table has a readable row count.

Run: `SESSION_TOKEN=... ADMIN_KEY=... [ADMIN_CONFIRM=...] [EXPECT_COMMIT=sha] python3 tools/engine-postdeploy-check.py BASE BUSINESS`. Exit 0 only when every check passes.

## Wiring it in (needs Pierre's word, not done)
- **First, on staging:** a `postdeploy-check` mode of `staging.yml` now exists (it provisions a fresh staging business with the sample and runs the check read-only, then records check names and ok/FAIL in `ops/staging-postdeploy-check-last.json`). It has NOT been run: running it needs Pierre's word.
- **Then:** a step after each deploy of the engine's worker that runs it for one named business and turns the deploy red when it fails. Production would use the business that already has a health alert (`prod-health.yml`); that is a change to `deploy.yml` and is Pierre's to approve.

## Not in this check
Writes of any kind (a held proposal approved, a restore), a model call, tenant isolation (`tools/isolation-check.py` and `tools/engine-isolation.test.js` do that), and any business other than the one named.
