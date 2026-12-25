// SOMEBODY ELSE'S BUSINESS CARD (docs/decisions/papers.md, section 12). Pierre, 2026-12-25: "What happens if I take a picture of someone elses business card? Can we add them as a supplier or a customer from it?" A card is one more kind of paper: photographed the same way, read once, corrected on the same
// approval card, and approved once. Approving adds the person or business with their details, or, when they are already on the books, only fills in what the books do not have yet: a detail the books already hold is never replaced by a photo.
import type { Env } from "../types";
import type { PaperInput } from "./papers";
import { allProfiles, checkContact, type PartyProfile, sameName, squash } from "./parties";

/** What a card shows of who it is for. [as]: what they will be to the business. [on]: "new", or "party:5" for somebody already on the books. The business's own name is the paper's supplierName. */
export interface WhoCard { person: string; phone: string; email: string; address: string; as: string; on: string }
export const AS: Record<string, string> = { "": "Not said yet", customer: "A customer", supplier: "A supplier", both: "Both, a customer and a supplier" };
const EMPTY: WhoCard = { person: "", phone: "", email: "", address: "", as: "", on: "new" };
const MOST: Record<string, number> = { person: 80, phone: 40, email: 120, address: 300 };
const partyOf = (on: string): number | null => { const m = /^party:([1-9]\d{0,11})$/.exec(on); return m ? Number(m[1]) : null; };

export function checkWho(v: unknown): { ok: true; value: WhoCard } | { ok: false; reason: string } {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { ok: false, reason: "who must be an object" };
  const w = v as Record<string, unknown>, stray = Object.keys(w).find((k) => !Object.hasOwn(EMPTY, k)); if (stray) return { ok: false, reason: `${stray} is not on a business card` };
  const out: WhoCard = { ...EMPTY };
  for (const k of ["person", "phone", "email", "address"] as const) { const t = w[k] ?? ""; if (typeof t !== "string" || squash(t).length > MOST[k]) return { ok: false, reason: `${k} must be at most ${MOST[k]} characters` }; out[k] = squash(t); }
  if (w.as !== undefined) { if (typeof w.as !== "string" || !Object.hasOwn(AS, w.as)) return { ok: false, reason: "as must be customer, supplier or both" }; out.as = w.as; }
  if (w.on !== undefined) { if (typeof w.on !== "string" || (w.on !== "new" && partyOf(w.on) === null)) return { ok: false, reason: "on must be new or party:<number>" }; out.on = w.on; }
  return { ok: true, value: out };
}

/** From the reading: tidied; a number or address that cannot be one is left out, and the person types it. */
export function whoRead(r: Record<string, unknown>): WhoCard {
  const t = (v: unknown, max: number): string => (typeof v === "string" ? squash(v.replace(/[\u0000-\u001f]+/g, " ")).slice(0, max).trim() : "");
  const phone = t(r.phone, 60).replace(/^\+27 ?\(0\) ?/, "+27 ").replace(/[^0-9+() -].*$/, "").trim(), email = t(r.email, 120).replace(/\s/g, "").toLowerCase();
  return { ...EMPTY, person: t(r.person, 80), phone: checkContact({ phone }, false).ok ? phone : "", email: checkContact({ email }, false).ok ? email : "", address: t(r.address, 300) };
}
/** Two sides of one card: what the first does not show, the second fills in. */
export const joinWho = (a: WhoCard | undefined, b: WhoCard | undefined): WhoCard | undefined => (a && b ? (Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v === "" ? b[k as keyof WhoCard] : v])) as unknown as WhoCard) : a ?? b);

export const whoName = (p: PaperInput): string => p.supplierName || (p.who?.person ?? "");
const digits = (s: string): string => s.replace(/\D/g, "").slice(-9);
const plain = (s: string): string => squash(s).toLowerCase();
/** Who on the books this may be: the same name, one name holding the other, or the same phone or email. The surest first. */
async function likely(env: Env, p: PaperInput): Promise<{ sure: PartyProfile[]; maybe: PartyProfile[] }> {
  const name = whoName(p), n = plain(name), phone = digits(p.who?.phone ?? ""), email = plain(p.who?.email ?? ""), all = await allProfiles(env);
  const same = all.filter((x) => name !== "" && sameName(x.name, name)); if (same.length) return { sure: same, maybe: [] };
  const holds = (x: PartyProfile) => { const m = plain(x.name); return n.length >= 4 && m.length >= 4 && (` ${n} `.includes(` ${m} `) || ` ${m} `.includes(` ${n} `)); };
  const reach = (x: PartyProfile) => (phone.length === 9 && digits(x.contact.phone ?? "") === phone) || (email !== "" && plain(x.contact.email ?? "") === email);
  const maybe = all.filter((x) => holds(x) || reach(x));
  return maybe.length === 1 ? { sure: maybe, maybe: [] } : { sure: [], maybe };
}
const rolesOf = (x: PartyProfile): string => (x.roles.includes("customer") && x.roles.includes("supplier") ? "both" : x.roles.includes("supplier") ? "supplier" : x.roles.includes("customer") ? "customer" : "");
/** The first card: somebody surely on the books is chosen already, with what they are; [as] is the list the person stood in when they took the photo. */
export async function startWho(env: Env, p: PaperInput, as: string): Promise<void> {
  const w = (p.who ??= { ...EMPTY }), hit = (await likely(env, p)).sure[0];
  if (hit) { w.on = `party:${hit.id}`; const is = rolesOf(hit); w.as = as && is && as !== is ? "both" : is || as; } else w.as = as;
}
/** What approving would add for them, and what is still in the way. */
export interface WhoPlan { partyId: number | null; name: string; needs: string[]; problem: string; match: string[]; addRoles: string[]; contact: Record<string, string> }
export async function planWho(env: Env, p: PaperInput): Promise<WhoPlan> {
  const w = (p.who ??= { ...EMPTY }), id = partyOf(w.on), name = whoName(p), now = id === null ? null : (await allProfiles(env)).find((x) => x.id === id) ?? null, needs: string[] = [], match: string[] = []; let problem = "";
  if (id !== null && !now) problem = "That customer or supplier is not on the books. Choose again under On your books.";
  if (!now && name === "") needs.push("Their name");
  const has = now ? rolesOf(now) : "", roles = w.as === "both" ? ["customer", "supplier"] : w.as ? [w.as] : [];
  if (w.as === "" && has === "") needs.push("Whether they are a customer or a supplier");
  const given = Object.fromEntries(Object.entries({ contactPerson: p.supplierName ? w.person : "", phone: w.phone, email: w.email, address: w.address }).filter(([, v]) => v !== ""));
  const fine = checkContact(given, false); if (!fine.ok) problem ||= `${fine.reason[0].toUpperCase()}${fine.reason.slice(1)}.`;
  const contact: Record<string, string> = {};
  for (const [k, v] of Object.entries(given)) {
    const there = now ? (now.contact as Record<string, string>)[k] : undefined;
    if (!there) contact[k] = v; else if (k === "phone" ? digits(there) !== digits(v) : plain(there) !== plain(v)) match.push(`Your books have ${there} as their ${k === "contactPerson" ? "person" : k}. That stays; change it on their own page.`);
  }
  if (!now && !problem) {
    const near = await likely(env, p);
    if (near.sure.some((x) => sameName(x.name, name))) problem = `${near.sure[0].name} is already on your books. Choose them under On your books, or change the name.`;
    else for (const x of [...near.sure, ...near.maybe].slice(0, 3)) match.push(`${x.name} is already on your books. If it is them, choose them under On your books.`);
  }
  const addRoles = now ? roles.filter((r) => !now.roles.includes(r)) : roles;
  if (now && !problem && addRoles.length === 0 && Object.keys(contact).length === 0) match.push("Your books already have all of this, so only the photo is added.");
  return { partyId: now?.id ?? null, name: now?.name ?? name, needs, problem, match, addRoles, contact };
}
export function whoLines(p: PaperInput): Array<{ label: string; value: string; at?: string }> {
  const w = p.who ?? EMPTY, plan = p.plan?.who, t = (v: string) => v || "Not said";
  return [
    { label: "Business", value: t(p.supplierName), at: "supplierName" }, { label: "Person", value: t(w.person), at: "who.person" }, { label: "Phone", value: t(w.phone), at: "who.phone" }, { label: "Email", value: t(w.email), at: "who.email" }, { label: "Address", value: t(w.address), at: "who.address" },
    { label: "They are", value: AS[w.as], at: "who.as" }, { label: "On your books", value: plan?.partyId ? `${plan.name}, already there` : "New, will be added", at: "who.on" },
  ];
}
export const WHO_PATHS = ["who.person", "who.phone", "who.email", "who.address", "who.as", "who.on"];
/** Who this card may be, to choose from. */
export async function whoChoices(env: Env, p: PaperInput): Promise<Array<{ value: string; label: string }>> {
  const near = await likely(env, p), all = [...near.sure, ...near.maybe], id = partyOf(p.who?.on ?? "new");
  if (id !== null && !all.some((x) => x.id === id)) { const x = (await allProfiles(env)).find((y) => y.id === id); if (x) all.push(x); }
  return [{ value: "new", label: "New, add them" }, ...all.slice(0, 10).map((x) => ({ value: `party:${x.id}`, label: x.name }))];
}
