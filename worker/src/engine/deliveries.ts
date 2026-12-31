// A DELIVERY ARRIVED (docs/decisions/deliveries.md): one card and one approval for what came off the truck. What arrived in good order is received on the order and goes into stock; what was damaged or wrong is neither received nor stocked, so
// the order still waits for it and the supplier's bill for it does not agree; why, what happened to it and the photos are kept with the delivery (event delivery.arrived). Nothing here is stored twice: what is still open is derived.
import type { Env } from "../types";
import { eventsAbout } from "./once";
import type { CardField } from "./card-edit";
import { checkDate } from "./quotations";
import { EngineError } from "./errors";
import { partyProfile } from "./parties";
import { receiptsOf, allOrders, checkShortText, orderProgress, orderSummary, planReceipt } from "./purchasing";
import { checkPhotoOf, kindsFor, photosOf, type PhotoKind, type PhotoOf } from "./delivery-photos";
import { allLocations, requireItem, requireLocation } from "./stock";
import { jobLines } from "./job-ready";
import { convertQuantity, resolveUnit } from "./units";

type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const say = (milli: number, unit: string | null): string => `${milli / 1000}${unit ? ` ${unit}` : ""}`;

export const MAX_PHOTOS = 10;
/** What happened to goods that were damaged or wrong. "" is the answer while nothing was. */
export const FATES: Record<string, string> = { "": "Nothing was wrong", sent_back: "Sent back with the driver", kept: "Kept, to claim" };
/** Where the driver took it. */
export const PLACES: Record<string, string> = { here: "Here, to us", job: "Straight to the job" };
/** arrivedMilli is everything that came for the order line; badMilli is how much of that was damaged or wrong. */
export interface ArrivalLine { lineNo: number; arrivedMilli: number; badMilli: number; fate: string; note: string }
export interface ArrivalPlanLine { lineNo: number; description: string; unit: string | null; expectedMilli: number; arrivedMilli: number; badMilli: number; goodMilli: number; stock: "in" | "job" | "lot" | "no_place" | "not_stock" }
export interface ArrivalInput { orderId: number; receivedOn: string; locationId: number | null; /** Where the driver took it; only on an order with something for a planned job. */ to?: "here" | "job"; lines?: ArrivalLine[]; deliveryNote: string; note: string; photos: number[]; /** What each of them shows (delivery-photos.ts). */ photoOf?: PhotoOf; plan?: ArrivalPlanLine[]; basedOn?: { orderVersion: number } }

const optionalText = (v: unknown, label: string, max: number): Checked<string> => (v === undefined || v === "" ? { ok: true, value: "" } : checkShortText(v, label, max));
export function checkArrival(v: unknown): Checked<ArrivalInput> {
  if (!isObj(v)) return { ok: false, reason: "the delivery must be an object" };
  const stray = Object.keys(v).find((k) => !["orderId", "receivedOn", "locationId", "to", "lines", "deliveryNote", "note", "photos", "photoOf", "plan", "basedOn"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of a delivery` };
  if (!whole(v.orderId, 1)) return { ok: false, reason: "orderId must be a record number" };
  const d = checkDate(v.receivedOn, "receivedOn"); if (!d.ok) return d;
  if (v.locationId !== undefined && v.locationId !== null && !whole(v.locationId, 1)) return { ok: false, reason: "locationId must be a record number" };
  if (v.to !== undefined && v.to !== "here" && v.to !== "job") return { ok: false, reason: "to must be here or job" };
  const dn = optionalText(v.deliveryNote, "The delivery note number", 60); if (!dn.ok) return dn;
  const note = optionalText(v.note, "The note", 500); if (!note.ok) return note;
  const photos = v.photos ?? [];
  if (!Array.isArray(photos) || photos.length > MAX_PHOTOS || photos.some((p) => !whole(p, 1)) || new Set(photos).size !== photos.length) return { ok: false, reason: `photos must be a list of at most ${MAX_PHOTOS} kept photos, each once` };
  const out: ArrivalInput = { orderId: v.orderId, receivedOn: d.value, locationId: (v.locationId as number | null | undefined) ?? null, deliveryNote: dn.value, note: note.value, photos: photos as number[], ...(v.to !== undefined ? { to: v.to as "here" | "job" } : {}) };
  if (v.photoOf !== undefined) { const of = checkPhotoOf(v.photoOf, out.photos); if (!of) return { ok: false, reason: "photoOf must say what a photo shows: signed, damage or damage:<line>" }; if (Object.keys(of).length) out.photoOf = of; }
  if (v.lines !== undefined) {
    if (!Array.isArray(v.lines) || v.lines.length === 0 || v.lines.length > 100) return { ok: false, reason: "lines must be a list of 1 to 100 order lines, or left out when everything arrived" };
    const lines: ArrivalLine[] = [];
    for (const [i, l] of v.lines.entries()) {
      const at = `line ${i + 1}`;
      if (!isObj(l) || Object.keys(l).some((k) => !["lineNo", "arrivedMilli", "badMilli", "fate", "note"].includes(k))) return { ok: false, reason: `${at} must be {lineNo, arrivedMilli, badMilli?, fate?, note?}` };
      const bad = l.badMilli ?? 0, fate = l.fate ?? "";
      if (!whole(l.lineNo, 1, 100000) || !whole(l.arrivedMilli, 0, 1_000_000_000) || !whole(bad, 0, 1_000_000_000)) return { ok: false, reason: `${at}: lineNo, arrivedMilli and badMilli must be whole numbers` };
      if (typeof fate !== "string" || !Object.hasOwn(FATES, fate)) return { ok: false, reason: `${at}: fate must be sent_back or kept` };
      const n = optionalText(l.note, "A line's note", 200); if (!n.ok) return n;
      if (bad > l.arrivedMilli) return { ok: false, reason: "More was damaged or wrong than arrived" };
      if (bad > 0 && fate === "") return { ok: false, reason: "Say what happened to the damaged or wrong ones: sent back, or kept to claim" };
      lines.push({ lineNo: l.lineNo, arrivedMilli: l.arrivedMilli, badMilli: bad, fate: bad === 0 ? "" : fate, note: n.value });
    }
    if (new Set(lines.map((l) => l.lineNo)).size !== lines.length) return { ok: false, reason: "the same order line is named twice" };
    out.lines = lines;
  }
  if (v.plan !== undefined) out.plan = v.plan as ArrivalPlanLine[];   // shown to the approver, never trusted: worked out again at approval
  if (v.basedOn !== undefined) { if (!isObj(v.basedOn) || !whole(v.basedOn.orderVersion, 0)) return { ok: false, reason: "basedOn must name the version it was proposed against" }; out.basedOn = { orderVersion: v.basedOn.orderVersion }; }
  return { ok: true, value: out };
}

/** Kept for a delivery, or a photographed paper (papers.ts). */
const PHOTO_KEYS = ["engine-captures/evidence/", "engine-captures/paper/"];
/** Where a kept photo's file is; null when there is none. Who may see it is the caller's to decide. */
export async function keptPhotoFile(env: Env, photoId: number): Promise<string | null> {
  return (await env.OFFICE_DB.prepare("SELECT r2_key FROM captures WHERE id = ?").bind(photoId).first<{ r2_key: string | null }>())?.r2_key ?? null;
}
export async function requirePhotos(env: Env, ids: readonly number[]): Promise<void> {
  for (const id of ids) {
    const row = await env.OFFICE_DB.prepare("SELECT r2_key FROM captures WHERE id = ?").bind(id).first<{ r2_key: string | null }>();
    if (!PHOTO_KEYS.some((k) => row?.r2_key?.startsWith(k))) throw new EngineError("not_found", "That photo was not kept for a delivery, so it cannot be added.");
  }
}
/** Who photographed a paper for the office to approve, as the paper door wrote it on the kept row itself (engine-paper.ts): nobody can type it into a card. Empty when the office photographed it. */
export async function sentBy(env: Env, id: number): Promise<string> {
  const row = await env.OFFICE_DB.prepare("SELECT raw_text FROM captures WHERE id = ?").bind(id).first<{ raw_text: string | null }>();
  return /^\[sent by: ([^\]\n]{1,200})\]/.exec(row?.raw_text ?? "")?.[1] ?? "";
}
/** Where goods last went into stock, else the first place there is: a starting answer the person sees on the card and can change. */
async function usualPlace(env: Env): Promise<number | null> {
  const places = await allLocations(env); if (places.length === 0) return null;
  const last = (await many<{ id: number }>(env, "SELECT location_id AS id FROM eng_stock_move WHERE kind = 'receive' ORDER BY id DESC LIMIT 1"))[0];
  return last?.id ?? places[0].id;
}

/** What approving would do. Everything is checked against the order as it is now. */
export async function planArrival(env: Env, input: ArrivalInput): Promise<{ lines: ArrivalLine[]; locationId: number | null; plan: ArrivalPlanLine[]; to?: "here" | "job" }> {
  if (!(await orderSummary(env, input.orderId))) throw new EngineError("not_found", "There is no such purchase order.");
  const progress = await orderProgress(env, input.orderId), waiting = progress.filter((p) => p.remainingMilli > 0);
  // the order must still be open and the date must fit it, also when nothing that came was any good: the receipt's own rules answer that
  await planReceipt(env, { orderId: input.orderId, receivedOn: input.receivedOn, lines: [{ lineNo: waiting[0]?.lineNo ?? 1, quantityMilli: 1 }] });
  const lines = input.lines ?? waiting.map((p) => ({ lineNo: p.lineNo, arrivedMilli: p.remainingMilli, badMilli: 0, fate: "", note: "" }));
  if (!lines.some((l) => l.arrivedMilli > 0)) throw new EngineError("invalid_input", "Nothing arrived on this delivery, so there is nothing to record.");
  const locationId = input.locationId ?? await usualPlace(env);
  if (locationId !== null) await requireLocation(env, locationId);
  await requirePhotos(env, input.photos);
  const plan: ArrivalPlanLine[] = [], jobs = await jobLines(env, input.orderId), to = jobs.size ? input.to ?? "here" : undefined;
  if (input.to === "job" && !lines.some((l) => l.arrivedMilli > 0 && jobs.has(l.lineNo))) throw new EngineError("invalid_input", "Nothing on this delivery is for a job that is planned, so it cannot have gone straight to one.");
  for (const l of lines) {
    const p = progress.find((x) => x.lineNo === l.lineNo);
    if (!p) throw new EngineError("invalid_input", `The order has no line ${l.lineNo}.`);
    if (l.arrivedMilli > p.remainingMilli) throw new EngineError("invalid_state", `Only ${say(p.remainingMilli, p.unit)} of ${p.description} is still to come on this order. Put anything extra in the note, or order it.`);
    const good = l.arrivedMilli - l.badMilli;
    let stock: ArrivalPlanLine["stock"] = "not_stock";
    if (p.itemId !== null) {
      const item = await requireItem(env, p.itemId);
      stock = item.card.tracksLots ? "lot" : locationId === null ? "no_place" : to === "job" && jobs.has(l.lineNo) ? "job" : "in";
      const u = p.unit === null ? "stock" : resolveUnit(item, p.unit);
      if ((stock === "in" || stock === "job") && good > 0 && u !== null && u !== "stock") { const c = convertQuantity(good, u.factorMicro); if (!c.ok) throw new EngineError("invalid_input", `${p.description}: ${c.reason}.`); }
    }
    plan.push({ lineNo: l.lineNo, description: p.description, unit: p.unit, expectedMilli: p.remainingMilli, arrivedMilli: l.arrivedMilli, badMilli: l.badMilli, goodMilli: good, stock });
  }
  return { lines, locationId, plan, ...(to ? { to } : {}) };
}

/** One line of the card: what came, what was wrong with it, what goes into stock and what is still to come. */
export function arrivalWords(p: ArrivalPlanLine, l: { fate: string; note: string }): string {
  const note = l.note ? ` (${l.note})` : "", short = p.expectedMilli - p.arrivedMilli, still = short > 0 ? `${say(short, null)} still to come` : "";
  if (p.arrivedMilli === 0) return `None arrived, ${say(p.expectedMilli, p.unit)} still to come${note}`;
  const parts = [`${say(p.arrivedMilli, p.unit)} arrived`];
  if (p.badMilli > 0) parts.push(`${say(p.badMilli, null)} damaged or wrong, ${l.fate === "kept" ? "kept to claim" : "sent back"}${note}`);
  if (p.goodMilli > 0 && p.stock === "in") parts.push(`${p.badMilli > 0 ? `${say(p.goodMilli, null)} ` : ""}into stock`);
  if (p.goodMilli > 0 && p.stock === "job") parts.push("straight to the job");
  if (p.goodMilli > 0 && p.stock === "lot") parts.push("not in stock yet: it needs its lot number");
  if (p.goodMilli > 0 && p.stock === "no_place") parts.push("not in stock yet: there is no stock place");
  if (still) parts.push(still);
  return parts.join(", ") + (p.badMilli === 0 ? note : "");
}
/** The choices a card offers, by field. */
export async function fillChoices(env: Env, fields: CardField[]): Promise<CardField[]> {
  const out: CardField[] = [];
  for (const f of fields) {
    if (f.kind !== "choice") { out.push(f); continue; }
    const options = f.path === "to" ? Object.entries(PLACES).map(([value, label]) => ({ value, label })) : f.path.endsWith(".fate") ? Object.entries(FATES).map(([value, label]) => ({ value, label })) : (await allLocations(env)).map((p) => ({ value: String(p.id), label: p.name }));
    if (options.length > 0) out.push({ ...f, options });
  }
  return out;
}

// ---- reading (derived) ----
export interface DeliveryProblem { eventId: number; orderId: number; receiptId: number | null; receivedOn: string; lineNo: number; description: string; unit: string | null; quantityMilli: number; fate: string; note: string }
interface Arrived { eventId: number; orderId: number; receiptId: number | null; receivedOn: string; note: string; photos: number[]; photoOf?: PhotoOf; lines: Array<ArrivalPlanLine & { fate: string; note: string }> }
export async function arrivalsOf(env: Env, orderId: number): Promise<Arrived[]> {
  return (await eventsAbout(env, "delivery.arrived", "orderId", orderId)).map((e) => ({ ...(JSON.parse(e.payload_json) as Omit<Arrived, "eventId">), eventId: e.id }));
}
export const problemsIn = (arrivals: Arrived[]): DeliveryProblem[] => arrivals.flatMap((a) => a.lines.filter((l) => l.badMilli > 0).map((l) => ({ eventId: a.eventId, orderId: a.orderId, receiptId: a.receiptId, receivedOn: a.receivedOn, lineNo: l.lineNo, description: l.description, unit: l.unit, quantityMilli: l.badMilli, fate: l.fate, note: l.note })));
/** Damaged or wrong goods the supplier still has to put right: as much of them as the order still waits for. A replacement that arrives, or cancelling the rest of the order, settles it. */
export async function openProblems(env: Env): Promise<Array<DeliveryProblem & { orderNumber: number | null; supplierName: string | null }>> {
  const out: Array<DeliveryProblem & { orderNumber: number | null; supplierName: string | null }> = [];
  if ((await many(env, "SELECT 1 FROM eng_event WHERE type = 'delivery.arrived' LIMIT 1")).length === 0) return out;
  for (const o of await allOrders(env, { status: "outstanding" })) {
    const problems = problemsIn(await arrivalsOf(env, o.id)); if (problems.length === 0) continue;
    const left = new Map((await orderProgress(env, o.id)).map((p) => [p.lineNo, p.remainingMilli])), supplier = await partyProfile(env, o.supplierId);
    for (const p of problems.reverse()) {   // the newest first: a replacement settles the oldest
      const open = Math.min(p.quantityMilli, left.get(p.lineNo) ?? 0); if (open <= 0) continue;
      left.set(p.lineNo, (left.get(p.lineNo) ?? 0) - open);
      out.push({ ...p, quantityMilli: open, orderNumber: o.number, supplierName: supplier?.name ?? null });
    }
  }
  return out;
}
/** For an order's own page, and a goods receipt's: what was wrong, and the photos. */
export async function deliveryStory(env: Env, orderId: number, receiptId?: number): Promise<{ problems: Obj[]; photos: Obj[]; kinds: PhotoKind[]; eventIds: number[] }> {
  const mine = (await arrivalsOf(env, orderId)).filter((a) => receiptId === undefined || a.receiptId === receiptId), photos = (await photosOf(env, orderId)).filter((p) => receiptId === undefined || p.receiptId === receiptId);
  return {
    problems: problemsIn(mine).map((p) => ({ on: p.receivedOn, what: `${say(p.quantityMilli, p.unit)} of ${p.description} damaged or wrong`, now: p.fate === "kept" ? "kept to claim" : "sent back", note: p.note })),
    photos: photos.map(({ photoId, on, label }) => ({ photoId, on, ...(label ? { label } : {}) })), eventIds: [...new Set([...mine.map((a) => a.eventId), ...photos.map((p) => p.eventId)])],
    // what can still be photographed, once something has arrived
    kinds: mine.length || receiptId !== undefined || (await receiptsOf(env, orderId)).length ? kindsFor((await orderProgress(env, orderId)).filter((l) => l.receivedMilli > 0 || mine.some((a) => a.lines.some((x) => x.lineNo === l.lineNo && x.arrivedMilli > 0)))) : [],
  };
}
