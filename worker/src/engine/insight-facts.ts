// WHAT THE QUESTIONS ABOUT THE BUSINESS ARE ANSWERED FROM (docs/decisions/insight.md). Four plain lists, each worked out from the records by the code that already owns the figure: finished jobs with what they brought in and cost (measures.ts), what was sold line by line (story.ts), quotes and what became of them, and invoices with the days it took to be paid.
import type { Env } from "../types";
import { allJobs } from "./jobs";
import { documentTotals, isEffective } from "./ledger";
import { jobProfit } from "./measures";
import { once } from "./once";
import { allProfiles } from "./parties";
import { allQuotations } from "./quotations";
import { jobDocuments } from "./job-shares";
import { stockForJob } from "./stock";
import { soldLines, type SoldLine } from "./story";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);

/** A job with money in it. [on] is the day of its last invoice; [costs] says whether anything it cost was recorded at all. */
export interface JobFact { jobId: number; on: string; partyId: number; customer: string; installerId: number | null; installer: string | null; what: string; incomeMinor: number; materialMinor: number; labourMinor: number; done: boolean; costs: boolean }
export const keptOf = (j: Pick<JobFact, "incomeMinor" | "materialMinor" | "labourMinor">): number => j.incomeMinor - j.materialMinor - j.labourMinor;
export async function jobFacts(env: Env, today: string): Promise<readonly JobFact[]> {
  return once(env, "insight jobs", async () => {
    const jobs = new Map((await allJobs(env, { status: "any" }, today)).map((j) => [j.id, j])), dates = new Map((await many<{ id: number; on: string }>(env, "SELECT id, issued_on AS \"on\" FROM eng_document WHERE kind = 'invoice' AND direction = 'sell'")).map((d) => [d.id, d.on])), out: JobFact[] = [];
    for (const r of (await jobProfit(env, today, true)).rows) {
      const last = r.documents.filter((d) => d.kind === "invoice").map((d) => dates.get(d.id) ?? "").sort().pop(), j = jobs.get(r.jobId); if (!last || r.incomeMinor <= 0 || !j) continue;
      out.push({ jobId: r.jobId, on: last, partyId: r.partyId, customer: r.partyName, installerId: j.assigneeId, installer: j.assigneeName, what: r.description, incomeMinor: r.incomeMinor, materialMinor: r.expensesMinor + (r.stockCostMinor ?? 0), labourMinor: r.labourMinor ?? 0, done: r.status === "done", costs: (r.costMinor ?? 0) > 0 });
    }
    return out;
  });
}

export interface LineFact extends SoldLine { customer: string }
export async function lineFacts(env: Env, r: { from: string; to: string }): Promise<LineFact[]> {
  const names = new Map((await allProfiles(env)).map((p) => [p.id, p.name]));
  return (await soldLines(env, r)).map((l) => ({ ...l, customer: names.get(l.partyId) ?? `Customer #${l.partyId}` }));
}

/** [answer]: waiting while it is open and not older than [WAIT_DAYS]; an older one that nobody accepted counts as a no. */
export const WAIT_DAYS = 30, SIZES = ["Under R10,000", "R10,000 to R30,000", "Over R30,000"] as const;
export interface QuoteFact { id: number; number: number | null; on: string; partyId: number; customer: string; grossMinor: number; size: (typeof SIZES)[number]; answer: "yes" | "no" | "waiting" }
export async function quoteFacts(env: Env, today: string): Promise<QuoteFact[]> {
  const names = new Map((await allProfiles(env)).map((p) => [p.id, p.name])), old = new Date(Date.parse(`${today}T00:00:00Z`) - WAIT_DAYS * 86_400_000).toISOString().slice(0, 10);
  return (await allQuotations(env)).filter((q) => q.status !== "superseded").map((q) => ({ id: q.id, number: q.number, on: q.issuedOn, partyId: q.partyId, customer: names.get(q.partyId) ?? `Customer #${q.partyId}`, grossMinor: q.grossMinor, size: SIZES[q.grossMinor > 3_000_000 ? 2 : q.grossMinor > 1_000_000 ? 1 : 0], answer: q.status === "accepted" ? "yes" : q.issuedOn >= old ? "waiting" : "no" }));
}

/** An invoice that was paid in full with money, and how many days after its date the last of it came in. */
export interface PaidFact { invoiceId: number; number: number | null; on: string; paidOn: string; days: number; partyId: number; customer: string; grossMinor: number }
export async function paidFacts(env: Env): Promise<readonly PaidFact[]> {
  return once(env, "insight paid", async () => {
    const names = new Map((await allProfiles(env)).map((p) => [p.id, p.name])), out: PaidFact[] = [];
    const rows = await many<{ id: number; party_id: number; on: string; number: number | null; paid: number; last: string; credit: number }>(env, "SELECT d.id, d.party_id, d.issued_on AS \"on\", n.number, SUM(a.amount_minor) AS paid, MAX(m.occurred_on) AS last, SUM(CASE WHEN m.method = 'credit' THEN 1 ELSE 0 END) AS credit FROM eng_document d JOIN eng_allocation a ON a.document_id = d.id JOIN eng_money_movement m ON m.id = a.movement_id LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.kind = 'invoice' AND d.direction = 'sell' AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.allocation_id = a.id OR r.movement_id = m.id) GROUP BY d.id ORDER BY d.id");
    for (const r of rows) {
      if (r.credit > 0 || !(await isEffective(env, "document", r.id))) continue; const t = await documentTotals(env, r.id); if (r.paid < t.grossMinor) continue;
      out.push({ invoiceId: r.id, number: r.number, on: r.on, paidOn: r.last, days: Math.max(0, Math.round((Date.parse(r.last) - Date.parse(r.on)) / 86_400_000)), partyId: r.party_id, customer: names.get(r.party_id) ?? `Customer #${r.party_id}`, grossMinor: t.grossMinor });
    }
    return out;
  });
}

/** What each product brought in and cost on the finished jobs it was used on: the product's own lines on the job's invoices against what was issued of it to the job. A product nothing was issued of has no cost. */
export interface ProductFact { jobId: number; on: string; partyId: number; customer: string; itemId: number; name: string; hay: string; netMinor: number; costMinor: number | null }
export async function productFacts(env: Env, today: string): Promise<readonly ProductFact[]> {
  return once(env, "insight products", async () => {
    const jobs = (await jobFacts(env, today)).filter((j) => j.done), byInvoice = new Map<number, LineFact[]>(), refs = new Map((await allJobs(env, { status: "any" }, today)).map((j) => [j.id, j.reference])), out: ProductFact[] = [];
    for (const l of await lineFacts(env, { from: "0000-01-01", to: "9999-12-31" })) { const x = byInvoice.get(l.invoiceId); if (x) x.push(l); else byInvoice.set(l.invoiceId, [l]); }
    for (const j of jobs) {
      const sold = new Map<number, { name: string; hay: string; net: number }>(), cost = new Map<number, number>();
      for (const d of await jobDocuments(env, j.jobId)) if (d.kind === "invoice") for (const l of byInvoice.get(d.document_id) ?? []) if (l.itemId !== null) { const s = sold.get(l.itemId) ?? { name: l.name, hay: l.hay, net: 0 }; s.net += l.netMinor; sold.set(l.itemId, s); }
      for (const i of (await stockForJob(env, j.jobId, refs.get(j.jobId) ?? null)).issued) cost.set(i.itemId, (cost.get(i.itemId) ?? 0) + i.valueMinor);
      for (const [itemId, s] of sold) out.push({ jobId: j.jobId, on: j.on, partyId: j.partyId, customer: j.customer, itemId, name: s.name, hay: s.hay, netMinor: s.net, costMinor: cost.get(itemId) ?? null });
    }
    return out;
  });
}
