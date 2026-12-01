// A DRAFT is a working copy, the one mutable thing in a document's life, and it is not a business fact. It can be saved incomplete, is validated on EVERY save (the totals are recalculated by the engine, never
// supplied), and carries a version so nobody overwrites what they have not seen. ISSUING it is an operation: the draft is validated strictly, the immutable document is created (and numbered) through the one
// write path, and the draft is closed, all as one transaction. After that the document changes only through corrections.
import { requireOpenTaxPeriod } from "./business";
import type { Env } from "../types";
import { atomically } from "../atomic";
import { EngineError } from "./errors";
import { documentTotals, wholeNumber, type Totals } from "./money";
import { recordDocument, type Ctx } from "./facts";
import { planLineItems } from "./stock";
import { partyProfile } from "./parties";

export interface DraftLine { description?: unknown; quantityMilli?: unknown; unit?: unknown; unitPriceMinor?: unknown; taxBp?: unknown; itemId?: unknown }
export interface DraftPayload { currency?: unknown; issuedOn?: unknown; reference?: unknown; terms?: unknown; lines?: unknown }
export interface DraftValidation { ok: boolean; errors: Array<{ field: string; message: string }>; totals: Totals | null }

const one = <T>(env: Env, sql: string, ...binds: unknown[]) => env.OFFICE_DB.prepare(sql).bind(...binds).first<T>();
async function inTransaction<T>(env: Env, body: (env: Env) => Promise<T>): Promise<T> {
  if ((env as unknown as { __atomic?: boolean }).__atomic) return body(env);
  return atomically(env, body);
}
const isDate = (v: unknown): boolean => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;

// Pure: what is wrong with a draft, field by field, and its total when every line is sound.
export function validateDraft(partyId: number | null, payload: DraftPayload): DraftValidation {
  const errors: Array<{ field: string; message: string }> = [];
  if (partyId === null) errors.push({ field: "partyId", message: "choose the customer or supplier" });
  if (typeof payload.currency !== "string" || !/^[A-Z]{3}$/.test(payload.currency)) errors.push({ field: "currency", message: "a 3-letter currency such as ZAR is needed" });
  if (!isDate(payload.issuedOn)) errors.push({ field: "issuedOn", message: "an issue date is needed" });
  // an optional due date lives in the terms: a real date, not before the issue date (a bill's own due date is checked where bills are recorded)
  if (payload.terms !== undefined) {
    if (payload.terms === null || typeof payload.terms !== "object" || Array.isArray(payload.terms)) errors.push({ field: "terms", message: "terms must be an object, or left out" });
    else {
      const due = (payload.terms as Record<string, unknown>).dueOn;
      if (due !== undefined) {
        if (!isDate(due)) errors.push({ field: "terms.dueOn", message: "the due date must be a real date" });
        else if (isDate(payload.issuedOn) && (due as string) < (payload.issuedOn as string)) errors.push({ field: "terms.dueOn", message: "the due date is before the issue date" });
      }
    }
  }
  const raw = Array.isArray(payload.lines) ? (payload.lines as DraftLine[]) : [];
  if (raw.length === 0) errors.push({ field: "lines", message: "add at least one line" });
  const sound: Array<{ quantityMilli: number; unitPriceMinor: number; taxBp: number }> = [];
  raw.forEach((l, i) => {
    let bad = false;
    const need = (ok: boolean, field: string, message: string) => { if (!ok) { errors.push({ field: `lines[${i}].${field}`, message }); bad = true; } };
    need(typeof l.description === "string" && l.description.trim().length > 0, "description", "describe the line");
    const whole = (v: unknown, min: number, max?: number) => { try { wholeNumber(v, "x", min, max); return true; } catch { return false; } };
    need(whole(l.quantityMilli, 1), "quantityMilli", "a whole number of thousandths, at least 1");
    need(whole(l.unitPriceMinor, 0), "unitPriceMinor", "a whole number of cents, not negative");
    need(whole(l.taxBp, 0, 10000), "taxBp", "a rate from 0 to 10,000 basis points");
    if (l.itemId !== undefined) need(whole(l.itemId, 1), "itemId", "the number of the stock item this line is for, or leave it out");
    if (!bad) sound.push({ quantityMilli: l.quantityMilli as number, unitPriceMinor: l.unitPriceMinor as number, taxBp: l.taxBp as number });
  });
  let totals: Totals | null = null;
  if (raw.length > 0 && sound.length === raw.length) {
    try { totals = documentTotals(sound); } catch (e) { errors.push({ field: "lines", message: e instanceof EngineError ? e.message : "the total cannot be held exactly" }); }
  }
  return { ok: errors.length === 0, errors, totals };
}

interface DraftRow { id: number; kind: string; direction: string; party_id: number | null; payload_json: string; version: number; issued_document_id: number | null }
const load = (env: Env, id: number) => one<DraftRow>(env, "SELECT id, kind, direction, party_id, payload_json, version, issued_document_id FROM eng_draft WHERE id = ?", id);
const parse = (json: string): DraftPayload => { try { const v = JSON.parse(json); return v && typeof v === "object" ? v : {}; } catch { return {}; } };

export async function createDraft(env: Env, input: { kind: string; direction: string; partyId?: number | null }, _ctx: Ctx): Promise<{ id: number; version: number }> {
  if (!input.kind || typeof input.kind !== "string" || !["sell", "buy"].includes(input.direction)) throw new EngineError("invalid_input", "a draft needs a kind and a direction (sell or buy)");
  const row = await one<{ id: number }>(env, "INSERT INTO eng_draft (kind, direction, party_id, payload_json, created_by) VALUES (?, ?, ?, ?, ?) RETURNING id", input.kind, input.direction, input.partyId ?? null, JSON.stringify({ lines: [] }), _ctx.actorEmail ?? null);
  return { id: Number(row!.id), version: 1 };
}

// The unissued sales invoice drafts for one customer that are ready to issue (they pass the same validation as issuing). Used by the interpreter to find "the" draft a sentence means; a list, never a guess.
export async function readyDraftsFor(env: Env, partyId: number): Promise<Array<{ id: number; version: number; totals: Totals | null }>> {
  const { results } = await env.OFFICE_DB.prepare("SELECT id, payload_json, version FROM eng_draft WHERE party_id = ? AND kind = 'invoice' AND direction = 'sell' AND issued_document_id IS NULL ORDER BY id").bind(partyId).all<{ id: number; payload_json: string; version: number }>();
  const ready: Array<{ id: number; version: number; totals: Totals | null }> = [];
  for (const d of results ?? []) { const v = validateDraft(partyId, parse(d.payload_json)); if (v.ok) ready.push({ id: Number(d.id), version: Number(d.version), totals: v.totals }); }
  return ready;
}

export async function readDraft(env: Env, id: number): Promise<{ id: number; kind: string; direction: string; partyId: number | null; payload: DraftPayload; version: number; issuedDocumentId: number | null; validation: DraftValidation }> {
  const d = await load(env, id);
  if (!d) throw new EngineError("not_found", "there is no such draft");
  const payload = parse(d.payload_json);
  return { id: d.id, kind: d.kind, direction: d.direction, partyId: d.party_id, payload, version: d.version, issuedDocumentId: d.issued_document_id, validation: validateDraft(d.party_id, payload) };
}

export async function saveDraft(env: Env, id: number, input: { expectedVersion: number; partyId?: number | null; payload: DraftPayload }, _ctx: Ctx): Promise<{ version: number; validation: DraftValidation }> {
  wholeNumber(input.expectedVersion, "version", 1);
  return inTransaction(env, async (tx) => {
    const d = await load(tx, id);
    if (!d) throw new EngineError("not_found", "there is no such draft");
    if (d.issued_document_id !== null) throw new EngineError("invalid_state", "that draft has been issued and is closed");
    if (d.version !== input.expectedVersion) throw new EngineError("stale", "that draft changed since it was opened");
    const partyId = input.partyId === undefined ? d.party_id : input.partyId;
    await tx.OFFICE_DB.prepare("UPDATE eng_draft SET party_id = ?, payload_json = ?, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(partyId, JSON.stringify(input.payload), id).run();
    return { version: d.version + 1, validation: validateDraft(partyId, input.payload) };
  });
}

// Issue a draft: validated strictly, the document created through the one write path and numbered, the draft closed. One transaction.
export async function issueDraft(env: Env, id: number, input: { expectedVersion: number }, ctx: Ctx): Promise<{ documentId: number; number: number; eventId: number; totals: Totals }> {
  wholeNumber(input.expectedVersion, "version", 1);
  return inTransaction(env, async (tx) => {
    const d = await load(tx, id);
    if (!d) throw new EngineError("not_found", "there is no such draft");
    if (d.issued_document_id !== null) throw new EngineError("invalid_state", "that draft has already been issued");
    if (d.version !== input.expectedVersion) throw new EngineError("stale", "that draft changed since it was opened");
    const payload = parse(d.payload_json);
    const v = validateDraft(d.party_id, payload);
    if (v.ok && typeof payload.issuedOn === "string") await requireOpenTaxPeriod(tx, payload.issuedOn, "An invoice");   // the tax lock: invoices must be dated in the open period
    if (!v.ok) throw new EngineError("invalid_state", "the draft is not ready: " + v.errors.map((e) => `${e.field} ${e.message}`).join("; "));
    const lines = (payload.lines as DraftLine[]).map((l) => ({ description: String(l.description), quantityMilli: l.quantityMilli as number, unit: typeof l.unit === "string" ? l.unit : null, unitPriceMinor: l.unitPriceMinor as number, taxBp: l.taxBp as number }));
    // the item each line is for (optional): validated, then kept in the document's own terms (the foundation tables do not change shape)
    const lineItems = (payload.lines as DraftLine[]).flatMap((l, i) => (typeof l.itemId === "number" ? [{ lineNo: i + 1, itemId: l.itemId }] : []));
    if (lineItems.length) await planLineItems(tx, lineItems, lines.map((l) => ({ unit: l.unit })));
    // an invoice with no due date of its own gets the customer's payment term, written onto the invoice now (a later change of the term never moves it)
    const ownTerms = (payload.terms && typeof payload.terms === "object" ? payload.terms : {}) as Record<string, unknown>;
    let termsDue: string | null = null;
    if (d.kind === "invoice" && d.direction === "sell" && ownTerms.dueOn === undefined && d.party_id !== null) {
      const days = (await partyProfile(tx, d.party_id))?.contact.paymentTermsDays;
      if (days !== undefined) { const t = new Date(`${payload.issuedOn as string}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + Number(days)); termsDue = t.toISOString().slice(0, 10); }
    }
    const doc = await recordDocument(tx, { kind: d.kind, direction: d.direction, partyId: d.party_id as number, currency: payload.currency as string, reference: typeof payload.reference === "string" ? payload.reference : null, issuedOn: payload.issuedOn as string, terms: { ...ownTerms, ...(termsDue !== null ? { dueOn: termsDue } : {}), ...(lineItems.length ? { lineItems } : {}) }, lines }, ctx);
    await tx.OFFICE_DB.prepare("UPDATE eng_draft SET issued_document_id = ?, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(doc.id, id).run();
    return { documentId: doc.id, number: doc.number, eventId: doc.eventId, totals: doc.totals };
  });
}
