// ONE ROUTE TO A PRINTED PAGE. Anything that can be read in the engine (a record, a report) is turned into a PrintModel here and nothing else: a neutral page of text (a title, who it is from and to, facts, tables and totals), with every figure
// ALREADY FORMATTED as the screen would say it. The renderer (print-render.ts) draws any PrintModel and knows nothing about invoices or reports, so a new kind of document is one small mapping in this file and no new layout code.
//
// Rules this file keeps:
//  - It READS through the same capabilities the screen uses (invokeRead), so a member only ever prints what they may see, and a cost the screen hides (null) prints as a dash, never a figure.
//  - It never works out a business figure. A line's total is the engine's own rounding (money.lineNetMinor); every other number is copied from the view or the report.
//  - A kind it has no mapping for still prints (its facts as a list), so the one route answers for every record.
import type { Env } from "../types";
import { businessProfile } from "./business";
import { applyBrand, checkBrandChange, currentBrand, DEFAULT_ACCENT, type LogoFact } from "./brand";
import { documentTotals, lineNetMinor } from "./money";
import { offerOf, optionName, type OtherOption } from "./quote-other";
import { madeOf } from "./quote-reopen";
import { depositOf } from "./deposit";
import { quotationSummary } from "./quotations";
import { partWords } from "./won";
import { bankText, placeOf } from "./pay-to";
import { invokeRead, type Member, type ReadOutcome } from "./operations";
import { partyProfile } from "./parties";

export interface PrintColumn { label: string; align: "left" | "right"; weight: number }
export interface PrintTable { heading: string | null; columns: PrintColumn[]; rows: string[][]; foot: string[][] }
export interface PrintTotal { label: string; value: string; strong?: boolean }
/** How this page is dressed: the business's own stationery as it stands now (engine/brand.ts), already reduced to what a page needs. Terms and bank details are only carried where that kind of page prints them. */
export interface PrintBrand {
  template: "classic" | "modern" | "minimal"; accent: string; font: "sans" | "serif"; spacing: "compact" | "standard" | "roomy";
  contact: string; letterhead: boolean;
  bankDetails: string | null; footerMessage: string | null; terms: string | null;
  logo: Pick<LogoFact, "key" | "format" | "width" | "height" | "crop" | "quality"> & { pale: boolean } | null;
}
export interface PrintModel {
  title: string;
  subtitle: string | null;
  kind?: string;                    // for a document: what it is (invoice, quotation, ...), so a door can decide whether it may be shown outside the business
  business: { name: string; lines: string[] };
  brand: PrintBrand;
  to: { heading: string; lines: string[] } | null;
  meta: Array<[string, string]>;
  tables: PrintTable[];
  totals: PrintTotal[];
  notes: string[];
  fileName: string;
}
export type PrintOutcome = { status: "ok"; model: PrintModel } | Exclude<ReadOutcome, { status: "ok" }>;

// ---- how figures read on paper (the same words the screen uses)
export const rand = (minor: number): string => { const [whole, rest] = (Math.abs(minor) / 100).toFixed(2).split("."); return `${minor < 0 ? "-" : ""}R${whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}.${rest}`; };
const money = (minor: unknown, currency?: unknown): string => (typeof minor !== "number" ? "-" : typeof currency === "string" && currency !== "" && currency !== "ZAR" ? `${currency} ${rand(minor).replace("R", "")}` : rand(minor));
const qty = (milli: unknown): string => (typeof milli !== "number" ? "" : String(Number((milli / 1000).toFixed(3))));
const pct = (bp: unknown): string => (typeof bp !== "number" ? "" : `${Number((bp / 100).toFixed(2))}%`);
const text = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const L: PrintColumn["align"] = "left", R: PrintColumn["align"] = "right";
const table = (heading: string | null, columns: PrintColumn[], rows: string[][], foot: string[][] = []): PrintTable => ({ heading, columns, rows, foot });
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "document";
const titleCase = (s: string): string => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const fail = (code: string, message: string): PrintOutcome => ({ status: "refused", code, message });

async function businessHeader(env: Env): Promise<PrintModel["business"]> {
  const p = await businessProfile(env);
  const lines = [p.address, p.vatNumber ? `VAT number ${p.vatNumber}` : null, p.companyRegistrationNumber ? `Registration ${p.companyRegistrationNumber}` : null].filter((x): x is string => !!x);
  return { name: p.tradingName || p.legalName || "", lines };
}

const TERMS_OF: Record<string, "invoiceTerms" | "quotationTerms" | "purchaseOrderTerms"> = { invoice: "invoiceTerms", quotation: "quotationTerms", purchase_order: "purchaseOrderTerms" };
/** The brand a page is drawn in. A PREVIEW is unsaved choices laid over the current brand for this page only (how the setup screen shows a change on the owner's own invoice before saving); nothing is recorded. */
export type BrandPreview = Record<string, unknown>;
async function brandFor(env: Env, kind: string | null, preview?: BrandPreview, paper?: { id: number; number: string }): Promise<PrintBrand> {
  let b = await currentBrand(env);
  if (preview) { const c = checkBrandChange(preview); if (c.ok) { const a = applyBrand(b, c.value); if (a.ok) b = a.next; } }
  const termsKey = kind ? TERMS_OF[kind] : undefined, place = kind === null ? null : paper ? await placeOf(env, paper.id, kind) : kind === "invoice" ? "final" : null;
  return {
    template: b.template ?? "classic", accent: b.accentColour ?? DEFAULT_ACCENT, font: b.font ?? "sans", spacing: b.spacing ?? "standard",
    letterhead: b.letterhead === true, contact: [b.phone, b.email, b.website].filter((x): x is string => !!x).join("  |  "),
    bankDetails: place === null ? null : bankText(b, place, paper?.number ? `${kind} ${paper.number}` : null), footerMessage: b.footerMessage ?? null, terms: termsKey ? b[termsKey] ?? null : null,
    logo: b.logo ? { key: b.logo.key, format: b.logo.format, width: b.logo.width, height: b.logo.height, crop: b.logo.crop, quality: b.logo.quality, pale: b.logo.pale === true } : null,
  };
}

// ---------------------------------------------------------------- records
const HEADING: Record<string, string> = { invoice: "Bill to", quotation: "Prepared for", credit_note: "Credit to", debit_note: "Debit to", purchase_order: "Supplier", goods_receipt: "Supplier", supplier_invoice: "From", expense: "Paid to" };
const KEYED_DATES: Array<[string, string]> = [["issuedOn", "Issued"], ["dueOn", "Due"], ["validUntil", "Valid until"], ["expectedOn", "Expected"], ["receivedOn", "Received"], ["paidOn", "Paid on"]];

async function documentModel(env: Env, view: RecordLike, id: number, preview?: BrandPreview): Promise<PrintModel> {
  const f = new Map(view.fields.map((x) => [x.key, x.value]));
  const kind = text(f.get("kind")) || "document";
  const currency = f.get("currency");
  const row = await env.OFFICE_DB.prepare("SELECT party_id FROM eng_document WHERE id = ?").bind(id).first<{ party_id: number }>();
  const party = row ? await partyProfile(env, row.party_id) : null;
  const toLines = party ? [party.name, party.contact.address, party.contact.email, party.contact.phone, party.contact.vatNumber ? `VAT number ${party.contact.vatNumber}` : null].filter((x): x is string => !!x) : [];
  const meta: Array<[string, string]> = [];
  if (f.get("number") !== null && f.get("number") !== undefined) meta.push(["Number", text(f.get("number"))]);
  for (const [key, label] of KEYED_DATES) if (text(f.get(key))) meta.push([label, text(f.get(key))]);
  for (const [key, label] of [["reference", "Reference"], ["supplierInvoiceNumber", "Supplier invoice"], ["status", "Status"]] as Array<[string, string]>) if (text(f.get(key))) meta.push([label, key === "status" ? titleCase(text(f.get(key))) : text(f.get(key))]);
  const lines = (view.collections.lines ?? []) as Array<Record<string, unknown>>;
  const cols = [{ label: "Description", align: L, weight: 5 }, { label: "Qty", align: R, weight: 1.1 }, { label: "Unit", align: L, weight: 1 }, { label: "Unit price", align: R, weight: 1.7 }, { label: "VAT", align: R, weight: 1 }, { label: "Total", align: R, weight: 1.8 }];
  const rowsOf = (of: Array<Record<string, unknown>>) => of.map((l) => [text(l.description), qty(l.quantityMilli), text(l.unit), money(l.unitPriceMinor, currency), pct(l.taxBp), money(num(l.quantityMilli) !== null && num(l.unitPriceMinor) !== null ? lineNetMinor(l.quantityMilli, l.unitPriceMinor) : null, currency)]);
  const rows = rowsOf(lines);
  const totals: PrintTotal[] = [];
  const push = (key: string, label: string, strong = false) => { const v = num(f.get(key)); if (v !== null) totals.push({ label, value: money(v, currency), strong }); };
  push("netMinor", "Subtotal"); push("taxMinor", "VAT"); push("grossMinor", "Total", true);
  const asks = kind === "quotation" ? (await quotationSummary(env, id))?.depositPercent ?? null : null, asked = (of: OtherOption["lines"]): Array<[string, string]> => { const d = depositOf(of, asks); return d ? [[`Deposit to start (${d.percent}%)`, money(d.grossMinor, currency)], ["When the work is done", money(d.restMinor, currency)]] : []; };
  for (const [label, value] of asked(lines as unknown as OtherOption["lines"])) totals.push({ label, value });
  if (kind === "invoice" || kind === "supplier_invoice") { push("allocatedMinor", "Paid"); push("outstandingMinor", "Balance due", true); }
  const notes = [text(f.get("note"))].filter(Boolean);
  // a quotation that still stands with two options shows both, each with its own total; once accepted it is the one that was taken
  const offer = kind === "quotation" && f.get("status") === "open" ? (await offerOf(env, id)).other : null;
  if (offer) {
    const both = [{ lines: lines as unknown as OtherOption["lines"], made: await madeOf(env, id, lines.length) }, offer];
    const tables = both.map((o, i) => { const t = documentTotals(o.lines.map((l) => ({ description: l.description, quantityMilli: l.quantityMilli, unit: l.unit, unitPriceMinor: l.unitPriceMinor, taxBp: l.taxBp }))); return table(`Option ${i + 1}: ${optionName(o, both[i === 0 ? 1 : 0])}`, cols, rowsOf(o.lines as unknown as Array<Record<string, unknown>>), [["Subtotal", "", "", "", "", money(t.netMinor, currency)], ["VAT", "", "", "", "", money(t.taxMinor, currency)], ["Total", "", "", "", "", money(t.grossMinor, currency)], ...asked(o.lines).map(([l, m]) => [l, "", "", "", "", m])]); });
    const no = text(f.get("number"));
    return { title: titleCase(kind), subtitle: no ? `#${no}` : null, kind, business: await businessHeader(env), brand: await brandFor(env, kind, preview, { id, number: text(f.get("number")) }), to: toLines.length ? { heading: HEADING[kind] ?? "To", lines: toLines } : null, meta, tables, totals: [], notes: ["Choose one of the two options.", ...notes], fileName: slug(`${kind}-${no || id}`) };
  }
  const number = text(f.get("number"));
  const part = kind === "invoice" ? await partWords(env, id, (m) => money(m, currency)) : null;   // a deposit or a balance still says what the work is
  return { title: titleCase(kind), subtitle: number ? `#${number}` : null, kind, business: await businessHeader(env), brand: await brandFor(env, kind, preview, { id, number: text(f.get("number")) }), to: toLines.length ? { heading: HEADING[kind] ?? "To", lines: toLines } : null, meta, tables: [...(rows.length ? [table(null, cols, rows)] : []), ...(part ? [table("The work this is for", [{ label: "Description", align: L, weight: 5 }, { label: "Qty", align: R, weight: 1.1 }, { label: "Unit", align: L, weight: 1 }], part.work.map((l) => [l.description, qty(l.quantityMilli), text(l.unit)]))] : [])], totals, notes: [...(part?.notes ?? []), ...notes], fileName: slug(`${kind}-${number || id}`) };
}

interface RecordLike { title: string; fields: Array<{ key: string; label: string; value: string | number | boolean | null }>; collections: Record<string, unknown[]> }

/** Any record, by the same read the screen uses. */
export async function printRecord(env: Env, member: Member, kind: string, id: number, preview?: BrandPreview): Promise<PrintOutcome> {
  const o = await invokeRead(env, member, "records.get", { kind, id });
  if (o.status !== "ok") return o;
  const view = o.result as RecordLike & { ref?: { kind: string } };
  if (!view || !Array.isArray(view.fields)) return fail("not_found", "There is nothing to print.");
  if (kind === "document") return { status: "ok", model: await documentModel(env, view, id, preview) };
  // every other kind: its facts as a list, until it has a mapping of its own
  const facts = view.fields.filter((x) => x.value !== null && x.value !== "").map((x) => [x.label, typeof x.value === "boolean" ? (x.value ? "Yes" : "No") : text(x.value)]);
  return { status: "ok", model: { title: view.title, subtitle: null, business: await businessHeader(env), brand: await brandFor(env, null, preview), to: null, meta: [], tables: [table(null, [{ label: "", align: L, weight: 2 }, { label: "", align: L, weight: 4 }], facts)], totals: [], notes: [], fileName: slug(`${kind}-${id}`) } };
}

// ---------------------------------------------------------------- reports
const BUCKETS: Array<[string, string]> = [["notDue", "Not due"], ["d1to30", "1-30 days"], ["d31to60", "31-60 days"], ["d61to90", "61-90 days"], ["over90", "Over 90 days"]];
type Obj = Record<string, unknown>;
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
const obj = (v: unknown): Obj => (typeof v === "object" && v !== null ? (v as Obj) : {});

function aged(title: string, who: string, r: Obj): Omit<PrintModel, "business" | "brand" | "fileName"> {
  const cols = [{ label: who, align: L, weight: 3 } as PrintColumn, ...BUCKETS.map(([, label]) => ({ label, align: R, weight: 1.6 } as PrintColumn)), { label: "Total", align: R, weight: 1.8 }];
  const rows = arr(r.rows).map((x) => [text(x.partyName), ...BUCKETS.map(([k]) => money(obj(x.buckets)[k])), money(x.totalMinor)]);
  return { title, subtitle: `as at ${text(r.asOf)}`, to: null, meta: [], tables: [table(null, cols, rows, [["Total", ...BUCKETS.map(([k]) => money(obj(r.buckets)[k])), money(r.totalMinor)]])], totals: [], notes: ["Each unpaid document is placed by the days past its due date on the date shown. A document with no recorded due date counts 30 days from issue."] };
}

const REPORTS: Record<string, { read: string; params: string[]; map: (r: Obj) => Omit<PrintModel, "business" | "brand" | "fileName"> }> = {
  aged_receivables: { read: "reports.aged_receivables", params: ["asOf"], map: (r) => aged("Money owed to us", "Customer", r) },
  aged_payables: { read: "reports.aged_payables", params: ["asOf"], map: (r) => aged("Money we owe", "Supplier", r) },
  job_profit: {
    read: "reports.job_profit", params: ["asOf"],
    map: (r) => {
      const shown = r.stockCostShown === true;
      const rows = arr(r.rows).map((x) => [text(x.description), text(x.partyName), titleCase(text(x.status)), money(x.incomeMinor), shown ? money(x.costMinor) : "-", shown ? money(x.profitMinor) : "-", shown && num(x.marginPercent) !== null ? `${x.marginPercent}%` : "-"]);
      const t = obj(r.totals);
      const warnings = arr(r.rows).flatMap((x) => arr(x.warnings).map((w) => `${text(x.description)}: ${text(w.text)}`));
      return { title: "What each job earned", subtitle: null, to: null, meta: [], tables: [table(null, [{ label: "Job", align: L, weight: 3 }, { label: "Customer", align: L, weight: 2.2 }, { label: "Status", align: L, weight: 1.2 }, { label: "Invoiced", align: R, weight: 1.6 }, { label: "Cost", align: R, weight: 1.6 }, { label: "Profit", align: R, weight: 1.6 }, { label: "Margin", align: R, weight: 1 }], rows, [["Total", "", "", money(t.incomeMinor), shown ? money(t.costMinor) : "-", shown ? money(t.profitMinor) : "-", ""]])], totals: [], notes: ["Profit is invoiced before VAT, less expenses before VAT, stock issued at cost and labour.", ...warnings] };
    },
  },
  change: {
    read: "reports.change", params: ["from", "to"],
    map: (r) => {
      const c = obj(r.change), cur = obj(obj(r.current).totals), prev = obj(obj(r.previous).totals);
      const line = (label: string, k: string, ck: string) => [label, money(cur[k]), money(prev[k]), `${obj(c[ck]).direction === "up" ? "+" : obj(c[ck]).direction === "down" ? "-" : ""}${money(Math.abs(num(obj(c[ck]).amountMinor) ?? 0))}${num(obj(c[ck]).percent) === null ? "" : ` (${Math.abs(num(obj(c[ck]).percent) ?? 0)}%)`}`];
      return { title: "This period against the last", subtitle: `${text(obj(r.current).from)} to ${text(obj(r.current).to)}`, to: null, meta: [["Compared with", `${text(obj(r.previous).from)} to ${text(obj(r.previous).to)}`]], tables: [table(null, [{ label: "", align: L, weight: 2 }, { label: "This period", align: R, weight: 1.6 }, { label: "Previous", align: R, weight: 1.6 }, { label: "Change", align: R, weight: 2 }], [line("Income", "incomeMinor", "income"), line("Cost of sales", "costOfSalesMinor", "costOfSales"), line("Expenses", "expensesMinor", "expenses"), line("Profit", "profitMinor", "profit")])], totals: [], notes: [...arr(r.findings).map((x) => text(x.statement)), ...((Array.isArray(r.notEstablished) ? r.notEstablished : []) as unknown[]).map((x) => `Not known from the books: ${text(x)}`)] };
    },
  },
  statement: {
    read: "party.statement", params: ["partyId", "from", "to"],
    map: (r) => {
      const words: Record<string, string> = { invoice: "Invoice", debit_note: "Debit note", payment: "Payment received, thank you", credit: "Credit", refund: "Refund" };
      const rows = [["", "Balance brought forward", "", "", money(r.openingMinor)], ...arr(r.lines).map((l) => [text(l.on), `${words[text(l.what)] ?? titleCase(text(l.what))}${(l.what === "invoice" || l.what === "debit_note") && num(l.number) !== null ? ` #${l.number}` : ""}`, num(l.chargeMinor) ? money(l.chargeMinor) : "", num(l.paidMinor) ? money(l.paidMinor) : "", money(l.balanceMinor)])];
      const closing = num(r.closingMinor) ?? 0;
      return { title: "Statement of account", subtitle: `${text(r.from)} to ${text(r.to)}`, to: { heading: "To", lines: [text(r.customer), text(r.address), r.vatNumber ? `VAT number ${text(r.vatNumber)}` : ""].filter(Boolean) }, meta: [], tables: [table(null, [{ label: "Date", align: L, weight: 1.4 }, { label: "", align: L, weight: 3 }, { label: "Charged", align: R, weight: 1.6 }, { label: "Paid or credited", align: R, weight: 1.6 }, { label: "Balance", align: R, weight: 1.6 }], rows)], totals: [{ label: closing < 0 ? "In your favour" : "Now due", value: money(Math.abs(closing)), strong: true }], notes: [] };
    },
  },
  monthly: {
    read: "reports.monthly", params: ["months"],
    map: (r) => ({ title: "Month by month", subtitle: null, to: null, meta: [], tables: [table(null, [{ label: "Month", align: L, weight: 1.4 }, { label: "Income", align: R, weight: 1.6 }, { label: "Cost of sales", align: R, weight: 1.6 }, { label: "Expenses", align: R, weight: 1.6 }, { label: "Profit", align: R, weight: 1.6 }], arr(r.months).map((m) => [text(m.month), money(m.incomeMinor), money(m.costOfSalesMinor), money(m.expensesMinor), money(m.profitMinor)]))], totals: [], notes: [] }),
  },
};
export const PRINTABLE_REPORTS = Object.keys(REPORTS);

/** A report, by the same read the screen uses. `params` are passed through as given (the read checks them). */
export async function printReport(env: Env, member: Member, report: string, params: Record<string, string>, preview?: BrandPreview): Promise<PrintOutcome> {
  const spec = REPORTS[report];
  if (!spec) return fail("not_found", `There is no printable report called ${report}. Printable reports: ${PRINTABLE_REPORTS.join(", ")}.`);
  const given: Record<string, unknown> = {};
  for (const k of spec.params) if (params[k] !== undefined) given[k] = /^\d+$/.test(params[k]) && (k === "months" || k === "partyId") ? Number(params[k]) : params[k];
  const o = await invokeRead(env, member, spec.read, given);
  if (o.status !== "ok") return o;
  return { status: "ok", model: { ...spec.map(obj(o.result)), business: await businessHeader(env), brand: await brandFor(env, null, preview), fileName: slug(report) } };
}
