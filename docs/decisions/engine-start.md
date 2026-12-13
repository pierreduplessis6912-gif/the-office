> **Status:** unaudited. **Verified:** 2026-12-13 (CI only: `tools/engine-start.test.js`, 37 checks; six mutations, all caught; full suite 12,841 of 12,841; run on staging 2026-12-13, run 49131614175, record `ops/staging-start-last.json`). **Owns:** none.

# Starting a new engine business (O1, 2026-12-13)

**What it is.** Block O1 of `engine-onboarding.md`: a way to make a NEW business that is on the engine from its first moment. Nothing is migrated and the legacy system is untouched. It is the production door for a new business, so it exists on every deployment (it needs no rehearsal flag) and is only ever called on Pierre's word, by hand, with both admin secrets. It is not called by anything automatic and no workflow uses it yet.

## The two doors
- `POST /debug/directory/start-engine-business` (the Worker, tier PRIVILEGED). Body `{id, name, owner_email}`.
- `POST /admin/engine/start` (the business's own object, tier PRIVILEGED). Body `{confirm, ownerEmail}`. Called by the first door; it can also be called on its own for a business that was made another way and is verifiably empty.

## The order, so a failure part way is safe
1. Check the id, the name (up to 80 characters) and the owner's email. Refuse a business that already exists unless this door made it; refuse an owner who already belongs to another business (an email is never moved).
2. Directory row, status **pending** (nobody can sign in), source `engine-start`.
3. The owner's membership and the name, inside the business's own object.
4. The engine switched on inside the object, only if the object is **empty** (the same strict rule as the empty-business handover, `emptiness.ts`, passed in by the caller because engine files may not import it). It writes the mode, the list of capabilities and a `started` record (who, when). It writes no engine facts.
5. Only then the owner's directory entry and the business going **active**.
A repeat of the same request picks up where it stopped, or says "already started" and changes nothing.

## What it refuses (and leaves untouched)
A wrong or missing confirmation; no owner; a person who is not the business's only owner; a profile the owner has filled in; a second member; no members; any legacy data; a business already on the engine that this door did not start (a rehearsal sample); a business that exists but was not made by this door; an owner who belongs elsewhere.

## Proved in CI and on staging
`tools/engine-start.test.js` runs both doors through the real front door into real objects: the directory row comes before the object's first call, every call carries the admin keys, the owner and name are in place, the engine is on with no facts, a half-made business stays pending with its owner unregistered, and one business cannot see another. Mutations (`start:` in `tools/engine-breakage.js`) cover each refusal and the order.

On staging (mode `start-engine-business`, `tools/engine-start-story.py`, run 49131614175, 14 story checks and the read-only post-deploy check against the new business, all ok): the door is shut without the admin keys; a new business is made and started; asking again changes nothing; it holds no engine facts and its integrity is clean; its owner signs in to an engine business as owner and can read its (empty) attention list and parties; a business made the ordinary way is refused and left as it was; an owner who belongs elsewhere is refused.

## Not done
No workflow calls it for production. Pierre's word is needed for every production use. Setting the owner's role beyond `owner`, inviting a team and any billing or trial settings are not part of it: the business is made with the standard plan and no trial end, which is a decision for the pilot.
