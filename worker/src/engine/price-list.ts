// LOADING A SUPPLIER'S PRICE LIST (docs/decisions/price-list-load.md): the rows of a file become products and prices a person can check. Three steps, and only the last records anything, once, after an approval:
//  1. readPriceList: which line is a product, which numbers are prices and what each price column is called. It never decides which price is the one PAID when the list does not say so: it asks.
//  2. checkPriceList: each line beside the books: known (and what changes), new, or close to something that is already there.
//  3. price_list.load: the new products with their units and this supplier, and every price from the list's date. All of it or nothing.
import type { Env } from "../types";
import { STANDARD_RATE_BP } from "./business";
import { EngineError } from "./errors";
import { partyProfile } from "./parties";
import { checkDate } from "./quotations";
import { checkItemInput, type ItemInput } from "./stock";
import { MAX_ROWS, planSupplierPrices, previewSupplierPrices, type PreviewRow, type PreviewRowIn, type SupplierPriceInput, type SupplierPriceRow } from "./supplier-prices";

type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const stray = (v: Record<string, unknown>, ok: readonly string[]) => Object.keys(v).find((k) => !ok.includes(k));
const MAX_MONEY = 1_000_000_000, MAX_FACTOR = 1_000_000_000_000;

// ---- 1. reading ----
export interface ListLine { page: number; name: string; heading: string; code?: string; unit?: string; packMicro?: number; packOf?: string; prices: Record<string, number> }
export interface PriceName { name: string; is: "cost" | "retail" | null; count: number; example: string; exampleMinor: number }
export interface ReadList { lines: ListLine[]; priceNames: PriceName[]; unit: string | null; date: string | null; vat: "excluded" | "included" | null; left: number; truncated: boolean; problem?: string }

const UNITS: Array<[RegExp, string]> = [
  [/^(?:per |a |\/ ?|rand ?\/ ?|r ?\/ ?)?(?:m2|m²|m\^2|sqm|sq\.? ?m(?:etres?|eters?|trs?)?\.?|square met(?:re|er)s?)$/, "m2"], [/^(?:per |a |\/ ?|r ?\/ ?)?(?:lm|l\/m|lin\.? ?m\.?|linear met(?:re|er)s?|running met(?:re|er)s?|m|met(?:re|er)s?|mtr)$/, "m"],
  [/^(?:per |a |\/ ?)?(?:each|ea\.?|unit|units|pc|pcs|piece|pieces|item)$/, "each"], [/^(?:per |a |\/ ?)?(?:l|lt|ltr|lit(?:re|er)s?)$/, "litre"], [/^(?:per |a |\/ ?)?(?:kg|kgs|kilo(?:gram)?s?)$/, "kg"],
  ...(["roll", "box", "length", "sheet", "bag", "tin", "tub", "bucket", "bottle", "drum", "can", "pack", "set", "pair", "tile", "tube", "carton", "pallet", "plank", "panel", "board", "bundle", "cartridge"].map((u): [RegExp, string] => [new RegExp(`^(?:per |a |/ ?)?${u}(?:s|es)?$`), u])),
];
/** The unit a word stands for, in the words the books use; null when it is no unit. */
export const unitOf = (s: string): string | null => { const t = s.toLowerCase().replace(/[()]/g, "").replace(/\s+/g, " ").trim(); return UNITS.find(([re]) => re.test(t))?.[1] ?? null; };
/** A unit named inside a longer heading: "Nett price per m²", "Trade / roll". */
const unitIn = (s: string): string | null => { const m = /(?:\bper |\/ ?)([a-z0-9²^. ]+?)\)?$/i.exec(s.trim()) ?? /\((?:per )?([a-z0-9²^/. ]+)\)/i.exec(s); return m ? unitOf(m[1]) : /m²|\bm2\b|\bsqm\b/i.test(s) ? "m2" : null; };
/** Cents from "R1 234,50", "1,234.50", "189" or "R 189.5"; null when it is not one amount. */
export function amountOf(s: string): number | null {
  let t = s.replace(/^(?:zar|r)\s*/i, "").replace(/\s*(?:each|ea|excl?\.?|incl?\.?|(?:per|\/)\s*\S+)$/i, "").replace(/[ ']/g, "");
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const dot = t.lastIndexOf("."), comma = t.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) t = dot > comma ? t.replace(/,/g, "") : t.replace(/\./g, "").replace(",", ".");
  else if (comma >= 0) t = /^\d{1,3}(?:,\d{3})+$/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".");
  const n = Number(t); return Number.isFinite(n) && n >= 0 && n * 100 <= MAX_MONEY ? Math.round(n * 100 + 1e-6) : null;
}
const saysMoney = (s: string): boolean => /^(?:r|zar)\s*\d/i.test(s) || /^\d{1,3}(?:[ ,]?\d{3})*[.,]\d{2}$/.test(s.trim());

type Column = { is: "name" | "code" | "unit" | "pack" | "price" | "other"; label: string; unit?: string | null; kind?: "cost" | "retail" | null; sure?: boolean };
const PRICE = /\b(?:price|prices|cost|nett?|trade|dealer|wholesale|retail|rrp|srp|selling|rate|excl?|incl?|vat|rand|zar|amount|contractor|list)\b/i;
const COST = /\b(?:nett?|cost|trade|dealer|wholesale|contractor|your price|buying)\b/i, RETAIL = /\b(?:retail|rrp|srp|recommended|suggested|selling|consumer|public|list price)\b/i;
function columnOf(label: string): Column {
  const l = label.toLowerCase().replace(/\s+/g, " ").trim(); if (!l) return { is: "other", label };
  if (/(?:m2|m²|sqm|metres?|meters?|units?|pcs|pieces|coverage|content|contents|qty|lengths?|planks?|sheets?)\s*(?:per|\/|in a|p\/)\s*(?:box|pack|roll|carton|ctn|pallet)|^(?:box|pack|roll) (?:size|qty|quantity|coverage|content)|per (?:box|pack|roll|carton)$/.test(l) && !PRICE.test(l)) return { is: "pack", label, unit: /m2|m²|sqm/.test(l) ? "m2" : /met(?:re|er)/.test(l) ? "m" : null };
  if (/^(?:sku|(?:item|product|stock|part|supplier)?\s*(?:code|no\.?|number|ref(?:erence)?))$/.test(l)) return { is: "code", label };
  if (/^(?:unit|uom|units|unit of measure|sold (?:by|per|in)|per|measure|basis|pricing unit)$/.test(l)) return { is: "unit", label };
  if (PRICE.test(l) || /^(?:r|per m2|per m²|\/ ?m²|r ?\/ ?m2|r ?\/ ?m²)$/.test(l)) return { is: "price", label, unit: unitIn(label), kind: COST.test(l) ? "cost" : RETAIL.test(l) ? "retail" : null, sure: true };
  if (/\b(?:product|description|item|name|range|material|colou?r|profile|decor|design|article)\b/.test(l)) return { is: "name", label };
  return { is: "other", label };
}
/** A line of column names: words and no prices, at least one of them a price column, or two we know the meaning of. */
export const isHeading = (cells: string[]): boolean => { const full = cells.map((c) => c.trim()).filter(Boolean), said = full.map(columnOf); return full.length >= 2 && !full.some(saysMoney) && (said.some((c) => c.is === "price") || said.filter((c) => c.is !== "other").length >= 2); };
/** "Nett per m²" and "Nett" are one price: the unit is kept beside it. */
const plainLabel = (s: string): string => s.replace(/\s*(?:\bper\b|\/)\s*[a-z0-9²]+\)?/gi, " ").replace(/\((?:r|zar|rands?)?\s*\)|\b(?:zar|rands?)\b/gi, " ").replace(/\s+/g, " ").trim().slice(0, 60) || s.slice(0, 60);
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** The date the list says it applies from, day before month as it is written here. Only beside words that say so. */
export function dateIn(text: string): string | null {
  for (const m of text.matchAll(/(?:effective|valid|from|applicable|as (?:of|at)|dated?|w\.?e\.?f\.?)[^0-9a-z]{0,6}(?:date|from|as of|:|\s)*\s*(?:(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})|(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4}))/gi)) {
    const [y, mo, d] = m[1] ? [m[1], m[2], m[3]] : m[4] ? [m[6], m[5], m[4]] : [m[9], String(MONTHS.indexOf(m[8].toLowerCase()) + 1), m[7]], iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
    if (checkDate(iso, "date").ok) return iso;
  }
  return null;
}
/** What the pages of a list say, line by line. */
export function readPriceList(tables: Array<{ page: number; rows: string[][] }>): ReadList {
  const lines: ListLine[] = [], names = new Map<string, PriceName>(), all = tables.flatMap((t) => t.rows.map((r) => r.join(" "))).join("\n"); let left = 0, truncated = false, labels = new Map<number, string>();
  for (const t of tables) {
    let cols: Column[] | null = null, heading = "", headerAt = -9;
    const width = Math.max(...t.rows.map((r) => r.length));
    for (const [i, row0] of t.rows.entries()) {
      const row = Array.from({ length: width }, (_x, c) => (row0[c] ?? "").trim()), full = row.filter(Boolean); if (!full.length) continue;
      const money = row.map((c, n) => (c && (saysMoney(c) || (cols?.[n]?.is === "price" && amountOf(c) !== null)) && !(cols && ["pack", "code"].includes(cols[n]?.is)) ? n : -1)).filter((n) => n >= 0);
      // a line of column names: words only, and at least one of them a name we know the meaning of
      if (!money.length && full.length >= 2 && full.every((c) => !saysMoney(c))) {
        const said = row.map(columnOf);
        if (isHeading(row)) {
          cols = cols && i - headerAt === 1 ? said.map((c, n) => (cols![n].is !== "other" && c.label ? columnOf(`${cols![n].label} ${c.label}`) : c.label ? c : cols![n])) : said;   // a heading over two lines is one heading
          headerAt = i; continue;
        }
        if (cols && i - headerAt === 1 && !full.some((c) => /\d{3,}/.test(c)) && row.some((c, n) => c && cols![n].is === "price")) { cols = cols.map((c, n) => (row[n] ? columnOf(`${c.label} ${row[n]}`) : c)); headerAt = i; continue; }
      }
      if (!money.length) { if (full.length === 1 && /[a-z]{3}/i.test(full[0]) && full[0].length <= 80 && !dateIn(full[0]) && !/\b(?:vat|page \d|tel|www\.|@)/i.test(full[0])) heading = full[0]; else left++; continue; }
      const nameless = !cols?.some((c) => c.is === "name"), texts = row.map((c, n) => ({ c, n })).filter((x) => /[a-z]{2}/i.test(x.c) && !money.includes(x.n) && !["code", "unit", "pack"].includes(cols?.[x.n]?.is ?? "") && unitOf(x.c) === null);
      const named = texts.filter((x) => cols?.[x.n]?.is === "name"), name = (named.length ? named : nameless ? texts.slice(0, 1) : texts.slice(0, 1)).map((x) => x.c).join(" ").slice(0, 110);
      const col = (is: Column["is"]) => { const n = cols?.findIndex((c) => c.is === is) ?? -1; return n >= 0 ? row[n] : ""; };
      const prices: Record<string, number> = {}; let unit = unitOf(col("unit")) ?? row.map(unitOf).find(Boolean) ?? null;
      for (const [k, n] of money.entries()) {
        const cents = amountOf(row[n]); if (cents === null || cents === 0) continue; const c = cols?.[n], label = c?.is === "price" && c.label ? plainLabel(c.label) : labels.get(k) ?? `Price ${k + 1}`;
        if (!cols) labels.set(k, label); prices[label] = cents; unit ??= c?.unit ?? null;
        const p = names.get(label) ?? { name: label, is: c?.kind ?? null, count: 0, example: name, exampleMinor: cents }; if (!p.example && name) { p.example = name; p.exampleMinor = cents; } p.count++; names.set(label, p);
      }
      if (!name && !heading || !Object.keys(prices).length) { left++; continue; }
      if (lines.length >= MAX_ROWS) { truncated = true; left++; continue; }
      const packCell = col("pack"), packN = Number(packCell.replace(",", ".").replace(/[^\d.]/g, "")), pack = cols?.find((c) => c.is === "pack");
      lines.push({ page: t.page, name: name || heading, heading: name ? heading.slice(0, 60) : "", ...(col("code") ? { code: col("code").slice(0, 40) } : {}), ...(unit ?? (packCell && pack?.unit) ? { unit: (unit ?? pack!.unit)! } : {}), ...(packCell && packN > 0 && packN < 100_000 ? { packMicro: Math.round(packN * 1e6), packOf: pack?.unit ?? "each" } : {}), prices });
    }
  }
  // two lines of one name (a size under each range) are told apart by the heading they stand under
  const count = new Map<string, number>(); for (const l of lines) count.set(l.name.toLowerCase(), (count.get(l.name.toLowerCase()) ?? 0) + 1);
  for (const l of lines) if (l.heading && (count.get(l.name.toLowerCase())! > 1 || !/[a-z]{4}/i.test(l.name)) && !l.name.toLowerCase().includes(l.heading.toLowerCase())) l.name = `${l.heading} ${l.name}`.slice(0, 118);
  const priceNames = [...names.values()].sort((a, b) => b.count - a.count), costs = priceNames.filter((p) => p.is === "cost");
  for (const [i, p] of costs.entries()) if (costs.slice(0, i).some((q) => q.is === "cost" && lines.some((l) => p.name in l.prices && q.name in l.prices))) p.is = null;   // two on one line cannot both be what is paid: the person says which
  const units = new Map<string, number>(); for (const l of lines) if (l.unit) units.set(l.unit, (units.get(l.unit) ?? 0) + 1);
  const excl = /\b(?:excl(?:\w*|\.)|ex|plus|\+)\s*(?:of\s*)?vat\b|\bvat\s*(?:excl|not incl)/i.test(all), incl = /(?<!not )\bincl(?:\w*|\.)\s*(?:of\s*)?(?:15%\s*)?vat\b|\bvat\s*incl/i.test(all);
  return { lines, priceNames, unit: [...units].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, date: dateIn(all), vat: excl === incl ? null : excl ? "excluded" : "included", left, truncated, ...(lines.length ? {} : { problem: "No lines with a product and a price could be found in that file." }) };
}

// ---- 2. beside the books ----
export interface ListCheckInput { supplierId: number; vatIncluded: boolean; unit: string; lines: Array<{ name: string; itemId?: number; code?: string; unit?: string; packMicro?: number; packOf?: string; costMinor?: number; retailMinor?: number }> }
export function checkListInput(v: unknown): Checked<ListCheckInput> {
  if (!isObj(v)) return { ok: false, reason: "the request must be an object" };
  const s = stray(v, ["supplierId", "vatIncluded", "unit", "lines"]); if (s) return { ok: false, reason: `${s} is not a field of this request` };
  if (!whole(v.supplierId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "Say which supplier's list this is." };
  if (typeof v.vatIncluded !== "boolean") return { ok: false, reason: "Say whether the prices already have VAT in them." };
  if (typeof v.unit !== "string" || !v.unit.trim() || v.unit.trim().length > 20) return { ok: false, reason: "Say what the prices are for: a square metre, each, a roll." };
  if (!Array.isArray(v.lines) || v.lines.length < 1 || v.lines.length > MAX_ROWS) return { ok: false, reason: `lines must be a list of 1 to ${MAX_ROWS}` };
  const lines: ListCheckInput["lines"] = [];
  for (const [i, l] of (v.lines as unknown[]).entries()) {
    const at = `Line ${i + 1}`; if (!isObj(l)) return { ok: false, reason: `${at} must be an object` };
    const x = stray(l, ["name", "itemId", "code", "unit", "packMicro", "packOf", "costMinor", "retailMinor"]); if (x) return { ok: false, reason: `${at}: ${x} is not a field of a line` };
    if (typeof l.name !== "string" || !l.name.trim() || l.name.trim().length > 120) return { ok: false, reason: `${at}: name must be 1 to 120 characters` };
    const out: ListCheckInput["lines"][number] = { name: l.name.trim().replace(/\s+/g, " ") };
    for (const [k, max] of [["code", 40], ["unit", 20], ["packOf", 20]] as const) if (l[k] !== undefined) { if (typeof l[k] !== "string" || !(l[k] as string).trim() || (l[k] as string).length > max) return { ok: false, reason: `${at}: ${k} must be 1 to ${max} characters` }; out[k] = (l[k] as string).trim(); }
    for (const k of ["costMinor", "retailMinor"] as const) if (l[k] !== undefined) { if (!whole(l[k], 0, MAX_MONEY)) return { ok: false, reason: `${at}: ${k} must be a whole number of cents` }; out[k] = l[k] as number; }
    if (l.itemId !== undefined) { if (!whole(l.itemId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: `${at}: itemId must be a record number` }; out.itemId = l.itemId; }   // a person said which product it is
    if (l.packMicro !== undefined) { if (!whole(l.packMicro, 1, MAX_FACTOR)) return { ok: false, reason: `${at}: packMicro must be a whole number of millionths` }; out.packMicro = l.packMicro; }
    lines.push(out);
  }
  return { ok: true, value: { supplierId: v.supplierId, vatIncluded: v.vatIncluded, unit: v.unit.trim(), lines } };
}
/** An amount with VAT in it as the amount before VAT, to the nearest cent. */
export const beforeVat = (minor: number): number => Math.round((minor * 10_000) / (10_000 + STANDARD_RATE_BP));

/** What a line becomes when it is a product the books do not have: kept in its measure, with the box as another unit when the list says what a box holds. */
function unitsFor(unit: string, packMicro: number | undefined, packOf: string | undefined): { unit: string; units?: Array<{ name: string; factorMicro: number }>; priced: string } {
  const boxed = /^(?:box|pack|carton|roll)$/.test(unit), pack = packMicro !== undefined && packMicro > 0 && packMicro !== 1_000_000;
  if (!pack) return { unit, priced: unit };
  const name = boxed ? unit[0].toUpperCase() + unit.slice(1) : "Box";
  return { unit: boxed ? packOf ?? "each" : unit, units: [{ name, factorMicro: packMicro }], priced: boxed ? name : unit };
}
export interface ListLineIn { itemId?: number; name?: string; code?: string; unit: string; pack?: { name: string; factorMicro: number }; pricedPer?: string; costMinor?: number; retailMinor?: number }
export interface CheckedLine { n: number; name: string; status: "new" | "similar" | "known" | "same" | "problem"; line?: ListLineIn; itemName?: string; oldCostMinor?: number | null; changePercent?: number | null; bigJump?: boolean; suggestions?: Array<{ itemId: number; name: string }>; why?: string }

export async function checkPriceList(env: Env, input: ListCheckInput) {
  const net = (m: number | undefined) => (m === undefined ? undefined : input.vatIncluded ? beforeVat(m) : m), rows: PreviewRowIn[] = [], made = input.lines.map((l) => unitsFor(l.unit ?? input.unit, l.packMicro, l.packOf));
  for (const [i, l] of input.lines.entries()) rows.push({ name: l.name, ...(l.itemId ? { itemId: l.itemId } : {}), ...(l.code ? { supplierCode: l.code } : {}), unit: made[i].priced, ...(l.costMinor !== undefined ? { costMinor: net(l.costMinor) } : {}), ...(l.retailMinor !== undefined ? { retailMinor: net(l.retailMinor) } : {}) });
  const seen = await previewSupplierPrices(env, { supplierId: input.supplierId, rows }), out: CheckedLine[] = [], twice = new Map<string, number>();
  for (const [i, r] of (seen.rows as PreviewRow[]).entries()) {
    const l = input.lines[i], cost = net(l.costMinor), retail = net(l.retailMinor), base = { n: i, name: l.name }, money = { ...(cost !== undefined ? { costMinor: cost } : {}), ...(retail !== undefined ? { retailMinor: retail } : {}) };
    if (cost === undefined || cost === 0) { out.push({ ...base, status: "problem", why: "no price in the column you pay" }); continue; }
    const key = r.itemId !== undefined && r.status !== "unmatched" ? `#${r.itemId}|${r.unit ?? ""}` : `${l.name.toLowerCase()}|${made[i].priced.toLowerCase()}`;
    if (twice.has(key)) { out.push({ ...base, status: "problem", why: `the same as line ${twice.get(key)! + 1}, which is kept` }); continue; } twice.set(key, i);
    if (r.status === "invalid") { out.push({ ...base, status: "problem", why: r.reason ?? "this line cannot be used", ...(r.itemName ? { itemName: r.itemName } : {}) }); continue; }
    if (r.status === "unmatched") {
      r.suggestions?.sort((a, b) => nearness(b.name, l.name) - nearness(a.name, l.name));
      const card = checkItemInput({ sku: "X", name: l.name, unit: made[i].unit, ...(made[i].units ? { units: made[i].units } : {}) }); if (!card.ok) { out.push({ ...base, status: "problem", why: card.reason }); continue; }
      out.push({ ...base, status: r.suggestions?.some((x) => close(x.name, l.name)) ? "similar" : "new", ...(r.suggestions?.length ? { suggestions: r.suggestions } : {}), line: { name: l.name, ...(l.code ? { code: l.code } : {}), unit: made[i].unit, ...(made[i].units ? { pack: made[i].units![0] } : {}), ...(made[i].priced !== made[i].unit ? { pricedPer: made[i].priced } : {}), ...money } }); continue;
    }
    out.push({ ...base, status: r.status === "unchanged" ? "same" : "known", itemName: r.itemName, oldCostMinor: r.oldCostMinor ?? null, changePercent: r.costChangePercent ?? null, ...(r.bigJump ? { bigJump: true } : {}), line: { itemId: r.itemId!, unit: r.unit!, ...(l.code ? { code: l.code } : {}), ...money } });
  }
  const count = (s: CheckedLine["status"]) => out.filter((x) => x.status === s).length;
  return { measure: "price_list_check", supplierId: input.supplierId, supplierName: seen.supplierName, lines: out, summary: { new: count("new"), similar: count("similar"), known: count("known"), same: count("same"), problem: count("problem"), bigJumps: out.filter((x) => x.bigJump).length, costAboveRetail: out.filter((x) => x.line?.retailMinor && x.line.costMinor! > x.line.retailMinor).length } };
}
const wordsOf = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((w) => w.length > 1));
/** Close enough to ask about: at least two thirds of the shorter name's words are in the other. */
const nearness = (a: string, b: string): number => { const x = wordsOf(a), y = wordsOf(b), both = [...x].filter((w) => y.has(w)).length; return both / Math.max(1, Math.min(x.size, y.size)); };
const close = (a: string, b: string): boolean => nearness(a, b) >= 0.66;

// ---- 3. what is approved ----
export interface PriceListInput { supplierId: number; effectiveFrom: string; listName?: string; lines: ListLineIn[] }
export function checkPriceListInput(v: unknown): Checked<PriceListInput> {
  if (!isObj(v)) return { ok: false, reason: "the price list must be an object" };
  const s = stray(v, ["supplierId", "effectiveFrom", "listName", "lines"]); if (s) return { ok: false, reason: `${s} is not a field of a price list` };
  if (!whole(v.supplierId, 1, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "supplierId must be a record number" };
  const d = checkDate(v.effectiveFrom, "effectiveFrom"); if (!d.ok) return d;
  const out: PriceListInput = { supplierId: v.supplierId, effectiveFrom: d.value, lines: [] };
  if (v.listName !== undefined) { if (typeof v.listName !== "string" || !v.listName.trim() || v.listName.trim().length > 120) return { ok: false, reason: "listName must be 1 to 120 characters" }; out.listName = v.listName.trim(); }
  if (!Array.isArray(v.lines) || v.lines.length < 1 || v.lines.length > MAX_ROWS) return { ok: false, reason: `lines must be a list of 1 to ${MAX_ROWS}` };
  const seen = new Set<string>();
  for (const [i, l] of (v.lines as unknown[]).entries()) {
    const at = `Line ${i + 1}`; if (!isObj(l)) return { ok: false, reason: `${at} must be an object` };
    const x = stray(l, ["itemId", "name", "code", "unit", "pack", "pricedPer", "costMinor", "retailMinor"]); if (x) return { ok: false, reason: `${at}: ${x} is not a field of a line` };
    if ((l.itemId === undefined) === (l.name === undefined)) return { ok: false, reason: `${at}: say which product it is, or the name of a new one` };
    if (l.itemId !== undefined && (!whole(l.itemId, 1, Number.MAX_SAFE_INTEGER) || l.pack !== undefined || l.pricedPer !== undefined)) return { ok: false, reason: `${at}: itemId must be a record number, and a product already on the books keeps its own units` };
    if (typeof l.unit !== "string" || !l.unit.trim() || l.unit.trim().length > 30) return { ok: false, reason: `${at}: unit must be 1 to 30 characters` };
    const line: ListLineIn = { ...(l.itemId !== undefined ? { itemId: l.itemId as number } : {}), unit: l.unit.trim() };
    if (l.code !== undefined) { if (typeof l.code !== "string" || !l.code.trim() || l.code.trim().length > 40) return { ok: false, reason: `${at}: code must be 1 to 40 characters` }; line.code = l.code.trim(); }
    if (!whole(l.costMinor, 1, MAX_MONEY)) return { ok: false, reason: `${at}: costMinor must be a whole number of cents, above 0` }; line.costMinor = l.costMinor;
    if (l.retailMinor !== undefined) { if (!whole(l.retailMinor, 0, MAX_MONEY)) return { ok: false, reason: `${at}: retailMinor must be a whole number of cents` }; line.retailMinor = l.retailMinor; }
    if (l.name !== undefined) {
      const card = checkItemInput({ sku: "X", name: l.name, unit: line.unit, ...(l.pack !== undefined ? { units: [l.pack] } : {}) }); if (!card.ok) return { ok: false, reason: `${at}: ${card.reason}` };
      line.name = card.value.name; if (card.value.units) line.pack = card.value.units[0];
      if (l.pricedPer !== undefined) { if (typeof l.pricedPer !== "string" || l.pricedPer.trim().toLowerCase() !== line.pack?.name.toLowerCase()) return { ok: false, reason: `${at}: pricedPer must be its pack` }; line.pricedPer = line.pack!.name; }
    }
    const key = line.itemId !== undefined ? `#${line.itemId}|${line.unit.toLowerCase()}` : `${line.name!.toLowerCase()}|${(line.pricedPer ?? line.unit).toLowerCase()}`;
    if (seen.has(key)) return { ok: false, reason: `${at}: ${line.name ?? "that product"} is in the list twice` }; seen.add(key); out.lines.push(line);
  }
  return { ok: true, value: out };
}
const slug = (name: string): string => name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 34).replace(/-$/, "") || "ITEM";
/** The products to add (each with a code nobody has yet) and the prices to record, checked against the books as they are now. */
export async function planPriceList(env: Env, input: PriceListInput): Promise<{ supplierName: string; items: Array<{ at: number; item: ItemInput }>; pricesFor(ids: ReadonlyMap<number, number>): SupplierPriceInput }> {
  const sup = await partyProfile(env, input.supplierId); if (!sup) throw new EngineError("not_found", "There is no such supplier."); if (!sup.roles.includes("supplier")) throw new EngineError("invalid_state", `${sup.name} is not a supplier.`);
  const price = (l: ListLineIn, itemId: number): SupplierPriceRow => ({ itemId, unit: l.pricedPer ?? l.unit, costMinor: l.costMinor!, ...(l.retailMinor !== undefined ? { retailMinor: l.retailMinor } : {}), ...(l.code ? { supplierCode: l.code } : {}) });
  const make = (rows: SupplierPriceRow[]): SupplierPriceInput => ({ supplierId: input.supplierId, effectiveFrom: input.effectiveFrom, source: "list", currency: "ZAR", ...(input.listName ? { listName: input.listName } : {}), rows });
  const known = input.lines.filter((l) => l.itemId !== undefined); if (known.length) await planSupplierPrices(env, make(known.map((l) => price(l, l.itemId!))));
  const taken = new Set(((await env.OFFICE_DB.prepare("SELECT sku FROM eng_item").all<{ sku: string }>()).results ?? []).map((r) => r.sku.toLowerCase())), items: Array<{ at: number; item: ItemInput }> = [];
  for (const [at, l] of input.lines.entries()) {
    if (l.name === undefined) continue; const first = l.code ?? slug(l.name); let sku = first; for (let n = 2; taken.has(sku.toLowerCase()); n++) sku = `${first.slice(0, 35)}-${n}`; taken.add(sku.toLowerCase());
    items.push({ at, item: { sku, name: l.name, unit: l.unit, preferredSupplierId: input.supplierId, ...(l.pack ? { units: [l.pack] } : {}) } });
  }
  return { supplierName: sup.name, items, pricesFor: (ids) => make(input.lines.map((l, at) => price(l, l.itemId ?? ids.get(at)!))) };
}
