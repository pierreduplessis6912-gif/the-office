// The doors of "the same sort of thing" (sorts.ts has the rules): the held request that records a sort, the read with what is remembered and what looks alike, the words of its card, and the member's own "no".
import type { CapabilityContract } from "../capability-contract";
import type { Env } from "../types";
import { businessToday, type ReadCapability } from "./capabilities";
import { EngineError } from "./errors";
import { recordNotAlike, recordSort } from "./facts";
import { allProfiles } from "./parties";
import { itemProfile } from "./stock";
import { allSorts, checkNotAlike, checkSortInput, offersOf, planSort, sortAsks, type SortInput } from "./sorts";

export const itemSortSet: CapabilityContract<SortInput> = {
  id: "item.sort.set", heldType: "engine.item.sort", label: "Saying which products are the same sort", requires: [], permissions: ["stock.manage"], version: 1, recordsExecution: true,
  validate(payload) { return checkSortInput(payload); },
  async check(env, v) { await planSort(env, v); },
  async execute(env, v, c) { return recordSort(env, v, { actorEmail: c.actorEmail, approvedBy: c.actorEmail, captureId: c.captureId ?? null, proposalId: c.actionId, contract: "item.sort.set", contractVersion: 1 }); },
};

const perUnit = (u: string): string => (u === "m2" ? "m²" : u.toLowerCase());
/** Whose products they are: by supplier, with what they cost. One product two suppliers list stands under both. */
async function bySupplier(env: Env, itemIds: readonly number[]): Promise<Array<{ supplierId: number | null; supplier: string; items: Array<{ id: number; name: string }>; fromMinor: number; toMinor: number }>> {
  const names = new Map((await allProfiles(env)).map((p) => [p.id, p.name])), offers = (await offersOf(env)).filter((o) => itemIds.includes(o.itemId)), out = new Map<number, typeof offers>(); for (const o of offers) out.set(o.supplierId, [...(out.get(o.supplierId) ?? []), o]);
  const l = [...out].map(([id, os]) => { const c = os.map((o) => Math.round(o.costMinor)); return { supplierId: id as number | null, supplier: names.get(id) ?? `Supplier ${id}`, items: os.map((o) => ({ id: o.itemId, name: o.name })), fromMinor: Math.min(...c), toMinor: Math.max(...c) }; });
  const bare = itemIds.filter((i) => !offers.some((o) => o.itemId === i)), rest = await Promise.all(bare.map(async (i) => ({ id: i, name: (await itemProfile(env, i))?.name ?? `#${i}` })));
  return rest.length ? [...l, { supplierId: null, supplier: "Nobody's price known", items: rest, fromMinor: 0, toMinor: 0 }] : l;
}
/** The approval card: the name, then each supplier's products and what they charge, so that a wrong one is seen before it counts. */
export async function sortCard(env: Env, v: SortInput, money: (minor: number) => string): Promise<Array<{ label: string; value: string }>> {
  const old = v.sortId === undefined ? null : (await allSorts(env)).find((s) => s.id === v.sortId) ?? null; if (v.off) return [{ label: "Sort", value: old?.name ?? `#${v.sortId}` }, { label: "From now on", value: "These are different things again" }];
  const out = [{ label: "Sort", value: v.name! }], unit = (await itemProfile(env, v.itemIds![0]))?.unit ?? "each"; if (old && old.name !== v.name) out.push({ label: "It was called", value: old.name });
  for (const s of await bySupplier(env, v.itemIds!)) {
    out.push({ label: s.supplier, value: `${s.items.slice(0, 3).map((i) => i.name).join("; ")}${s.items.length > 3 ? `; and ${s.items.length - 3} more` : ""}` });
    if (s.supplierId !== null) out.push({ label: "They charge", value: `${s.fromMinor === s.toMinor ? money(s.fromMinor) : `${money(s.fromMinor)} to ${money(s.toMinor)}`} for ${unit === "each" ? "one" : `one ${perUnit(unit)}`}, before VAT` });
  }
  if (old) { const gone = old.itemIds.filter((i) => !v.itemIds!.includes(i)).length, more = v.itemIds!.filter((i) => !old.itemIds.includes(i)).length; if (more) out.push({ label: "Added", value: `${more} ${more === 1 ? "product" : "products"}` }); if (gone) out.push({ label: "Taken out", value: `${gone} ${gone === 1 ? "product" : "products"}` }); }
  return out;
}

const MOST_ASKED = 12;
export const itemSortsFind: ReadCapability<{ supplierId?: number; otherId?: number; brief?: boolean }> = {
  id: "item_sorts.find", label: "Which products are the same sort", permissions: ["stock.manage", "stock.value"],
  validate(p) {
    if (typeof p !== "object" || p === null || Array.isArray(p)) return { ok: false, reason: "the request must be an object" }; const v = p as Record<string, unknown>, stray = Object.keys(v).find((k) => !["supplierId", "otherId", "brief"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
    for (const k of ["supplierId", "otherId"]) if (v[k] !== undefined && !(typeof v[k] === "number" && Number.isSafeInteger(v[k]) && (v[k] as number) >= 1)) return { ok: false, reason: `${k} must be a record number` };
    if (v.brief !== undefined && typeof v.brief !== "boolean") return { ok: false, reason: "brief must be true or false" };
    return (v.supplierId === undefined) !== (v.otherId === undefined) ? { ok: false, reason: "name two suppliers, or none" } : { ok: true, value: v as { supplierId?: number; otherId?: number; brief?: boolean } };
  },
  async run(env, _viewer, v) {
    const asks = await sortAsks(env, businessToday(), v.supplierId !== undefined ? [v.supplierId, v.otherId!] : undefined), sorts = await Promise.all((await allSorts(env)).map(async (s) => ({ ...s, from: await bySupplier(env, s.itemIds) })));
    if (v.brief) return { measure: "item_sorts", sorts: sorts.map((s) => ({ name: s.name, unit: s.unit, from: s.from.map((f) => ({ supplier: f.supplier, products: f.items.length, fromMinor: f.fromMinor, toMinor: f.toMinor })) })), looksAlike: asks.slice(0, MOST_ASKED).map((a) => ({ sides: a.sides.map((x) => ({ supplier: x.supplier, range: x.label, products: x.items.length, fromMinor: x.fromMinor, toMinor: x.toMinor })) })), askCount: asks.length, note: "Nothing counts as the same sort until a person has said so.", derivedBy: "sorts.sortAsks" };
    return { measure: "item_sorts", sorts, asks: asks.slice(0, MOST_ASKED), askCount: asks.length, note: "Nothing counts as the same sort until a person has said so.", derivedBy: "sorts.sortAsks" };
  },
};

/** POST /engine/sorts/no {a, b}. */
export async function sayNotAlike(env: Env, actorEmail: string | null, body: unknown): Promise<{ eventId: number }> {
  const v = checkNotAlike(body); if (!v.ok) throw new EngineError("invalid_input", v.reason);
  for (const id of [...v.value.a, ...v.value.b]) if (!(await itemProfile(env, id))) throw new EngineError("not_found", "One of those products is not on the books.");
  return recordNotAlike(env, v.value, { actorEmail, contract: "item.sort.no", contractVersion: 1 });
}
