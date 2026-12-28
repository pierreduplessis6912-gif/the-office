// WHAT CUSTOMERS SAID WAS PAID and nobody has decided yet (docs/decisions/paying.md; pay-door.ts takes their word). Reads only: what needs attention, the page after a yes, the card of the payment and the phones all ask here.
import type { Env } from "../types";
import { stillWaiting } from "../still-waiting";
import { isEffective, outstandingForDocument } from "./ledger";
import { partyProfile } from "./parties";
import { madeFrom } from "./won";

export interface Claim { eventId: number; documentId: number; at: string; photoId: number | null; actionId: number | null; amountMinor: number }

export const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
type Doc = { party_id: number; currency: string | null; number: number | null };
export const invoice = async (env: Env, id: number): Promise<Doc | null> => (await many<Doc>(env, "SELECT d.party_id, d.currency, n.number FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.id = ? AND d.kind = 'invoice'", id))[0] ?? null;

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

/** The words for the phones of the people who may record a payment (../push.ts): no amount leaves for Google. */
export async function paidNews(env: Env, documentId: number): Promise<{ customer: string; number: number; open: "after_yes" | "approve"; id: number } | null> {
  const d = await invoice(env, documentId); if (!d) return null; const from = await madeFrom(env, documentId);
  return { customer: (await partyProfile(env, d.party_id))?.name ?? "A customer", number: d.number ?? documentId, open: from ? "after_yes" : "approve", id: from ? from.quotationId : documentId };
}
