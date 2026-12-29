// "Midlands click from Umvoti is the same sort of thing as Tides click from Berg River" (docs/decisions/same-sort.md), declared as data like every other entry (speech.ts). The model says only which two things were named; which products those are is worked out here from the price lists, and where the words leave a choice the person is asked. It is only proposed.
import type { Env } from "../types";
import { TOLD_NOT } from "./job-speech";
import { near } from "./names";
import { allProfiles } from "./parties";
import { rangesOf, tokensOf, type Range } from "./ranges";
import { allSorts, offersOf, type SortInput } from "./sorts";
import { askInstead, type Speech } from "./speech";

const ask = (m: string) => askInstead("invalid_input", m), FILLER = new Set("our your their the a an from by at same sort kind thing things stuff product products range ranges as is are one ones that this those and other".split(" "));
interface Heard { label: string; itemIds: number[]; supplierId: number | null }
/** What a few words stand for: a sort that is already there, one range of one supplier, or what to ask. */
async function heardAs(env: Env, said: string, ranges: readonly Range[]): Promise<Heard | { choose: string[] }> {
  const suppliers = (await allProfiles(env)).filter((p) => p.roles.includes("supplier")), words = tokensOf(said.replace(/['’]s\b/g, "")).filter((t) => !FILLER.has(t.word)), sort = (await allSorts(env)).find((s) => s.name.toLowerCase() === said.trim().toLowerCase()); if (sort) return { label: sort.name, itemIds: sort.itemIds, supplierId: null };
  const known = new Set(ranges.flatMap((r) => r.offers.flatMap((o) => tokensOf(o.name).map((t) => t.word))));
  const who = suppliers.filter((s) => words.some((w) => !known.has(w.word) && near(w.raw, [s]).sure.length > 0)), of = who.length === 1 ? who[0].id : null, left = words.filter((w) => w.size || known.has(w.word)); if (!left.length) return { choose: [] };
  const fits = (r: Range): boolean => left.every((w) => (w.size ? r.sizes.some((z) => z.n === w.size!.n && (z.u === w.size!.u || w.size!.u === "")) : r.words.includes(w.word))), mine = ranges.filter((r) => of === null || r.supplierId === of);
  let hit = mine.filter(fits); if (!hit.length) hit = mine.flatMap((r) => { const o = r.offers.filter((x) => left.every((w) => tokensOf(x.name).some((t) => t.word === w.word))); return o.length ? [{ ...r, label: o.length === 1 ? o[0].name : r.label, offers: o }] : []; });
  if (hit.length > 1) { const least = Math.min(...hit.map((r) => r.words.length)), plain = hit.filter((r) => r.words.length === least); if (plain.length === 1 && plain[0].words.length === left.filter((w) => !w.size).length) hit = plain; }   // "Midlands click" is Midlands, not Midlands Plus
  if (hit.length !== 1) return { choose: hit.slice(0, 4).map((r) => `${r.label} from ${suppliers.find((s) => s.id === r.supplierId)?.name ?? "somebody"}`) };
  return { label: hit[0].label, itemIds: hit[0].offers.map((o) => o.itemId), supplierId: hit[0].supplierId };
}

export const SORT_SPEECH: readonly Speech[] = [
  { id: "item.sort.set", tryIt: { say: "Their foam underlay is the same sort of thing as ours from the other supplier", after: "product" }, notWhen: [TOLD_NOT, /\?\s*$/, /^\s*(?:is|are|which|what|does|do)\b/i, /\b(?:not|isn'?t|aren'?t|never|no longer)\b/i], mustSay: /\b(?:same|alike|equivalent|equal|interchangeable|like for like)\b/i,
    describes: "Two products or RANGES of different suppliers are THE SAME SORT of thing, so that their prices may be compared (\"Midlands click from Umvoti is the same as Tides click from Berg River\"). It is only proposed; a person approves it. Not for comparing two suppliers (insight.suppliers is).",
    arguments: { one: "the first product or range, in the person's words, with whose it is if they said", other: "the second one, the same way", name: "what to call the two together, only if the person gave a name" },
    slots: { one: { kind: "text", param: "one", max: 120 }, other: { kind: "text", param: "other", max: 120 }, name: { kind: "text", param: "name", max: 80, optional: true } },
    write: { build: async (v, c): Promise<SortInput | ReturnType<typeof askInstead>> => {
      const ranges = rangesOf(await offersOf(c.env)), pair: Heard[] = [];
      for (const said of [String(v.one), String(v.other)]) { const h = await heardAs(c.env, said, ranges); if ("choose" in h) return ask(h.choose.length ? `Which do you mean by "${said.trim()}": ${h.choose.join(", or ")}?` : `No supplier has anything called "${said.trim()}" on a list or a delivery. What is it called there?`); pair.push(h); }
      const [a, b] = pair; if (a.itemIds.some((i) => b.itemIds.includes(i))) return ask(`Both of those are ${a.label}. What is the other one called?`);
      const sorts = await allSorts(c.env), into = sorts.find((s) => a.itemIds.every((i) => s.itemIds.includes(i))) ?? sorts.find((s) => b.itemIds.every((i) => s.itemIds.includes(i))), shared = tokensOf(a.label).filter((t) => tokensOf(b.label).some((x) => x.word === t.word)).map((t) => t.raw).join(" "), own = typeof v.name === "string" && c.text.toLowerCase().includes(v.name.trim().toLowerCase()) ? v.name.trim() : null;
      const base = own ?? into?.name ?? (shared ? shared[0].toUpperCase() + shared.slice(1) : a.label), name = sorts.some((s) => s.id !== into?.id && s.name.toLowerCase() === base.toLowerCase()) ? a.label : base;
      return { ...(into ? { sortId: into.id } : {}), name: name.slice(0, 80), itemIds: [...new Set([...(into?.itemIds ?? []), ...a.itemIds, ...b.itemIds])] };
    } } },
];
