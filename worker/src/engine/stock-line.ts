// THE LINE MATERIAL MOVES ALONG (docs/decisions/stock-line.md): to order, on the way, here, on the job. One read over what is already recorded (quotes, orders, deliveries, what is kept and what was taken); nothing about where a thing stands is stored. It answers two questions: what needs doing now, and where is everything.
//  - To order: what an accepted quote still needs once the deposit is in, and what the shelf runs short of. A quote whose deposit is not in is only offered (Pierre, 2026-12-28: he orders "once the money reflects", but "sometimes" without).
//  - On the way: every order that still waits for goods. Here: kept for a job. On the job: taken, and not come back.
//  - From its first day a job is taken to have its material (job-ready.ts); what it still lacks is said before that day; what came back is asked once, when the work is done.
import type { Env } from "../types";
import { todayHere, lastDay, nextDay } from "./job-days";
import { allJobs, jobOrThrow, type JobView } from "./jobs";
import { forSnag, snagsNow } from "./snag-needs";
import { partyProfile } from "./parties";
import { allOrders, orderProgress } from "./purchasing";
import { forQuotation, inStockUnit, offersFor, planMaterial, type MaterialRow } from "./quote-order";
import { assumedFor, boxOf, hasStarted, shortJobs, type ShortJob, type ShortLine } from "./job-ready";
import { forInvoice, owedSales, type Owed } from "./sale-stock";
import { sharesOf } from "./shares";
import { allReservations, itemProfile, reorderSuggestions, stockForJob, type ItemProfile } from "./stock";
import { wonWaiting } from "./won";

export type Stage = "order" | "way" | "here" | "out";
const BACK_DAYS = 14, SEND_DAYS = 3, FORGOTTEN_DAYS = 30;
const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
/** [pack]: what one box or roll holds, when it is only sold whole, so that 50.4 m² can be said as 21 boxes. */
export interface LineItem { itemId: number; name: string; unit: string; quantityMilli: number; pack: { name: string; holdsMilli: number } | null }
export interface JobLine extends LineItem { stage: Stage; orderId?: number; /** Taken to be on the job since its first day; the books follow when it is marked done. */ assumed?: true }
export interface JobMaterial { /** What a snag on that job needs, apart from the job's own. */ snagId?: number; jobId: number | null; quotationId: number | null; /** A straight invoice that still owes something. */ invoiceId?: number; customer: string; what: string; from: string | null; to: string | null; done: boolean; lines: JobLine[]; /** What it says in one word: where its material stands. */ stands: "order" | "way" | "here" | "out" }
export interface WayOrder { orderId: number; number: number | null; supplier: string; orderedOn: string; expectedOn: string | null; sent: boolean; due: "late" | "today" | "later" | "unknown"; lines: Array<LineItem & { forWho: string | null; quotationId: number | null; invoiceId?: number; snagId?: number }>; forWho: string[]; shelf: boolean }
export interface ShelfNeed extends LineItem { leftMilli: number; levelMilli: number; supplierId: number | null; supplier: string | null; asks: "who" | "price" | null; netMinor: number | null; buyMilli: number | null; buyUnit: string | null; from: Array<{ supplierId: number; supplier: string; netMinor: number }> }
/** What a straight invoice owes and nobody has ordered. */
export interface SaleNeed extends LineItem { invoiceId: number; number: number | null; customer: string }
/** What a snag needs and nobody has ordered (snag-needs.ts). */
export interface SnagOrder extends LineItem { snagId: number; jobId: number; customer: string }
/** What is to be got from a shop close by, or is on its way, for a snag; [key] says which need it is. */
export type SnagShort = Omit<ShortJob, "quotationId" | "lines"> & { quotationId: null; snagId: number; lines: Array<ShortLine & { key: string }> };
export interface QuoteNeed { quotationId: number; number: number; customer: string; paid: boolean; rows: MaterialRow[] }
export type Task = { kind: "hand"; invoiceId: number; number: number | null; customer: string; names: string[]; all: boolean } | { kind: "send"; orderId: number; number: number | null; supplier: string } | { kind: "arrived"; orderId: number; number: number | null; supplier: string; due: WayOrder["due"]; expectedOn: string | null; forWho: string[]; shelf: boolean } | { kind: "short"; jobId: number; customer: string; what: string; from: string | null; things: number; local: number; names: string[] } | { kind: "order"; things: number; forWho: string[]; shelf: boolean } | { kind: "back"; jobId: number; customer: string; what: string };
export interface StockLine { counts: Record<Stage, number>; toOrder: { quotes: QuoteNeed[]; maybe: QuoteNeed[]; sales: SaleNeed[]; snags: SnagOrder[]; shelf: ShelfNeed[] }; way: WayOrder[]; jobs: JobMaterial[]; /** Jobs that start soon, or have, and what is not here for them. */ short: Array<ShortJob | SnagShort>; tasks: Task[] }

async function line(env: Env, itemId: number, quantityMilli: number): Promise<LineItem | null> { const i = await itemProfile(env, itemId); return i && quantityMilli > 0 ? { itemId, name: i.name, unit: i.unit, quantityMilli, pack: boxOf(i) } : null; }
const summed = (rows: ReadonlyArray<{ itemId: number; quantityMilli: number }>): Map<number, number> => { const m = new Map<number, number>(); for (const r of rows) m.set(r.itemId, (m.get(r.itemId) ?? 0) + r.quantityMilli); return m; };

export async function stockLine(env: Env, today = todayHere()): Promise<StockLine> {
  // to order: accepted quotes, then the shelf
  const quotes: QuoteNeed[] = [], maybe: QuoteNeed[] = [];
  for (const w of await wonWaiting(env, today)) {
    if (w.what === "said_yes" || w.what === "balance" || w.what === "finish") continue; if (w.what !== "material" && w.paid) continue;   // paid, and passed by when the job was planned
    const m = await planMaterial(env, { quotationId: w.id }); if (m.made.length || !m.rows.some((r) => r.toBuyMilli > 0 && !r.local)) continue;
    (w.what === "material" ? quotes : maybe).push({ quotationId: w.id, number: w.number, customer: w.customer, paid: w.paid, rows: m.rows.filter((r) => !r.local && (r.toBuyMilli > 0 || r.keepMilli > 0)) });
  }
  const shelf: ShelfNeed[] = [];
  for (const s of await reorderSuggestions(env)) {
    const i = (await itemProfile(env, s.itemId))!, o = await offersFor(env, i, s.suggestedQtyMilli, undefined);
    shelf.push({ itemId: i.id, name: i.name, unit: i.unit, quantityMilli: s.suggestedQtyMilli, pack: boxOf(i), leftMilli: s.availableMilli, levelMilli: s.reorderLevelMilli, supplierId: o.buy?.supplierId ?? null, supplier: o.buy?.supplier ?? null, asks: o.asks, netMinor: o.buy?.netMinor ?? null, buyMilli: o.buy?.quantityMilli ?? null, buyUnit: o.buy?.unit ?? null, from: o.choice });
  }
  // on the way: every order that still waits
  const way: WayOrder[] = [], customers = new Map<number, string>(), who = async (id: number): Promise<string> => { if (!customers.has(id)) customers.set(id, (await many<{ name: string }>(env, "SELECT p.name FROM eng_document d JOIN eng_party p ON p.id = d.party_id WHERE d.id = ?", id))[0]?.name ?? "a customer"); return customers.get(id)!; };
  for (const o of await allOrders(env, { status: "outstanding" })) {
    const lines: WayOrder["lines"] = [];
    for (const l of await orderProgress(env, o.id)) {
      if (l.remainingMilli <= 0) continue; const q = await forQuotation(env, o.id, l.lineNo), sale = q === null ? await forInvoice(env, o.id, l.lineNo) : null, snag = q === null && sale === null ? await forSnag(env, o.id, l.lineNo) : null, i = l.itemId === null ? null : await itemProfile(env, l.itemId), forWho = q !== null ? await who(q) : sale !== null ? await who(sale) : snag !== null ? (await partyProfile(env, (await jobOrThrow(env, snag.jobId)).partyId))?.name ?? "a customer" : null, own = sale !== null ? { invoiceId: sale } : snag !== null ? { snagId: snag.snagId } : {};
      lines.push(i ? { itemId: i.id, name: i.name, unit: i.unit, quantityMilli: inStockUnit(i, l.unit, l.remainingMilli), pack: boxOf(i), forWho, quotationId: q, ...own } : { itemId: 0, name: l.description, unit: l.unit ?? "", quantityMilli: l.remainingMilli, pack: null, forWho, quotationId: q, ...own });
    }
    if (!lines.length) continue; const due = o.expectedOn === null ? "unknown" : o.expectedOn < today ? "late" : o.expectedOn === today ? "today" : "later";
    way.push({ orderId: o.id, number: o.number, supplier: (await partyProfile(env, o.supplierId))?.name ?? "A supplier", orderedOn: o.orderedOn, expectedOn: o.expectedOn, sent: (await sharesOf(env, o.id)).length > 0 || lines.length < (await orderProgress(env, o.id)).length, due, lines, forWho: [...new Set(lines.flatMap((l) => (l.forWho ? [l.forWho] : [])))], shelf: lines.some((l) => l.forWho === null) });
  }
  way.sort((a, b) => (a.expectedOn ?? "9999").localeCompare(b.expectedOn ?? "9999") || b.orderId - a.orderId);
  // the jobs, each with its own line
  const short = await shortJobs(env, today);
  const forgotten = nextDay(today, -FORGOTTEN_DAYS);
  const jobs: JobMaterial[] = [], doneLately = new Set((await many<{ id: number }>(env, "SELECT json_extract(payload_json, '$.jobId') AS id FROM eng_event WHERE type = 'job.completed' AND substr(occurred_at, 1, 10) >= ?", nextDay(today, -BACK_DAYS))).map((r) => r.id)), answered = new Set((await many<{ id: number }>(env, "SELECT json_extract(payload_json, '$.jobId') AS id FROM eng_event WHERE type = 'stock.job_answered'")).map((r) => r.id));
  const quoteOf = new Map((await many<{ job_id: number; id: number }>(env, "SELECT l.job_id, l.document_id AS id FROM eng_job_link l JOIN eng_document d ON d.id = l.document_id WHERE d.kind = 'quotation' ORDER BY l.id")).map((r) => [r.job_id, r.id])), named = new Set(quotes.map((q) => q.quotationId));
  const stagesOf = async (j: JobView | null, quotationId: number | null, done: boolean): Promise<JobLine[]> => {
    const out: JobLine[] = [], put = async (stage: Stage, rows: Map<number, number>, orderId?: number) => { for (const [itemId, n] of rows) { const l = await line(env, itemId, n); if (l) out.push({ ...l, stage, ...(orderId !== undefined ? { orderId } : {}) }); } };
    if (!done && quotationId !== null) {
      const need = quotes.find((q) => q.quotationId === quotationId); if (need) await put("order", new Map(need.rows.map((r) => [r.itemId, r.toBuyMilli]))); else await put("order", summed((short.find((s) => s.jobId === j?.id)?.lines ?? []).filter((s) => s.why === "order")));
      for (const o of way) await put("way", summed(o.lines.filter((l) => l.itemId !== 0 && l.quotationId === quotationId)), o.orderId);
    }
    if (j) {
      const s = await stockForJob(env, j.id, null), held = summed(s.held.map((h) => ({ itemId: h.itemId, quantityMilli: h.remainingMilli })));
      if (!done && hasStarted(j, today) && lastDay(j)! >= forgotten) for (const a of await assumedFor(env, j.id)) { held.delete(a.itemId); const l = await line(env, a.itemId, a.quantityMilli); if (l) out.push({ ...l, stage: "out", assumed: true }); }
      if (!done) await put("here", held); await put("out", summed(s.issued));
    }
    else if (quotationId !== null) await put("here", summed((await allReservations(env, { status: "outstanding" })).filter((r) => r.forDocumentId === quotationId).map((r) => ({ itemId: r.itemId, quantityMilli: r.remainingMilli }))));
    return out;
  };
  const stands = (l: readonly JobLine[]): JobMaterial["stands"] => (l.some((x) => x.stage === "order") ? "order" : l.some((x) => x.stage === "way") ? "way" : l.some((x) => x.stage === "here") ? "here" : "out");
  const open = await allJobs(env, { status: "open" }, today), finished = doneLately.size ? (await allJobs(env, { status: "any" }, today)).filter((j) => doneLately.has(j.id) && j.status !== "cancelled" && !open.some((o) => o.id === j.id)) : [], seen = new Set<number>();
  for (const j of [...open, ...finished]) {
    const done = j.markedDone === true, q = quoteOf.get(j.id) ?? null; if (q !== null) seen.add(q); const lines = await stagesOf(j, q, done); if (!lines.length || (done && answered.has(j.id))) continue;
    const last = lastDay(j); if (!done && last !== null && stands(lines) !== "order" && stands(lines) !== "way" && last < forgotten) continue;   // long over, and never marked done: its page still says what it took
    jobs.push({ jobId: j.id, quotationId: q, customer: j.partyName, what: j.description, from: j.scheduledOn, to: lastDay(j), done, lines, stands: stands(lines) });
  }
  const kept = new Set((await allReservations(env, { status: "outstanding" })).filter((r) => r.forJobId === null && r.forDocumentId !== null).map((r) => r.forDocumentId!));
  for (const id of new Set([...named, ...kept, ...way.flatMap((o) => o.lines.flatMap((l) => (l.quotationId === null ? [] : [l.quotationId])))])) {
    if (seen.has(id)) continue; const lines = await stagesOf(null, id, false); if (!lines.length) continue; const p = await who(id);
    jobs.push({ jobId: null, quotationId: id, customer: p, what: "No job planned yet", from: null, to: null, done: false, lines, stands: stands(lines) });
  }
  // straight invoices that still owe something, along the same line
  const owed: Owed[] = await owedSales(env), sales: SaleNeed[] = [];
  for (const o of owed) {
    const lines: JobLine[] = [], put = (l: Owed["lines"][number], stage: Stage, n: number, orderId?: number) => { if (n > 0) lines.push({ itemId: l.itemId, name: l.name, unit: l.unit, quantityMilli: n, pack: l.pack, stage, ...(orderId !== undefined ? { orderId } : {}) }); };
    for (const l of o.lines) { put(l, "order", l.toBuyMilli); for (const c of l.coming) put(l, "way", c.quantityMilli, c.orderId); put(l, "here", l.hereMilli); if (l.toBuyMilli > 0) sales.push({ itemId: l.itemId, name: l.name, unit: l.unit, quantityMilli: l.toBuyMilli, pack: l.pack, invoiceId: o.invoiceId, number: o.number, customer: o.customer }); }
    jobs.push({ jobId: null, quotationId: null, invoiceId: o.invoiceId, customer: o.customer, what: `Invoice #${o.number ?? o.invoiceId}`, from: null, to: null, done: false, lines, stands: stands(lines) });
  }
  // what the open snags need, each along the same line, apart from the job it is on
  const snags: SnagOrder[] = [], local: SnagShort[] = [];
  for (const x of await snagsNow(env, today)) {
    const lines: JobLine[] = [], fetch: SnagShort["lines"] = [];
    for (const n of x.needs) {
      const base = { itemId: n.itemId ?? 0, name: n.name, unit: n.unit, pack: n.pack }, put = (stage: Stage, milli: number, orderId: number | null = null) => { if (milli > 0) lines.push({ ...base, quantityMilli: milli, stage, ...(orderId !== null ? { orderId } : {}) }); };
      put("here", n.hereMilli); put("way", n.wayMilli, n.orderId); put("order", n.toBuyMilli);
      if (n.stands === "local") fetch.push({ ...base, key: n.key, quantityMilli: n.toBuyMilli, why: "order", supplier: null, orderId: null, number: null, expectedOn: null, local: true, chosen: true }); else if (n.toBuyMilli > 0 && n.itemId !== null) snags.push({ ...base, quantityMilli: n.toBuyMilli, snagId: x.snagId, jobId: x.jobId, customer: x.customer });
    }
    if (lines.length) jobs.push({ snagId: x.snagId, jobId: x.jobId, quotationId: null, customer: x.customer, what: `Snag: ${x.note}`, from: x.fixOn, to: x.fixOn, done: false, lines, stands: stands(lines) });
    if (fetch.length) local.push({ snagId: x.snagId, jobId: x.jobId, quotationId: null, customer: x.customer, what: x.note, from: x.fixOn, started: false, soon: true, lines: fetch });
  }
  const missing = [...short, ...local];
  jobs.sort((a, b) => Number(a.done) - Number(b.done) || (a.from ?? "9999").localeCompare(b.from ?? "9999") || (a.jobId ?? 0) - (b.jobId ?? 0));
  // what needs doing, the most pressing first
  const tasks: Task[] = [];
  const arrives = (due: boolean): Task[] => way.filter((o) => (o.due === "late" || o.due === "today") === due && (o.sent || o.orderedOn < nextDay(today, -SEND_DAYS)) && o.due !== "later").slice(0, due ? 20 : 3).map((o) => ({ kind: "arrived", orderId: o.orderId, number: o.number, supplier: o.supplier, due: o.due, expectedOn: o.expectedOn, forWho: o.forWho, shelf: o.shelf }));
  tasks.push(...missing.filter((j) => j.lines.length).map((j): Task => ({ kind: "short", jobId: j.jobId, customer: j.customer, what: j.what, from: j.from, things: j.lines.length, local: j.lines.filter((l) => l.local).length, names: [...new Set(j.lines.map((l) => l.name))] })));
  for (const o of way) if (!o.sent && o.orderedOn >= nextDay(today, -SEND_DAYS)) tasks.push({ kind: "send", orderId: o.orderId, number: o.number, supplier: o.supplier });
  tasks.push(...arrives(true));
  for (const o of owed) if (o.lines.some((l) => l.hereMilli > 0)) tasks.push({ kind: "hand", invoiceId: o.invoiceId, number: o.number, customer: o.customer, names: [...new Set(o.lines.filter((l) => l.hereMilli > 0).map((l) => l.name))], all: o.lines.every((l) => l.hereMilli >= l.owedMilli) });
  const things = quotes.reduce((t, q) => t + q.rows.filter((r) => r.toBuyMilli > 0).length, 0) + sales.length + snags.length + shelf.length;
  if (things) tasks.push({ kind: "order", things, forWho: [...new Set([...quotes, ...sales, ...snags].map((q) => q.customer))], shelf: shelf.length > 0 });
  tasks.push(...jobs.filter((j) => j.done && j.jobId !== null).map((j): Task => ({ kind: "back", jobId: j.jobId!, customer: j.customer, what: j.what })), ...arrives(false));
  const at = (s: Stage): number => jobs.reduce((t, j) => t + j.lines.filter((l) => l.stage === s).length, 0);
  return { counts: { order: things, way: way.reduce((t, o) => t + o.lines.length, 0), here: at("here"), out: at("out") }, toOrder: { quotes, maybe, sales, snags, shelf }, way, jobs, short: missing, tasks };
}
const dayWords = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
/** One sentence on it, for the orb; [stage] or [who] narrows it. */
export function lineSays(l: StockLine, f: { stage?: Stage | "short"; customer?: string; jobId?: number }, today = todayHere()): string {
  const boxes = (x: LineItem): string => { const u = x.unit === "m2" ? "m²" : x.unit, n = x.pack ? x.quantityMilli / x.pack.holdsMilli : 0, p = x.pack?.name.toLowerCase() ?? ""; return x.pack && x.pack.holdsMilli !== 1000 && Math.abs(n - Math.round(n)) < 0.001 ? `${Math.round(n)} ${Math.round(n) === 1 ? p : /(s|x|ch|sh)$/.test(p) ? `${p}es` : `${p}s`} of ${x.name}` : u === "each" ? `${x.quantityMilli / 1000} ${x.name}` : `${x.quantityMilli / 1000} ${u} of ${x.name}`; };
  const and = (a: string[], most = 4): string => { const s = a.slice(0, most), more = a.length - s.length; if (more > 0) s.push(`${more} more`); return s.length < 2 ? s.join("") : `${s.slice(0, -1).join(", ")} and ${s[s.length - 1]}`; };
  if (f.stage === "short") {
    const mine = l.short.filter((j) => (f.jobId === undefined || j.jobId === f.jobId) && (f.customer === undefined || j.customer === f.customer)); if (!mine.length) return f.customer !== undefined ? `Everything for ${f.customer} is here, or the job is not planned for the next few days.` : "Nothing is missing for the jobs of the next few days.";
    return mine.slice(0, 4).map((j) => { const near = j.lines.filter((x) => x.local).map(boxes), wait = j.lines.filter((x) => !x.local).map((x) => `${boxes(x)}${x.why === "order" ? ", not ordered yet" : x.supplier ? ` from ${x.supplier}` : ""}`); return `${j.customer}${j.started ? ", under way" : j.from === nextDay(today) ? ", tomorrow" : j.from === null ? ", no day yet" : `, ${j.soon ? dayWords(j.from) : `on ${j.from}`}`}: ${[near.length ? `get ${and(near)} locally` : "", wait.length ? `still to come, ${and(wait)}` : ""].filter(Boolean).join("; ")}.`; }).join(" ") + (mine.length > 4 ? ` And ${mine.length - 4} more jobs.` : "");
  }
  if (f.jobId !== undefined || f.customer !== undefined) {
    const mine = l.jobs.filter((j) => (f.jobId !== undefined ? j.jobId === f.jobId : j.customer === f.customer)), who = f.customer ?? mine[0]?.customer ?? "that job", of = (s: Stage) => mine.flatMap((j) => j.lines.filter((x) => x.stage === s)).map(boxes);
    if (!mine.length) return `There is no material ordered, kept or taken for ${who}.`;
    const parts = ([["order", "still to order"], ["way", "on the way"], ["here", "here"], ["out", "on the job"]] as const).filter(([s]) => of(s).length && (f.stage === undefined || f.stage === s)).map(([s, w]) => `${w}: ${and(of(s))}`); return parts.length ? `For ${who}, ${parts.join("; ")}.` : `Nothing for ${who} is ${{ order: "left to order", way: "on the way", here: "here", out: "on the job" }[f.stage!]}.`;
  }
  if (f.stage === "order") { const q = l.toOrder.quotes.flatMap((x) => x.rows.filter((r) => r.toBuyMilli > 0).map((r) => `${r.name} for ${x.customer}`)), s = [...l.toOrder.sales.map((x) => `${x.name} for ${x.customer}`), ...l.toOrder.snags.map((x) => `${x.name} for the snag at ${x.customer}`), ...l.toOrder.shelf.map((x) => `${x.name} for the shelf`)]; return q.length + s.length ? `${q.length + s.length === 1 ? "One thing" : `${q.length + s.length} things`} to order: ${and([...q, ...s])}.` : "There is nothing to order."; }
  if (f.stage === "way") return l.way.length ? `${l.way.length === 1 ? "One order is" : `${l.way.length} orders are`} on the way: ${and(l.way.map((o) => `${o.supplier}${o.number === null ? "" : `, order ${o.number}`}${o.due === "late" ? ", late" : o.due === "today" ? ", today" : ""}`))}.` : "Nothing is on the way.";
  if (f.stage === "here") { const j = l.jobs.filter((x) => x.lines.some((y) => y.stage === "here")); return j.length ? `Material is here for ${and(j.map((x) => `${x.customer}${x.stands === "here" ? "" : ", not all of it"}`))}.` : "Nothing is kept for a job just now."; }
  if (f.stage === "out") { const j = l.jobs.filter((x) => x.lines.some((y) => y.stage === "out")); return j.length ? `Material is out on ${and(j.map((x) => `${x.customer}'s job`))}.` : "No material is out on a job."; }
  const w = l.tasks.map((t) => (t.kind === "send" ? `send order ${t.number ?? ""} to ${t.supplier}` : t.kind === "arrived" ? `the ${t.supplier} delivery${t.due === "late" ? ", which is late" : t.due === "today" ? ", which is due today" : ""}` : t.kind === "short" ? `${t.things === 1 ? t.names[0] : `${t.things} things`} not here for ${t.customer}` : t.kind === "hand" ? `hand over ${and(t.names, 2)} to ${t.customer}` : t.kind === "order" ? `${t.things} ${t.things === 1 ? "thing" : "things"} to order` : `what came back from ${t.customer}`));
  return w.length ? `In stock now: ${and([...new Set(w)], 5)}.` : "Nothing needs ordering or receiving just now.";
}
