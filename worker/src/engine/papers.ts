// A PAPER (docs/decisions/papers.md): one photo of a delivery note, a supplier's bill, a shop slip or anything else, and ONE card on which a person says or corrects what it is and where it belongs, and approves once. What the picture shows is a
// starting answer, never a decision: nothing is recorded until a person approves, and whatever the paper does not show is asked for on the card, never guessed. Approving does the ordinary thing (an expense, a bill, a delivery) by its own rules.
import type { Env } from "../types";
import { planBill, type BillInput } from "./bills";
import type { CardField } from "./card-edit";
import { AS, checkWho, planWho, startWho, whoChoices, whoLines, WHO_PATHS, type WhoCard, type WhoPlan } from "./contact-card";
import { arrivalWords, checkArrival, FATES, MAX_PHOTOS, planArrival, requirePhotos, sentBy, type ArrivalInput, type ArrivalLine, type ArrivalPlanLine } from "./deliveries";
import { checkPhotoOf, type PhotoOf } from "./delivery-photos";
import { EngineError } from "./errors";
import { docLinesOf, EXPENSE_CATEGORIES, EXPENSE_METHODS, planExpense, type ExpenseInput } from "./expenses";
import type { JobShare } from "./job-shares";
import { allJobs, jobOrThrow } from "./jobs";
import { documentTotals, lineTotals, type Totals } from "./money";
import { allProfiles } from "./parties";
import type { EnginePermission } from "./permissions";
import { allOrders, orderProgress, orderSummary } from "./purchasing";
import { checkDate } from "./quotations";
import { allLocations } from "./stock";

type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max = 1_000_000_000_000): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const norm = (s: string): string => s.trim().replace(/\s+/g, " ").toLowerCase();
const rand = (minor: number): string => `R${(minor / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

export const PAPER = "engine.paper.record";
export const WHAT: Record<string, string> = { slip: "Shop slip, already paid", bill: "Supplier's bill, still to pay", delivery: "Delivery note", card: "Business card, add who it is", other: "Something else, just keep it" };
export const VAT: Record<string, string> = { "": "Not said yet", included: "Included in the prices", added: "Added to the prices", none: "None charged" };
const METHODS: Record<string, string> = { "": "Not said yet", eft: "EFT", cash: "Cash", card: "Card", cheque: "Cheque", other: "Another way" };
const TAX: Record<string, string> = { yes: "Yes", no: "No" };
const CATEGORY = (c: string): string => (c === "" ? "Not said yet" : c.replace(/_/g, " "));
const STANDARD_BP = 1500;

export interface PaperLine { description: string; quantityMilli: number; unit: string; unitPriceMinor: number; amountMinor: number;
  /** With place "split": "job:7", "none" (no job), or empty while nobody said. */
  forJob?: string }
/** What the card holds and what it was read as, in one shape for every kind of paper, so changing "what it is" loses nothing. Empty text means the paper did not show it. [place] is "general", "order:3", "job:7", or "split": each line says its own job. */
export interface PaperInput {
  captureId: number; what: string; place: string; supplierName: string; number: string; date: string; dueOn: string; vat: string; method: string; category: string; taxInvoice: string; lines: PaperLine[]; printedTotalMinor: number; note: string; photos: number[];
  /** The pages after the first, in order, and how many pages nobody could read. [photos] are other pictures put with it (the damage on a delivery). */
  pages: number[]; notRead: number;
  photoOf?: PhotoOf; delivery?: { orderId: number; locationId: number | null; lines: ArrivalLine[] }; plan?: PaperPlan;
  /** Only on a business card: who it is for (contact-card.ts). */
  who?: WhoCard;
}
export interface PaperPlan { supplierId: number | null; needs: string[]; problem: string; totals: Totals | null; comesTo: number; match: string[]; arrival: ArrivalPlanLine[] | null; notOnOrder: string[]; sentBy: string; jobs: PaperJob[]; who?: WhoPlan }
export interface PaperJob extends JobShare { name: string }
export const MAX_PAGES = 10, MAX_LINES = 100;
export const pagesOf = (p: PaperInput): number[] => [p.captureId, ...(p.pages ?? [])];
export const picturesOf = (p: PaperInput): number[] => [...pagesOf(p), ...p.photos];

const TEXTS: Array<[keyof PaperInput, number]> = [["supplierName", 80], ["number", 60], ["note", 300]];
const placeOf = (place: string): { kind: "general" } | { kind: "split" } | { kind: "order" | "job"; id: number } => { const m = /^(order|job):(\d{1,12})$/.exec(place); return m ? { kind: m[1] as "order" | "job", id: Number(m[2]) } : { kind: place === "split" ? "split" : "general" }; };
/** Where each kind of paper can live. A bill or a slip is a cost; a delivery is always against an order. */
const LIVES: Record<string, readonly string[]> = { slip: ["general", "job", "split"], bill: ["general", "order", "job", "split"], delivery: ["general", "order"], card: ["general"], other: ["general", "order", "job"] };

export function checkPaper(v: unknown): Checked<PaperInput> {
  if (!isObj(v)) return { ok: false, reason: "the paper must be an object" };
  const known = ["captureId", "what", "place", "supplierName", "number", "date", "dueOn", "vat", "method", "category", "taxInvoice", "lines", "printedTotalMinor", "note", "photos", "photoOf", "pages", "notRead", "delivery", "plan", "who"], stray = Object.keys(v).find((k) => !known.includes(k));
  if (stray) return { ok: false, reason: `${stray} is not a field of a paper` };
  if (!whole(v.captureId, 1)) return { ok: false, reason: "captureId must be a kept photo" };
  if (typeof v.what !== "string" || !Object.hasOwn(WHAT, v.what)) return { ok: false, reason: `what must be one of ${Object.keys(WHAT).join(", ")}` };
  const place = v.place ?? "general"; if (typeof place !== "string" || (place !== "general" && placeOf(place).kind === "general")) return { ok: false, reason: "place must be general, split, order:<number> or job:<number>" };
  const out: PaperInput = { captureId: v.captureId, what: v.what, place: LIVES[v.what].includes(placeOf(place).kind) ? place : "general", supplierName: "", number: "", date: "", dueOn: "", vat: "", method: "", category: "", taxInvoice: "no", lines: [], printedTotalMinor: 0, note: "", photos: [], pages: [], notRead: 0 };
  for (const [k, max] of TEXTS) { const t = v[k] ?? ""; if (typeof t !== "string" || t.trim().length > max) return { ok: false, reason: `${k} must be at most ${max} characters` }; (out as unknown as Obj)[k] = t.trim().replace(/\s+/g, " "); }
  for (const k of ["date", "dueOn"] as const) { const d = v[k] ?? ""; if (d === "") continue; const c = checkDate(d, k); if (!c.ok) return c; out[k] = c.value; }
  const choice = (k: "vat" | "method" | "category" | "taxInvoice", allowed: readonly string[]): string | null => { const c = v[k] ?? out[k]; if (typeof c !== "string" || !allowed.includes(c)) return `${k} must be one of ${allowed.filter(Boolean).join(", ")}`; out[k] = c; return null; };
  const bad = choice("vat", Object.keys(VAT)) ?? choice("method", ["", ...EXPENSE_METHODS]) ?? choice("category", ["", ...EXPENSE_CATEGORIES]) ?? choice("taxInvoice", Object.keys(TAX)); if (bad) return { ok: false, reason: bad };
  if (v.printedTotalMinor !== undefined) { if (!whole(v.printedTotalMinor, 0)) return { ok: false, reason: "printedTotalMinor must be whole cents" }; out.printedTotalMinor = v.printedTotalMinor; }
  const photos = v.photos ?? []; if (!Array.isArray(photos) || photos.length >= MAX_PHOTOS || photos.some((x) => !whole(x, 1) || x === v.captureId) || new Set(photos).size !== photos.length) return { ok: false, reason: `a paper may have at most ${MAX_PHOTOS - 1} more photos, each once` };
  out.photos = photos as number[];
  if (v.photoOf !== undefined) { const of = checkPhotoOf(v.photoOf, out.photos); if (!of) return { ok: false, reason: "photoOf must say what a photo shows" }; if (Object.keys(of).length) out.photoOf = of; }
  const pages = v.pages ?? []; if (!Array.isArray(pages) || pages.length >= MAX_PAGES || pages.some((x) => !whole(x, 1) || x === v.captureId || out.photos.includes(x)) || new Set(pages).size !== pages.length) return { ok: false, reason: `a paper may have at most ${MAX_PAGES} pages, each once` };
  out.pages = pages as number[];
  if (v.notRead !== undefined) { if (!whole(v.notRead, 0, 1000)) return { ok: false, reason: "notRead must be a number of pages" }; out.notRead = v.notRead; }
  const lines = v.lines ?? []; if (!Array.isArray(lines) || lines.length > MAX_LINES) return { ok: false, reason: `a paper may have at most ${MAX_LINES} lines` };
  for (const [i, l] of lines.entries()) {
    if (!isObj(l) || Object.keys(l).some((k) => !["description", "quantityMilli", "unit", "unitPriceMinor", "amountMinor", "forJob"].includes(k))) return { ok: false, reason: `line ${i + 1} must be {description, quantityMilli, unit, unitPriceMinor, amountMinor}` };
    if (typeof l.description !== "string" || !l.description.trim() || l.description.trim().length > 200) return { ok: false, reason: `line ${i + 1}: say what it is, in at most 200 characters` };
    if (!whole(l.quantityMilli, 1, 1_000_000_000) || !whole(l.unitPriceMinor, 0) || !whole(l.amountMinor, 0) || typeof (l.unit ?? "") !== "string" || String(l.unit ?? "").length > 20) return { ok: false, reason: `line ${i + 1}: the quantity must be more than nothing, and prices whole cents` };
    const forJob = l.forJob ?? ""; if (typeof forJob !== "string" || !/^(|none|job:[1-9]\d{0,11})$/.test(forJob)) return { ok: false, reason: `line ${i + 1}: forJob must be job:<number>, none, or empty` };
    out.lines.push({ forJob, description: l.description.trim(), quantityMilli: l.quantityMilli, unit: String(l.unit ?? "").trim(), unitPriceMinor: l.unitPriceMinor, amountMinor: l.amountMinor });
  }
  if (v.delivery !== undefined) {
    const d = v.delivery; if (!isObj(d)) return { ok: false, reason: "delivery must be an object" };
    const c = checkArrival({ orderId: d.orderId, receivedOn: "2026-01-01", locationId: d.locationId, lines: d.lines }); if (!c.ok) return c;
    out.delivery = { orderId: c.value.orderId, locationId: c.value.locationId, lines: c.value.lines ?? [] };
  }
  if (v.who !== undefined) { const w = checkWho(v.who); if (!w.ok) return w; out.who = w.value; }
  if (v.plan !== undefined) out.plan = v.plan as PaperPlan;   // shown to the approver, never trusted: worked out again at approval
  return { ok: true, value: out };
}
/** What this paper needs beyond the office permissions every paper needs: tying it to a job is job work. */
export const paperNeeds = (p: PaperInput): EnginePermission[] => (["job", "split"].includes(placeOf(p.place).kind) ? ["job.manage"] : []);

const suppliers = async (env: Env) => (await allProfiles(env)).filter((p) => p.roles.includes("supplier"));
/** The supplier with exactly this name (small and capital letters and spaces aside), or nobody yet. */
async function supplierNamed(env: Env, name: string): Promise<{ id: number; name: string } | null> { const n = norm(name); return n === "" ? null : (await suppliers(env)).find((p) => norm(p.name) === n) ?? null; }
/** For a FIRST reading only: a paper says "Floornet (Pty) Ltd" where the books say "Floornet". The one supplier whose name holds the other's, shown on the card, where a person can type another. */
async function supplierLike(env: Env, name: string): Promise<{ id: number; name: string } | null> {
  const n = norm(name), same = await supplierNamed(env, name); if (same || n.length < 4) return same;
  const near = (await suppliers(env)).filter((p) => norm(p.name).length >= 4 && (` ${n} `.includes(` ${norm(p.name)} `) || ` ${norm(p.name)} `.includes(` ${n} `)));
  return near.length === 1 ? near[0] : null;
}
/** Which order line a line on the paper is: the same words, else the only one whose words hold the other's. */
export function matchLine(words: string, order: ReadonlyArray<{ lineNo: number; description: string }>): number | null {
  const n = norm(words), same = order.filter((o) => norm(o.description) === n), near = same.length ? same : order.filter((o) => n.includes(norm(o.description)) || norm(o.description).includes(n));
  return near.length === 1 ? near[0].lineNo : null;
}
const taxBp = (vat: string): number => (vat === "none" || vat === "" ? 0 : STANDARD_BP);

const said = (l: PaperLine): string => (l.quantityMilli === 1000 ? l.description : `${l.quantityMilli / 1000}${l.unit ? ` ${l.unit}` : " x"} ${l.description}`.slice(0, 200));
export const expenseOf = (p: PaperInput, supplierId: number): ExpenseInput => {
  const input: ExpenseInput = { supplierId, incurredOn: p.date, method: p.method, category: p.category, currency: "ZAR", amountsIncludeTax: p.vat !== "added", lines: p.lines.map((l) => ({ description: said(l), amountMinor: l.amountMinor, taxBp: taxBp(p.vat) })), amountPaidMinor: 1, taxInvoiceHeld: p.taxInvoice === "yes", ...(p.number ? { supplierInvoiceNumber: p.number } : {}) };
  // what was paid is what the slip says was paid; taking VAT out of a line can miss it by a cent, which the expense's own rule allows for
  const sum = p.lines.reduce((n, l) => n + l.amountMinor, 0), gross = documentTotals(docLinesOf(input)).grossMinor, paid = p.vat !== "added" ? sum : Math.abs(p.printedTotalMinor - gross) <= p.lines.length ? p.printedTotalMinor : gross;
  return { ...input, amountPaidMinor: Math.max(1, paid) };
};
/** A bill is kept with its prices before VAT. A paper that prints them with VAT has it taken out here, and the bill still comes to what the paper says: a cent that rounding loses is its own line. On an order the unit prices are what is compared, so there the difference is said on the card instead. */
export async function billOf(env: Env, p: PaperInput, supplierId: number): Promise<BillInput> {
  const at = placeOf(p.place), orderId = at.kind === "order" ? at.id : undefined, order = orderId === undefined ? [] : await orderProgress(env, orderId), before = (minor: number): number => Math.round((minor * 10_000) / (10_000 + STANDARD_BP));
  const head = { supplierId, invoicedOn: p.date, ...(p.dueOn ? { dueOn: p.dueOn } : {}), currency: "ZAR", supplierInvoiceNumber: p.number, ...(orderId !== undefined ? { orderId } : {}), category: p.category, taxInvoiceHeld: p.taxInvoice === "yes" }, tax = taxBp(p.vat);
  if (p.vat === "included" && orderId === undefined) {
    const comes = (net: number): number => lineTotals({ description: "", quantityMilli: 1000, unit: null, unitPriceMinor: net, taxBp: tax } as Parameters<typeof lineTotals>[0]).grossMinor; let lost = 0;
    const lines = p.lines.map((l) => { let net = before(l.amountMinor); while (comes(net) > l.amountMinor) net -= 1; lost += l.amountMinor - comes(net); return { description: said(l), quantityMilli: 1000, unit: null as string | null, unitPriceMinor: net, taxBp: tax }; });
    return { ...head, lines: lost > 0 ? [...lines, { description: "Rounding", quantityMilli: 1000, unit: null, unitPriceMinor: lost, taxBp: 0 }] : lines } as BillInput;
  }
  return { ...head, lines: p.lines.map((l) => { const no = matchLine(l.description, order); return { ...(no !== null ? { orderLineNo: no } : {}), description: l.description, quantityMilli: l.quantityMilli, unit: l.unit || null, unitPriceMinor: p.vat === "included" ? before(l.unitPriceMinor) : l.unitPriceMinor, taxBp: tax }; }) } as BillInput;
}
export const arrivalOf = (p: PaperInput): ArrivalInput => ({ orderId: p.delivery!.orderId, receivedOn: p.date, locationId: p.delivery!.locationId, lines: p.delivery!.lines, deliveryNote: p.number, note: p.note, photos: picturesOf(p), photoOf: { ...Object.fromEntries(pagesOf(p).map((id) => [id, "note"])), ...p.photoOf } });

/** Starts the delivery from the paper: what it lists that the order still waits for has arrived. When none of its lines can be told apart on the order, everything still to come is offered, for the person to correct. */
async function startDelivery(env: Env, p: PaperInput, orderId: number): Promise<NonNullable<PaperInput["delivery"]>> {
  const waiting = (await orderProgress(env, orderId)).filter((l) => l.remainingMilli > 0), came = new Map<number, number>();
  for (const l of p.lines) { const no = matchLine(l.description, waiting); if (no !== null) came.set(no, (came.get(no) ?? 0) + l.quantityMilli); }
  return { orderId, locationId: null, lines: waiting.map((w) => ({ lineNo: w.lineNo, arrivedMilli: came.size === 0 ? w.remainingMilli : Math.min(came.get(w.lineNo) ?? 0, w.remainingMilli), badMilli: 0, fate: "", note: "" })) };
}

/** What each job carries: the lines given to it, by the document's own arithmetic. A cent that rounding put on its own line goes with the largest part. */
function shareOut(p: PaperInput, lines: Parameters<typeof documentTotals>[0], jobs: PaperJob[]): void {
  lines.forEach((l, i) => {
    const to = i < p.lines.length ? jobs.find((j) => p.lines[i].forJob === `job:${j.jobId}`) : [...jobs].sort((a, b) => b.grossMinor - a.grossMinor)[0], t = documentTotals([l]);
    if (to) { to.grossMinor += t.grossMinor; to.netMinor += t.netMinor; }
  });
}
const problemOf = async (run: () => Promise<void>): Promise<string> => { try { await run(); return ""; } catch (e) { if (e instanceof EngineError) return e.message; throw e; } };
/** The paper as it stands: who it is from, what still has to be said, and what approving would do. A paper that is not ready is still a card; it only cannot be approved yet. */
export async function stampPaper(env: Env, input: PaperInput): Promise<PaperInput> {
  const p: PaperInput = { ...input }; delete p.plan;
  await requirePhotos(env, picturesOf(p));
  for (const id of pagesOf(p)) if (await keptAlready(env, id)) throw new EngineError("duplicate", "That paper is already recorded.");
  const at = placeOf(p.place), order = at.kind === "order" ? await orderSummary(env, at.id) : null;
  if (at.kind === "order" && !order) throw new EngineError("not_found", "There is no such order.");
  if (at.kind === "job" && (await jobOrThrow(env, at.id)).cancelled) throw new EngineError("invalid_state", "That job was cancelled, so nothing can be tied to it.");
  if (p.what === "card") {
    delete p.delivery; const { needs, problem, match, ...who } = await planWho(env, p);
    p.plan = { supplierId: null, needs, problem, totals: null, comesTo: 0, match, arrival: null, notOnOrder: [], sentBy: await sentBy(env, p.captureId), jobs: [], who: { ...who, needs: [], problem: "", match: [] } };
    return p;
  }
  const supplier = order ? { id: order.supplierId, name: (await allProfiles(env)).find((x) => x.id === order.supplierId)?.name ?? p.supplierName } : await supplierNamed(env, p.supplierName);
  if (supplier) p.supplierName = supplier.name;
  const needs: string[] = [], notOnOrder: string[] = [], match: string[] = []; let totals: Totals | null = null, arrival: ArrivalPlanLine[] | null = null, problem = "", comesTo = 0;
  if (p.what !== "delivery") delete p.delivery;
  const jobs: PaperJob[] = [];
  if (at.kind === "split") for (const id of new Set(p.lines.flatMap((l) => { const j = placeOf(l.forJob ?? ""); return j.kind === "job" ? [j.id] : []; }))) {
    const j = await jobOrThrow(env, id); if (j.cancelled) throw new EngineError("invalid_state", "That job was cancelled, so nothing can be tied to it.");
    jobs.push({ jobId: id, name: j.description, grossMinor: 0, netMinor: 0 });
  }
  if (p.what === "delivery") {
    if (!order) { delete p.delivery; needs.push("Which order this delivery is for"); }
    else {
      const open = (await orderProgress(env, order.id)).filter((l) => l.remainingMilli > 0);
      for (const l of p.lines) if (matchLine(l.description, open) === null) notOnOrder.push(`${l.quantityMilli / 1000}${l.unit ? ` ${l.unit}` : ""} ${l.description}`);
      if (p.delivery?.orderId !== order.id) p.delivery = await startDelivery(env, p, order.id);
      if (p.date === "") needs.push("The date");
      if (needs.length === 0) problem = await problemOf(async () => { const a = await planArrival(env, arrivalOf(p)); p.delivery = { orderId: order.id, locationId: a.locationId, lines: a.lines }; arrival = a.plan; });
    }
  } else if (p.what !== "other") {
    if (p.supplierName === "") needs.push("Who it is from");
    if (p.date === "") needs.push("The date");
    if (p.lines.length === 0 || p.lines.every((l) => l.amountMinor === 0)) needs.push("What was bought and for how much");
    if (p.vat === "") needs.push("Whether the prices include VAT");
    if (p.what === "slip" && p.method === "") needs.push("How it was paid");
    if (p.what === "bill" && p.number === "") needs.push("Their invoice number");
    if (p.category === "") needs.push("What it was for");
    if (at.kind === "split" && p.lines.some((l) => !l.forJob)) needs.push("Which job each line is for");
    if (needs.length === 0) {
      if (p.what === "slip") { const e = expenseOf(p, supplier?.id ?? 0); totals = documentTotals(docLinesOf(e)); shareOut(p, docLinesOf(e), jobs); comesTo = e.amountPaidMinor; if (supplier) problem = await problemOf(async () => { await planExpense(env, e); }); }
      else {
        const b = await billOf(env, p, supplier?.id ?? 0); totals = documentTotals(b.lines.map((l) => ({ ...l, unit: l.unit ?? null }))); comesTo = totals.grossMinor; shareOut(p, b.lines.map((l) => ({ ...l, unit: l.unit ?? null })), jobs);
        if (supplier) problem = await problemOf(async () => { const plan = await planBill(env, b); for (const l of plan.match.lines) for (const x of l.variances) match.push(`${b.lines[l.lineNo - 1].description}: ${x === "quantity" ? "charged for more than arrived" : x === "price" ? "not the price on the order" : x === "tax_rate" ? "not the VAT on the order" : "not on the order"}`); });
      }
    }
  }
  if (totals && p.printedTotalMinor > 0 && comesTo !== p.printedTotalMinor) match.unshift(`The paper says ${rand(p.printedTotalMinor)}, but this comes to ${rand(comesTo)}`);
  p.plan = { supplierId: supplier?.id ?? null, needs, problem, totals, comesTo, match, arrival, notOnOrder, sentBy: await sentBy(env, p.captureId), jobs };
  return p;
}

/** A line's own figures follow the one that was corrected: quantity times price is the amount. */
export function followPaper(p: PaperInput, paths: readonly string[]): void {
  p.lines.forEach((l, i) => {
    const hit = (k: string) => paths.includes(`lines.${i}.${k}`);
    if (hit("quantityMilli") || hit("unitPriceMinor")) l.amountMinor = Math.round((l.quantityMilli * l.unitPriceMinor) / 1000);
    else if (hit("amountMinor")) { const each = (l.amountMinor * 1000) / l.quantityMilli; if (Number.isInteger(each)) l.unitPriceMinor = each; else { l.quantityMilli = 1000; l.unitPriceMinor = l.amountMinor; } }
  });
  // part of a line put on a line of its own, so that each part can go to its own job
  for (let i = p.lines.length - 1; i >= 0; i--) {
    const { apartMilli, apartMinor, ...l } = p.lines[i] as PaperLine & { apartMilli?: number; apartMinor?: number }; p.lines[i] = l;
    const part = apartMilli ?? apartMinor ?? 0, all = apartMilli !== undefined ? l.quantityMilli : l.amountMinor; if (part === 0) continue;
    if (part >= all) throw new EngineError("invalid_input", "The part to move must be less than the whole line.");
    if (p.lines.length >= MAX_LINES) throw new EngineError("invalid_state", `A paper may have at most ${MAX_LINES} lines.`);
    const amount = apartMilli !== undefined ? Math.round((l.amountMinor * part) / all) : part, rest = l.amountMinor - amount;
    p.lines.splice(i, 1, apartMilli !== undefined ? { ...l, quantityMilli: all - part, amountMinor: rest } : { ...l, amountMinor: rest, unitPriceMinor: rest }, apartMilli !== undefined ? { ...l, quantityMilli: part, amountMinor: amount, forJob: "" } : { ...l, amountMinor: amount, unitPriceMinor: amount, forJob: "" });
  }
}

// ---- the card ----
export interface PaperCardLine { label: string; value: string; at?: string }
export function paperCard(p: PaperInput, placeName: string, locationName: string): PaperCardLine[] {
  const plan = p.plan, out: PaperCardLine[] = [{ label: "What it is", value: WHAT[p.what], at: "what" }, ...(p.what === "card" ? [] : [{ label: "Where it belongs", value: placeName, at: "place" }])];
  for (const n of plan?.needs ?? []) out.push({ label: "Still to say", value: n });
  if (plan?.problem) out.push({ label: "Look at this", value: plan.problem });
  if (p.notRead > 0) out.push({ label: "Look at this", value: `${p.notRead === 1 ? "One page" : `${p.notRead} pages`} could not be read, so check the lines against the paper` });
  for (const m of plan?.match ?? []) out.push({ label: "Look at this", value: m });
  if (p.what === "card") return [...out, ...whoLines(p), ...(plan?.sentBy ? [{ label: "Sent by", value: plan.sentBy }] : []), { label: "Note", value: p.note || "None", at: "note" }];
  const split = placeOf(p.place).kind === "split", money = p.what === "slip" || p.what === "bill", day = p.date ? p.date.split("-").reverse().map(Number) : null;
  const date = (d: string): string => { const [y, m, n] = d.split("-").map(Number); return `${n} ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]} ${y}`; };
  if (p.what !== "delivery" || placeOf(p.place).kind !== "order") out.push({ label: "From", value: p.supplierName ? `${p.supplierName}${money && plan && plan.supplierId === null ? " (new, will be added)" : ""}` : "Not said", at: "supplierName" });
  else out.push({ label: "From", value: p.supplierName });
  out.push({ label: "Date", value: day ? date(p.date) : "Not said", at: "date" });
  if (p.what === "bill") out.push({ label: "Due", value: p.dueOn ? date(p.dueOn) : "Not said", at: "dueOn" });
  out.push({ label: p.what === "delivery" ? "Delivery note number" : p.what === "bill" ? "Their invoice number" : "Number on it", value: p.number || "None", at: "number" });
  if (p.what === "delivery") {
    (plan?.arrival ?? []).forEach((a, i) => out.push({ label: a.description, value: arrivalWords(a, p.delivery!.lines[i]), at: `delivery.lines.${i}` }));
    if (p.delivery && locationName) out.push({ label: "Goes into", value: locationName, at: "delivery.locationId" });
    for (const n of plan?.notOnOrder ?? []) out.push({ label: "On the paper, not on the order", value: n });
  } else p.lines.forEach((l, i) => { const q = l.quantityMilli === 1000 && !l.unit ? "" : `${l.quantityMilli / 1000}${l.unit ? ` ${l.unit}` : ""}`; out.push({ label: l.description, value: (p.what === "bill" || q) && l.unitPriceMinor > 0 ? `${q || "1"} at ${rand(l.unitPriceMinor)}, ${rand(l.amountMinor)}` : [q, rand(l.amountMinor)].filter(Boolean).join(", "), at: `lines.${i}` }); if (split) out[out.length - 1].value += `, for ${l.forJob === "none" ? "no job" : plan?.jobs.find((j) => l.forJob === `job:${j.jobId}`)?.name ?? "a job not said yet"}`; });
  if (money) out.push({ label: "VAT", value: VAT[p.vat], at: "vat" }, ...(p.what === "slip" ? [{ label: "Paid by", value: METHODS[p.method], at: "method" }] : []), { label: "For", value: CATEGORY(p.category), at: "category" }, { label: "Is it a tax invoice", value: TAX[p.taxInvoice], at: "taxInvoice" });
  if (plan?.sentBy) out.push({ label: "Sent by", value: plan.sentBy });
  out.push({ label: "Note", value: p.note || "None", at: "note" });
  if (plan?.totals && split) for (const j of plan.jobs) out.push({ label: `Counts on ${j.name}`, value: rand(j.grossMinor) });
  if (plan?.totals && money) out.push({ label: "Before VAT", value: rand(plan.totals.netMinor) }, { label: "VAT in it", value: rand(plan.totals.taxMinor) }, { label: "Total", value: rand(plan.comesTo) });
  return out;
}
/** The parts of a paper that can be corrected, by what it is. */
export function paperPaths(p: PaperInput): string[] {
  const each = (list: string, n: number, keys: string[]) => Array.from({ length: n }, (_x, i) => keys.map((k) => `${list}.${i}.${k}`)).flat(), top = ["what", "place", "date", "number", "note"];
  if (p.what === "delivery") return [...top, ...(placeOf(p.place).kind === "order" ? [] : ["supplierName"]), ...(p.delivery ? ["delivery.locationId", ...each("delivery.lines", p.delivery.lines.length, ["arrivedMilli", "badMilli", "fate", "note"])] : [])];
  if (p.what === "card") return ["what", "supplierName", ...WHO_PATHS, "note"];
  if (p.what === "other") return [...top, "supplierName", ...each("lines", p.lines.length, ["description"])];
  return [...top, "supplierName", "vat", "category", "taxInvoice", ...(p.what === "bill" ? ["dueOn"] : ["method"]), ...each("lines", p.lines.length, p.what === "bill" ? ["description", "quantityMilli", "unitPriceMinor"] : ["description", "amountMinor"]), ...(placeOf(p.place).kind === "split" ? p.lines.flatMap((l, i) => [`lines.${i}.forJob`, `lines.${i}.${l.quantityMilli === 1000 ? "apartMinor" : "apartMilli"}`]) : [])];
}
const options = (of: Record<string, string>) => Object.entries(of).map(([value, label]) => ({ value, label }));
const jobChoices = async (env: Env) => (await allJobs(env, { status: "any" }, "")).filter((x) => x.status !== "cancelled").sort((x, y) => Number(x.status === "done") - Number(y.status === "done") || y.id - x.id).slice(0, 30).map((j) => ({ value: `job:${j.id}`, label: `${j.partyName}: ${j.description}${j.status === "done" ? " (done)" : ""}` }));   // a bill often comes after the job is done
/** Every place this kind of paper can live, the likeliest first; the one it has now is always among them. */
export async function places(env: Env, p: PaperInput, can: (perm: EnginePermission) => boolean): Promise<Array<{ value: string; label: string }>> {
  const out = [{ value: "general", label: p.what === "delivery" ? "No order chosen" : p.what === "other" ? "Not tied to anything" : "General expense" }], lives = LIVES[p.what];
  if (lives.includes("order") && can("purchase.read")) {
    const all = (await allOrders(env, { status: "any" })).filter((o) => !o.cancelled && (p.what !== "delivery" || o.status !== "received")), names = new Map((await allProfiles(env)).map((x) => [x.id, x.name])), mine = p.plan?.supplierId ?? null;
    for (const o of all.sort((a, b) => Number(b.supplierId === mine) - Number(a.supplierId === mine) || b.id - a.id).slice(0, 20)) out.push({ value: `order:${o.id}`, label: `Order #${o.number ?? o.id}, ${names.get(o.supplierId) ?? "supplier"}` });
  }
  if (lives.includes("split") && can("job.manage") && p.lines.length > 0) out.push({ value: "split", label: "Several jobs, line by line" });
  if (lives.includes("job") && can("job.manage")) out.push(...await jobChoices(env));
  if (!out.some((o) => o.value === p.place)) out.push({ value: p.place, label: await placeLabel(env, p) });
  return out;
}
export async function placeLabel(env: Env, p: PaperInput): Promise<string> {
  const at = placeOf(p.place);
  if (at.kind === "split") return "Several jobs, line by line";
  if (at.kind === "general") return p.what === "delivery" ? "No order chosen" : p.what === "other" ? "Not tied to anything" : "General expense";
  if (at.kind === "order") { const o = await orderSummary(env, at.id); return `Order #${o?.number ?? at.id}`; }
  const j = await jobOrThrow(env, at.id); return `Job: ${j.description}`;
}
export async function paperChoices(env: Env, p: PaperInput, fields: CardField[], can: (perm: EnginePermission) => boolean): Promise<CardField[]> {
  const of: Record<string, Array<{ value: string; label: string }>> = { what: options(WHAT), vat: options(VAT), method: options(METHODS), taxInvoice: options(TAX), category: EXPENSE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY(c) })), fate: options(FATES), as: options(AS), ...(p.what === "card" ? { on: await whoChoices(env, p) } : {}), ...(fields.some((f) => f.path.endsWith(".forJob")) ? { forJob: [{ value: "", label: "Not said yet" }, { value: "none", label: "No job, a general expense" }, ...(can("job.manage") ? await jobChoices(env) : [])] } : {}) }, out: CardField[] = [];
  for (const f of fields) {
    if (f.kind !== "choice") { out.push(f); continue; }
    const key = f.path.slice(f.path.lastIndexOf(".") + 1), list = key === "place" ? await places(env, p, can) : key === "locationId" ? (await allLocations(env)).map((l) => ({ value: String(l.id), label: l.name })) : of[key];
    if (list && list.length) out.push({ ...f, options: list.some((o) => o.value === f.value) ? list : [...list, { value: f.value, label: "As it is now" }] });
  }
  return out;
}
export const PAPER_CHOICES = ["what", "place", "vat", "method", "category", "taxInvoice", "fate", "locationId", "forJob", "as", "on"];
export const PAPER_EMPTY = ["supplierName", "number", "note", "date", "dueOn", "person", "phone", "email", "address"], PAPER_DATES = ["date", "dueOn"];
export const PAPER_LABELS: Record<string, string> = { what: "What it is", place: "Where it belongs", supplierName: "From", number: "Number", date: "Date", dueOn: "Due", vat: "VAT", method: "Paid by", category: "For", taxInvoice: "Is it a tax invoice", forJob: "For which job", person: "Person", phone: "Phone", email: "Email", address: "Address", as: "They are", on: "On your books", apartMilli: "Move this many to a line of their own", apartMinor: "Move this amount to a line of its own" };
export { placeOf };

// ---- the first reading ----
/** The first card from what was read ([read] may be nothing at all), and from where the person stood when they took it. Everything here is a starting answer, shown and correctable. */
export async function firstPaper(env: Env, captureId: number, read: PaperStart | null, from: { kind: "order" | "job"; id: number } | null, as = ""): Promise<PaperInput> {
  if (read?.what === "card" || (as !== "" && (!read || read.what === "other"))) {   // photographed from the list of customers or suppliers, it is a business card unless it plainly is something else
    const p = { ...(await firstPaper(env, captureId, { ...read, what: undefined, supplierName: undefined }, null)), what: "card", supplierName: read?.supplierName ?? "", lines: [], printedTotalMinor: 0, date: "", number: "" } as PaperInput; await startWho(env, p, as === "customer" || as === "supplier" ? as : ""); return p;
  }
  const { orderNumber, ...r } = read ?? {}, like = r.supplierName ? await supplierLike(env, r.supplierName) : null, name = like?.name ?? r.supplierName ?? "";
  let what = r.what ?? "other", place = "general";
  if (from) { if (from.kind === "order" && what === "slip") what = "bill"; place = `${from.kind}:${from.id}`; }   // where they stood wins: an order is paid through a bill
  else if (what === "bill" || what === "delivery") {
    const open = (await allOrders(env, { status: "any" })).filter((o) => !o.cancelled && (what === "bill" || o.status !== "received")), numbered = open.filter((o) => orderNumber !== undefined && o.number === orderNumber && (name === "" || o.supplierId === like?.id)), theirs = like ? open.filter((o) => o.supplierId === like.id) : [];
    if (numbered.length === 1) place = `order:${numbered[0].id}`; else if (what === "delivery" && theirs.length === 1) place = `order:${theirs[0].id}`;
  }
  return { captureId, supplierName: name, number: "", date: "", dueOn: "", vat: "", method: "", category: "", taxInvoice: "no", lines: [], printedTotalMinor: 0, note: "", photos: [], pages: [], notRead: 0, ...Object.fromEntries(Object.entries(r).filter(([k]) => k !== "supplierName")), what, place } as PaperInput;
}
export type PaperStart = Partial<Omit<PaperInput, "captureId" | "plan" | "delivery" | "place" | "photos" | "pages" | "notRead">> & { orderNumber?: number };

// ---- reading (derived from paper.recorded) ----
export interface KeptPaper { eventId: number; captureId: number; what: string; from: string; number: string; date: string; note: string; photos: number[]; pages: number; documentId: number | null; orderId: number | null; jobId: number | null; jobIds: number[]; partyId?: number | null; at: string; eventIds: number[] }
/** Each paper as it was approved, with the pages photographed since (paper.page_added) after its own. */
async function kept(env: Env, where: string, ...binds: unknown[]): Promise<KeptPaper[]> {
  const rows = (await env.OFFICE_DB.prepare(`SELECT id, occurred_at, payload_json FROM eng_event WHERE type = 'paper.recorded' ${where}`).bind(...binds).all<{ id: number; occurred_at: string; payload_json: string }>()).results ?? []; if (rows.length === 0) return [];
  const later = ((await env.OFFICE_DB.prepare("SELECT id, payload_json FROM eng_event WHERE type = 'paper.page_added' ORDER BY id").all<{ id: number; payload_json: string }>()).results ?? []).map((e) => ({ id: e.id, ...(JSON.parse(e.payload_json) as { paperId: number; captureIds: number[] }) }));
  return rows.map((e) => {
    const p = JSON.parse(e.payload_json) as Partial<KeptPaper> & Pick<KeptPaper, "captureId" | "photos">, own = p.pages ?? 1, since = later.filter((x) => x.paperId === e.id), more = since.flatMap((x) => x.captureIds);
    return { ...p, jobIds: p.jobIds ?? (p.jobId ? [p.jobId] : []), pages: own + more.length, photos: [...p.photos.slice(0, own), ...more, ...p.photos.slice(own)], eventId: e.id, at: e.occurred_at, eventIds: [e.id, ...since.map((x) => x.id)] } as KeptPaper;
  });
}
/** The papers that hold this photo, as one of their first pages or one added since. */
const HOLDS = "AND (EXISTS (SELECT 1 FROM json_each(payload_json, '$.photos') j WHERE j.value = ?) OR id IN (SELECT json_extract(a.payload_json, '$.paperId') FROM eng_event a, json_each(a.payload_json, '$.captureIds') j WHERE a.type = 'paper.page_added' AND j.value = ?))";
const keptAlready = async (env: Env, captureId: number): Promise<boolean> => (await kept(env, HOLDS, captureId, captureId)).length > 0;
/** Whether these photos can still be added to a paper that was approved. They are kept with it and change no figure. */
export async function planPages(env: Env, paperId: number, count: number): Promise<KeptPaper> {
  const p = (await kept(env, "AND id = ?", paperId))[0]; if (!p) throw new EngineError("not_found", "There is no such paper.");
  if (count < 1 || p.pages + count > MAX_PAGES) throw new EngineError("invalid_state", `A paper may have at most ${MAX_PAGES} pages, so nothing was added.`);
  return p;
}
const pictures = (papers: KeptPaper[]) => papers.flatMap((p) => p.photos.map((photoId) => ({ photoId, on: p.date || p.at.slice(0, 10) })));
/** The photos of the papers behind one record: its own, and for an order every paper that belongs to it. */
export const paperPhotos = async (env: Env, ref: { documentId: number }): Promise<Array<{ photoId: number; on: string }>> => pictures(await kept(env, "AND (json_extract(payload_json, '$.documentId') = ? OR json_extract(payload_json, '$.orderId') = ?) ORDER BY id", ref.documentId, ref.documentId));
export const paperEventIds = async (env: Env, documentId: number): Promise<number[]> => (await kept(env, "AND json_extract(payload_json, '$.documentId') = ? ORDER BY id", documentId)).flatMap((p) => p.eventIds);
/** The business cards photographed for one customer or supplier. */
const cardsOf = (env: Env, partyId: number) => kept(env, "AND json_extract(payload_json, '$.partyId') = ? ORDER BY id", partyId);
export const partyPhotos = async (env: Env, partyId: number): Promise<Array<{ photoId: number; on: string }>> => pictures(await cardsOf(env, partyId));
export const partyPaperEvents = async (env: Env, partyId: number): Promise<number[]> => (await cardsOf(env, partyId)).flatMap((p) => p.eventIds);
/** Whether someone may see one kind of kept paper: whoever may see the record it belongs to. */
const maySee = (p: KeptPaper, has: (perm: EnginePermission) => boolean): boolean => (p.what === "slip" ? has("expense.read") || has("expense.record") : p.what === "bill" ? has("bill.read") : p.what === "delivery" ? has("purchase.read") : p.what === "card" ? has("party.read") : p.orderId !== null ? has("purchase.read") : p.jobId !== null ? has("job.read") : has("expense.record"));
export async function allPapers(env: Env, has: (perm: EnginePermission) => boolean, most = 200): Promise<Array<Omit<KeptPaper, "eventId" | "eventIds"> & { id: number; whatWords: string; title: string }>> {
  return (await kept(env, "ORDER BY id DESC LIMIT ?", most)).filter((p) => maySee(p, has)).map(({ eventId, eventIds: _all, ...p }) => ({ id: eventId, ...p, whatWords: WHAT[p.what].split(",")[0], title: [WHAT[p.what].split(",")[0], p.from].filter(Boolean).join(", ") }));
}
/** Whether this person may look at one photo of a paper: those who approve papers always, others only once it belongs to a record they may see. */
export async function mayOpenPaper(env: Env, captureId: number, has: (perm: EnginePermission) => boolean): Promise<boolean> {
  if (has("expense.record")) return true;
  return (await kept(env, HOLDS, captureId, captureId)).some((p) => maySee(p, has));
}
