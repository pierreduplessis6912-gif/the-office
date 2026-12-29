// The three reads behind a question about the business (docs/decisions/insight.md): insight.ask (insight.ts), insight.suppliers (insight-suppliers.ts) and insight.what_if (insight-dream.ts). Names may be given as they were said; one that is not on the books, or that fits two, is asked. They write nothing.
import type { Env } from "../types";
import type { ReadCapability } from "./capabilities";
import { businessToday } from "./capabilities";
import { EngineError } from "./errors";
import { AGAINST, insight, LOOKS, SPLITS, type Look, type Question, type Split } from "./insight";
import { dream, PERCENTS, type Dream } from "./insight-dream";
import { compareSuppliers } from "./insight-suppliers";
import { worthKnowing } from "./findings";
import { near } from "./names";
import { allProfiles } from "./parties";
import { checkDate } from "./quotations";
import { periodOf } from "./story";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v), bad = (reason: string) => ({ ok: false as const, reason });
const id = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1, words = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 80;
/** The request's dates, or [other] when it names none; and nothing in it that is not one of its fields. */
function dates(p: unknown, fields: readonly string[], other: string): { ok: true; v: Obj; from: string; to: string } | { ok: false; reason: string } {
  if (!isObj(p)) return bad("the request must be an object"); const stray = Object.keys(p).find((k) => ![...fields, "from", "to", "asOf"].includes(k)); if (stray) return bad(`${stray} is not a field of this request`);
  if ((p.from === undefined) !== (p.to === undefined)) return bad("give both from and to, or neither"); if (p.from === undefined) return { ok: true, v: p, ...periodOf(other, businessToday())! };
  const f = checkDate(p.from, "from"), t = checkDate(p.to, "to"); if (!f.ok) return f; if (!t.ok) return t; if (t.value < f.value) return bad("to cannot be before from");
  return Date.parse(t.value) - Date.parse(f.value) > 3700 * 86_400_000 ? bad("that is more than ten years") : { ok: true, v: p, from: f.value, to: t.value };
}
/** The one person of this kind that was meant by what was said. */
async function named(env: Env, said: string, role: "customer" | "supplier" | "installer", other = ""): Promise<number> {
  const all = (await allProfiles(env)).filter((p) => p.roles.includes(role)), hit = near(said, all), one = hit.sure.length === 1 ? hit.sure[0] : hit.sure.find((p) => p.name.toLowerCase() === said.trim().toLowerCase()); if (one) return one.id;
  const l = (hit.sure.length ? hit.sure : hit.maybe).slice(0, 4).map((p) => p.name); if (l.length) throw new EngineError("invalid_input", `Which ${role} do you mean by "${said.trim()}": ${l.join(" or ")}?`);
  throw new EngineError("not_found", `There is no ${role} called ${said.trim()}.${other}`);
}
const COST = ["receivables.read", "job.read", "stock.value"] as const;

export const insightAsk: ReadCapability<Omit<Question, "installerId"> & { installerId?: number; installerName?: string }> = {
  id: "insight.ask", label: "A question about the business", permissions: ["receivables.read", "job.read", "quotation.read"],
  validate(p) {
    const b = dates(p, ["look", "by", "against", "partyId", "installerId", "installerName", "words"], "last_twelve_months"); if (!b.ok) return b; const v = b.v, look = v.look ?? "kept", by = v.by ?? (look === "quotes_won" ? "quote_size" : "month"), against = v.against ?? "before";
    if (!(LOOKS as readonly unknown[]).includes(look)) return bad(`look must be one of ${LOOKS.join(", ")}`); if (!(SPLITS as readonly unknown[]).includes(by)) return bad(`by must be one of ${SPLITS.join(", ")}`); if (!(AGAINST as readonly unknown[]).includes(against)) return bad(`against must be one of ${AGAINST.join(", ")}`);
    for (const k of ["partyId", "installerId"]) if (v[k] !== undefined && !id(v[k])) return bad(`${k} must be a record number`); for (const k of ["words", "installerName"]) if (v[k] !== undefined && !words(v[k])) return bad(`${k} must be a few words`);
    return { ok: true, value: { look: look as Look, by: by as Split, against: against as Question["against"], from: b.from, to: b.to, ...(v.partyId !== undefined ? { partyId: v.partyId as number } : {}), ...(v.installerId !== undefined ? { installerId: v.installerId as number } : {}), ...(v.installerName !== undefined ? { installerName: v.installerName as string } : {}), ...(v.words !== undefined ? { words: (v.words as string).trim() } : {}) } };
  },
  async run(env, viewer, { installerName, ...q }) { const installerId = q.installerId ?? (installerName === undefined ? undefined : await named(env, installerName, "installer")); return { ...(await insight(env, { ...q, ...(installerId !== undefined ? { installerId } : {}) }, businessToday(), viewer.perms.has("stock.value"))), derivedBy: "insight.insight" }; },
};
export const insightSuppliers: ReadCapability<{ from: string; to: string; supplierId?: number; otherId?: number; one?: string; other?: string; words?: string }> = {
  id: "insight.suppliers", label: "One supplier against another", permissions: ["receivables.read", "stock.value"],
  validate(p) {
    const b = dates(p, ["supplierId", "otherId", "one", "other", "words"], "last_two_years"); if (!b.ok) return b;
    for (const k of ["supplierId", "otherId"]) if (b.v[k] !== undefined && !id(b.v[k])) return bad(`${k} must be a record number`); for (const k of ["one", "other", "words"]) if (b.v[k] !== undefined && !words(b.v[k])) return bad(`${k} must be a few words`);
    const { asOf: _a, ...v } = b.v; return { ok: true, value: { ...(v as object), from: b.from, to: b.to } };
  },
  async run(env, _v, q) {
    const a = q.supplierId ?? (q.one ? await named(env, q.one, "supplier") : undefined), b = q.otherId ?? (q.other ? await named(env, q.other, "supplier") : undefined);
    if (a === undefined || b === undefined) { const l = (await allProfiles(env)).filter((p) => p.roles.includes("supplier") && p.id !== (a ?? b)).slice(0, 6).map((p) => p.name); throw new EngineError("invalid_input", l.length < (a ?? b ? 1 : 2) ? "There are not two suppliers on the books to compare." : a ?? b ? `Against which supplier: ${l.join(", ")}?` : `Which two suppliers: ${l.join(", ")}?`); }
    return { ...(await compareSuppliers(env, { supplierId: a, otherId: b, from: q.from, to: q.to, ...(q.words ? { words: q.words.trim() } : {}) }, businessToday())), derivedBy: "insight-suppliers.compareSuppliers" };
  },
};
export const insightWhatIf: ReadCapability<Omit<Dream, "withoutId"> & { withoutId?: number; without?: string }> = {
  id: "insight.what_if", label: "What if", permissions: COST,
  validate(p) {
    const b = dates(p, [...PERCENTS, "monthlyMinor", "goalMinor", "withoutId", "without", "partyId"], "last_twelve_months"); if (!b.ok) return b; const v = b.v;
    for (const k of PERCENTS) if (v[k] !== undefined && !(typeof v[k] === "number" && Number.isFinite(v[k]) && (v[k] as number) >= -90 && (v[k] as number) <= 500)) return bad(`${k} must be a percentage from -90 to 500`);
    for (const k of ["monthlyMinor", "goalMinor"]) if (v[k] !== undefined && !(typeof v[k] === "number" && Number.isSafeInteger(v[k]) && (v[k] as number) >= 1 && (v[k] as number) <= 100_000_000_000)) return bad(`${k} must be a whole number of cents`);
    for (const k of ["withoutId", "partyId"]) if (v[k] !== undefined && !id(v[k])) return bad(`${k} must be a record number`); if (v.without !== undefined && !words(v.without)) return bad("without must be a name");
    const { asOf: _a, ...rest } = v; return { ok: true, value: { ...(rest as object), from: b.from, to: b.to } };
  },
  async run(env, _v, { without, ...d }) { const withoutId = d.withoutId ?? (without === undefined ? undefined : await named(env, without, "customer")); return { ...(await dream(env, { ...d, ...(withoutId !== undefined ? { withoutId } : {}) }, businessToday())), derivedBy: "insight-dream.dream" }; },
};
/** What stands out, without a question (findings.ts): at most two, the most money first. */
export const insightWorthKnowing: ReadCapability<Record<string, never>> = {
  id: "insight.worth_knowing", label: "What is worth knowing", permissions: ["receivables.read", "job.read", "quotation.read"],
  validate(p) { return isObj(p) && !Object.keys(p).length ? { ok: true, value: {} } : bad("this request takes nothing"); },
  async run(env, viewer) {
    const w = await worthKnowing(env, businessToday(), viewer.perms.has("stock.value")), says = w.findings.length ? w.findings.map((f) => `${f.says} ${f.more}`).join(" ") : "Nothing stands out right now. I look at your prices against your suppliers', quotes that got no, customers who went quiet or pay later, and what you keep of each rand.";
    return { measure: "insight_worth_knowing", says, ...w, note: "Worked out from the records by fixed rules; it says what changed, never why.", derivedBy: "findings.worthKnowing" };
  },
};
export const INSIGHT_READS = [insightAsk, insightSuppliers, insightWhatIf, insightWorthKnowing];
