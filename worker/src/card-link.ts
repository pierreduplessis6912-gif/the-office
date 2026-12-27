// THE LINK TO A BUSINESS CARD (docs/decisions/business-card.md):   https://office.websitehub.co.za/c/pierres-plumbing-k7mq2xp9wd
// One code for each business, for good: it is printed, saved in phones and sent on, so it never changes and never ends; the business switches the card itself on and off. The code is kept in the SHARED database, where the front door can find which business it belongs to. Opening it is handed on to
// that business as a signed request good for a few minutes and for this one page only; the business then decides what is shown. The words before the code are only for people: a card still opens after the business changes its name.
import { signDocumentPath } from "./auth";
import { newCode, slug } from "./short-links";
import { madeWithHtml, officeSite } from "./made-with";
import type { Env } from "./types";

const TABLE = "CREATE TABLE IF NOT EXISTS card_links (code TEXT PRIMARY KEY, business_id TEXT NOT NULL UNIQUE)";
const shared = (env: Env): D1Database => (env.SHARED_DB ?? env.OFFICE_DB) as D1Database;
export const CARD_PARTS = { "": "page", "/contact.vcf": "contact", "/logo": "logo", "/picture": "picture", "/card.jpg": "photo" } as const;

/** The business's own card address, made the first time it is asked for. Null when it could not be kept. */
export async function cardPath(env: Env, name: string): Promise<string | null> {
  const id = env.BUSINESS_ID; if (!id) return null;
  try {
    const db = shared(env); await db.prepare(TABLE).run();
    await db.prepare("INSERT INTO card_links (code, business_id) VALUES (?, ?) ON CONFLICT(business_id) DO NOTHING").bind(newCode(), id).run();
    const row = await db.prepare("SELECT code FROM card_links WHERE business_id = ?").bind(id).first<{ code: string }>();
    return row ? `/c/${slug(name)}-${row.code}` : null;
  } catch (e) { console.error(JSON.stringify({ level: "error", message: "a card link could not be kept", error: String((e as Error)?.message ?? e).slice(0, 200) })); return null; }
}

export const isCardPath = (path: string): boolean => path.startsWith("/c/");
/** The request a card address stands for; null when there is no such card. No session is ever passed on. */
export async function expandCard(request: Request, env: Env): Promise<Request | null> {
  const url = new URL(request.url), m = url.pathname.match(/^(\/c\/(?:[a-z0-9]+-)*([a-hjkmnp-z2-9]{10}))(\/contact\.vcf|\/logo|\/picture|\/card\.jpg)?$/);
  if (!m || (request.method !== "GET" && request.method !== "HEAD")) return null;
  let row: { business_id: string } | null;
  try { row = await shared(env).prepare("SELECT business_id FROM card_links WHERE code = ?").bind(m[2]).first<{ business_id: string }>(); } catch { return null; }   // no table yet: no card was ever made
  if (!row) return null;
  const path = `/engine/card/${CARD_PARTS[(m[3] ?? "") as keyof typeof CARD_PARTS]}/pdf`, sig = await signDocumentPath({ ...env, BUSINESS_ID: row.business_id }, path, 5 * 60_000);
  return new Request(`${url.origin}${path}?sig=${encodeURIComponent(sig)}&at=${encodeURIComponent(m[1])}`, { headers: { "User-Agent": request.headers.get("User-Agent") ?? "" } });
}
export const cardOff = (env?: Env): Response => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>This card is not available</title><body style="font-family:system-ui,sans-serif;background:#f6f1e9;color:#2b2623;margin:0;display:grid;place-items:center;min-height:100vh;text-align:center"><div style="padding:24px"><h1 style="font-size:20px">This card is not available</h1><p>Please ask the business for its details.</p>${madeWithHtml(officeSite(env))}</div></body></html>`,
  { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
