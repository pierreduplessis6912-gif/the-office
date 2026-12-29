// WHAT IS WORTH KNOWING, WITHOUT BEING ASKED (docs/decisions/findings.md). Pierre, 2026-12-29: "business intelligence and insights should surface from the info at hand". Six plain rules over the facts behind "How is business" (insight-facts.ts). A rule speaks only when there is enough to go on and the difference is large; each finding says it in one sentence with its figures, what it
// comes to in money, and the question that shows what is behind it. They are ranked by that money and at most two are told. No model has a part in it, nothing is stored but the person's own "I know" (`finding.known`), and it is never said why something happened: only what the records show.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { rand, sayDay } from "./insight";
import { jobFacts, keptOf, lineFacts, paidFacts, quoteFacts, SIZES, WAIT_DAYS, type LineFact } from "./insight-facts";
import { outstandingForParty } from "./ledger";
import { stockReceipts } from "./measures";
import { once } from "./once";
import { allProfiles } from "./parties";
import { allSorts, offersOf } from "./sorts";
import { allItems, type ItemProfile } from "./stock";
import { CHEAPER_MARGIN_PERCENT, factorFor, supplierPriceHistory } from "./supplier-prices";
import { convertQuantity } from "./units";

export const TOLD = 2, FRESH_DAYS = 7, KNOWN_DAYS = 90, WORSE = 1.5;
/** The question behind it, for the page: which door of insight, and its fields. */
export interface Behind { door: "ask" | "suppliers"; with: Record<string, string | number> }
export interface Finding { key: string; rule: string; says: string; more: string; worthMinor: number; show: Behind }

const DAY = 86_400_000, back = (iso: string, n: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) - n * DAY).toISOString().slice(0, 10), days = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const middle = (l: number[]): number => { const s = [...l].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; }, sum = <T>(l: readonly T[], f: (x: T) => number): number => l.reduce((n, x) => n + f(x), 0);
const per = (unit: string): string => (unit === "each" ? "each" : `a ${unit === "m2" ? "m²" : unit.toLowerCase()}`), often = (n: number): string => (n < 11 ? `${Math.max(1, Math.round(n))} days` : n < 45 ? `${Math.round(n / 7)} weeks` : `${Math.round(n / 30)} months`);

interface Paid { on: string; perUnit: number }
interface Sale { on: string; itemId: number; milli: number; netMinor: number }
/** What was sold of each product in its own stock unit; a line in a unit that cannot be turned into it is left out. */
async function sales(env: Env, items: ReadonlyMap<number, ItemProfile>, lines: readonly LineFact[]): Promise<Sale[]> {
  const out: Sale[] = [];
  for (const l of lines) {
    const it = l.itemId === null ? undefined : items.get(l.itemId); if (!it || l.quantityMilli <= 0 || l.netMinor <= 0) continue;
    const f = l.unit === null ? 1_000_000 : factorFor(it, l.unit); if (f === null) continue; const c = f === 1_000_000 ? null : convertQuantity(l.quantityMilli, f); if (c && !c.ok) continue;
    out.push({ on: l.on, itemId: it.id, milli: c && c.ok ? c.value.stockMilli : l.quantityMilli, netMinor: l.netMinor });
  }
  return out;
}

/** 1. A supplier put a price up and what is charged for it did not follow. */
async function priceBehind(env: Env, today: string, items: ReadonlyMap<number, ItemProfile>, sold: readonly Sale[], names: ReadonlyMap<number, string>, least: number): Promise<Finding[]> {
  const cost = new Map<string, Paid[]>(), put = (s: number, i: number, p: Paid): void => { const k = `${s}|${i}`; cost.set(k, [...(cost.get(k) ?? []), p]); }, from = new Map<number, number>(), out: Finding[] = [];
  for (const r of await stockReceipts(env)) if (r.sid !== null && r.q > 0 && r.on <= today) { put(r.sid, r.item_id, { on: r.on, perUnit: (r.v * 1000) / r.q }); from.set(r.item_id, r.sid); }
  for (const p of await supplierPriceHistory(env, {})) { const it = items.get(p.itemId), f = it && p.costMinor ? factorFor(it, p.unit) : null; if (f && p.effectiveFrom <= today) put(p.supplierId, p.itemId, { on: p.effectiveFrom, perUnit: (p.costMinor! * 1_000_000) / f }); }
  for (const [id, it] of items) {
    const who = from.get(id) ?? it.preferredSupplierId; if (who === null || who === undefined) continue;   // whoever it was last bought from
    const l = (cost.get(`${who}|${id}`) ?? []).sort((a, b) => a.on.localeCompare(b.on)); if (l.length < 2) continue;
    const now = l[l.length - 1].perUnit, start = l.filter((p) => p.on <= back(today, 365)).pop() ?? l[0], was = start.perUnit; if (now < was * 1.05) continue;
    let since = l[l.length - 1].on; for (const p of [...l].reverse()) { if (p.perUnit < (was + now) / 2) break; since = p.on; }   // the day it went up and stayed up
    const mine = sold.filter((s) => s.itemId === id), after = mine.filter((s) => s.on >= since && s.on <= today), before = mine.filter((s) => s.on < since && s.on >= back(since, 365)); if (!after.length || !before.length) continue;
    const each = (x: Sale[]): number => (sum(x, (s) => s.netMinor) * 1000) / sum(x, (s) => s.milli), charged = each(after), first = each(before); if (charged > first * 1.02) continue;
    const less = Math.round(((now - was) * sum(after, (s) => s.milli)) / 1000), right = Math.ceil((first * now) / was / 100) * 100; if (less < least) continue;
    out.push({ key: `price_behind:${id}`, rule: "price_behind", worthMinor: less, says: `${names.get(who) ?? "Your supplier"} charges ${Math.round((now / was - 1) * 100)}% more for ${it.name} since ${sayDay(since)}, and your price stayed the same.`,
      more: `You pay ${rand(Math.round(now))} ${per(it.unit)} instead of ${rand(Math.round(was))}, and still charge about ${rand(Math.round(charged))}. On what you sold since then that is ${rand(less)} less for you. To keep the same share of each rand you would charge about ${rand(right)}.`, show: { door: "ask", with: { look: "margin", by: "month", words: it.name.slice(0, 80) } } });
  }
  return out;
}

/** 2. Quotes of one size get far fewer yeses than they did. Only quotes that had their time to be answered count, in both stretches. */
async function quotesLost(env: Env, today: string, share: number): Promise<Finding[]> {
  const end = back(today, WAIT_DAYS), mid = back(end, 182), start = back(mid, 182), all = (await quoteFacts(env, today)).filter((q) => q.on <= end && q.on > start && q.answer !== "waiting"), out: Finding[] = [];
  for (const size of SIZES) {
    const now = all.filter((q) => q.size === size && q.on > mid), was = all.filter((q) => q.size === size && q.on <= mid), yes = (l: typeof all): number => l.filter((q) => q.answer === "yes").length; if (now.length < 5 || was.length < 5) continue;
    const a = yes(now) / now.length, b = yes(was) / was.length; if (b - a < 0.2) continue;
    const missed = Math.round((b - a) * sum(now, (q) => q.grossMinor) * share * (100 / 115)), called = size.startsWith("R") ? `of ${size}` : size[0].toLowerCase() + size.slice(1);
    out.push({ key: `quotes_lost:${size}`, rule: "quotes_lost", worthMinor: missed, says: `Fewer of your quotes ${called} get a yes: ${yes(now)} of ${now.length} in the last half year, ${yes(was)} of ${was.length} in the half year before.`,
      more: `The ones that got no came to ${rand(sum(now.filter((q) => q.answer === "no"), (q) => q.grossMinor))} with VAT. A quote nobody answered in ${WAIT_DAYS} days counts as a no.`, show: { door: "ask", with: { look: "quotes_won", by: "quote_size", from: back(mid, -1), to: end } } });
  }
  return out;
}

/** 3. Somebody who bought regularly, and for real money, has gone quiet. */
function goneQuiet(today: string, lines: readonly LineFact[], share: number): Finding[] {
  const by = new Map<number, LineFact[]>(), out: Finding[] = []; for (const l of lines) if (l.on <= today && l.netMinor > 0) by.set(l.partyId, [...(by.get(l.partyId) ?? []), l]);
  for (const [id, l] of by) {
    const on = [...new Set(l.map((x) => x.on))].sort(), last = on[on.length - 1], year = l.filter((x) => x.on > back(last, 365)); if (on.length < 4 || last < back(today, 365)) continue;
    const gaps = on.slice(1).map((d, i) => days(on[i], d)), usual = middle(gaps), quiet = days(last, today); if (quiet < 45 || quiet < usual * 2.5 || quiet < Math.max(...gaps) * 1.2) continue;
    const theirs = sum(year, (x) => x.netMinor), all = sum(lines.filter((x) => x.on > back(last, 365) && x.on <= last), (x) => x.netMinor), part = theirs / all; if (part < 0.1) continue;
    out.push({ key: `gone_quiet:${id}`, rule: "gone_quiet", worthMinor: Math.round((theirs * share * quiet) / 365), says: `${l[0].customer} has bought nothing for ${often(quiet)}. They used to buy about every ${often(usual)}.`,
      more: `In the year up to ${sayDay(last)} they were ${rand(theirs)} of your sales before VAT, ${Math.round(part * 100)}c of every rand.`, show: { door: "ask", with: { look: "sales", by: "month", partyId: id } } });
  }
  return out;
}

/** 4. A customer takes much longer to pay than they did: the last three paid invoices against the ones before. */
async function paysSlower(env: Env, today: string): Promise<Finding[]> {
  const by = new Map<number, Array<{ on: string; days: number; customer: string }>>(), out: Finding[] = []; for (const p of await paidFacts(env)) if (p.paidOn <= today) by.set(p.partyId, [...(by.get(p.partyId) ?? []), p]);
  for (const [id, l] of by) {
    l.sort((a, b) => a.on.localeCompare(b.on)); if (l.length < 6 || l[l.length - 1].on < back(today, 182)) continue;
    const now = middle(l.slice(-3).map((x) => x.days)), was = middle(l.slice(0, -3).slice(-6).map((x) => x.days)); if (now - was < 10 || now < was * 1.4) continue; const open = (await outstandingForParty(env, id)).totalMinor;
    out.push({ key: `pays_slower:${id}`, rule: "pays_slower", worthMinor: Math.round(open * 0.05) + 1, says: `${l[0].customer} now takes about ${Math.round(now)} days to pay. It was about ${Math.round(was)}.`,
      more: `That is the last three invoices they paid against the ones before.${open > 0 ? ` They owe you ${rand(open)} now.` : ""}`, show: { door: "ask", with: { look: "days_to_pay", by: "month", partyId: id } } });
  }
  return out;
}

/** 5. Less is kept of every rand than before, over enough finished jobs with their costs in. */
async function keepsLess(env: Env, today: string): Promise<Finding[]> {
  const mid = back(today, 91), start = back(mid, 182), l = (await jobFacts(env, today)).filter((j) => j.done && j.costs && j.on > start && j.on <= today), now = l.filter((j) => j.on > mid), was = l.filter((j) => j.on <= mid); if (now.length < 5 || was.length < 5) return [];
  const rate = (x: typeof l, f: (j: (typeof l)[number]) => number): number => sum(x, f) / sum(x, (j) => j.incomeMinor), a = rate(now, keptOf), b = rate(was, keptOf); if (b - a < 0.05) return [];
  const m = rate(now, (j) => j.materialMinor) - rate(was, (j) => j.materialMinor), w = rate(now, (j) => j.labourMinor) - rate(was, (j) => j.labourMinor), c = (n: number): string => `${Math.round(Math.abs(n) * 100)}c`;
  return [{ key: "keeps_less", rule: "keeps_less", worthMinor: Math.round((b - a) * sum(now, (j) => j.incomeMinor)), says: `You keep ${c(a)} of every rand on jobs finished in the last three months. It was ${c(b)} in the half year before.`,
    more: `${m >= w ? `Materials took ${c(m)} more of each rand` : `Labour took ${c(w)} more of each rand`}${Math.min(m, w) > 0.01 ? `, ${m >= w ? "labour" : "materials"} ${c(Math.min(m, w))} more` : ""}. On those ${now.length} jobs that comes to ${rand(Math.round((b - a) * sum(now, (j) => j.incomeMinor)))}.`, show: { door: "ask", with: { look: "margin", by: "month" } } }];
}

/** 6. What was bought in a year is for sale for less elsewhere: the same product, or one a person said is the same sort. */
async function cheaperElsewhere(env: Env, today: string, items: ReadonlyMap<number, ItemProfile>, names: ReadonlyMap<number, string>, least: number): Promise<Finding[]> {
  const offers = await offersOf(env, today), sorts = await allSorts(env), of = new Map(sorts.flatMap((s) => s.itemIds.map((i) => [i, s] as const))), got = new Map<string, { what: string; key: string; supplierId: number; milli: number; ids: number[]; spent: number; unit: string }>();
  for (const r of await stockReceipts(env)) { const it = items.get(r.item_id); if (!it || r.sid === null || r.q <= 0 || r.on > today || r.on < back(today, 365)) continue; const s = of.get(it.id), key = `${s ? `sort${s.id}` : it.id}|${r.sid}`, g = got.get(key) ?? { what: s?.name ?? it.name, key, supplierId: r.sid, milli: 0, ids: s?.itemIds ?? [it.id], spent: 0, unit: it.unit }; g.milli += r.q; g.spent += r.v; got.set(key, g); }
  const out: Finding[] = [];
  for (const g of got.values()) {
    const price = (s: number): number | null => { const l = offers.filter((o) => o.supplierId === s && g.ids.includes(o.itemId)).map((o) => o.costMinor); return l.length ? middle(l) : null; }, mine = price(g.supplierId); if (!mine) continue;
    const best = [...new Set(offers.filter((o) => g.ids.includes(o.itemId) && o.supplierId !== g.supplierId).map((o) => o.supplierId))].map((s) => ({ s, p: price(s)! })).sort((a, b) => a.p - b.p)[0]; if (!best || best.p > mine * (1 - CHEAPER_MARGIN_PERCENT / 100)) continue;
    const saves = Math.round(((mine - best.p) * g.milli) / 1000); if (saves < least) continue;
    out.push({ key: `cheaper:${g.key}`, rule: "cheaper_elsewhere", worthMinor: saves, says: `${names.get(best.s) ?? "Another supplier"} asks ${Math.round((1 - best.p / mine) * 100)}% less for ${g.what} than ${names.get(g.supplierId) ?? "the one you buy from"}.`,
      more: `That is ${rand(Math.round(best.p))} against ${rand(Math.round(mine))} ${per(g.unit)}, before VAT. On what you bought in the last year it comes to ${rand(saves)}.`, show: { door: "suppliers", with: { supplierId: g.supplierId, otherId: best.s, period: "last_two_years" } } });
  }
  return out;
}

/** Every finding there is on a day, the most money first. [seesCost] leaves out what rests on costs. */
export async function allFindings(env: Env, today: string, seesCost: boolean): Promise<readonly Finding[]> {
  return once(env, `findings ${today} ${seesCost}`, async () => {
    const items = new Map((await allItems(env)).filter((i) => i.active).map((i) => [i.id, i])), names = new Map((await allProfiles(env)).map((p) => [p.id, p.name])), lines = await lineFacts(env, { from: "0000-01-01", to: today });
    const jobs = (await jobFacts(env, today)).filter((j) => j.done && j.costs && j.on > back(today, 365) && j.on <= today), share = jobs.length >= 5 ? Math.min(0.9, Math.max(0.05, sum(jobs, keptOf) / sum(jobs, (j) => j.incomeMinor))) : 0.3;   // only to put a loss of work beside a loss on materials; never shown
    const least = Math.max(25_000, Math.round(sum(lines.filter((x) => x.on > back(today, 365)), (x) => x.netMinor) / 1000));   // R250, or a thousandth of a year's sales: less than that is not worth anybody's time
    const l = [...(await quotesLost(env, today, share)), ...goneQuiet(today, lines, share), ...(await paysSlower(env, today)), ...(seesCost ? [...(await priceBehind(env, today, items, await sales(env, items, lines), names, least)), ...(await keepsLess(env, today)), ...(await cheaperElsewhere(env, today, items, names, least))] : [])];
    return l.sort((a, b) => b.worthMinor - a.worthMinor || a.key.localeCompare(b.key));
  });
}

/** What a person has said they know, by finding: the latest answer. */
async function known(env: Env): Promise<Map<string, { on: string; worthMinor: number }>> {
  const rows = (await env.OFFICE_DB.prepare("SELECT occurred_at AS at, payload_json FROM eng_event WHERE type = 'finding.known' ORDER BY id").all<{ at: string; payload_json: string }>()).results ?? [], out = new Map<string, { on: string; worthMinor: number }>();
  for (const r of rows) { try { const p = JSON.parse(r.payload_json) as { key: string; worthMinor: number }; out.set(p.key, { on: r.at.slice(0, 10), worthMinor: p.worthMinor }); } catch { /* not one of ours */ } }
  return out;
}
/** What to tell now: at most two, without what the person knows already (until it is half as much again, or a quarter of a year old). [fresh]: it was not there a week ago, so only that is worth interrupting anybody for. */
export async function worthKnowing(env: Env, today: string, seesCost: boolean): Promise<{ findings: Array<Finding & { fresh: boolean }>; waiting: number }> {
  const seen = await known(env), open = (await allFindings(env, today, seesCost)).filter((f) => { const k = seen.get(f.key); return !k || days(k.on, today) >= KNOWN_DAYS || f.worthMinor >= k.worthMinor * WORSE; });
  if (!open.length) return { findings: [], waiting: 0 };
  const old = new Set((await allFindings(env, back(today, FRESH_DAYS), seesCost)).map((f) => f.key)), kinds = new Set<string>(), told: Array<Finding & { fresh: boolean }> = [];
  for (const f of open) if (told.length < TOLD && !kinds.has(f.rule)) { kinds.add(f.rule); told.push({ ...f, fresh: !old.has(f.key) }); }   // two of a kind say one thing twice
  return { findings: told, waiting: open.length - told.length };
}
/** The finding a person says they know, as it stands today. */
export async function findingNow(env: Env, today: string, seesCost: boolean, key: unknown): Promise<Finding> {
  if (typeof key !== "string" || !key || key.length > 120) throw new EngineError("invalid_input", "key must name a finding");
  const f = (await allFindings(env, today, seesCost)).find((x) => x.key === key); if (!f) throw new EngineError("not_found", "That is no longer so, so there is nothing to put away."); return f;
}
