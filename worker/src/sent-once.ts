// SENT TWICE, DONE ONCE (docs/decisions/reliability.md, section 1). The app puts a key of its own on everything it sends (header X-Sent-Once). When a connection drops the app cannot know whether its request arrived, so it sends
// the same thing again with the same key: a request that did arrive is not done again, it is answered with the answer it already had. The key only counts together with the session, the address and the exact words sent, so it can
// never fetch somebody else's answer, and a corrected form is a new request. Kept for a day in the business's own database. A failure on our side (5xx) is not kept: that one may be tried again.
import { checkIdempotencyKey, completeIdempotencyKey, getSessionToken, sha256B64Url } from "./auth";
import { replayAs } from "./engine-capture";
import type { Env } from "./types";

export const SENT_ONCE = "X-Sent-Once";
export const REPLAY = "X-Idempotent-Replay";
const KEY = /^[A-Za-z0-9_-]{16,64}$/, DOORS = /^\/(engine|actions|team)\//;

/** Answers a request that carries a key; null when it carries none (or is not one of the doors), and the caller goes on as before. [run] is given the request without its key. */
export async function sentOnce(request: Request, env: Env, run: (again: Request) => Promise<Response>): Promise<Response | null> {
  const sent = request.headers.get(SENT_ONCE), url = new URL(request.url);
  if (!sent || !KEY.test(sent) || (request.method !== "POST" && request.method !== "PUT") || !DOORS.test(url.pathname) || !(request.headers.get("Content-Type") ?? "").startsWith("application/json")) return null;
  const body = await request.text(), headers = new Headers(request.headers);
  headers.delete(SENT_ONCE);
  const key = "once:" + (await sha256B64Url(JSON.stringify([getSessionToken(request), request.method, url.pathname + url.search, sent, request.headers.get("X-Step-Up"), body])));
  const before = await checkIdempotencyKey(env, key);
  if (before) {
    const same = await replayAs(before), marked = new Headers(same.headers);
    marked.set(REPLAY, "1");
    return new Response(await same.text(), { status: same.status, headers: marked });
  }
  const forget = async (): Promise<void> => { await env.OFFICE_DB.prepare("DELETE FROM idempotency_keys WHERE key = ?").bind(key).run(); };
  let response: Response;
  try {
    response = await run(new Request(url.toString(), { method: request.method, headers, body }));
  } catch (error) {
    await forget();
    throw error;
  }
  if (response.status >= 500) { await forget(); return response; }
  // The work is done: from here nothing may turn it into a failure. An answer that cannot be kept leaves the key marked as busy, so the same thing is still never done twice.
  try {
    const text = await response.clone().text();
    if (response.status === 200) await completeIdempotencyKey(env, key, text);
    else {
      let parsed: unknown = null;
      try { parsed = JSON.parse(text); } catch { /* not ours: nothing was done, so nothing is kept */ }
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) await completeIdempotencyKey(env, key, JSON.stringify({ ...parsed, __status: response.status })); else await forget();
    }
    if (/^once:[A-H]/.test(key)) await env.OFFICE_DB.prepare("DELETE FROM idempotency_keys WHERE key >= 'once:' AND key < 'once;' AND created_at < datetime('now', '-1 day')").run();   // now and then: what is over a day old goes
  } catch { /* see above */ }
  return response;
}
