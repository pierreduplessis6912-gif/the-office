// GOVERNED MEASURES (docs/ROADMAP.md, business intelligence): the few business figures the owner will ask about, each defined ONCE here in plain words and computed from the books' own records, so every screen and every spoken answer agrees.
// Nothing here writes. Nothing is estimated: a figure is a sum of recorded amounts, and each row names the records behind it (a document, a job) so it can be opened. What is not known is left out, never filled in.
//  - AGED balances: what is still owed to the business (invoices) or by it (supplier bills), by how many days past its due date, as at a date. The due date is the recorded one; an invoice with none is due 30 days after it was issued.
//  - JOB PROFIT: for each job, what was invoiced (before VAT) less what it cost (expenses tied to the job before VAT, plus stock issued to it at cost). Profit to date: a job still being worked on has costs yet to come.
// Money in whole cents. Stock cost is shown only to a member who may see stock values; without it a job's profit is not worked out, because half of it would be missing.
import type { Env } from "../types";
import { allBills } from "./bills";
import { INVOICE_GRACE_DAYS, recordedDueOn } from "./attention";
import { allJobs } from "./jobs";
import { allocatedToDocument, documentTotals, isEffective, outstandingForParty } from "./ledger";
import { allProfiles } from "./parties";
import { allQuotations } from "./quotations";
import { stockForJob } from "./stock";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);

export const MEASURES = [
  { id: "aged_receivables", label: "Owed to you, by age", definition: "Each customer invoice still unpaid, grouped by how many days past its due date it is on the chosen date. With no recorded due date, an invoice is due 30 days after it was issued. Credit notes and payments already applied are taken off.", source: "invoices and what has been allocated to them" },
  { id: "aged_payables", label: "You owe, by age", definition: "Each supplier bill still unpaid, grouped by how many days past its due date it is on the chosen date. A bill with no due date counts as not yet due.", source: "supplier invoices and what has been paid against them" },
  { id: "job_income", label: "Job income", definition: "What was invoiced for the job, before VAT, counting only invoices still in force.", source: "invoices tied to the job" },
  { id: "job_cost", label: "Job cost", definition: "Expenses tied to the job before VAT, plus the stock issued to the job at what it cost when it was bought.", source: "expenses tied to the job and stock issued to it" },
  { id: "job_profit", label: "Job profit to date", definition: "Job income less job cost. A job still being worked on has costs yet to come, so this is profit so far, not the final figure. Shown only to someone who may see stock values.", source: "job income and job cost" },
  { id: "job_margin", label: "Job margin", definition: "Job profit as a share of job income, in whole percent. Not shown when nothing has been invoiced.", source: "job profit and job income" },
] as const;

export const AGE_BUCKETS = ["notDue", "d1to30", "d31to60", "d61to90", "over90"] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];
const addDays = (iso: string, n: number): string => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
export const bucketOf = (dueOn: string, asOf: string): AgeBucket => { const late = daysBetween(dueOn, asOf); return late <= 0 ? "notDue" : late <= 30 ? "d1to30" : late <= 60 ? "d31to60" : late <= 90 ? "d61to90" : "over90"; };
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
  quotedNetMinor: number; incomeMinor: number; paidMinor: number; invoicedGrossMinor: number; expensesMinor: number; stockCostMinor: number | null; costMinor: number | null; profitMinor: number | null; marginPercent: number | null;
  varianceToQuoteMinor: number | null; documents: Array<{ id: number; kind: string }>;
}
export interface JobProfit { rows: JobProfitRow[]; totals: { incomeMinor: number; costMinor: number | null; profitMinor: number | null }; stockCostShown: boolean; measure: string }

export async function jobProfit(env: Env, today: string, showStockValue: boolean): Promise<JobProfit> {
  const standing = new Map((await allQuotations(env)).map((q) => [q.id, q.status]));
  const rows: JobProfitRow[] = [];
  for (const j of await allJobs(env, { status: "any" }, today)) {
    if (j.status === "cancelled") continue;
    const links = await many<{ document_id: number; kind: string }>(env, "SELECT l.document_id, d.kind FROM eng_job_link l JOIN eng_document d ON d.id = l.document_id WHERE l.job_id = ? ORDER BY l.id", j.id);
    let quoted = 0, income = 0, grossInvoiced = 0, paid = 0, expenses = 0; const documents: Array<{ id: number; kind: string }> = [];
    for (const l of links) {
      if (!(await isEffective(env, "document", l.document_id))) continue;
      const t = await documentTotals(env, l.document_id);
      documents.push({ id: l.document_id, kind: l.kind });
      if (l.kind === "quotation") { if (standing.get(l.document_id) !== "superseded") quoted += t.netMinor; }
      else if (l.kind === "invoice") { income += t.netMinor; grossInvoiced += t.grossMinor; paid += await allocatedToDocument(env, l.document_id); }
      else if (l.kind === "expense") expenses += t.netMinor;
    }
    const stock = showStockValue ? (await stockForJob(env, j.id, j.reference)).costMinor : null;
    const cost = stock === null ? null : expenses + stock, profit = cost === null ? null : income - cost;
    rows.push({ jobId: j.id, description: j.description, partyId: j.partyId, partyName: j.partyName, status: j.status, quotedNetMinor: quoted, incomeMinor: income, paidMinor: paid, invoicedGrossMinor: grossInvoiced, expensesMinor: expenses, stockCostMinor: stock, costMinor: cost, profitMinor: profit, marginPercent: profit !== null && income > 0 ? Math.round((profit * 100) / income) : null, varianceToQuoteMinor: quoted > 0 && income > 0 ? income - quoted : null, documents });
  }
  rows.sort((a, b) => (b.profitMinor ?? Number.NEGATIVE_INFINITY) - (a.profitMinor ?? Number.NEGATIVE_INFINITY) || a.jobId - b.jobId);
  const income = rows.reduce((s, r) => s + r.incomeMinor, 0);
  return { rows, totals: { incomeMinor: income, costMinor: showStockValue ? rows.reduce((s, r) => s + (r.costMinor ?? 0), 0) : null, profitMinor: showStockValue ? rows.reduce((s, r) => s + (r.profitMinor ?? 0), 0) : null }, stockCostShown: showStockValue, measure: "job_profit" };
}
