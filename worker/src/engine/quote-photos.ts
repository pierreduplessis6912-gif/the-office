// PHOTOS ON A QUOTE (docs/decisions/quote-page.md): the sample a customer chooses by, and floors already done. A product has ONE sample photo, set once, that comes along when the product is quoted. A photo of finished work is somebody's home: it is only kept here when a person says the owner
// agreed to it being shown, it carries the kind of room and the product and never whose place it is, and it can be taken away again. A quote keeps its own list of what it shows, so what a customer was sent does not change under them; a photo that was taken away is not shown any more, on any quote.
// READS and rules only; facts.ts writes. No model ever looks at these pictures.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { itemProfile } from "./stock";

export const SHOW_PREFIX = "engine-captures/show/";
export const MAX_PHOTOS = 8;
export interface QuotePhoto { photoId: number; kind: "sample" | "work"; caption: string }
export interface WorkPhoto { photoId: number; caption: string; itemId: number | null; itemName: string | null }
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return isObj(v) ? v : {}; } catch { return {}; } };

export function checkPhotos(v: unknown): Checked<QuotePhoto[]> {
  if (!Array.isArray(v) || v.length > MAX_PHOTOS) return { ok: false, reason: `photos must be a list of at most ${MAX_PHOTOS}` };
  const out: QuotePhoto[] = [];
  for (const p of v as unknown[]) {
    if (!isObj(p) || Object.keys(p).some((k) => !["photoId", "kind", "caption"].includes(k)) || !whole(p.photoId) || (p.kind !== "sample" && p.kind !== "work") || typeof p.caption !== "string" || p.caption.trim().length > 80 || out.some((o) => o.photoId === p.photoId)) return { ok: false, reason: "a photo is {photoId, kind: sample or work, caption}, once each" };
    out.push({ photoId: p.photoId, kind: p.kind, caption: p.caption.trim() });
  }
  return { ok: true, value: out };
}

/** The file of a photo that was kept to be shown, or null: any other picture the business keeps (a slip, a delivery) can never be put on a quote. */
export async function showFile(env: Env, photoId: number): Promise<string | null> {
  const r = await env.OFFICE_DB.prepare("SELECT r2_key FROM captures WHERE id = ?").bind(photoId).first<{ r2_key: string | null }>();
  return r?.r2_key?.startsWith(SHOW_PREFIX) ? r.r2_key : null;
}

/** Each product's sample photo as it stands: the last one said. */
export async function samplePhotos(env: Env): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  for (const e of await many<{ payload_json: string }>(env, "SELECT payload_json FROM eng_event WHERE type = 'item.photo_set' ORDER BY id")) { const p = parse(e.payload_json); if (whole(p.itemId)) { if (whole(p.photoId)) out.set(p.itemId, p.photoId); else out.delete(p.itemId); } }
  return out;
}
export async function sampleList(env: Env): Promise<Array<{ itemId: number; itemName: string; photoId: number }>> {
  const out: Array<{ itemId: number; itemName: string; photoId: number }> = [];
  for (const [itemId, photoId] of await samplePhotos(env)) { const p = await itemProfile(env, itemId); if (p) out.push({ itemId, itemName: p.name, photoId }); }
  return out;
}
/** Finished work that may be shown, newest first. */
export async function workPhotos(env: Env): Promise<WorkPhoto[]> {
  const out = new Map<number, WorkPhoto>(), names = new Map<number, string | null>();
  for (const e of await many<{ type: string; payload_json: string }>(env, "SELECT type, payload_json FROM eng_event WHERE type IN ('work.photo_added', 'work.photo_removed') ORDER BY id")) {
    const p = parse(e.payload_json); if (!whole(p.photoId)) continue;
    if (e.type === "work.photo_removed") { out.delete(p.photoId); continue; }
    const itemId = whole(p.itemId) ? p.itemId : null;
    if (itemId !== null && !names.has(itemId)) names.set(itemId, (await itemProfile(env, itemId))?.name ?? null);
    out.set(p.photoId, { photoId: p.photoId, caption: typeof p.caption === "string" ? p.caption : "", itemId, itemName: itemId === null ? null : names.get(itemId) ?? null });
  }
  return [...out.values()].reverse();
}
/** What of a quote's photos may still be shown: a floor whose photo was taken away is gone from every quote. */
export async function shownPhotos(env: Env, photos: readonly QuotePhoto[]): Promise<QuotePhoto[]> {
  if (!photos.length) return [];
  const may = new Set((await workPhotos(env)).map((w) => w.photoId));
  return photos.filter((p) => p.kind === "sample" || may.has(p.photoId));
}
export async function planPhotos(env: Env, photos: readonly QuotePhoto[]): Promise<void> {
  if (!photos.length) return;
  for (const p of photos) if ((await showFile(env, p.photoId)) === null) throw new EngineError("not_found", "One of the photos on this quote is not one that was kept to be shown.");
  if ((await shownPhotos(env, photos)).length !== photos.length) throw new EngineError("invalid_state", "One of the photos may no longer be shown to customers. Take it off the quote.");
}

/** What a person says about a photo they kept: the sample of a product, finished work that may be shown, or that it is taken away. */
export type PhotoAct = { do: "sample"; itemId: number; photoId: number | null } | { do: "work"; photoId: number; caption: string; itemId: number | null; mayShow: true } | { do: "remove"; photoId: number };
export function checkPhotoAct(v: unknown): Checked<PhotoAct> {
  const no = { ok: false as const, reason: "say do: sample {itemId, photoId}, work {photoId, caption, itemId?, mayShow} or remove {photoId}" };
  if (!isObj(v)) return no;
  const only = (...k: string[]) => Object.keys(v).every((x) => x === "do" || k.includes(x));
  if (v.do === "sample" && only("itemId", "photoId") && whole(v.itemId) && (v.photoId === null || whole(v.photoId))) return { ok: true, value: { do: "sample", itemId: v.itemId, photoId: v.photoId } };
  if (v.do === "remove" && only("photoId") && whole(v.photoId)) return { ok: true, value: { do: "remove", photoId: v.photoId } };
  if (v.do !== "work" || !only("photoId", "caption", "itemId", "mayShow") || !whole(v.photoId) || typeof v.caption !== "string" || v.caption.trim().length > 60 || (v.itemId !== undefined && v.itemId !== null && !whole(v.itemId))) return no;
  if (v.mayShow !== true) return { ok: false, reason: "A photo of somebody's place is only kept to be shown when they agreed to it." };
  return { ok: true, value: { do: "work", photoId: v.photoId, caption: v.caption.trim() || "Our work", itemId: whole(v.itemId) ? v.itemId : null, mayShow: true } };
}
