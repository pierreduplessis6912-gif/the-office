// A FAULT, REPORTED BY A PERSON (docs/decisions/reliability.md, "A fault, reported by a person"). Pierre, 2027-01-01: "Report an issue with a screenshot... any screenshots on the app pops up with report a fault?" What a person saw, in their own words, with the picture of that page and what the app knew at that moment: which page, which build, the pages before it, what this server last refused and why.
// Unlike what reports itself (app-problems.ts, which holds nothing of the business) this holds their words and a picture with names and amounts on it. So the picture lies in the private vault, the row names its business, only that business reads it, and only when the person pressed send. Nothing of it is ever logged.
//   POST /engine/faults {words, page?, build?, phone?, steps?, refused?, picture?}    any member
//   GET  /engine/faults                                                               their own; whoever runs the business sees all of them
//   GET  /engine/faults/picture?id=7                                                  the picture of one of those
//   POST /engine/faults/state {id, state}                                             whoever runs the business: new, doing or fixed
import type { Env } from "./types";

interface Who { email: string | null; caps: readonly string[] }
const shared = (env: Env): D1Database => (env.SHARED_DB ?? env.OFFICE_DB) as D1Database;
const TABLE = "CREATE TABLE IF NOT EXISTS fault_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id TEXT NOT NULL, email TEXT NOT NULL, at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), words TEXT NOT NULL, facts TEXT NOT NULL, picture_key TEXT, state TEXT NOT NULL DEFAULT 'new')";
export const MOST_PICTURE = 3_000_000, MOST_A_DAY = 50, STATES = ["new", "doing", "fixed"] as const;
const no = (status: number, error: string, message: string): Response => Response.json({ error, message }, { status });
const runsIt = (w: Who): boolean => w.caps.includes("can_manage_settings");
const line = (v: unknown, most: number): string | null => (typeof v === "string" && v.trim() ? v.trim().replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").slice(0, most) : null), lines = (v: unknown, n: number, most: number): string[] => (Array.isArray(v) ? v : []).map((x) => line(x, most)).filter((x): x is string => x !== null).slice(-n);

export interface Fault { words: string; facts: { page: string | null; build: string | null; phone: string | null; steps: string[]; refused: string[] }; picture: Uint8Array | null }
export function readFault(body: unknown): { ok: true; value: Fault } | { ok: false; reason: string } {
  const b = (typeof body === "object" && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>, words = line(b.words, 1000);
  let picture: Uint8Array | null = null;
  if (b.picture !== undefined && b.picture !== null) {
    if (typeof b.picture !== "string" || b.picture.length > MOST_PICTURE * 1.4) return { ok: false, reason: "That picture is too big." };
    try { picture = Uint8Array.from(atob(b.picture), (c) => c.charCodeAt(0)); } catch { return { ok: false, reason: "That picture could not be read." }; }
    if (picture.length < 8 || picture[0] !== 0x89 || picture[1] !== 0x50 || picture[2] !== 0x4e || picture[3] !== 0x47) return { ok: false, reason: "That picture could not be read." };
  }
  if (!words && !picture) return { ok: false, reason: "Say in a few words what is wrong." };
  return { ok: true, value: { words: words ?? "", picture, facts: { page: line(b.page, 200), build: line(b.build, 30), phone: line(b.phone, 80), steps: lines(b.steps, 12, 200), refused: lines(b.refused, 5, 300) } } };
}

type Row = { id: number; email: string; at: string; words: string; facts: string; picture_key: string | null; state: string };
/** The reports this person may see, the newest first. */
async function seen(env: Env, who: Who): Promise<Row[]> {
  const db = shared(env); await db.prepare(TABLE).run(); const all = runsIt(who);
  return (await db.prepare(`SELECT id, email, at, words, facts, picture_key, state FROM fault_reports WHERE business_id = ?${all ? "" : " AND email = ?"} ORDER BY id DESC LIMIT 100`).bind(...(all ? [env.BUSINESS_ID ?? ""] : [env.BUSINESS_ID ?? "", who.email ?? ""])).all<Row>()).results ?? [];
}

export const isFaultDoor = (path: string): boolean => path === "/engine/faults" || path === "/engine/faults/picture" || path === "/engine/faults/state";
export async function handleFaults(request: Request, env: Env, url: URL, who: Who): Promise<Response> {
  if (!env.BUSINESS_ID) return no(409, "invalid_state", "A report belongs to a business."); const db = shared(env);
  if (url.pathname === "/engine/faults" && request.method === "GET") return Response.json({ status: "ok", result: { mayChange: runsIt(who), reports: (await seen(env, who)).map((r) => ({ id: r.id, at: r.at, by: r.email, mine: r.email === who.email, words: r.words, facts: JSON.parse(r.facts) as unknown, picture: r.picture_key !== null, state: r.state })) } });
  if (url.pathname === "/engine/faults/picture" && request.method === "GET") {
    const r = (await seen(env, who)).find((x) => x.id === Number(url.searchParams.get("id"))), got = r?.picture_key ? await env.OFFICE_VAULT.get(r.picture_key) : null; if (!got) return no(404, "not_found", "There is no such picture.");
    const bytes = new Uint8Array(await got.arrayBuffer()); let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return Response.json({ status: "ok", result: { picture: btoa(s) } });
  }
  if (request.method !== "POST") return no(405, "method_not_allowed", "Use POST.");
  const body = await request.json().catch(() => null) as Record<string, unknown> | null; await db.prepare(TABLE).run();
  if (url.pathname === "/engine/faults/state") {
    if (!runsIt(who)) return no(403, "not_permitted", "Only whoever runs the business says how far it is."); const state = STATES.find((s) => s === body?.state); if (!state || !Number.isSafeInteger(body?.id)) return no(422, "invalid_input", "Say which report, and whether it is new, being fixed or fixed.");
    const r = await db.prepare("UPDATE fault_reports SET state = ? WHERE id = ? AND business_id = ?").bind(state, body!.id, env.BUSINESS_ID).run(); return r.meta.changes > 0 ? Response.json({ status: "ok" }) : no(404, "not_found", "There is no such report.");
  }
  const v = readFault(body); if (!v.ok) return no(422, "invalid_input", v.reason);
  const today = (await db.prepare("SELECT COUNT(*) AS n FROM fault_reports WHERE business_id = ? AND at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')").bind(env.BUSINESS_ID).first<{ n: number }>())?.n ?? 0; if (today >= MOST_A_DAY) return no(429, "too_many", "That is a lot of reports for one day. Send it tomorrow, or share it from here.");
  const key = v.value.picture ? `faults/${crypto.randomUUID()}.png` : null; if (key) await env.OFFICE_VAULT.put(key, v.value.picture!, { httpMetadata: { contentType: "image/png" } });
  const made = await db.prepare("INSERT INTO fault_reports (business_id, email, words, facts, picture_key) VALUES (?, ?, ?, ?, ?) RETURNING id").bind(env.BUSINESS_ID, who.email ?? "", v.value.words, JSON.stringify(v.value.facts), key).first<{ id: number }>();
  return Response.json({ status: "ok", result: { id: made!.id } });
}
