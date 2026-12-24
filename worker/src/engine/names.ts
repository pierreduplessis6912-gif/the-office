// NAMES AS THEY ARE HEARD (docs/decisions/orb-hearing.md, "Names"). Pierre, 2026-12-24: "Pierre's plumbing is a challenge on voice": his phone wrote "Pierce plumbing" and nobody was found. Nothing is sent anywhere for this: the words that were heard are held against the names the
// business already has. sure = every word that was said fits a word of the name, in spelling or in sound; maybe = one telling word fits. What may be done with it is the caller's rule (interpret.ts): a sure one may open or answer, and says so; nothing is ever recorded or sent on a sound.
import type { Env } from "../types";
import { allProfiles } from "./parties";

/** Words that say what somebody is, not who. */
const FILLER = new Set(["for", "to", "from", "of", "by", "out", "made", "all", "the", "a", "an", "my", "our", "company", "co", "pty", "ltd", "cc", "store", "stores", "shop", "shops", "guy", "guys", "people", "place", "business", "customer", "client", "supplier", "mr", "mrs", "ms", "miss", "mister", "mnr", "mev", "dr"]);
const plain = (s: string): string[] => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’`]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

const CODE: Record<string, string> = { b: "1", f: "1", p: "1", v: "1", c: "2", g: "2", j: "2", k: "2", q: "2", s: "2", x: "2", z: "2", d: "3", t: "3", l: "4", m: "5", n: "5", r: "6" };
/** Soundex: "Sipho", "Sipo" and "Sepo" are one sound; "Andre" and "Juandre" are two. */
export function soundOf(word: string): string {
  let out = word[0] ?? "", last = CODE[out] ?? "";
  for (const c of word.slice(1)) { const code = CODE[c] ?? ""; if (code && code !== last) out += code; if (c !== "h" && c !== "w") last = code; }
  return (out + "000").slice(0, 4);
}
/** How many letters have to change to make one word the other. */
export function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
const spelt = (said: string, name: string): boolean => said === name || (said.length >= 3 && name.startsWith(said));
function heard(said: string, name: string): boolean {
  if (said.length < 3 || name.length < 3 || /\d/.test(said + name)) return false;
  const d = apart(said, name), longest = Math.max(said.length, name.length);
  return (soundOf(said) === soundOf(name) && d <= longest / 2) || (longest >= 5 && d <= (longest >= 8 ? 2 : 1));
}

export interface Named { id: number; name: string }
export function near<T extends Named>(said: string, among: readonly T[]): { sure: T[]; maybe: T[] } {
  const all = plain(said), telling = all.filter((w) => !FILLER.has(w)), words = telling.length ? telling : all, sure: Array<{ who: T; spelt: number }> = [], maybe: T[] = [];
  if (words.length === 0) return { sure: [], maybe: [] };
  for (const who of among) {
    const left = plain(who.name); let fits = 0, exact = 0, one = false;
    for (const w of words) {
      const i = left.findIndex((n) => spelt(w, n)), j = i >= 0 ? i : left.findIndex((n) => heard(w, n));
      if (j < 0) continue;
      fits += 1; if (i >= 0) { exact += 1; if (w.length >= 5) one = true; }
      left.splice(j, 1);
    }
    if (fits === words.length) sure.push({ who, spelt: exact }); else if (one) maybe.push(who);
  }
  const best = Math.max(0, ...sure.map((x) => x.spelt));
  return { sure: sure.filter((x) => x.spelt === best).map((x) => x.who), maybe };
}

export async function nearParties(env: Env, said: string, role?: "customer" | "supplier"): Promise<{ sure: Named[]; maybe: Named[] }> {
  return near(said, (await allProfiles(env)).filter((p) => !role || p.roles.includes(role)).map((p) => ({ id: p.id, name: p.name })));
}
/** " Did you mean Pierre's Plumbing?", or nothing when no name comes close or too many do. */
export function didYouMean(n: { sure: Named[]; maybe: Named[] }): string {
  const who = n.sure.length ? n.sure : n.maybe;
  return who.length === 0 || who.length > 3 ? "" : ` Did you mean ${who.map((p) => p.name).join(" or ")}?`;
}
