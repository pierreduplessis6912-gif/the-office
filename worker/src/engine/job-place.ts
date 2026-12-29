// WHERE A JOB IS (docs/decisions/on-the-map.md). Pierre, 2026-12-29: "The where refers to the actual site or customers address, can we link that to a map, the same with wherever we have addresses". A job's own address or exact spot first, its customer's when it has none. The latest `job.placed` stands (jobs.ts folds it); a new address takes the old spot off unless one comes with it.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { allJobs, jobOrThrow, type JobView, type Place } from "./jobs";
import { mapPin, mapUrl } from "./map-pin";
import { allProfiles } from "./parties";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v), whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
export interface PlaceInput { jobId: number; siteAddress?: string | null; mapPin?: string | null }
export function checkPlaceInput(v: unknown): { ok: true; value: PlaceInput } | { ok: false; reason: string } {
  const bad = (reason: string) => ({ ok: false as const, reason }); if (!isObj(v)) return bad("the request must be an object");
  const s = Object.keys(v).find((k) => !["jobId", "siteAddress", "mapPin"].includes(k)); if (s) return bad(`${s} is not a field of this request`);
  if (!whole(v.jobId)) return bad("jobId must be a record number"); if (v.siteAddress === undefined && v.mapPin === undefined) return bad("Say where it is.");
  const out: PlaceInput = { jobId: v.jobId };
  if (v.siteAddress !== undefined) { if (v.siteAddress === null) out.siteAddress = null; else { const t = typeof v.siteAddress === "string" ? v.siteAddress.replace(/\s+/g, " ").trim() : ""; if (!t || t.length > 300) return bad("siteAddress must be 1 to 300 characters"); out.siteAddress = t; } }
  if (v.mapPin !== undefined) { const p = v.mapPin === null ? null : typeof v.mapPin === "string" ? mapPin(v.mapPin) : undefined; if (p === undefined || (p === null && v.mapPin !== null)) return bad("mapPin must be a spot on the map, like -28.783112,32.037654"); out.mapPin = p; }
  return { ok: true, value: out };
}
export async function planPlace(env: Env, v: PlaceInput): Promise<{ jobId: number; siteAddress: string | null; mapPin: string | null }> {
  const f = await jobOrThrow(env, v.jobId); if (f.cancelled) throw new EngineError("invalid_state", "That job is cancelled.");
  const siteAddress = v.siteAddress === undefined ? f.siteAddress : v.siteAddress, moved = v.siteAddress !== undefined && (v.siteAddress ?? "").toLowerCase() !== (f.siteAddress ?? "").toLowerCase(), pin = v.mapPin !== undefined ? v.mapPin : moved ? null : f.mapPin;
  if (siteAddress === f.siteAddress && pin === f.mapPin) throw new EngineError("invalid_input", "That is where it already is, so nothing was changed.");
  return { jobId: f.id, siteAddress, mapPin: pin };
}

export interface Found { of: string; what: string | null; address: string | null; pin: string | null; theirs: boolean; url: string }
const found = (of: string, what: string | null, p: Place): Found => ({ of, what, address: p.address, pin: p.pin, theirs: p.theirs, url: mapUrl(p) });
const same = (l: readonly Found[]): boolean => new Set(l.map((x) => x.pin ?? x.address?.toLowerCase())).size === 1;
/** Where one job is, or where a customer is: the place of their open jobs when that is one place, every one of them when it is not, else their own address. */
export async function placeOf(env: Env, q: { jobId?: number; partyId?: number }, today: string): Promise<{ places: Found[]; says: string }> {
  if (q.jobId !== undefined) {
    const j = (await allJobs(env, { id: q.jobId, status: "any" }, today))[0]; if (!j) throw new EngineError("not_found", "There is no such job.");
    return j.place ? told([found(j.partyName, j.description, j.place)]) : { places: [], says: `There is no address for ${j.description} for ${j.partyName}, and none for ${j.partyName} either. Say where it is, or open the job and put it in.` };
  }
  const p = (await allProfiles(env)).find((x) => x.id === q.partyId); if (!p) throw new EngineError("not_found", "They are not on the books.");
  const own = (await allJobs(env, { partyId: p.id, status: "open" }, today)).filter((j): j is JobView & { place: Place } => j.place !== null && !j.place.theirs).map((j) => found(p.name, j.description, j.place));
  if (own.length) return told(same(own) ? [own[0]] : own.slice(0, 6));
  const at: Place | null = p.contact.address || p.contact.mapPin ? { address: p.contact.address ?? null, pin: p.contact.mapPin ?? null, theirs: true } : null;
  return at ? told([found(p.name, null, at)]) : { places: [], says: `There is no address for ${p.name}. Open them, Change details, and put it in.` };
}
const told = (places: Found[]): { places: Found[]; says: string } => ({ places, says: places.length > 1 ? `${places[0].of} has work at ${places.length} places: ${places.map((x) => `${x.what} at ${x.address ?? "a spot on the map"}`).join("; ")}.` : `${places[0].what && !places[0].theirs ? `${places[0].what} for ${places[0].of}` : places[0].of} is at ${places[0].address ?? "a spot on the map"}${places[0].address && places[0].pin ? ", with the exact spot" : ""}.` });
