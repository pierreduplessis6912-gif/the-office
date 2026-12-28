// THE BUSINESS'S OWN STATIONERY: how its documents look. A template, an accent colour, a font, the spacing, a footer message, contact and bank details, the wording that closes each kind of document, and the logo. Like the business's
// particulars (business.ts) it is kept as EVENTS (business.brand_set), never as an edited row: the current brand is the earlier ones folded in order, so history is kept, a document can be reproduced as it was issued, and no schema changes.
//
// What this file decides, and what it leaves out:
//  - Choices are CURATED, not free: three templates, one accent colour, two fonts, three spacings. A tradesperson on a phone cannot make an ugly invoice by accident.
//  - The logo is only a FACT here (where its processed picture is kept, its size, the box to crop to, a verdict on how sharp it will print). The picture itself is prepared and stored outside the engine (../engine-brand.ts, ../logo-prep.ts):
//    the engine imports no package and touches no file store.
//  - It only READS and validates; facts.ts is the one write path.
import type { Env } from "../types";

export const TEMPLATES = ["classic", "modern", "minimal"] as const;
export const FONTS = ["sans", "serif"] as const;
export const SPACINGS = ["compact", "standard", "roomy"] as const;
export const QUALITIES = ["sharp", "ok", "soft"] as const;
export const DEFAULT_ACCENT = "#1F3A5F";

export interface LogoFact {
  key: string;                    // where the processed picture is kept
  originalKey: string | null;     // the picture as it was uploaded, untouched
  format: "png" | "jpeg";
  width: number; height: number;  // of the processed picture, in pixels
  bytes: number;
  crop: { x: number; y: number; width: number; height: number } | null;   // the part with something in it (blank margins are left out when the page is drawn); null = use all of it
  quality: (typeof QUALITIES)[number];
  pale?: boolean;                 // transparent background with near-white artwork: it would vanish on white paper, so the page puts it on a coloured plate
}
/** One bank account customers can pay into, and which papers show it (pay-to.ts). */
export interface PayAccount { bank: string; holder: string; number: string; branch?: string; type?: string; quote: boolean; deposit: boolean; final: boolean }
export const MOST_ACCOUNTS = 6;
export function checkPayAccounts(v: unknown): Checked<PayAccount[]> {
  if (!Array.isArray(v) || v.length < 1 || v.length > MOST_ACCOUNTS) return { ok: false, reason: `bankAccounts must be a list of 1 to ${MOST_ACCOUNTS} accounts, or null for none` };
  const out: PayAccount[] = [];
  for (const x of v) {
    if (!isObj(x)) return { ok: false, reason: "each bank account must be an object" };
    const stray = Object.keys(x).find((k) => !["bank", "holder", "number", "branch", "type", "quote", "deposit", "final"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of a bank account` };
    const text = (k: string, max: number): string | null => { const t = typeof x[k] === "string" ? (x[k] as string).trim().replace(/\s+/g, " ") : ""; return t.length <= max ? t : null; };
    const bank = text("bank", 40), holder = text("holder", 80), number = text("number", 40), branch = text("branch", 20), type = text("type", 20);
    if (!bank) return { ok: false, reason: "Say which bank it is, in at most 40 characters." };
    if (!holder) return { ok: false, reason: "Say in whose name the account is, in at most 80 characters." };
    if (!number || !/^[0-9A-Za-z](?:[0-9A-Za-z -]*[0-9A-Za-z])?$/.test(number) || (number.match(/[0-9]/g) ?? []).length < 5) return { ok: false, reason: "The account number must have at least five digits, and only digits, letters, spaces and dashes." };
    if (branch === null || type === null) return { ok: false, reason: "The branch code and the kind of account must be at most 20 characters." };
    for (const k of ["quote", "deposit", "final"]) if (x[k] !== undefined && typeof x[k] !== "boolean") return { ok: false, reason: `${k} must be true or false` };
    out.push({ bank, holder, number, ...(branch ? { branch } : {}), ...(type ? { type } : {}), quote: x.quote === true, deposit: x.deposit === true, final: x.final === true });
  }
  if (new Set(out.map((a) => a.number.replace(/[^0-9A-Za-z]/g, "").toLowerCase())).size !== out.length) return { ok: false, reason: "The same account number is there twice." };
  return { ok: true, value: out };
}
export interface BrandSettings {
  template?: (typeof TEMPLATES)[number];
  accentColour?: string; font?: (typeof FONTS)[number]; spacing?: (typeof SPACINGS)[number];
  phone?: string; email?: string; website?: string;
  bankDetails?: string; /** Instead of that one text box, once there are any. */ bankAccounts?: PayAccount[]; footerMessage?: string;
  invoiceTerms?: string; quotationTerms?: string; purchaseOrderTerms?: string;
  logo?: LogoFact;
  letterhead?: true;              // the business prints on its own pre-printed paper: the header and footer areas are left blank (no logo, name, details or footer line)
}
export type BrandChange = { [K in keyof BrandSettings]?: BrandSettings[K] | null };
type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return isObj(v) ? v : {}; } catch { return {}; } };

export const BRAND_FIELDS = ["template", "accentColour", "font", "spacing", "phone", "email", "website", "bankDetails", "bankAccounts", "footerMessage", "invoiceTerms", "quotationTerms", "purchaseOrderTerms", "logo", "letterhead"] as const;
const ONE_OF: Record<string, readonly string[]> = { template: TEMPLATES, font: FONTS, spacing: SPACINGS };
const TEXT_MAX: Record<string, number> = { phone: 40, email: 120, website: 120, bankDetails: 400, footerMessage: 200, invoiceTerms: 800, quotationTerms: 800, purchaseOrderTerms: 800 };
const MULTILINE = new Set(["bankDetails", "invoiceTerms", "quotationTerms", "purchaseOrderTerms", "footerMessage"]);
const KEY = /^logos\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;

export function checkLogo(v: unknown): Checked<LogoFact> {
  if (!isObj(v)) return { ok: false, reason: "logo must be an object, or null to take the logo off" };
  const allowed = ["key", "originalKey", "format", "width", "height", "bytes", "crop", "quality", "pale"];
  const stray = Object.keys(v).find((k) => !allowed.includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of the logo` };
  const okKey = (k: unknown) => typeof k === "string" && k.length <= 160 && KEY.test(k) && !k.includes("..");
  if (!okKey(v.key)) return { ok: false, reason: "logo key must be a stored logo's own name" };
  if (v.originalKey !== null && v.originalKey !== undefined && !okKey(v.originalKey)) return { ok: false, reason: "logo originalKey must be a stored logo's own name, or null" };
  if (v.format !== "png" && v.format !== "jpeg") return { ok: false, reason: "logo format must be png or jpeg" };
  const dim = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 10000;
  if (!dim(v.width) || !dim(v.height)) return { ok: false, reason: "logo width and height must be whole pixels from 1 to 10000" };
  if (typeof v.bytes !== "number" || !Number.isInteger(v.bytes) || v.bytes < 1 || v.bytes > 20_000_000) return { ok: false, reason: "logo bytes must be a whole number up to 20 million" };
  if (typeof v.quality !== "string" || !(QUALITIES as readonly string[]).includes(v.quality)) return { ok: false, reason: `logo quality must be ${QUALITIES.join(", ")}` };
  if (v.pale !== undefined && typeof v.pale !== "boolean") return { ok: false, reason: "logo pale must be true or false" };
  let crop: LogoFact["crop"] = null;
  if (v.crop !== null && v.crop !== undefined) {
    const c = v.crop;
    if (!isObj(c) || ![c.x, c.y, c.width, c.height].every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0)) return { ok: false, reason: "logo crop must be whole pixels: x, y, width and height" };
    const cc = c as { x: number; y: number; width: number; height: number };
    if (cc.width < 1 || cc.height < 1 || cc.x + cc.width > (v.width as number) || cc.y + cc.height > (v.height as number)) return { ok: false, reason: "logo crop must lie inside the picture" };
    crop = { x: cc.x, y: cc.y, width: cc.width, height: cc.height };
  }
  return { ok: true, value: { key: v.key as string, originalKey: (v.originalKey as string | null | undefined) ?? null, format: v.format, width: v.width as number, height: v.height as number, bytes: v.bytes, crop, quality: v.quality as LogoFact["quality"], ...(v.pale === true ? { pale: true } : {}) } };
}

export function checkBrandChange(v: unknown): Checked<BrandChange> {
  if (!isObj(v)) return { ok: false, reason: "the brand must be an object" };
  const stray = Object.keys(v).find((k) => !(BRAND_FIELDS as readonly string[]).includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of the brand` };
  const out: Record<string, unknown> = {};
  for (const k of BRAND_FIELDS) {
    const x = v[k];
    if (x === undefined) continue;
    if (x === null) { out[k] = null; continue; }
    if (k === "letterhead") { if (typeof x !== "boolean") return { ok: false, reason: "letterhead must be true or false" }; out[k] = x ? true : null; continue; }
    if (k === "bankAccounts") { if (Array.isArray(x) && x.length === 0) { out[k] = null; continue; } const a = checkPayAccounts(x); if (!a.ok) return a; out[k] = a.value; continue; }
    if (k === "logo") { const l = checkLogo(x); if (!l.ok) return l; out.logo = l.value; continue; }
    if (typeof x !== "string" || !x.trim()) return { ok: false, reason: `${k} must be text` };
    const t = MULTILINE.has(k) ? x.split(/\r?\n/).map((l) => l.trim().replace(/[ \t]+/g, " ")).filter(Boolean).join("\n") : x.trim().replace(/\s+/g, " ");
    if (k in ONE_OF) { if (!ONE_OF[k].includes(t)) return { ok: false, reason: `${k} must be ${ONE_OF[k].join(", ")}` }; out[k] = t; continue; }
    if (k === "accentColour") { if (!/^#[0-9A-Fa-f]{6}$/.test(t)) return { ok: false, reason: "accentColour must be a colour like #1F3A5F" }; out[k] = t.toUpperCase(); continue; }
    if (t.length > TEXT_MAX[k]) return { ok: false, reason: `${k} must be at most ${TEXT_MAX[k]} characters` };
    if (k === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return { ok: false, reason: "email must look like name@example.com" };
    if (k === "website" && !/^(https?:\/\/)?[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}(\/\S*)?$/.test(t)) return { ok: false, reason: "website must look like www.example.co.za" };
    if (k === "phone" && !/^\+?[0-9][0-9 ()-]{3,34}[0-9]$/.test(t)) return { ok: false, reason: "phone must be a phone number" };
    out[k] = t;
  }
  if (Object.keys(out).length === 0) return { ok: false, reason: "say what to change in the brand" };
  return { ok: true, value: out as BrandChange };
}

const stable = (v: unknown): string => (Array.isArray(v) ? `[${v.map(stable).join(",")}]` : isObj(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}` : JSON.stringify(v));

/** What a change does to the current brand, or why it cannot: it must change something. */
export function applyBrand(current: BrandSettings, change: BrandChange): { ok: true; next: BrandSettings } | { ok: false; reason: string } {
  const next: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(change)) { if (v === null) delete next[k]; else next[k] = v; }
  if (stable(next) === stable(current)) return { ok: false, reason: "That would change nothing." };
  return { ok: true, next: next as BrandSettings };
}

/** The brand as it stood just before event [upTo]: how a paper looked when a link to it was made. */
export const currentBrand = (env: Env): Promise<BrandSettings> => brandAsOf(env, Number.MAX_SAFE_INTEGER);
export async function brandAsOf(env: Env, upTo: number): Promise<BrandSettings> {
  let b: BrandSettings = {};
  for (const e of await many<{ payload_json: string }>(env, "SELECT payload_json FROM eng_event WHERE type = 'business.brand_set' AND id <= ? ORDER BY id", upTo)) {
    const c = checkBrandChange(parse(e.payload_json));
    if (c.ok) { const a = applyBrand(b, c.value); if (a.ok) b = a.next; }
  }
  return b;
}

/** What is still missing for documents that look finished (flags only, never blocks): a suggestion list for the setup screen. */
export function brandGaps(b: BrandSettings): string[] {
  const gaps: string[] = [];
  if (!b.logo) gaps.push("a logo");
  else if (b.logo.quality === "soft") gaps.push("a sharper logo (the one on file will print soft)");
  if (!b.bankDetails && !b.bankAccounts?.some((a) => a.final)) gaps.push("bank details, so customers know where to pay");
  if (!b.footerMessage) gaps.push("a footer message");
  if (!b.phone && !b.email) gaps.push("a phone number or email on the page");
  return gaps;
}
