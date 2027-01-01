// WHAT NEEDS ATTENTION (docs/decisions/needs-attention.md): ONE list, DERIVED on every read from what the engine already knows, that a person would otherwise have to remember to look for. It writes nothing and stores nothing:
// every item names the record it came from and says in plain words why it is there. A section is included only for a viewer who may read what it is made from (and only where that read is available to the business).
// The only rule that is not a recorded fact is the 30 days given to a customer invoice: invoices carry no due date yet, so one still owing 30 days after it was issued is listed, and the item SAYS that is the rule it used.
import { claimsWaiting, paidNews } from "./pay-claims";
import { wonWaiting } from "./won";
import type { Env } from "../types";
import { allBills } from "./bills";
import { lastDay } from "./job-days";
import { snagsNow, standsSays } from "./snag-needs";
import { allJobs } from "./jobs";
import { allQuotations } from "./quotations";
import { outstandingForParty } from "./ledger";
import { allProfiles } from "./parties";
import { reorderSuggestions } from "./stock";
import { openProblems } from "./deliveries";
import type { ViewerContext } from "./records";
import { findMessages } from "./inbox";
import { dueReminders, findReminders } from "./reminders";
import { owedSales } from "./sale-stock";
import { shortJobs } from "./job-ready";
import { allCases } from "./cases";
import { readyToShow } from "./sign-off";
import { allAssets } from "./assets";
import { capacityFor, addDays as addIsoDays } from "./capacity";

export const INVOICE_GRACE_DAYS = 30;
export const BILL_SOON_DAYS = 7;
export type AttentionKind = "invoice_late" | "bill_overdue" | "bill_due_soon" | "job_overdue" | "job_snag" | "payment_said" | "quote_chosen" | "quote_won" | "balance_to_invoice" | "quote_expired" | "stock_low" | "delivery_problem" | "material_short" | "sale_owed" | "message_unmatched" | "case_open" | "asset_service_due" | "capacity_clash" | "reminder_due" | "work_show";
// R5 (docs/decisions/reminders.md, "Suggestions"): an item that is about one invoice, bill or job offers a reminder about it, tomorrow at 09:00. It is only an OFFER: nothing is recorded until the person taps it, and the tap is the ordinary add-a-reminder act (direct, attributed, undoable). Not offered while that record already has an open reminder.
export interface ReminderSuggestion { text: string; about: { kind: "document" | "job"; id: number }; dueOn: string; dueTime: string }
export interface AttentionItem { kind: AttentionKind; title: string; detail: string; ref: { kind: string; id: number } | null; dueOn: string | null; amountMinor: number | null; suggestion?: ReminderSuggestion; /** The job that a next step on a quote is about: then it is looked for under Jobs too. */ jobId?: number }

const suggestionText = (kind: AttentionKind, title: string): string | null => {
  switch (kind) {
    case "invoice_late": return `Chase ${title.replace(/ still owes.*$/, "")} about the invoice`;
    case "bill_overdue": case "bill_due_soon": return `Pay ${title.replace(/'s bill.*$/, "")}'s bill`;
    case "job_overdue": return `Sort out ${title.replace(/ is overdue$/, "")}`;
    case "job_snag": return `Fix the snag on ${title.replace(/(?: has a snag|: the snag is ready to fix)$/, "")}`;
    case "quote_chosen": return "Approve what the customer chose";
    case "quote_won": return title.includes(": ") ? title : "Ask for the deposit, or plan the job";
    case "balance_to_invoice": return "Invoice the balance";
    case "quote_expired": return "Follow up on the quotation that ran out";
    default: return null;
  }
};

const addDays = (iso: string, n: number): string => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const rand = (minor: number): string => { const [whole, rest] = (Math.abs(minor) / 100).toFixed(2).split("."); return `${minor < 0 ? "-" : ""}R${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${rest}`; };   // as every other amount in The Office is written
const ago = (days: number): string => days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
// the order a person should look in: money owed to the business or by it first, then work, then the rest
/** A snag may stay open after the work is done and invoiced, so it must not be forgotten: after this many days it goes above bills and late jobs, under only a payment to look at and a yes that waits (Pierre, 2026-12-31: "we hardly ever leave things to get worse"). */
const SNAG_WAITS_DAYS = 3;
const ORDER: AttentionKind[] = ["payment_said", "quote_chosen", "quote_won", "material_short", "sale_owed", "bill_overdue", "invoice_late", "balance_to_invoice", "job_overdue", "reminder_due", "job_snag", "case_open", "asset_service_due", "capacity_clash", "bill_due_soon", "delivery_problem", "quote_expired", "stock_low", "message_unmatched", "work_show"];

// The due date an invoice was issued with (its terms), or null when none was recorded.
export async function recordedDueOn(env: Env, documentId: number): Promise<string | null> {
  const row = await env.OFFICE_DB.prepare("SELECT terms_json FROM eng_document WHERE id = ?").bind(documentId).first<{ terms_json: string }>();
  try { const due = (JSON.parse(row?.terms_json ?? "{}") as { dueOn?: unknown }).dueOn; return typeof due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null; } catch { return null; }
}

export async function attentionItems(env: Env, viewer: ViewerContext, today: string): Promise<AttentionItem[]> {
  const may = (capability: string, permission: string) => viewer.available.has(capability) && (viewer.perms as ReadonlySet<string>).has(permission);
  const out: AttentionItem[] = [], waited = new Set<AttentionItem>();

  if (may("invoices.find", "receivables.read")) {
    for (const p of await allProfiles(env)) {
      for (const d of (await outstandingForParty(env, p.id)).documents) {
        if (d.kind !== "invoice" || d.outstandingMinor <= 0) continue;
        const recorded = await recordedDueOn(env, d.id);
        const dueOn = recorded ?? addDays(d.issuedOn, INVOICE_GRACE_DAYS);
        if (dueOn >= today) continue;
        const name = `Invoice${d.number === null ? "" : ` #${d.number}`}`;
        const detail = recorded !== null
          ? `${name} was due ${recorded}, ${ago(daysBetween(recorded, today))}.`
          : `${name} was issued ${d.issuedOn}, ${ago(daysBetween(d.issuedOn, today))}. No due date was recorded, so ${INVOICE_GRACE_DAYS} days after issue is used.`;
        out.push({ kind: "invoice_late", title: `${p.name} still owes ${rand(d.outstandingMinor)}`, detail, ref: { kind: "document", id: d.id }, dueOn, amountMinor: d.outstandingMinor });
      }
    }
  }

  if (may("supplier_invoices.find", "bill.read")) {
    for (const b of await allBills(env, { status: "outstanding" })) {
      if (b.dueOn === null || b.outstandingMinor <= 0) continue;
      const who = b.supplierName ?? `Supplier #${b.supplierId}`;
      if (b.dueOn < today) out.push({ kind: "bill_overdue", title: `${who}'s bill is overdue: ${rand(b.outstandingMinor)}`, detail: `Bill ${b.supplierInvoiceNumber} was due ${b.dueOn}, ${ago(daysBetween(b.dueOn, today))}.`, ref: b.ref, dueOn: b.dueOn, amountMinor: b.outstandingMinor });
      else if (b.dueOn <= addDays(today, BILL_SOON_DAYS)) out.push({ kind: "bill_due_soon", title: `${who}'s bill is due ${b.dueOn}: ${rand(b.outstandingMinor)}`, detail: `Bill ${b.supplierInvoiceNumber} falls due within ${BILL_SOON_DAYS} days.`, ref: b.ref, dueOn: b.dueOn, amountMinor: b.outstandingMinor });
    }
  }

  const won = may("quotes.next", "quotation.read") && (viewer.perms as ReadonlySet<string>).has("receivables.read") ? await wonWaiting(env, today) : [], asked = new Set(won.filter((w) => w.what === "finish" || w.what === "arrive").map((w) => w.jobId));   // one line for one job
  if (may("jobs.find", "job.read")) {
    for (const j of await allJobs(env, { status: "any" }, today)) {
      if (j.status === "cancelled") continue;
      if (j.overdue && !asked.has(j.id)) out.push({ kind: "job_overdue", title: `${j.partyName}: ${j.description} is overdue`, detail: `${j.endsOn ? "Its last day was" : "It was set for"} ${lastDay(j)}, ${daysBetween(lastDay(j) as string, today)} days ago, and is not done.`, ref: { kind: "job", id: j.id }, dueOn: lastDay(j), amountMinor: null });
    }
    for (const s of await snagsNow(env, today)) {
      const age = daysBetween(s.on, today), missed = s.fixOn !== null && s.fixOn < today, ready = s.stands === "here" && s.fixOn === null;
      if (!missed && !s.late && (s.stands === "way" || (s.fixOn !== null && s.stands !== "order"))) continue;   // it waits for what is on its way, or somebody goes on a day that is still to come
      const says = missed ? `It was to be fixed on ${s.fixOn}.` : ready ? "Everything for it is here. Choose the day." : standsSays(s), item: AttentionItem = { kind: "job_snag", title: ready ? `${s.customer}: the snag is ready to fix` : `${s.customer}: ${s.what} has a snag`, detail: says || age > 0 ? [`${s.note.replace(/\.$/, "")}.`, says, age > 0 ? `Noted ${ago(age)}.` : ""].filter(Boolean).join(" ") : s.note, ref: { kind: "job", id: s.jobId }, dueOn: null, amountMinor: null };
      if (age >= SNAG_WAITS_DAYS || missed || s.late) waited.add(item); out.push(item);
    }
  }

  // what is not here for a job that starts soon: still on the way, or to be got locally (job-ready.ts)
  const lacking = may("stock.line", "stock.read") && (viewer.perms as ReadonlySet<string>).has("job.read") ? (await shortJobs(env, today)).filter((j) => j.soon) : [], lackIds = new Set(lacking.map((j) => j.jobId));
  for (const j of lacking) {
    const near = [...new Set(j.lines.filter((l) => l.local).map((l) => l.name))], wait = [...new Set(j.lines.filter((l) => !l.local).map((l) => l.name))], n = new Set(j.lines.map((l) => l.itemId)).size;
    out.push({ kind: "material_short", title: `${j.customer}: ${n === 1 ? "one thing is" : `${n} things are`} not here for the job`, detail: `${j.started ? `It started ${j.from}` : j.from === addDays(today, 1) ? "It starts tomorrow" : `It starts ${j.from}`}.${near.length ? ` Get locally: ${near.join(", ")}.` : ""}${wait.length ? ` Still to come: ${wait.join(", ")}.` : ""}`, ref: { kind: "job", id: j.jobId }, dueOn: j.from, amountMinor: null });
  }

  // a straight invoice that still owes something: here to hand over, or not ordered yet (sale-stock.ts)
  if (may("stock.line", "stock.read")) for (const o of await owedSales(env)) {
    const here = o.lines.filter((l) => l.hereMilli > 0).map((l) => l.name), buy = o.lines.filter((l) => l.toBuyMilli > 0).map((l) => l.name); if (!here.length && !buy.length) continue;   // all of it is on its way
    out.push({ kind: "sale_owed", title: `${o.customer} still gets something on invoice #${o.number ?? o.invoiceId}`, detail: `${here.length ? `Here to hand over: ${[...new Set(here)].join(", ")}.` : ""}${here.length && buy.length ? " " : ""}${buy.length ? `To order: ${[...new Set(buy)].join(", ")}.` : ""}`, ref: { kind: "document", id: o.invoiceId }, dueOn: null, amountMinor: null });
  }

  if (may("cases.find", "job.read")) {
    for (const k of (await allCases(env, { status: "open", limit: 100 }, today)).cases) {
      out.push({ kind: "case_open", title: `${k.partyName}: ${k.description}`, detail: `Reported ${ago(k.daysOpen ?? 0)}; ${k.assigneeName === null ? "nobody is on it yet" : `${k.assigneeName} is on it`}.`, ref: { kind: "case", id: k.id }, dueOn: null, amountMinor: null });
    }
  }

  if (may("capacity.find", "job.read")) {
    for (const c of (await capacityFor(env, { from: today, to: addIsoDays(today, 13) }, today)).conflicts) {
      out.push({ kind: "capacity_clash", title: c.kind === "off_but_booked" ? `${c.installer} is booked on ${c.date} but has time off` : `${c.installer} has more than one job on ${c.date}`, detail: `Jobs ${c.jobIds.join(", ")}. Move one, or change the time off; nothing was moved for you.`, ref: { kind: "installer", id: c.installerId }, dueOn: c.date, amountMinor: null });
    }
  }

  if (may("assets.find", "job.read")) {
    for (const a of (await allAssets(env, { status: "active", limit: 100 }, today)).assets.filter((x) => x.serviceState === "overdue" || x.serviceState === "due_soon")) {
      out.push({ kind: "asset_service_due", title: `${a.name} ${a.serviceState === "overdue" ? "is overdue for a service" : "is due for a service soon"}`, detail: a.serviceState === "overdue" ? `Service was due ${a.nextServiceDue}, ${Math.abs(a.daysToService ?? 0)} days ago.` : `Service is due ${a.nextServiceDue}.`, ref: { kind: "asset", id: a.id }, dueOn: a.nextServiceDue, amountMinor: null });
    }
  }

  if (may("purchase_orders.find", "purchase.read")) {
    for (const p of await openProblems(env)) {
      out.push({ kind: "delivery_problem", title: `${p.supplierName ?? "The supplier"} still has to put right ${p.quantityMilli / 1000}${p.unit ? ` ${p.unit}` : ""} of ${p.description}`, detail: `Arrived damaged or wrong on ${p.receivedOn}, ${p.fate === "kept" ? "kept to claim" : "sent back"}${p.note ? `: ${p.note}` : ""}. Order${p.orderNumber === null ? "" : ` #${p.orderNumber}`} still waits for it.`, ref: { kind: "document", id: p.orderId }, dueOn: null, amountMinor: null });
    }
  }

  if (may("quotations.find", "quotation.read")) {
    for (const q of await allQuotations(env)) {
      if (q.status !== "open" || q.validUntil === null || q.validUntil >= today) continue;
      out.push({ kind: "quote_expired", title: `Quotation${q.number === null ? "" : ` #${q.number}`} ran out without an answer: ${rand(q.grossMinor)}`, detail: `It was valid until ${q.validUntil} and has not been accepted.`, ref: { kind: "document", id: q.id }, dueOn: q.validUntil, amountMinor: q.grossMinor });
    }
  }

  // a customer said on their page that an invoice is paid: somebody looks in the bank, and only then is it recorded (pay-door.ts)
  if (may("payment.record", "payment.record") && (viewer.perms as ReadonlySet<string>).has("receivables.read")) for (const c of await claimsWaiting(env)) {
    const n = await paidNews(env, c.documentId); if (n) out.push({ kind: "payment_said", title: `${n.customer} says they paid`, detail: `${rand(c.amountMinor)} for invoice #${n.number}${c.photoId !== null ? ", with a proof" : ""}. Look in your bank before you approve it.`, ref: { kind: n.open === "after_yes" ? "after_yes" : "document", id: n.id }, dueOn: null, amountMinor: c.amountMinor });
  }

  // a yes that nobody has done anything about, and work that is done with money still to be invoiced (won.ts)
  for (const w of won) {
    const who = `${w.customer}: quotation #${w.number}`;
    if (w.what === "said_yes") out.push({ kind: "quote_chosen", title: `${w.customer} said yes${w.taken ? ` to ${w.taken}` : ""}`, detail: `${who.slice(w.customer.length + 2).replace(/^./, (c) => c.toUpperCase())}, ${rand(w.grossMinor)}. Approve it, and the work can be planned.`, ref: { kind: "document", id: w.id }, dueOn: null, amountMinor: w.grossMinor });
    else if (w.what === "nothing_yet") out.push({ kind: "quote_won", title: `${w.customer} said yes, and nothing is planned yet`, detail: `${who} for ${rand(w.grossMinor)} was accepted. Ask for the deposit, or plan the job.`, ref: { kind: "document", id: w.id }, dueOn: null, amountMinor: w.grossMinor });
    else if (w.what === "planned" || (w.what === "arrive" && lackIds.has(w.jobId!))) continue;   // it rests until its days come
    else if (w.what === "days" || w.what === "arrive" || w.what === "finish") out.push({ kind: "quote_won", title: `${w.customer}: ${w.what === "days" ? "choose the days for the job" : w.what === "arrive" ? "material is still on its way" : "is the work done?"}`, detail: w.what === "days" ? `Quotation #${w.number}. The job is planned, but nobody chose when.` : w.what === "arrive" ? `The work starts on ${w.from}. Ask the supplier when the rest comes, or move the job.` : `${w.to === today ? "Today is its last day" : `Its last day was ${w.to}`}. Mark it done, and what is left can be invoiced.`, ref: { kind: "document", id: w.id }, dueOn: w.what === "finish" ? w.to! : w.what === "arrive" ? w.from! : null, amountMinor: null, ...(w.jobId ? { jobId: w.jobId } : {}) });
    else if (w.what === "material" || w.what === "job") { if (w.what === "job" || may("quotation.order", "purchase.manage")) out.push({ kind: "quote_won", title: `${w.customer}: ${w.what === "material" ? "order the material" : "plan the job"}`, detail: `Quotation #${w.number} for ${rand(w.grossMinor)}. ${w.paid ? "What you asked for is paid." : "What you asked for is not paid yet."}`, ref: { kind: "document", id: w.id }, dueOn: null, amountMinor: w.grossMinor }); }
    else out.push({ kind: "balance_to_invoice", title: `The work for ${w.customer} is done: ${rand(w.leftMinor)} is still to be invoiced`, detail: `${who}. Invoice the balance.`, ref: { kind: "document", id: w.id }, dueOn: null, amountMinor: w.leftMinor });
  }

  // the customer said on their page that the finished work may be shown, and nothing of it was yet (sign-off.ts)
  if (may("job.signoff", "job.manage")) for (const s of await readyToShow(env)) out.push({ kind: "work_show", title: `Show the work at ${s.customer}?`, detail: `${s.what}. They said yes on their page. The post is ready to look at.`, ref: { kind: "job", id: s.jobId }, dueOn: null, amountMinor: null });

  if (may("stock.reorder_suggestions", "stock.read")) {
    for (const s of await reorderSuggestions(env)) {
      out.push({ kind: "stock_low", title: `${s.name} is below its reorder level`, detail: `Position ${s.positionMilli / 1000} ${s.unit} against a level of ${s.reorderLevelMilli / 1000}.`, ref: { kind: "item", id: s.itemId }, dueOn: null, amountMinor: null });
    }
  }

  // A message that arrived and belongs to nobody yet (docs/decisions/inbox.md). Only a person who may see unmatched messages (the owner) is told; one item per message, so each can be settled.
  if (viewer.available.has("inbox.find") && (viewer.perms as ReadonlySet<string>).has("business.manage")) {
    for (const m of (await findMessages(env, viewer, { status: "unmatched", limit: 20 })).messages.filter((x) => x.direction === "in")) {
      const who = m.fromName ?? m.fromAddress ?? "Someone";
      out.push({ kind: "message_unmatched", title: `${who} sent a ${m.channel} message that is not matched to a customer`, detail: m.body.length > 120 ? `${m.body.slice(0, 117)}...` : m.body, ref: { kind: "message", id: m.id }, dueOn: null, amountMinor: null });
    }
  }

  // A reminder that falls due today or is late (docs/decisions/reminders.md): one item each, in the person's own words, only for someone who may see what it is about. A reminder with no day is on the to-do list but is not "needing attention" until it has one.
  if (viewer.available.has("reminders.find")) {
    for (const r of await dueReminders(env, viewer, today)) {
      const late = r.dueOn! < today;
      out.push({ kind: "reminder_due", title: r.text, detail: `${r.aboutLabel ? `${r.aboutLabel}. ` : ""}${late ? `Was due ${r.dueOn}, ${daysBetween(r.dueOn!, today)} day${daysBetween(r.dueOn!, today) === 1 ? "" : "s"} ago.` : "Due today."}`, ref: { kind: "reminder", id: r.id }, dueOn: r.dueOn, amountMinor: null });
    }
  }

  // the offers (R5): only where reminders are available, only for a record, and not where an open reminder is already about it
  if (viewer.available.has("reminders.find")) {
    const open = (await findReminders(env, viewer, { status: "open" }, today)).reminders;
    const has = new Set(open.filter((r) => r.about && typeof r.about.id === "number").map((r) => `${r.about!.kind}:${r.about!.id}`));
    for (const it of out) {
      const text = suggestionText(it.kind, it.title);
      if (text === null || it.ref === null || (it.ref.kind !== "document" && it.ref.kind !== "job") || has.has(`${it.ref.kind}:${it.ref.id}`)) continue;
      it.suggestion = { text: text.slice(0, 200), about: { kind: it.ref.kind, id: it.ref.id }, dueOn: addDays(today, 1), dueTime: "09:00" };
    }
  }

  const rank = (i: AttentionItem) => ORDER.indexOf(i.kind === "job_snag" && waited.has(i) ? "material_short" : i.kind);
  return out.sort((a, b) => rank(a) - rank(b) || (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") || (b.amountMinor ?? 0) - (a.amountMinor ?? 0));
}
