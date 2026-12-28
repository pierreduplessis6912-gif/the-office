// FINDING A PRODUCT BY WHAT SOMEBODY SAYS (docs/decisions/heavy-business.md). Tried on 2026-12-28 against eight full supplier lists, 950 products: words written exactly as on the list were found, and "savannah smoked oak", "80 mil white skirting", "vinyl glue" and "install vinyl" found nothing.
// Every word that was said has to be somewhere on the product: in its name, its codes, brand and kind, or the name of who supplies it. A word is taken, in this order, as it stands (part of a word will do), as the trade's other word for it ([OTHER_WORDS]), as one letter away from a word on the shelf,
// and last as something that only sounds like one. The last is a guess: it is offered, never taken ([sure] is false). A NUMBER IS NEVER GUESSED: 8 mm is not 80 mm, and a word that is on nobody's shelf finds nothing, rather than the nearest thing to it.
import type { Env } from "../types";
import { apart, soundOf } from "./names";
import { once } from "./once";
import { allProfiles } from "./parties";
import { allItems } from "./stock";

interface OnShelf { id: number; name: string; words: readonly string[]; others: readonly string[] }
interface Shelf { items: readonly OnShelf[]; words: readonly string[] }

const SKIP = new Set(["the", "a", "an", "of", "some", "new", "for", "and", "line", "lines", "with", "in", "on", "my", "our", "her", "his", "their", "that", "this", "one", "price", "same", "percent"]);
/** What the trade calls it, and what a list calls it. Only used for a word that is not on the shelf itself. */
const OTHER_WORDS: Record<string, string> = {
  glue: "adhesive", lay: "fitting", laying: "fitting", laid: "fitting", install: "fitting", installing: "fitting", installation: "fitting", fit: "fitting", fitted: "fitting", labour: "fitting", leveller: "levelling", leveler: "levelling", leveling: "levelling", lift: "uplifting", lifting: "uplifting",
  gray: "grey", aluminum: "aluminium", plank: "vinyl", planks: "vinyl", turf: "grass", astroturf: "grass", silicon: "silicone", caulk: "filler", dpm: "damp proof membrane", dpc: "damp proof membrane", beading: "quadrant", wooden: "wood", nose: "nosing", nosings: "nosing",
};
const OTHER_PHRASES: Array<[RegExp, string]> = [[/\bquarter[\s-]rounds?\b/g, "quadrant"], [/\bglued?[\s-]down\b/g, "stick-down"], [/\b(?:take|taking|rip|ripping|pull|pulling)[\s-]up\b/g, "uplifting"], [/\bper\s?cent\b/g, "percent"]];
const NUMBERS: Record<string, string> = { two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12", fourteen: "14", fifteen: "15", sixteen: "16", eighteen: "18", twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60", eighty: "80", hundred: "100" };
const stem = (w: string): string => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !/\d/.test(w) ? w.slice(0, -1) : w);
/** The words of a name or a sentence, a size kept to its number: "eight mil", "8 mm" and "8mm" are one word. */
export function shelfWords(text: string): string[] {
  const s = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’`]/g, "").replace(/(\d),(\d)/g, "$1.$2").replace(/\b(twenty|thirty|forty|fifty|sixty|eighty)[\s-](two|three|four|five|six|seven|eight|nine)\b/g, (_, a: string, b: string) => String(Number(NUMBERS[a]) + Number(NUMBERS[b]))).replace(/[a-z]+/g, (w) => NUMBERS[w] ?? w).replace(/\b100 (?:and )?(\d{1,2})\b/g, (_, n: string) => String(100 + Number(n)))
    .replace(/(\d)\s*(?:millimet(?:er|re)s?|mils?|mills?|mm)\b/g, "$1mm").replace(/(\d)\s*(?:lit(?:er|re)s?|lt|l)\b/g, "$1l").replace(/(\d)\s*(?:kilograms?|kilos?|kgs?)\b/g, "$1kg").replace(/(\d)\s*(?:met(?:er|re)s?|m)\b(?![²2])/g, "$1m");
  return s.split(/[^a-z0-9.]+/).map((w) => stem(w.replace(/^\.+|\.+$/g, ""))).filter((w) => w && !SKIP.has(w));
}
const isNumber = (w: string): boolean => /^\d/.test(w);
/** Is that word, as it stands, this one? Part of a word will do; part of a number will not: 8 is 8mm, and 5mm is not 25mm. */
const spelt = (said: string, word: string): boolean => (word[0] === "=" ? word.slice(1) === said : isNumber(said) || isNumber(word) ? word === said || (/^\d+(?:\.\d+)?$/.test(said) && word.startsWith(said) && /^[a-z]/.test(word.slice(said.length))) : word.includes(said));
const letters = (w: string): boolean => /^[a-z]{4,}$/.test(w);
const nearly = (said: string, word: string): boolean => letters(said) && letters(word) && said[0] === word[0] && apart(said, word) <= (Math.min(said.length, word.length) >= 9 ? 2 : 1);
const sounds = (said: string, word: string): boolean => letters(said) && letters(word) && soundOf(said) === soundOf(word) && apart(said, word) <= Math.max(said.length, word.length) / 2;

/** The words with each two neighbours also written as one: a list says "stick-down", "call-out" and "bass wood", and a phone writes stickdown, callout and basswood. Marked with =, because only the whole of it counts: "savannahoney" is not a savannah. */
const joined = (words: readonly string[]): string[] => [...words, ...words.slice(1).flatMap((w, i) => (/^[a-z]{2,}$/.test(w) && /^[a-z]{2,}$/.test(words[i]) ? [`=${words[i]}${w}`] : []))];
/** Everything that can be sold, with the words it can be known by. */
function shelf(env: Env): Promise<Shelf> {
  return once(env, "shelf", async () => {
    const who = new Map((await allProfiles(env)).map((p) => [p.id, p.name])), makers = new Map<number, Set<number>>(), all = new Set<string>();
    for (const r of (await env.OFFICE_DB.prepare("SELECT DISTINCT json_extract(payload_json, '$.itemId') AS i, json_extract(payload_json, '$.supplierId') AS s FROM eng_event WHERE type = 'supplier.priced'").all<{ i: number; s: number }>()).results ?? []) { const m = makers.get(r.i); if (m) m.add(r.s); else makers.set(r.i, new Set([r.s])); }
    const items = (await allItems(env)).filter((i) => i.active).map((i) => {
      const by = makers.get(i.id) ?? new Set<number>(); if (i.preferredSupplierId !== null) by.add(i.preferredSupplierId);
      const words = joined(shelfWords(i.name)), others = shelfWords([i.sku, i.card.brand, i.card.category, i.card.description, i.card.supplierCode, ...[...by].map((s) => who.get(s))].filter(Boolean).join(" ")); for (const w of [...words, ...others]) all.add(w);
      return { id: i.id, name: i.name, words, others };
    });
    return { items, words: [...all] };
  });
}
export interface FoundOnShelf { ids: number[]; /** How many of them hold every word in their own name; these come first. */ named: number; /** False: a word was only guessed by its sound, so ask. */ sure: boolean }
/** The products those words could mean: the ones whose NAME holds them all first, then the ones known by them some other way. */
export async function findOnShelf(env: Env, text: string, spoken = false): Promise<FoundOnShelf> {
  const found = await look(env, text, spoken, true);
  return found.ids.length || !spoken ? found : look(env, text, spoken, false);   // a word that sounds like one on the shelf ("piano", "pine") and led nowhere was just a strange word
}
async function look(env: Env, text: string, spoken: boolean, bySound: boolean): Promise<FoundOnShelf> {
  const s = await shelf(env), none: FoundOnShelf = { ids: [], named: 0, sure: true }; let sure = true;
  let said = shelfWords(OTHER_PHRASES.reduce((t, [re, to]) => t.replace(re, to), text.toLowerCase())).slice(0, 12); const byName = (a: OnShelf, b: OnShelf) => a.name.localeCompare(b.name), size = (x: OnShelf) => x.words.filter((w) => w[0] !== "=").length, tightest = (a: OnShelf, b: OnShelf) => size(a) - size(b) || byName(a, b);   // the one with the least that was not said first
  if (!said.length) return text.trim() && /[a-z0-9]/i.test(text) ? none : { ids: [...s.items].sort(byName).map((i) => i.id), named: s.items.length, sure: true };
  said = said.flatMap((w) => (s.words.some((x) => spelt(w, x)) || !Object.hasOwn(OTHER_WORDS, w) ? [w] : shelfWords(OTHER_WORDS[w])));
  const means: Array<(w: string) => boolean> = []; let strange = 0;
  for (const w of said) {
    if (s.words.some((x) => spelt(w, x))) { means.push((x) => spelt(w, x)); continue; }
    const close = new Set(s.words.filter((x) => nearly(w, x))); if (close.size) { means.push((x) => close.has(x)); continue; }
    const like = new Set(bySound ? s.words.filter((x) => sounds(w, x)) : []); if (!like.size) { if (!spoken || isNumber(w) || ++strange > 1) return none; sure = false; continue; }   // one word nobody knows ("olive GREEN", "callout FEE") does not hide what the rest says plainly; a number always counts, and so does every word that was typed
    means.push((x) => like.has(x)); sure = false;
  }
  const inName = s.items.filter((i) => means.every((m) => i.words.some(m))).sort(means.length > 1 ? tightest : byName), known = new Set(inName.map((i) => i.id)), other = s.items.filter((i) => !known.has(i.id) && means.every((m) => i.words.some(m) || i.others.some(m))).sort(byName);
  if (strange && (!means.length || inName.length + other.length > (means.length > 1 ? 3 : 1))) return none;   // and only when the rest leaves next to nothing to choose from: "smoked oak cork" is not one of the smoked oaks
  return { ids: [...inName, ...other].map((i) => i.id), named: inName.length, sure };
}
/** Is what was said the whole name, word for word? Then it is that one, whatever else holds the same words. */
export const sameWords = (a: string, b: string): boolean => { const x = shelfWords(a), y = shelfWords(b); return x.length === y.length && [...x].sort().join(" ") === [...y].sort().join(" "); };
