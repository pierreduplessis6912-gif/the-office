// WHAT A PHOTO OF A DELIVERY SHOWS (docs/decisions/deliveries.md, section 5). Pierre, 2026-12-29, on photos of damage: "The same goes for a signed delivery note". The signed note, or the damage to one line, said when the photo is put on the card or later: damage is often only found when the box is opened. A photo changes no figure, so adding one later is the member's own act, recorded at once with who and when.
import type { Env } from "../types";
import { arrivalsOf, MAX_PHOTOS, requirePhotos, type ArrivalPlanLine } from "./deliveries";
import { EngineError } from "./errors";
import { orderProgress, receiptInfo, receiptsOf } from "./purchasing";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v), whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
/** "signed": the delivery note as it was signed. "damage", or "damage:2" for line 2 of the order. "note": a page the delivery was read from. */
export const PHOTO_OF = /^(?:signed|note|damage(?::[1-9]\d{0,4})?)$/;
export type PhotoOf = Record<string, string>;
export interface PhotoKind { value: string; label: string }
export function checkPhotoOf(v: unknown, photos: readonly number[]): PhotoOf | null {
  if (!isObj(v)) return null; const out: PhotoOf = {};
  for (const [id, of] of Object.entries(v)) { if (typeof of !== "string" || !PHOTO_OF.test(of)) return null; if (photos.includes(Number(id))) out[id] = of; }   // one that was taken off takes its words along
  return out;
}
type Named = Pick<ArrivalPlanLine, "lineNo" | "description">;
/** What a photo is said to be, in words; "" when nobody said. */
export function photoWords(of: string | undefined, lines: readonly Named[]): string {
  if (of === "signed") return "Signed delivery note"; if (of === "note") return "Delivery note"; if (!of?.startsWith("damage")) return "";
  const l = lines.find((x) => `damage:${x.lineNo}` === of); return l ? `Damage: ${l.description}` : "Damage";
}
/** What can be photographed: the signed note, and the damage to each of these lines, or damage in general. */
export const kindsFor = (lines: readonly Named[]): PhotoKind[] => [{ value: "signed", label: "Signed delivery note" }, ...(lines.length ? lines.slice(0, 20).map((l) => ({ value: `damage:${l.lineNo}`, label: `Damage: ${l.description}` })) : [{ value: "damage", label: "Damage" }])];
/** On a card that still waits: the lines that have something damaged, once that is said. */
export const kindsOnCard = (plan: readonly ArrivalPlanLine[]): PhotoKind[] => kindsFor(plan.filter((l) => l.badMilli > 0));

export interface LaterPhoto { documentId: number; photoId: number; of: string }
export function checkLaterPhoto(v: unknown): { ok: true; value: LaterPhoto } | { ok: false; reason: string } {
  if (!isObj(v) || Object.keys(v).some((k) => !["documentId", "photoId", "of"].includes(k)) || !whole(v.documentId) || !whole(v.photoId) || typeof v.of !== "string" || !PHOTO_OF.test(v.of) || v.of === "note") return { ok: false, reason: "Say which delivery the photo is for, and what it shows." };
  return { ok: true, value: { documentId: v.documentId, photoId: v.photoId, of: v.of } };
}
/** The delivery a photo is for: a goods receipt is one delivery, an order means its newest. */
export async function planLaterPhoto(env: Env, v: LaterPhoto): Promise<{ orderId: number; receiptId: number | null }> {
  const r = await receiptInfo(env, v.documentId), orderId = r?.orderId ?? v.documentId, came = await receiptsOf(env, orderId), arrived = await arrivalsOf(env, orderId);
  if (!r && !came.length && !arrived.length) throw new EngineError("invalid_state", "Nothing has arrived on that order yet, so there is no delivery to keep a photo with.");
  if (v.of.startsWith("damage:") && !(await orderProgress(env, orderId)).some((l) => `damage:${l.lineNo}` === v.of)) throw new EngineError("invalid_input", "That line is not on the order.");
  await requirePhotos(env, [v.photoId]); const mine = await photosOf(env, orderId);
  if (mine.some((p) => p.photoId === v.photoId)) throw new EngineError("invalid_state", "That photo is kept with the delivery already."); if (mine.length >= MAX_PHOTOS * 3) throw new EngineError("invalid_state", "There are as many photos with this order as can be kept.");
  return { orderId, receiptId: r ? v.documentId : arrived[arrived.length - 1]?.receiptId ?? came[came.length - 1]?.documentId ?? null };
}
export interface DeliveryPhoto { photoId: number; on: string; label: string; receiptId: number | null; eventId: number }
/** Every photo of an order's deliveries, those added later among them. */
export async function photosOf(env: Env, orderId: number): Promise<DeliveryPhoto[]> {
  const lines = await orderProgress(env, orderId), later = ((await env.OFFICE_DB.prepare("SELECT id, occurred_at, payload_json FROM eng_event WHERE type = 'delivery.photo_added' AND json_extract(payload_json, '$.orderId') = ? ORDER BY id").bind(orderId).all<{ id: number; occurred_at: string; payload_json: string }>()).results ?? []);
  return [...(await arrivalsOf(env, orderId)).flatMap((a) => a.photos.map((photoId) => ({ photoId, on: a.receivedOn, label: photoWords(a.photoOf?.[photoId], lines), receiptId: a.receiptId, eventId: a.eventId }))),
    ...later.map((e) => { const p = JSON.parse(e.payload_json) as { photoId: number; of: string; receiptId: number | null }; return { photoId: p.photoId, on: e.occurred_at.slice(0, 10), label: photoWords(p.of, lines), receiptId: p.receiptId, eventId: e.id }; })];
}
