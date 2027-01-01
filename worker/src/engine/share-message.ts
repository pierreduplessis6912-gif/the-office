// THE MESSAGE THAT GOES WITH A DOCUMENT, and who it goes to (docs/decisions/platform-and-operations.md): "Hi Pierre's Plumbing. Here is invoice #56 from Zululand Flooring. R5,548.75 is still to be paid." The words are made here, from the record; the person presses send themselves.
// The number is the customer's own, and is only given to somebody who may see that customer.
import type { Env } from "../types";
import { recordedDueOn } from "./attention";
import { documentTotals, outstandingForDocument } from "./ledger";
import { invokeRead, type Member } from "./operations";
import { amount, dayWords } from "./payment-reminder";
import { documentTotals as totalOf } from "./money";
import { quotationLines, quotationSummary } from "./quotations";
import { offerOf, optionName } from "./quote-other";
import { madeOf } from "./quote-reopen";
import { madeFrom, whatWasTaken } from "./won";

export interface ShareTo { name: string | null; phone: string | null; /** Their own address, for a mail from the person's own mail app. */ email: string | null; message: string; /** What is still to be said of the paper when the message is about the finished work, and the paper is one tap away on that page. */ paper: string }

/** What a quotation comes to. With two options there is no one total, so both are said, by name. */
async function quoted(env: Env, documentId: number): Promise<string> {
  const { other } = await offerOf(env, documentId), asks = (await quotationSummary(env, documentId))?.depositPercent;
  if (!other) return ` The total is ${amount((await documentTotals(env, documentId)).grossMinor)}${asks ? `, with a deposit of ${asks}% to start` : ""}.`;
  const lines = await quotationLines(env, documentId), first = { lines, made: await madeOf(env, documentId, lines.length) };
  return ` There are two options:\n\nOption 1: ${optionName(first, other)}, ${amount(totalOf(lines).grossMinor)}\nOption 2: ${optionName(other, first)}, ${amount(totalOf(other.lines).grossMinor)}${asks ? `\n\nA deposit of ${asks}% starts the work.` : ""}\n\nOpen it to see both and choose the one you like.`;
}

export async function shareMessage(env: Env, member: Member, documentId: number, title: string, businessName: string, today: string): Promise<ShareTo> {
  const d = (await env.OFFICE_DB.prepare("SELECT kind, party_id FROM eng_document WHERE id = ?").bind(documentId).first<{ kind: string; party_id: number }>())!;
  const seen = await invokeRead(env, member, "records.get", { kind: "party", id: d.party_id });
  const fields = seen.status === "ok" ? (seen.result as { fields?: Array<{ key: string; value: unknown }> }).fields ?? [] : [];
  const text = (key: string): string | null => { const v = fields.find((f) => f.key === key)?.value; return typeof v === "string" && v.trim() ? v.trim() : null; };
  const name = text("name"), what = `${title[0].toLowerCase()}${title.slice(1)}`, from = businessName.trim() ? ` from ${businessName.trim()}` : "";
  const owed = d.kind === "invoice" ? await outstandingForDocument(env, documentId) : null, due = owed ? await recordedDueOn(env, documentId) : null;
  const more = d.kind === "invoice" ? ` ${(owed! > 0 ? `${amount(owed!)} is still to be paid${due ? (due < today ? `. It was due on ${dayWords(due)}` : `, due on ${dayWords(due)}`) : ""}.` : "It is paid in full, thank you.")}`
    : d.kind === "quotation" ? await quoted(env, documentId) : "";
  // made from a quotation they said yes to: thank them, and say which part this is
  const made = d.kind === "invoice" ? await madeFrom(env, documentId) : null, q = made && made.part !== "balance" ? await quotationSummary(env, made.quotationId) : null;
  const thanks = q ? `Thank you for choosing ${await whatWasTaken(env, q, await quotationLines(env, q.id))}.\n\n` : "", which = made?.part === "deposit" ? ` for the ${made.percent !== null ? `${made.percent}% ` : ""}deposit` : made?.part === "balance" ? " for the balance" : "";
  return { name, phone: text("phone"), email: text("email"), message: `Hi${name ? ` ${name}` : ""}\n\n${thanks}Here is ${what}${which}${from}.${more}`, paper: d.kind === "invoice" ? `Your ${what.replace(/ #\d+$/, "")}${which} is on the same page: ${owed! > 0 ? `${amount(owed!)} to pay${due ? (due < today ? `, it was due on ${dayWords(due)}` : `, due on ${dayWords(due)}`) : ""}` : "paid in full, thank you"}.` : "" };
}
