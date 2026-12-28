// "HOW IS THIS CUSTOMER DOING?" (docs/decisions/questions-layer.md, block 5): one read that answers a cross-record question about one customer or supplier by gathering what the engine already knows, section by section, and
// NAMING THE RECORDS BEHIND EVERY FIGURE. It stores nothing and invents nothing: each section is the same derivation the single-purpose read of that area uses (what is owed, quotations, jobs, cases, leads, messages), and a
// section appears ONLY if this viewer may read that area (one they may not is simply absent: it is never mentioned or hinted at). A figure carries `from`: the records it was added up from, so the answer can be checked
// against those records one by one (records.get opens a document; the area's own read lists the rest). A person's name is never guessed: the caller gives a record number or an exact name.
import type { Env } from "../types";
import { allCases } from "./cases";
import { allJobs } from "./jobs";
import { allLeads } from "./leads";
import { findMessages } from "./inbox";
import { outstandingForParty, unappliedCreditForParty } from "./ledger";
import { allQuotations } from "./quotations";
import { recordedDueOn } from "./attention";
import type { PartyProfile } from "./parties";
import type { ViewerContext } from "./records";

type Ref = { kind: string; id: number };
export interface Figure { minor: number; from: Ref[] }
export const LIST_MAX = 10;

export async function partyOverview(env: Env, viewer: ViewerContext, party: PartyProfile, today: string): Promise<Record<string, unknown>> {
  const may = (capability: string, permission: string) => viewer.available.has(capability) && (viewer.perms as ReadonlySet<string>).has(permission);
  const out: Record<string, unknown> = { party: { id: party.id, name: party.name, roles: party.roles }, asOf: today };
  const sections: string[] = [];

  if (may("receivables.query", "receivables.read")) {
    const acct = await outstandingForParty(env, party.id);
    const owingDocs = acct.documents.filter((d) => d.outstandingMinor > 0);
    const rows = [];
    for (const d of owingDocs.slice(0, LIST_MAX)) {
      const dueOn = await recordedDueOn(env, d.id);
      rows.push({ ref: { kind: "document", id: d.id }, number: d.number, kind: d.kind, issuedOn: d.issuedOn, outstandingMinor: d.outstandingMinor, dueOn, overdue: dueOn !== null && dueOn < today });
    }
    out.money = {
      owing: { minor: owingDocs.reduce((t, d) => t + d.outstandingMinor, 0), from: owingDocs.map((d) => ({ kind: "document", id: d.id })) } satisfies Figure,
      unappliedCreditMinor: await unappliedCreditForParty(env, party.id),
      documentsOwing: rows, documentsOwingCount: owingDocs.length, truncated: owingDocs.length > LIST_MAX,
      readWith: "invoices.find", derivedBy: "ledger.outstandingForParty",
    };
    sections.push("money");
  }

  if (may("quotations.find", "quotation.read")) {
    const open = (await allQuotations(env, { partyId: party.id })).filter((q) => q.status === "open");
    out.quotations = {
      open: { minor: open.reduce((t, q) => t + q.grossMinor, 0), from: open.map((q) => ({ kind: "document", id: q.id })) } satisfies Figure, openCount: open.length,
      list: open.slice(0, LIST_MAX).map((q) => ({ ref: { kind: "document", id: q.id }, number: q.number, issuedOn: q.issuedOn, validUntil: q.validUntil, grossMinor: q.grossMinor })),
      readWith: "quotations.find", derivedBy: "quotations.allQuotations",
    };
    sections.push("quotations");
  }

  if (may("jobs.find", "job.read")) {
    const jobs = await allJobs(env, { partyId: party.id, status: "any" }, today);
    const open = jobs.filter((j) => j.status === "open");
    out.jobs = {
      openCount: open.length, doneCount: jobs.filter((j) => j.status === "done").length, cancelledCount: jobs.filter((j) => j.status === "cancelled").length,
      open: open.slice(0, LIST_MAX).map((j) => ({ ref: { kind: "job", id: j.id }, description: j.description, scheduledOn: j.scheduledOn, ...(j.endsOn ? { endsOn: j.endsOn } : {}), assignee: j.assigneeName, overdue: j.overdue, openSnags: j.openSnags })),
      readWith: "jobs.find", derivedBy: "jobs.allJobs",
    };
    sections.push("jobs");
  }

  if (may("cases.find", "job.read")) {
    const cases = (await allCases(env, { status: "open", partyId: party.id, limit: LIST_MAX }, today)).cases;
    out.cases = { openCount: cases.length, open: cases.map((c) => ({ ref: { kind: "case", id: c.id }, description: c.description, daysOpen: c.daysOpen, assignee: c.assigneeName })), readWith: "cases.find", derivedBy: "cases.allCases" };
    sections.push("cases");
  }

  if (may("leads.find", "job.read")) {
    const leads = (await allLeads(env, { status: "won", limit: 100 })).leads.filter((l) => l.partyId === party.id);
    out.leads = { wonFrom: leads.map((l) => ({ ref: { kind: "lead", id: l.id }, name: l.name, source: l.source, createdAt: l.createdAt })), readWith: "leads.find", derivedBy: "leads.allLeads" };
    sections.push("leads");
  }

  if (viewer.available.has("inbox.find")) {   // which messages this viewer may see is decided inside findMessages
    const m = await findMessages(env, viewer, { partyId: party.id, limit: 5 });
    {
      out.messages = { latest: m.messages.map((x) => ({ ref: { kind: "message", id: x.id }, channel: x.channel, direction: x.direction, receivedAt: x.receivedAt, subject: x.subject, preview: x.body.length > 120 ? `${x.body.slice(0, 117)}...` : x.body })), readWith: "inbox.find", derivedBy: "inbox.findMessages" };
      sections.push("messages");
    }
  }
  out.sections = sections;
  return out;
}
