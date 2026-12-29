// WHICH PRODUCTS OF ONE SUPPLIER ARE ONE RANGE, and which ranges of two suppliers look like the same sort of thing (docs/decisions/same-sort.md). A price list says "Savanna Natural Oak laminate 8mm" and "Savanna Kiaat laminate 8mm": one board in many colours. Read from the names alone, for any trade: the words that change while the
// rest of the name, the unit and nearly the price stay the same are the colour or finish. Nothing here is a fact: it only decides what a person is ASKED (sorts.ts).
export interface Offer { itemId: number; name: string; unit: string; supplierId: number; /** cents for one stock unit, today */ costMinor: number }
export interface Size { n: number; u: string }
export interface Range { supplierId: number; unit: string; label: string; offers: Offer[]; words: string[]; sizes: Size[]; costMinor: number }
interface Token { raw: string; word: string; size: Size | null }

const UNIT: Record<string, string> = { mm: "mm", cm: "cm", m: "m", l: "l", lt: "l", ltr: "l", litre: "l", litres: "l", liter: "l", liters: "l", ml: "ml", kg: "kg", kgs: "kg", g: "g", "%": "%" };
/** A name as its words and its sizes: "5 mm", "5mm" and "5,0 mm" are one size. */
export function tokensOf(name: string): Token[] {
  const out: Token[] = [];
  for (const m of name.replace(/(\d)\s+(?=(?:mm|cm|m|ml|l|lt|ltr|lit(?:re|er)s?|kgs?|g|%)(?![a-z0-9]))/gi, "$1").matchAll(/[\p{L}\p{N}][\p{L}\p{N}.,%'’-]*/gu)) {
    const raw = m[0].replace(/[.,'’-]+$/, ""), low = raw.toLowerCase(), s = /^(\d+(?:[.,]\d+)?)([a-z%]*)$/.exec(low);
    if (s && (s[2] === "" || UNIT[s[2]])) out.push({ raw, word: low, size: { n: Number(s[1].replace(",", ".")), u: s[2] === "" ? "" : UNIT[s[2]] } });
    else { const w = low.replace(/[^\p{L}\p{N}]/gu, ""); if (w && !["the", "and", "for", "with", "of", "in", "per"].includes(w)) out.push({ raw, word: w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w, size: null }); }
  }
  return out;
}
const middle = (l: number[]): number => { const s = [...l].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] ?? 0; };
const NEAR_PRICE = 0.12, SPAN = 3;

/** The ranges of every supplier. A product that is like no other is a range of its own. */
export function rangesOf(offers: readonly Offer[]): Range[] {
  const read = offers.map((o) => ({ o, t: tokensOf(o.name) }));
  const spans = (r: (typeof read)[number], not: ReadonlySet<string>): Array<{ key: string; from: number; to: number }> => {
    const out: Array<{ key: string; from: number; to: number }> = [];
    for (let i = 0; i < r.t.length; i++) for (let j = i; j < Math.min(r.t.length, i + SPAN); j++) {
      const cut = r.t.slice(i, j + 1); if (cut.some((x) => x.size || not.has(x.word))) break;
      const rest = [...r.t.slice(0, i), ...r.t.slice(j + 1)]; if (!rest.some((x) => !x.size)) continue;
      out.push({ key: `${r.o.supplierId}|${r.o.unit}|${r.t.slice(0, i).map((x) => x.word).join(" ")}*${r.t.slice(j + 1).map((x) => x.word).join(" ")}`, from: i, to: j });
    }
    return out;
  };
  const group = (not: ReadonlySet<string>) => {
    const by = new Map<string, number[]>(); const cuts = read.map((r) => spans(r, not));
    cuts.forEach((l, i) => { for (const c of l) by.set(c.key, [...(by.get(c.key) ?? []), i]); });
    const good = (key: string): number => { const l = by.get(key) ?? []; return l.length >= 3 ? l.length : 0; };
    return cuts.map((l) => l.filter((c) => good(c.key) > 0).sort((a, b) => (a.to - a.from) - (b.to - b.from) || good(b.key) - good(a.key))[0] ?? null);   // the least that has to change: "Blockout Charcoal" and "Translucent Slate" are two blinds, not one in 32 colours
  };
  // words that stay put in a large range (vinyl, click) are what a thing IS, never its colour: "Vinyl adhesive 5L" and "Carpet adhesive 5L" are not one adhesive in two colours
  const first = group(new Set()), size = new Map<string, number>(); for (const c of first) if (c) size.set(c.key, (size.get(c.key) ?? 0) + 1);
  const kind = new Set<string>(); first.forEach((c, i) => { if (c && size.get(c.key)! >= 5) read[i].t.forEach((x, n) => { if (!x.size && (n < c.from || n > c.to)) kind.add(x.word); }); });
  const cut = group(kind), sets = new Map<string, number[]>(); cut.forEach((c, i) => { const k = c ? c.key : `one|${i}`; sets.set(k, [...(sets.get(k) ?? []), i]); });
  const out: Range[] = [];
  const add = (l: number[], c: { from: number; to: number } | null): void => {
    const lead = read[l[0]], keep = c ? lead.t.filter((_x, n) => n < c.from || n > c.to) : lead.t;
    out.push({ supplierId: lead.o.supplierId, unit: lead.o.unit, label: c ? keep.map((x) => x.raw).join(" ") : lead.o.name, offers: l.map((i) => read[i].o), words: [...new Set(keep.filter((x) => !x.size).map((x) => x.word))], sizes: keep.flatMap((x) => (x.size ? [x.size] : [])), costMinor: middle(l.map((i) => read[i].o.costMinor)) });
  };
  for (const l of sets.values()) for (let left = l; left.length;) {   // one name at two prices is two ranges
    const at = middle(left.map((i) => read[i].o.costMinor)), same = left.filter((i) => Math.abs(read[i].o.costMinor - at) <= at * NEAR_PRICE);
    add(same, same.length > 1 ? cut[same[0]] : null); left = left.filter((i) => !same.includes(i));
  }
  // "Savanna Oak laminate 8mm" and "Savanna laminate 8mm" are one board: the first only kept a word its nine colours share
  out.sort((a, b) => a.words.length - b.words.length || b.offers.length - a.offers.length);
  const whole: Range[] = [];
  for (const r of out) {
    const name = new Set(tokensOf(r.offers[0].name).map((t) => t.word)), into = whole.find((w) => w.offers.length >= 3 && w.supplierId === r.supplierId && w.unit === r.unit && w.words.every((x) => name.has(x)) && w.words.length < tokensOf(r.offers[0].name).filter((t) => !t.size).length && w.sizes.length === r.sizes.length && w.sizes.every((x, n) => x.n === r.sizes[n].n && x.u === r.sizes[n].u) && Math.abs(w.costMinor - r.costMinor) <= w.costMinor * NEAR_PRICE);
    if (into) into.offers.push(...r.offers); else whole.push(r);
  }
  return whole;
}

/** Two sizes of one kind that differ: 8 mm is not 12 mm, and a 5 litre tub is not a 20 litre one. A size only one of them gives is no answer either way. */
export const sizesDiffer = (a: readonly Size[], b: readonly Size[]): boolean => [...new Set(a.map((x) => x.u))].some((u) => { const x = a.filter((s) => s.u === u).map((s) => s.n), y = b.filter((s) => s.u === u).map((s) => s.n); return u !== "" && y.length > 0 && !x.some((n) => y.includes(n)); });
export const sizesSame = (a: readonly Size[], b: readonly Size[]): boolean => a.some((x) => b.some((y) => x.n === y.n && (x.u === y.u || x.u === "" || y.u === "")));

export interface Alike { a: Range; b: Range; score: number; name: string; /** Neither name rules it out, but only one of them gives a size. */ sizeUnsaid: boolean }
/** Ranges of different suppliers that may be the same sort: the same unit, no size against it, about the same money, and the same words for what it is. A word only one supplier uses (a brand) counts neither for nor against, and is shown to the person. */
export function alike(ranges: readonly Range[], between?: ReadonlySet<number>): Alike[] {
  const who = new Map<string, Set<number>>(), often = new Map<string, number>(); for (const r of ranges) for (const w of r.words) { who.set(w, (who.get(w) ?? new Set()).add(r.supplierId)); often.set(w, (often.get(w) ?? 0) + 1); }
  const weight = (w: string): number => Math.log(1 + ranges.length / (often.get(w) ?? 1)), out: Alike[] = [];
  for (const [i, a] of ranges.entries()) for (const b of ranges.slice(i + 1)) {
    if (a.supplierId === b.supplierId || a.unit !== b.unit || (between && !(between.has(a.supplierId) && between.has(b.supplierId)))) continue;
    if (a.costMinor > b.costMinor * 2 || b.costMinor > a.costMinor * 2 || sizesDiffer(a.sizes, b.sizes)) continue;
    const x = a.words.filter((w) => who.get(w)!.size > 1), y = b.words.filter((w) => who.get(w)!.size > 1), both = x.filter((w) => y.includes(w)); if (!both.length) continue;
    const sum = (l: string[]): number => l.reduce((n, w) => n + weight(w), 0), score = sum(both) / sum([...new Set([...x, ...y])]); if (score < 0.6) continue;
    const size = sizesSame(a.sizes, b.sizes), odd = a.words.length + b.words.length - x.length - y.length, shared = tokensOf(a.label).filter((t) => (t.size ? sizesSame([t.size], b.sizes) : both.includes(t.word))).map((t) => t.raw).join(" ").trim();
    out.push({ a, b, score: score + (size ? 0.2 : 0) - odd * 0.01 - Math.abs(Math.log(a.costMinor / b.costMinor)) * 0.2, name: (shared[0]?.toUpperCase() ?? "") + shared.slice(1), sizeUnsaid: !size && a.sizes.length + b.sizes.length > 0 });
  }
  return out.sort((p, q) => q.score - p.score);
}
