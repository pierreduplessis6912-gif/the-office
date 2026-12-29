// Whether held actions still wait. A file of its own, so that the engine's reads can ask it without loading the contracts (which load those reads).
import type { Env } from "./types";

/** Which of these actions nobody has decided yet. */
export async function stillWaiting(env: Env, ids: readonly number[]): Promise<Set<number>> {
  const out = new Set<number>(), all = [...new Set(ids)].filter((n) => n > 0);
  for (let i = 0; i < all.length; i += 50) { const some = all.slice(i, i + 50); for (const r of (await env.OFFICE_DB.prepare(`SELECT id FROM pending_actions WHERE status = 'pending' AND id IN (${some.map(() => "?").join(",")})`).bind(...some).all<{ id: number }>()).results ?? []) out.add(r.id); }
  return out;
}

export interface HeldAction { id: number; type: string; status: string; said: string; payload: Record<string, unknown> }
const asHeld = (r: { id: number; type: string; status: string; said: string | null; payload: string }): HeldAction | null => { try { return { id: r.id, type: r.type, status: r.status, said: r.said ?? "", payload: JSON.parse(r.payload) as Record<string, unknown> }; } catch { return null; } };
/** One action with what was said for it, whatever became of it (engine/lessons.ts). */
export async function heldAction(env: Env, id: number): Promise<HeldAction | null> {
  const r = await env.OFFICE_DB.prepare("SELECT id, type, status, source_transcript AS said, payload FROM pending_actions WHERE id = ?").bind(id).first<{ id: number; type: string; status: string; said: string | null; payload: string }>();
  return r ? asHeld(r) : null;
}
/** The last one of the same kind, when it was declined within ten minutes before this one was asked for. */
export async function declinedJustBefore(env: Env, id: number, type: string): Promise<HeldAction | null> {
  const r = await env.OFFICE_DB.prepare("SELECT p.id, p.type, p.status, p.source_transcript AS said, p.payload FROM pending_actions p JOIN pending_actions n ON n.id = ? WHERE p.id < n.id AND p.type = ? AND p.created_at >= datetime(n.created_at, '-10 minutes') ORDER BY p.id DESC LIMIT 1").bind(id, type).first<{ id: number; type: string; status: string; said: string | null; payload: string }>();
  return r && r.status === "rejected" ? asHeld(r) : null;
}
