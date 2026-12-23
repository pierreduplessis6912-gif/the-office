// FIND (docs/decisions/finding.md): if it was recorded, it can be found. One read over every kind of record a person can open: by name, number, amount, date or the words on its lines, or simply one kind after the other, newest first, whatever its
// state. A list elsewhere may show only what still needs doing; this one never leaves out what is paid, voided, received, won, lost or cancelled, and says so on the row. It only reads, and gives nobody a row for a record they could not open.
import type { Env } from "../types";
import { allAssets } from "./assets";
import { allBills } from "./bills";
import { allCases } from "./cases";
import { findMessages } from "./inbox";
import { allJobs } from "./jobs";
import { allLeads } from "./leads";
import { documentTotals, isEffective, outstandingForDocument, outstandingForParty } from "./ledger";
import { allPapers } from "./papers";
import { allProfiles, type PartyProfile } from "./parties";
import type { EnginePermission } from "./permissions";
import { allOrders, orderSummary } from "./purchasing";
import { allQuotations, quotationSummary } from "./quotations";
import { maySeeDocument, type ViewerContext } from "./records";
import { stockReport } from "./stock";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
type Has = (p: EnginePermission) => boolean;

/** The kinds a person can ask for, and the documents behind them. A document of a kind that is not named here is still found by its words and stands among everything. */
export const FIND_KINDS = ["invoices", "bills", "expenses", "payments", "credits", "orders", "deliveries", "quotes", "jobs", "people", "items", "leads", "cases", "assets", "papers", "messages"] as const;
export type FindKind = (typeof FIND_KINDS)[number];
const DOCUMENTS: Partial<Record<FindKind, readonly string[]>> = { invoices: ["invoice"], bills: ["supplier_invoice"], expenses: ["expense"], credits: ["credit_note", "debit_note"], orders: ["purchase_order"], deliveries: ["goods_receipt"], quotes: ["quotation"] };
/** The kinds that can also be asked for as "still open". */
export const OPEN_KINDS: readonly FindKind[] = ["invoices", "bills", "orders", "quotes"];
const WORDS: Record<string, string> = { invoice: "Invoice", supplier_invoice: "Bill", expense: "Expense", credit_note: "Credit note", debit_note: "Debit note", purchase_order: "Order", goods_receipt: "Delivery", quotation: "Quotation" };
const kindWords = (kind: string): string => WORDS[kind] ?? `${kind[0].toUpperCase()}${kind.slice(1).replace(/_/g, " ")}`;

/** party: only what belongs to this customer or supplier. role: with kind people, only customers or only suppliers. */
export interface FindQuery { text: string; kind?: FindKind; party?: number; role?: "customer" | "supplier"; open: boolean; offset: number; limit: number }
export interface Found { ref: { kind: string; id: number }; title: string; who: string; date: string | null; amountMinor: number | null; status: string; openMinor: number | null; where?: string }
interface Row { rank: number; date: string; id: number; make: () => Promise<Found> }

// ---- what was typed ----
interface Token { word: string; number: number | null; onlyNumber: boolean; from: number | null; to: number | null; words: boolean; code: boolean }
/** "#8" is a number and nothing else. "345" is a number, or an amount from R345.00 to R345.99; with three digits or more it may also be part of a supplier's own number. "345.50" is that amount. Anything with a letter is looked for as words. */
export function tokensOf(text: string): Token[] {
  return text.toLowerCase().replace(/(\d)[ ,](?=\d{3}(?:\D|$))/g, "$1").split(/\s+/).filter(Boolean).slice(0, 6).map((raw) => {
    const word = raw.slice(0, 40), hash = /^#(\d{1,9})$/.exec(word), money = /^r?(\d{1,10})(?:\.(\d{1,2}))?$/.exec(word), digits = /^\d+$/.test(word);
    if (hash) return { word, number: Number(hash[1]), onlyNumber: true, from: null, to: null, words: false, code: false };
    const whole = money ? Number(money[1]) * 100 + Number((money[2] ?? "").padEnd(2, "0")) : null;
    return { word, number: digits && word.length < 10 ? Number(word) : null, onlyNumber: false, from: whole, to: whole === null ? null : money![2] === undefined ? whole + 99 : whole, words: /[a-z]/.test(word) && !money, code: word.length >= 3 };
  });
}
const inWords = (tokens: readonly Token[], hay: string, id?: number): boolean => { const h = hay.toLowerCase(); return tokens.every((t) => (t.onlyNumber ? id === t.number : h.includes(t.word))); };
const contactOf = (p: PartyProfile): string => Object.values(p.contact).filter((v) => typeof v === "string").join(" ");

// ---- documents and payments, newest first, only as many as are asked for ----
// The same arithmetic as money.ts, line by line, so that an amount can be looked for without reading every document.
const GROSS = "(SELECT SUM(CAST(ROUND(l.quantity_milli * l.unit_price_minor / 1000.0) AS INTEGER) + CAST(ROUND(CAST(ROUND(l.quantity_milli * l.unit_price_minor / 1000.0) AS INTEGER) * l.tax_bp / 10000.0) AS INTEGER)) FROM eng_document_line l WHERE l.document_id = d.id)";
const TOLD = ["supplierInvoiceNumber", "receiptRef", "reference", "deliveryNote", "category", "note", "number", "from"].map((k) => `coalesce(json_extract(e.payload_json, '$.${k}'), '')`).join(" || ' ' || ");
const TELLS = "('supplier_invoice.recorded', 'expense.recorded', 'goods.received', 'purchase_order.created', 'paper.recorded')";
const KIND_SQL = `(CASE d.kind ${Object.entries(WORDS).map(([k, w]) => `WHEN '${k}' THEN '${w.toLowerCase()} ${k.replace(/_/g, " ")}'`).join(" ")} ELSE replace(d.kind, '_', ' ') END)`;

async function documents(env: Env, q: FindQuery, tokens: Token[], people: PartyProfile[], has: Has, top: number): Promise<Row[]> {
  const there = (await many<{ kind: string }>(env, "SELECT DISTINCT kind FROM eng_document")).map((k) => k.kind), kinds = (q.kind ? DOCUMENTS[q.kind] ?? [] : there).filter((k) => there.includes(k) && maySeeDocument(k, has));
  if (kinds.length === 0) return [];
  const where = ["d.kind IN (SELECT value FROM json_each(?))"], binds: unknown[] = [JSON.stringify(kinds)];
  if (q.open) { where.push("d.id IN (SELECT value FROM json_each(?))"); binds.push(JSON.stringify(await openIds(env, q.kind!, q.party))); }
  if (q.party !== undefined) { where.push("d.party_id = ?"); binds.push(q.party); }
  for (const t of tokens) {
    const any: string[] = [], add = (sql: string, ...b: unknown[]) => { any.push(sql); binds.push(...b); };
    if (t.number !== null) add("n.number = ?", t.number);
    if (!t.onlyNumber) {
      if (t.from !== null) add(`${GROSS} BETWEEN ? AND ?`, t.from, t.to);
      if (t.words) { add(`instr(${KIND_SQL}, ?) > 0`, t.word); add("d.party_id IN (SELECT value FROM json_each(?))", JSON.stringify(people.filter((p) => `${p.name} ${contactOf(p)}`.toLowerCase().includes(t.word)).map((p) => p.id))); }
      if (t.code) { add("instr(lower(coalesce(d.reference, '')), ?) > 0", t.word); add("d.id IN (SELECT document_id FROM eng_document_line WHERE instr(lower(description), ?) > 0)", t.word); add(`d.id IN (SELECT json_extract(e.payload_json, '$.documentId') FROM eng_event e WHERE e.type IN ${TELLS} AND instr(lower(${TOLD}), ?) > 0)`, t.word); }
      if (t.word.includes("-")) add("instr(d.issued_on, ?) > 0", t.word);
    }
    where.push(any.length ? `(${any.join(" OR ")})` : "0");
  }
  const names = new Map(people.map((p) => [p.id, p.name]));
  const rows = await many<{ id: number; kind: string; number: number | null; party_id: number; issued_on: string }>(env, `SELECT d.id, d.kind, n.number, d.party_id, d.issued_on FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE ${where.join(" AND ")} ORDER BY d.issued_on DESC, d.id DESC LIMIT ?`, ...binds, top);
  return rows.map((d) => ({ rank: 9, date: d.issued_on, id: d.id, make: async () => {
    const stands = await isEffective(env, "document", d.id), gross = (await documentTotals(env, d.id)).grossMinor, owed = stands && ["invoice", "supplier_invoice"].includes(d.kind) ? await outstandingForDocument(env, d.id) : null;
    const story = !stands ? "Voided" : owed !== null ? (owed <= 0 ? "Paid" : owed < gross ? "Partly paid" : d.kind === "invoice" ? "Not paid yet" : "To pay") : d.kind === "purchase_order" ? ORDER[(await orderSummary(env, d.id))?.status ?? ""] ?? "" : d.kind === "quotation" ? QUOTE[(await quotationSummary(env, d.id))?.status ?? ""] ?? "" : "";
    return { ref: { kind: "document", id: d.id }, title: `${kindWords(d.kind)}${d.number !== null ? ` #${d.number}` : ""}`, who: names.get(d.party_id) ?? "", date: d.issued_on, amountMinor: gross, status: story, openMinor: owed !== null && owed > 0 && owed < gross ? owed : null };
  } }));
}
const ORDER: Record<string, string> = { open: "Nothing arrived yet", part_received: "Partly arrived", received: "All arrived", closed: "Closed", cancelled: "Cancelled" };
const QUOTE: Record<string, string> = { open: "Waiting for an answer", accepted: "Accepted", superseded: "Replaced by a newer one" };

async function openIds(env: Env, kind: FindKind, party?: number): Promise<number[]> {
  const f = party === undefined ? {} : { supplierId: party };
  if (kind === "bills") return (await allBills(env, { ...f, status: "outstanding" })).map((b) => b.id);
  if (kind === "orders") return (await allOrders(env, { ...f, status: "outstanding" })).map((o) => o.id);
  if (kind === "quotes") return (await allQuotations(env, party === undefined ? {} : { partyId: party })).filter((x) => x.status === "open").map((x) => x.id);
  const out: number[] = []; for (const p of await allProfiles(env)) if (party === undefined || p.id === party) for (const d of (await outstandingForParty(env, p.id)).documents) if (d.kind === "invoice" && d.outstandingMinor > 0) out.push(d.id);
  return out;
}

async function payments(env: Env, q: FindQuery, tokens: Token[], people: PartyProfile[], top: number): Promise<Row[]> {
  const where = ["1"], binds: unknown[] = [], says = "(CASE WHEN m.method = 'credit' THEN 'credit applied' WHEN m.direction = 'in' THEN 'payment received' ELSE 'payment made' END || ' ' || coalesce(m.method, ''))";
  if (q.party !== undefined) { where.push("m.party_id = ?"); binds.push(q.party); }
  for (const t of tokens) {
    const any: string[] = [], add = (sql: string, ...b: unknown[]) => { any.push(sql); binds.push(...b); };
    if (t.number !== null) add("m.id = ?", t.number);
    if (!t.onlyNumber) { if (t.from !== null) add("m.amount_minor BETWEEN ? AND ?", t.from, t.to); if (t.words) { add(`instr(${says}, ?) > 0`, t.word); add("m.party_id IN (SELECT value FROM json_each(?))", JSON.stringify(people.filter((p) => `${p.name} ${contactOf(p)}`.toLowerCase().includes(t.word)).map((p) => p.id))); } if (t.word.includes("-")) add("instr(m.occurred_on, ?) > 0", t.word); }
    where.push(any.length ? `(${any.join(" OR ")})` : "0");
  }
  const names = new Map(people.map((p) => [p.id, p.name]));
  const rows = await many<{ id: number; direction: string; party_id: number; amount_minor: number; occurred_on: string; method: string | null }>(env, `SELECT m.id, m.direction, m.party_id, m.amount_minor, m.occurred_on, m.method FROM eng_money_movement m WHERE ${where.join(" AND ")} ORDER BY m.occurred_on DESC, m.id DESC LIMIT ?`, ...binds, top);
  return rows.map((m) => ({ rank: 9, date: m.occurred_on, id: m.id, make: async () => ({ ref: { kind: "movement", id: m.id }, title: `${m.method === "credit" ? "Credit applied" : m.direction === "in" ? "Payment received" : "Payment made"} #${m.id}`, who: names.get(m.party_id) ?? "", date: m.occurred_on, amountMinor: m.amount_minor, status: (await isEffective(env, "movement", m.id)) ? "" : "Reversed", openMinor: null }) }));
}

// ---- everything else: small enough to be read whole ----
const still = (rank: number, date: string | null, found: Found): Row => ({ rank, date: date ?? "", id: found.ref.id, make: async () => found });
/** where: the address, given only when there is one, so that somebody looked for by a place can be told apart. */
const row = (kind: string, id: number, title: string, who: string, date: string | null, status: string, where?: string | null): Found => ({ ref: { kind, id }, title, who, date, amountMinor: null, status, openMinor: null, ...(where ? { where } : {}) });

/** Everything that fits, newest first (a person, an item or a job by that name before their papers), one page at a time. */
export async function find(env: Env, q: FindQuery, viewer: ViewerContext, today: string): Promise<{ records: Found[]; more: boolean; openMinor: number | null }> {
  const has: Has = (p) => viewer.perms.has(p), of = (party: number | null) => q.party === undefined || party === q.party;
  const tokens = tokensOf(q.text), people = await allProfiles(env), top = q.offset + q.limit + 1, rows: Row[] = [];
  // without words and without a kind this is "the latest": only what has a date of its own
  const want = (k: FindKind) => (q.kind ? q.kind === k : tokens.length > 0 || q.party !== undefined);
  rows.push(...(!q.kind || DOCUMENTS[q.kind] ? await documents(env, q, tokens, people, has, top) : []));
  if ((!q.kind || q.kind === "payments") && has("receivables.read")) rows.push(...await payments(env, q, tokens, people, top));
  if (want("people") && q.party === undefined && has("receivables.read")) for (const p of people) if ((!q.role || p.roles.includes(q.role)) && inWords(tokens, `${p.name} ${p.roles.join(" ")} ${contactOf(p)}`)) rows.push(still(0, null, row("party", p.id, p.name, "", null, p.roles.map((r) => `${r[0].toUpperCase()}${r.slice(1)}`).join(", "), p.contact.address)));
  if (want("items") && q.party === undefined && has("stock.read")) for (const i of await stockReport(env)) if (inWords(tokens, `${i.name} ${i.sku}`)) rows.push(still(1, null, row("item", i.itemId, i.name, i.sku, null, i.active ? "" : "Not used any more")));
  if (has("job.read")) {
    if (want("jobs")) for (const j of await allJobs(env, { status: "any" }, today)) if (of(j.partyId) && inWords(tokens, `job ${j.description} ${j.partyName} ${j.siteAddress ?? ""} ${j.reference ?? ""}`)) rows.push(still(2, j.scheduledOn, row("job", j.id, j.description, j.partyName, j.scheduledOn, j.status === "open" ? "Open" : j.status === "done" ? "Done" : "Cancelled", j.siteAddress)));
    if (want("leads")) for (const l of (await allLeads(env, { status: "any", all: true })).leads) if (of(l.partyId) && inWords(tokens, `lead ${l.name} ${l.phone ?? ""} ${l.email ?? ""} ${l.description ?? ""}`)) rows.push(still(3, l.createdAt.slice(0, 10), row("lead", l.id, l.name, l.description ?? "", l.createdAt.slice(0, 10), l.status === "open" ? "Open lead" : l.status === "won" ? "Lead won" : "Lead lost")));
    if (want("cases")) for (const c of (await allCases(env, { status: "any", all: true }, today)).cases) if (of(c.partyId) && inWords(tokens, `service case ${c.description} ${c.partyName} ${c.siteAddress ?? ""}`)) rows.push(still(3, c.openedAt.slice(0, 10), row("case", c.id, c.description, c.partyName, c.openedAt.slice(0, 10), c.status === "open" ? "Open service case" : "Resolved service case", c.siteAddress)));
    if (want("assets") && q.party === undefined) for (const a of (await allAssets(env, { status: "any", all: true }, today)).assets) if (inWords(tokens, `${a.kind} ${a.name} ${a.identifier ?? ""}`)) rows.push(still(3, null, row("asset", a.id, a.name, a.identifier ?? "", null, a.status === "active" ? "In use" : "Retired")));
  }
  if (want("messages")) for (const m of (await findMessages(env, viewer, { all: true, ...(q.party !== undefined ? { partyId: q.party } : {}) })).messages) {
    const who = m.fromName ?? m.fromAddress ?? "", said = (m.subject ?? m.body).replace(/\s+/g, " ").trim(), waits = m.direction === "in" && (!m.match || m.match.partyId === null);
    if (inWords(tokens, `message ${m.channel} ${who} ${m.fromAddress ?? ""} ${m.subject ?? ""} ${m.body}`)) rows.push(still(9, m.receivedAt.slice(0, 10), row("message", m.id, said.length > 80 ? `${said.slice(0, 79)}…` : said, who, m.receivedAt.slice(0, 10), waits ? "Message, nobody matched yet" : "Message")));
  }
  // a paper that became a record is found as that record; asked for by kind, every paper is listed
  if (q.party === undefined && (!q.kind || q.kind === "papers")) for (const p of await allPapers(env, has, MOST)) if ((q.kind === "papers" || p.documentId === null) && (tokens.length === 0 || inWords(tokens, `paper ${p.title} ${p.number} ${p.note} ${p.date}`))) rows.push(still(9, p.date || p.at.slice(0, 10), row("paper", p.id, p.whatWords, [p.from, p.number].filter(Boolean).join(", "), p.date || p.at.slice(0, 10), p.orderId !== null ? "Kept with an order" : p.jobId !== null ? "Kept with a job" : p.documentId !== null ? "Recorded" : "Kept")));
  rows.sort((a, b) => a.rank - b.rank || b.date.localeCompare(a.date) || b.id - a.id);
  const records: Found[] = []; for (const r of rows.slice(q.offset, q.offset + q.limit)) records.push(await r.make());
  let openMinor: number | null = null;
  if (q.offset === 0 && tokens.length === 0 && (q.kind === "bills" || q.kind === "invoices") && maySeeDocument(DOCUMENTS[q.kind]![0], has)) { openMinor = 0; for (const id of await openIds(env, q.kind, q.party)) openMinor += await outstandingForDocument(env, id); }
  return { records, more: rows.length > q.offset + q.limit, openMinor };
}
const MOST = 100_000;
