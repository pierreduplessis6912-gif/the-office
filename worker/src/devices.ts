// One row per signed-in device (a session id, sid, carried in the signed session token). A session is live until its row is revoked, so one lost phone can be cut off without ending anyone else's sign-in.
// The row is made when the session is made, and a revoked sid is refused from then on. "Sign out everywhere" also works on sessions whose row was never written, by their time of making.
// Kept in the business's own database, next to its members. Sessions made before this existed carry no sid and stay valid until they expire (at most 30 days); changing SESSION_SECRET still ends everything at once.
import type { Env } from "./types";

export interface DeviceRow { sid: string; label: string; created_at: number; last_seen_at: number; revoked_at: number | null }

const READY = new WeakSet<object>();
const LIVE_FOR_MS = 5000;   // how long a "this session is fine" answer is reused before the table is asked again; a revoke in this same process takes effect at once
const liveUntil = new Map<string, number>();
const KEEP_MS = 60 * 24 * 60 * 60 * 1000;   // rows older than this are dropped (every session has expired long before)

async function ensure(env: Env): Promise<void> {
  const key = env.OFFICE_DB as unknown as object;
  if (READY.has(key)) return;
  await env.OFFICE_DB.prepare("CREATE TABLE IF NOT EXISTS device_sessions (sid TEXT PRIMARY KEY, email TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, revoked_at INTEGER)").run();
  await env.OFFICE_DB.prepare("CREATE INDEX IF NOT EXISTS device_sessions_email ON device_sessions (email)").run();
  // "Sign out everywhere": a session made before valid_from is dead, whether or not it was ever seen (a stolen token not yet used is covered), except the one device the person chose to keep.
  await env.OFFICE_DB.prepare("CREATE TABLE IF NOT EXISTS device_floor (email TEXT PRIMARY KEY, valid_from INTEGER NOT NULL, keep_sid TEXT)").run();
  READY.add(key);
}

// True when this session may be used. This only READS (a request that merely carries a session writes nothing). A table that does not exist yet means nothing was ever signed out. A database that cannot be read is NOT live:
// an unreadable revocation list must never mean "everyone is fine".
export async function sessionIsLive(env: Env, s: { sid: string; email: string; iat?: number }): Promise<boolean> {
  if (!env.OFFICE_DB) return true;   // an environment with no database has nothing that could be revoked (tests that stand in for one)
  const now = Date.now();
  if ((liveUntil.get(s.sid) ?? 0) > now) return true;
  try {
    const floor = await env.OFFICE_DB.prepare("SELECT valid_from, keep_sid FROM device_floor WHERE email = ?").bind(s.email).first<{ valid_from: number; keep_sid: string | null }>();
    if (floor && typeof s.iat === "number" && s.iat < floor.valid_from && s.sid !== floor.keep_sid) return false;
    const row = await env.OFFICE_DB.prepare("SELECT revoked_at FROM device_sessions WHERE sid = ? AND email = ?").bind(s.sid, s.email).first<{ revoked_at: number | null }>();
    if (row && row.revoked_at !== null) return false;
  } catch (error) {
    if (!/no such table/i.test(String((error as { message?: string } | null)?.message ?? error))) return false;
  }
  liveUntil.set(s.sid, now + LIVE_FOR_MS);
  if (liveUntil.size > 5000) liveUntil.clear();
  return true;
}

// Written when a session is made (signin.ts), so the list shows it and it can be signed out on its own before it is ever used.
export async function recordDevice(env: Env, d: { sid: string; email: string; label?: string; iat?: number }): Promise<void> {
  await ensure(env);
  const now = Date.now();
  await env.OFFICE_DB.prepare("INSERT OR IGNORE INTO device_sessions (sid, email, label, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)").bind(d.sid, d.email, (d.label ?? "").slice(0, 40), d.iat ?? now, now).run();
  await env.OFFICE_DB.prepare("DELETE FROM device_sessions WHERE created_at < ?").bind(now - KEEP_MS).run();   // housekeeping, best effort
}

export async function listDevices(env: Env, email: string): Promise<DeviceRow[]> {
  await ensure(env);
  const { results } = await env.OFFICE_DB.prepare("SELECT sid, label, created_at, last_seen_at, revoked_at FROM device_sessions WHERE email = ? AND revoked_at IS NULL ORDER BY last_seen_at DESC LIMIT 50").bind(email).all<DeviceRow>();
  return results;
}

// Signs one of THIS person's devices out. A sid that is not theirs, or not known, changes nothing.
export async function revokeDevice(env: Env, email: string, sid: string): Promise<boolean> {
  await ensure(env);
  const done = await env.OFFICE_DB.prepare("UPDATE device_sessions SET revoked_at = ? WHERE sid = ? AND email = ? AND revoked_at IS NULL").bind(Date.now(), sid, email).run();
  liveUntil.delete(sid);
  return ((done.meta?.changes ?? (done as unknown as { changes?: number }).changes ?? 0) as number) > 0;
}

// Signs every device of this person out, or every one except `keepSid`. Returns how many.
export async function revokeAllDevices(env: Env, email: string, keepSid?: string): Promise<number> {
  await ensure(env);
  const open = await listDevices(env, email);
  let n = 0;
  for (const d of open) if (d.sid !== keepSid && (await revokeDevice(env, email, d.sid))) n++;
  await env.OFFICE_DB.prepare("INSERT OR REPLACE INTO device_floor (email, valid_from, keep_sid) VALUES (?, ?, ?)").bind(email, Date.now(), keepSid ?? null).run();
  liveUntil.clear();
  return n;
}

// Where a phone can be told something while the app is closed (push.ts): an address from Google, kept with the session it came from, so a phone that is signed out is not told anything any more. A session that only ran out of
// time is still told (until its row goes, 60 days): its owner never said stop, and a yes that nobody hears of is the thing this is for. The news holds no amount, and opening it asks for the sign-in.
const PUSH_READY = new WeakSet<object>();
async function ensurePush(env: Env): Promise<void> {
  const key = env.OFFICE_DB as unknown as object;
  if (PUSH_READY.has(key)) return;
  await ensure(env);
  try { await env.OFFICE_DB.prepare("SELECT push_token FROM device_sessions LIMIT 1").all(); } catch { await env.OFFICE_DB.prepare("ALTER TABLE device_sessions ADD COLUMN push_token TEXT").run(); }
  PUSH_READY.add(key);
}

/** One address, one session: the same phone signed in again, or by somebody else, takes it along. */
export async function savePush(env: Env, email: string, sid: string, token: string): Promise<boolean> {
  await ensurePush(env);
  await env.OFFICE_DB.prepare("UPDATE device_sessions SET push_token = NULL WHERE push_token = ? AND sid <> ?").bind(token, sid).run();
  await env.OFFICE_DB.prepare("UPDATE device_sessions SET push_token = ? WHERE sid = ? AND email = ? AND revoked_at IS NULL").bind(token, sid, email).run();
  return (await env.OFFICE_DB.prepare("SELECT push_token FROM device_sessions WHERE sid = ? AND email = ?").bind(sid, email).first<{ push_token: string | null }>())?.push_token === token;
}

export async function forgetPush(env: Env, sid: string): Promise<void> {
  await ensurePush(env);
  await env.OFFICE_DB.prepare("UPDATE device_sessions SET push_token = NULL WHERE sid = ?").bind(sid).run();
}

export async function pushDevices(env: Env, email: string): Promise<Array<{ sid: string; address: string }>> {
  await ensurePush(env);
  return (await env.OFFICE_DB.prepare("SELECT sid, push_token AS address FROM device_sessions WHERE email = ? AND revoked_at IS NULL AND push_token IS NOT NULL AND created_at >= ?").bind(email, Date.now() - KEEP_MS).all<{ sid: string; address: string }>()).results;
}
