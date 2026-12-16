> **Status:** unaudited. **Verified:** not yet. **Owns:** nothing (a review aid; the sources are `docs/decisions/engine-foundation.md` and the tests it names).

# Gate 3 review packet: object ownership and the open security-contract questions (2026-12-09)

**Decided 2026-12-09 (Pierre: "Go with your recommendations"):** behaviour 4 is CLOSED (below, section 6); behaviours 1, 2, 3 and 5 are ACCEPTED for now, defended by the runtime-name check, and stay recorded as OBSERVATION; a name mismatch on a bound object keeps REFUSING; the binding is NOT yet provisioning-only (revisit when a second channel or a pilot makes it worth the change).

**What this is:** the one-page version of what Pierre, or a reviewer he names, has to look at to close go-live gate 3 in `WHERE_WE_ARE.md`. It is written from `engine-foundation.md` and the tests it cites; the claims were not re-derived from source for this packet, so a reviewer should treat the cited tests as the evidence, not this page.

## 1. What commit `da55997` is
Tests only (no source changed). It pins how a business object's ownership is established and that nothing ordinary can change it: `tools/object-binding.test.js` (40 checks), 15 identity-state checks in `tools/business-object.test.js`, six breakage mutations, all caught. It also labels five behaviours OBSERVATION: recorded, not endorsed.

## 2. The five recorded behaviours, ranked by what a wrong outcome would cost
| # | Behaviour today | Worst case | Suggested decision |
|---|---|---|---|
| 4 | An UNAUTHENTICATED key naming a business that is not in the directory is refused, yet creates and binds an object for that id (`/mcp` and signed links are forwarded on an unverified claim). | Anyone can cause objects to be created: a cost and clutter problem, not a data leak (the objects are empty). | Close it: verify the claim against the directory before forwarding. Small change; do before any public exposure of `/mcp`. |
| 1 | An ordinary request still establishes ownership of an unbound object, where only authenticated provisioning should. | With a router fault, the wrong business could claim an unused object. The runtime-name check (staging-verified 2026-11-02) already blocks the mismatch case. | Accept for now (defended by the name check); close later by making binding provisioning-only. |
| 2 | With no runtime name, an object whose binding row is gone is re-bound by the next valid claim. | Only where the runtime exposes no name, which staging shows it does. Production's runtime name has not been read. | Read production's object identity after the first deploy (`prod-health.yml` can); then accept. |
| 3 | The hourly alarm checks only the stored binding, not the runtime name. | A mismatched object keeps running its job and backups. Already fail-closed for malformed bindings. | Accept; low value to close. |
| 5 | The first sign-up call is read-only and still binds. | Same as 1; sign-up is the authenticated path. | Accept. |

## 3. The decisions only Pierre can make
1. **Is the contract "binding only through authenticated provisioning"?** If yes, 1, 4 and 5 become fixes, not observations, and the tests flip from OBSERVATION to INVARIANT. If no, record that 1 and 5 are accepted by design.
2. **On a name mismatch with a bound object: refuse (today) or only report?** Refusing is the safe default and is what runs now.
3. **Is closing 4 required before merge?** Recommended yes: it is the only item an outsider can trigger.

## 4. What is already proven, and what is not
Proven on real staging objects: the object knows its own name (`business-<id>`) and no legitimate request was refused (`ops/staging-identity-last.json`). Proven only on the stand-in: the refusal of a mismatched claim, and engine isolation on a real object.
Not established: production's runtime name and manifests (unread); isolation on real objects; permissions within a business; timing or other side channels.

## 5. How this gate closes
Pierre answers the three questions above. Claude then makes the change for any item he wants closed (tests first), and flips the matching tests from OBSERVATION to INVARIANT. The gate is closed when the answers are recorded in `engine-foundation.md` and `WHERE_WE_ARE.md`. Nothing here needs staging or production.

## 6. What was done for behaviour 4 (2026-12-09)
`routeRequest` (`routing.ts`) now asks the directory whether a business exists before waking an object for an `/mcp` key or a customer's signed link, the only two requests that arrive with an unverified claim. A business the directory does not hold, or a directory that cannot answer, sends the request to the Worker's own gate, which refuses it; no object is created or bound. The one extra read is a primary-key lookup in the shared database. A link made before the move that has no business still goes to the operator-designated `LEGACY_LINK_BUSINESS` as before.
Evidence: three new router checks, one new `/mcp` check, `object-binding.test.js` flipped from OBSERVATION to INVARIANT (40 of 40), three new breakage mutations (all caught, 33 of 33 in the router group).
Still open from this packet: production's runtime name and manifests (unread), and isolation on a real object.

## 7. Sign-in redirect: the session token could be sent to any address (found and fixed on `engine-phase1`, 2026-12-16)
**Found** while auditing the app build (read from code, not exploited). `/auth/google/login` stored the `redirect_origin` the link named without checking it, and `signedInRedirect` (`signin.ts`) then redirected to that address with the 30-day session token in the web address. A person who signed in through a link someone else crafted would have handed their session to that site. The same flow is in `main` (live in production) and has been since 2026-07-27.
**Fixed:** a web sign-in may only name a page the Office runs (`webSignInOriginAllowed` in `auth.ts`: the production web app, and the staging views only on a rehearsal deployment; exact match). The login link is refused (400) before Google is involved, a phone sign-in remembers no web origin, and the redirect checks again where the token is attached, so even a forged cookie cannot move the token off the phone address.
**Proof:** 17 new checks in `tools/signup.test.js` and 3 in `tools/cors-origins.test.js`; with the fix removed, 17 of the signup checks and the cors check fail. Full suite 13,170 of 13,170.
**Not done, and still open:** (1) the fix is on the branch only, production is unchanged until a merge to `main`, which is Pierre's word; (2) the token still travels in the address (also on `theoffice://`), so the one-time-code exchange with a proof key is still to build and needs an app change; (3) sessions last 30 days and cannot be revoked one at a time.

## 8. Sign-in code: the session token no longer travels in the address (built on `engine-phase1`, 2026-12-16)
**What changed:** an app that starts a sign-in with a `code_challenge` (the SHA-256 of a secret it made and kept, RFC 7636) now comes back with a short-lived CODE (60 seconds) in the redirect, never the session token. It swaps the code for the session at `POST /auth/exchange` by showing the secret. The code is signed, holds no session, works once, and is useless without the secret; a wrong secret does not use it up, so someone who only saw the code cannot spoil the real app's turn.
**Older apps:** one that sends no challenge still gets the token in the address, so installed apps keep working. This stays open until a minimum app version is enforced, after which a sign-in without a challenge can be refused.
**Proof:** the signup suite grew from 275 to 292 checks (the published test pair, malformed challenges refused, no token in the redirect, wrong secret, replay, expiry, tampering, a token used as a code, the older way still working, route lists). The app side is `app/lib/core/pkce.dart` with the same published pair in `app/test/pkce_test.dart`; it is verified only by the CI compile and tests, not on a phone.
**Still open:** merge to `main` (Pierre's word); per-device sessions and a shorter life; approval step-up; minimum app version.

