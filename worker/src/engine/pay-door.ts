// WHAT A CUSTOMER SEES AND MAY SAY BEHIND THE LINK TO AN INVOICE (docs/decisions/paying.md): what is owed, where to pay it, the reference, and "I've paid this" with a proof if they have one. ../pay-page.ts draws it; the link, its share and its end are shares.ts's.
// THEIR WORD CHANGES NOTHING. It is recorded as said (invoice.paid_said, no actor) and an ordinary held payment waits for somebody in the business who has looked at the bank. Pierre, 2026-12-28: "Either way it will come for confirmation and we will only place orders once the money reflects".
// A proof of payment is a picture somebody sent: it is kept and shown beside the card, never read as proof that money came.
import type { Env } from "../types";
import { proposeCapability } from "../capability-contract";
import { currentBrand, type PayAccount } from "./brand";
import { recordedDueOn } from "./attention";
import { businessToday } from "./capabilities";
import { notePaidSaid } from "./facts";
import { isEffective, outstandingForDocument } from "./ledger";
import { claimsWaiting, invoice, many } from "./pay-claims";
import { accountsOn, placeOf } from "./pay-to";
import { rand, type PrintModel } from "./print";

/** One invoice can be said to be paid this many times; after that the link says to phone. */
export const MOST_CLAIMS = 5;
export interface PayPage { title: string; from: string; to: string; accent: string; contact: string; meta: Array<[string, string]>; lines: Array<{ what: string; amount: string }>; tax: string | null; total: string; owed: string; paid: string | null; accounts: PayAccount[]; text: string | null; reference: string; state: "owing" | "said" | "paid" | "over"; withProof: boolean; saidOn: string | null; terms: string | null }

export async function payPage(env: Env, documentId: number, m: PrintModel): Promise<PayPage | null> {
  const d = await invoice(env, documentId); if (!d) return null;
  const b = await currentBrand(env), place = (await placeOf(env, documentId, "invoice")) ?? "final", stands = await isEffective(env, "document", documentId), owed = stands ? await outstandingForDocument(env, documentId) : 0;
  const mine = (await claimsWaiting(env)).filter((c) => c.documentId === documentId).pop() ?? null, find = (label: string): string | null => m.totals.find((t) => t.label === label)?.value ?? null, table = m.tables[0], due = await recordedDueOn(env, documentId);
  return {
    title: m.subtitle ? `${m.title} ${m.subtitle}` : m.title, from: m.business.name, to: m.to?.lines[0] ?? "", accent: m.brand.accent, contact: m.brand.contact, meta: [...m.meta.filter(([k]) => k === "Issued"), ...(due && owed > 0 ? [["Due", due] as [string, string]] : [])],
    lines: (table?.rows ?? []).map((r) => ({ what: r[0], amount: r[r.length - 1] })), tax: find("VAT") !== rand(0) ? find("VAT") : null, total: find("Total") ?? "", owed: rand(owed), paid: find("Paid") !== null && owed > 0 && find("Paid") !== rand(0) ? find("Paid") : null,
    accounts: accountsOn(b, place), text: b.bankAccounts ? null : b.bankDetails ?? null, reference: `Invoice ${d.number ?? documentId}`, state: !stands ? "over" : owed <= 0 ? "paid" : mine ? "said" : "owing", withProof: mine?.photoId != null, saidOn: mine ? mine.at.slice(0, 10) : null, terms: m.brand.terms,
  };
}

/** Whether they can still say it: asked before a file is kept, so nobody can fill the shelf with files. */
export async function maySayPaid(env: Env, documentId: number): Promise<boolean> {
  if (!(await invoice(env, documentId)) || !(await isEffective(env, "document", documentId)) || (await outstandingForDocument(env, documentId)) <= 0) return false;
  if ((await claimsWaiting(env)).some((c) => c.documentId === documentId)) return false;
  return ((await many<{ n: number }>(env, "SELECT COUNT(*) AS n FROM eng_event WHERE type = 'invoice.paid_said' AND json_extract(payload_json, '$.documentId') = ?", documentId))[0]?.n ?? 0) < MOST_CLAIMS;
}
/** The customer says it is paid. A payment of all that is owed then waits for approval; said twice while it waits, nothing more happens. */
export async function sayPaid(env: Env, documentId: number, shareId: string, photoId: number | null): Promise<boolean> {
  if (!(await maySayPaid(env, documentId))) return false;
  const d = (await invoice(env, documentId))!, amountMinor = await outstandingForDocument(env, documentId);
  const held = await proposeCapability(env, { capability: "payment.record", payload: { partyId: d.party_id, amountMinor, currency: d.currency ?? "ZAR", occurredOn: businessToday(), method: "eft", allocations: [{ documentId, amountMinor }] }, transcript: `[from the customer's page] They say invoice #${d.number ?? documentId} is paid`, source: "customer", interpreter: "customer-page" });
  if (held.status !== "held") return false;
  await notePaidSaid(env, { documentId, shareId, amountMinor, photoId, actionId: held.actionId }, { actorEmail: null, contract: "document.share", contractVersion: 1 });
  return true;
}
