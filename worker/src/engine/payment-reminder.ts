// A MESSAGE ASKING A CUSTOMER TO PAY (docs/decisions/orb-ask.md, "A reminder to a customer"). Pierre, on an unpaid invoice: "lets send him a reminder". The Office writes the words from the record (never a model), the person sees them on a card, changes them if they like, and
// sends them from their own phone. Nothing is sent and nothing is recorded here: it is a read.
import type { Env } from "../types";
import { recordedDueOn } from "./attention";
import { businessProfile } from "./business";
import { EngineError } from "./errors";
import { readable } from "./explain";
import { outstandingForParty } from "./ledger";
import { partyProfile } from "./parties";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const dayWords = (iso: string): string => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
/** An amount as it goes into a chat. WhatsApp took the "761.34" of R16,761.34 for a telephone number and made a link of it (Pierre's phone, 2026-12-27); a joiner that takes no room, before the cents, was not enough (R3,562.86 still made a link of "562.86", 2027-01-01): what stands after the comma is read as a number of its own. So an amount with cents goes without the comma, in one piece with its R, up to R99999.99; above that it reads too badly, and keeps the joiner. */
export const amount = (minor: number): string => { const said = String((readable({ aMinor: minor }) as { a: string }).a); return minor % 100 && Math.abs(minor) < 10_000_000 ? said.replace(/,/g, "") : said.replace(/\.(\d\d)$/, "\u2060.$1"); };
/** At most this many invoices are named one by one; the total always covers them all. */
export const NAMED = 5;

export async function paymentReminder(env: Env, v: { partyId?: number; documentId?: number }, today: string) {
  const db = env.OFFICE_DB;
  const partyId = v.partyId ?? (await db.prepare("SELECT party_id FROM eng_document WHERE id = ? AND kind = 'invoice' AND direction = 'sell'").bind(v.documentId ?? 0).first<{ party_id: number }>())?.party_id;
  const who = partyId === undefined ? null : await partyProfile(env, partyId);
  if (!who) throw new EngineError("not_found", v.documentId !== undefined ? "There is no such invoice." : "There is no such customer.");
  const open = (await outstandingForParty(env, who.id)).documents.filter((d) => d.kind === "invoice" && d.outstandingMinor > 0 && (v.documentId === undefined || d.id === v.documentId));
  if (open.length === 0) throw new EngineError("not_found", v.documentId !== undefined ? `That invoice is paid, so there is nothing to remind ${who.name} about.` : `${who.name} owes nothing, so there is nothing to remind them about.`);
  const invoices = await Promise.all(open.map(async (d) => ({ ref: { kind: "document" as const, id: d.id }, number: d.number, issuedOn: d.issuedOn, dueOn: await recordedDueOn(env, d.id), outstandingMinor: d.outstandingMinor, partPaid: d.allocatedMinor > 0 })));
  const totalMinor = invoices.reduce((s, x) => s + x.outstandingMinor, 0), profile = await businessProfile(env), from = profile.tradingName ?? profile.legalName ?? null;
  const name = (x: { number: number | null }): string => (x.number === null ? "our invoice" : `invoice #${x.number}`);
  const due = (x: { dueOn: string | null }): string => (x.dueOn === null ? "" : x.dueOn < today ? `, which was due on ${dayWords(x.dueOn)}` : `, due on ${dayWords(x.dueOn)}`);
  const one = invoices[0];
  const body = invoices.length === 1
    ? `This is a friendly reminder that ${amount(one.outstandingMinor)} is ${one.partPaid ? "still outstanding" : "unpaid"} on ${name(one)} of ${dayWords(one.issuedOn)}${due(one)}.`
    : `This is a friendly reminder that ${amount(totalMinor)} is outstanding on ${invoices.length} invoices:\n${invoices.slice(0, NAMED).map((x) => `- ${name(x)} of ${dayWords(x.issuedOn)}: ${amount(x.outstandingMinor)}`).join("\n")}${invoices.length > NAMED ? `\n- and ${invoices.length - NAMED} more` : ""}`;
  const contact = who.contact as { phone?: string; email?: string };
  return { measure: "payment_reminder", ref: { kind: "party" as const, id: who.id }, name: who.name, phone: contact.phone ?? null, email: contact.email ?? null, subject: `${invoices.length === 1 ? `Reminder: ${name(one)}` : "Reminder: unpaid invoices"}${from ? ` from ${from}` : ""}`, invoices, totalMinor, record: invoices.length === 1 ? `document/${one.ref.id}` : null,
    message: `Hi ${who.name}\n\n${body}\n\nPlease let us know when we can expect payment. If you have already paid, thank you, and please ignore this message.${from ? `\n\n${from}` : ""}` };
}
