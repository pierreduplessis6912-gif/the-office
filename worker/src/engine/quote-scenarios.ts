// Scenarios on a finished quote (docs/decisions/quote-cost.md, piece C3): "do the same but use X". A scenario keeps ONLY what was asked: the quote, which product is swapped for which (and in which unit), and the date whose supplier lists were used. Everything else is DERIVED when read, so the original quote is never touched and nothing is stored twice. A scenario is a working copy: recorded at once, attributed, never held (Pierre, 2026-12-20), and it changes nothing on the books.
// The swap: the quote's lines that name the swapped-out product and the companions of its system come off; the new product is built from ITS system (product-systems.ts) for the same quantity, costed at the preferred supplier's list (quote-cost.ts), and priced at the SAME MARGIN as the part it replaced. Every other line carries over unchanged.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { buildSystem, systemOf, type CompanionRule } from "./product-systems";
import { isIsoDay, quoteCost, type QuoteCostLine } from "./quote-cost";
import { allQuotations, quotationLineItems, quotationLines, type QuoteLine } from "./quotations";
import { allItemIds, itemProfile, planLineItems } from "./stock";
import { resolveUnit } from "./units";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const ceilDiv = (n: bigint, d: bigint): bigint => (n + d - 1n) / d;
export const MAX_LIVE_SCENARIOS = 2;   // the original plus two alternatives fit one screen

export interface ScenarioInput { quotationId: number; fromItemId: number; toItemId: number; unit?: string; name?: string }
export interface Scenario { id: number; quotationId: number; fromItemId: number; toItemId: number; unit: string | null; name: string; listsAsOf: string; by: string | null; marginPercent?: number | null }
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const rec = (v: unknown, label: string): string | null => (typeof v === "number" && Number.isSafeInteger(v) && v >= 1 ? null : `${label} must be a record number`);

export function checkScenarioInput(v: unknown): { ok: true; value: ScenarioInput } | { ok: false; reason: string } {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["quotationId", "fromItemId", "toItemId", "unit", "name"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of a scenario` };
  for (const k of ["quotationId", "fromItemId", "toItemId"]) { const e = rec(v[k], k); if (e) return { ok: false, reason: e }; }
  const out: ScenarioInput = { quotationId: v.quotationId as number, fromItemId: v.fromItemId as number, toItemId: v.toItemId as number };
  if (v.unit !== undefined) { if (typeof v.unit !== "string" || !v.unit.trim() || v.unit.length > 20) return { ok: false, reason: "unit must be a unit name of at most 20 characters" }; out.unit = v.unit.trim(); }
  if (v.name !== undefined) { if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 60) return { ok: false, reason: "name must be 1 to 60 characters" }; out.name = v.name.trim(); }
  return { ok: true, value: out };
}

const point = (e: { id: number; payload_json: string; actor_email?: string | null }): Scenario => {
  let p: Record<string, unknown> = {}; try { const j = JSON.parse(e.payload_json); if (isObj(j)) p = j; } catch { /* none */ }
  return { id: e.id, quotationId: Number(p.quotationId), fromItemId: Number(p.fromItemId), toItemId: Number(p.toItemId), unit: typeof p.unit === "string" ? p.unit : null, name: String(p.name ?? ""), listsAsOf: String(p.listsAsOf ?? ""), by: e.actor_email ?? null };
};
/** The scenarios of a quote that have not been dropped, oldest first. */
export async function liveScenarios(env: Env, quotationId: number): Promise<Scenario[]> {
  const added = await many<{ id: number; payload_json: string; actor_email: string | null }>(env, "SELECT id, payload_json, actor_email FROM eng_event WHERE type = 'scenario.added' AND json_extract(payload_json, '$.quotationId') = ? ORDER BY id", quotationId);
  if (!added.length) return [];
  const dropped = new Set((await many<{ s: number }>(env, "SELECT json_extract(payload_json, '$.scenarioId') AS s FROM eng_event WHERE type IN ('scenario.dropped', 'scenario.taken') AND json_extract(payload_json, '$.quotationId') = ?", quotationId)).map((r) => Number(r.s)));
  const set = new Map<number, number>();
  for (const m of await many<{ s: number; m: number }>(env, "SELECT json_extract(payload_json, '$.scenarioId') AS s, json_extract(payload_json, '$.marginPercent') AS m FROM eng_event WHERE type = 'scenario.margin_set' AND json_extract(payload_json, '$.quotationId') = ? ORDER BY id", quotationId)) set.set(Number(m.s), Number(m.m));   // the latest wins
  return added.filter((e) => !dropped.has(e.id)).map((e) => ({ ...point(e), marginPercent: set.has(e.id) ? (set.get(e.id) as number) : null }));
}

export interface MarginInput { scenarioId: number; marginPercent: number }
/** A margin is the part of the price kept: from 0 up to (not including) 100, in tenths of a percent. */
export const marginOk = (m: unknown): m is number => typeof m === "number" && Number.isFinite(m) && m >= 0 && m < 100 && Math.abs(m * 10 - Math.round(m * 10)) < 1e-9;
export function checkMarginInput(v: unknown): { ok: true; value: MarginInput } | { ok: false; reason: string } {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["scenarioId", "marginPercent"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  const e = rec(v.scenarioId, "scenarioId"); if (e) return { ok: false, reason: e };
  if (!marginOk(v.marginPercent)) return { ok: false, reason: "marginPercent must be from 0 up to (not including) 100, in tenths of a percent" };
  return { ok: true, value: { scenarioId: v.scenarioId as number, marginPercent: v.marginPercent } };
}
/** Checked against the real records: the option is still live (not dropped, not taken). */
export async function planMargin(env: Env, input: MarginInput): Promise<{ quotationId: number }> {
  const sc = await scenarioById(env, input.scenarioId);
  if (!sc || !(await liveScenarios(env, sc.quotationId)).some((x) => x.id === input.scenarioId)) throw new EngineError("not_found", "There is no such option.");
  return { quotationId: sc.quotationId };
}
export async function scenarioById(env: Env, id: number): Promise<Scenario | null> {
  const e = (await many<{ id: number; payload_json: string; actor_email: string | null }>(env, "SELECT id, payload_json, actor_email FROM eng_event WHERE type = 'scenario.added' AND id = ?", id))[0];
  if (!e) return null;
  const m = (await many<{ m: number }>(env, "SELECT json_extract(payload_json, '$.marginPercent') AS m FROM eng_event WHERE type = 'scenario.margin_set' AND json_extract(payload_json, '$.scenarioId') = ? ORDER BY id DESC LIMIT 1", id))[0];
  return { ...point(e), marginPercent: m ? Number(m.m) : null };
}

/** Checked against the real records: the quote is open or accepted and has a line for the swapped-out product; the new product is a different, active item measured the same way; room for another option; not already asked. */
export async function planScenario(env: Env, input: ScenarioInput): Promise<{ name: string }> {
  const q = (await allQuotations(env)).find((x) => x.id === input.quotationId);
  if (!q) throw new EngineError("not_found", "There is no such quotation.");
  if (q.status === "superseded") throw new EngineError("invalid_state", "That quotation has been replaced by a later revision: make the scenario on the current one.");
  const onQuote = (await quotationLineItems(env, input.quotationId)).some((x) => x.itemId === input.fromItemId);
  if (!onQuote) throw new EngineError("invalid_input", "The quotation has no line for the product to swap out.");
  if (input.toItemId === input.fromItemId) throw new EngineError("invalid_input", "Swap the product for a different one.");
  const from = await itemProfile(env, input.fromItemId), to = await itemProfile(env, input.toItemId);
  if (!from) throw new EngineError("not_found", "There is no such product to swap out.");
  if (!to) throw new EngineError("not_found", "There is no such product to swap in.");
  if (!to.active) throw new EngineError("invalid_state", `${to.name} is not active.`);
  if (from.unit.trim().toLowerCase() !== to.unit.trim().toLowerCase()) throw new EngineError("invalid_input", `${from.name} is measured in ${from.unit} and ${to.name} in ${to.unit}: they cannot be swapped like for like.`);
  if (input.unit !== undefined && resolveUnit(to, input.unit) === null) throw new EngineError("invalid_input", `${to.name} has no unit called ${input.unit}.`);
  const live = await liveScenarios(env, input.quotationId);
  if (live.length >= MAX_LIVE_SCENARIOS) throw new EngineError("invalid_state", `A quotation has at most ${MAX_LIVE_SCENARIOS} options besides the original: drop one first.`);
  if (live.some((s) => s.fromItemId === input.fromItemId && s.toItemId === input.toItemId && (s.unit ?? null) === (input.unit ?? null))) throw new EngineError("invalid_state", "That option is already there.");
  return { name: input.name ?? to.name };
}

export interface OptionLine { taxBp?: number; source: "original" | "carried" | "new"; role?: "main" | "companion"; lineNo?: number; description: string; itemId: number | null; quantityMilli: number; unit: string | null; unitPriceMinor: number | null; netMinor: number | null; costMinor: number | null; why?: string; reason?: string }
/** Why a line of the quote as written is on it, in plain words (the orb reads this back; it is the engine's statement, not a model's). */
const originalReason = (l: QuoteCostLine): string => l.itemId === null ? "On the quote as written. It names no stock item, so it is not costed, and a swap cannot tell what it belongs with." : l.costed ? `On the quote as written; costed at ${l.supplierName ?? "the preferred supplier"}'s list.` : `On the quote as written; ${l.why ?? "it has no listed cost"}.`;
/** A companion rule in words: how much of it a job needs. */
const ruleWords = (r: CompanionRule | undefined, unit: string, main: string): string => !r ? "it is part of that system" : r.kind === "coverage" ? `one ${unit} covers ${r.coverageMilli / 1000} of ${main}` : r.kind === "per_main" ? `${r.perMainMilli / 1000} ${unit} for each unit of ${main}` : `${r.quantityMilli / 1000} ${unit} for the job`;
const lineOf = (l: QuoteCostLine, source: "original" | "carried", taxBp?: number, reason?: string): OptionLine => ({ ...(taxBp !== undefined ? { taxBp } : {}), source, ...((reason ?? (source === "original" ? originalReason(l) : undefined)) ? { reason: reason ?? originalReason(l) } : {}), lineNo: l.lineNo, description: l.description, itemId: l.itemId, quantityMilli: l.quantityMilli, unit: l.unit, unitPriceMinor: l.unitPriceMinor, netMinor: l.netMinor, costMinor: l.costed ? (l.costMinor ?? null) : null, ...(l.costed ? {} : l.why ? { why: l.why } : {}) });
function totalsOf(lines: OptionLine[]) {
  const priced = lines.filter((l) => l.netMinor !== null), costed = priced.filter((l) => l.costMinor !== null);
  const net = priced.reduce((a, l) => a + (l.netMinor ?? 0), 0), cNet = costed.reduce((a, l) => a + (l.netMinor ?? 0), 0), cost = costed.reduce((a, l) => a + (l.costMinor ?? 0), 0);
  return { netMinor: net, costedNetMinor: cNet, costMinor: cost, profitMinor: cNet - cost, marginPercent: cNet > 0 ? Math.round(((cNet - cost) * 1000) / cNet) / 10 : null, lines: lines.length, unpricedLines: lines.length - priced.length, uncostedLines: priced.length - costed.length };
}
type Totals = ReturnType<typeof totalsOf>;

async function deriveOption(env: Env, quotationId: number, sc: Scenario, preview?: number) {
  const base = await quoteCost(env, { quotationId, asOf: sc.listsAsOf });
  const qlines = await quotationLines(env, quotationId);
  const baseLines = base.lines.map((l) => lineOf(l, "original", qlines[l.lineNo - 1]?.taxBp)), baseTotals = totalsOf(baseLines);
  const from = await itemProfile(env, sc.fromItemId), to = await itemProfile(env, sc.toItemId);
  if (!from || !to) return { scenario: sc, unavailable: "a product in this option no longer exists", baseTotals };
  const fromSys = await systemOf(env, sc.fromItemId);
  const swapOut = new Set<number>([sc.fromItemId, ...(fromSys?.companions.map((c) => c.itemId) ?? [])]);
  const removed = base.lines.filter((l) => l.itemId !== null && swapOut.has(l.itemId)), kept = base.lines.filter((l) => !(l.itemId !== null && swapOut.has(l.itemId)));
  // the quantity to cover: the swapped-out product's lines, in its own unit
  const mains = base.lines.filter((l) => l.itemId === sc.fromItemId);
  let stockMilli = 0n;
  for (const m of mains) { const u = m.unit === null ? "stock" : resolveUnit(from, m.unit); stockMilli += u === "stock" || u === null ? BigInt(m.quantityMilli) : ceilDiv(BigInt(m.quantityMilli) * BigInt(u.factorMicro), 1_000_000n); }
  const taxBp = qlines[(mains[0]?.lineNo ?? 1) - 1]?.taxBp ?? 0;
  // the margin carried: what the replaced, costed lines kept
  const cr = removed.filter((l) => l.costed), crNet = cr.reduce((a, l) => a + l.netMinor, 0), crCost = cr.reduce((a, l) => a + (l.costMinor ?? 0), 0);
  let marginPercent: number | null = null, marginNote: string | null = null;
  if (cr.length === 0 || crNet <= 0) marginNote = "The part being replaced had no listed cost, so there is no margin to carry: the new lines are not priced.";
  else { const bp = Math.round(((crNet - crCost) * 10000) / crNet); if (bp >= 10000) marginNote = "The part being replaced had no cost, so there is no margin to carry: the new lines are not priced."; else if (bp < 0) { marginPercent = 0; marginNote = "The part being replaced was priced below its cost: the new lines are priced at cost."; } else marginPercent = bp / 100; }
  const carriedMargin = marginPercent;
  const chosen = preview !== undefined ? preview : (sc.marginPercent ?? null);   // the dial (or a spoken margin) beats the carried one; a preview is not recorded
  if (chosen !== null) { marginPercent = chosen; marginNote = null; }
  const u = sc.unit === null ? "stock" : resolveUnit(to, sc.unit);
  const qty = u === "stock" || u === null ? Number(stockMilli) : Number(ceilDiv(stockMilli * 1_000_000n, BigInt(u.factorMicro)));
  const built = await buildSystem(env, { itemId: sc.toItemId, quantityMilli: Math.max(qty, 1), ...(sc.unit !== null ? { unit: sc.unit } : {}), ...(marginPercent !== null ? { marginPercent } : {}), asOf: sc.listsAsOf });
  const fresh: OptionLine[] = built.lines.map((l) => ({ taxBp, source: "new", role: l.role, reason: l.role === "main" ? `The product swapped in for ${from.name}${l.why ? `: ${l.why}` : ""}.` : `${to.name}'s system calls for it (${ruleWords(l.rule, l.unit, to.name)}).`, description: l.itemName, itemId: l.itemId, quantityMilli: l.quantityMilli, unit: l.unit, unitPriceMinor: l.wanted?.unitPriceMinor ?? null, netMinor: l.wanted?.netMinor ?? null, costMinor: l.costed ? (l.costMinor ?? null) : null, ...(l.costed ? (l.wanted ? {} : {}) : l.costWhy ? { why: l.costWhy } : {}) }));
  const carriedReason = (l: QuoteCostLine): string => l.itemId === null ? `Carried over unchanged. It names no stock item, so the swap cannot tell whether it belongs with ${from.name}; it stays as quoted.` : `Carried over unchanged: it is not part of ${from.name}'s system, so the swap leaves it alone.`;
  const lines = [...kept.map((l) => lineOf(l, "carried", qlines[l.lineNo - 1]?.taxBp, carriedReason(l))), ...fresh], totals = totalsOf(lines);
  const swapped = removed.length;
  const compOf = new Map((fromSys?.companions ?? []).map((c) => [c.itemId, c]));
  const removedWhy = removed.map((l) => ({ description: l.description, itemId: l.itemId, reason: l.itemId === sc.fromItemId ? `Swapped out for ${to.name}.` : `A companion of ${from.name}'s system (${ruleWords(compOf.get(l.itemId as number)?.rule, compOf.get(l.itemId as number)?.unit ?? "unit", from.name)}), so it comes off with it.` }));
  const story = `${from.name} was swapped for ${to.name}${sc.by ? ` by ${sc.by}` : ""} on ${sc.listsAsOf}, priced from the supplier lists in force that day; ${chosen !== null ? `priced at the margin chosen, ${marginPercent}%.` : marginPercent !== null ? `priced at ${marginPercent}%, the margin the part it replaced kept.` : "it is not priced: there was no margin to carry."}`;
  return {
    scenario: sc, lines, totals, baseTotals, taxBp, marginPercent, carriedMarginPercent: carriedMargin, marginChosen: chosen !== null, ...(marginNote ? { marginNote } : {}), systemRecorded: built.systemRecorded, removedLines: swapped, removed: removedWhy, story,
    vsOriginal: { netMinor: totals.netMinor - baseTotals.netMinor, netPercent: baseTotals.netMinor > 0 ? Math.round(((totals.netMinor - baseTotals.netMinor) * 1000) / baseTotals.netMinor) / 10 : null, profitMinor: totals.profitMinor - baseTotals.profitMinor, costMinor: totals.costMinor - baseTotals.costMinor },
    ...(built.systemRecorded ? {} : { note: `No system is recorded for ${to.name}: only the product itself is listed, and nothing is assumed about what goes with it.` }),
  };
}

/** The quote repriced (what-if, nothing recorded): each line with a listed cost is priced to keep the margin; every other line stays as it is. The original is costed at the lists in force today. */
async function deriveReprice(env: Env, quotationId: number, marginPercent: number, asOf: string) {
  const base = await quoteCost(env, { quotationId, asOf }), wanted = await quoteCost(env, { quotationId, asOf, marginPercent });
  const qlines = await quotationLines(env, quotationId);
  const baseLines = base.lines.map((l) => lineOf(l, "original", qlines[l.lineNo - 1]?.taxBp)), baseTotals = totalsOf(baseLines);
  const lines: OptionLine[] = wanted.lines.map((l) => { const o = lineOf(l, "original", qlines[l.lineNo - 1]?.taxBp); return l.wanted ? { ...o, unitPriceMinor: l.wanted.unitPriceMinor, netMinor: l.wanted.netMinor } : o; });
  const totals = totalsOf(lines), repricedLines = wanted.lines.filter((l) => l.wanted).length;
  return {
    marginPercent, lines, totals, repricedLines, leftAsIs: lines.length - repricedLines,
    vsOriginal: { netMinor: totals.netMinor - baseTotals.netMinor, netPercent: baseTotals.netMinor > 0 ? Math.round(((totals.netMinor - baseTotals.netMinor) * 1000) / baseTotals.netMinor) / 10 : null, profitMinor: totals.profitMinor - baseTotals.profitMinor },
    ...(repricedLines === 0 ? { note: "No line on this quote has a listed cost, so there is nothing to price at a margin." } : { note: "Only lines with a listed cost are repriced; the rest stay as they are." }),
  };
}

/** What applying a margin to the quote means: the lines of the revision it would make (the quote's own lines, repriced), with their stock links kept. Refused when no line can be priced. */
export async function repriceRevision(env: Env, quotationId: number, marginPercent: number): Promise<{ quotationId: number; lines: Array<{ description: string; quantityMilli: number; unit: string | null; unitPriceMinor: number; taxBp: number }>; lineItems: Array<{ lineNo: number; itemId: number }> }> {
  if (!marginOk(marginPercent)) throw new EngineError("invalid_input", "marginPercent must be from 0 up to (not including) 100, in tenths of a percent.");
  const d = await deriveReprice(env, quotationId, marginPercent, new Date().toISOString().slice(0, 10));
  if (d.repricedLines === 0) throw new EngineError("invalid_state", "No line on this quote has a listed cost, so there is nothing to price at that margin.");
  return {
    quotationId,
    lines: d.lines.map((l) => ({ description: l.description, quantityMilli: l.quantityMilli, unit: l.unit, unitPriceMinor: l.unitPriceMinor as number, taxBp: l.taxBp as number })),
    lineItems: (await quotationLineItems(env, quotationId)).map((x) => ({ lineNo: x.lineNo, itemId: x.itemId })),
  };
}

const WORD = (t: string): string[] => t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
const STEM = (w: string): string => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);

/** The lines of a quote that name no stock item, each with the items its words point at (at most three, best first). The engine never links one by itself: it only says which it thinks, and a person confirms. */
export async function unlinkedLines(env: Env, quotationId: number): Promise<Array<{ lineNo: number; description: string; unit: string | null; candidates: Array<{ itemId: number; name: string; sku: string }> }>> {
  const lines = await quotationLines(env, quotationId), named = new Set((await quotationLineItems(env, quotationId)).map((x) => x.lineNo));
  const items = (await Promise.all((await allItemIds(env)).map((id) => itemProfile(env, id)))).filter((p): p is NonNullable<typeof p> => p !== null && p.active);
  return lines.flatMap((l, i) => {
    if (named.has(i + 1)) return [];
    const words = new Set(WORD(l.description).map(STEM));
    const scored = items.map((p) => ({ p, hits: WORD(`${p.name} ${p.sku}`).map(STEM).filter((w) => words.has(w)).length }))
      .filter((x) => x.hits > 0 && (l.unit === null || resolveUnit(x.p, l.unit) !== null))
      .sort((a, b) => b.hits - a.hits || a.p.id - b.p.id).slice(0, 3);
    return [{ lineNo: i + 1, description: l.description, unit: l.unit, candidates: scored.map((x) => ({ itemId: x.p.id, name: x.p.name, sku: x.p.sku })) }];
  });
}

/** What linking lines means: the quote's own lines, unchanged, with the new links added to the ones it already has. Each link must name a line that has none and an active item whose units fit the line. */
export async function linkRevision(env: Env, quotationId: number, links: Array<{ lineNo: number; itemId: number }>): Promise<{ quotationId: number; lines: QuoteLine[]; lineItems: Array<{ lineNo: number; itemId: number }> }> {
  if (!Array.isArray(links) || links.length === 0) throw new EngineError("invalid_input", "Say which line is which product.");
  const lines = await quotationLines(env, quotationId), have = await quotationLineItems(env, quotationId);
  if (lines.length === 0) throw new EngineError("not_found", "There is no such quotation.");
  for (const k of links) {
    if (!Number.isSafeInteger(k.lineNo) || k.lineNo < 1 || k.lineNo > lines.length) throw new EngineError("invalid_input", `This quote has ${lines.length} line(s); there is no line ${k.lineNo}.`);
    if (have.some((x) => x.lineNo === k.lineNo)) throw new EngineError("invalid_state", `Line ${k.lineNo} (${lines[k.lineNo - 1]!.description}) already names a product.`);
  }
  if (new Set(links.map((k) => k.lineNo)).size !== links.length) throw new EngineError("invalid_input", "The same line is named twice.");
  await planLineItems(env, links, lines);
  return { quotationId, lines, lineItems: [...have, ...links.map((k) => ({ lineNo: k.lineNo, itemId: k.itemId }))].sort((a, b) => a.lineNo - b.lineNo) };
}

export interface CompareInput { quotationId: number; asOf?: string; preview?: MarginInput; reprice?: { marginPercent: number } }
export function checkCompareInput(v: unknown): { ok: true; value: CompareInput } | { ok: false; reason: string } {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const stray = Object.keys(v).find((k) => !["quotationId", "asOf", "preview", "reprice"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
  const e = rec(v.quotationId, "quotationId"); if (e) return { ok: false, reason: e };
  let preview: MarginInput | undefined;
  if (v.preview !== undefined) { const p = checkMarginInput(v.preview); if (!p.ok) return { ok: false, reason: `preview: ${p.reason}` }; preview = p.value; }
  let reprice: { marginPercent: number } | undefined;
  if (v.reprice !== undefined) { const r = v.reprice; if (!isObj(r) || Object.keys(r).some((k) => k !== "marginPercent") || !marginOk(r.marginPercent)) return { ok: false, reason: "reprice must be {marginPercent}, from 0 up to (not including) 100, in tenths of a percent" }; reprice = { marginPercent: r.marginPercent }; }
  if (v.asOf !== undefined && !isIsoDay(v.asOf)) return { ok: false, reason: "asOf must be a real date (YYYY-MM-DD)" };
  return { ok: true, value: { quotationId: v.quotationId as number, ...(v.asOf !== undefined ? { asOf: v.asOf as string } : {}), ...(preview ? { preview } : {}), ...(reprice ? { reprice } : {}) } };
}

/** The side-by-side: the original quote and each live scenario (at most three options), each with its lines, totals and its difference from the original. */
export async function compareQuote(env: Env, input: CompareInput) {
  const q = (await allQuotations(env)).find((x) => x.id === input.quotationId);
  if (!q) throw new EngineError("not_found", "There is no such quotation.");
  const orig = await quoteCost(env, { quotationId: input.quotationId, asOf: input.asOf ?? new Date().toISOString().slice(0, 10) });   // the original is costed at the lists in force today, as an option is at the day it was made
  const oq = await quotationLines(env, input.quotationId), origLines = orig.lines.map((l) => lineOf(l, "original", oq[l.lineNo - 1]?.taxBp));
  const options: unknown[] = [{ id: 0, scenarioId: null, label: "Original", lines: origLines, totals: totalsOf(origLines) }];
  for (const sc of await liveScenarios(env, input.quotationId)) {
    const d = await deriveOption(env, input.quotationId, sc, input.preview && input.preview.scenarioId === sc.id ? input.preview.marginPercent : undefined);
    if ("unavailable" in d) { options.push({ id: options.length, scenarioId: sc.id, label: sc.name, unavailable: d.unavailable }); continue; }
    const { scenario, baseTotals: _b, ...rest } = d;
    const usual = (await itemProfile(env, sc.toItemId))?.card.usualMarginPercent ?? null;   // what the owner normally makes on the product swapped in: a second marker on the dial, never applied
    options.push({ id: options.length, scenarioId: sc.id, label: sc.name, usualMarginPercent: usual, swap: { fromItemId: sc.fromItemId, toItemId: sc.toItemId, unit: sc.unit }, listsAsOf: sc.listsAsOf, by: scenario.by, ...rest });
  }
  const repriced = input.reprice ? await deriveReprice(env, input.quotationId, input.reprice.marginPercent, input.asOf ?? new Date().toISOString().slice(0, 10)) : undefined;
  return { measure: "quote_compare", quotationId: input.quotationId, options, unlinked: await unlinkedLines(env, input.quotationId), ...(repriced ? { repriced } : {}), note: "Costs and margins cover the lines that have a listed cost; lines with none (labour, for one) are the same in every option unless the swap changes them." };
}
export type { Totals };

/** What taking an option means: the lines of the revision it would make of the quote, exactly as the option shows them. Refused when the option cannot be priced in full. */
export async function optionRevision(env: Env, scenarioId: number): Promise<{ quotationId: number; lines: Array<{ description: string; quantityMilli: number; unit: string | null; unitPriceMinor: number; taxBp: number }>; lineItems: Array<{ lineNo: number; itemId: number }> }> {
  const sc = await scenarioById(env, scenarioId);
  if (!sc || !(await liveScenarios(env, sc.quotationId)).some((x) => x.id === scenarioId)) throw new EngineError("not_found", "There is no such option.");
  const d = await deriveOption(env, sc.quotationId, sc);
  if ("unavailable" in d) throw new EngineError("invalid_state", `This option cannot be taken: ${d.unavailable}.`);
  const unpriced = d.lines.filter((l) => l.unitPriceMinor === null || l.netMinor === null || l.taxBp === undefined);
  if (unpriced.length) throw new EngineError("invalid_state", `${unpriced.length} line${unpriced.length === 1 ? "" : "s"} in this option ${unpriced.length === 1 ? "has" : "have"} no price (${unpriced.map((l) => l.description).join(", ")}), so it cannot be taken as a quotation yet.`);
  return {
    quotationId: sc.quotationId,
    lines: d.lines.map((l) => ({ description: l.description, quantityMilli: l.quantityMilli, unit: l.unit, unitPriceMinor: l.unitPriceMinor as number, taxBp: l.taxBp as number })),
    lineItems: d.lines.flatMap((l, i) => (l.itemId === null ? [] : [{ lineNo: i + 1, itemId: l.itemId }])),
  };
}
