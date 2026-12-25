// WHAT WENT WRONG, REPORTED BY ITSELF (docs/decisions/reliability.md, section 3): a screen that broke on somebody's phone (POST /engine/problem) and a request this server failed on. Kept in the shared layer, one row for each kind of
// problem with how often it happened, and read with the admin key (GET /debug/app-problems, tools/app-problems.py). NOTHING FROM THE BUSINESS IS KEPT: not the error's own words (they can hold a name or an amount), only its kind and
// which lines of our own code it came through. Whatever does not look like that is dropped here, whatever a phone sends.
import type { Env } from "./types";

const shared = (env: Env): D1Database => (env.SHARED_DB ?? env.OFFICE_DB) as D1Database;
const DDL = `CREATE TABLE IF NOT EXISTS app_problems (id TEXT PRIMARY KEY, kind TEXT NOT NULL, what TEXT NOT NULL, page TEXT, frames TEXT NOT NULL DEFAULT '', build TEXT, times INTEGER NOT NULL DEFAULT 1,
  first_at TEXT NOT NULL DEFAULT (datetime('now')), last_at TEXT NOT NULL DEFAULT (datetime('now')))`;
const MOST = 500;   // kinds of problem, not times: past this a new kind is not added
const WHAT = /^[A-Za-z_$][A-Za-z0-9_$<>,? ]{0,79}$/, PAGE = /^[a-z][a-z_-]{0,29}$/, BUILD = /^[A-Za-z0-9.+-]{1,20}$/;
const FRAME = /^#\d{1,3}\s+[\w$.<>, ]{1,120} \((?:package|dart):[\w/.-]{1,120}(?::\d{1,6}){0,2}\)$/;

export interface Problem { kind: "app" | "server"; what: string; page: string | null; frames: string[]; build: string | null }

/** What a phone sent, with everything that is not a kind, a page, a build or a line of code left out; null when there is no kind of problem in it. */
export function cleanProblem(body: unknown): Problem | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>, say = (v: unknown, form: RegExp): string | null => (typeof v === "string" && form.test(v) ? v : null);
  const what = say(b.what, WHAT);
  if (!what) return null;
  const frames = (Array.isArray(b.frames) ? b.frames : []).filter((f): f is string => typeof f === "string").map((f) => f.trim()).filter((f) => FRAME.test(f)).slice(0, 12);
  return { kind: "app", what, page: say(b.page, PAGE), frames, build: say(b.build, BUILD) };
}

export async function recordProblem(env: Env, p: Problem): Promise<void> {
  const db = shared(env), id = [p.kind, p.what, p.page ?? "", ...p.frames.slice(0, 3)].join("|").replace(/^(.{600}).*$/s, "$1");
  await db.prepare(DDL).run();
  const known = await db.prepare("UPDATE app_problems SET times = times + 1, last_at = datetime('now'), build = ? WHERE id = ?").bind(p.build, id).run();
  if (known.meta.changes > 0) return;
  await db.prepare("INSERT OR IGNORE INTO app_problems (id, kind, what, page, frames, build) SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM app_problems) < ?").bind(id, p.kind, p.what, p.page, p.frames.join("\n"), p.build, MOST).run();
}

/** An address with everything that could name somebody or something taken out: /engine/records/invoice/54 is /engine/records/invoice/:x, and a customer's link is only its door. */
export const shapeOf = (path: string): string => {
  const parts = path.split("/").slice(1, 6);
  return /^[cd]$/.test(parts[0] ?? "") ? `/${parts[0]}/:x` : "/" + parts.map((s) => (/^[a-z][a-z-]{0,24}$/.test(s) ? s : ":x")).join("/");
};

/** This server failed on a request: only which door it was. */
export const serverFailed = (env: Env, method: string, path: string): Promise<void> => recordProblem(env, { kind: "server", what: `${method} ${shapeOf(path)}`, page: null, frames: [], build: env.GIT_SHA?.slice(0, 7) ?? null });

export async function handleProblem(request: Request, env: Env): Promise<Response> {
  const text = await request.text(), p = text.length > 8000 ? null : cleanProblem((() => { try { return JSON.parse(text) as unknown; } catch { return null; } })());
  if (!p) return Response.json({ error: "invalid_payload", message: "That is not a problem report." }, { status: 422 });
  await recordProblem(env, p);
  return Response.json({ status: "ok" });
}

/** What went wrong lately, the latest first (admin key). */
export async function listProblems(env: Env): Promise<unknown[]> {
  await shared(env).prepare(DDL).run();
  return (await shared(env).prepare("SELECT kind, what, page, frames, build, times, first_at, last_at FROM app_problems ORDER BY last_at DESC, id LIMIT 100").all()).results ?? [];
}
