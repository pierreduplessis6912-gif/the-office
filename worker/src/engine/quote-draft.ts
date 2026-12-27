// A QUOTE WHILE IT IS BEING MADE (docs/decisions/quote-page.md): what is on it so far, worked out by the engine each time something is touched: how much of each product must be bought (wastage, whole boxes), what goes with it (product-systems.ts), the
// supplier's listed cost (quote-cost.ts), the price a margin gives, and the totals. READ ONLY and nothing is kept: the page holds what the person chose, and the quote itself is the ordinary held quotation.create. Cost and margin only for a member who may see
// what stock is worth; the price of each line is where it says it came from (typed, a margin, the price list), and a line nobody priced has no price.
import type { Env } from "../types";
import { businessProfile } from "./business";
import { EngineError } from "./errors";
import { lineNetMinor } from "./money";
import { allProfiles } from "./parties";
import { companionMilli, systemOf } from "./product-systems";
import { costOfLine, isIsoDay, wantedFor, type NoCostReason } from "./quote-cost";
import { depositOf, isDepositPercent } from "./deposit";
import { usualDeposit } from "./won";
import { checkPricesAre, quoteLines, quoteTotals, type PricesAre } from "./spoken-quote";
import { samplePhotos } from "./quote-photos";
import { itemProfile, priceHistory, priceInForce, type ItemProfile } from "./stock";
import { priceInUnit, resolveUnit, unitsOf } from "./units";

const MAX_LINES = 60, MAX_MILLI = 1_000_000_000, MAX_CENTS = 1_000_000_000, WHEEL_MAX = 60;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const isPercent = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 100 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
const ceilDiv = (n: bigint, d: bigint): bigint => (n + d - 1n) / d;

/** How a line gets its price: said outright, or by the margin to keep. Neither: the price list, then what is usually made on the product. */
interface Priced { marginPercent?: number; unitPriceMinor?: number }
export interface DraftCompanion extends Priced { itemId: number; off?: boolean; quantityMilli?: number }
export interface DraftLine extends Priced { key: string; itemId?: number; description?: string; unit?: string; quantityMilli: number; wholePacks?: boolean; /** The amount stands as it is: no wastage, no whole packs, nothing brought along (a line opened again as it was quoted). */ exact?: boolean; companions?: DraftCompanion[] }
export interface DraftInput { lines: DraftLine[]; marginPercent?: number; pricesAre?: PricesAre; asOf?: string; wheel?: string; /** The deposit to ask for: a percentage, or 0 for none. Left out, what the business asked for on its last quote. */ depositPercent?: number }
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

function readPriced(o: Record<string, unknown>, at: string): Checked<Priced> {
  if (o.marginPercent !== undefined && o.unitPriceMinor !== undefined) return { ok: false, reason: `${at}: say a price or a margin, not both` };
  if (o.marginPercent !== undefined) return isPercent(o.marginPercent) ? { ok: true, value: { marginPercent: o.marginPercent } } : { ok: false, reason: `${at}: marginPercent must be a percent from 0 up to (not including) 100, with at most 2 decimals` };
  if (o.unitPriceMinor !== undefined) return whole(o.unitPriceMinor, 0, MAX_CENTS) ? { ok: true, value: { unitPriceMinor: o.unitPriceMinor } } : { ok: false, reason: `${at}: unitPriceMinor must be a whole number of cents` };
  return { ok: true, value: {} };
}
export function checkDraftInput(v: unknown): Checked<DraftInput> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = Object.keys(v).find((k) => !["lines", "marginPercent", "pricesAre", "asOf", "wheel", "depositPercent"].includes(k)); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!Array.isArray(v.lines) || v.lines.length > MAX_LINES) return { ok: false, reason: `lines must be a list of at most ${MAX_LINES}` };
  const out: DraftInput = { lines: [] }, keys = new Set<string>();
  if (v.marginPercent !== undefined) { if (!isPercent(v.marginPercent)) return { ok: false, reason: "marginPercent must be a percent from 0 up to (not including) 100, with at most 2 decimals" }; out.marginPercent = v.marginPercent; }
  if (v.pricesAre !== undefined) { if (!checkPricesAre(v.pricesAre)) return { ok: false, reason: "pricesAre must be plus_vat, incl_vat, no_vat or empty" }; out.pricesAre = v.pricesAre; }
  if (v.depositPercent !== undefined) { if (!isDepositPercent(v.depositPercent)) return { ok: false, reason: "depositPercent must be a whole percentage from 1 to 99, or 0 for no deposit" }; out.depositPercent = v.depositPercent; }
  if (v.asOf !== undefined) { if (!isIsoDay(v.asOf)) return { ok: false, reason: "asOf must be a real date (YYYY-MM-DD)" }; out.asOf = v.asOf; }
  if (v.wheel !== undefined) { if (typeof v.wheel !== "string" || v.wheel.length > 40) return { ok: false, reason: "wheel must be all, or the key of a line" }; out.wheel = v.wheel; }
  for (const [i, l] of v.lines.entries()) {
    const at = `lines[${i}]`;
    if (!isObj(l)) return { ok: false, reason: `${at} must be an object` };
    const x = Object.keys(l).find((k) => !["key", "itemId", "description", "unit", "quantityMilli", "wholePacks", "marginPercent", "unitPriceMinor", "companions", "exact"].includes(k)); if (x) return { ok: false, reason: `${at}: ${x} is not a field of a line` };
    if (typeof l.key !== "string" || !/^[a-z0-9]{1,20}$/i.test(l.key) || keys.has(l.key)) return { ok: false, reason: `${at}: key must be a short name of its own` }; keys.add(l.key);
    if (!whole(l.quantityMilli, 1, MAX_MILLI)) return { ok: false, reason: `${at}: quantityMilli must be a whole number of thousandths, 1 or more` };
    const p = readPriced(l, at); if (!p.ok) return p;
    const line: DraftLine = { key: l.key, quantityMilli: l.quantityMilli, ...p.value };
    if (l.unit !== undefined && l.unit !== null) { if (typeof l.unit !== "string" || l.unit.trim().length > 20) return { ok: false, reason: `${at}: unit must be at most 20 characters` }; if (l.unit.trim()) line.unit = l.unit.trim(); }
    if (l.itemId !== undefined) { if (!whole(l.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: `${at}: itemId must be a record number` }; line.itemId = l.itemId; }
    else {
      if (typeof l.description !== "string" || !l.description.trim() || l.description.trim().length > 200) return { ok: false, reason: `${at}: a line with no product needs its words` };
      line.description = l.description.trim();
      if (line.marginPercent !== undefined) return { ok: false, reason: `${at}: a line with no product has no cost, so it takes a price and not a margin` };
      if (l.companions !== undefined || l.wholePacks !== undefined || l.exact !== undefined) return { ok: false, reason: `${at}: only a product has packs and things that go with it` };
    }
    if (l.wholePacks !== undefined) { if (typeof l.wholePacks !== "boolean") return { ok: false, reason: `${at}: wholePacks must be true or false` }; line.wholePacks = l.wholePacks; }
    if (l.exact !== undefined) { if (l.exact !== true || l.companions !== undefined || l.wholePacks !== undefined) return { ok: false, reason: `${at}: exact is true or left out, and stands alone` }; line.exact = true; }
    if (l.companions !== undefined) {
      if (!Array.isArray(l.companions) || l.companions.length > 12) return { ok: false, reason: `${at}: companions must be a list of at most 12` };
      line.companions = [];
      for (const c of l.companions as unknown[]) {
        if (!isObj(c) || Object.keys(c).some((k) => !["itemId", "off", "quantityMilli", "marginPercent", "unitPriceMinor"].includes(k)) || !whole(c.itemId, 1, Number.MAX_SAFE_INTEGER) || line.companions.some((y) => y.itemId === c.itemId)) return { ok: false, reason: `${at}: a companion is {itemId, off?, quantityMilli?, marginPercent? or unitPriceMinor?}, once each` };
        if (c.off !== undefined && typeof c.off !== "boolean") return { ok: false, reason: `${at}: off must be true or false` };
        if (c.quantityMilli !== undefined && !whole(c.quantityMilli, 1, MAX_MILLI)) return { ok: false, reason: `${at}: a companion's quantityMilli must be a whole number of thousandths, 1 or more` };
        const cp = readPriced(c, at); if (!cp.ok) return cp;
        line.companions.push({ itemId: c.itemId, ...(c.off === true ? { off: true } : {}), ...(c.quantityMilli !== undefined ? { quantityMilli: c.quantityMilli } : {}), ...cp.value });
      }
    }
    out.lines.push(line);
  }
  return { ok: true, value: out };
}

const WHY: Record<NoCostReason, string> = { no_item: "no cost known", item_missing: "the product no longer exists", unit_unknown: "no cost in this unit", no_preferred_supplier: "more than one supplier lists it and none is preferred", no_listed_cost: "its supplier has no listed cost for it" };
export type PriceFrom = "typed" | "margin" | "list" | "usual" | "none";
export interface DraftRow {
  key: string; of?: string; itemId: number | null; description: string; unit: string | null; askedMilli: number; quantityMilli: number; unitPriceMinor: number | null; netMinor: number; priceFrom: PriceFrom;
  packs?: { unit: string; count: number; whole: boolean }; wastagePercent?: number; /** The product's own sample photo. */ photoId?: number;
  costed?: boolean; costWhy?: string; supplierName?: string | null; costEachMinor?: number; costMinor?: number; profitMinor?: number; marginPercent?: number | null; usualMarginPercent?: number;
}
const marginOf = (net: number, cost: number): number | null => (net > 0 ? Math.round(((net - cost) * 1000) / net) / 10 : null);

/** What it is sold in whole: a box, a pack or a carton. A roll or a sheet may be cut, so it only counts when the person says so. */
const packOf = (item: ItemProfile) => { const p = item.card.units.filter((u) => u.factorMicro > 1_000_000); return p.find((u) => /\b(box|boxes|pack|packs|carton|case)\b/i.test(u.name)) ?? p[0] ?? null; };
const soldWhole = (name: string) => /\b(box|boxes|pack|packs|carton|case)\b/i.test(name);

/** The price in the price list for one [unit] of an item, or null. */
async function listPrice(env: Env, item: ItemProfile, unit: string | null, asOf?: string): Promise<number | null> {
  const p = priceInForce(await priceHistory(env, item.id), asOf); if (!p || p.unitPriceMinor <= 0) return null;
  const u = unit === null ? "stock" : resolveUnit(item, unit); if (u === null) return null;
  return u === "stock" ? p.unitPriceMinor : priceInUnit(p.unitPriceMinor, u.factorMicro).priceMinor;
}

/** The deposit on the last quotation that said anything about one, none included; null while nobody ever did: a term nobody chose is never put on a quote. */
export async function lastAsked(env: Env): Promise<number | null> {
  const d = await env.OFFICE_DB.prepare("SELECT json_extract(terms_json, '$.depositPercent') AS p FROM eng_document WHERE kind = 'quotation' AND json_extract(terms_json, '$.depositPercent') IS NOT NULL ORDER BY id DESC LIMIT 1").first<{ p: unknown }>();
  return d && isDepositPercent(d.p) ? d.p : null;
}

export async function quoteDraft(env: Env, input: DraftInput, seeCost: boolean) {
  if (!seeCost && (input.wheel !== undefined || input.marginPercent !== undefined || input.lines.some((l) => l.marginPercent !== undefined || l.companions?.some((c) => c.marginPercent !== undefined)))) throw new EngineError("invalid_state", "A margin needs permission to see what products cost.");
  const cache: Parameters<typeof costOfLine>[4] = new Map(), rows: DraftRow[] = [], perUnit = new Map<string, bigint>(), follows = new Set<string>();   // [follows]: what goes with a product at whatever margin the product itself is at
  const add = async (base: Pick<DraftRow, "key" | "of" | "description" | "unit" | "askedMilli" | "quantityMilli" | "packs" | "wastagePercent">, item: ItemProfile, chosen: Priced, fallback?: number | null): Promise<DraftRow> => {
    const c = await costOfLine(env, item.id, base.unit, base.quantityMilli, cache, input.asOf), usual = item.card.usualMarginPercent;
    let price: number | null = null, from: PriceFrom = "none";
    const at = (m: number) => (c.ok ? wantedFor(c.perLineUnitMilli, base.quantityMilli, m).unitPriceMinor : null);
    if (chosen.unitPriceMinor !== undefined) { if (chosen.unitPriceMinor > 0) { price = chosen.unitPriceMinor; from = "typed"; } }
    else if (chosen.marginPercent !== undefined && c.ok) { price = at(chosen.marginPercent); from = "margin"; }
    else {
      price = await listPrice(env, item, base.unit, input.asOf); if (price !== null) from = "list";
      else if (usual !== null && usual !== undefined && c.ok) { price = at(usual); from = "usual"; }
      else { const m = input.marginPercent ?? fallback ?? undefined; if (m !== undefined && c.ok && m >= 0) { price = at(m); from = "margin"; } }
    }
    const net = price === null ? 0 : lineNetMinor(base.quantityMilli, price);
    const row: DraftRow = { ...base, itemId: item.id, unitPriceMinor: price, netMinor: net, priceFrom: from };
    if (seeCost) {
      row.costed = c.ok; if (usual !== null && usual !== undefined) row.usualMarginPercent = usual;
      if (c.ok) { row.supplierName = c.supplierName; row.costMinor = c.costMinor; row.costEachMinor = wantedFor(c.perLineUnitMilli, 1000, 0).unitPriceMinor; if (price !== null) { row.profitMinor = net - c.costMinor; row.marginPercent = marginOf(net, c.costMinor); } } else if (c.reason !== "no_preferred_supplier" || cache.get(item.id)?.prices.length) row.costWhy = WHY[c.reason];   // work of one's own has no supplier, and needs no reason
    }
    if (c.ok) perUnit.set(row.key, c.perLineUnitMilli);
    rows.push(row); return row;
  };
  const samples = input.lines.some((l) => l.itemId !== undefined) ? await samplePhotos(env) : new Map<number, number>();
  for (const l of input.lines) {
    if (l.itemId === undefined) {
      const price = l.unitPriceMinor || null;
      rows.push({ key: l.key, itemId: null, description: l.description!, unit: l.unit ?? null, askedMilli: l.quantityMilli, quantityMilli: l.quantityMilli, unitPriceMinor: price, netMinor: price === null ? 0 : lineNetMinor(l.quantityMilli, price), priceFrom: price === null ? "none" : "typed", ...(seeCost ? { costed: false, costWhy: WHY.no_item } : {}) });
      continue;
    }
    const item = await itemProfile(env, l.itemId); if (!item) throw new EngineError("not_found", "One of these products no longer exists.");
    const u = l.unit === undefined ? "stock" : resolveUnit(item, l.unit); if (u === null) throw new EngineError("invalid_input", `${item.name} has no unit called ${l.unit} (${unitsOf(item)}).`);
    const sys = l.exact ? null : await systemOf(env, item.id), wastageBp = sys?.wastageBp ?? 0;
    let qty = ceilDiv(BigInt(l.quantityMilli) * BigInt(10_000 + wastageBp), 10_000n), packs: DraftRow["packs"];
    if (l.exact) qty = BigInt(l.quantityMilli);
    else if (u !== "stock") qty = ceilDiv(qty, 1000n) * 1000n;   // asked for by the box or the roll: whole ones
    else {
      const pack = packOf(item);
      if (pack) {
        const count = ceilDiv(qty * 1000n, BigInt(pack.factorMicro)), full = l.wholePacks ?? soldWhole(pack.name);
        if (full) qty = ceilDiv(count * BigInt(pack.factorMicro), 1000n);
        packs = { unit: pack.name, count: Number(count), whole: full };
      }
    }
    const main = await add({ key: l.key, description: item.name, unit: u === "stock" ? item.unit : u.unitName, askedMilli: l.quantityMilli, quantityMilli: Number(qty), ...(packs ? { packs } : {}), ...(wastageBp > 0 ? { wastagePercent: wastageBp / 100 } : {}) }, item, l);
    const photo = samples.get(item.id); if (photo !== undefined) main.photoId = photo;
    const stockMilli = u === "stock" ? qty : ceilDiv(qty * BigInt(u.factorMicro), 1_000_000n);
    for (const c of sys?.companions ?? []) {
      const own = l.companions?.find((x) => x.itemId === c.itemId); if (own?.off) continue;
      const it = await itemProfile(env, c.itemId); if (!it) continue;
      const needs = companionMilli(c.rule, stockMilli), chosen: Priced = own?.marginPercent !== undefined || own?.unitPriceMinor !== undefined ? own : l.marginPercent !== undefined ? { marginPercent: l.marginPercent } : {};
      const asMain = main.costMinor !== undefined && main.marginPercent !== null ? main.marginPercent : undefined;   // nothing said about it: it keeps what the product it goes with keeps
      await add({ key: `${l.key}-${c.itemId}`, of: l.key, description: it.name, unit: c.unit, askedMilli: needs, quantityMilli: own?.quantityMilli ?? needs }, it, chosen, asMain);
      if (own?.marginPercent === undefined && own?.unitPriceMinor === undefined) follows.add(`${l.key}-${c.itemId}`);
    }
  }
  const registered = (await businessProfile(env)).vatRegistered, are: PricesAre = input.pricesAre ?? (registered === true ? "plus_vat" : registered === false ? "no_vat" : "");
  const net = rows.reduce((a, r) => a + r.netMinor, 0), t = quoteTotals(rows.map((r) => ({ description: r.description, quantityMilli: r.quantityMilli, unit: r.unit, unitPriceMinor: r.unitPriceMinor ?? 0 })), are);
  const costed = rows.filter((r) => r.costed && r.unitPriceMinor !== null), cNet = costed.reduce((a, r) => a + r.netMinor, 0), cost = costed.reduce((a, r) => a + (r.costMinor ?? 0), 0);
  // THE WHEEL: every price and total for each half percent from 0 to 60, so that turning it is instant and still shows only the engine's own figures. "all" turns every line that has a cost; a line's key turns that line, and what follows it.
  let wheel: { steps: number; keys: string[]; unitPriceMinor: Record<string, number[]>; lineNetMinor: Record<string, number[]>; netMinor: number[]; grossMinor: number[] | null; profitMinor: number[]; marginPercent: Array<number | null> } | undefined;
  if (seeCost && input.wheel !== undefined) {
    const turned = rows.filter((r) => perUnit.has(r.key) && (input.wheel === "all" || r.key === input.wheel || (r.of === input.wheel && follows.has(r.key))));
    if (turned.length) {
      const w = { steps: 2, keys: turned.map((r) => r.key), unitPriceMinor: {} as Record<string, number[]>, lineNetMinor: {} as Record<string, number[]>, netMinor: [] as number[], grossMinor: are === "" ? null : ([] as number[]), profitMinor: [] as number[], marginPercent: [] as Array<number | null> };
      for (const r of turned) { w.unitPriceMinor[r.key] = []; w.lineNetMinor[r.key] = []; }
      for (let half = 0; half <= WHEEL_MAX * 2; half++) {
        const now = rows.map((r) => { if (!(r.key in w.lineNetMinor)) return r; const p = wantedFor(perUnit.get(r.key)!, r.quantityMilli, half / 2); w.unitPriceMinor[r.key].push(p.unitPriceMinor); w.lineNetMinor[r.key].push(p.netMinor); return { ...r, unitPriceMinor: p.unitPriceMinor as number | null, netMinor: p.netMinor }; });
        const all = quoteTotals(now.map((r) => ({ description: r.description, quantityMilli: r.quantityMilli, unit: r.unit, unitPriceMinor: r.unitPriceMinor ?? 0 })), are), kept = now.filter((r) => r.costed && r.unitPriceMinor !== null), n = kept.reduce((a, r) => a + r.netMinor, 0), k = kept.reduce((a, r) => a + (r.costMinor ?? 0), 0);
        w.netMinor.push(all?.netMinor ?? now.reduce((a, r) => a + r.netMinor, 0)); w.grossMinor?.push(all!.grossMinor); w.profitMinor.push(n - k); w.marginPercent.push(marginOf(n, k));
      }
      wheel = w;
    }
  }
  const depositPercent = input.depositPercent ?? await lastAsked(env), said = quoteLines(rows.map((r) => ({ description: r.description, quantityMilli: r.quantityMilli, unit: r.unit, unitPriceMinor: r.unitPriceMinor ?? 0 })), are);
  return {
    ...(wheel ? { wheel } : {}), depositPercent, deposit: said ? depositOf(said, depositPercent) : null, suggestDeposit: depositPercent || await usualDeposit(env),
    measure: "quote_draft", lines: rows, pricesAre: are, vatRegistered: registered ?? null, costShown: seeCost,
    totals: { netMinor: t?.netMinor ?? net, taxMinor: t?.taxMinor ?? null, grossMinor: t?.grossMinor ?? null, unpricedLines: rows.filter((r) => r.unitPriceMinor === null).length, ...(seeCost ? { costMinor: cost, profitMinor: cNet - cost, marginPercent: costed.length ? marginOf(cNet, cost) : null, uncostedNetMinor: rows.filter((r) => !r.costed).reduce((a, r) => a + r.netMinor, 0), costedLines: rows.filter((r) => r.costed).length } : {}) },
  };
}

// ---- finding a product to put on it ----
export interface ProductsInput { text: string; marginPercent?: number }
export function checkProductsInput(v: unknown): Checked<ProductsInput> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = Object.keys(v).find((k) => !["text", "marginPercent"].includes(k)); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (typeof v.text !== "string" || v.text.length > 100) return { ok: false, reason: "text must be at most 100 characters" };
  if (v.marginPercent !== undefined && !isPercent(v.marginPercent)) return { ok: false, reason: "marginPercent must be a percent from 0 up to (not including) 100, with at most 2 decimals" };
  return { ok: true, value: { text: v.text.trim().toLowerCase(), ...(v.marginPercent !== undefined ? { marginPercent: v.marginPercent as number } : {}) } };
}
const SHOWN = 12, READ = 60;
/** The products whose name, code, brand, kind or supplier holds every word typed, each with what it costs and what it would sell at: the price list, then the usual margin, then the margin the quote is at. */
export async function quoteProducts(env: Env, input: ProductsInput, seeCost: boolean) {
  const words = input.text.split(/\s+/).filter(Boolean).slice(0, 6), suppliers = (await allProfiles(env)).filter((p) => p.roles.includes("supplier"));
  const where: string[] = [], binds: unknown[] = [];
  for (const w of words) {
    const ids = suppliers.filter((p) => p.name.toLowerCase().includes(w)).map((p) => p.id);
    where.push(`(instr(lower(i.name), ?) > 0 OR instr(lower(i.sku), ?) > 0 OR EXISTS (SELECT 1 FROM eng_event c WHERE c.id = i.event_id AND instr(lower(c.payload_json), ?) > 0) OR EXISTS (SELECT 1 FROM eng_event r WHERE r.type = 'item.revised' AND json_extract(r.payload_json, '$.itemId') = i.id AND instr(lower(r.payload_json), ?) > 0)${ids.length ? ` OR EXISTS (SELECT 1 FROM eng_event s WHERE s.type = 'supplier.priced' AND json_extract(s.payload_json, '$.itemId') = i.id AND json_extract(s.payload_json, '$.supplierId') IN (${ids.map(Number).join(",")}))` : ""})`);
    binds.push(w, w, w, w);
  }
  const found = ((await env.OFFICE_DB.prepare(`SELECT i.id AS id FROM eng_item i${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY i.name LIMIT ${READ}`).bind(...binds).all<{ id: number }>()).results ?? []);
  const cache: Parameters<typeof costOfLine>[4] = new Map(), kept: Array<{ item: ItemProfile; cost: Awaited<ReturnType<typeof costOfLine>>; rank: number }> = [];
  for (const f of found) {
    const item = await itemProfile(env, f.id); if (!item || !item.active) continue;
    const cost = await costOfLine(env, item.id, null, 1000, cache), says = [item.name, item.sku, item.card.brand, item.card.category, item.card.description, item.card.supplierCode].map((x) => (x ?? "").toLowerCase()).join(" ");
    const makers = (cache.get(item.id)?.prices ?? []).map((p) => (p.supplierName ?? "").toLowerCase()).join(" ") + " " + (suppliers.find((p) => p.id === item.preferredSupplierId)?.name.toLowerCase() ?? "");
    if (!words.every((w) => says.includes(w) || makers.includes(w))) continue;   // a word that only an old name or a field's own name held
    kept.push({ item, cost, rank: words.length && words.every((w) => item.name.toLowerCase().includes(w)) ? 0 : 1 });
  }
  kept.sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name));
  const products = [];
  for (const { item, cost } of kept.slice(0, SHOWN)) {
    const list = await listPrice(env, item, null), usual = item.card.usualMarginPercent ?? undefined, m = usual ?? (seeCost ? input.marginPercent : undefined);
    const price = list ?? (m !== undefined && cost.ok ? wantedFor(cost.perLineUnitMilli, 1000, m).unitPriceMinor : null);
    const sys = await systemOf(env, item.id), goes: string[] = []; for (const c of sys?.companions ?? []) { const it = await itemProfile(env, c.itemId); if (it) goes.push(it.name); }
    products.push({ itemId: item.id, name: item.name, unit: item.unit, units: [item.unit, ...item.card.units.map((u) => u.name)], packs: item.card.units.map((u) => ({ name: u.name, holdsMilli: Math.round(u.factorMicro / 1000) })), unitPriceMinor: price, priceFrom: (list !== null ? "list" : price === null ? "none" : usual !== undefined ? "usual" : "margin") as PriceFrom, goesWith: goes,
      ...(seeCost ? { costMinor: cost.ok ? wantedFor(cost.perLineUnitMilli, 1000, 0).unitPriceMinor : null, supplierName: cost.ok ? cost.supplierName : null, ...(usual !== undefined ? { usualMarginPercent: usual } : {}) } : {}) });
  }
  return { measure: "quote_products", products, more: kept.length > SHOWN || found.length === READ };
}
