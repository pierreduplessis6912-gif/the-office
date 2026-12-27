// A MADE QUOTE, OPENED AGAIN TO WORK ON (docs/decisions/quote-page.md): the page it was made on needs back what the PERSON said (40 m2 measured, underlay along with it), and the document holds only what came of that (45.6 m2, 4 rolls). So a quote made on the
// page keeps a note beside its lines ([Made], in the document's own terms): how much was asked for, and which line a line goes with. Opened again, the note is only believed where the engine still works out the very lines the customer was shown; anywhere else
// (corrected on its card, or the product changed since) the line stands exactly as it was quoted. READ ONLY: changing the quote is the ordinary held quotation.revise. The prices are the ones quoted: nothing on a customer's quote moves because a list did.
import type { Env } from "../types";
import { STANDARD_RATE_BP } from "./business";
import { EngineError } from "./errors";
import { partyProfile } from "./parties";
import { systemOf } from "./product-systems";
import { quotationLineItems, quotationLines, quotationSummary, type QuotationSummary, type QuoteLine } from "./quotations";
import { quoteDraft, type DraftLine, type DraftRow } from "./quote-draft";
import { chosenOn, offerOf } from "./quote-other";
import { shownPhotos, type QuotePhoto } from "./quote-photos";
import { sharesOf } from "./shares";

export interface Made { lineNo: number; askedMilli: number; of?: number; wholePacks?: boolean }
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;

export function checkMade(v: unknown, lines: number): Checked<Made[]> {
  if (!Array.isArray(v) || v.length > lines) return { ok: false, reason: "made must be a list with at most one entry a line" };
  const out: Made[] = [];
  for (const m of v as unknown[]) {
    if (!isObj(m) || Object.keys(m).some((k) => !["lineNo", "askedMilli", "of", "wholePacks"].includes(k)) || !whole(m.lineNo, 1, lines) || !whole(m.askedMilli, 1, 1_000_000_000) || out.some((o) => o.lineNo === m.lineNo)) return { ok: false, reason: "made is a list of {lineNo, askedMilli, of?, wholePacks?}, one a line" };
    const lineNo = m.lineNo, main = out.find((o) => o.lineNo === m.of);
    if (m.of !== undefined && (!main || main.of !== undefined)) return { ok: false, reason: "made: a line goes with a line above it" };
    if (m.wholePacks !== undefined && typeof m.wholePacks !== "boolean") return { ok: false, reason: "made: wholePacks must be true or false" };
    out.push({ lineNo, askedMilli: m.askedMilli, ...(m.of !== undefined ? { of: m.of as number } : {}), ...(m.wholePacks !== undefined ? { wholePacks: m.wholePacks as boolean } : {}) });
  }
  return { ok: true, value: out };
}

export async function madeOf(env: Env, id: number, lines: number): Promise<Made[]> {
  const d = await env.OFFICE_DB.prepare("SELECT terms_json FROM eng_document WHERE id = ? AND kind = 'quotation'").bind(id).first<{ terms_json: string }>();
  try { const t = JSON.parse(d?.terms_json ?? "{}"), c = isObj(t) ? checkMade(t.made, lines) : null; return c?.ok ? c.value : []; } catch { return []; }
}
/** The note a revision keeps when it says none of its own: the old one, while it still speaks of the same lines (new prices only). */
export async function madeCarried(env: Env, id: number, lines: ReadonlyArray<{ description: string; quantityMilli: number; unit?: string | null }>): Promise<Made[]> {
  const old = await quotationLines(env, id), say = (l: { description: string; quantityMilli: number; unit?: string | null }) => JSON.stringify([l.description, l.quantityMilli, l.unit ?? null]);
  return old.length === lines.length && old.every((l, i) => say(l) === say(lines[i])) ? madeOf(env, id, old.length) : [];
}

const key = (lineNo: number) => `l${lineNo}`;
const sameLine = (r: DraftRow | undefined, l: { quantityMilli: number; unit: string | null }): boolean => r !== undefined && r.quantityMilli === l.quantityMilli && (r.unit ?? null) === (l.unit ?? null);

/** The lines of one option as the person said them. */
async function asSaid(env: Env, lines: readonly QuoteLine[], named: ReadonlyArray<{ lineNo: number; itemId: number }>, made: readonly Made[]): Promise<DraftLine[]> {
  const items = new Map(named.map((x) => [x.lineNo, x.itemId]));
  /** The line exactly as it was quoted. */
  const asQuoted = (no: number): DraftLine => {
    const l = lines[no - 1], itemId = items.get(no), price = l.unitPriceMinor > 0 ? { unitPriceMinor: l.unitPriceMinor } : {};
    return itemId !== undefined ? { key: key(no), itemId, ...(l.unit ? { unit: l.unit } : {}), quantityMilli: l.quantityMilli, exact: true, ...price } : { key: key(no), description: l.description, ...(l.unit ? { unit: l.unit } : {}), quantityMilli: l.quantityMilli, ...price };
  };
  const out: DraftLine[] = [];
  for (let no = 1; no <= lines.length; no++) {
    const note = made.find((m) => m.lineNo === no), itemId = items.get(no);
    if (note?.of !== undefined && out.some((l) => l.key === key(note.of!) && l.companions !== undefined)) continue;   // came back with the line it goes with
    if (note === undefined || note.of !== undefined || itemId === undefined) { out.push(asQuoted(no)); continue; }
    const l = lines[no - 1], sys = await systemOf(env, itemId), along = made.filter((m) => m.of === no);
    const line: DraftLine = { key: key(no), itemId, ...(l.unit ? { unit: l.unit } : {}), quantityMilli: note.askedMilli, ...(note.wholePacks !== undefined ? { wholePacks: note.wholePacks } : {}), ...(l.unitPriceMinor > 0 ? { unitPriceMinor: l.unitPriceMinor } : {}), companions: [] };
    let believed = along.every((m) => sys?.companions.some((c) => c.itemId === items.get(m.lineNo)));
    if (believed) {
      for (const c of sys?.companions ?? []) {
        const m = along.find((x) => items.get(x.lineNo) === c.itemId), was = m && lines[m.lineNo - 1];
        line.companions!.push(was ? { itemId: c.itemId, ...(was.unitPriceMinor > 0 ? { unitPriceMinor: was.unitPriceMinor } : {}) } : { itemId: c.itemId, off: true });
      }
      const rows = await reworked(env, line);
      believed = sameLine(rows?.find((r) => r.key === line.key), l);
      for (const m of along) {   // an amount the person changed stays theirs; one that follows the size goes on following it
        const was = lines[m.lineNo - 1], id = items.get(m.lineNo)!, now = rows?.find((r) => r.key === `${line.key}-${id}`);
        if ((now?.unit ?? null) !== (was.unit ?? null)) believed = false;
        else if (now!.quantityMilli !== was.quantityMilli) line.companions!.find((c) => c.itemId === id)!.quantityMilli = was.quantityMilli;
      }
    }
    out.push(believed ? line : asQuoted(no));
  }
  return out;
}

export async function reopenQuote(env: Env, quotationId: number) {
  let q = await quotationSummary(env, quotationId);
  for (let n = 0; q?.supersededBy != null && n < 1000; n++) q = await quotationSummary(env, q.supersededBy);   // whoever asks for an older one gets the quote as it stands now
  if (!q) throw new EngineError("not_found", "There is no such quotation.");
  const lines = await quotationLines(env, q.id), offer = await offerOf(env, q.id), rates = new Set([...lines, ...(offer.other?.lines ?? [])].map((l) => l.taxBp)), rate = [...rates][0];
  if (rates.size !== 1 || (rate !== 0 && rate !== STANDARD_RATE_BP)) throw new EngineError("invalid_state", "The lines of this quotation do not all carry the same VAT, so it cannot be changed on this page.");
  const out = await asSaid(env, lines, await quotationLineItems(env, q.id), await madeOf(env, q.id, lines.length));
  const other = offer.other ? await asSaid(env, offer.other.lines, offer.other.lineItems ?? [], offer.other.made ?? []) : null, may = async (p: QuotePhoto[]) => shownPhotos(env, p);
  const who = await partyProfile(env, q.partyId), shares = (await sharesOf(env, q.id)).filter((s) => s.status === "active");
  return {
    measure: "quote_reopened",
    quotation: { id: q.id, number: q.number, status: q.status, customerId: q.partyId, customer: who?.name ?? "", issuedOn: q.issuedOn, validUntil: q.validUntil, reference: q.reference, depositPercent: q.depositPercent, grossMinor: q.grossMinor },
    sent: shares.length ? { at: shares[0].createdAt, opens: shares.reduce((n, s) => n + s.opens, 0), lastOpenedAt: shares.map((s) => s.lastOpenedAt).filter((x): x is string => x !== null).sort().at(-1) ?? null } : null,
    earlierSent: await earlierSent(env, q),
    lines: out, other, photos: await may(offer.photos), otherPhotos: await may(offer.other?.photos ?? []), chosen: await chosenOn(env, q.id), pricesAre: rate === 0 ? "no_vat" : "plus_vat",
  };
}

/** What the engine makes of the line today, or null when it cannot (the product or its unit is gone). */
async function reworked(env: Env, line: DraftLine): Promise<DraftRow[] | null> {
  try { return (await quoteDraft(env, { lines: [line], pricesAre: "no_vat" }, false)).lines; } catch (e) { if (e instanceof EngineError) return null; throw e; }
}

/** Whether the customer was sent a version this one replaced. */
async function earlierSent(env: Env, q: QuotationSummary): Promise<boolean> {
  const sent = new Set((await sharesOf(env, null)).map((s) => s.documentId));
  for (let at: QuotationSummary | null = q, n = 0; at?.supersedes != null && n < 100; n++) { if (sent.has(at.supersedes)) return true; at = await quotationSummary(env, at.supersedes); }
  return false;
}

export function checkQuoteReopen(v: unknown): Checked<{ quotationId: number }> {
  if (!isObj(v) || Object.keys(v).some((k) => k !== "quotationId") || !whole(v.quotationId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "quotationId must be a record number" };
  return { ok: true, value: { quotationId: v.quotationId } };
}
