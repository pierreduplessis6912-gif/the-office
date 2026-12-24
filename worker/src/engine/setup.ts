// WHAT IS LEFT TO SET UP (docs/decisions/engine-onboarding.md, O3): the setup items, worked out from the business's own records and nothing else. An item is DONE because the records say so (a customer exists, the business has a name and an address), never because a box was ticked, so
// it cannot be done by mistake or stay undone after the work was done. One item is offered at a time (`next`), in a fixed order, and none is ever required: a business with every item undone still works. Skipping is a display matter on the person's device, not a record.
// Nothing is written here and no model words anything: each item carries the plain request the orb takes (`ask`), and an example of how to say it.
import type { Env } from "../types";
import { businessProfile } from "./business";
import { cardStatus } from "./card";
import { openingPosted } from "./journal";

const count = async (env: Env, sql: string): Promise<number> => ((await env.OFFICE_DB.prepare(sql).first<{ n: number }>())?.n ?? 0);

export interface SetupItem { id: "profile" | "card" | "customers" | "suppliers" | "products" | "bank" | "opening"; title: string; ask: string; example: string; done: boolean; evidence: string }
export interface SetupStatus { items: SetupItem[]; next: SetupItem | null; remaining: number; allDone: boolean; firstRun: boolean; measure: string; notes: string[] }

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export async function setupStatus(env: Env): Promise<SetupStatus> {
  const p = await businessProfile(env);
  const name = p.legalName ?? p.tradingName;
  const customers = await count(env, "SELECT COUNT(*) AS n FROM eng_party_role WHERE role = 'customer'");
  const suppliers = await count(env, "SELECT COUNT(*) AS n FROM eng_party_role WHERE role = 'supplier'");
  const products = await count(env, "SELECT COUNT(*) AS n FROM eng_item");
  const banks = await count(env, "SELECT COUNT(*) AS n FROM eng_bank_account") + await count(env, "SELECT COUNT(*) AS n FROM eng_bank_statement");
  const items: SetupItem[] = [
    { id: "profile", title: "Your business details", ask: "Tell me your business name and address, and your VAT number if you have one.", example: "My business is Zulu Interiors, 12 Main Road, Empangeni, VAT number 4123456789", done: !!name && !!p.address, evidence: name && p.address ? `${name}, ${p.address}` : name ? `${name}; no address yet` : "no name or address recorded yet" },
    { id: "customers", title: "Your first customers", ask: "Tell me a customer you work for, and I will add them for your approval.", example: "Add Naidoo Interiors as a customer", done: customers > 0, evidence: plural(customers, "customer", "customers") + " on record" },
    { id: "suppliers", title: "Your suppliers", ask: "Tell me a supplier you buy from.", example: "Add Tile Co as a supplier", done: suppliers > 0, evidence: plural(suppliers, "supplier", "suppliers") + " on record" },
    { id: "products", title: "What you sell or stock", ask: "Tell me a product or material you use.", example: "Add pine board, sold by the metre", done: products > 0, evidence: plural(products, "product", "products") + " on record" },
    { id: "bank", title: "Your bank account", ask: "Tell me what you call your bank account.", example: "Add a bank account called FNB Business", done: banks > 0, evidence: banks > 0 ? "a bank account or statement is on record" : "no bank account or statement on record" },
  ];
  // the business card is offered as soon as there is a name to put on it: the first thing a new business can use the same day (docs/decisions/business-card.md)
  if (name) { const c = await cardStatus(env); items.splice(1, 0, { id: "card", title: "Your business card", ask: "Make a card with your name, logo and numbers, to send on WhatsApp instead of a paper one.", example: "Put on my business card that we work in Zululand and the North Coast", done: c.live, evidence: c.live ? "your card can be sent" : c.blocked ? "not made yet" : "not switched on yet" }); }
  // opening balances come after the bank account exists (so a new business still starts with five items)
  if (banks > 0) { const opened = await openingPosted(env); items.push({ id: "opening", title: "What you start with", ask: "Tell me the money in the bank and any cash on hand when your books start. Money customers owe you is entered as their unpaid invoices instead.", example: "We start with R42,000 in the bank and R1,500 cash", done: opened, evidence: opened ? "opening balances are on record" : "no opening balances on record" }); }
  const left = items.filter((i) => !i.done);
  // a business is on its FIRST RUN until it has a name or any record at all: the welcome is for that moment only, and it ends by itself the first time anything is on record
  const documents = await count(env, "SELECT COUNT(*) AS n FROM eng_document");
  const firstRun = !name && customers + suppliers + products + banks + documents === 0;
  return { measure: "setup_status", items, next: left[0] ?? null, remaining: left.length, allDone: left.length === 0, firstRun, notes: [] };
}
