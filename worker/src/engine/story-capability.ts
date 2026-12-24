// The reads the orb answers open questions from (story.ts). Each is asked through the same door as any read: validated here, permission-checked by the door, and it writes nothing.
import type { ReadCapability } from "./capabilities";
import { businessToday } from "./capabilities";
import { paymentReminder } from "./payment-reminder";
import { pageOpen } from "./page-open";
import { checkDate } from "./quotations";
import { partyStory, periodOf, productSales, SALES_SORTS, spend, statement, yearBefore, type SalesSort } from "./story";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
const bad = (reason: string) => ({ ok: false as const, reason });
/** from and to, both or neither; and nothing in the request that is not one of its fields. */
function base(p: unknown, fields: string[]): { ok: true; v: Obj; from?: string; to?: string } | { ok: false; reason: string } {
  if (!isObj(p)) return bad("the request must be an object");
  const stray = Object.keys(p).find((k) => ![...fields, "from", "to", "asOf"].includes(k)); if (stray) return bad(`${stray} is not a field of this request`);
  if ((p.from === undefined) !== (p.to === undefined)) return bad("give both from and to, or neither");
  if (p.from === undefined) return { ok: true, v: p };
  const f = checkDate(p.from, "from"), t = checkDate(p.to, "to"); if (!f.ok) return f; if (!t.ok) return t;
  return t.value < f.value ? bad("to cannot be before from") : { ok: true, v: p, from: f.value, to: t.value };
}

export const reportsSpend: ReadCapability<{ from: string; to: string; supplierId?: number }> = {
  id: "reports.spend", label: "What was spent, by supplier", permissions: ["bill.read", "expense.read"],
  validate(p) {
    const b = base(p, ["supplierId"]); if (!b.ok) return b;
    if (b.v.supplierId !== undefined && !whole(b.v.supplierId)) return bad("supplierId must be a record number");
    const r = b.from ? { from: b.from, to: b.to! } : periodOf("this_month", businessToday())!;
    return { ok: true, value: { ...r, ...(b.v.supplierId !== undefined ? { supplierId: b.v.supplierId as number } : {}) } };
  },
  async run(env, _v, v) { return { ...(await spend(env, v)), derivedBy: "story.spend" }; },
};
export const partyStatement: ReadCapability<{ partyId: number; from: string; to: string }> = {
  id: "party.statement", label: "A customer's statement", permissions: ["receivables.read"],
  validate(p) {
    const b = base(p, ["partyId"]); if (!b.ok) return b;
    if (!whole(b.v.partyId)) return bad("partyId must be a record number");
    return { ok: true, value: { partyId: b.v.partyId, ...(b.from ? { from: b.from, to: b.to! } : periodOf("last_three_months", businessToday())!) } };
  },
  async run(env, _v, v) { return { ...(await statement(env, v.partyId, v)), derivedBy: "story.statement" }; },
};
export const reportsProductSales: ReadCapability<{ from: string; to: string; words: string; compare?: { from: string; to: string }; sort: SalesSort }> = {
  id: "reports.product_sales", label: "Sales by product", permissions: ["receivables.read"],
  validate(p) {
    const b = base(p, ["words", "compare", "sort"]); if (!b.ok) return b;
    const words = b.v.words ?? "", sort = b.v.sort ?? "margin", compare = b.v.compare;
    if (typeof words !== "string" || words.length > 80) return bad("words must be a few words");
    if (!(SALES_SORTS as readonly unknown[]).includes(sort)) return bad(`sort must be one of ${SALES_SORTS.join(", ")}`);
    if (compare !== undefined && compare !== "year_before") return bad("compare can only be year_before");
    const r = b.from ? { from: b.from, to: b.to! } : periodOf("this_year", businessToday())!;
    return { ok: true, value: { ...r, words: words.trim(), sort: sort as SalesSort, ...(compare ? { compare: yearBefore(r) } : {}) } };
  },
  async run(env, viewer, v) { return { ...(await productSales(env, v, viewer.perms.has("stock.value"))), derivedBy: "story.productSales" }; },
};
export const partyStoryRead: ReadCapability<{ partyId: number }> = {
  id: "party.story", label: "The story with a customer or supplier", permissions: ["party.read"],
  validate(p) { const b = base(p, ["partyId"]); if (!b.ok) return b; return whole(b.v.partyId) ? { ok: true, value: { partyId: b.v.partyId } } : bad("partyId must be a record number"); },
  async run(env, viewer, v) { return { ...(await partyStory(env, viewer, v.partyId, businessToday())), derivedBy: "story.partyStory" }; },
};
export const paymentReminderRead: ReadCapability<{ partyId?: number; documentId?: number }> = {
  id: "payment.reminder", label: "A message asking a customer to pay", permissions: ["receivables.read"],
  validate(p) {
    if (!isObj(p) || Object.keys(p).length !== 1 || !("partyId" in p || "documentId" in p)) return bad("give either partyId or documentId");
    if (p.partyId !== undefined) return whole(p.partyId) ? { ok: true, value: { partyId: p.partyId } } : bad("partyId must be a record number");
    return whole(p.documentId) ? { ok: true, value: { documentId: p.documentId } } : bad("documentId must be a record number");
  },
  async run(env, _v, v) { return { ...(await paymentReminder(env, v, businessToday())), derivedBy: "payment-reminder.paymentReminder" }; },
};
export const STORY_READS = [pageOpen, reportsSpend, paymentReminderRead, partyStatement, reportsProductSales, partyStoryRead];
