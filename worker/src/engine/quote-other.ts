// TWO OPTIONS ON ONE QUOTE (docs/decisions/quote-page.md). Pierre, 2026-12-26: "I like the send both options, that is mainly how I win jobs anyway". A quotation's own lines are option 1; the second option stands beside them in the document's terms ([OtherOption]), whole: its lines, the products they
// are, what was measured and its photos. The document's total is option 1's, so nothing that counts quotations counts a job twice. One approval makes or changes both. When the customer takes the second, accepting it makes it the quotation (a revision that is accepted in the same step), and the
// first stays in the history on the document it replaced.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { checkLines, quotationSummary, type QuoteLine } from "./quotations";
import { checkMade, type Made } from "./quote-reopen";
import { checkPhotos, planPhotos, type QuotePhoto } from "./quote-photos";
import { checkLineItems, planLineItems, type OrderLineItem } from "./stock";

export interface OtherOption { lines: QuoteLine[]; lineItems?: OrderLineItem[]; made?: Made[]; photos?: QuotePhoto[] }
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** [rate]: a number gives every line that VAT; "said" leaves the lines without one, as the quote's own lines are while it is still not said how the prices were meant; "own" reads each line's. */
export function checkOther(v: unknown, rate: number | "said" | "own"): Checked<OtherOption> {
  if (!isObj(v) || Object.keys(v).some((k) => !["lines", "lineItems", "made", "photos"].includes(k)) || !Array.isArray(v.lines)) return { ok: false, reason: "other is the second option: {lines, lineItems?, made?, photos?}" };
  if (rate !== "own" && v.lines.some((l) => isObj(l) && l.taxBp !== undefined)) return { ok: false, reason: "other: a line has no taxBp when pricesAre says how the prices were meant" };
  const l = checkLines(rate === "own" ? v.lines : v.lines.map((x) => (isObj(x) ? { ...x, taxBp: rate === "said" ? 0 : rate } : x))); if (!l.ok) return { ok: false, reason: `other: ${l.reason}` };
  const out: OtherOption = { lines: rate === "said" ? l.value.map(({ taxBp: _said, ...x }) => x as QuoteLine) : l.value };
  if (v.lineItems !== undefined) { const c = checkLineItems(v.lineItems, l.value.length); if (!c.ok) return { ok: false, reason: `other: ${c.reason}` }; out.lineItems = c.value; }
  if (v.made !== undefined) { const c = checkMade(v.made, l.value.length); if (!c.ok) return { ok: false, reason: `other: ${c.reason}` }; out.made = c.value; }
  if (v.photos !== undefined) { const c = checkPhotos(v.photos); if (!c.ok) return { ok: false, reason: `other: ${c.reason}` }; out.photos = c.value; }
  return { ok: true, value: out };
}
export async function planOther(env: Env, o: OtherOption | null | undefined): Promise<void> {
  if (!o) return;
  if (o.lineItems) await planLineItems(env, o.lineItems, o.lines);
  if (o.photos) await planPhotos(env, o.photos);
}

/** The second option and the photos a quotation carries in its terms. */
export async function offerOf(env: Env, id: number): Promise<{ other: OtherOption | null; photos: QuotePhoto[] }> {
  const d = await env.OFFICE_DB.prepare("SELECT terms_json FROM eng_document WHERE id = ? AND kind = 'quotation'").bind(id).first<{ terms_json: string }>();
  let t: Record<string, unknown> = {}; try { const v = JSON.parse(d?.terms_json ?? "{}"); if (isObj(v)) t = v; } catch { /* nothing kept */ }
  const o = t.other === undefined ? null : checkOther(t.other, "own"), p = t.photos === undefined ? null : checkPhotos(t.photos);
  return { other: o?.ok ? o.value : null, photos: p?.ok ? p.value : [] };
}

/** What to call an option: the first thing on it that is not on the other one ([beside]); with nothing beside it, the first thing that something goes with, or simply its first product. Up to the first comma. */
export function optionName(o: { lines: ReadonlyArray<{ description: string }>; made?: readonly Made[] }, beside?: { lines: ReadonlyArray<{ description: string }> } | null): string {
  const along = new Set((o.made ?? []).filter((m) => m.of !== undefined).map((m) => m.lineNo)), there = new Set((beside?.lines ?? []).map((l) => l.description));
  const own = beside ? o.lines.findIndex((l, i) => !along.has(i + 1) && !there.has(l.description)) + 1 : 0;
  const no = own || (o.made?.find((m) => m.of === undefined && o.made!.some((x) => x.of === m.lineNo))?.lineNo ?? o.made?.find((m) => m.of === undefined)?.lineNo ?? 1), full = (o.lines[no - 1] ?? o.lines[0]).description, short = full.split(",")[0].trim();
  return short.length < 3 ? full : short;
}

export interface Chosen { option: 1 | 2; at: string; actionId: number | null; shareId: string }
/** What the customer chose on the page behind their link, if they did. It is their word and not yet the business's: accepting it is a person's approval. */
export async function chosenOn(env: Env, id: number): Promise<Chosen | null> {
  const e = await env.OFFICE_DB.prepare("SELECT occurred_at, payload_json FROM eng_event WHERE type = 'quotation.chosen' AND json_extract(payload_json, '$.documentId') = ? ORDER BY id DESC LIMIT 1").bind(id).first<{ occurred_at: string; payload_json: string }>();
  if (!e) return null;
  try { const p = JSON.parse(e.payload_json) as { option?: unknown; actionId?: unknown; shareId?: unknown }; return p.option === 1 || p.option === 2 ? { option: p.option, at: e.occurred_at, actionId: typeof p.actionId === "number" ? p.actionId : null, shareId: String(p.shareId ?? "") } : null; } catch { return null; }
}

/** The second option of a quotation that is being accepted, or why it cannot be. */
export async function takenOption(env: Env, quotationId: number): Promise<OtherOption> {
  if (!(await quotationSummary(env, quotationId))) throw new EngineError("not_found", "There is no such quotation.");
  const { other } = await offerOf(env, quotationId);
  if (!other) throw new EngineError("invalid_state", "That quotation has only one option.");
  return other;
}
