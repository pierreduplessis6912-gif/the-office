// THE BUSINESS CARD (docs/decisions/business-card.md). Pierre, 2026-12-24: "Lets build the business card as a template that any new business can customize during onboarding". One small page a business sends instead of a paper card: its name and logo, what it does, and buttons to call, message,
// find and save it. What the business IS stays where it already is (the name and address in business.ts; the logo, the colour, the phone, email and website in brand.ts), so the card, the invoices and the link under them can never disagree. Kept here is only what a card says besides: which of
// three designs, the line under the name, the services, the area, the hours, the person, and whether the card can be opened at all. Events (business.card_set), folded in order, like the brand. This file reads and validates; facts.ts writes.
import type { Env } from "../types";
import { applyBrand, checkBrandChange, currentBrand, DEFAULT_ACCENT, type BrandChange, type BrandSettings, type LogoFact } from "./brand";
import { businessProfile } from "./business";

export const DESIGNS = ["clean", "bold", "dark", "own"] as const;
export const DESIGN_WORDS: Record<(typeof DESIGNS)[number], string> = { clean: "White and quiet", bold: "Your colour across the top", dark: "Your colour all over", own: "The printed card you already have" };
/** A photograph of the business's own printed card, straightened on the phone (features/card/straighten.dart): what is sent, and the top of the page behind the link. */
export interface CardPhoto { key: string; width: number; height: number }
export const checkPhoto = (v: unknown): v is CardPhoto => isObj(v) && Object.keys(v).length === 3 && typeof v.key === "string" && /^cards\/[a-z0-9-]{1,60}\/\d{10,16}\.jpg$/.test(v.key) && [v.width, v.height].every((n) => typeof n === "number" && Number.isInteger(n) && n >= 200 && n <= 4000);
export interface CardSettings {
  live?: true;                     // the link opens; without it nobody can see the card
  design?: (typeof DESIGNS)[number];
  headline?: string; services?: string[]; area?: string; hours?: string; person?: string; role?: string;
  whatsapp?: string;               // only when it is not the phone number
  showAddress?: true;              // off unless asked: for many the business address is their home
  hideEmail?: true;
  picture?: CardPhoto;             // used only by the design "own"
}
export type CardChange = { [K in keyof CardSettings]?: CardSettings[K] | null | false };
/** The parts of the brand that can be filled in on the card's own screen, so a new business does not have to look for another one. */
const FROM_BRAND = ["phone", "email", "website", "accentColour"] as const;
export interface CardInput { card: CardChange; brand: BrandChange }
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return isObj(v) ? v : {}; } catch { return {}; } };

const TEXT_MAX: Record<string, number> = { headline: 80, area: 80, hours: 80, person: 60, role: 60 };
export const MAX_SERVICES = 8, MAX_SERVICE = 40;
export const CARD_FIELDS = ["live", "design", "headline", "services", "area", "hours", "person", "role", "whatsapp", "showAddress", "hideEmail", "picture"] as const;
const PHONE = /^\+?[0-9][0-9 ()-]{3,34}[0-9]$/;

function checkCard(v: Record<string, unknown>): Checked<CardChange> {
  const out: Record<string, unknown> = {};
  for (const k of CARD_FIELDS) {
    const x = v[k];
    if (x === undefined) continue;
    if (k === "live" || k === "showAddress" || k === "hideEmail") { if (x !== null && typeof x !== "boolean") return { ok: false, reason: `${k} must be true or false` }; out[k] = x ? true : null; continue; }
    if (x === null) { out[k] = null; continue; }
    if (k === "picture") { if (!checkPhoto(x)) return { ok: false, reason: "picture must be a card that was photographed on the card's own screen" }; out[k] = { key: x.key, width: x.width, height: x.height }; continue; }
    if (k === "services") {
      if (!Array.isArray(x) || x.some((s) => typeof s !== "string")) return { ok: false, reason: "services must be a list of words" };
      const list = (x as string[]).map((s) => s.trim().replace(/\s+/g, " ")).filter((s, i, all) => s !== "" && all.findIndex((o) => o.toLowerCase() === s.toLowerCase()) === i);
      if (list.length > MAX_SERVICES) return { ok: false, reason: `give at most ${MAX_SERVICES} services` };
      const long = list.find((s) => s.length > MAX_SERVICE); if (long) return { ok: false, reason: `"${long.slice(0, 30)}…" is too long: at most ${MAX_SERVICE} characters for a service` };
      out[k] = list.length ? list : null; continue;
    }
    if (typeof x !== "string" || !x.trim()) return { ok: false, reason: `${k} must be text` };
    const t = x.trim().replace(/\s+/g, " ");
    if (k === "design") { if (!(DESIGNS as readonly string[]).includes(t)) return { ok: false, reason: `design must be ${DESIGNS.join(", ")}` }; out[k] = t; continue; }
    if (k === "whatsapp") { if (!PHONE.test(t)) return { ok: false, reason: "whatsapp must be a phone number" }; out[k] = t; continue; }
    if (t.length > TEXT_MAX[k]) return { ok: false, reason: `${k} must be at most ${TEXT_MAX[k]} characters` };
    out[k] = t;
  }
  return { ok: true, value: out as CardChange };
}

/** What a person sends from the card's screen: the card's own fields and the few of the brand's, side by side. */
export function checkCardInput(v: unknown): Checked<Record<string, unknown>> {
  if (!isObj(v)) return { ok: false, reason: "the card must be an object" };
  const stray = Object.keys(v).find((k) => !(CARD_FIELDS as readonly string[]).includes(k) && !(FROM_BRAND as readonly string[]).includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of the business card` };
  const card = checkCard(v); if (!card.ok) return card;
  const theirs = Object.fromEntries(FROM_BRAND.filter((k) => v[k] !== undefined).map((k) => [k, v[k]]));
  const brand: Checked<BrandChange> = Object.keys(theirs).length ? checkBrandChange(theirs) : { ok: true, value: {} }; if (!brand.ok) return brand;
  const all = { ...card.value, ...brand.value };
  return Object.keys(all).length ? { ok: true, value: all } : { ok: false, reason: "say what to change on the card" };
}
export function split(v: Record<string, unknown>): CardInput {
  const pick = (keys: readonly string[]) => Object.fromEntries(Object.entries(v).filter(([k]) => keys.includes(k)));
  return { card: pick(CARD_FIELDS) as CardChange, brand: pick(FROM_BRAND) as BrandChange };
}

const fold = (now: CardSettings, change: CardChange): CardSettings => { const next: Record<string, unknown> = { ...now }; for (const [k, v] of Object.entries(change)) { if (v === null || v === false) delete next[k]; else next[k] = v; } return next as CardSettings; };
export async function currentCard(env: Env): Promise<CardSettings> {
  let c: CardSettings = {};
  for (const e of (await env.OFFICE_DB.prepare("SELECT payload_json FROM eng_event WHERE type = 'business.card_set' ORDER BY id").all<{ payload_json: string }>()).results ?? []) { const ok = checkCard(parse(e.payload_json)); if (ok.ok) c = fold(c, ok.value); }
  return c;
}

/** The card as a customer sees it: only what the business chose to show. */
export interface BusinessCard { name: string; design: (typeof DESIGNS)[number]; accent: string; headline: string | null; person: string | null; role: string | null; services: string[]; area: string | null; hours: string | null; phone: string | null; whatsapp: string | null; email: string | null; website: string | null; address: string | null; pin: string | null; logo: LogoFact | null; picture: CardPhoto | null }
function drawn(card: CardSettings, brand: BrandSettings, name: string, address: string | undefined, pin: string | undefined): BusinessCard {
  const t = (v: string | undefined) => v ?? null;
  return { name, design: card.design === "own" && !card.picture ? "clean" : card.design ?? "clean", accent: brand.accentColour ?? DEFAULT_ACCENT, headline: t(card.headline), person: t(card.person), role: t(card.role), services: card.services ?? [], area: t(card.area), hours: t(card.hours), phone: t(brand.phone), whatsapp: card.whatsapp ?? t(brand.phone), email: card.hideEmail ? null : t(brand.email), website: t(brand.website), address: card.showAddress ? t(address) : null, pin: card.showAddress ? t(pin) : null, logo: brand.logo ?? null, picture: card.design === "own" ? card.picture ?? null : null };
}

/** What stands in the way of sending the card, in words; null when it may be sent. */
const blocked = (c: BusinessCard): string | null => !c.name ? "Tell me your business name first: a card needs a name." : !c.phone && !c.whatsapp && !c.email ? "Add a phone number or an email first, so people can reach you." : null;

export async function planCard(env: Env, v: Record<string, unknown>): Promise<{ ok: true; card: CardChange | null; brand: BrandChange | null } | { ok: false; reason: string }> {
  const change = split(v), card = await currentCard(env), brand = await currentBrand(env), p = await businessProfile(env);
  const nextCard = fold(card, change.card), b = Object.keys(change.brand).length ? applyBrand(brand, change.brand) : null, nextBrand = b?.ok ? b.next : brand;
  const same = (a: unknown, z: unknown) => JSON.stringify(Object.entries(a as object).sort()) === JSON.stringify(Object.entries(z as object).sort()), cardChanged = !same(card, nextCard);
  if (!cardChanged && !b?.ok) return { ok: false, reason: "That would change nothing." };
  if (nextCard.design === "own" && !nextCard.picture) return { ok: false, reason: "Photograph your printed card first, or choose one of the other looks." };
  const no = nextCard.live ? blocked(drawn(nextCard, nextBrand, p.tradingName || p.legalName || "", p.address, p.mapPin)) : null;
  return no ? { ok: false, reason: no } : { ok: true, card: cardChanged ? change.card : null, brand: b?.ok ? change.brand : null };
}

/** Words to start from, so nobody faces an empty page. The person changes them; nothing of this is on the card until they save it. */
export const STARTERS: ReadonlyArray<{ key: string; label: string; headline: string; services: string[] }> = [
  { key: "flooring", label: "Floors and blinds", headline: "Floors and blinds, measured and fitted", services: ["Vinyl and laminate", "Carpets", "Tiles", "Blinds", "Repairs"] },
  { key: "plumbing", label: "Plumbing", headline: "Plumbing repairs and installations", services: ["Leaks", "Blocked drains", "Geysers", "Bathrooms", "Emergency call-outs"] },
  { key: "electrical", label: "Electrical", headline: "Electrical work, done safely", services: ["Fault finding", "Lights and plugs", "Distribution boards", "Backup power", "Certificates"] },
  { key: "building", label: "Building", headline: "Building, alterations and repairs", services: ["Extensions", "Renovations", "Paving", "Roofs", "Plastering"] },
  { key: "painting", label: "Painting", headline: "Painting inside and out", services: ["Interior", "Exterior", "Roof painting", "Damp proofing"] },
  { key: "carpentry", label: "Carpentry", headline: "Cupboards and woodwork, made to fit", services: ["Kitchens", "Built-in cupboards", "Doors", "Decks", "Repairs"] },
  { key: "garden", label: "Garden and outdoor", headline: "Gardens looked after, properly", services: ["Maintenance", "Landscaping", "Tree felling", "Irrigation"] },
  { key: "cleaning", label: "Cleaning", headline: "Homes and offices, properly cleaned", services: ["Homes", "Offices", "Carpets and upholstery", "Move-in and move-out"] },
  { key: "other", label: "Something else", headline: "", services: [] },
];

export async function cardStatus(env: Env): Promise<{ card: BusinessCard; settings: CardSettings; live: boolean; blocked: string | null; hasAddress: boolean; shared: { phone: string | null; email: string | null; website: string | null; accentColour: string } }> {
  const settings = await currentCard(env), p = await businessProfile(env), brand = await currentBrand(env), card = drawn(settings, brand, p.tradingName || p.legalName || "", p.address, p.mapPin), no = blocked(card);
  return { card, settings, live: settings.live === true && no === null, blocked: no, hasAddress: !!p.address || !!p.mapPin, shared: { phone: brand.phone ?? null, email: brand.email ?? null, website: brand.website ?? null, accentColour: brand.accentColour ?? DEFAULT_ACCENT } };
}
/** The card for a stranger with the link, or null when it is switched off. */
export async function publicCard(env: Env): Promise<BusinessCard | null> { const s = await cardStatus(env); return s.live ? s.card : null; }
