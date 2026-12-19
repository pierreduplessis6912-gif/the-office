// UNITS OF MEASURE (docs/decisions/inventory-units.md). Pure: no database. An item has ONE stock unit and the ledger only ever holds thousandths of it. A person may name another unit of the item's (a roll, a tin, a 6 m length) with a factor (how many stock units one of it holds, in millionths); the engine converts ONCE at the edge, rounds to the nearest thousandth (half up), and records what was entered, the factor and the rounding left over, so every converted figure can be rebuilt from its own record.
export const UNIT_CODES: Readonly<Record<string, string>> = {
  // UN/ECE Recommendation 20 common codes, each confirmed against a published code list on 2026-12-19. Add a code only from the published list, never from memory.
  MTR: "metre", MTK: "square metre", MTQ: "cubic metre", LTR: "litre", MLT: "millilitre", KGM: "kilogram", GRM: "gram", TNE: "tonne", CMT: "centimetre", MMT: "millimetre", C62: "one", H87: "piece", HUR: "hour",
};
export interface UnitDef { name: string; code?: string; factorMicro: number }
/** What a person typed, kept beside what it became. `roundingMicro` is quantityMilli * factorMicro - (converted thousandths * 1,000,000): what rounding added (negative) or took off (positive), so the exact figure is (converted * 1,000,000 + roundingMicro) / 1,000,000 thousandths. */
export interface Entered { unit: string; quantityMilli: number; factorMicro: number; roundingMicro: number; unitCostMinor?: number; costRoundingMicro?: number }

const MAX_QTY = 1_000_000_000_000, MAX_FACTOR = 1_000_000_000_000, MAX_UNITS = 8;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

export function checkUnitCode(v: unknown, label: string): Checked<string> {
  if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(UNIT_CODES, v)) return { ok: false, reason: `${label} must be one of the standard unit codes: ${Object.entries(UNIT_CODES).map(([c, n]) => `${c} (${n})`).join(", ")}` };
  return { ok: true, value: v };
}

/** Reads `unitCode` and `units` off an item request into [out]; null clears the code and [] clears the list when [clearable]. Returns the reason it is wrong, or null. */
export function readUnitCard(v: Record<string, unknown>, out: { unitCode?: string | null; units?: UnitDef[] }, clearable: boolean, stockUnit: string | undefined): string | null {
  if (v.unitCode !== undefined) {
    if (v.unitCode === null && clearable) out.unitCode = null;
    else { const c = checkUnitCode(v.unitCode, "unitCode"); if (!c.ok) return c.reason; out.unitCode = c.value; }
  }
  if (v.units !== undefined) {
    if (!Array.isArray(v.units) || v.units.length > MAX_UNITS || (!clearable && v.units.length === 0)) return `units must be a list of 1 to ${MAX_UNITS} other units${clearable ? " (an empty list clears them)" : ""}`;
    const seen = new Set<string>(); const list: UnitDef[] = [];
    for (const x of v.units) {
      if (!isObj(x)) return "each unit must be an object {name, factorMicro, code?}";
      const stray = Object.keys(x).find((k) => !["name", "factorMicro", "code"].includes(k)); if (stray) return `${stray} is not a field of a unit`;
      if (typeof x.name !== "string" || !x.name.trim() || x.name.trim().length > 30) return "a unit's name must be 1 to 30 characters";
      const name = x.name.trim().replace(/\s+/g, " ");
      if (!whole(x.factorMicro, 1, MAX_FACTOR)) return "a unit's factorMicro must be a whole number of millionths, at least 1 (how many stock units one of it holds)";
      const key = name.toLowerCase();
      if (seen.has(key)) return `there are two units called ${name}`; seen.add(key);
      if (stockUnit !== undefined && key === stockUnit.toLowerCase()) return `${name} is the stock unit itself: list only the other units`;
      const def: UnitDef = { name, factorMicro: x.factorMicro };
      if (x.code !== undefined) { const c = checkUnitCode(x.code, "a unit's code"); if (!c.ok) return c.reason; def.code = c.value; }
      list.push(def);
    }
    out.units = list;
  }
  return null;
}

/** Round half up of n/d for non-negative n and positive d, exactly. */
const divRound = (n: bigint, d: bigint): bigint => (2n * n + d) / (2n * d);

/** [enteredMilli] of a unit holding [factorMicro] millionths of the stock unit, as whole thousandths of the stock unit, with the rounding recorded. */
export function convertQuantity(enteredMilli: number, factorMicro: number): Checked<{ stockMilli: number; roundingMicro: number }> {
  const n = BigInt(enteredMilli) * BigInt(factorMicro);
  const stock = divRound(n, 1_000_000n);
  if (stock < 1n) return { ok: false, reason: "that quantity is smaller than one thousandth of the item's own unit, so it cannot be recorded" };
  if (stock > BigInt(MAX_QTY)) return { ok: false, reason: "that quantity is too large" };
  return { ok: true, value: { stockMilli: Number(stock), roundingMicro: Number(n - stock * 1_000_000n) } };
}
/** A cost per entered unit as a cost per stock unit (whole cents), with the rounding recorded the same way: cost * 1,000,000 - converted * factor. */
export function convertCost(costPerEnteredMinor: number, factorMicro: number): { stockCostMinor: number; costRoundingMicro: number } {
  const n = BigInt(costPerEnteredMinor) * 1_000_000n, f = BigInt(factorMicro);
  const stock = divRound(n, f);
  return { stockCostMinor: Number(stock), costRoundingMicro: Number(n - stock * f) };
}

/** Reads the unit fields of a stock request ({inUnit} when a person names a unit; {entered} when the engine already converted it). Both together are refused. */
export function readUnitInput(v: Record<string, unknown>, at = ""): Checked<{ inUnit?: string; entered?: Entered }> {
  const out: { inUnit?: string; entered?: Entered } = {};
  if (v.inUnit !== undefined) {
    if (typeof v.inUnit !== "string" || !v.inUnit.trim() || v.inUnit.trim().length > 30) return { ok: false, reason: `${at}inUnit must be the name of one of the item's units` };
    out.inUnit = v.inUnit.trim().replace(/\s+/g, " ");
  }
  if (v.entered !== undefined) {
    const e = v.entered;
    if (!isObj(e) || Object.keys(e).some((k) => !["unit", "quantityMilli", "factorMicro", "roundingMicro", "unitCostMinor", "costRoundingMicro"].includes(k))) return { ok: false, reason: `${at}entered must be the record the engine made of a conversion` };
    if (typeof e.unit !== "string" || !e.unit || !whole(e.quantityMilli, 1, MAX_QTY) || !whole(e.factorMicro, 1, MAX_FACTOR) || !whole(e.roundingMicro, -500_000, 500_000)) return { ok: false, reason: `${at}entered is not a valid record of a conversion` };
    const rec: Entered = { unit: e.unit, quantityMilli: e.quantityMilli, factorMicro: e.factorMicro, roundingMicro: e.roundingMicro };
    if (e.unitCostMinor !== undefined) { if (!whole(e.unitCostMinor, 0, MAX_QTY) || !whole(e.costRoundingMicro, -MAX_FACTOR, MAX_FACTOR)) return { ok: false, reason: `${at}entered has an invalid cost record` }; rec.unitCostMinor = e.unitCostMinor; rec.costRoundingMicro = e.costRoundingMicro; }
    out.entered = rec;
  }
  if (out.inUnit !== undefined && out.entered !== undefined) return { ok: false, reason: `${at}name a unit (inUnit) or give the engine's record of one (entered), not both` };
  return { ok: true, value: out };
}

/** Which unit of an item a name or code means: "stock" for the item's own unit (by label or code), the unit's size, or null when the item has no such unit. A code shared by two of the item's units means neither (it is not a guess). */
export function resolveUnit(item: { unit: string; card: { unitCode: string | null; units: UnitDef[] } }, name: string): { factorMicro: number; unitName: string } | "stock" | null {
  const want = name.trim().toLowerCase();
  if (want === item.unit.toLowerCase() || (item.card.unitCode !== null && want === item.card.unitCode.toLowerCase())) return "stock";
  const byName = item.card.units.find((u) => u.name.toLowerCase() === want);
  if (byName) return { factorMicro: byName.factorMicro, unitName: byName.name };
  const byCode = item.card.units.filter((u) => u.code !== undefined && u.code.toLowerCase() === want);
  return byCode.length === 1 ? { factorMicro: byCode[0].factorMicro, unitName: byCode[0].name } : null;
}
export const unitsOf = (item: { unit: string; card: { units: UnitDef[] } }): string => [item.unit, ...item.card.units.map((u) => u.name)].join(", ");

/** A price per stock unit as a price per [factorMicro] stock units (what one roll costs when a metre does), whole cents, half up. The rounding is shown beside it: priceRoundingMicro = price x factor - result x 1,000,000. Derived each time it is asked for, never stored, so the price list stays one figure per item. */
export function priceInUnit(pricePerStockMinor: number, factorMicro: number): { priceMinor: number; priceRoundingMicro: number } {
  const n = BigInt(pricePerStockMinor) * BigInt(factorMicro), p = divRound(n, 1_000_000n);
  return { priceMinor: Number(p), priceRoundingMicro: Number(n - p * 1_000_000n) };
}
