// STREETS WHILE YOU TYPE (docs/decisions/on-the-map.md, "Streets while you type"). Pierre, 2026-12-30: "Can we make the map search the street while you type?". GET /engine/business/place?typing=... asks an open address search for what was typed so far and answers with whole addresses to tap.
//  - Only the typed words leave: never whose address it is, or which business asks. One spot near the business makes its own streets come first.
//  - The search is Photon, over OpenStreetMap, free and without a promise that it is up. So it may only ever help: no answer, a slow one or a wrong shape is an empty list that says so, and typing works as it always did. Another search can take its place in [ask] alone.
//  - Only the country is searched (bbox). Without it the search answers with the best eight streets in the WORLD, and a Sea View Road in Ireland left nothing to show here.
//  - OpenStreetMap knows few house numbers here. A number that was typed is kept in front of the street (never in front of the street of a school or a shop that was found by name: "Boksburg High School, 14 Albu Road" was made up, 2026-12-30), and the exact spot is only given when that very number was found: a pin halfway down the street would be a wrong door.
import { mapPin } from "./engine/map-pin";

export interface Found { address: string; pin: string | null }
const SEARCH = "https://photon.komoot.io/api/";
/** Until a business has a country of its own (claude/COUNTRY_SETTINGS.md). */
const COUNTRY = "ZA", AROUND = "16.3,-35.0,33.1,-22.0";
interface Props { name?: string; street?: string; housenumber?: string; district?: string; locality?: string; city?: string; state?: string; countrycode?: string; osm_key?: string }
const word = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, 120) : "");

/** "15 Sea View Road, Sezela, KwaZulu-Natal" out of one answer, or null. */
export function foundIn(feature: unknown, typed: string): Found | null {
  const f = feature as { properties?: Props; geometry?: { coordinates?: unknown } } | null, p = f?.properties; if (!p || word(p.countrycode).toUpperCase() !== COUNTRY) return null;
  const isStreet = p.osm_key === "highway", street = word(isStreet ? p.name : p.street), number = word(p.housenumber), named = !isStreet && !number ? word(p.name) : "", said = /^\s*(\d{1,6}[a-z]?)\b/i.exec(typed)?.[1] ?? "";
  const first = street ? `${number || (named ? "" : said)} ${street}`.trim() : "", parts = [named && named !== street ? named : "", first, word(p.district) || word(p.locality), word(p.city), word(p.state)].filter((x, i, all) => x !== "" && all.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);
  if (!street && !named) return null; const c = f?.geometry?.coordinates, exact = number !== "" ? number.toLowerCase() === said.toLowerCase() : named !== "" && !said;
  return { address: parts.join(", "), pin: exact && Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number" ? mapPin(`${c[1].toFixed(6)},${c[0].toFixed(6)}`) : null };
}
async function ask(typed: string, near: string | null, get: typeof fetch): Promise<unknown[]> {
  const u = new URL(SEARCH); u.searchParams.set("q", typed); u.searchParams.set("limit", "8"); u.searchParams.set("lang", "en"); u.searchParams.set("bbox", AROUND); if (near) { const [lat, lon] = near.split(","); u.searchParams.set("lat", Number(lat).toFixed(1)); u.searchParams.set("lon", Number(lon).toFixed(1)); }   // about ten kilometres: near enough to sort by, too rough to be anybody's door
  const r = await get(u.href, { headers: { "User-Agent": "TheOffice/1.0 (+https://websitehub.co.za)" }, signal: AbortSignal.timeout(2500), cf: { cacheTtl: 86_400, cacheEverything: true } } as RequestInit); if (!r.ok) throw new Error(`search ${r.status}`);
  const b = await r.json() as { features?: unknown }; if (!Array.isArray(b.features)) throw new Error("no list"); return b.features;
}
export async function suggest(typed: string, near: string | null, get: typeof fetch = fetch): Promise<{ found: Found[]; /** The search did not answer: said, so that nobody thinks the street does not exist. */ down?: true }> {
  const t = typed.replace(/\s+/g, " ").trim(); if (t.length < 4 || t.length > 120 || !/\p{L}{3}/u.test(t) || /https?:/i.test(t)) return { found: [] };
  try { const out = new Map<string, Found>(); for (const f of await ask(t, near, get)) { const x = foundIn(f, t); if (x && !out.has(x.address.toLowerCase())) out.set(x.address.toLowerCase(), x); } return { found: [...out.values()].slice(0, 5) }; } catch { return { found: [], down: true }; }
}
