// WHERE A CUSTOMER PAYS (docs/decisions/paying.md). The business keeps its bank accounts with its stationery (brand.ts, bankAccounts), each with where it is shown: on quotes, on deposit invoices, on final and other invoices. Pierre, 2026-12-28: "multiple banking details on the quote or deposit invoice and final
// invoice with a toggle", and "A warning if lets say a quote and a deposit invoice has different banking details".
// What a paper showed WHEN IT WAS SENT is not stored: it is the brand as it stood at the event that made the link. So a change of details, or another account on the next paper, is seen and said before it is sent. A wrong account in front of a customer is how invoice fraud works.
import type { Env } from "../types";
import { brandAsOf, currentBrand, type BrandSettings, type PayAccount } from "./brand";
import { isEffective } from "./ledger";
import { dayWords } from "./payment-reminder";
import { invoicesOf, knownNumber, madeFrom } from "./won";
import { quotationSummary } from "./quotations";

export type PayPlace = "quote" | "deposit" | "final";
const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);

/** Which switch a paper falls under. Every invoice that is not a deposit counts as a final one. */
export async function placeOf(env: Env, documentId: number, kind: string): Promise<PayPlace | null> {
  if (kind === "quotation") return "quote"; if (kind !== "invoice") return null;
  return (await madeFrom(env, documentId))?.part === "deposit" ? "deposit" : "final";
}
export const accountsOn = (b: BrandSettings, place: PayPlace): PayAccount[] => (b.bankAccounts ?? []).filter((a) => a[place]);
/** "FNB ending 5678". */
export const shortAccount = (a: Pick<PayAccount, "bank" | "number">): string => `${a.bank} ending ${a.number.replace(/[^0-9A-Za-z]/g, "").slice(-4)}`;
/** The lines printed under "How to pay". The one text box from before (bankDetails) still prints on invoices, exactly as it was typed, until accounts are kept. */
export function bankText(b: BrandSettings, place: PayPlace, reference: string | null): string | null {
  if (!b.bankAccounts) return place === "quote" ? null : b.bankDetails ?? null;
  const on = accountsOn(b, place); if (!on.length) return null;
  return [...on.map((a) => [`${a.bank}${a.type ? `, ${a.type}` : ""}`, a.holder, `Account ${a.number}`, a.branch ? `Branch ${a.branch}` : ""].filter(Boolean).join("  |  ")), ...(reference ? [`Please use ${reference} as the reference`] : [])].join("\n");
}

/** Everything of an account, for the card that approves it: the person reads the number itself, not its last four. */
export const accountWords = (a: PayAccount): string => {
  const on = [a.quote ? "quotes" : "", a.deposit ? "deposit invoices" : "", a.final ? "final and other invoices" : ""].filter(Boolean);
  return `${a.number}, in the name of ${a.holder}${a.branch ? `, branch ${a.branch}` : ""}${a.type ? `, ${a.type}` : ""}. ${on.length ? `Shown on ${on.length > 1 ? `${on.slice(0, -1).join(", ")} and ${on[on.length - 1]}` : on[0]}` : "Not shown anywhere"}`;
};
export async function accountLines(env: Env, next: readonly PayAccount[] | null): Promise<Array<{ label: string; value: string }>> {
  const same = (a: PayAccount, b: PayAccount) => a.number === b.number && a.bank === b.bank, now = (await currentBrand(env)).bankAccounts ?? [], list = next ?? [];
  return [...list.map((a) => ({ label: `${a.bank}${now.length && !now.some((x) => same(x, a)) ? " (new)" : ""}`, value: accountWords(a) })), ...now.filter((x) => !list.some((a) => same(x, a))).map((x) => ({ label: "Taken off", value: shortAccount(x) }))];
}

interface Shown { on: string; accounts: PayAccount[]; text: string | null }
/** What a paper showed the last time a link to it was made, or null when it never went out. */
async function shownWhenSent(env: Env, documentId: number, place: PayPlace): Promise<Shown | null> {
  const e = (await many<{ id: number; at: string }>(env, "SELECT id, occurred_at AS at FROM eng_event WHERE type = 'document.shared' AND json_extract(payload_json, '$.documentId') = ? ORDER BY id DESC LIMIT 1", documentId))[0]; if (!e) return null;
  const b = await brandAsOf(env, e.id); return { on: e.at.slice(0, 10), accounts: accountsOn(b, place), text: b.bankAccounts ? null : bankText(b, place, null) };
}
const list = (a: readonly PayAccount[]): string => a.map(shortAccount).join(" and ");
/** One sentence when this paper would show an account that an earlier paper of the same quotation, or this very one, did not show; null when all is as they saw it. Nothing said before means nothing to differ from. */
export async function payWarning(env: Env, about: { place: PayPlace; documentId?: number; quotationId?: number }): Promise<string | null> {
  const b = await currentBrand(env), now = accountsOn(b, about.place), text = b.bankAccounts ? null : bankText(b, about.place, null); if (!now.length && !text) return null;
  const quotationId = about.quotationId ?? (about.documentId !== undefined ? (await madeFrom(env, about.documentId))?.quotationId : undefined), before: Array<{ said: (on: string) => string; id: number; place: PayPlace }> = [];
  if (about.documentId !== undefined) before.push({ said: (on) => `When this was last sent, on ${on}, it showed`, id: about.documentId, place: about.place });
  if (quotationId !== undefined) {
    for (const i of [...await invoicesOf(env, quotationId)].reverse()) if (i.id !== about.documentId && (about.documentId === undefined || i.id < about.documentId)) before.push({ said: (on) => `Invoice #${i.number ?? i.id}, sent on ${on}, showed`, id: i.id, place: i.part === "deposit" ? "deposit" : "final" });
    // the version that went to the customer may be the one before the accepted one
    for (let q = await quotationSummary(env, quotationId), n = 0; q && n < 10; q = q.supersedes === null ? null : await quotationSummary(env, q.supersedes), n++) { const no = await knownNumber(env, q); before.push({ said: (on) => `Quotation #${no}, sent on ${on}, showed`, id: q.id, place: "quote" }); }
  }
  for (const x of before) {
    if (!(await isEffective(env, "document", x.id))) continue;
    const s = await shownWhenSent(env, x.id, x.place); if (!s || (!s.accounts.length && !s.text)) continue;
    const other = s.text !== null || text !== null ? s.text !== text : now.some((a) => !s.accounts.some((o) => o.number === a.number));
    if (other) return `${x.said(dayWords(s.on))} ${s.accounts.length ? list(s.accounts) : "other bank details"}. It now shows ${now.length ? list(now) : "other bank details"}. Check that this is right before it goes out.`;
  }
  return null;
}
/** The same for a paper about to be sent, whatever it is. */
export async function warningFor(env: Env, documentId: number): Promise<string | null> {
  const d = (await many<{ kind: string }>(env, "SELECT kind FROM eng_document WHERE id = ?", documentId))[0], place = d ? await placeOf(env, documentId, d.kind) : null;
  return place === null ? null : payWarning(env, { place, documentId });
}
