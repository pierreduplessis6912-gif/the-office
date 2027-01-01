// Real, extracted, per direct instruction — the auth/security layer,
// pulled out of index.ts as the first real step of splitting up the
// large files. Everything here is about one thing: is this request
// allowed, and is this link genuinely the one it claims to be —
// identity (sessions, cookies, bearer tokens), roles and capabilities,
// document-link signing, idempotency, safe migrations, and CORS.
//
// Verified to have moved cleanly, not just relocated: nothing in this
// file depends on anything else in index.ts beyond the Env type and
// standard Web APIs (checked directly, not assumed), and the existing
// test suite (the 165-case role matrix, the PDF-signing round-trip,
// the CORS allowlist test, and the live-bug regression test) all
// re-extract from this file now and still pass.
import { sessionIsLive } from "./devices";
import { cannotRecord, type Refusal } from "./refusals";
import { bearerKey, parseKey } from "./mcp-key-format";
import { challengeHeader, OAUTH_PUBLIC_PATHS } from "./mcp-oauth";
import { businessLapsed } from "./access";
import { isBusinessId } from "./directory";
import { authorizeAdmin } from "./admin-gate";
import { Env, Extraction } from "./types";

// Real feature 2026-07-14 — session signing/verification, step 1 of
// the phased auth scope (Constitution Principles 25-27). A session
// needs to be verifiable on every request without re-running the
// OAuth dance each time, and tamper-evident without needing a server-
// side session store — a signed token carries its own proof.
export function base64UrlEncode(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  let str = "";
  for (const byte of arr) str += String.fromCharCode(byte);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}
async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}
// `businessId` is set when the sign-in found the member's business in the directory (object mode): the session then carries it (`b`), so a request can be routed to that
// business's object without any lookup, and an object can refuse a session that was made for another business.
// `notAfterMs` ends the session EARLY: a business on a free trial gets a session that dies when the trial does, so nothing has to check the trial on every request (the next sign-in finds the business no longer active).
// How long a sign-in lasts. Two weeks: with each device able to be signed out on its own (devices.ts), a lost phone is cut off at once, and a quiet one still expires.
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

// Every session carries its own id (sid) so it can be shown and signed out by itself (devices.ts), the time it was made (iat) and, when the app told us, a short name for the device (dev).
export async function signSession(env: Env, email: string, businessId?: string, notAfterMs?: number, device?: string): Promise<string> {
  const now = Date.now();
  const exp = Math.min(now + SESSION_TTL_MS, notAfterMs ?? Infinity);
  const sid = base64UrlEncode(crypto.getRandomValues(new Uint8Array(12)));
  const dev = (device ?? "").replace(/[^\p{L}\p{N} ._()-]/gu, "").trim().slice(0, 40);
  const payload = JSON.stringify({ email, exp, iat: now, sid, ...(dev ? { dev } : {}), ...(businessId ? { b: businessId } : {}) });
  const payloadB64 = base64UrlEncode(new TextEncoder().encode(payload));
  const key = await hmacKey(env.SESSION_SECRET);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${base64UrlEncode(signature)}`;
}
// Real, new, per direct instruction — stage 2. Every PDF link is
// exposed to a real audience that a session cookie cannot reach: a
// customer who has never signed in, and — a real finding, not
// assumed — the owner's own in-app taps too, since launchUrl opens an
// external browser tab that carries no session at all. A signature
// tied to the exact path, not a bare secret query param, is what stops
// copying one document's link onto another id. Reuses SESSION_SECRET
// and hmacKey rather than a new secret needing its own Cloudflare setup.
// How long a link sent to a CUSTOMER (an invoice or a quotation PDF) stays valid. It was a year, with no way to take a link back, and the PDF carries the
// business's banking details. 60 days is twice the 30-day payment terms the invoices carry, so a customer paying late still has a working link. One value, used
// by every place a customer link is made (SHIP_CHECKLIST.md item 3, 2026-10-11). Links already sent keep the expiry they were made with; the emergency lever that
// kills every link (and every session) at once is changing SESSION_SECRET.
export const CUSTOMER_LINK_TTL_MS = 60 * 24 * 60 * 60 * 1000;

export async function signDocumentPath(env: Env, path: string, ttlMs: number): Promise<string> {
  // Inside a business's object the link carries that business (`b`), so it is routed to, and only honoured by, the business it was made for.
  const payload = JSON.stringify({ path, exp: Date.now() + ttlMs, ...(env.BUSINESS_ID ? { b: env.BUSINESS_ID } : {}) });
  const payloadB64 = base64UrlEncode(new TextEncoder().encode(payload));
  const key = await hmacKey(env.SESSION_SECRET);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${base64UrlEncode(signature)}`;
}

async function verifyDocumentToken(env: Env, path: string, token: string | null): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  try {
    const key = await hmacKey(env.SESSION_SECRET);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(sigB64),
      new TextEncoder().encode(payloadB64)
    );
    if (!valid) return false;
    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64))) as { path: string; exp: number; b?: string };
    if (Date.now() > decoded.exp) return false;
    if (env.BUSINESS_MODE === "object") {
      if (!env.BUSINESS_ID) return false;
      // A link opens only the business it was made for. The one exception: a link issued BEFORE the move (no business in it) is honoured by the single business that owns such links, and only by it.
      const legacy = decoded.b === undefined && env.LEGACY_LINK_BUSINESS !== undefined && env.LEGACY_LINK_BUSINESS === env.BUSINESS_ID;
      if (decoded.b !== env.BUSINESS_ID && !legacy) return false;
    }
    // Tied to the exact request path — a valid signature for invoice 3
    // must never also open invoice 4.
    return decoded.path === path;
  } catch {
    return false; // malformed token — never trust something that fails to parse cleanly
  }
}

// The verified content of a session: its signature, its expiry and its shape. Used by the Worker's ROUTER (to find the business) and by verifySession below.
export async function readSessionPayload(env: Env, token: string | null): Promise<{ email: string; b?: string; sid?: string; iat?: number; dev?: string } | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  try {
    const key = await hmacKey(env.SESSION_SECRET);
    const valid = await crypto.subtle.verify("HMAC", key, base64UrlDecode(sigB64), new TextEncoder().encode(payloadB64));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64))) as { email: string; exp: number; b?: unknown; sid?: unknown; iat?: unknown; dev?: unknown };
    if (Date.now() > payload.exp) return null; // real expiry, not just a signature check
    return { email: payload.email, ...(isBusinessId(payload.b) ? { b: payload.b } : {}), ...(typeof payload.sid === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(payload.sid) ? { sid: payload.sid } : {}), ...(typeof payload.iat === "number" ? { iat: payload.iat } : {}), ...(typeof payload.dev === "string" ? { dev: payload.dev.slice(0, 40) } : {}) };
  } catch {
    return null; // malformed token: never trust something that fails to parse cleanly
  }
}

// The gates' view of a session. In OBJECT MODE a session belongs to exactly one business: the Worker itself never serves business data (a request with a session is forwarded to that
// business's object), so there it accepts none; and an object accepts only a session made for ITS business. So a routing mistake cannot show one business another's data.
export async function verifySession(env: Env, token: string | null): Promise<{ email: string } | null> {
  const payload = await readSessionPayload(env, token);
  if (!payload) return null;
  if (env.BUSINESS_MODE === "object" && (!env.BUSINESS_ID || payload.b !== env.BUSINESS_ID)) return null;
  if (payload.sid && !(await sessionIsLive(env, { sid: payload.sid, email: payload.email, iat: payload.iat }))) return null;   // signed out from the devices list (devices.ts)
  return { email: payload.email };
}

// Which business a signed link was made for, read WITHOUT verifying it, only so the Worker can route the request to that business's object, which then verifies the signature.
export function peekBusinessFromToken(token: string | null): string | null {
  if (!token || token.split(".").length !== 2) return null;
  try {
    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(token.split(".")[0]))) as { b?: unknown };
    return isBusinessId(decoded.b) ? decoded.b : null;
  } catch {
    return null;
  }
}

export const ROLE_CAPABILITIES: Record<string, string[]> = {
  owner: [
    "can_know_profit",
    "can_know_debtors",
    "can_know_payroll",
    "can_know_banking",
    "can_manage_invoices",
    "can_make_quotes",
    "can_know_expense_totals",
    "can_know_supplier_balances",
    "can_know_material_prices",
    "can_know_jobs",
    "can_know_measurements",
    "can_know_materials",
    "can_invite_members",
    "can_delete_data",
    "can_manage_settings",
  ],
  installer: ["can_know_jobs", "can_know_measurements", "can_capture_voice_notes", "can_know_materials", "can_know_material_prices"],
  // Real feature 2026-07-15 — added the moment a real person was
  // actually named for this role, not enumerated speculatively.
  // Proposed default, not yet reviewed against a concrete example the
  // way Owner and Installer were: financial visibility and invoice
  // management, explicitly excluding operational capabilities (jobs,
  // measurements) that aren't an accountant's concern, and
  // administrative ones (invite, delete, settings) that stay
  // Owner-only regardless of role.
  accountant: [
    "can_know_profit",
    "can_know_debtors",
    "can_know_payroll",
    "can_know_banking",
    "can_manage_invoices",
    "can_make_quotes",
    "can_know_expense_totals",
    "can_know_supplier_balances",
    "can_know_materials",
    "can_know_material_prices",
  ],
  // sales and admin: added 2026-10-18 when Pierre said an owner may give them (the doctrine above: a role is added when a real person is named for it). Defaults by a LEAST-PRIVILEGE rule, each one adjustable by the owner per
  // business through the permission grid (every role but the owner is editable; an owner-only capability can never be granted by an override), and each pinned in tools/roles.test.js and in the route policy.
  //  - admin: the office's day-to-day running: everything an accountant or an installer can do EXCEPT the three most sensitive views (profit, payroll, banking), and NONE of the owner-only capabilities (invite, delete, settings).
  //  - sales: no money at all. The same capabilities as an installer, but NOT scoped to their own jobs (only the role named "installer" is: getJobScope), so a salesperson sees every job. Quoting lives inside "Money in and out"
  //    (can_manage_invoices), the capability that also confirms payments, so a salesperson cannot quote until the owner switches that on for them; splitting quoting into its own capability is a separate decision.
  admin: [
    "can_know_debtors",
    "can_manage_invoices",
    "can_make_quotes",
    "can_know_expense_totals",
    "can_know_supplier_balances",
    "can_know_materials",
    "can_know_material_prices",
    "can_know_jobs",
    "can_know_measurements",
    "can_capture_voice_notes",
  ],
  sales: ["can_know_jobs", "can_know_measurements", "can_capture_voice_notes", "can_know_materials", "can_know_material_prices", "can_make_quotes"],
};

// ---------------------------------------------------------------------------------------------------------------------
// The permission grid (2026-10-04, per direct instruction): the owner can switch a role's capabilities on and off.
//
// ROLE_CAPABILITIES above stays the DEFAULTS and the fallback; the owner's choices are stored as OVERRIDES on top of it
// (role_capability_overrides). With no overrides every role has exactly what it had before, which the recordings prove.
// Every gate in the code already asks "does this caller hold capability X", so nothing else had to change: the caller's
// capability list is simply read through getRoleCapabilities instead of straight from the static table.
//
// Guard rails, each one tested:
//  - The owner's row can never be changed (it is what stops anyone being locked out).
//  - A capability marked ownerOnly can never be granted to another role. can_manage_settings is one: the owner-only routes,
//    "lose lead", and the owner-only action types all rely on only the owner holding it.
//  - A capability that nothing in the code checks (inUse: false) cannot be switched at all. A switch wired to nothing would
//    mislead, and an override stored today would silently become live the day something starts checking it. A test fails
//    when the catalog's inUse flags stop matching the code, so that day forces a deliberate decision.
// ---------------------------------------------------------------------------------------------------------------------
export interface CapabilityInfo {
  key: string;
  label: string;
  description: string;
  inUse: boolean;
  ownerOnly: boolean;
}

export const CAPABILITY_CATALOG: CapabilityInfo[] = [
  {
    key: "can_manage_invoices",
    label: "Money in and out",
    description:
      "Record and confirm payments, invoices, expenses and supplier transactions, and clear delivery shortages. Quotations follow it until set on their own.",
    inUse: true,
    ownerOnly: false,
  },
  {
    key: "can_make_quotes",
    label: "Quotations",
    description: "Make and confirm quotations, change them, and send them to customers. Until set on its own, follows \"Money in and out\". Give it on its own to someone who should quote but not confirm payments or raise invoices.",
    inUse: true,
    ownerOnly: false,
  },
  {
    key: "can_know_expense_totals",
    label: "See expense totals",
    description: "What the business has spent: expense totals in answers, and the expenses screen. Until set on its own, follows \"Money in and out\".",
    inUse: true,
    ownerOnly: false,
  },
  {
    key: "can_know_supplier_balances",
    label: "See what we owe suppliers",
    description: "Outstanding supplier balances: the aged creditors breakdown and its report, and the suppliers screen. Until set on its own, follows \"Money in and out\".",
    inUse: true,
    ownerOnly: false,
  },
  {
    key: "can_know_material_prices",
    label: "See material prices",
    description: "The last real price paid for a material, when asked.",
    inUse: true,
    ownerOnly: false,
  },
  {
    key: "can_know_debtors",
    label: "See who owes us",
    description: "Outstanding balances, the aged debtors breakdown and its report.",
    inUse: true,
    ownerOnly: false,
  },
  {
    key: "can_know_profit",
    label: "See profit",
    description: "The financial snapshot, profit and loss, job profitability and their reports.",
    inUse: true,
    ownerOnly: false,
  },
  {
    key: "can_know_materials",
    label: "Materials and stock",
    description: "See the stock room, receive deliveries, record stock used and stock counts, and add delivered items to stock.",
    inUse: true,
    ownerOnly: false,
  },
  {
    key: "can_know_jobs",
    label: "Jobs and schedule",
    description: "Projects, snags, tasks and the schedule. An installer still sees only their own jobs.",
    inUse: true,
    ownerOnly: false,
  },
  { key: "can_know_payroll", label: "Payroll", description: "Day rates, salaries and similar pay details saved about a person: reading them, and saving them.", inUse: true, ownerOnly: false },
  { key: "can_know_banking", label: "Banking details", description: "Bank account details saved about a person: reading them, and saving them.", inUse: true, ownerOnly: false },
  { key: "can_know_measurements", label: "Measurements", description: "Not used by anything yet.", inUse: false, ownerOnly: false },
  {
    key: "can_capture_voice_notes",
    label: "Voice notes",
    description: "Not used by anything yet. Voice notes are open to every signed-in member.",
    inUse: false,
    ownerOnly: false,
  },
  { key: "can_invite_members", label: "Invite members", description: "Owner only.", inUse: true, ownerOnly: true },
  { key: "can_delete_data", label: "Delete data", description: "Owner only.", inUse: false, ownerOnly: true },
  {
    key: "can_manage_settings",
    label: "Settings, leads and these permissions",
    description: "Owner only. Leads, the business logo, imports and this screen.",
    inUse: true,
    ownerOnly: true,
  },
];

export const CAPABILITY_BY_KEY: Record<string, CapabilityInfo> = Object.fromEntries(CAPABILITY_CATALOG.map((c) => [c.key, c]));

// The roles whose capabilities the owner may change: every defined role except the owner.
export const EDITABLE_ROLES: string[] = Object.keys(ROLE_CAPABILITIES).filter((r) => r !== "owner");

export function isEditableCapability(key: string): boolean {
  const info = CAPABILITY_BY_KEY[key];
  return Boolean(info && info.inUse && !info.ownerOnly);
}

// Defaults with the owner's overrides applied. Ignores any override for a capability that is unknown, owner-only or unused,
// so a bad row (written by hand, or left from an earlier catalog) can never grant or take away something it should not.
export function applyOverrides(defaults: string[], overrides: Array<{ capability: string; granted: number }>): string[] {
  const applicable = overrides.filter((o) => isEditableCapability(o.capability));
  if (applicable.length === 0) return [...defaults];   // nothing to apply: exactly the defaults, in their own order
  const revoked = new Set(applicable.filter((o) => !o.granted).map((o) => o.capability));
  const kept = defaults.filter((c) => !revoked.has(c));
  // Defaults keep their own order; anything newly granted follows, in catalog order.
  const granted = CAPABILITY_CATALOG.map((c) => c.key).filter((k) => applicable.some((o) => o.capability === k && o.granted) && !kept.includes(k));
  return [...kept, ...granted];
}

const PERMISSION_TABLES: string[] = [
  "CREATE TABLE IF NOT EXISTS role_capability_overrides (role TEXT NOT NULL, capability TEXT NOT NULL, granted INTEGER NOT NULL, updated_by TEXT, updated_at TEXT, PRIMARY KEY (role, capability))",
  "CREATE TABLE IF NOT EXISTS permission_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, changed_by TEXT, role TEXT NOT NULL, capability TEXT NOT NULL, old_granted INTEGER, new_granted INTEGER, created_at TEXT)",
];

// Created the first time it is needed, so there is no migration step to run by hand. Idempotent.
export async function ensurePermissionTables(env: Env): Promise<void> {
  for (const sql of PERMISSION_TABLES) await env.OFFICE_DB.prepare(sql).run();
}

export async function readOverrides(env: Env, role: string): Promise<Array<{ capability: string; granted: number }>> {
  try {
    const { results } = await env.OFFICE_DB.prepare("SELECT capability, granted FROM role_capability_overrides WHERE role = ?")
      .bind(role)
      .all<{ capability: string; granted: number }>();
    return results ?? [];
  } catch (err) {
    // Only "the table does not exist yet" means "no overrides". Any other failure propagates: a request that cannot read
    // the owner's restrictions must fail, never quietly fall back to the wider defaults.
    if (/no such table/i.test(err instanceof Error ? err.message : String(err))) {
      await ensurePermissionTables(env);
      return [];
    }
    throw err;
  }
}

// What a role may do right now: the defaults with the owner's overrides applied. Read on every request, so a change takes
// effect immediately. The owner (and any role that is not defined) is never overridden.
export async function getRoleCapabilities(env: Env, role: string): Promise<string[]> {
  const defaults = ROLE_CAPABILITIES[role] ?? [];
  if (role === "owner" || !(role in ROLE_CAPABILITIES)) return defaults;
  const overrides = await readOverrides(env, role);
  return followParents(applyOverrides(defaults, overrides), overrides, defaults);
}

// Decided by Pierre 2026-10-04: expense totals and supplier balances used to be governed by "Money in and out" alone, and are now switches of
// their own. So that NOTHING CHANGES until the owner flips one, each follows its parent until it has been set explicitly: a role the owner had
// already switched off from "Money in and out" stays without them, and one switched on has them. An explicit setting on the new switch wins.
export const INHERITED_FROM: Record<string, string> = {
  can_know_expense_totals: "can_manage_invoices",
  can_know_supplier_balances: "can_manage_invoices",
  // Quotations (2026-10-18, step 3 of the sequence Pierre approved): a salesperson must be able to quote WITHOUT confirming payments, so quoting is its own switch. It follows money until set, so nothing changes for anyone until then.
  can_make_quotes: "can_manage_invoices",
};
// Does this capability FOLLOW its parent for this role? Yes, except for a role whose static default has the child WITHOUT the parent (sales: quoting without money): that role is independent, or "follow your parent" would strip the very
// capability its default gives it, and the permission screen would treat switching it off as "back to default" and never store it. ONE rule, used by the loader below and by the permission switch (permissions.ts), so they cannot disagree.
export function followsParent(role: string, capability: string): boolean {
  const parent = INHERITED_FROM[capability];
  if (!parent) return false;
  const defaults = ROLE_CAPABILITIES[role] ?? [];
  return !(defaults.includes(capability) && !defaults.includes(parent));
}
export function followParents(effective: string[], overrides: Array<{ capability: string; granted: number }>, staticDefaults: string[] = []): string[] {
  const explicit = new Set(overrides.filter((o) => isEditableCapability(o.capability)).map((o) => o.capability));
  let out = effective;
  for (const [child, parent] of Object.entries(INHERITED_FROM)) {
    if (explicit.has(child)) continue;
    if (staticDefaults.includes(child) && !staticDefaults.includes(parent)) continue;   // independent for this role (see followsParent)
    const parentOn = out.includes(parent);
    const childOn = out.includes(child);
    if (parentOn && !childOn) out = [...out, child];
    else if (!parentOn && childOn) out = out.filter((c) => c !== child);
  }
  return out;
}

// Real, new, per direct instruction — the first real item on
// SECURITY_AND_OPERATIONAL_READINESS.md's urgent tier, confirmed against
// the live code: 118 of 161 routes are /debug or /admin with no auth
// check at all, and only 2 of the other 43 had one. The fix is one
// central, default-deny gate rather than 37 separate edits — which is
// also the fix for the *class* of mistake, not just the instances:
// every endpoint added since has been open by default, including six
// added in a single session. Anything not on PUBLIC_ROUTES now needs a
// valid session with an active membership.
//
// Deliberately staged, and deliberately off until switched on:
//   Stage 1 (this) — every app-facing JSON route.
//   Stage 2 — /.../pdf routes, exempted below because they open in an
//     external viewer via launchUrl and cannot send an Authorization
//     header; they need short-lived signed links, a real second step.
//   Stage 3 — /debug/* and /admin/*, exempted below because gating
//     them today would break the curl workflow used to run this whole
//     system; they need a separate admin secret first.
// Flipping this constant is a one-line change through the same deploy
// pipeline, and so is reverting it — neither depends on the app being
// able to reach the backend, so a lockout can never trap the fix.
const ENFORCE_APP_AUTH = true;

const PUBLIC_ROUTES = new Set([
  "/",
  "/health",
  "/auth/google/login",
  "/auth/google/callback",
  "/auth/signup",
  "/auth/join",
  "/auth/exchange",
  // Billing (billing.ts): the pay page the app opens in a browser (an unguessable order id is its only key), PayFast's notification address (authenticated by its signature and by PayFast's own confirmation), and the two pages the payer returns to.
  "/billing/pay",
  "/billing/payfast/notify",
  "/billing/return",
  "/billing/cancelled",
  "/billing/plans",
  "/billing/start",
  "/billing/update-card",
  "/billing/card-updated",
  "/auth/logout",
  "/auth/me",
]);
// Assistant sign-in (mcp-oauth-routes.ts): discovery, registration, authorize, consent and token. Public by design: the person has no session yet, and each step is proven by a signed value, the Google sign-in and the owner check, not by a session.
for (const p of OAUTH_PUBLIC_PATHS) PUBLIC_ROUTES.add(p);

// Real, new, per direct instruction — stage 3. The app itself depends on
// exactly these 7 /debug routes (found by grepping main.dart, not
// assumed), so they cannot get the blanket /debug exemption below —
// they need real session + role rules like any other route, added to
// ROUTE_RULES. Everything else under /debug or /admin instead needs the
// existing X-Admin-Key check further down, the same real mechanism
// already protecting /admin since 13 July, now reused rather than
// duplicated with a second secret.
const APP_DEBUG_ROUTES = new Set([
  "/debug/financial-snapshot",
  "/debug/schedule",
  "/debug/captures",
  "/debug/tasks-list",
  "/debug/suppliers-list",
  "/debug/finance-list",
  "/debug/characters-list",
]);

// A route the admin key opens: every /admin and /debug route except the few the app itself uses (those need a signed-in session instead).
export function isAdminPath(path: string): boolean {
  return (path.startsWith("/admin/") || path.startsWith("/debug/")) && !APP_DEBUG_ROUTES.has(path);
}

// Real, new, per direct instruction — the second layer. The gate above
// proves *who* someone is; this decides *what they may do*, and it is
// what makes a restricted role real: the message path already enforced
// roles per write, but every REST route checked nothing, and the app
// itself only displays the role — it hides no rooms. Same discipline as
// the gate: deployed off, switched on deliberately.
//
// Two rules do most of the work. The owner always passes, checked by role
// rather than by capability list (the owner's list deliberately lacks
// can_capture_voice_notes, so a capability-only check could lock the
// owner out). And anything a restricted role is not explicitly allowed is
// denied by default, so an endpoint added later is owner-only until
// someone decides otherwise — the same default-deny that fixed the
// original problem, one layer down.
export const ENFORCE_CAPABILITIES = true;

// Who may confirm, reject or edit a held action, by its type. Creating a
// held action is harmless — that is why uploads are open to every member
// — executing one is what needs a role. Derived from the 17 types the
// confirm handler dispatches on. Deliberately absent, so owner-only:
// character_fact (staff and supplier details), imported_invoice, and
// schema_candidate — and any type added in future, until classified.
export const ACTION_TYPE_CAPABILITY: Record<string, string[]> = {
  // The ENGINE's held actions (branch engine-phase1): this says only who may TRY to confirm one. Each contract checks its own engine permission again at the door and at confirm (capability-contract.ts).
  "engine.payment.record": ["can_manage_invoices"],
  "engine.payment.correct": ["can_manage_invoices"],
  "engine.invoice.issue": ["can_manage_invoices"],
  "engine.party.create": ["can_manage_invoices"],
  "engine.party.edit": ["can_manage_invoices"],
  "engine.credit_note.issue": ["can_manage_invoices"],
  "engine.credit.apply": ["can_manage_invoices"],
  "engine.refund.record": ["can_manage_invoices"],
  "engine.credit_note.void": ["can_manage_invoices"],
  "engine.debit_note.issue": ["can_manage_invoices"],
  "engine.allocation.remove": ["can_manage_invoices"],
  "engine.refund.void": ["can_manage_invoices"],
  "engine.payment.allocate": ["can_manage_invoices"],
  "engine.payment.refund": ["can_manage_invoices"],
  "engine.expense.record": ["can_manage_invoices"],
  "engine.expense.void": ["can_manage_invoices"],
  "engine.item.create": ["can_manage_invoices"],
  "engine.item.revise": ["can_manage_invoices"],
  "engine.location.create": ["can_manage_invoices"],
  // the person on site may PROPOSE a stock movement (the legacy materials capability), but a money role approves it
  "engine.stock.receive": ["can_manage_invoices"],
  "engine.stock.issue": ["can_manage_invoices"], "engine.stock.order": ["can_manage_invoices"], "engine.sale.handover": ["can_manage_invoices"], "engine.job.load": ["can_manage_invoices"], "engine.job.returned": ["can_manage_invoices"], "engine.job.sourced": ["can_manage_invoices"],
  "engine.stock.transfer": ["can_manage_invoices"],
  "engine.stock.relot": ["can_manage_invoices"],
  "engine.stock.adjust": ["can_manage_invoices"],
  "engine.stock.reverse": ["can_manage_invoices"],
  "engine.stock.reserve": ["can_manage_invoices"],
  "engine.stock.release": ["can_manage_invoices"],
  "engine.stock.count": ["can_manage_invoices"],
  "engine.stock.receive_delivery": ["can_manage_invoices"],
  "engine.item.price": ["can_manage_invoices"],
  "engine.supplier_prices.import": ["can_manage_invoices"], "engine.price_list.load": ["can_manage_invoices"], "engine.item.system": ["can_manage_invoices"], "engine.item.sort": ["can_manage_invoices"],
  "engine.stock.return": ["can_manage_invoices"],
  "engine.stock.write_down": ["can_manage_invoices"],
  "engine.supplier_invoice.record": ["can_manage_invoices"],
  "engine.supplier_invoice.void": ["can_manage_invoices"],
  "engine.supplier_payment.record": ["can_manage_invoices"],
  "engine.purchase_order.create": ["can_manage_invoices"],
  "engine.purchase_order.cancel": ["can_manage_invoices"],
  // field staff may PROPOSE a receipt (the legacy materials capability), but approving one needs a money role: the person on site says what arrived, a manager approves it
  "engine.goods.receive": ["can_manage_invoices"], "engine.delivery.arrive": ["can_manage_invoices"], "engine.paper.record": ["can_manage_invoices"],
  "engine.business.profile.set": ["can_manage_settings"],
  "engine.business.brand.set": ["can_manage_settings"], "engine.business.card.set": ["can_manage_settings"],
  "engine.tax_lock.set": ["can_manage_settings"],
  "engine.books_lock.set": ["can_manage_settings"],
  "engine.bank_statement.import": ["can_manage_settings"],
  "engine.year_end.set": ["can_manage_settings"],
  "engine.bank_account.add": ["can_manage_settings"],
  "engine.bank.transfer": ["can_manage_settings"],
  "engine.year.close": ["can_manage_settings"],
  "engine.year.reopen": ["can_manage_settings"],
  "engine.bank_match.confirm": ["can_manage_settings"],
  "engine.bank_match.undo": ["can_manage_settings"],
  "engine.journal.post": ["can_manage_settings"],
  "engine.opening.balances": ["can_manage_settings"],
  "engine.journal.reverse": ["can_manage_settings"],
  "engine.timeoff.record": ["can_manage_invoices", "can_make_quotes"],
  "engine.timeoff.cancel": ["can_manage_invoices", "can_make_quotes"],
  "engine.asset.register": ["can_manage_invoices", "can_make_quotes"],
  "engine.asset.service": ["can_manage_invoices", "can_make_quotes"],
  "engine.asset.retire": ["can_manage_invoices", "can_make_quotes"],
  "engine.case.open": ["can_manage_invoices", "can_make_quotes"],
  "engine.case.assign": ["can_manage_invoices", "can_make_quotes"],
  "engine.case.resolve": ["can_manage_invoices", "can_make_quotes"],
  "engine.lead.create": ["can_manage_invoices", "can_make_quotes"],
  "engine.lead.advance": ["can_manage_invoices", "can_make_quotes"],
  "engine.lead.win": ["can_manage_invoices", "can_make_quotes"],
  "engine.lead.lose": ["can_manage_invoices", "can_make_quotes"],
  "engine.lead.edit": ["can_manage_invoices", "can_make_quotes"],
  "engine.case.edit": ["can_manage_invoices", "can_make_quotes"],
  "engine.asset.edit": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.create": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.schedule": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.assign": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.place": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.cancel": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.link": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.complete": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.snag_raise": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.snag_close": ["can_manage_invoices", "can_make_quotes"], "engine.job.snag_change": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.log_time": ["can_manage_invoices", "can_make_quotes"],
  "engine.job.time_void": ["can_manage_invoices", "can_make_quotes"],
  "engine.quotation.create": ["can_manage_invoices", "can_make_quotes"],
  "engine.quotation.revise": ["can_manage_invoices", "can_make_quotes"],
  "engine.quotation.take_option": ["can_manage_invoices", "can_make_quotes"],
  "engine.quotation.reprice": ["can_manage_invoices", "can_make_quotes"],
  "engine.quotation.link_lines": ["can_manage_invoices", "can_make_quotes"],
  "engine.quotation.accept": ["can_manage_invoices", "can_make_quotes"],
  "engine.quotation.invoice": ["can_manage_invoices"],
  "engine.quotation.order": ["can_manage_invoices"],
  invoice: ["can_manage_invoices"],
  quotation: ["can_make_quotes"],
  convert_quote: ["can_manage_invoices"],
  payment: ["can_manage_invoices"],
  expense: ["can_manage_invoices"],
  supplier_invoice: ["can_manage_invoices"],
  supplier_payment: ["can_manage_invoices"],
  variance_disposition: ["can_manage_invoices"],
  // Installers receive deliveries on site; accountants reconcile them.
  goods_received: ["can_manage_invoices", "can_know_materials"],
  // "Add this delivery to stock?" (decided 2026-10-03, Pierre: ask on delivery). Anyone who may know
  // materials may answer it, since stock is gated by can_know_materials everywhere else too.
  stock_add: ["can_know_materials"],
  cancel_order: ["can_manage_invoices"],
  reopen_order: ["can_manage_invoices"],
  link_order: ["can_manage_invoices"],
  job_scope_amendment: ["can_know_jobs"],
  project_ambiguity: ["can_know_jobs"],
  // Identity questions can come up in either role's dictation.
  ambiguous_person: ["can_know_jobs", "can_manage_invoices"],
  identity_collision: ["can_know_jobs", "can_manage_invoices"],
  customer_fact: ["can_know_jobs", "can_manage_invoices"],
};

// Whether a caller may resolve (confirm or reject) a pending action of this type. This is exactly the rule the confirm
// and reject routes apply, written once so that "forget that" can use it too: the owner may resolve anything (only the
// owner holds can_manage_settings, and a type with no entry is owner-only); anyone else needs a capability listed for the
// type. "Forget that" used to abandon the most recent pending action whoever it belonged to, so an installer, or a role
// with no permissions at all, could abandon the owner's pending R98,000 invoice, which they cannot reject through the
// normal route (found by the characterization recordings 2026-10-03).
export function canResolveActionType(actionType: string, capabilities: string[]): boolean {
  if (capabilities.includes("can_manage_settings")) return true;
  const needed = ACTION_TYPE_CAPABILITY[actionType];
  return Boolean(needed && needed.some((c) => capabilities.includes(c)));
}

// Who may DICTATE (create) each intent — the creation-time counterpart to
// ACTION_TYPE_CAPABILITY above, which says who may CONFIRM a held action.
// Until now creation was gated by a hand-kept list in index.ts that was
// open by default: an intent nobody remembered to list was silently
// allowed, which is exactly how five real financial intents went
// ungated until they were audited by hand (see
// PROCESS_ONE_EXTRACTION_REWRITE.md, validation results, Step 3).
//
// This table is exhaustive by construction. It is typed
// Record<intent, ...>, so adding a value to the intent union in
// types.ts without a row here is a compile error, and
// tools/role-matrix.test.js (which loads this very file) asserts the
// same at test time. "Open" is therefore always a written-down choice,
// never an omission.
//
//   produces — the held action types this intent can create ([] means it
//              records directly, or only reads). Nested outputs count.
//   create   — any-of capabilities, or "open" (deliberately ungated).
//   refusal  — what a refused role is told.
//   reason   — REQUIRED whenever create and confirm disagree for a role
//              (a role that can create but never confirm, or confirm but
//              not create); the test enforces this, so a disagreement is
//              always a recorded decision rather than an accident.
//
// The upload handlers (/files/document, /files/photo) use the same rows,
// keyed by what the upload would do: supplier_invoice (a held money action),
// goods_received (a direct stock write) and supplier_statement (a money
// read). They decide by the supplier an upload resolves to, not by a spoken
// intent, so they call intentCreationRefusal with those three keys.
//
// A value that is not an intent at all (null, or something the model
// invented) is not gated here: nothing handles it, so there is nothing
// to protect; that is the same behaviour as before this table existed.
export interface IntentRule {
  produces: string[];
  create: string[] | "open";
  refusal?: string;
  reason?: string;
}

const MONEY_REFUSAL =
  "Recording payments, invoices, quotations, or supplier transactions isn't available for your role — let someone with that permission know.";
const LEADS_REFUSAL = "Managing leads isn't available for your role — let someone with that permission know.";
const STATEMENT_REFUSAL = "Checking supplier statements isn't available for your role — let someone with that permission know.";
const STOCK_REFUSAL = "Recording stock isn't available for your role — let someone with that permission know.";

export const INTENT_RULES: Record<Extraction["intent"], IntentRule> = {
  // Money.
  payment: { produces: ["payment"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  expense: { produces: ["expense"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  invoice: {
    produces: ["invoice", "job_scope_amendment"],
    create: ["can_manage_invoices"],
    refusal: MONEY_REFUSAL,
    reason:
      "The invoice branch also records a job scope and can raise a job_scope_amendment, which installers may confirm; only the invoice itself needs can_manage_invoices.",
  },
  quotation: { produces: ["quotation"], create: ["can_make_quotes"], refusal: MONEY_REFUSAL },
  price_scope: { produces: ["invoice", "quotation"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  convert_quote: { produces: ["convert_quote"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  supplier_invoice: { produces: ["supplier_invoice"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  supplier_payment: { produces: ["supplier_payment"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  variance_disposition: { produces: ["variance_disposition"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  // A direct write with no held action: this creation gate is its ONLY gate.
  purchase_order: { produces: [], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  // Cancelling is a held action (destructive, so it asks first), gated like placing the order.
  cancel_order: { produces: ["cancel_order"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  // Bringing a cancelled order back: the mirror of cancelling it, held and gated the same way.
  reopen_order: { produces: ["reopen_order"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  // Linking an existing order to the customer it was for: held and gated like cancelling it (it moves costs between jobs).
  link_order: { produces: ["link_order"], create: ["can_manage_invoices"], refusal: MONEY_REFUSAL },
  // Decision recorded 2026-10-02 (Pierre): installers may dictate goods
  // received. They already confirm deliveries on site, and the upload path
  // already lets any member record a delivery note, so refusing dictation
  // alone protected nothing. Creation now uses the same any-of set as
  // confirmation (can_manage_invoices OR can_know_materials).
  goods_received: {
    produces: ["goods_received"],
    create: ["can_manage_invoices", "can_know_materials"],
    refusal: MONEY_REFUSAL,
  },
  // Decision recorded 2026-10-02 (Pierre): gate creation for money and
  // stock only. Stock movements are direct writes, so they are gated here
  // with can_know_materials, the capability the REST layer already uses for
  // /stock. Owner, accountant and installer all hold it, so today this
  // changes nothing for them; it makes the rule explicit and keeps a future
  // role with no materials access from writing stock by dictation.
  register_stock_item: { produces: [], create: ["can_know_materials"], refusal: STOCK_REFUSAL },
  // How many of one unit are in another for a material (a box of laminate is 2.2 sqm). A direct write, gated like the rest of stock.
  set_unit_conversion: { produces: [], create: ["can_know_materials"], refusal: STOCK_REFUSAL },
  // Removing a saved conversion: gated like saving one, and a direct write (it is said again to bring it back).
  forget_unit_conversion: { produces: [], create: ["can_know_materials"], refusal: STOCK_REFUSAL },
  stock_usage: { produces: [], create: ["can_know_materials"], refusal: STOCK_REFUSAL },
  stocktake: { produces: [], create: ["can_know_materials"], refusal: STOCK_REFUSAL },
  // Decision recorded 2026-10-02 (Pierre): money is gated. A supplier
  // statement upload compares the supplier's claimed balance with the real
  // amount owed and RETURNS both, so reading it is a money read; installers
  // cannot see supplier balances anywhere else (/embers/suppliers needs
  // can_manage_invoices), so they must not get them through an upload.
  supplier_statement: { produces: [], create: ["can_manage_invoices"], refusal: STATEMENT_REFUSAL },
  // Owner-only, matching the REST layer (leads need can_manage_settings).
  lose_lead: { produces: [], create: ["can_manage_settings"], refusal: LEADS_REFUSAL },

  // Deliberately open today. Each is a direct write or a read, not a held action.
  work_observation: {
    produces: ["quotation", "job_scope_amendment"],
    create: "open",
    reason:
      "A measurement records regardless of role; the quotation it can nest is gated inline on can_manage_invoices, and an amendment hold is confirmed by can_know_jobs.",
  },
  raise_snag: { produces: [], create: "open" },
  resolve_snag: { produces: [], create: "open" },
  raise_lead: { produces: [], create: "open" },
  lookup: { produces: [], create: "open", reason: "Read-only; read access is gated per fact set inside the lookup itself." },
  reminder: { produces: [], create: "open" },
  task_complete: { produces: [], create: "open" },
  note: { produces: [], create: "open" },
  forget_last: { produces: [], create: "open" },
  other: { produces: [], create: "open" },
};

// Whether an intent's data has structured, permission-gated storage of its own, so that its raw transcript must
// NEVER also be left in a free-text note. Notes bypass every capability gate: a supplier's or customer's note is
// read back to anyone who looks that person up. This was a hand-kept list of six intents in index.ts (fixed once,
// 2026-07-17, for payments); the money intents added afterwards (supplier payments, supplier invoices, purchase
// orders, credits, quote conversions, deliveries) were never added to it, so "paid Floornet R10000" went into
// the supplier's note and an installer's lookup of that supplier was built from it (reproduced 2026-10-03 with
// the characterization harness). It is now DERIVED from the table above, so a new money intent is covered the
// moment it is gated: any intent a role needs can_manage_invoices to create is money.
//
// Decided by Pierre 2026-10-04: stock, snags and leads keep their sentences out of notes too. They are not money, but each
// has structured storage of its own (the stock ledger, the snag list, the lead list), so the sentence is duplicated into a
// note that anyone who looks the person up will read. They are named explicitly, with work_observation (an open intent
// with a job scope of its own), because what they are gated by (or not at all) says nothing about whether they have a
// structured home.
const ALSO_STRUCTURED_BUT_OPEN: ReadonlySet<string> = new Set([
  "work_observation",
  "register_stock_item",
  "stock_usage",
  "stocktake",
  "raise_snag",
  "resolve_snag",
  "raise_lead",
  "lose_lead",
  "set_unit_conversion",
  "forget_unit_conversion",
  "reopen_order",
  "link_order",
]);

export function intentKeepsOutOfNotes(intent: string | null | undefined): boolean {
  const key = intent ?? "";
  if (!Object.prototype.hasOwnProperty.call(INTENT_RULES, key)) return false;
  if (ALSO_STRUCTURED_BUT_OPEN.has(key)) return true;
  const rule = INTENT_RULES[key as Extraction["intent"]];
  // Quoting is money too (a quote's sentence names a customer and a price): it moved from "Money in and out" to its own switch, and this must still say so, or a dictated quote would land in a note an installer can read.
  return Array.isArray(rule.create) && (rule.create.includes("can_manage_invoices") || rule.create.includes("can_make_quotes"));
}

// ---------------------------------------------------------------------------------------------------------------------------
// Which intents may only FIND a customer or a supplier, and never create one. Rewrite Phase 3, step 3 (2026-10-04).
//
// This was two long conditions inside processOneExtraction's opening step, edited by hand six times as intents were added, once with an
// intent removed from one list and not the other. The reason is old and sound (found 2026-07-11: a lookup for a Jenny who does not exist
// silently created her): a sentence that only asks, or that acts on something that must already exist, must never create anyone. Now one
// table, beside INTENT_RULES, so the rule can be read, tested and changed in one place. The two lists differ by exactly one intent:
// an order may create a NEW SUPPLIER (ordering from someone for the first time is normal) but never a customer (a name after "for" is
// who it is for, not someone to create).
// ---------------------------------------------------------------------------------------------------------------------------
export const INTENTS_THAT_ONLY_FIND_CUSTOMERS: ReadonlySet<string> = new Set([
  "lookup",
  "cancel_order",
  "reopen_order",
  "link_order",
  "set_unit_conversion",
  "forget_unit_conversion",
  "supplier_statement",
  "purchase_order",
]);
export const INTENTS_THAT_ONLY_FIND_CHARACTERS: ReadonlySet<string> = new Set([
  "lookup",
  "cancel_order",
  "reopen_order",
  "link_order",
  "set_unit_conversion",
  "forget_unit_conversion",
  "supplier_statement",
]);
export function intentOnlyFindsCustomers(intent: string | null | undefined): boolean {
  return INTENTS_THAT_ONLY_FIND_CUSTOMERS.has(intent ?? "");
}
export function intentOnlyFindsCharacters(intent: string | null | undefined): boolean {
  return INTENTS_THAT_ONLY_FIND_CHARACTERS.has(intent ?? "");
}

// The refusal message for a role that may not create this intent, or null
// if it may. Anything that is not a known intent is allowed through (see above).
export function intentCreationRefusal(intent: string | null | undefined, capabilities: string[]): string | null {
  const key = intent ?? "";
  if (!Object.prototype.hasOwnProperty.call(INTENT_RULES, key)) return null;
  const rule = INTENT_RULES[key as Extraction["intent"]];
  if (rule.create === "open") return null;
  if (rule.create.some((c) => capabilities.includes(c))) return null;
  return rule.refusal ?? MONEY_REFUSAL;
}

// The structured twin of intentCreationRefusal: the same decision, in the closed vocabulary of refusals.ts. null when the role may create the intent.
export function refusalFromCreationMessage(message: string | null): Refusal | null {
  if (message === null) return null;
  return cannotRecord(message === LEADS_REFUSAL ? "leads" : message === STATEMENT_REFUSAL ? "statements" : message === STOCK_REFUSAL ? "stock" : "money");
}
export function intentCreationRefusalInfo(intent: string | null | undefined, capabilities: string[]): Refusal | null {
  return refusalFromCreationMessage(intentCreationRefusal(intent, capabilities));
}

// Any active member, whatever their role. Uploads are safe here because
// they only ever create a held action; the confirmation is what is
// checked, by type, below.
const MEMBER_OPEN_ROUTES: Array<{ method: string; path: RegExp }> = [
  // A member's own devices: see them, sign one or all out (devices.ts). Every role may, because it only ever touches the caller's own sessions.
  { method: "GET", path: /^\/auth\/devices$/ },
  { method: "POST", path: /^\/auth\/devices\/(revoke|revoke-all)$/ },
  // News to the member's own closed app (push.ts): what this phone needs, its address, off, and a test. Only ever the caller's own session; who is told WHAT is decided when something happens, by what each member may do.
  { method: "GET", path: /^\/auth\/push$/ },
  { method: "POST", path: /^\/auth\/push(\/(off|test))?$/ },
  { method: "POST", path: /^\/auth\/stepup\/(start|exchange)$/ },   // a member proves it is them again before a money approval (signin.ts)
  // The engine's record view and its proposals (worker/src/engine): any member may ASK. What a record shows is decided per kind (a record the member may not see answers as one that does not exist) and a proposal is
  // checked against the engine permission of its capability at the door; the mode gate refuses both in a business that does not use the engine.
  { method: "GET", path: /^\/engine\/records\/[a-z]+\/\d+$/ },
  { method: "POST", path: /^\/engine\/shares\/revoke$/ },   // any member who can see the document (checked when it runs): stopping a link is protective, so it is never held for approval
  { method: "GET", path: /^\/engine\/shares$/ },
  { method: "GET", path: /^\/engine\/card$/ },   // any member may see and send the business card: it is made to be handed out; changing it is a held change (business.manage)
  { method: "GET", path: /^\/engine\/card\/photo$/ },   // the photo of the business's own printed card, seen by whoever may send it
  { method: "GET", path: /^\/engine\/faults(?:\/picture)?$/ },   // any member: what they reported themselves; whoever runs the business sees all of it (fault-reports.ts)
  { method: "POST", path: /^\/engine\/faults(?:\/state)?$/ },
  { method: "POST", path: /^\/engine\/problem$/ },   // any member: a screen that broke on their phone says so itself; it holds nothing of the business (app-problems.ts)
  { method: "GET", path: /^\/engine\/lesson$/ },   // what a card may teach: answered only to somebody who may approve that card (checked when it runs)
  { method: "GET", path: /^\/engine\/glossary$/ },   // any member: the business's own words
  { method: "POST", path: /^\/engine\/glossary$/ },   // a member's own act, direct and attributed, like any memory
  { method: "GET", path: /^\/engine\/memory$/ },   // any member: each memory is shown only to someone who may see the record it is about (checked when it runs)
  { method: "POST", path: /^\/engine\/memory(\/void)?$/ },   // remembering and withdrawing are the member's own acts: direct, attributed, never held
  { method: "GET", path: /^\/engine\/inbox$/ },   // any member: each message is shown only to someone who may see the customer it belongs to; an unmatched one only to whoever manages the business (checked when it runs)
  { method: "GET", path: /^\/engine\/inbox\/file$/ },   // any member: the file is served only for a message this member may see (inbox.file decides when it runs); a hidden message answers like a missing one
  { method: "POST", path: /^\/engine\/inbox(\/match)?$/ },   // recording what arrived, and saying where it belongs, are the member's own acts: direct, attributed, never held
  { method: "GET", path: /^\/engine\/export(\/link|\/share)?$/ },   // any member: what is printed is read through the same capability the screen uses, so it holds the same permission (print.ts)
  { method: "POST", path: /^\/engine\/proposals$/ },
  { method: "POST", path: /^\/engine\/import\/(parties|items)\/preview$/ },   // reading a pasted list: the read itself holds the permission (party.manage or stock.manage), and it records nothing
  // A model as one more interpreter (engine/interpret.ts): any member may ASK; the model is shown only what this member may already do, and what it chooses goes through the same door, so every permission is checked there.
  { method: "POST", path: /^\/engine\/(interpret|converse|ask)$/ },   // converse (engine/converse.ts) is the same: any member may ask, and every read it makes is checked for that member
  { method: "POST", path: /^\/engine\/capture\/audio$/ },
  { method: "POST", path: /^\/engine\/capture\/(photo|document)$/ },   // a voice note: stored, heard, then read through the same door as typed text (engine-capture.ts)
  { method: "GET", path: /^\/engine\/find$/ },   // any member may look; the answer holds only records that member could open (finder.ts)
  { method: "POST", path: /^\/engine\/(capture|inbox)\/paper$/ },   // who may file a paper, who may only send one to the office, and whose message it is are decided in engine-paper.ts when it runs
  { method: "POST", path: /^\/messages\/text$/ },
  // The history of what the person said and what The Office did (history.ts): open to every member exactly like the message routes, because a member only ever receives their OWN turns; the owner's "everyone" view is checked inside the handler (can_manage_settings).
  { method: "GET", path: /^\/history$/ },
  // The dry run for workspace context (context.ts): it only echoes what it WOULD accept, reads nothing and changes nothing.
  { method: "POST", path: /^\/context\/check$/ },
  // Voice is the same input as text, and the message path already checks
  // capabilities per write, so it is open to every member exactly as text is.
  { method: "POST", path: /^\/files\/(audio|photo|document)$/ },
  { method: "GET", path: /^\/actions\/pending$/ },
  { method: "GET", path: /^\/embers\/pending$/ },
  { method: "GET", path: /^\/business-profile\/logo$/ },
];

export const ROUTE_RULES: Array<{ method: string; path: RegExp; anyOf: string[] }> = [
  // What a customer owes, from the engine's ledger (worker/src/engine): the same knowledge the debtors report needs.
  // Draft invoices: the same capability that issues an invoice (drafts.edit sits with can_manage_invoices in the engine's own permissions, checked again in the route).
  { method: "POST", path: /^\/engine\/drafts$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/drafts\/\d+$/, anyOf: ["can_manage_invoices"] },
  { method: "PUT", path: /^\/engine\/drafts\/\d+$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/evidence$/, anyOf: ["can_manage_invoices", "can_know_materials", "can_make_quotes", "can_know_expense_totals", "can_know_supplier_balances"] },   // a photo kept with a delivery or a paper: whoever may see the record it belongs to (checked for that one photo when it runs)
  { method: "GET", path: /^\/engine\/papers$/, anyOf: ["can_manage_invoices", "can_know_materials", "can_make_quotes", "can_know_expense_totals", "can_know_supplier_balances"] },   // the list holds only what this member may see (papers.ts)
  { method: "GET", path: /^\/engine\/receivables$/, anyOf: ["can_know_debtors"] },
  { method: "GET", path: /^\/engine\/quotes\/path$/, anyOf: ["can_know_debtors"] },   // everybody from quote to paid: quotes and money in one line, so only for whoever may see what is owed; the read asks for both again
  // Finding customers and suppliers (the engine's parties.find): the same people who may read receivables; the contract checks its own engine permission (party.read) again.
  { method: "GET", path: /^\/engine\/parties$/, anyOf: ["can_know_debtors"] },
  { method: "GET", path: /^\/engine\/business$/, anyOf: ["can_manage_settings"] },
  { method: "GET", path: /^\/engine\/credits$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/vat$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/expenses$/, anyOf: ["can_know_expense_totals", "can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/purchase-orders$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "GET", path: /^\/engine\/items$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "GET", path: /^\/engine\/stock$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "GET", path: /^\/engine\/stock\/ledger$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "GET", path: /^\/engine\/stock\/reservations$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "GET", path: /^\/engine\/stock\/count-plan$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "POST", path: /^\/engine\/deliveries\/photo$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "POST", path: /^\/engine\/stock\/order-plan$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/stock\/line$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "GET", path: /^\/engine\/stock\/reorder$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "GET", path: /^\/engine\/stock\/writedowns$/, anyOf: ["can_manage_invoices", "can_know_material_prices"] },
  { method: "GET", path: /^\/engine\/stock\/valuation$/, anyOf: ["can_manage_invoices", "can_know_material_prices"] },
  { method: "GET", path: /^\/engine\/stock\/rollforward$/, anyOf: ["can_manage_invoices", "can_know_material_prices"] },
  // The books (G4, read-only): the owner (settings) and whoever may know profit; the same pair the engine's own ledger.read permission is mapped from (permissions.ts).
  { method: "GET", path: /^\/engine\/ledger\/(trial-balance|account|profit-and-loss|balance-sheet|suspense|reconciliation|bank-suggestions|bank-reconciliation|bank-accounts|cash-flow|cash-flow-indirect|years)$/, anyOf: ["can_know_profit", "can_manage_settings"] },
  { method: "GET", path: /^\/engine\/business\/place$/, anyOf: ["can_manage_invoices", "can_make_quotes", "can_manage_settings"] },
  { method: "GET", path: /^\/engine\/sorts$/, anyOf: ["can_manage_invoices"] },
  { method: "POST", path: /^\/engine\/sorts\/no$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/item-systems$/, anyOf: ["can_make_quotes"] },
  { method: "POST", path: /^\/engine\/item-systems\/build$/, anyOf: ["can_make_quotes"] },
  { method: "POST", path: /^\/engine\/quotes\/compare$/, anyOf: ["can_make_quotes"] },
  { method: "POST", path: /^\/engine\/quotes\/scenarios(\/drop|\/margin)?$/, anyOf: ["can_make_quotes"] },
  { method: "POST", path: /^\/engine\/quotes\/cost$/, anyOf: ["can_make_quotes"] },
  { method: "POST", path: /^\/engine\/quotes\/(draft|products|reopen|said)$/, anyOf: ["can_make_quotes"] },
  { method: "POST", path: /^\/engine\/quotes\/next$/, anyOf: ["can_manage_invoices", "can_make_quotes"] },   // the page after a yes
  { method: "POST", path: /^\/engine\/quotes\/material$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/quotes\/photos$/, anyOf: ["can_make_quotes"] },
  { method: "POST", path: /^\/engine\/quotes\/photos$/, anyOf: ["can_make_quotes"] },
  { method: "GET", path: /^\/engine\/supplier-prices$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/supplier-prices\/compare$/, anyOf: ["can_manage_invoices"] },
  { method: "POST", path: /^\/engine\/supplier-prices\/preview$/, anyOf: ["can_manage_invoices"] },
  { method: "POST", path: /^\/engine\/price-lists\/(read|check)$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/engine\/prices$/, anyOf: ["can_manage_invoices", "can_make_quotes"] },
  { method: "GET", path: /^\/engine\/stock\/fulfilment$/, anyOf: ["can_manage_invoices", "can_know_materials"] },
  { method: "GET", path: /^\/engine\/reports\/aged-receivables$/, anyOf: ["can_know_debtors"] },
  { method: "GET", path: /^\/engine\/reports\/aged-payables$/, anyOf: ["can_manage_invoices", "can_know_supplier_balances"] },
  { method: "GET", path: /^\/engine\/reports\/job-profit$/, anyOf: ["can_know_jobs"] },
  { method: "GET", path: /^\/engine\/jobs\/signoff$/, anyOf: ["can_know_jobs"] },   // what the customer said of finished work
  { method: "POST", path: /^\/engine\/jobs\/show$/, anyOf: ["can_manage_invoices", "can_make_quotes"] },   // whether its photos may be shown, and that they were
  { method: "POST", path: /^\/engine\/jobs\/snag-local$/, anyOf: ["can_manage_invoices", "can_make_quotes"] },   // whether what a snag needs is ordered or got locally: a plan, no figure
  { method: "GET", path: /^\/engine\/jobs\/week$/, anyOf: ["can_know_jobs"] },   // the week, who is where
  { method: "GET", path: /^\/engine\/weather$/, anyOf: ["can_know_jobs"] },   // the coming days, and the jobs outside the rain falls on
  { method: "GET", path: /^\/engine\/marketing$/, anyOf: ["can_know_jobs"] },   // every finished job and what was shown of it
  { method: "GET", path: /^\/engine\/marketing\/link$/, anyOf: ["can_know_jobs"] },   // the address in a post; the door asks for the right to manage jobs as well (engine-post.ts)
  { method: "GET", path: /^\/engine\/jobs\/now$/, anyOf: ["can_know_jobs"] },   // the jobs that need somebody now; it only reads what the list of jobs holds
  { method: "GET", path: /^\/engine\/brand$/, anyOf: ["can_manage_settings"] },
  { method: "GET", path: /^\/engine\/business\/place$/, anyOf: ["can_manage_settings"] },
  { method: "POST", path: /^\/engine\/card\/photo$/, anyOf: ["can_manage_settings"] },
  { method: "GET", path: /^\/engine\/brand\/logo$/, anyOf: ["can_manage_settings"] },
  { method: "POST", path: /^\/engine\/brand\/logo$/, anyOf: ["can_manage_settings"] },
  { method: "GET", path: /^\/engine\/reports\/change$/, anyOf: ["can_know_profit"] },
  { method: "GET", path: /^\/engine\/reports\/monthly$/, anyOf: ["can_know_profit"] },
  { method: "GET", path: /^\/engine\/measures$/, anyOf: ["can_know_debtors", "can_manage_invoices", "can_know_supplier_balances", "can_know_jobs"] },
  { method: "GET", path: /^\/engine\/margin$/, anyOf: ["can_manage_invoices", "can_know_material_prices"] },
  { method: "GET", path: /^\/engine\/goods-unbilled$/, anyOf: ["can_manage_invoices", "can_know_supplier_balances"] },
  { method: "GET", path: /^\/engine\/supplier-invoices$/, anyOf: ["can_manage_invoices", "can_know_supplier_balances"] },
  { method: "GET", path: /^\/engine\/invoices$/, anyOf: ["can_know_debtors"] },
  // What needs attention (needs-attention.md): any member who may read at least one kind of thing on the list may ask; the read itself shows each person only the sections their own permissions allow, so this door only keeps out members who could see none of it.
  { method: "GET", path: /^\/engine\/attention$/, anyOf: ["can_know_debtors", "can_manage_invoices", "can_know_supplier_balances", "can_know_jobs", "can_make_quotes", "can_know_materials"] },
  // The review (ai-review.md) is made only from that same list, so the same members may ask; it writes nothing.
  { method: "GET", path: /^\/engine\/review$/, anyOf: ["can_know_debtors", "can_manage_invoices", "can_know_supplier_balances", "can_know_jobs", "can_make_quotes", "can_know_materials"] },
  { method: "GET", path: /^\/engine\/quotations$/, anyOf: ["can_manage_invoices", "can_make_quotes"] },
  // Money — accountant and owner.
  { method: "GET", path: /^\/customers\/\d+\/profitability$/, anyOf: ["can_know_profit"] },
  { method: "PATCH", path: /^\/(invoices|customers)\/\d+$/, anyOf: ["can_manage_invoices"] },
  { method: "PATCH", path: /^\/quotations\/\d+$/, anyOf: ["can_make_quotes"] },
  { method: "GET", path: /^\/suppliers\/\d+\/discrepancies$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/delivery-exceptions$/, anyOf: ["can_manage_invoices"] },
  { method: "POST", path: /^\/suppliers\/discrepancies\/\d+\/resolve$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/embers\/finance$/, anyOf: ["can_know_debtors", "can_know_profit"] },
  { method: "GET", path: /^\/embers\/expenses$/, anyOf: ["can_know_profit", "can_know_expense_totals"] },
  { method: "GET", path: /^\/embers\/suppliers$/, anyOf: ["can_know_supplier_balances"] },
  // Jobs — installer and owner. The handlers further scope these to the
  // installer's own jobs.
  { method: "GET", path: /^\/projects$/, anyOf: ["can_know_jobs"] },
  { method: "GET", path: /^\/snags$/, anyOf: ["can_know_jobs"] },
  { method: "POST", path: /^\/snags\/\d+\/resolve$/, anyOf: ["can_know_jobs"] },
  { method: "POST", path: /^\/tasks\/\d+\/done$/, anyOf: ["can_know_jobs"] },
  { method: "GET", path: /^\/embers\/(tasks|scheduler)$/, anyOf: ["can_know_jobs"] },
  // Materials.
  { method: "GET", path: /^\/stock$/, anyOf: ["can_know_materials"] },
  // The customer list: both roles genuinely need it, but an installer's
  // is scoped in the handler to customers on their own jobs.
  { method: "GET", path: /^\/customers$/, anyOf: ["can_know_jobs", "can_manage_invoices"] },
  // Stage 3 — the app's own 7 debug routes. /debug/captures is
  // deliberately absent: it is the raw, unfiltered dictation history
  // for every member, so it stays Owner-only by default-deny, per
  // direct instruction, rather than guessed at.
  { method: "GET", path: /^\/debug\/financial-snapshot$/, anyOf: ["can_know_profit", "can_know_debtors"] },
  { method: "GET", path: /^\/debug\/suppliers-list$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/debug\/finance-list$/, anyOf: ["can_manage_invoices"] },
  { method: "GET", path: /^\/debug\/schedule$/, anyOf: ["can_know_jobs"] },
  { method: "GET", path: /^\/debug\/tasks-list$/, anyOf: ["can_know_jobs"] },
  { method: "GET", path: /^\/debug\/characters-list$/, anyOf: ["can_know_jobs", "can_manage_invoices"] },
  // Owner only: nothing a restricted role holds includes can_manage_settings.
  { method: "GET", path: /^\/settings\/permissions$/, anyOf: ["can_manage_settings"] },
  { method: "PATCH", path: /^\/settings\/permissions$/, anyOf: ["can_manage_settings"] },
  { method: "POST", path: /^\/settings\/permissions\/reset$/, anyOf: ["can_manage_settings"] },
  { method: "GET", path: /^\/settings\/permissions\/audit$/, anyOf: ["can_manage_settings"] },
  { method: "GET", path: /^\/leads$/, anyOf: ["can_manage_settings"] },
  { method: "POST", path: /^\/leads\/\d+\/mark-lost$/, anyOf: ["can_manage_settings"] },
  // The owner's own team (team.ts): list, add, change a role, deactivate and reactivate. can_invite_members is owner-only and can never be granted to another role.
  { method: "GET", path: /^\/team$/, anyOf: ["can_invite_members"] },
  { method: "POST", path: /^\/team$/, anyOf: ["can_invite_members"] },
  { method: "PATCH", path: /^\/team\/\d+$/, anyOf: ["can_invite_members"] },
  { method: "POST", path: /^\/team\/\d+\/(deactivate|reactivate)$/, anyOf: ["can_invite_members"] },
  { method: "POST", path: /^\/team\/invite$/, anyOf: ["can_invite_members"] },
  // Choosing a plan and paying for it is the OWNER's: settings is an owner-only capability that no override can grant.
  { method: "POST", path: /^\/billing\/checkout$/, anyOf: ["can_manage_settings"] },
  { method: "POST", path: /^\/billing\/plans-link$/, anyOf: ["can_manage_settings"] },
  { method: "PATCH", path: /^\/team\/\d+\/profile$/, anyOf: ["can_invite_members"] },
  { method: "POST", path: /^\/team\/invitations\/\d+\/revoke$/, anyOf: ["can_invite_members"] },
  // The owner's read-only keys for outside assistants (mcp-keys.ts, MCP_ARCHITECTURE.md): issue, list, revoke. Owner only: can_invite_members is owner-only and can never be granted to another role. The revoke id is in the body, not the path.
  { method: "GET", path: /^\/mcp-keys$/, anyOf: ["can_invite_members"] },
  { method: "POST", path: /^\/mcp-keys$/, anyOf: ["can_invite_members"] },
  { method: "POST", path: /^\/mcp-keys\/revoke$/, anyOf: ["can_invite_members"] },
  // What connected assistants created and the owner's undo of it (mcp-undo.ts). Owner only, like the keys.
  { method: "GET", path: /^\/mcp-created$/, anyOf: ["can_invite_members"] },
  { method: "POST", path: /^\/mcp-created\/undo$/, anyOf: ["can_invite_members"] },
  { method: "POST", path: /^\/business-profile\/logo$/, anyOf: ["can_manage_settings"] },
  { method: "POST", path: /^\/files\/(customers|invoices)-csv-import$/, anyOf: ["can_manage_settings"] },
];

const ACTION_ROUTE = /^\/actions\/(\d+)\/(confirm|reject|correct|edit-field)$/;

// Real, new, per direct instruction: the allowlist for /documents/sign.
// Every real PDF route in this project, matched to whichever
// capability already governs the equivalent JSON data elsewhere —
// money documents need can_manage_invoices or can_know_profit/debtors,
// same as the REST routes for the same underlying data.
export const SIGNABLE_DOCUMENT_PATHS: Array<{ pattern: RegExp; anyOf: string[] }> = [
  { pattern: /^\/invoices\/\d+\/pdf$/, anyOf: ["can_manage_invoices"] },
  { pattern: /^\/quotations\/\d+\/pdf$/, anyOf: ["can_make_quotes"] },
  { pattern: /^\/customers\/\d+\/statement\/pdf$/, anyOf: ["can_manage_invoices", "can_know_profit"] },
  { pattern: /^\/reports\/aged-debtors\/pdf$/, anyOf: ["can_know_debtors", "can_know_profit"] },
  // The same reports as DATA (reports-data.ts): each is gated by EXACTLY the capabilities of its PDF (a test compares them).
  { pattern: /^\/reports\/aged-debtors$/, anyOf: ["can_know_debtors", "can_know_profit"] },
  { pattern: /^\/reports\/aged-creditors\/pdf$/, anyOf: ["can_know_supplier_balances"] },
  { pattern: /^\/reports\/aged-creditors$/, anyOf: ["can_know_supplier_balances"] },
  { pattern: /^\/reports\/profit-and-loss\/pdf$/, anyOf: ["can_know_profit"] },
  { pattern: /^\/reports\/profit-and-loss$/, anyOf: ["can_know_profit"] },
  // WHY a figure changed (analysis.ts) reads the profit and loss and the records behind it, so it needs exactly the capability that guards the profit and loss.
  { pattern: /^\/reports\/analysis$/, anyOf: ["can_know_profit"] },
];

export function denyForRole(): Response {
  return Response.json({ error: "not available for your role" }, { status: 403 });
}

async function authorizeRestrictedMember(request: Request, env: Env, url: URL, role: string): Promise<Response | null> {
  if (!ENFORCE_CAPABILITIES || role === "owner") return null;
  const caps = await getRoleCapabilities(env, role);
  const method = request.method;
  const path = url.pathname;

  if (MEMBER_OPEN_ROUTES.some((r) => r.method === method && r.path.test(path))) return null;

  const rule = ROUTE_RULES.find((r) => r.method === method && r.path.test(path));
  if (rule) return rule.anyOf.some((c) => caps.includes(c)) ? null : denyForRole();

  const actionMatch = path.match(ACTION_ROUTE);
  if (actionMatch && method === "POST") {
    const row = await env.OFFICE_DB.prepare("SELECT type FROM pending_actions WHERE id = ?")
      .bind(Number(actionMatch[1]))
      .first<{ type: string }>();
    const needed = row ? ACTION_TYPE_CAPABILITY[row.type] : undefined;
    return needed && needed.some((c) => caps.includes(c)) ? null : denyForRole();
  }

  return denyForRole();
}

// The signed-in member, or null. Used by handlers that need to know more
// than "is this allowed" — which installer this login is.
export async function getMemberContext(
  request: Request,
  env: Env
): Promise<{ email: string; role: string; caps: string[]; characterId: number | null } | null> {
  const session = await verifySession(env, getSessionToken(request));
  if (!session) return null;
  const membership = await env.OFFICE_DB.prepare("SELECT role, status FROM memberships WHERE google_email = ?")
    .bind(session.email)
    .first<{ role: string; status: string }>();
  if (!membership || membership.status !== "active") return null;
  let characterId: number | null = null;
  try {
    const link = await env.OFFICE_DB.prepare("SELECT character_id FROM memberships WHERE google_email = ?")
      .bind(session.email)
      .first<{ character_id: number | null }>();
    characterId = link?.character_id ?? null;
  } catch {
    // Safe to swallow, and deliberately fails closed: if the column has
    // not been migrated yet, an installer resolves to no linked
    // installer, which the scoped queries turn into "no jobs" — never
    // into "all jobs".
  }
  return { email: session.email, role: membership.role, caps: await getRoleCapabilities(env, membership.role), characterId };
}

// "Installers see their own jobs only." Returns a no-op scope whenever
// enforcement is off, so with the switch off there are no extra queries
// and no change in behavior at all.
export async function getJobScope(request: Request, env: Env): Promise<{ scoped: boolean; characterId: number | null }> {
  if (!ENFORCE_CAPABILITIES) return { scoped: false, characterId: null };
  const ctx = await getMemberContext(request, env);
  if (!ctx || ctx.role !== "installer") return { scoped: false, characterId: null };
  return { scoped: true, characterId: ctx.characterId };
}

// Real, extracted, per direct instruction: the exact same logic that
// already protected /messages/text since 2026-07-15, made reusable.
// Found by a real audit, not assumed already sufficient: no client
// anywhere ever actually sent this key, for this route or any other —
// the protection had been sitting dormant, unused, in production. This
// is the shared half of making it real everywhere it is needed.
// Real, new, per direct instruction: a real audit found roughly 20
// migration catch blocks across this file swallowing ANY error under
// a comment that only ever meant "already exists" — some of them
// wrapping CREATE TABLE IF NOT EXISTS, which SQLite's own IF NOT
// EXISTS clause already makes idempotent on its own, so a catch there
// was never really about "already exists" at all; it was silently
// masking whatever genuinely unexpected error actually occurred
// instead. Checked directly against the real, live error text before
// writing this — a genuine duplicate-column ALTER on this project's
// own D1 database returns exactly "D1_ERROR: duplicate column name:
// ...: SQLITE_ERROR" — so that specific, real case is the only one
// treated as safe; anything else is a real, unexpected failure and is
// never silently reported as "ok".
export async function runIdempotentMigration(env: Env, sql: string): Promise<void> {
  try {
    await env.OFFICE_DB.prepare(sql).run();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/duplicate column/i.test(message)) {
      return; // Genuinely already exists — the one real, expected case.
    }
    throw err; // Anything else is real and unexpected — never silently ok.
  }
}

export async function checkIdempotencyKey(env: Env, key: string | null): Promise<Response | null> {
  if (!key) return null;
  const existing = await env.OFFICE_DB.prepare("SELECT status, result FROM idempotency_keys WHERE key = ?")
    .bind(key)
    .first<{ status: string; result: string | null }>();
  if (existing) {
    if (existing.status === "completed" && existing.result) {
      // The exact same result as the original — never reprocessed,
      // whether this is a genuine retry or a duplicate request
      // arriving late.
      return new Response(existing.result, { headers: { "Content-Type": "application/json", "X-Idempotent-Replay": "1" } });
    }
    // Still processing — either a genuinely concurrent duplicate, or
    // the original attempt is still running server-side even though
    // the client gave up on it. Never start a second copy of the same
    // work.
    return Response.json(
      { status: "still_processing", message: "This exact request is already being processed. Wait and check again rather than resubmitting." },
      { status: 409 }
    );
  }
  try {
    // Marked processing BEFORE any real work starts — a genuinely
    // concurrent request with the same key will fail this INSERT on
    // the primary key constraint itself, caught below, rather than
    // both proceeding.
    await env.OFFICE_DB.prepare("INSERT INTO idempotency_keys (key, status) VALUES (?, 'processing')").bind(key).run();
  } catch {
    return Response.json(
      { status: "still_processing", message: "This exact request is already being processed. Wait and check again rather than resubmitting." },
      { status: 409 }
    );
  }
  return null; // Genuinely new — the caller proceeds with the real work.
}

export async function completeIdempotencyKey(env: Env, key: string | null, responseBody: string): Promise<void> {
  if (!key) return;
  await env.OFFICE_DB.prepare("UPDATE idempotency_keys SET status = 'completed', result = ? WHERE key = ?")
    .bind(responseBody, key)
    .run();
}

export async function authGate(request: Request, env: Env, url: URL): Promise<Response | null> {
  const path = url.pathname;

  // Real, moved here after a real bug found live: this used to sit as
  // a separate check further down in handleRequest's sequential
  // if-chain, which only protects whichever routes happen to be
  // defined AFTER it in the file — 88 of 120 debug/admin routes were
  // defined earlier and returned before ever reaching it, completely
  // unprotected. authGate is the one place guaranteed to run first,
  // for every request, regardless of where a route's own handler
  // sits in the file. Deliberately independent of ENFORCE_APP_AUTH —
  // this is the same real protection that has covered /admin since
  // 13 July, and it must keep working even while stage 1 is off.
  if (isAdminPath(path)) {
    // admin-key holders bypass session/role entirely, same as /admin/ always has. The key, the route's tier, the second secret for a privileged route and
    // the throttle on wrong guesses are all in admin-gate.ts; null means the call may go ahead.
    return authorizeAdmin(request, env, path);
  }

  // Stage 2, real, per direct instruction: also deliberately
  // independent of ENFORCE_APP_AUTH, same real reasoning as the
  // admin-key check above — this must keep refusing an unsigned or
  // wrong-path link even if stage 1 is ever switched off, not quietly
  // stop being checked along with it. A signed link, verified against
  // this exact path, is required instead of a blanket exemption — a
  // customer link and the owner's own in-app tap (via launchUrl, which
  // carries no session at all) both rely on this, not on being signed in.
  // The read-only MCP endpoint (mcp.ts) is opened by its OWN key and by nothing else: a session is neither needed nor accepted there. A request without a well-formed key is refused here (independent of ENFORCE_APP_AUTH, like the signed-link routes above); the key itself is verified against the business's keys, and the member checked, on every call in the handler.
  // WhatsApp (engine/whatsapp.ts) calls its own address with no session: the door checks Meta's signature over the exact bytes itself and refuses everything else, so nothing here is open without proof.
  if (path === "/channels/whatsapp") return null;
  // SMS (engine/sms.ts) is the same kind of door: the provider's signature is checked by the door itself, and everything else is refused.
  if (path === "/channels/sms") return null;
  if (path === "/mcp") return parseKey(bearerKey(request)) === null ? Response.json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": challengeHeader(url.origin) } }) : null;

  // The upload page and the upload itself (mcp-upload.ts) are opened by a link the business made for ONE ticket: a signature over this exact path, and nothing else (the ticket is checked again, in the object, on every use). Only GET (the page) and POST (the file).
  if (/^\/upload\/\d+$/.test(path)) {
    if (request.method !== "GET" && request.method !== "POST") return Response.json({ error: "method not allowed" }, { status: 405 });
    return (await verifyDocumentToken(env, path, url.searchParams.get("sig"))) ? null : Response.json({ error: "this link is missing or has expired" }, { status: 403 });
  }

  if (path.endsWith("/pdf")) {
    const sig = url.searchParams.get("sig");
    const ok = await verifyDocumentToken(env, path, sig);
    return ok ? null : Response.json({ error: "this link is missing or has expired" }, { status: 403 });
  }

  if (!ENFORCE_APP_AUTH) return null;
  if (PUBLIC_ROUTES.has(path)) return null;

  const session = await verifySession(env, getSessionToken(request));
  if (!session) {
    return Response.json({ error: "sign in required" }, { status: 401 });
  }
  const membership = await env.OFFICE_DB.prepare("SELECT role, status FROM memberships WHERE google_email = ?")
    .bind(session.email)
    .first<{ role: string; status: string }>();
  if (!membership || membership.status !== "active") {
    return Response.json({ error: "no active membership" }, { status: 403 });
  }
  // Money-moving approvals need a fresh Google check (step-up), when switched on. The owner is not exempt: a stolen owner session is the case this is for.
  if (requiresStepUp(env) && request.method === "POST") {
    const confirm = path.match(/^\/actions\/(\d+)\/confirm$/);
    if (confirm) {
      const row = await env.OFFICE_DB.prepare("SELECT type FROM pending_actions WHERE id = ?").bind(Number(confirm[1])).first<{ type: string }>();
      if (row && STEP_UP_ACTION_TYPES.has(row.type)) {
        const me = await readSessionPayload(env, getSessionToken(request));
        if (!me?.sid || !(await stepUpPassIsValid(env, request.headers.get("X-Step-Up"), { email: me.email, sid: me.sid }))) {
          return Response.json({ error: "confirm with a fresh Google sign-in", code: "step_up_required" }, { status: 403 });
        }
      }
    }
  }
  // A business that has stopped paying (a failed payment past its grace period, or a cancelled subscription past the period it paid for) is refused on EVERY request, the owner too, so a session issued weeks ago cannot outlive the lapse. 401 is what the
  // app already treats as "sign in again", and the sign-in then says why (access.ts). It fails open.
  if (await businessLapsed(env)) return Response.json({ error: "This business's subscription has ended or its payment is overdue.", code: "access_ended" }, { status: 401 });
  return authorizeRestrictedMember(request, env, url, membership.role);
}

// Real feature 2026-07-14 — step 4 of the phased auth scope
// (Constitution Principle 26): resolving what the asker's membership
// actually permits, before any synthesis happens. Real, honest gap
// documented rather than hidden: no valid session currently defaults
// to full (owner-equivalent) capabilities, since every existing route
// and the UI prototype predate real auth and don't send a session
// cookie yet. Safe for a single-instance system only Peter currently
// uses; this default MUST be revisited the moment a real second
// person with genuinely restricted access exists — capability
// enforcement without a required session is not real enforcement.
export async function resolveCapabilities(request: Request, env: Env): Promise<{ email: string | null; role: string | null; capabilities: string[] }> {
  const session = await verifySession(env, getSessionToken(request));
  if (!session) {
    // Fails closed once ENFORCE_APP_AUTH is on: the standing "no
    // session means Owner" default documented above stops being
    // reachable, instead of just being made unreachable on the routes
    // the gate happens to cover.
    return { email: null, role: null, capabilities: ENFORCE_APP_AUTH ? [] : ROLE_CAPABILITIES.owner };
  }
  const membership = await env.OFFICE_DB.prepare("SELECT role, status FROM memberships WHERE google_email = ?")
    .bind(session.email)
    .first<{ role: string; status: string }>();
  if (!membership || membership.status !== "active") {
    return { email: session.email, role: null, capabilities: [] };
  }
  return { email: session.email, role: membership.role, capabilities: await getRoleCapabilities(env, membership.role) };
}

// The proof, in the browser tab Google's sign-in opened, that Google verified THIS address a moment ago: carried by the "start my business" page and checked when the form comes back (signup.ts). Short-lived (15 minutes) and
// signed over a DIFFERENT string than a session ("signup." + payload), so a session can never pass as one and one can never pass as a session (a session token is just `payload.signature` over the payload alone).
export async function signSignupToken(env: Env, email: string, ttlMs = 15 * 60 * 1000): Promise<string> {
  const payloadB64 = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ purpose: "signup", email, exp: Date.now() + ttlMs })));
  const key = await hmacKey(env.SESSION_SECRET);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`signup.${payloadB64}`));
  return `${payloadB64}.${base64UrlEncode(signature)}`;
}

export async function readSignupToken(env: Env, token: string | null): Promise<{ email: string } | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  try {
    const key = await hmacKey(env.SESSION_SECRET);
    if (!(await crypto.subtle.verify("HMAC", key, base64UrlDecode(parts[1]), new TextEncoder().encode(`signup.${parts[0]}`)))) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as { purpose?: unknown; email?: unknown; exp?: unknown };
    if (payload.purpose !== "signup" || typeof payload.email !== "string" || typeof payload.exp !== "number" || Date.now() > payload.exp) return null;
    return { email: payload.email };
  } catch {
    return null;
  }
}

// The link that takes an OWNER to the plans page: bound to one address and one business, signed over its own string ("billing." + payload) so it can never pass as a session or a sign-up proof (and neither can pass as it), and short-lived. It proves only
// that this address was verified (by Google at sign-in, or by an owner's own session) a moment ago; the page and the form both re-check that the address is STILL the owner of that business before doing anything (plans.ts).
export async function signBillingToken(env: Env, email: string, businessId: string, ttlMs = 30 * 60 * 1000): Promise<string> {
  const payloadB64 = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ purpose: "billing", email, businessId, exp: Date.now() + ttlMs })));
  const key = await hmacKey(env.SESSION_SECRET);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`billing.${payloadB64}`));
  return `${payloadB64}.${base64UrlEncode(signature)}`;
}

export async function readBillingToken(env: Env, token: string | null): Promise<{ email: string; businessId: string } | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  try {
    const key = await hmacKey(env.SESSION_SECRET);
    if (!(await crypto.subtle.verify("HMAC", key, base64UrlDecode(parts[1]), new TextEncoder().encode(`billing.${parts[0]}`)))) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as { purpose?: unknown; email?: unknown; businessId?: unknown; exp?: unknown };
    if (payload.purpose !== "billing" || typeof payload.email !== "string" || typeof payload.businessId !== "string" || typeof payload.exp !== "number" || Date.now() > payload.exp) return null;
    return { email: payload.email, businessId: payload.businessId };
  } catch {
    return null;
  }
}

export function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  const match = header.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

// Real feature 2026-07-27 — bearer-token auth alongside the existing
// cookie flow, never replacing it. A native app has no browser-style
// cookie jar, and the existing CORS wrapper uses a wildcard origin,
// which browsers refuse to send credentialed (cookie) requests
// against anyway — so a real, explicit Authorization header is the
// robust path for an app-based client, web or native alike. Bearer
// checked first since an app that has one is being deliberate about
// using it; falls back to the cookie for every existing tested flow.
export function getSessionToken(request: Request): string | null {
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return getCookie(request, "office_session");
}

// CORS wrapper. Browsers enforce this; native apps and curl never did,
// which is exactly why this was never needed until testing moved to
// the web preview. Allowing all origins is fine here since there's no
// cookie-based auth to protect — every route is either public or will
// get its own real auth later, not relying on origin-checking for
// security.
// Real, staged, per direct instruction: deployed off first, same
// discipline as every other real security change tonight. Wildcard
// CORS only ever mattered for a browser context — the native app's
// HTTP client ignores these headers entirely, since CORS is a
// browser-enforced policy, not a server one, so tightening this can
// only affect the web preview, never the native app. Confirmed
// directly: only the-office-preview.pages.dev is real and in use; the
// AB-experiment domain is deliberately excluded, confirmed not in
// use, not an oversight.
const ENFORCE_CORS_ALLOWLIST = true;
const ALLOWED_ORIGINS = ["https://the-office-preview.pages.dev"];

const CORS_STATIC_HEADERS = {
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Office-Context, X-Sent-Once",
};

// A request with no Origin header at all (the native app, curl, a
// server-to-server call) is never subject to CORS enforcement by any
// browser in the first place — the value returned here is harmless
// either way for those. Only a real browser, sending a real Origin,
// is actually affected by what this returns.
// The staging web view (staging.yml, modes web-preview and web-preview-empty) are separate Pages projects. Its address is allowed ONLY on a rehearsal deployment (ENGINE_REHEARSAL = "1", a staging wrangler var; production has none),
// so production's list above is unchanged.
const STAGING_WEB_ORIGINS = ["https://the-office-staging-preview.pages.dev", "https://the-office-staging-empty.pages.dev"];   // the second is the empty-business view (staging.yml, mode web-preview-empty)

// SIGN-IN CODES (docs/decisions/security-review-packet.md, section 7). The session token used to travel in the web address the sign-in ends on (theoffice:// on a phone, a page on the web), where another app or site could read it. Now the app
// sends a CHALLENGE (the SHA-256 of a secret it keeps, "PKCE", RFC 7636) when it starts the sign-in; the address carries only a short-lived signed CODE bound to that challenge; and the app swaps the code for the session at POST /auth/exchange by
// showing the secret. A code taken from the address is useless without the secret, works once, and lasts 60 seconds. The code holds no secret of its own: only who signed in, which business, and the challenge, signed over its own string
// ("signincode." + payload) so it can never pass as a session or any other token.
const CODE_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const CODE_VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
export const isCodeChallenge = (v: unknown): v is string => typeof v === "string" && CODE_CHALLENGE.test(v);
export const isCodeVerifier = (v: unknown): v is string => typeof v === "string" && CODE_VERIFIER.test(v);
export async function sha256B64Url(text: string): Promise<string> {
  return base64UrlEncode(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export interface SignInCode { email: string; displayEmail: string; role: string; b?: string; notAfterMs?: number; challenge: string }
export async function signSignInCode(env: Env, p: SignInCode, ttlMs = 60 * 1000): Promise<string> {
  const payloadB64 = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ purpose: "signincode", ...p, exp: Date.now() + ttlMs })));
  const key = await hmacKey(env.SESSION_SECRET);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`signincode.${payloadB64}`));
  return `${payloadB64}.${base64UrlEncode(signature)}`;
}
export async function readSignInCode(env: Env, code: string | null): Promise<SignInCode | null> {
  if (!code) return null;
  const parts = code.split(".");
  if (parts.length !== 2) return null;
  try {
    const key = await hmacKey(env.SESSION_SECRET);
    if (!(await crypto.subtle.verify("HMAC", key, base64UrlDecode(parts[1]), new TextEncoder().encode(`signincode.${parts[0]}`)))) return null;
    const p = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as Record<string, unknown>;
    if (p.purpose !== "signincode" || typeof p.exp !== "number" || Date.now() > p.exp) return null;
    if (typeof p.email !== "string" || typeof p.displayEmail !== "string" || typeof p["role"] !== "string" || !isCodeChallenge(p.challenge)) return null;
    return { email: p.email, displayEmail: p.displayEmail, role: p.role, ...(isBusinessId(p.b) ? { b: p.b } : {}), ...(typeof p.notAfterMs === "number" ? { notAfterMs: p.notAfterMs } : {}), challenge: p.challenge };
  } catch {
    return null;
  }
}

// The oldest app build the Office still serves (MIN_APP_BUILD, a whole number). Absent or not a positive whole number means no minimum. /auth/me tells the app, which then asks the person to update.
export function minAppBuild(env: Env): number | undefined {
  const n = Number(env.MIN_APP_BUILD);
  return Number.isInteger(n) && n >= 1 ? n : undefined;
}

// True when a sign-in that sent no challenge must NOT be handed the session in the address (REQUIRE_SIGNIN_CHALLENGE = "1"). Off until every installed app sends one.
export function requiresSignInChallenge(env: Env): boolean {
  return env.REQUIRE_SIGNIN_CHALLENGE === "1";
}

// Where a WEB sign-in may send the person afterwards. The session token travels in that address, so it must be a page we run: the pages the API already answers (production, plus the staging views on a rehearsal deployment), never an address a sign-in link names. Exact match, no pattern.
export function webSignInOriginAllowed(origin: string | null | undefined, env?: { ENGINE_REHEARSAL?: string }): boolean {
  if (!origin) return false;
  return ALLOWED_ORIGINS.includes(origin) || (env?.ENGINE_REHEARSAL === "1" && STAGING_WEB_ORIGINS.includes(origin));
}

export function corsHeadersFor(request: Request, env?: { ENGINE_REHEARSAL?: string }): Record<string, string> {
  const origin = request.headers.get("Origin");
  const headers: Record<string, string> = { ...CORS_STATIC_HEADERS };
  if (!ENFORCE_CORS_ALLOWLIST) {
    headers["Access-Control-Allow-Origin"] = "*";
  } else if (origin && (ALLOWED_ORIGINS.includes(origin) || (env?.ENGINE_REHEARSAL === "1" && STAGING_WEB_ORIGINS.includes(origin)))) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  // Enforced and no match: the header is left unset, not set to
  // something wrong — the request itself still succeeds (this is
  // never a security boundary against the request reaching the
  // server), but a browser from an origin that isn't the real,
  // known preview can no longer read the response.
  return headers;
}

// Is this a well-formed signed link that names NO business (issued before the move)? Read without verifying, only to route it; the object verifies the signature.
export function peekIsLegacyLink(token: string | null): boolean {
  if (!token || token.split(".").length !== 2) return false;
  try {
    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(token.split(".")[0]))) as { path?: unknown; b?: unknown };
    return typeof decoded.path === "string" && decoded.b === undefined;
  } catch {
    return false;
  }
}

// ---- step-up: a fresh Google sign-in proves it is the person right now, before a money-moving approval ----
// Three signed things, each over its own purpose string so none can pass as another or as a session: a START (the app asked, signed for this session and this challenge), a CODE (Google confirmed the same person, 60 seconds)
// and a PASS (what the app shows on an approval, 15 minutes). A pass is for one session of one person; it works for any money approval inside its window.
export const STEP_UP_WINDOW_MS = 15 * 60 * 1000;

async function signPurpose(env: Env, purpose: string, body: Record<string, unknown>, ttlMs: number): Promise<string> {
  const payloadB64 = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ ...body, purpose, exp: Date.now() + ttlMs })));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(env.SESSION_SECRET), new TextEncoder().encode(`${purpose}.${payloadB64}`));
  return `${payloadB64}.${base64UrlEncode(signature)}`;
}

async function readPurpose(env: Env, purpose: string, token: string | null | undefined): Promise<Record<string, unknown> | null> {
  if (typeof token !== "string" || token.length > 2000) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  try {
    const valid = await crypto.subtle.verify("HMAC", await hmacKey(env.SESSION_SECRET), base64UrlDecode(parts[1]), new TextEncoder().encode(`${purpose}.${parts[0]}`));
    if (!valid) return null;
    const p = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as Record<string, unknown>;
    return p.purpose === purpose && typeof p.exp === "number" && Date.now() <= p.exp ? p : null;
  } catch {
    return null;
  }
}

export type StepUpWho = { email: string; sid: string };
export const signStepUpStart = (env: Env, who: StepUpWho & { challenge: string }) => signPurpose(env, "stepupstart", who, 10 * 60 * 1000);
export const signStepUpCode = (env: Env, who: StepUpWho & { challenge: string }) => signPurpose(env, "stepupcode", who, 60 * 1000);
export const signStepUpPass = (env: Env, who: StepUpWho) => signPurpose(env, "stepuppass", who, STEP_UP_WINDOW_MS);

async function readWho(p: Record<string, unknown> | null): Promise<(StepUpWho & { challenge?: string }) | null> {
  if (!p || typeof p.email !== "string" || typeof p.sid !== "string") return null;
  return { email: p.email, sid: p.sid, ...(typeof p.challenge === "string" ? { challenge: p.challenge } : {}) };
}
export async function readStepUpStart(env: Env, token: string | null | undefined): Promise<(StepUpWho & { challenge: string }) | null> {
  const w = await readWho(await readPurpose(env, "stepupstart", token));
  return w && isCodeChallenge(w.challenge) ? (w as StepUpWho & { challenge: string }) : null;
}
export async function readStepUpCode(env: Env, token: string | null | undefined): Promise<(StepUpWho & { challenge: string }) | null> {
  const w = await readWho(await readPurpose(env, "stepupcode", token));
  return w && isCodeChallenge(w.challenge) ? (w as StepUpWho & { challenge: string }) : null;
}
// True when the pass was made for THIS session of THIS person and has not run out.
export async function stepUpPassIsValid(env: Env, token: string | null | undefined, who: StepUpWho): Promise<boolean> {
  const w = await readWho(await readPurpose(env, "stepuppass", token));
  return !!w && w.email === who.email && w.sid === who.sid;
}

// The approvals that move money or change the books. Each is shown a fresh Google check when REQUIRE_STEP_UP is on. One list, here.
export const STEP_UP_ACTION_TYPES = new Set([
  "invoice", "payment", "expense", "supplier_invoice", "supplier_payment",
  "engine.payment.record", "engine.payment.correct", "engine.payment.allocate", "engine.payment.refund", "engine.invoice.issue",
  "engine.credit_note.issue", "engine.credit_note.void", "engine.credit.apply", "engine.debit_note.issue", "engine.refund.record", "engine.refund.void", "engine.allocation.remove",
  "engine.expense.record", "engine.expense.void", "engine.supplier_invoice.record", "engine.supplier_invoice.void", "engine.supplier_payment.record", "engine.paper.record",
  "engine.bank.transfer", "engine.bank_match.confirm", "engine.bank_match.undo", "engine.bank_statement.import",
  "engine.journal.post", "engine.journal.reverse", "engine.opening.balances", "engine.year.close", "engine.year.reopen", "engine.tax_lock.set", "engine.books_lock.set",
]);
export const requiresStepUp = (env: Env): boolean => env.REQUIRE_STEP_UP === "1";
