// THE OFFICE WATCHES ITSELF (docs/decisions/reliability.md, "It tells you when something stops"). Every hour, after its own work, a business's object asks whether it is still being copied, whether its hourly work still runs and
// whether requests are failing, and tells the phones of whoever runs the business when one of them is not as it should be: once when it starts, once a day while it lasts, and once when copying works again. Until 2027-01-01 the only
// sign of a failed backup was an email from GitHub, for one business. What goes to a phone is a plain line: no error text, no names. GET /engine/business/backup answers the same for the page in Settings.
import { listSnapshotNames, readBackupMeta } from "./backup";
import { permissionsFor } from "./engine/permissions";
import { tell, type News } from "./push";
import type { Env } from "./types";

const HOUR = 3_600_000;
/** A copy is made every day; this long without one is a day missed. */
const COPY_LATE_MS = 30 * HOUR;
/** The hourly work leans on the model, which has bad hours of its own. */
const WORK_LATE_MS = 6 * HOUR;
const ERRORS_AN_HOUR = 3, AGAIN_MS = 24 * HOUR;
export interface Trouble { key: "copy" | "work" | "errors"; title: string; body: string }
type Told = Partial<Record<Trouble["key"], number>>;

const meta = async (env: Env, key: string): Promise<string | null> => (await env.OFFICE_DB.prepare("SELECT value FROM object_meta WHERE key = ?").bind(key).first<{ value: string }>())?.value || null;
const keep = async (env: Env, key: string, value: string): Promise<void> => { await env.OFFICE_DB.prepare("INSERT INTO object_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, value).run(); };
const at = (v: string | null): number => { const n = Date.parse(v ?? ""); return Number.isFinite(n) ? n : 0; };

export async function troubles(env: Env, now = Date.now()): Promise<Trouble[]> {
  const out: Trouble[] = [], since = at(await meta(env, "watched_since")) || now, copied = at((await readBackupMeta(env)).lastSuccessAt);
  if (now - Math.max(copied, since) > COPY_LATE_MS) out.push({ key: "copy", title: "Your business was not copied today", body: "The daily backup did not work. Nothing is lost, and it is tried again every hour." });
  const failing = at(await meta(env, "work_failing_since"));
  if (failing && now - failing > WORK_LATE_MS) out.push({ key: "work", title: "Part of The Office is behind", body: "The work it does by itself every hour has not run for some hours. Your records are safe." });
  const bad = await env.OFFICE_DB.prepare("SELECT COUNT(*) AS n FROM request_timings WHERE status >= 500 AND created_at > datetime(?, 'unixepoch')").bind(Math.floor((now - HOUR) / 1000)).first<{ n: number }>().catch(() => null);
  if (Number(bad?.n ?? 0) >= ERRORS_AN_HOUR) out.push({ key: "errors", title: "Some things did not go through", body: `${Number(bad!.n)} times in the last hour The Office could not do what was asked. Check what you did last, and do it again if it is missing.` });
  return out;
}

/** The hourly look. Answers what it told. */
export async function watch(env: Env, now = Date.now(), send: (env: Env, n: News) => Promise<number> = (e, n) => tell(e, "business.manage", n)): Promise<string[]> {
  if (!(await meta(env, "watched_since"))) await keep(env, "watched_since", new Date(now).toISOString());
  const worked = (await meta(env, "last_job_ok")) !== "0", failing = await meta(env, "work_failing_since");
  if (worked && failing) await keep(env, "work_failing_since", ""); else if (!worked && !failing) await keep(env, "work_failing_since", new Date(now).toISOString());
  const wrong = await troubles(env, now), said: string[] = []; let told: Told = {}; try { told = JSON.parse((await meta(env, "watch_told")) ?? "{}") as Told; } catch { /* as if nothing was told */ }
  for (const t of wrong) if (now - (told[t.key] ?? 0) >= AGAIN_MS && (await send(env, { title: t.title, body: t.body, open: "backup", id: 0 })) > 0) { told[t.key] = now; said.push(t.key); }   // nobody was reached: it is tried again next hour
  if (told.copy && !wrong.some((t) => t.key === "copy")) { await send(env, { title: "Your business is copied again", body: "The daily backup works again.", open: "backup", id: 0 }); delete told.copy; said.push("copied"); }
  for (const key of ["work", "errors"] as const) if (told[key] && now - told[key]! >= AGAIN_MS && !wrong.some((t) => t.key === key)) delete told[key];
  await keep(env, "watch_told", JSON.stringify(told)); return said;
}

export const isBackupDoor = (path: string): boolean => path === "/engine/business/backup";
/** When it was last copied, how far back the copies go, and what is wrong now. */
export async function handleBackupDoor(env: Env, who: { caps: readonly string[] }, now = Date.now()): Promise<Response> {
  if (!permissionsFor(who.caps).has("business.manage")) return Response.json({ error: "not_permitted", message: "Only whoever runs the business sees this." }, { status: 403 });
  const names = env.BACKUPS && env.BUSINESS_ID ? (await listSnapshotNames(env)).filter((n) => /^\d{8}T\d{6}Z$/.test(n)).sort() : [], n = names[0];
  const oldest = n ? `${n.slice(0, 4)}-${n.slice(4, 6)}-${n.slice(6, 8)}T${n.slice(9, 11)}:${n.slice(11, 13)}:${n.slice(13, 15)}Z` : null;
  return Response.json({ status: "ok", result: { lastAt: (await readBackupMeta(env)).lastSuccessAt, kept: names.length, oldestAt: oldest, wrong: (await troubles(env, now)).map((t) => ({ title: t.title, body: t.body })) } });
}
