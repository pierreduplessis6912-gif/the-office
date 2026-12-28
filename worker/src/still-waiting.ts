// Whether held actions still wait. A file of its own, so that the engine's reads can ask it without loading the contracts (which load those reads).
import type { Env } from "./types";

/** Which of these actions nobody has decided yet. */
export async function stillWaiting(env: Env, ids: readonly number[]): Promise<Set<number>> {
  const out = new Set<number>(), all = [...new Set(ids)].filter((n) => n > 0);
  for (let i = 0; i < all.length; i += 50) { const some = all.slice(i, i + 50); for (const r of (await env.OFFICE_DB.prepare(`SELECT id FROM pending_actions WHERE status = 'pending' AND id IN (${some.map(() => "?").join(",")})`).bind(...some).all<{ id: number }>()).results ?? []) out.add(r.id); }
  return out;
}
