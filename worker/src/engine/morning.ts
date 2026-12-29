// THE MORNING NOTE (docs/decisions/orb-conversational-bi.md, slice 6): the unprompted half of the margin suggestions. The same rules the orb answers with when asked (measures.ts), run over the
// business instead of one job, once a day, and quiet when nothing qualifies. Nothing is written, nothing is worded by a model, and every item names its rule and carries the facts it rests on.
// What it looks at: jobs that are done and whose latest invoice was issued in the last RECENT_JOB_DAYS (a finished job is looked at once, not for ever), and supplier price rises whose newest receipt is in the last
// RECENT_PRICE_DAYS. First comes what stands out over the whole business and was not there a week ago (findings.ts): it is said in the mornings of its first week, and after that only on the page.
//  A member who may not see stock values gets nothing and is told why. At most MAX_ITEMS items, the ones that matter most first.
import type { Env } from "../types";
import { allFindings, worthKnowing } from "./findings";
import { allJobs } from "./jobs";
import { marginSuggestions, priceChange, SUGGEST_PRICE_RISE_PERCENT, type Evidence } from "./measures";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);

export const RECENT_JOB_DAYS = 3, RECENT_PRICE_DAYS = 14, MAX_ITEMS = 4, MAX_JOBS = 6;
const ORDER = ["below_own_average", "labour_heavier_than_usual", "supplier_price_rose", "labour_not_logged", "better_than_usual"];
const randText = (minor: number): string => `R${(minor / 100).toFixed(2)}`;
const daysAgo = (today: string, n: number): string => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

export interface MorningItem { rule: string; kind: "suggestion" | "observation"; text: string; evidence: Evidence[]; jobId?: number; jobDescription?: string; partyName?: string }
export interface MorningNote { items: MorningItem[]; count: number; quiet: boolean; lookedAt: { jobs: number }; withheld: string[]; notes: string[]; measure: string }

export async function morningNote(env: Env, today: string, showStockValue: boolean): Promise<MorningNote> {
  const base = { measure: "morning_note" };
  if (!showStockValue) return { ...base, items: [], count: 0, quiet: true, lookedAt: { jobs: 0 }, withheld: ["the morning note, because it rests on what products cost, and this member may not see stock values"], notes: [] };
  const items: MorningItem[] = [], notes: string[] = [];
  const since = daysAgo(today, RECENT_JOB_DAYS);
  const recent: Array<{ id: number; description: string; partyName: string; last: string }> = [];
  for (const j of await allJobs(env, { status: "done" }, today)) {
    const r = await many<{ last: string | null }>(env, "SELECT MAX(d.issued_on) AS last FROM eng_job_link l JOIN eng_document d ON d.id = l.document_id WHERE l.job_id = ? AND d.kind = 'invoice'", j.id);
    const last = r[0]?.last ?? null;
    if (last !== null && last >= since && last <= today) recent.push({ id: j.id, description: j.description, partyName: j.partyName, last });
  }
  recent.sort((a, b) => b.last.localeCompare(a.last) || b.id - a.id);
  const jobs = recent.slice(0, MAX_JOBS);
  if (recent.length > jobs.length) notes.push(`${recent.length - jobs.length} more recently finished jobs were not looked at today.`);
  for (const j of jobs) {
    const s = await marginSuggestions(env, today, true, { jobId: j.id });
    if (!s.found) continue;
    for (const x of s.suggestions) {
      if (x.rule === "supplier_price_rose") continue;   // said once for the business below, not once per job
      items.push({ ...x, jobId: j.id, jobDescription: j.description, partyName: j.partyName, text: `${j.description} (${j.partyName}): ${x.text}` });
    }
  }
  const stands = (await worthKnowing(env, today, true)).findings.filter((f) => f.fresh), behind = new Set((await allFindings(env, today, true)).map((f) => f.key));
  const sinceReceipt = daysAgo(today, RECENT_PRICE_DAYS);
  for (const r of (await priceChange(env, true, {})).rows) {
    if (r.changePercent === null || !r.baseline || r.changePercent < SUGGEST_PRICE_RISE_PERCENT || r.latest.on < sinceReceipt || behind.has(`price_behind:${r.itemId}`)) continue;   // said as a finding, with what it comes to
    items.push({ rule: "supplier_price_rose", kind: "suggestion", text: `${r.supplierName ?? "A supplier"}'s price for ${r.itemName} has gone up ${r.changePercent}%, from ${randText(r.baseline.unitCostMinor)} to ${randText(r.latest.unitCostMinor)} per ${r.unit}. Quote new work on the current price.`,
      evidence: [{ label: `Earlier receipt (${r.baseline.on})`, valueMinor: r.baseline.unitCostMinor, moveId: r.baseline.moveId, documentId: r.baseline.documentId ?? undefined, on: r.baseline.on }, { label: `Latest receipt (${r.latest.on})`, valueMinor: r.latest.unitCostMinor, moveId: r.latest.moveId, documentId: r.latest.documentId ?? undefined, on: r.latest.on }] });
  }
  items.sort((a, b) => ORDER.indexOf(a.rule) - ORDER.indexOf(b.rule));
  items.unshift(...stands.map((f): MorningItem => ({ rule: f.rule, kind: "suggestion", text: f.says, evidence: [{ label: f.more, valueMinor: f.worthMinor }] })));
  const top = items.slice(0, MAX_ITEMS);
  if (items.length > top.length) notes.push(`${items.length - top.length} more items were left out of the note.`);
  return { ...base, items: top, count: top.length, quiet: top.length === 0, lookedAt: { jobs: jobs.length }, withheld: [], notes };
}
