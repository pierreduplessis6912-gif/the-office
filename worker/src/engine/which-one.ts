// "WHICH ONE DO YOU MEAN?", AND THEN GOING ON (docs/decisions/orb-ask.md, "Which one, and then?"). Pierre, 2026-12-30: "do a quote for 50 m2 laminate for nkosi" asked which Nkosi, "with no option for this is a new nkosi", and choosing Thandi opened her page "and then nothing further happens to the quote".
// So the question carries what was asked for ([WhichOne]): the sentence as it was said and as it was read, and the name that fits several. The answer (a tap, or the next thing said) finishes that same sentence; no model reads it again. It is a hint from the asking screen and gives no rights: every name, amount and permission in it is checked again exactly as the first time, and a change is still only held.
import { checkName } from "./parties";

export interface WhichOne { text: string; capability: string; arguments: Record<string, unknown>; name: string; /** It may be somebody who is not on the books yet. */ canBeNew: boolean; answering?: unknown; meant?: unknown }
/** The answer: one that is there, or somebody new by this name. */
export type Picked = { name: string; id: number } | { name: string; isNew: true; newName?: string };
export interface Picking { which: WhichOne; id?: number; newName?: string; isNew?: true }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v), short = (v: unknown, max: number): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max;
/** What the screen sent back, or null when it is not one of ours. */
export function pickingFrom(v: unknown): Picking | null {
  if (!isObj(v) || !isObj(v.which) || JSON.stringify(v).length > 12_000) return null; const w = v.which;
  if (!short(w.text, 2000) || !short(w.capability, 60) || !isObj(w.arguments) || !short(w.name, 80)) return null;
  if (v.id !== undefined && !(typeof v.id === "number" && Number.isSafeInteger(v.id) && v.id > 0)) return null; if (v.newName !== undefined && !(short(v.newName, 80) && checkName(v.newName).ok)) return null;
  return { which: { text: w.text, capability: w.capability, arguments: w.arguments, name: w.name, canBeNew: w.canBeNew === true, ...(isObj(w.answering) ? { answering: w.answering } : {}), ...(isObj(w.meant) ? { meant: w.meant } : {}) }, ...(v.id !== undefined ? { id: v.id as number } : {}), ...(v.newName !== undefined ? { newName: (v.newName as string).trim(), isNew: true as const } : v.isNew === true ? { isNew: true as const } : {}) };
}
const words = (s: string): string[] => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
const COUNT: Record<string, number> = { first: 0, "1st": 0, second: 1, "2nd": 1, third: 2, "3rd": 2, fourth: 3, "4th": 3 };
/** The answer in words: "Thandi", "the second one", "a new one", "it's a new customer, Sipho Nkosi". Null when it is something else that is being said, and then it is read like any other sentence. */
export function pickedBy(said: string, w: Pick<WhichOne, "name" | "canBeNew">, among: ReadonlyArray<{ id: number; name: string }>): Picked | null {
  const t = words(said); if (!t.length || t.length > 10) return null;
  if (/\b(?:new|none of (?:them|these|those)|neither|somebody else|someone else)\b/i.test(said)) {
    if (!w.canBeNew) return null; const called = /(?:\bcalled|\bname(?:'s| is)?|\bnamed|,|:)\s*([\p{L}][\p{L}\p{N} .'&-]{1,60})$/iu.exec(said.trim().replace(/[.!]+$/, ""))?.[1]?.trim();
    return { name: w.name, isNew: true, ...(called && checkName(called).ok && !/\b(?:new|customer|client|one)\b/i.test(called) ? { newName: called } : {}) };
  }
  const names = among.map((p) => ({ id: p.id, w: new Set(words(p.name)) })), telling = (x: string) => names.filter((n) => n.w.has(x));
  const fits = names.filter((n) => t.some((x) => telling(x).length < names.length && n.w.has(x))), filler = new Set(["the", "a", "it", "its", "is", "s", "i", "mean", "meant", "for", "one", "please", "yes", "no", "that", "this", "mr", "mrs", "ms", "customer", "of", "and", "to", ...words(w.name)]);
  // nothing beside the name: "cancel Thandi's job" is a sentence of its own
  if (fits.length === 1 && t.every((x) => filler.has(x) || fits[0].w.has(x))) return { name: w.name, id: fits[0].id };
  const nth = t.map((x) => (x === "last" ? among.length - 1 : COUNT[x])).find((n) => n !== undefined); if (nth !== undefined && among[nth] && t.every((x) => filler.has(x) || x === "last" || x in COUNT)) return { name: w.name, id: among[nth].id };
  return null;
}
