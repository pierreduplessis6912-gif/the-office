// THE SPOT A PASTED MAP LINK STANDS FOR (docs/decisions/business-card.md, section 7): GET /engine/business/place?text=... takes what a person copied out of Google Maps, numbers or a link, and answers with the exact spot. A short link says nothing by itself, so it is followed, only on Google's own map addresses, and only
// its address is read, never its page. A link that only says what part of the map was on the screen is refused: that is "close to", which is what this is here to end. Nothing is recorded; saving the business's details is the held change.
import { mapPin } from "./engine/map-pin";
import { suggest } from "./map-suggest";
import type { Member } from "./engine/operations";
import { permissionsFor } from "./engine/permissions";

const HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|maps\.google\.[a-z.]{2,6}|(www\.)?google\.[a-z.]{2,6}|consent\.google\.[a-z.]{2,6})$/;
const N = "(-?\\d{1,3}\\.\\d+)";
/** The spot in a text or a link, or null. */
export function spotIn(text: string): string | null {
  let t = text; for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(t); if (d === t) break; t = d; } catch { break; } }
  const places = [...t.matchAll(new RegExp(`!3d${N}!4d${N}`, "g"))].pop();   // the place itself, not where the map was looking
  const m = places ?? new RegExp(`[?&](?:q|query|destination|daddr|ll)=(?:loc:)?${N},[+ ]*${N}`).exec(t) ?? new RegExp(`/(?:search|place|dir/)/?${N},[+ ]*${N}`).exec(t) ?? new RegExp(`^\\(?${N}[,;]? *${N}\\)?$`).exec(t.trim());
  return m ? mapPin(`${m[1]},${m[2]}`) : null;
}
const linkIn = (text: string): URL | null => { const m = /https?:\/\/[^\s<>"]+/.exec(text); try { const u = m ? new URL(m[0]) : null; return u && HOSTS.test(u.hostname) ? u : null; } catch { return null; } };

export async function findSpot(text: string, get: typeof fetch = fetch): Promise<string | null> {
  const here = spotIn(text); if (here) return here;
  let at = linkIn(text);
  for (let hop = 0; at && hop < 5; hop++) {
    const spot = spotIn(at.href); if (spot) return spot;
    const r = await get(`https://${at.host}${at.pathname}${at.search}`, { redirect: "manual", signal: AbortSignal.timeout(8000) }).catch(() => null), to = r?.headers.get("Location"); if (!to) return null;
    try { const next: URL = new URL(to, at); at = HOSTS.test(next.hostname) ? next : null; } catch { return null; }
  }
  return null;
}
export async function handlePlace(url: URL, member: Member, nearBusiness: () => Promise<string | null> = async () => null, get: typeof fetch = fetch): Promise<Response> {
  const no = (status: number, error: string, message: string): Response => Response.json({ error, message }, { status });
  const may = permissionsFor(member.caps); if (!may.has("business.manage") && !may.has("job.manage") && !may.has("party.manage")) return no(403, "not_permitted", "Saying where something is needs permission you do not have.");
  const typing = url.searchParams.get("typing"); if (typing !== null) return Response.json({ status: "ok", result: { found: await suggest(typing, await nearBusiness().catch(() => null), get) } }, { headers: { "Cache-Control": "private, no-store" } });
  const text = (url.searchParams.get("text") ?? "").trim(); if (text === "" || text.length > 2000) return no(422, "invalid_payload", "Paste a link or the numbers from Google Maps.");
  const pin = await findSpot(text);
  return pin ? Response.json({ status: "ok", result: { pin } }, { headers: { "Cache-Control": "private, no-store" } }) : no(422, "no_spot", "I could not find the exact spot in that. In Google Maps, press and hold on the place until a pin drops, then copy the numbers it shows and paste those.");
}
