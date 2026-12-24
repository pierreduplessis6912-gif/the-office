// OPENING A PAGE BY SAYING SO (docs/decisions/orb-everywhere.md, section 5). Pierre on his phone: "can we open the full debtors page". The engine says WHICH page is meant (a list or a room by its short key, one customer or supplier, one paper by its number); the app opens it. Nothing is
// recorded, and what the page shows is still decided by the page's own reads.
import type { Env } from "../types";
import { businessToday, type ReadCapability } from "./capabilities";
import { EngineError } from "./errors";
import { find } from "./finder";
import { partyProfile } from "./parties";

/** Every page that can be asked for, by the key the app knows it by (app: live_home.dart pageDoor), and what it is called. tools/engine-page.test.js holds the two together. */
export const OPENS: Record<string, string> = {
  debtors: "Who owes you", creditors: "Who you owe", people: "People", customers: "Customers", suppliers: "Suppliers", leads: "Leads", cases: "Service cases", quotes: "Quotes", jobs: "Jobs", off: "Who is off", assets: "Vehicles and tools",
  invoices: "Invoices", bills: "Bills", expenses: "Expenses", payments: "Payments", credits: "Credit and debit notes", the_bank: "The bank", the_books: "The books", insights: "Insights", items: "Stock", orders: "Orders", deliveries: "Deliveries",
  inbox: "Inbox", papers: "Papers", calendar: "The calendar", to_do: "Your to-do list", approve: "What waits for you", attention: "What needs attention", settings: "Settings", find: "Find",
};
/** The papers with a number of their own, by what people call them, and where they are looked for. */
export const PAPERS = { invoice: "invoices", quote: "quotes", order: "orders", bill: "bills", expense: "expenses", credit_note: "credits" } as const;
type Paper = keyof typeof PAPERS;
type Ask = { page: string } | { partyId: number } | { paper: Paper; number: number };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;

export const pageOpen: ReadCapability<Ask> = {
  id: "page.open", label: "Opening a page", permissions: [],
  validate(p) {
    const no = (reason: string) => ({ ok: false as const, reason });
    if (!isObj(p)) return no("the request must be an object");
    const keys = Object.keys(p).sort().join();
    if (keys === "page") return typeof p.page === "string" && Object.hasOwn(OPENS, p.page) ? { ok: true, value: { page: p.page } } : no("there is no such page");
    if (keys === "partyId") return whole(p.partyId) ? { ok: true, value: { partyId: p.partyId } } : no("partyId must be a record number");
    if (keys === "number,paper") return whole(p.number) && typeof p.paper === "string" && Object.hasOwn(PAPERS, p.paper) ? { ok: true, value: { paper: p.paper as Paper, number: p.number } } : no("give a paper and its number");
    return no("give a page, a partyId, or a paper and its number");
  },
  async run(env: Env, viewer, v) {
    const opened = (title: string, more: object) => ({ measure: "open_page", title, ...more, message: `Opening ${title}.`, derivedBy: "page-open.pageOpen" });
    if ("page" in v) return opened(OPENS[v.page], { room: v.page });
    if ("partyId" in v) {
      const who = viewer.perms.has("party.read") ? await partyProfile(env, v.partyId) : null; if (!who) throw new EngineError("not_found", "There is no such customer or supplier.");
      return opened(who.name, { ref: { kind: "party", id: who.id } });
    }
    const hit = (await find(env, { text: `#${v.number}`, kind: PAPERS[v.paper], limit: 50, offset: 0, open: false }, viewer, businessToday())).records.find((x) => new RegExp(`#${v.number}$`).test(x.title));
    if (!hit) throw new EngineError("not_found", `There is no ${v.paper.replace("_", " ")} number ${v.number}.`);
    return opened(hit.title, { ref: hit.ref });
  },
};
