// THE LINK IN A POST OF FINISHED WORK (docs/decisions/marketing-page.md):   https://office.websitehub.co.za/p/oak-vinyl-k7mq2xp9wd
// One code for each job and each place it is posted, so that a request says which post it came from. Like the code of a business card (card-link.ts) it is kept in the SHARED database, where the front door finds the business it belongs to, and opening it is handed on as a signed request good for a few minutes.
// Beside it stands how often the page was opened, and nothing about who opened it.
import { signDocumentPath } from "./auth";
import { newCode, slug } from "./short-links";
import type { Env } from "./types";

const TABLE = "CREATE TABLE IF NOT EXISTS post_links (code TEXT PRIMARY KEY, business_id TEXT NOT NULL, job_id INTEGER NOT NULL, place TEXT NOT NULL, looked INTEGER NOT NULL DEFAULT 0, UNIQUE (business_id, job_id, place))";
const shared = (env: Env): D1Database => (env.SHARED_DB ?? env.OFFICE_DB) as D1Database;
export const PLACES = ["facebook", "instagram", "whatsapp"] as const;
export type Place = (typeof PLACES)[number];

/** The address of this job's page for this place, made the first time it is asked for. Null when it could not be kept: the post then goes without one. */
export async function postPath(env: Env, jobId: number, place: Place, words: string): Promise<string | null> {
  const id = env.BUSINESS_ID; if (!id) return null;
  try {
    const db = shared(env); await db.prepare(TABLE).run();
    await db.prepare("INSERT INTO post_links (code, business_id, job_id, place) VALUES (?, ?, ?, ?) ON CONFLICT(business_id, job_id, place) DO NOTHING").bind(newCode(), id, jobId, place).run();
    const row = await db.prepare("SELECT code FROM post_links WHERE business_id = ? AND job_id = ? AND place = ?").bind(id, jobId, place).first<{ code: string }>();
    return row ? `/p/${slug(words || "finished work")}-${row.code}` : null;
  } catch (e) { console.error(JSON.stringify({ level: "error", message: "a post link could not be kept", error: String((e as Error)?.message ?? e).slice(0, 200) })); return null; }
}
/** How often the pages of each job were opened. */
export async function postLooks(env: Env): Promise<Array<{ jobId: number; looked: number }>> {
  if (!env.BUSINESS_ID) return [];
  try { return ((await shared(env).prepare("SELECT job_id AS jobId, SUM(looked) AS looked FROM post_links WHERE business_id = ? GROUP BY job_id").bind(env.BUSINESS_ID).all<{ jobId: number; looked: number }>()).results ?? []); } catch { return []; }   // no table yet: nothing was ever posted
}
/** Somebody opened it. Only the number goes up. */
export async function postLooked(env: Env, jobId: number, place: Place): Promise<void> {
  try { await shared(env).prepare("UPDATE post_links SET looked = looked + 1 WHERE business_id = ? AND job_id = ? AND place = ?").bind(env.BUSINESS_ID ?? "", jobId, place).run(); } catch { /* the page opens without being counted */ }
}

export const isPostPath = (path: string): boolean => path.startsWith("/p/");
/** The request the address of a post stands for; null when there is no such post. No session is ever passed on. */
export async function expandPost(request: Request, env: Env): Promise<Request | null> {
  const url = new URL(request.url), m = url.pathname.match(/^(\/p\/(?:[a-z0-9]+-)*([a-hjkmnp-z2-9]{10}))(?:\/(asked|logo|[01]))?$/);
  if (!m || (request.method !== "GET" && request.method !== "HEAD" && !(request.method === "POST" && !m[3]))) return null;
  let row: { business_id: string; job_id: number; place: string } | null;
  try { row = await shared(env).prepare("SELECT business_id, job_id, place FROM post_links WHERE code = ?").bind(m[2]).first<{ business_id: string; job_id: number; place: string }>(); } catch { return null; }
  if (!row) return null;
  const path = `/engine/post/${row.job_id}/${row.place}/pdf`, sig = await signDocumentPath({ ...env, BUSINESS_ID: row.business_id }, path, 5 * 60_000), to = `${url.origin}${path}?sig=${encodeURIComponent(sig)}&at=${encodeURIComponent(m[1])}${m[3] ? `&part=${m[3]}` : ""}`, agent = { "User-Agent": request.headers.get("User-Agent") ?? "" };
  if (request.method !== "POST") return new Request(to, { headers: agent });
  if (Number(request.headers.get("Content-Length") ?? 0) > 20_000) return null; const body = await request.text();   // three short answers, never a file
  return body.length > 20_000 ? null : new Request(to, { method: "POST", headers: { ...agent, "Content-Type": request.headers.get("Content-Type") ?? "application/x-www-form-urlencoded" }, body });
}
