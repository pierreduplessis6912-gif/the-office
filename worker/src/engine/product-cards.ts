// The approval cards of a supplier's price list (price-list.ts) and of what goes with a product (product-systems.ts), in the words a person would use: "R300.00 a roll of 15 m², new", "1 roll for every 15 m²".
import type { Env } from "../types";
import type { PriceListInput } from "./price-list";
import type { SystemInput } from "./product-systems";
import { itemProfile } from "./stock";
import { inForce, supplierPriceHistory } from "./supplier-prices";

type Line = { label: string; value: string };
const SHOWN = 40;
const unitWord = (u: string): string => (u === "m2" ? "m²" : u === "m3" ? "m³" : /^[A-Z][a-z]+$/.test(u) ? u.toLowerCase() : u);
const many = (u: string, milli: number): string => { const w = unitWord(u); return milli === 1000 || !/^[a-z]{3,}$/.test(w) || w === "each" || w.endsWith("s") ? w : /(?:x|ch|sh)$/.test(w) ? `${w}es` : `${w}s`; };
const amount = (milli: number): string => String(milli / 1000);
const a = (u: string): string => (u === "each" ? "each" : `a ${unitWord(u)}`);

export async function priceListCard(env: Env, p: PriceListInput, supplier: string, money: (minor: number) => string, day: (iso: string) => string): Promise<Line[]> {
  const fresh = p.lines.filter((l) => l.itemId === undefined).length, out: Line[] = [{ label: "Supplier", value: supplier }, ...(p.listName ? [{ label: "List", value: p.listName }] : []), { label: "Prices from", value: day(p.effectiveFrom) }, { label: "New products", value: fresh ? String(fresh) : "None" }, { label: "Products you have", value: p.lines.length - fresh ? String(p.lines.length - fresh) : "None" }];
  const was = inForce(await supplierPriceHistory(env, { supplierId: p.supplierId }));
  for (const l of p.lines.slice(0, SHOWN)) {
    const item = l.itemId === undefined ? null : await itemProfile(env, l.itemId), per = l.pricedPer ?? l.unit, old = item ? was.find((w) => w.itemId === item.id && w.unit.toLowerCase() === per.toLowerCase())?.costMinor : undefined;
    const holds = l.pack ? (l.pricedPer ? ` of ${amount(l.pack.factorMicro / 1000)} ${unitWord(l.unit)}` : `, ${amount(l.pack.factorMicro / 1000)} ${unitWord(l.unit)} in a ${unitWord(l.pack.name)}`) : "";
    out.push({ label: item?.name ?? l.name ?? `#${l.itemId}`, value: `${money(l.costMinor ?? 0)} ${a(per)}${holds}${item ? (old === undefined || old === null ? ", first price" : old === l.costMinor ? ", unchanged" : `, was ${money(old)}`) : ", new"}${l.retailMinor ? `, they suggest ${money(l.retailMinor)}` : ""}${l.code ? `, code ${l.code}` : ""}` });
  }
  if (p.lines.length > SHOWN) out.push({ label: "And", value: `${p.lines.length - SHOWN} more, not listed here (${p.lines.length} in all)` });
  return out;
}

export async function systemCard(env: Env, p: SystemInput): Promise<Line[]> {
  const main = await itemProfile(env, p.itemId), mine = main?.unit ?? "each", out: Line[] = [{ label: "Product", value: main?.name ?? `#${p.itemId}` }, { label: "Extra for cutting", value: p.wastagePercent ? `${p.wastagePercent}%` : "None" }];
  if (!p.companions.length) out.push({ label: "Goes with it", value: "Nothing" });
  for (const c of p.companions) {
    const item = await itemProfile(env, c.itemId), unit = c.unit ?? item?.unit ?? "each", r = c.rule, some = (milli: number) => (unit === "each" ? amount(milli) : `${amount(milli)} ${many(unit, milli)}`);
    out.push({ label: item?.name ?? `#${c.itemId}`, value: r.kind === "coverage" ? `${some(1000)} for every ${amount(r.coverageMilli)} ${many(mine, r.coverageMilli)}` : r.kind === "per_main" ? `${some(r.perMainMilli)} for every ${mine === "each" ? "one" : unitWord(mine)}` : `${some(r.quantityMilli)} on every job` });
  }
  return out;
}
