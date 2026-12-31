// THE CALENDAR (docs/decisions/reminders.md, "The calendar"): LOOK ONLY. One list of what falls on each day between two dates, DERIVED on every read from jobs, reminders, bills and invoices; it writes and stores nothing. A kind of entry is
// included only for a viewer who may read what it is made from (and only where that read is available to the business), exactly as the needs-attention list decides. Changing a day or time is done on the thing itself (a job's date, a reminder's move), never here.
import type { Env } from "../types";
import { allBills } from "./bills";
import { allJobs } from "./jobs";
import { snagsNow } from "./snag-needs";
import { outstandingForParty } from "./ledger";
import { allProfiles } from "./parties";
import { findReminders } from "./reminders";
import { recordedDueOn } from "./attention";
import type { ViewerContext } from "./records";

export const MAX_CALENDAR_DAYS = 62;
export type CalendarKind = "job" | "reminder" | "bill_due" | "invoice_due";
export interface CalendarEntry { kind: CalendarKind; day: string; time: string | null; title: string; label: string | null; ref: { kind: string; id: number } | null; late: boolean; amountMinor: number | null }

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
export const daysInclusive = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
export { isDay as isCalendarDay };

export async function calendarFor(env: Env, viewer: ViewerContext, from: string, to: string, today: string): Promise<{ from: string; to: string; entries: CalendarEntry[]; kinds: CalendarKind[] }> {
  const may = (capability: string, permission: string) => viewer.available.has(capability) && (viewer.perms as ReadonlySet<string>).has(permission);
  const within = (d: string | null): d is string => d !== null && d >= from && d <= to;
  const out: CalendarEntry[] = [];
  const kinds: CalendarKind[] = ["reminder"];

  for (const r of (await findReminders(env, viewer, { status: "open" }, today)).reminders) {
    if (within(r.dueOn)) out.push({ kind: "reminder", day: r.dueOn, time: r.dueTime, title: r.text, label: r.aboutLabel, ref: { kind: "reminder", id: r.id }, late: r.overdue, amountMinor: null });
  }
  if (may("jobs.find", "job.read")) {
    kinds.push("job");
    for (const j of await allJobs(env, { status: "open", from, to }, today)) {
      for (const [n, day] of j.days.entries()) if (within(day)) out.push({ kind: "job", day, time: null, title: `${j.partyName}: ${j.description}`, label: [j.assigneeName, j.days.length > 1 ? `day ${n + 1} of ${j.days.length}` : null].filter(Boolean).join(", ") || null, ref: { kind: "job", id: j.id }, late: j.overdue, amountMinor: null });
    }
    for (const x of await snagsNow(env, today)) if (x.fixOn !== null && within(x.fixOn)) out.push({ kind: "job", day: x.fixOn, time: null, title: `${x.customer}: fix the snag, ${x.note}`, label: x.fixer, ref: { kind: "job", id: x.jobId }, late: x.fixOn < today, amountMinor: null });
  }
  if (may("supplier_invoices.find", "bill.read")) {
    kinds.push("bill_due");
    for (const b of await allBills(env, { status: "outstanding" })) {
      if (b.outstandingMinor > 0 && within(b.dueOn)) out.push({ kind: "bill_due", day: b.dueOn, time: null, title: `${b.supplierName ?? `Supplier #${b.supplierId}`}: bill ${b.supplierInvoiceNumber}`, label: "You owe", ref: { kind: "document", id: b.id }, late: b.dueOn < today, amountMinor: b.outstandingMinor });
    }
  }
  if (may("invoices.find", "receivables.read")) {
    kinds.push("invoice_due");
    for (const p of await allProfiles(env)) {
      for (const d of (await outstandingForParty(env, p.id)).documents) {
        if (d.kind !== "invoice" || d.outstandingMinor <= 0) continue;
        const due = await recordedDueOn(env, d.id);   // only a RECORDED due date is a calendar day; the 30-day fallback is a needs-attention rule, not a fact
        if (within(due)) out.push({ kind: "invoice_due", day: due, time: null, title: `${p.name}: invoice${d.number === null ? "" : ` #${d.number}`}`, label: "Owed to you", ref: { kind: "document", id: d.id }, late: due < today, amountMinor: d.outstandingMinor });
      }
    }
  }
  const rank: Record<CalendarKind, number> = { reminder: 0, job: 1, invoice_due: 2, bill_due: 3 };
  out.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : (a.time ?? "") !== (b.time ?? "") ? ((a.time ?? "") < (b.time ?? "") ? -1 : 1) : rank[a.kind] - rank[b.kind] || a.title.localeCompare(b.title));
  return { from, to, entries: out, kinds };
}
