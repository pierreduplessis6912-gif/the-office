// GOVERNED MEASURES (docs/ROADMAP.md, business intelligence): the few business figures the owner will ask about, each defined ONCE here in plain words and computed from the books' own records, so every screen and every spoken answer agrees.
// Nothing here writes. Nothing is estimated: a figure is a sum of recorded amounts, and each row names the records behind it (a document, a job) so it can be opened. What is not known is left out, never filled in.
//  - AGED balances: what is still owed to the business (invoices) or by it (supplier bills), by how many days past its due date, as at a date. The due date is the recorded one; an invoice with none is due 30 days after it was issued.
//  - JOB PROFIT: for each job, what was invoiced (before VAT) less what it cost (expenses tied to the job before VAT, plus stock issued to it at cost). Profit to date: a job still being worked on has costs yet to come.
// Money in whole cents. Stock cost is shown only to a member who may see stock values; without it a job's profit is not worked out, because half of it would be missing.
import type { Env } from "../types";
import { jobDocuments } from "./job-shares";
import { allBills, billInfo } from "./bills";
import { INVOICE_GRACE_DAYS, recordedDueOn } from "./attention";
import { allJobs, labourFor } from "./jobs";
import { expenseInfo } from "./expenses";
import { allocatedToDocument, documentTotals, isEffective, outstandingForParty } from "./ledger";
import { profitAndLoss } from "./ledger-reports";
import { allProfiles } from "./parties";
import { allQuotations } from "./quotations";
import { stockForJob } from "./stock";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);

export const MEASURES = [
  { id: "aged_receivables", label: "Owed to you, by age", definition: "Each customer invoice still unpaid, grouped by how many days past its due date it is on the chosen date. With no recorded due date, an invoice is due 30 days after it was issued. Credit notes and payments already applied are taken off.", source: "invoices and what has been allocated to them" },
  { id: "customer_sales", label: "Best customers", definition: "What each customer was invoiced in the period, VAT included, counting only invoices still in force and issued in the period, biggest first. Beside it, how much of that has been paid so far and what is still owing. Credit notes are not taken off.", source: "customer invoices and the payments allocated to them" },
  { id: "aged_payables", label: "You owe, by age", definition: "Each supplier bill still unpaid, grouped by how many days past its due date it is on the chosen date. A bill with no due date counts as not yet due.", source: "supplier invoices and what has been paid against them" },
  { id: "job_income", label: "Job income", definition: "What was invoiced for the job, before VAT, counting only invoices still in force.", source: "invoices tied to the job" },
  { id: "job_cost", label: "Job cost", definition: "Expenses tied to the job before VAT, plus the stock issued to the job at what it cost when it was bought, plus the time logged on the job at the hourly cost entered with it. If materials were bought for the job AND the same stock was issued to it, the row warns that one may be counted twice.", source: "expenses tied to the job, stock issued to it and time logged on it" },
  { id: "job_profit", label: "Job profit to date", definition: "Job income less job cost. A job still being worked on has costs yet to come, so this is profit so far, not the final figure. Shown only to someone who may see stock values.", source: "job income and job cost" },
  { id: "job_margin", label: "Job margin", definition: "Job profit as a share of job income, in whole percent. Not shown when nothing has been invoiced.", source: "job profit and job income" },
  { id: "job_margin_views", label: "Margin on a sale", definition: "The margin on the job an invoice belongs to, shown with materials only, and with labour as well when time has been logged. When no time has been logged the answer says labour is not factored in. Shown only to someone who may see stock values.", source: "the job's invoices, expenses, stock issued and time logged" },
  { id: "job_margin_history", label: "Margin against your own earlier jobs", definition: "For each product issued to the job, the other finished jobs that used it, with each one's margin and an overall figure (their total profit over their total income). With fewer than two earlier jobs no overall figure is given and the answer says so. Shown only to someone who may see stock values.", source: "finished jobs, their invoices, expenses, stock issued and time logged" },
  { id: "supplier_price_change", label: "Supplier price change", definition: "What a product cost the last time it came in, against the time before (or the last time on or before a date you give), per supplier. A receipt that was reversed is ignored. Shown only to someone who may see stock values.", source: "stock receipts and the supplier bills they came in on" },
  { id: "margin_suggestions", label: "Suggestions about a job's margin", definition: "Short suggestions from named rules, each with the facts it rests on: margin under (or over) what your earlier jobs of the same product made, labour heavier than usual, a supplier price that rose, hours not logged. Advice only; it records nothing. Shown only to someone who may see stock values.", source: "the job's margin, your earlier finished jobs and supplier receipts" },
  { id: "morning_note", label: "The morning note", definition: "The same margin rules the orb answers with when asked, run over jobs finished in the last three days and supplier prices that rose in the last fourteen, once a day: at most four items, each with the rule and the facts behind it, and nothing when nothing qualifies. Advice only; records nothing; left out for a member who may not see stock values.", source: "margin suggestions and supplier price change" },
  { id: "period_change", label: "This period against the one before", definition: "Income, cost of sales, expenses and profit from the books for a period, against the period of the same length straight before it. A change is the difference and its percent of the earlier figure (none when the earlier figure was nothing). Nothing here says why a figure changed.", source: "the books' profit and loss" },
  { id: "monthly_trend", label: "Month by month", definition: "Income, costs and profit from the books for each of the last months, oldest first, so a trend can be seen.", source: "the books' profit and loss" },
] as const;

export const AGE_BUCKETS = ["notDue", "d1to30", "d31to60", "d61to90", "over90"] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];
const addDays = (iso: string, n: number): string => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
export const bucketOf = (dueOn: string, asOf: string): AgeBucket => { const late = daysBetween(dueOn, asOf); return late <= 0 ? "notDue" : late <= 30 ? "d1to30" : late <= 60 ? "d31to60" : late <= 90 ? "d61to90" : "over90"; };
const rand = (minor: number): string => { const [whole, rest] = (Math.abs(minor) / 100).toFixed(2).split("."); return `${minor < 0 ? "-" : ""}R${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${rest}`; };
const empty = (): Record<AgeBucket, number> => ({ notDue: 0, d1to30: 0, d31to60: 0, d61to90: 0, over90: 0 });

export interface AgedItem { ref: { kind: "document"; id: number }; number: number | null; dueOn: string; dueRecorded: boolean; daysLate: number; bucket: AgeBucket; outstandingMinor: number }
export interface AgedRow { partyId: number; partyName: string; totalMinor: number; buckets: Record<AgeBucket, number>; items: AgedItem[] }
export interface Aged { asOf: string; totalMinor: number; buckets: Record<AgeBucket, number>; rows: AgedRow[]; measure: string }

function fold(asOf: string, measure: string, rows: AgedRow[]): Aged {
  const buckets = empty();
  for (const r of rows) for (const k of AGE_BUCKETS) buckets[k] += r.buckets[k];
  rows.sort((a, b) => (b.totalMinor - a.totalMinor) || a.partyName.localeCompare(b.partyName));
  return { asOf, totalMinor: rows.reduce((s, r) => s + r.totalMinor, 0), buckets, rows, measure };
}

export async function agedReceivables(env: Env, asOf: string): Promise<Aged> {
  const rows: AgedRow[] = [];
  for (const p of await allProfiles(env)) {
    const row: AgedRow = { partyId: p.id, partyName: p.name, totalMinor: 0, buckets: empty(), items: [] };
    for (const d of (await outstandingForParty(env, p.id)).documents) {
      if (d.kind !== "invoice" || d.outstandingMinor <= 0 || d.issuedOn > asOf) continue;
      const recorded = await recordedDueOn(env, d.id);
      const dueOn = recorded ?? addDays(d.issuedOn, INVOICE_GRACE_DAYS), bucket = bucketOf(dueOn, asOf);
      row.items.push({ ref: { kind: "document", id: d.id }, number: d.number, dueOn, dueRecorded: recorded !== null, daysLate: Math.max(0, daysBetween(dueOn, asOf)), bucket, outstandingMinor: d.outstandingMinor });
      row.buckets[bucket] += d.outstandingMinor; row.totalMinor += d.outstandingMinor;
    }
    if (row.items.length > 0) rows.push(row);
  }
  return fold(asOf, "aged_receivables", rows);
}

export async function agedPayables(env: Env, asOf: string): Promise<Aged> {
  const by = new Map<number, AgedRow>();
  for (const b of await allBills(env, { status: "outstanding" })) {
    if (b.outstandingMinor <= 0 || b.invoicedOn > asOf) continue;
    const row = by.get(b.supplierId) ?? { partyId: b.supplierId, partyName: b.supplierName ?? `Supplier #${b.supplierId}`, totalMinor: 0, buckets: empty(), items: [] };
    const dueOn = b.dueOn ?? asOf, bucket = b.dueOn === null ? "notDue" : bucketOf(b.dueOn, asOf);
    row.items.push({ ref: b.ref, number: b.number, dueOn, dueRecorded: b.dueOn !== null, daysLate: Math.max(0, daysBetween(dueOn, asOf)), bucket, outstandingMinor: b.outstandingMinor });
    row.buckets[bucket] += b.outstandingMinor; row.totalMinor += b.outstandingMinor; by.set(b.supplierId, row);
  }
  return fold(asOf, "aged_payables", [...by.values()]);
}

export interface JobProfitRow {
  jobId: number; description: string; partyId: number; partyName: string; status: "open" | "done" | "cancelled";
  quotedNetMinor: number; incomeMinor: number; paidMinor: number; invoicedGrossMinor: number; expensesMinor: number; stockCostMinor: number | null; labourMinor: number | null; labourMinutes: number; warnings: Array<{ kind: string; text: string }>; costMinor: number | null; profitMinor: number | null; marginPercent: number | null;
  varianceToQuoteMinor: number | null; documents: Array<{ id: number; kind: string }>;
}
export interface JobProfit { rows: JobProfitRow[]; totals: { incomeMinor: number; costMinor: number | null; profitMinor: number | null }; stockCostShown: boolean; measure: string }

export async function jobProfit(env: Env, today: string, showStockValue: boolean): Promise<JobProfit> {
  const standing = new Map((await allQuotations(env)).map((q) => [q.id, q.status]));
  const rows: JobProfitRow[] = [];
  for (const j of await allJobs(env, { status: "any" }, today)) {
    if (j.status === "cancelled") continue;
    const links = await jobDocuments(env, j.id);
    let quoted = 0, income = 0, grossInvoiced = 0, paid = 0, expenses = 0, materials = 0; const documents: Array<{ id: number; kind: string }> = [];
    for (const l of links) {
      if (!(await isEffective(env, "document", l.document_id))) continue;
      const t = l.share ?? (await documentTotals(env, l.document_id));   // only its part of a bill it shares (job-shares.ts)
      documents.push({ id: l.document_id, kind: l.kind });
      if (l.kind === "quotation") { if (standing.get(l.document_id) !== "superseded") quoted += t.netMinor; }
      else if (l.kind === "invoice") { income += t.netMinor; grossInvoiced += t.grossMinor; paid += await allocatedToDocument(env, l.document_id); }
      else if (l.kind === "expense") { expenses += t.netMinor; if ((await expenseInfo(env, l.document_id))?.category === "materials") materials += t.netMinor; }
      else if (l.kind === "supplier_invoice") { expenses += t.netMinor; if ((await billInfo(env, l.document_id))?.category === "materials") materials += t.netMinor; }
    }
    const stock = showStockValue ? (await stockForJob(env, j.id, j.reference)).costMinor : null;
    const lab = await labourFor(env, j.id), labour = showStockValue ? lab.costMinor : null;
    const warnings: Array<{ kind: string; text: string }> = [];
    if (stock !== null && stock > 0 && materials > 0) warnings.push({ kind: "materials_and_stock", text: `Materials bought for this job (${rand(materials)}) and stock issued to it (${rand(stock)}) are both counted as cost. If they are the same goods, one of them is counted twice.` });
    const cost = stock === null || labour === null ? null : expenses + stock + labour, profit = cost === null ? null : income - cost;
    rows.push({ jobId: j.id, description: j.description, partyId: j.partyId, partyName: j.partyName, status: j.status, quotedNetMinor: quoted, incomeMinor: income, paidMinor: paid, invoicedGrossMinor: grossInvoiced, expensesMinor: expenses, stockCostMinor: stock, labourMinor: labour, labourMinutes: lab.minutes, warnings, costMinor: cost, profitMinor: profit, marginPercent: profit !== null && income > 0 ? Math.round((profit * 100) / income) : null, varianceToQuoteMinor: quoted > 0 && income > 0 ? income - quoted : null, documents });
  }
  rows.sort((a, b) => (b.profitMinor ?? Number.NEGATIVE_INFINITY) - (a.profitMinor ?? Number.NEGATIVE_INFINITY) || a.jobId - b.jobId);
  const income = rows.reduce((s, r) => s + r.incomeMinor, 0);
  return { rows, totals: { incomeMinor: income, costMinor: showStockValue ? rows.reduce((s, r) => s + (r.costMinor ?? 0), 0) : null, profitMinor: showStockValue ? rows.reduce((s, r) => s + (r.profitMinor ?? 0), 0) : null }, stockCostShown: showStockValue, measure: "job_profit" };
}

// ---- margin on a sale: the job an invoice belongs to, its materials and its labour, shown more than one way. Labour is a CHOICE the owner makes (materials only, or with labour); when no time has been logged the answer says labour is not factored and gives no "with labour" figure, so a materials-only margin is never presented as the final one. Stock and labour cost are shown only to a member who may see stock values.
export interface MarginView { costMinor: number; profitMinor: number; marginPercent: number | null }
export type MarginResult =
  | { found: false; reason: "not_tied_to_a_job" | "no_such_job"; measure: string }
  | { found: true; jobId: number; description: string; partyName: string; status: string; incomeMinor: number; documents: Array<{ id: number; kind: string }>; costShown: boolean;
      materialsOnly: (MarginView & { expensesMinor: number; stockMinor: number }) | null; withLabour: (MarginView & { labourMinor: number; labourMinutes: number }) | null; labourLogged: boolean; notFactored: string[];
      withheld: string[]; warnings: Array<{ kind: string; text: string }>;
      sources: { stock: Array<{ moveId: number; name: string; valueMinor: number; occurredOn: string }>; time: Array<{ id: number; workedOn: string; minutes: number; costMinor: number }> }; measure: string };
const viewOf = (income: number, cost: number): MarginView => ({ costMinor: cost, profitMinor: income - cost, marginPercent: income > 0 ? Math.round(((income - cost) * 100) / income) : null });

export async function marginFor(env: Env, today: string, showStockValue: boolean, scope: { jobId?: number; documentId?: number }): Promise<MarginResult> {
  let jobId: number | null = scope.jobId ?? null;
  if (jobId === null && scope.documentId !== undefined) jobId = (await many<{ job_id: number }>(env, "SELECT job_id FROM eng_job_link WHERE document_id = ? ORDER BY id LIMIT 1", scope.documentId))[0]?.job_id ?? null;
  if (jobId === null) return { found: false, reason: "not_tied_to_a_job", measure: "job_margin" };
  const row = (await jobProfit(env, today, showStockValue)).rows.find((r) => r.jobId === jobId);
  if (!row) return { found: false, reason: "no_such_job", measure: "job_margin" };
  const base = { found: true as const, jobId: row.jobId, description: row.description, partyName: row.partyName, status: row.status, incomeMinor: row.incomeMinor, documents: row.documents, costShown: showStockValue, warnings: row.warnings, measure: "job_margin" };
  if (!showStockValue || row.stockCostMinor === null) return { ...base, materialsOnly: null, withLabour: null, labourLogged: row.labourMinutes > 0, notFactored: [], withheld: ["what the materials and the labour cost, because this member may not see stock values"], sources: { stock: [], time: [] } };
  const job = (await allJobs(env, { status: "any" }, today)).find((j) => j.id === jobId);
  const stockLines = job ? (await stockForJob(env, jobId, job.reference)).issued : [];
  const lab = await labourFor(env, jobId), logged = lab.minutes > 0, materials = row.expensesMinor + row.stockCostMinor;
  return { ...base,
    materialsOnly: { ...viewOf(row.incomeMinor, materials), expensesMinor: row.expensesMinor, stockMinor: row.stockCostMinor },
    withLabour: logged ? { ...viewOf(row.incomeMinor, materials + lab.costMinor), labourMinor: lab.costMinor, labourMinutes: lab.minutes } : null,
    labourLogged: logged, notFactored: logged ? [] : ["labour"], withheld: [],
    sources: { stock: stockLines.map((m) => ({ moveId: m.moveId, name: m.name, valueMinor: m.valueMinor, occurredOn: m.occurredOn })), time: lab.entries.map((t) => ({ id: t.id, workedOn: t.workedOn, minutes: t.minutes, costMinor: t.costMinor })) } };
}

// ---- margin against the business's own history (slice 2): for each product issued to this job, the other FINISHED jobs that used the same product, with each one's margin and an overall figure. Grouped by product (Pierre's decision 2026-12-13). The overall figure is total profit over total income of those jobs, not an average of percents. With too little history the answer says so in words and gives no overall figure. Costs follow the same rule as the margin itself: a member who may not see stock values gets none of this.
export interface HistoryJob { jobId: number; description: string; partyName: string; incomeMinor: number; materialsOnlyPercent: number | null; withLabourPercent: number | null; labourLogged: boolean }
export interface HistoryProduct { itemId: number; name: string; otherJobs: HistoryJob[]; count: number; overallMaterialsOnlyPercent: number | null; overallWithLabourPercent: number | null; labourJobs: number; note: string | null }
export type MarginHistoryResult =
  | { found: false; reason: "not_tied_to_a_job" | "no_such_job"; measure: string }
  | { found: true; jobId: number; description: string; costShown: boolean; thisJob: { materialsOnlyPercent: number | null; withLabourPercent: number | null } | null; products: HistoryProduct[]; withheld: string[]; notes: string[]; measure: string };
const pctOf = (profit: number, income: number): number | null => (income > 0 ? Math.round((profit * 100) / income) : null);

export async function marginHistory(env: Env, today: string, showStockValue: boolean, scope: { jobId?: number; documentId?: number }): Promise<MarginHistoryResult> {
  const here = await marginFor(env, today, showStockValue, scope);
  if (!here.found) return { found: false, reason: here.reason, measure: "job_margin_history" };
  const base = { found: true as const, jobId: here.jobId, description: here.description, costShown: showStockValue, measure: "job_margin_history" };
  if (!showStockValue || here.materialsOnly === null) return { ...base, thisJob: null, products: [], withheld: ["how this job compares with your earlier ones, because that rests on what the materials and the labour cost and this member may not see stock values"], notes: [] };
  const thisJob = { materialsOnlyPercent: here.materialsOnly.marginPercent, withLabourPercent: here.withLabour ? here.withLabour.marginPercent : null };
  const jobs = await allJobs(env, { status: "any" }, today), profit = new Map((await jobProfit(env, today, true)).rows.map((r) => [r.jobId, r]));
  const mine = jobs.find((j) => j.id === here.jobId);
  const items = new Map<number, string>();
  for (const m of mine ? (await stockForJob(env, here.jobId, mine.reference)).issued : []) if (!items.has(m.itemId)) items.set(m.itemId, m.name);
  const products: HistoryProduct[] = [];
  for (const [itemId, name] of items) {
    const other: HistoryJob[] = []; let inc = 0, matProfit = 0, labInc = 0, labProfit = 0;
    for (const j of jobs) {
      if (j.id === here.jobId || j.status !== "done") continue;
      const row = profit.get(j.id); if (!row || row.stockCostMinor === null || row.incomeMinor <= 0) continue;
      if (!(await stockForJob(env, j.id, j.reference)).issued.some((m) => m.itemId === itemId)) continue;
      const materials = row.expensesMinor + row.stockCostMinor, logged = row.labourMinutes > 0 && row.labourMinor !== null;
      inc += row.incomeMinor; matProfit += row.incomeMinor - materials;
      if (logged) { labInc += row.incomeMinor; labProfit += row.incomeMinor - materials - (row.labourMinor as number); }
      other.push({ jobId: j.id, description: j.description, partyName: j.partyName, incomeMinor: row.incomeMinor, materialsOnlyPercent: pctOf(row.incomeMinor - materials, row.incomeMinor), withLabourPercent: logged ? pctOf(row.incomeMinor - materials - (row.labourMinor as number), row.incomeMinor) : null, labourLogged: logged });
    }
    other.sort((a, b) => b.jobId - a.jobId);
    const enough = other.length >= 2;
    products.push({ itemId, name, otherJobs: other, count: other.length, overallMaterialsOnlyPercent: enough ? pctOf(matProfit, inc) : null, overallWithLabourPercent: enough && other.filter((o) => o.labourLogged).length >= 2 ? pctOf(labProfit, labInc) : null, labourJobs: other.filter((o) => o.labourLogged).length,
      note: other.length === 0 ? `No other finished job used ${name}, so there is nothing to compare this one with yet.` : other.length === 1 ? `Only one other finished job used ${name}, so this is one comparison, not a pattern.` : null });
  }
  return { ...base, thisJob, products, withheld: [], notes: products.length === 0 ? ["No stock has been issued to this job, so there is no product to compare it by."] : [] };
}

// ---- supplier price change (slice 3): what a product cost the last time it came in, against an earlier time. Per product AND supplier (a receipt that came in on a supplier's bill names the supplier; one received by hand has none and is grouped on its own), never mixing two suppliers' prices. Unit cost is the receipt's value over its quantity. A receipt that was reversed is ignored. The baseline is the receipt before the latest one, or, when `since` is given, the latest receipt on or before that date. Costs are only shown to a member who may see stock values.
export interface PriceReceipt { moveId: number; documentId: number | null; on: string; unitCostMinor: number }
export interface PriceChangeRow { itemId: number; itemName: string; unit: string; supplierId: number | null; supplierName: string | null; receipts: number; latest: PriceReceipt; baseline: PriceReceipt | null; changeMinor: number | null; changePercent: number | null; direction: "up" | "down" | "same" | null; note: string | null }
export interface PriceChangeResult { costShown: boolean; since: string | null; rows: PriceChangeRow[]; withheld: string[]; measure: string }

/** Everything that came in and was not turned back, oldest first, with whose bill it came in on. */
export interface StockReceipt { id: number; item_id: number; name: string; unit: string; q: number; v: number; on: string; doc: number | null; sid: number | null; sname: string | null }
export async function stockReceipts(env: Env, itemId?: number): Promise<StockReceipt[]> {
  return many<StockReceipt>(env,
    "SELECT m.id AS id, m.item_id AS item_id, i.name AS name, i.unit AS unit, m.quantity_milli AS q, m.value_minor AS v, m.occurred_on AS \"on\", m.source_document_id AS doc, d.party_id AS sid, p.name AS sname FROM eng_stock_move m JOIN eng_item i ON i.id = m.item_id LEFT JOIN eng_document d ON d.id = m.source_document_id LEFT JOIN eng_party p ON p.id = d.party_id WHERE m.kind = 'receive' AND m.value_minor > 0 AND NOT EXISTS (SELECT 1 FROM eng_stock_move r WHERE r.reverses_move_id = m.id)" + (itemId !== undefined ? " AND m.item_id = ?" : "") + " ORDER BY m.occurred_on, m.id",
    ...(itemId !== undefined ? [itemId] : []));
}

export async function priceChange(env: Env, showStockValue: boolean, scope: { itemId?: number; since?: string }): Promise<PriceChangeResult> {
  const base = { costShown: showStockValue, since: scope.since ?? null, measure: "supplier_price_change" };
  if (!showStockValue) return { ...base, rows: [], withheld: ["what the products cost to buy, because this member may not see stock values"] };
  const recs = await stockReceipts(env, scope.itemId);
  const groups = new Map<string, typeof recs>();
  for (const r of recs) { const k = `${r.item_id}/${r.sid ?? "none"}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
  const rows: PriceChangeRow[] = [];
  for (const g of groups.values()) {
    const unitOf = (r: (typeof recs)[number]): PriceReceipt => ({ moveId: r.id, documentId: r.doc, on: r.on, unitCostMinor: Math.round((r.v * 1000) / r.q) });
    const latestRaw = g[g.length - 1], latest = unitOf(latestRaw);
    const earlier = g.slice(0, -1).filter((r) => scope.since === undefined || r.on <= scope.since);
    const baseRaw = earlier.length ? earlier[earlier.length - 1] : null, baseline = baseRaw ? unitOf(baseRaw) : null;
    const change = baseline ? latest.unitCostMinor - baseline.unitCostMinor : null;
    rows.push({ itemId: latestRaw.item_id, itemName: latestRaw.name, unit: latestRaw.unit, supplierId: latestRaw.sid, supplierName: latestRaw.sname, receipts: g.length, latest, baseline, changeMinor: change,
      changePercent: baseline && baseline.unitCostMinor > 0 ? Math.round(((change as number) * 1000) / baseline.unitCostMinor) / 10 : null,
      direction: change === null ? null : change > 0 ? "up" : change < 0 ? "down" : "same",
      note: baseline ? null : g.length === 1 ? `Only one receipt of ${latestRaw.name}${latestRaw.sname ? ` from ${latestRaw.sname}` : ""} is on record, so there is no earlier price to compare it with.` : `There is no receipt of ${latestRaw.name}${latestRaw.sname ? ` from ${latestRaw.sname}` : ""} on or before ${scope.since}, so there is nothing to compare the latest price with.` });
  }
  rows.sort((a, b) => Math.abs(b.changePercent ?? 0) - Math.abs(a.changePercent ?? 0) || a.itemId - b.itemId);
  return { ...base, rows, withheld: [] };
}

// ---- suggestions from named rules (slice 4). Asked for, never unprompted; each one names the rule that produced it and carries the facts it rests on, and a rule that finds nothing says nothing. Advice only: this records nothing. The words are written here from the figures, so no figure can appear that the result does not hold. The thresholds are named below and returned with the answer.
export const SUGGEST_GAP_POINTS = 5, SUGGEST_PRICE_RISE_PERCENT = 3;
export interface Evidence { label: string; percent?: number; valueMinor?: number; jobId?: number; moveId?: number; documentId?: number; on?: string }
export interface Suggestion { rule: string; kind: "suggestion" | "observation"; text: string; evidence: Evidence[] }
export type SuggestionsResult =
  | { found: false; reason: "not_tied_to_a_job" | "no_such_job"; measure: string }
  | { found: true; jobId: number; description: string; costShown: boolean; suggestions: Suggestion[]; noneBecause: string | null; notes: string[]; withheld: string[]; thresholds: { gapPoints: number; priceRisePercent: number }; measure: string };
const randText = (minor: number): string => `R${(minor / 100).toFixed(2)}`;

export async function marginSuggestions(env: Env, today: string, showStockValue: boolean, scope: { jobId?: number; documentId?: number }): Promise<SuggestionsResult> {
  const here = await marginFor(env, today, showStockValue, scope);
  if (!here.found) return { found: false, reason: here.reason, measure: "margin_suggestions" };
  const base = { found: true as const, jobId: here.jobId, description: here.description, costShown: showStockValue, thresholds: { gapPoints: SUGGEST_GAP_POINTS, priceRisePercent: SUGGEST_PRICE_RISE_PERCENT }, measure: "margin_suggestions" };
  if (!showStockValue || here.materialsOnly === null) return { ...base, suggestions: [], noneBecause: null, notes: [], withheld: ["suggestions about this job's margin, because they rest on what the materials and the labour cost and this member may not see stock values"] };
  const out: Suggestion[] = [], notes: string[] = [];
  const mine = here.materialsOnly.marginPercent, mineLab = here.withLabour ? here.withLabour.marginPercent : null;
  const hist = await marginHistory(env, today, true, { jobId: here.jobId });
  const products = hist.found ? hist.products : [];
  for (const p of products) {
    if (p.note) notes.push(p.note);
    const ev = (): Evidence[] => [{ label: "This job, materials only", percent: mine ?? undefined, jobId: here.jobId }, ...p.otherJobs.map((o) => ({ label: `${o.description} (${o.partyName})`, percent: o.materialsOnlyPercent ?? undefined, jobId: o.jobId }))];
    if (mine !== null && p.overallMaterialsOnlyPercent !== null) {
      const gap = p.overallMaterialsOnlyPercent - mine;
      if (gap >= SUGGEST_GAP_POINTS) out.push({ rule: "below_own_average", kind: "suggestion", text: `This job made ${mine}% on materials only, ${gap} points under the ${p.overallMaterialsOnlyPercent}% your ${p.count} earlier finished ${p.name} jobs made overall. Worth checking what was different: the quantity used, the price quoted, or a cost that went up.`, evidence: ev() });
      else if (-gap >= SUGGEST_GAP_POINTS) out.push({ rule: "better_than_usual", kind: "observation", text: `This job made ${mine}% on materials only, ${-gap} points over the ${p.overallMaterialsOnlyPercent}% your ${p.count} earlier finished ${p.name} jobs made overall.`, evidence: ev() });
    }
    if (mineLab !== null && p.overallWithLabourPercent !== null && p.overallWithLabourPercent - mineLab >= SUGGEST_GAP_POINTS)
      out.push({ rule: "labour_heavier_than_usual", kind: "suggestion", text: `With labour this job made ${mineLab}%, ${p.overallWithLabourPercent - mineLab} points under the ${p.overallWithLabourPercent}% your earlier ${p.name} jobs that logged time made. The time on this job may be worth a look.`, evidence: [{ label: "This job, with labour", percent: mineLab, jobId: here.jobId }, ...p.otherJobs.filter((o) => o.withLabourPercent !== null).map((o) => ({ label: `${o.description} (${o.partyName})`, percent: o.withLabourPercent as number, jobId: o.jobId }))] });
    for (const r of (await priceChange(env, true, { itemId: p.itemId })).rows) {
      if (r.changePercent !== null && r.baseline && r.changePercent >= SUGGEST_PRICE_RISE_PERCENT)
        out.push({ rule: "supplier_price_rose", kind: "suggestion", text: `${r.supplierName ?? "A supplier"}'s price for ${r.itemName} has gone up ${r.changePercent}%, from ${randText(r.baseline.unitCostMinor)} to ${randText(r.latest.unitCostMinor)} per ${r.unit}. Quote new work on the current price.`, evidence: [{ label: `Earlier receipt (${r.baseline.on})`, valueMinor: r.baseline.unitCostMinor, moveId: r.baseline.moveId, documentId: r.baseline.documentId ?? undefined, on: r.baseline.on }, { label: `Latest receipt (${r.latest.on})`, valueMinor: r.latest.unitCostMinor, moveId: r.latest.moveId, documentId: r.latest.documentId ?? undefined, on: r.latest.on }] });
    }
  }
  if (!here.labourLogged) out.push({ rule: "labour_not_logged", kind: "suggestion", text: "No time has been logged on this job, so labour is not in its margin. Log the hours to see the real margin.", evidence: [{ label: "Hours logged on this job: none", jobId: here.jobId }] });
  const order = ["below_own_average", "labour_heavier_than_usual", "supplier_price_rose", "labour_not_logged", "better_than_usual"];
  out.sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule));
  return { ...base, suggestions: out, noneBecause: out.length === 0 ? (products.length === 0 ? "No stock has been issued to this job, so there is nothing to compare it with and no rule applies." : "No rule applies: this job's margin is in line with your earlier jobs of the same product, no supplier price has risen enough to matter, and its hours are logged.") : null, notes, withheld: [] };
}

// ---- time: a period against the one before it, and month by month. Every figure is the books' own profit and loss; this adds only differences, percents and a month grid, never a cause. -------------------------------------------------------
const monthStart = (iso: string): string => `${iso.slice(0, 7)}-01`;
const monthEnd = (iso: string): string => { const d = new Date(`${monthStart(iso)}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
const shiftMonths = (iso: string, n: number): string => { const d = new Date(`${monthStart(iso)}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
export interface Change { amountMinor: number; percent: number | null; direction: "up" | "down" | "unchanged" }
const changeOf = (now: number, before: number): Change => ({ amountMinor: now - before, percent: before === 0 ? null : Math.round(((now - before) * 100) / Math.abs(before)), direction: now > before ? "up" : now < before ? "down" : "unchanged" });

export async function periodChange(env: Env, from: string, to: string) {
  const days = daysBetween(from, to) + 1;
  const prevTo = addDays(from, -1), prevFrom = addDays(prevTo, -(days - 1));
  const cur = await profitAndLoss(env, from, to), prev = await profitAndLoss(env, prevFrom, prevTo);
  const change = { income: changeOf(cur.totals.incomeMinor, prev.totals.incomeMinor), costOfSales: changeOf(cur.totals.costOfSalesMinor, prev.totals.costOfSalesMinor), expenses: changeOf(cur.totals.expensesMinor, prev.totals.expensesMinor), profit: changeOf(cur.totals.profitMinor, prev.totals.profitMinor) };
  type Line = { code: string; name: string; amountMinor: number };
  const accounts = new Map<string, { code: string; name: string; type: string; currentMinor: number; previousMinor: number }>();
  const take = (type: string, lines: Line[], key: "currentMinor" | "previousMinor") => { for (const l of lines) { const a = accounts.get(l.code) ?? { code: l.code, name: l.name, type, currentMinor: 0, previousMinor: 0 }; a[key] += l.amountMinor; accounts.set(l.code, a); } };
  take("income", cur.income, "currentMinor"); take("cost_of_sales", cur.costOfSales, "currentMinor"); take("expense", cur.expenses, "currentMinor");
  take("income", prev.income, "previousMinor"); take("cost_of_sales", prev.costOfSales, "previousMinor"); take("expense", prev.expenses, "previousMinor");
  const lines = [...accounts.values()].map((a) => ({ ...a, changeMinor: a.currentMinor - a.previousMinor })).filter((a) => a.changeMinor !== 0).sort((a, b) => Math.abs(b.changeMinor) - Math.abs(a.changeMinor) || a.code.localeCompare(b.code));
  const word = (c: Change) => (c.direction === "unchanged" ? "did not change" : `went ${c.direction} by ${rand(Math.abs(c.amountMinor))}${c.percent === null ? "" : ` (${Math.abs(c.percent)}%)`}`);
  const findings: Array<{ statement: string; certainty: "calculated"; basis: string[] }> = [
    { statement: `Income ${word(change.income)}: ${rand(prev.totals.incomeMinor)} before, ${rand(cur.totals.incomeMinor)} now.`, certainty: "calculated", basis: ["profit and loss, both periods"] },
    { statement: `Expenses ${word(change.expenses)}: ${rand(prev.totals.expensesMinor)} before, ${rand(cur.totals.expensesMinor)} now.`, certainty: "calculated", basis: ["profit and loss, both periods"] },
    { statement: `Profit ${word(change.profit)}: ${rand(prev.totals.profitMinor)} before, ${rand(cur.totals.profitMinor)} now.`, certainty: "calculated", basis: ["profit and loss, both periods"] },
  ];
  const top = lines[0];
  if (top) findings.push({ statement: `The biggest change in any account was ${top.name}: ${top.changeMinor > 0 ? "up" : "down"} ${rand(Math.abs(top.changeMinor))}.`, certainty: "calculated", basis: [`account ${top.code} in both periods`] });
  return {
    current: { from, to, totals: cur.totals }, previous: { from: prevFrom, to: prevTo, totals: prev.totals }, change, accounts: lines.slice(0, 10), findings,
    notEstablished: ["Why any figure changed: the books record what was booked, not the reason.", "Whether a change is a one-off or will repeat.", "Anything not yet booked: this is only what is in the books."], measure: "period_change",
  };
}

export async function monthlyTrend(env: Env, asOf: string, months: number) {
  const out: Array<{ month: string; from: string; to: string; incomeMinor: number; costOfSalesMinor: number; expensesMinor: number; profitMinor: number }> = [];
  for (let i = months - 1; i >= 0; i--) {
    const from = shiftMonths(asOf, -i), to = monthEnd(from), t = (await profitAndLoss(env, from, to)).totals;
    out.push({ month: from.slice(0, 7), from, to, incomeMinor: t.incomeMinor, costOfSalesMinor: t.costOfSalesMinor, expensesMinor: t.expensesMinor, profitMinor: t.profitMinor });
  }
  return { months: out, measure: "monthly_trend" };
}
export const monthRange = (asOf: string): { from: string; to: string } => ({ from: monthStart(asOf), to: asOf });

// ---- who the business sells to: invoices in force issued in a period, by customer, biggest first. Every row names its invoices. -------------------------------------------------------------------------------------
export interface CustomerSalesRow { partyId: number; partyName: string; invoicedMinor: number; paidMinor: number; owingMinor: number; invoiceCount: number; sharePercent: number; invoices: Array<{ ref: { kind: "document"; id: number }; number: number | null; issuedOn: string; grossMinor: number; outstandingMinor: number }>; invoicesShown: number }
export async function customerSales(env: Env, from: string, to: string, limit: number): Promise<{ from: string; to: string; totalMinor: number; customerCount: number; rows: CustomerSalesRow[]; truncated: boolean; measure: string }> {
  const rows: CustomerSalesRow[] = [];
  for (const p of await allProfiles(env)) {
    const inv = (await outstandingForParty(env, p.id)).documents.filter((d) => d.kind === "invoice" && d.issuedOn >= from && d.issuedOn <= to);
    if (inv.length === 0) continue;
    const invoicedMinor = inv.reduce((t, d) => t + d.grossMinor, 0), paidMinor = inv.reduce((t, d) => t + d.allocatedMinor, 0);
    rows.push({ partyId: p.id, partyName: p.name, invoicedMinor, paidMinor, owingMinor: invoicedMinor - paidMinor, invoiceCount: inv.length, sharePercent: 0,
      invoices: inv.slice(0, 20).map((d) => ({ ref: { kind: "document", id: d.id }, number: d.number, issuedOn: d.issuedOn, grossMinor: d.grossMinor, outstandingMinor: d.outstandingMinor })), invoicesShown: Math.min(inv.length, 20) });
  }
  const totalMinor = rows.reduce((t, r) => t + r.invoicedMinor, 0);
  for (const r of rows) r.sharePercent = totalMinor > 0 ? Math.round((r.invoicedMinor * 100) / totalMinor) : 0;
  rows.sort((a, b) => b.invoicedMinor - a.invoicedMinor || a.partyName.localeCompare(b.partyName) || a.partyId - b.partyId);
  return { from, to, totalMinor, customerCount: rows.length, rows: rows.slice(0, limit), truncated: rows.length > limit, measure: "customer_sales" };
}
