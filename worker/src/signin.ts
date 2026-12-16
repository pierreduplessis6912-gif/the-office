// How a successful sign-in ends, shared by the Google callback and by starting a business from the app (signup.ts): the session is cookie-ed AND handed to the app by a redirect, to its own address (`theoffice://` on a phone, the
// web origin remembered from /auth/google/login on the web). Moved out of index.ts unchanged in behaviour so the two paths cannot drift apart.
import { getCookie, isCodeChallenge, readStepUpCode, readStepUpStart, signStepUpCode, signStepUpPass, signStepUpStart, verifySession, STEP_UP_WINDOW_MS, isCodeVerifier, readSessionPayload, readSignInCode, requiresSignInChallenge, sameText, sha256B64Url, signSession, signSignInCode, webSignInOriginAllowed } from "./auth";
import { recordDevice } from "./devices";
import { callBusiness } from "./routing";
import type { Env } from "./types";

// Records a session just made: when the person last signed in (team-log.ts) and the device row that lets it be listed and signed out alone (devices.ts). Each session is made in one place of two (the redirect below and the exchange), and both
// call this. In a business object the Worker asks the object; in the single-database mode it writes itself. Best-effort: it must never block or fail a sign-in.
async function recordSession(env: Env, email: string, businessId: string | undefined, token: string): Promise<void> {
  const p = await readSessionPayload(env, token);
  const device = p?.sid ? { sid: p.sid, label: p.dev, iat: p.iat } : {};
  try {
    if (env.BUSINESS_MODE === "object" && businessId) await callBusiness(env, businessId, "POST", "/debug/record-sign-in", { email, ...device });
    else if (p?.sid) await recordDevice(env, { sid: p.sid, email, label: p.dev, iat: p.iat });
  } catch {
    /* never block a sign-in */
  }
}

// Where a finished browser step sends the person: the web app's own page when the sign-in came from it, otherwise the phone app's address.
function appCallbackUrl(request: Request, env: Env): URL {
  const platform = getCookie(request, "oauth_platform");
  const redirectOrigin = getCookie(request, "oauth_redirect_origin");
  return platform === "web" && webSignInOriginAllowed(redirectOrigin, env) ? new URL(`${redirectOrigin}/auth-callback.html`) : new URL("theoffice://auth-callback");
}

export async function signedInRedirect(
  request: Request,
  env: Env,
  who: { sessionEmail: string; displayEmail: string; role: string; businessId?: string; notAfterMs?: number },
  status = 302
): Promise<Response> {
  const sessionToken = await signSession(env, who.sessionEmail, who.businessId, who.notAfterMs, "Browser");
  await recordSession(env, who.sessionEmail, who.businessId, sessionToken);
  // The redirect target is platform-aware (2026-07-27): flutter_web_auth_2's web implementation must land on the exact origin the app runs on, while native uses the theoffice:// scheme. With no platform
  // remembered from /auth/google/login it falls back to native, which has always been the working path. A web origin that is not one the Office runs is treated as no platform at all (the token is never sent to it), even if a cookie names one.
  const callbackUrl = appCallbackUrl(request, env);
  // An app that sent a challenge when it started the sign-in gets a short-lived CODE in the address, never the session (auth.ts, sign-in codes). An older app, which sends none, still gets the token as before until it is retired.
  const challenge = getCookie(request, "oauth_challenge");
  if (isCodeChallenge(challenge)) {
    callbackUrl.searchParams.set("code", await signSignInCode(env, { email: who.sessionEmail, displayEmail: who.displayEmail, role: who.role, ...(who.businessId ? { b: who.businessId } : {}), ...(who.notAfterMs !== undefined ? { notAfterMs: who.notAfterMs } : {}), challenge }));
  } else if (requiresSignInChallenge(env)) {
    callbackUrl.searchParams.set("error", "update_required");   // an app too old to send a challenge is told to update, and gets no session in the address
  } else {
    callbackUrl.searchParams.set("token", sessionToken);
  }
  callbackUrl.searchParams.set("email", who.displayEmail);
  callbackUrl.searchParams.set("role", who.role);
  return new Response(null, {
    status,
    headers: {
      Location: callbackUrl.toString(),
      "Set-Cookie": `office_session=${sessionToken}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`,
    },
  });
}

// POST /auth/exchange: the app swaps the code from the sign-in address for the session by showing the secret it kept (auth.ts, sign-in codes). Every refusal is the same plain answer, so nothing says which part was wrong. A wrong secret
// does NOT use the code up (someone holding only the code cannot spoil the real app's turn); a right one does, once, recorded in the directory database for as long as the code could live.
const EXCHANGE_REFUSED = { error: "this sign-in code is not valid or has expired" };
export async function handleSignInExchange(request: Request, env: Env): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const refuse = (status = 400): Response => Response.json(EXCHANGE_REFUSED, { status, headers });
  let body: unknown;
  try { body = await request.json(); } catch { return refuse(); }
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (typeof b.code !== "string" || b.code.length > 2000 || !isCodeVerifier(b.code_verifier)) return refuse();
  const payload = await readSignInCode(env, b.code);
  if (!payload || !sameText(await sha256B64Url(b.code_verifier), payload.challenge)) return refuse();
  try {
    await env.OFFICE_DB.prepare("CREATE TABLE IF NOT EXISTS signin_codes (code_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)").run();
    const now = Date.now();
    await env.OFFICE_DB.prepare("DELETE FROM signin_codes WHERE expires_at < ?").bind(now - 60 * 60 * 1000).run();   // housekeeping, best effort
    const used = await env.OFFICE_DB.prepare("INSERT OR IGNORE INTO signin_codes (code_hash, expires_at) VALUES (?, ?)").bind(await sha256B64Url(b.code), now + 120 * 1000).run();
    const claimed = used.meta?.changes ?? (used as unknown as { changes?: number }).changes ?? 0;   // Cloudflare's D1 answers with meta.changes; a plain SQLite adapter with changes
    if (claimed !== 1) return refuse();   // already used (or not provable, which is refused too)
  } catch {
    return Response.json({ error: "sign-in could not be completed, try again" }, { status: 503, headers });   // never hand out a session we could not mark as used
  }
  const token = await signSession(env, payload.email, payload.b, payload.notAfterMs, typeof b.device === "string" ? b.device : undefined);
  await recordSession(env, payload.email, payload.b, token);
  return Response.json({ token, email: payload.displayEmail, role: payload.role }, { headers });
}

// ---- step-up: a fresh Google sign-in before a money-moving approval (auth.ts, step-up) ----
// 1. POST /auth/stepup/start  (signed in; body: code_challenge)  -> { state }   the app opens /auth/google/login?stepup=<state>
// 2. Google asks for the password again; the callback (stepUpCallback) sends a CODE back to the app, and no new session is made
// 3. POST /auth/stepup/exchange (signed in; body: code, code_verifier) -> { pass, expiresAt }   the app shows the pass on each money approval for 15 minutes
const STEP_UP_REFUSED = { error: "this confirmation is not valid or has expired" };

async function whoIsAsking(request: Request, env: Env): Promise<{ email: string; sid: string } | null> {
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? null;
  const p = await readSessionPayload(env, token);
  if (!p?.sid || !(await verifySession(env, token))) return null;   // a session from before sessions had ids cannot step up: it signs in again first
  return { email: p.email, sid: p.sid };
}

export async function handleStepUpStart(request: Request, env: Env): Promise<Response> {
  const me = await whoIsAsking(request, env);
  if (!me) return Response.json({ error: "sign in required" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { code_challenge?: unknown };
  if (!isCodeChallenge(body.code_challenge)) return Response.json({ error: "code_challenge must be 43 characters of A-Z a-z 0-9 - _" }, { status: 400 });
  return Response.json({ state: await signStepUpStart(env, { ...me, challenge: body.code_challenge }) }, { headers: { "Cache-Control": "no-store" } });
}

// Called by the Google callback once Google has confirmed WHO just signed in. Returns the redirect when this browser step was a step-up (and then no session is made), or null for an ordinary sign-in.
export async function stepUpCallback(request: Request, env: Env, googleEmail: string): Promise<Response | null> {
  const start = await readStepUpStart(env, getCookie(request, "oauth_stepup"));
  if (!start) return null;
  const to = appCallbackUrl(request, env);
  if (start.email.toLowerCase() === googleEmail.trim().toLowerCase()) to.searchParams.set("stepup_code", await signStepUpCode(env, start));
  else to.searchParams.set("error", "stepup_mismatch");   // a different Google account than the session's: nothing is granted
  return new Response(null, { status: 302, headers: { Location: to.toString(), "Set-Cookie": "oauth_stepup=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" } });
}

export async function handleStepUpExchange(request: Request, env: Env): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const me = await whoIsAsking(request, env);
  if (!me) return Response.json({ error: "sign in required" }, { status: 401, headers });
  const body = (await request.json().catch(() => ({}))) as { code?: unknown; code_verifier?: unknown };
  if (typeof body.code !== "string" || !isCodeVerifier(body.code_verifier)) return Response.json(STEP_UP_REFUSED, { status: 400, headers });
  const code = await readStepUpCode(env, body.code);
  if (!code || code.email !== me.email || code.sid !== me.sid || !sameText(await sha256B64Url(body.code_verifier), code.challenge)) return Response.json(STEP_UP_REFUSED, { status: 400, headers });
  return Response.json({ pass: await signStepUpPass(env, me), expiresAt: Date.now() + STEP_UP_WINDOW_MS }, { headers });
}
