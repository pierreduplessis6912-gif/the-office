// WHAT BECAME OF THINGS ON A JOB (docs/decisions/snags.md, section 6). Pierre, 2027-01-01: "Once snags are complete it doesnt get logged on the job card, even additional orders, just wondering where it goes?" Nothing was lost; the job's page only never said it. Here it is put together for one job: every order with something on it for this job (its quotation, an invoice of it, or a snag), and each snag that was put right with the day, what went into it and what that cost. Derived from what is on record; nothing is stored for it.
import type { Env } from "../types";
import type { Snag } from "./jobs";
import { isEffective } from "./ledger";
import { once } from "./once";
import { allProfiles } from "./parties";
import { orderProgress, orderSummary } from "./purchasing";
import { drawnBy, itemProfile } from "./stock";

const many = async <T>(env: Env, sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);

export interface JobOrder { id: number; number: number | null; supplier: string; stands: "way" | "here" | "cancelled"; /** Some of it came. */ part: boolean; expectedOn: string | null; /** What it was for: the work itself, or this snag. */ snag: string | null }
type For = { orderId: number; quotationId: number | null; invoiceId: number | null; snagId: number | null };
const forWhat = (env: Env): Promise<For[]> => once(env, "what orders are for", async () => [
  ...(await many<For>(env, "SELECT id AS orderId, json_extract(terms_json, '$.forQuotation') AS quotationId, NULL AS invoiceId, NULL AS snagId FROM eng_document WHERE kind = 'purchase_order' AND json_extract(terms_json, '$.forQuotation') IS NOT NULL")),
  ...(await many<For>(env, "SELECT d.id AS orderId, json_extract(l.value, '$.quotationId') AS quotationId, json_extract(l.value, '$.invoiceId') AS invoiceId, json_extract(l.value, '$.snagId') AS snagId FROM eng_document d, json_each(d.terms_json, '$.forLines') l WHERE d.kind = 'purchase_order'")),
]);
/** The orders of one job, oldest first. [papers]: the documents tied to it. */
export async function ordersOfJob(env: Env, papers: ReadonlySet<number>, snags: readonly Snag[]): Promise<JobOrder[]> {
  const names = new Map(snags.map((s) => [s.id, s.note])), mine = new Map<number, string | null>(), people = new Map((await allProfiles(env)).map((p) => [p.id, p.name]));
  for (const f of await forWhat(env)) { const work = (f.quotationId !== null && papers.has(f.quotationId)) || (f.invoiceId !== null && papers.has(f.invoiceId)), snag = f.snagId === null ? undefined : names.get(f.snagId); if (work) mine.set(f.orderId, null); else if (snag !== undefined && !mine.has(f.orderId)) mine.set(f.orderId, snag); }
  const out: JobOrder[] = [];
  for (const [id, snag] of [...mine].sort((a, b) => a[0] - b[0])) {
    const s = await orderSummary(env, id); if (!s || !(await isEffective(env, "document", id))) continue;
    const came = (await orderProgress(env, id)).some((l) => l.receivedMilli > 0), all = s.status === "received" || (s.status === "closed" && came);
    out.push({ id, number: s.number, supplier: people.get(s.supplierId) ?? "A supplier", stands: all ? "here" : s.status === "cancelled" || s.status === "closed" ? "cancelled" : "way", part: came && !all, expectedOn: s.expectedOn, snag });
  }
  return out;
}

export interface FixedSnag { fixedOn: string | null; fixer: string | null; used: Array<{ name: string; unit: string; quantityMilli: number; costMinor: number | null }>; /** Got from a shop: what it cost is on its slip. */ local: string[]; costMinor: number | null }
/** What went into each snag that was put right, off the shelf, by what was kept for it. */
const usedBySnag = (env: Env): Promise<Map<number, Array<{ itemId: number; name: string; unit: string; quantityMilli: number; valueMinor: number }>>> => once(env, "stock used by snags", async () => {
  const out = new Map<number, Array<{ itemId: number; name: string; unit: string; quantityMilli: number; valueMinor: number }>>(), of = new Map<number, number>();
  for (const r of await many<{ id: number; ref: string }>(env, "SELECT id, json_extract(payload_json, '$.forRef') AS ref FROM eng_event WHERE type = 'stock.reserved' AND json_extract(payload_json, '$.forRef') LIKE 'Snag %'")) { const n = /^Snag (\d+)$/.exec(r.ref); if (n) of.set(r.id, Number(n[1])); }
  if (of.size) for (const m of await many<{ item_id: number; name: string; unit: string; q: number; v: number; p: string }>(env, "SELECT m.item_id, i.name, i.unit, m.quantity_milli AS q, m.value_minor AS v, e.payload_json AS p FROM eng_stock_move m JOIN eng_item i ON i.id = m.item_id JOIN eng_event e ON e.id = m.event_id WHERE m.kind = 'issue' AND NOT EXISTS (SELECT 1 FROM eng_stock_move r WHERE r.reverses_move_id = m.id) ORDER BY m.id")) {
    const snag = drawnBy(JSON.parse(m.p) as Record<string, unknown>).map((d) => of.get(d.reservationId)).find((x) => x !== undefined); if (snag === undefined) continue;
    const list = out.get(snag) ?? [], had = list.find((x) => x.itemId === m.item_id); if (had) { had.quantityMilli += m.q; had.valueMinor += m.v; } else list.push({ itemId: m.item_id, name: m.name, unit: m.unit, quantityMilli: m.q, valueMinor: m.v }); out.set(snag, list);
  }
  return out;
});
export async function fixedSnag(env: Env, s: Snag, money: boolean): Promise<FixedSnag> {
  const used = (await usedBySnag(env)).get(s.id) ?? [], people = new Map((await allProfiles(env)).map((p) => [p.id, p.name])), local: string[] = [];
  for (const n of s.needs) if (n.words !== undefined) local.push(n.words); else if (n.itemId !== undefined && s.got.includes(`item:${n.itemId}`)) local.push((await itemProfile(env, n.itemId))?.name ?? "something");
  return { fixedOn: s.fixedOn, fixer: s.fixBy === null ? null : people.get(s.fixBy) ?? null, used: used.map((u) => ({ name: u.name, unit: u.unit, quantityMilli: u.quantityMilli, costMinor: money ? u.valueMinor : null })), local, costMinor: money ? used.reduce((t, u) => t + u.valueMinor, 0) : null };
}
