// WHAT IS ON THE PAGE THE PERSON IS LOOKING AT (docs/decisions/orb-everywhere.md): the orb goes with them onto every page, and this is how it sees what they see. A page says only what it is (this invoice, the bills list, only the open ones); the engine reads
// it again here, through the same reads and the same permissions as the page itself, so the orb never knows more than the person and never trusts a figure from the screen. A page is a starting point, never a fence.
import type { Env } from "../types";
import { readable } from "./explain";
import { OPEN_KINDS, type FindKind } from "./finder";
import { invokeRead, type Member } from "./operations";

export interface PageScope { kind: string; id: number; key?: string; open?: true; text?: string }
/** A page about ONE thing, by its number; a report by its short key; a room by its short key, with what narrows its list. */
export const PAGE_KINDS = ["invoice", "quotation", "customer", "job", "payment", "document", "item", "lead", "case", "asset", "message", "report", "room"] as const;

type Look = { id: string; params?: Record<string, unknown> };
interface Room { shows: string; look: (s: PageScope, today: string) => Look[] }
const plusDays = (iso: string, n: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const list = (kind: string, more: Record<string, unknown> = {}) => (s: PageScope): Look[] => [{ id: "records.find", params: { kind, limit: 40, ...more, ...(s.open && OPEN_KINDS.includes(kind as FindKind) ? { open: true } : {}), ...(s.text ? { text: s.text } : {}) } }];
const read = (id: string, params?: Record<string, unknown>) => (): Look[] => [{ id, ...(params ? { params } : {}) }];
/** Every room and list of the app by its key (app: RoomTab ids and page tags). tools/engine-page.test.js fails when the app names one that is not here. */
export const ROOMS: Record<string, Room> = {
  invoices: { shows: "the invoices", look: list("invoices") }, bills: { shows: "the suppliers' bills", look: list("bills") }, expenses: { shows: "the expenses", look: list("expenses") }, payments: { shows: "the payments", look: list("payments") }, credits: { shows: "the credit and debit notes", look: list("credits") },
  debtors: { shows: "everybody who owes the business, the most first", look: read("reports.aged_receivables") }, creditors: { shows: "everybody the business owes, the most first", look: read("reports.aged_payables") },
  the_bank: { shows: "the bank", look: read("ledger.bank_reconciliation") }, the_books: { shows: "the books: profit and loss", look: read("ledger.profit_and_loss") }, insights: { shows: "how the business is doing: what was kept month by month, why it moved, and what if", look: read("insight.ask") },
  same_sort: { shows: "which products of different suppliers a person said are the same sort, and what looks alike and is still to be answered", look: read("item_sorts.find", { brief: true }) },
  people: { shows: "the customers and suppliers", look: list("people") }, customers: { shows: "the customers", look: list("people", { role: "customer" }) }, suppliers: { shows: "the suppliers", look: list("people", { role: "supplier" }) }, leads: { shows: "the leads", look: (s) => (s.open && !s.text ? [{ id: "leads.find", params: { status: "open", limit: 40 } }] : list("leads")(s)) }, cases: { shows: "the service cases", look: (s) => (s.open && !s.text ? [{ id: "cases.find", params: { status: "open", limit: 40 } }] : list("cases")(s)) },
  weather: { shows: "the weather of the coming days and the jobs outside it falls on", look: read("weather.find") }, week: { shows: "this week, who is where: each person with their jobs and days off, and the jobs with no day yet", look: read("jobs.week") }, marketing: { shows: "marketing: every finished job, which may be shown, what was posted where, and what the posts brought in", look: read("marketing.list") }, jobs_now: { shows: "the jobs that need somebody now: to answer, late and today", look: read("jobs.now") }, path: { shows: "everybody from quote to paid: who waits for a yes, a deposit, material, the work or the last payment, and what is still to come", look: read("quotes.path") }, quotes: { shows: "the quotations", look: list("quotes") }, jobs: { shows: "the jobs", look: (s) => (s.text ? list("jobs")(s) : [{ id: "jobs.find", params: { status: s.open ? "open" : "any" } }]) }, off: { shows: "who is off, and clashes", look: read("capacity.find") }, assets: { shows: "the vehicles and tools", look: read("assets.find", { status: "any" }) },
  stock_now: { shows: "what must be ordered, what is on the way, what is here and what is on a job", look: () => [{ id: "stock.line" }] }, items: { shows: "the stock", look: (s) => (s.text ? list("items")(s) : [{ id: "stock.on_hand" }]) }, orders: { shows: "the orders to suppliers", look: list("orders") }, deliveries: { shows: "the deliveries", look: list("deliveries") }, inbox: { shows: "the messages that came in", look: (s) => [{ id: "inbox.find", params: { limit: 20, ...(s.text ? { q: s.text } : {}) } }] }, links: { shows: "the links sent to customers", look: () => [{ id: "document.shares" }] }, papers: { shows: "the papers photographed", look: list("papers") },
  attention: { shows: "what needs attention", look: read("attention.find") }, review: { shows: "suggestions about the business", look: read("attention.find") }, to_do: { shows: "the to-do list", look: read("reminders.find") }, calendar: { shows: "the calendar", look: (_s, today) => [{ id: "calendar.find", params: { from: today, to: plusDays(today, 13) } }] },
  find: { shows: "a search", look: (s) => [{ id: "records.find", params: { limit: 40, ...(s.text ? { text: s.text } : {}) } }] },
  approve: { shows: "what is waiting for approval", look: () => [] }, everything: { shows: "the list of rooms", look: read("attention.find") }, settings: { shows: "the settings", look: () => [] },
};

const isKey = (v: unknown): v is string => typeof v === "string" && /^[a-z][a-z_]{2,39}$/.test(v);
/** The shape a page tag must have (every route uses it). A room this engine does not know yet is still a page: the orb then only cannot see what is on it. */
export function validScope(sc: unknown): PageScope | null {
  if (!sc || typeof sc !== "object") return null;
  const o = sc as { kind?: unknown; id?: unknown; key?: unknown; open?: unknown; text?: unknown };
  if (typeof o.kind !== "string" || !(PAGE_KINDS as readonly string[]).includes(o.kind)) return null;
  if (o.kind === "report" || o.kind === "room") {
    if (!isKey(o.key) || (o.open !== undefined && typeof o.open !== "boolean") || (o.text !== undefined && (typeof o.text !== "string" || o.text.length > 120))) return null;
    return { kind: o.kind, id: 0, key: o.key, ...(o.open === true ? { open: true as const } : {}), ...(typeof o.text === "string" && o.text.trim() ? { text: o.text.trim() } : {}) };
  }
  return typeof o.id === "number" && Number.isInteger(o.id) && o.id > 0 ? { kind: o.kind, id: o.id } : null;
}

const THINGS: Record<string, string> = { invoice: "one invoice", quotation: "one quotation", customer: "one customer or supplier", job: "one job", payment: "one payment", document: "one record", item: "one stock item", lead: "one lead", case: "one service case", asset: "one vehicle or tool", message: "one message that came in" };
/** What the person has in front of them, in words for the conversation. */
export const pageWords = (s: PageScope): string => (s.kind === "room" ? `${ROOMS[s.key!]?.shows ?? `the page "${s.key!.replace(/_/g, " ")}"`}${s.open ? ", only the ones still open" : ""}${s.text ? `, narrowed to "${s.text}"` : ""}` : s.kind === "report" ? `the report "${(s.key ?? "").replace(/_/g, " ")}"` : THINGS[s.kind] ?? "one record");

export const LOOK_TOOL = { "page.look": { describes: "See what is on the page the owner is looking at right now. Call it FIRST whenever the question may be about that page: it says this, these, it, here or the list, or it names nobody and nothing else. It takes no arguments.", arguments: {} } } as const;

interface RecordLike { title?: string; fields?: Array<{ key: string; label: string; value: unknown }>; collections?: Record<string, unknown[]>; relations?: Array<{ label: string }> }
/** A record as its page shows it: its facts under their own names, its lines, and what it is connected to. */
function facts(v: RecordLike): unknown {
  return { title: v.title, facts: Object.fromEntries((v.fields ?? []).filter((f) => f.value !== null && f.value !== "").map((f) => [f.label, readable(f.value, f.key)])), ...(readable(Object.fromEntries(Object.entries(v.collections ?? {}).filter(([, l]) => l.length > 0).map(([k, l]) => [k, l.slice(0, 30)]))) as object), connectedTo: (v.relations ?? []).slice(0, 10).map((r) => r.label) };
}

/** What is on the page, as rand and plain words, or why it cannot be seen. */
export async function look(env: Env, member: Member, s: PageScope, today: string): Promise<{ ok: true; seen: unknown } | { ok: false; why: string }> {
  const asks: Look[] = s.kind === "room" ? ROOMS[s.key!]?.look(s, today) ?? [] : s.kind === "job" ? [{ id: "jobs.find", params: { id: s.id, status: "any" } }] : s.kind === "item" ? [{ id: "stock.on_hand", params: { itemId: s.id } }, { id: "stock.ledger", params: { itemId: s.id } }]
    : s.kind === "customer" ? [{ id: "records.get", params: { kind: "party", id: s.id } }, { id: "records.find", params: { party: s.id, limit: 30 } }] : s.kind === "payment" ? [{ id: "records.get", params: { kind: "movement", id: s.id } }] : s.kind === "report" ? [] : s.kind === "message" ? [{ id: "inbox.find", params: { id: s.id } }] : s.kind === "lead" || s.kind === "case" || s.kind === "asset" ? [{ id: "record.history", params: { kind: s.kind, id: s.id } }] : [{ id: "records.get", params: { kind: "document", id: s.id } }];
  const seen: unknown[] = []; let why = "there is nothing on this page that can be read here";
  for (const a of asks) {
    const r = await invokeRead(env, member, a.id, a.params ?? {});
    if (r.status === "ok") seen.push(a.id === "records.get" ? facts(r.result as RecordLike) : readable(r.result)); else if (r.status === "refused") why = r.message;
  }
  return seen.length > 0 ? { ok: true, seen: { page: pageWords(s), shows: seen.length === 1 ? seen[0] : seen } } : { ok: false, why };
}
