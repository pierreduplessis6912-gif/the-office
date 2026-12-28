// WHAT A CUSTOMER SEES AND MAY SAY BEHIND THE LINK TO AN INVOICE (docs/decisions/paying.md): what is owed, where to pay it, the reference, and "I've paid this" with a proof if they have one. ../pay-page.ts draws it; the link, its share and its end are shares.ts's.
// THEIR WORD CHANGES NOTHING. It is recorded as said (invoice.paid_said, no actor) and an ordinary held payment waits for somebody in the business who has looked at the bank. Pierre, 2026-12-28: "Either way it will come for confirmation and we will only place orders once the money reflects".
// A proof of payment is a picture somebody sent: it is kept and shown beside the card, never read as proof that money came.
import type { Env } from "../types";
import { proposeCapability, stillWaiting } from "../capability-contract";
import { currentBrand, type PayAccount } from "./brand";
import { recordedDueOn } from "./attention";
import { businessToday } from "./capabilities";
import { notePaidSaid } from "./facts";
import { isEffective, outstandingForDocument } from "./ledger";
import { partyProfile } from "./parties";
import { accountsOn, placeOf } from "./pay-to";
import { rand, type PrintModel } from "./print";
import { madeFrom } from "./won";

/** One invoice can be said to be paid this many times; after that the link says to phone. */
export const MOST_CLAIMS = 5;
export interface PayPage { title: string; from: string; to: string; accent: string; contact: string; meta: Array<[string, string]>; lines: Array<{ what: string; amount: string }>; tax: string | null; total: string; owed: string; paid: string | null; accounts: PayAccount[]; text: string | null; reference: string; state: "owing" | "said" | "paid" | "over"; withProof: boolean; saidOn: string | null; terms: string | null }
export interface Claim { eventId: number; documentId: number; at: string; photoId: number | null; actionId: number | null; amountMinor: number }

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
type Doc = { party_id: number; currency: string | null; number: number | null };
const invoice = async (env: Env, id: number): Promise<Doc | null> => (await many<Doc>(env, "SELECT d.party_id, d.currency, n.number FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.id = ? AND d.kind = 'invoice'", id))[0] ?? null;

/** What customers said was paid and nobody has decided yet, oldest first: the payment they asked to have confirmed still waits, and something is still owed. */
export async function claimsWaiting(env: Env): Promise<Claim[]> {
  const rows = await many<{ id: number; at: string; payload_json: string }>(env, "SELECT id, occurred_at AS at, payload_json FROM eng_event WHERE type = 'invoice.paid_said' ORDER BY id"), out: Claim[] = [];
  const said = rows.map((r) => ({ ...r, p: JSON.parse(r.payload_json) as Omit<Claim, "eventId" | "at"> })), still = await stillWaiting(env, said.map((r) => r.p.actionId ?? 0));
  for (const { p, ...r } of said) {
    if (!still.has(p.actionId ?? 0)) continue;
    if (await isEffective(env, "document", p.documentId) && (await outstandingForDocument(env, p.documentId)) > 0) out.push({ eventId: r.id, documentId: p.documentId, at: r.at, photoId: p.photoId ?? null, actionId: p.actionId ?? null, amountMinor: p.amountMinor });
  }
  return out;
}
/** What they said about it, for the card of the payment that waits; null for a payment nobody outside asked for. */
export async function claimOfAction(env: Env, actionId: number): Promise<{ who: string; number: number; photoId: number | null } | null> {
  const e = (await many<{ payload_json: string }>(env, "SELECT payload_json FROM eng_event WHERE type = 'invoice.paid_said' AND json_extract(payload_json, '$.actionId') = ? LIMIT 1", actionId))[0]; if (!e) return null;
  const p = JSON.parse(e.payload_json) as { documentId: number; photoId?: number | null }, d = await invoice(env, p.documentId); if (!d) return null;
  return { who: (await partyProfile(env, d.party_id))?.name ?? "The customer", number: d.number ?? p.documentId, photoId: p.photoId ?? null };
}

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
/** The words for the phones of the people who may record a payment (../push.ts): no amount leaves for Google. */
export async function paidNews(env: Env, documentId: number): Promise<{ customer: string; number: number; open: "after_yes" | "approve"; id: number } | null> {
  const d = await invoice(env, documentId); if (!d) return null; const from = await madeFrom(env, documentId);
  return { customer: (await partyProfile(env, d.party_id))?.name ?? "A customer", number: d.number ?? documentId, open: from ? "after_yes" : "approve", id: from ? from.quotationId : documentId };
}
