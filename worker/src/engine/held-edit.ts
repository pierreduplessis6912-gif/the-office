// Correcting a waiting action ON its approval card (docs/decisions/approval-cards.md, section 7). The action keeps its number and stays waiting: nothing is approved here. What was typed goes through exactly the checks a new request goes
// through (validate, stamp, check), so every total, value and match is worked out again; the correction itself is kept as an event with what stood there before.
import type { Env } from "../types";
import { contractForHeldType, isAvailable, memberMayDo, memberMayUse, replaceHeld } from "../capability-contract";
import { withEngineAvailability } from "./availability";
import { readPath, spotOf, typedValue, writePath, type CardField } from "./card-edit";
import { EngineError } from "./errors";
import { docLinesOf, type ExpenseInput } from "./expenses";
import { recordCorrection } from "./facts";
import { fieldsFor, withCards } from "./held-card";
import { outstandingForDocument } from "./ledger";
import { mapPin } from "./map-pin";
import { documentTotals } from "./money";
import { addPages, type MorePages } from "./paper-pages";
import { PHOTO_OF } from "./delivery-photos";
import { followPaper, PAPER, type PaperInput } from "./papers";
import { permissionsFor } from "./permissions";
import { CHANGED_SINCE, seenMark } from "./seen";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Figures that have to move with the one that was corrected, so a person corrects a thing once. */
async function follow(env: Env, type: string, before: Obj, p: Obj, paths: readonly string[]): Promise<void> {
  const hit = (end: string) => paths.some((x) => x === end || x.endsWith(`.${end}`));
  // a payment that was fully put on invoices stays on the SAME invoices, in the same order, each up to what it still owes; what is left over is said on the card
  if ((type === "engine.payment.record" || type === "engine.supplier_payment.record") && hit("amountMinor") && Array.isArray(p.allocations) && p.allocations.length) {
    const rows = p.allocations as Obj[], was = rows.reduce((n, a) => n + Number(a.amountMinor), 0), whole = was === before.amountMinor;
    let left = p.amountMinor as number; const out: Obj[] = [];
    for (const a of rows) {
      const most = whole ? Math.max(0, await outstandingForDocument(env, Number(a.documentId ?? a.billId))) : Number(a.amountMinor);
      const take = Math.min(left, most); if (take > 0) { out.push({ ...a, amountMinor: take }); left -= take; }
    }
    p.allocations = out;
  }
  // another address: the spot that was set for the one before it is not there (docs/decisions/on-the-map.md)
  for (const [at, o] of [["siteAddress", p], ["address", p], ["contact.address", p.contact]] as const) if (paths.includes(at) && !paths.includes(spotOf(at)) && isObj(o) && o.mapPin !== undefined) delete o.mapPin;
  if (type === PAPER) followPaper(p as unknown as PaperInput, paths);
  // what was paid is what the slip comes to
  if (type === "engine.expense.record" && hit("amountMinor")) p.amountPaidMinor = documentTotals(docLinesOf(p as unknown as ExpenseInput)).grossMinor;
  // a price typed by hand is no longer the supplier's listed price
  if (type === "engine.purchase_order.create" && Array.isArray(p.listedPrice)) {
    const typed = paths.map((x) => /^lines\.(\d+)\.unitPriceMinor$/.exec(x)).filter((m) => m !== null).map((m) => Number(m![1]) + 1);
    const keep = (p.listedPrice as number[]).filter((n) => !typed.includes(n));
    if (keep.length) { p.listedPrice = keep; if (Array.isArray(p.listed)) p.listed = p.listed.filter((e) => isObj(e) && keep.includes(e.lineNo as number)); } else { delete p.listedPrice; delete p.listed; }
  }
}
/** What The Office worked out for the approver: taken off before the checks and worked out again by them. */
const WORKED_OUT = ["totals", "plan", "variances", "match", "basedOn"];
function withoutWorkedOut(type: string, p: Obj): Obj {
  const out: Obj = { ...p };
  for (const k of WORKED_OUT) delete out[k];
  if (type.startsWith("engine.stock.")) delete out.valueMinor;
  return out;
}

export interface EditOutcome { status: number; body: Obj }
const no = (status: number, error: string, message: string): EditOutcome => ({ status, body: { error, message } });

export async function editHeld(env: Env, action: { id: number; type: string; payload: string }, member: { email: string | null; caps: readonly string[] }, request: { seen?: unknown; changes?: unknown }, more?: MorePages): Promise<EditOutcome> {
  // [more]: pages photographed after the card was made (paper-pages.ts), given only by the paper door, never by a request body
  const contract = contractForHeldType(action.type), scoped = await withEngineAvailability(env);
  if (!contract) return no(400, "unknown_capability", "That cannot be changed here.");
  if (!memberMayUse(contract, member)) return no(403, "not_permitted", `${contract.label} needs permission you do not have, so nothing was changed.`);
  if (!isAvailable(scoped, contract.id)) return no(409, "capability_unavailable", `${contract.label} is not available for this business.`);
  if (request.seen !== await seenMark(action.payload)) return no(409, "stale", CHANGED_SINCE);
  if (!Array.isArray(request.changes) || (request.changes.length === 0 && !more) || request.changes.length > 50) return no(422, "invalid_payload", "Say what to change.");
  let before: unknown; try { before = JSON.parse(action.payload); } catch { before = null; }
  if (!isObj(before)) return no(422, "invalid_payload", "That could not be read, so nothing was changed.");
  const can = permissionsFor(member.caps);
  const fields = new Map<string, CardField>((await fieldsFor(scoped, action.type, before, can)).map((f) => [f.path, f]));
  const next = JSON.parse(action.payload) as Obj, changed: Array<{ path: string; from: unknown; to: unknown }> = [];
  for (const c of request.changes) {
    // a photo already kept (POST /engine/capture/photo, intent evidence) is added to a delivery, or taken off it; planArrival checks that it is one
    if ((action.type === "engine.delivery.arrive" || action.type === PAPER) && isObj(c) && (c.path === "photos.add" || c.path === "photos.remove")) {
      const said = /^(\d{1,12})(?:\|(.{1,20}))?$/.exec(String(c.value)), id = Number(said?.[1]), of = said?.[2];   // "12|signed": the photo, and what it shows
      if (of !== undefined && (!PHOTO_OF.test(of) || of === "note")) return no(422, "invalid_payload", "That is not something a photo of a delivery shows.");
      if (action.type === PAPER && id === next.captureId) return no(422, "invalid_payload", "That is the paper itself. Decline the card if it should not be kept.");
      const had = next.photos as number[], now = c.path === "photos.add" ? [...had.filter((p) => p !== id), id] : had.filter((p) => p !== id);
      changed.push({ path: "photos", from: had, to: now }); next.photos = now;
      const tags = { ...(isObj(next.photoOf) ? next.photoOf : {}) }; if (c.path === "photos.remove") delete tags[id]; else if (of !== undefined) tags[id] = of; if (Object.keys(tags).length) next.photoOf = tags; else delete next.photoOf;
      continue;
    }
    // the exact spot that came with an address: only beside an address that can be corrected here, and only a real one; "" takes it off
    const beside = isObj(c) && typeof c.path === "string" ? [...fields.values()].find((f) => typeof f.pin === "string" && spotOf(f.path) === c.path) : undefined;
    if (beside && isObj(c)) {
      const spot = typeof c.value === "string" && c.value !== "" ? mapPin(c.value) : null; if (c.value !== "" && spot === null) return no(422, "invalid_payload", "That is not a spot on the map.");
      const path = spotOf(beside.path), from = readPath(before, path) ?? null; if (spot === null && from === null) continue;
      if (spot !== null) writePath(next, path, spot); else delete (beside.path.includes(".") ? readPath(next, path.slice(0, path.lastIndexOf("."))) as Obj : next).mapPin;
      changed.push({ path, from, to: spot });
      continue;
    }
    const field = isObj(c) && typeof c.path === "string" ? fields.get(c.path) : undefined;
    if (!field) return no(422, "invalid_payload", "That part cannot be changed on the card.");
    const typed = typedValue(field, (c as Obj).value); if (!typed.ok) return no(422, "invalid_payload", typed.reason);
    const from = readPath(before, field.path);
    if (from === typed.value) continue;
    writePath(next, field.path, typed.value); changed.push({ path: field.path, from, to: typed.value });
  }
  if (more && action.type !== PAPER) return no(422, "invalid_payload", "Pages can only be added to a paper.");
  const answer = async (payload: string): Promise<EditOutcome> => ({ status: 200, body: { status: "edited", changed: changed.length, pending: await withCards(env, [{ id: action.id, type: action.type, payload }], member.caps, member.email) } });
  if (changed.length === 0 && action.type !== PAPER) return answer(action.payload);   // a paper is brought up to date by saving it as it is: the photo is the request, so there is no "ask again"
  try {
    // an action whose records moved since it was asked for is not brought up to date by the way: that is a new request
    const old = contract.validate(before);
    if (action.type !== PAPER && old.ok && contract.check) try { await contract.check(scoped, old.value); } catch (e) { if (e instanceof EngineError && e.code === "stale") throw e; }
    await follow(scoped, action.type, before, next, changed.map((c) => c.path));
    if (more) { const p = next as unknown as PaperInput, had = p.pages; await addPages(scoped, p, more); changed.push({ path: "pages", from: had, to: p.pages }); }
    const checked = contract.validate(withoutWorkedOut(action.type, next));
    if (!checked.ok) return no(422, "invalid_payload", `${checked.reason}, so nothing was changed.`);
    let value = checked.value;
    if (!memberMayDo(contract, member, value)) return no(403, "not_permitted", "That needs permission you do not have, so nothing was changed.");
    if (contract.stamp) value = await contract.stamp(scoped, value);
    if (contract.check) await contract.check(scoped, value);
    const kept = changed.find((c) => { if (/\.apart(Milli|Minor)$/.test(c.path)) return false;   // an instruction, used up when it was followed
      const now = readPath(value, c.path); return typeof c.to === "string" ? typeof now !== "string" : typeof c.to === "number" && now !== c.to; });
    if (kept) return no(422, "invalid_payload", `${fields.get(kept.path)?.label ?? "The exact spot"} is worked out by The Office here, so it cannot be typed over.`);
    const payload = JSON.stringify(value);
    if (payload === action.payload) return answer(payload);
    const ctx = { actorEmail: member.email, proposalId: action.id, contract: contract.id, contractVersion: contract.version ?? 1 };
    const done = await replaceHeld(env, action, payload, (tx) => recordCorrection(tx, changed, ctx));
    if (!done) return no(409, "stale", CHANGED_SINCE);
    return answer(payload);
  } catch (e) {
    if (e instanceof EngineError) return no(e.code === "stale" ? 409 : 422, e.code, e.message);
    throw e;
  }
}
