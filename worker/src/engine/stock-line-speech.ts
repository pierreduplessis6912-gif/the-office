// The line material moves along, said (docs/decisions/stock-line.md): "What must I order?", "The Midland delivery came", "Load Mrs Naidoo's job", "Two boxes came back from Botha". Declared as data like every other entry (speech.ts). How much is only ever what the person said, and what is not clear is asked.
import { theJob, TOLD_NOT } from "./job-speech";
import { keptForJob } from "./job-material";
import { assumedFor, hasStarted, jobLines, shortJobs } from "./job-ready";
import { allJobs, jobOrThrow } from "./jobs";
import { near } from "./names";
import { invokeRead } from "./operations";
import { allOrders } from "./purchasing";
import { askInstead, withNote, type Speech } from "./speech";
import { stockLine } from "./stock-line";
import { packOf } from "./quote-draft";
import { itemProfile, stockForJob } from "./stock";

const ask = (m: string) => askInstead("invalid_input", m), no = (m: string) => askInstead("not_found", m), ASKS = /^\s*(?:what|which|who|when|where|how|is|are|do|does|did|has|have|can|could|show)\b|\?\s*$/i, NOT = /\b(?:not|never|didn'?t|hasn'?t|haven'?t|don'?t|won'?t)\b/i;
const WHO = { customer: "whose job it is or which customer, as the person said it, only if they said", job: "which work it is, in the person's words, only if they said" }, SLOTS = { customer: { kind: "customer", param: "partyId", optional: true }, job: { kind: "text", param: "job", max: 120, optional: true } } as const;
const STAGE: Record<string, "order" | "way" | "here" | "out" | "short"> = { missing_for_jobs: "short", to_order: "order", on_the_way: "way", here: "here", on_a_job: "out" };
const STRAIGHT = /\b(?:straight|direct(?:ly)?) to\b|\bto (?:the )?(?:site|job|customer|client)\b|\bto (?:his|her|their) (?:house|place|home)\b/i;
export const STOCK_LINE_SPEECH: readonly Speech[] = [
  { id: "stock.line", tryIt: { say: "What must I order?", after: "product" }, describes: "What must be ORDERED, what stock is ON THE WAY, what is HERE for a job, what is out ON A JOB, what is MISSING for the jobs that start soon or must be got locally, and what needs doing in stock now (\"what must I order?\", \"what is still missing for tomorrow\'s jobs?\", \"what must I get locally?\", \"is Ward's vinyl here yet?\", \"what deliveries are we waiting for?\"). Not how much of one product there is (stock.on_hand is).",
    arguments: { customer: "whose material, only if the person gave a name", stage: "one of missing_for_jobs, to_order, on_the_way, here, on_a_job: only if the person asked about one of them" }, slots: { customer: { kind: "customer", param: "partyId", optional: true }, stage: { kind: "enum", param: "stage", values: Object.keys(STAGE), optional: true } },
    direct: async (v, c) => {
      const mine = v.customer === undefined && c.scope?.kind === "job" && /\b(?:this|it|here|the job|everything)\b/i.test(c.text) ? { jobId: c.scope.id } : v.customer === undefined && c.scope?.kind === "party" ? { partyId: c.scope.id } : typeof v.customer === "number" ? { partyId: v.customer } : {};
      return invokeRead(c.env, c.member, "stock.line", { ...mine, ...(typeof v.stage === "string" && (v.stage === "missing_for_jobs" || (!("partyId" in mine) && !("jobId" in mine))) ? { stage: STAGE[v.stage] } : {}) });
    } },
  { id: "delivery.arrive", describes: "A supplier's DELIVERY CAME, all of it, here or straight to the customer (\"Tides delivered straight to Ward\"), with no product or amount said (\"the Midland delivery came\", \"order 41 is here\") (it is only proposed; a person approves it). When a product and an amount are said goods.receive is right.", notWhen: [ASKS, NOT, /\b(?:tomorrow|will|coming|expect)/i],
    mustSay: /\b(?:came|come|arrived|here|delivered|dropped|went|landed|in)\b/i, arguments: { supplier: "the supplier's name, only if the person said it", order: "the order's number, only if the person said it" }, slots: { supplier: { kind: "supplier", optional: true }, order: { kind: "text", param: "order", max: 12, optional: true } },
    write: { build: async (v, c) => {
      const n = /\d+/.exec(String(v.order ?? ""))?.[0], all = (await allOrders(c.env, { status: "outstanding" })).filter((o) => v.supplier === undefined || o.supplierId === v.supplier), fit = n !== undefined && new RegExp(`\\b${n}\\b`).test(c.whole) ? all.filter((o) => String(o.number ?? o.id) === n) : all, who = c.names.supplier;
      if (!fit.length) return no(n !== undefined ? `Order ${n} is not waiting for goods, so nothing was done.` : who ? `${who} has no order that is still on the way, so nothing was done.` : "No order is on the way, so nothing was done.");
      if (fit.length > 1) return ask(`Which order came: ${fit.slice(0, 5).map((o) => `order ${o.number ?? o.id}`).join(", ")}?`);
      const straight = STRAIGHT.test(c.whole) && (await jobLines(c.env, fit[0].id)).size > 0; if (STRAIGHT.test(c.whole) && !straight) return ask("Nothing on that order is for a job that is planned. Did it come to you?");
      return withNote({ orderId: fit[0].id, receivedOn: c.today, ...(straight ? { to: "job" } : {}) }, " Everything on it is filled in as arrived. Change what was short or damaged.");
    } } },
  { id: "job.load", describes: "LOAD a job: take everything that is kept for it out of stock in one go (\"load Adams's job\", \"the bakkie is loaded for Ward\") (it is only proposed; a person approves it). Not one product with an amount (stock.issue is).", notWhen: [ASKS, NOT, TOLD_NOT],
    mustSay: /\bload(?:ed|ing)?\b|\b(?:take|took|taken|pack(?:ed)?)\b.*\b(?:material|stock|everything|all)\b/i, arguments: WHO, slots: SLOTS,
    write: { build: async (v, c) => {
      const j = await theJob(v, c); if ("askInstead" in j) return j; const k = await keptForJob(c.env, j.one.id); if (!k.lines.length) return no(`Nothing is kept for ${j.one.partyName}'s ${j.one.description}, so there is nothing to load.`);
      const l = (await stockLine(c.env, c.today)).jobs.find((x) => x.jobId === j.one.id), miss = l ? l.lines.filter((x) => x.stage === "order" || x.stage === "way").map((x) => x.name) : [];
      return withNote({ jobId: j.one.id, on: c.today, lines: k.lines }, miss.length ? ` Not here yet: ${[...new Set(miss)].join(", ")}.` : "");
    } } },
  { id: "job.returned", describes: "What CAME BACK from a job, or that nothing did (\"two boxes came back from Botha\", \"nothing came back from Ward's job\") (it is only proposed; a person approves it).", notWhen: [ASKS, TOLD_NOT],
    mustSay: /\b(?:came back|come back|brought back|left ?over|returned|bring back|back (?:from|on the shelf|in stock)|nothing back|used (?:it )?all|all (?:of it )?(?:was )?used)\b/i, arguments: { ...WHO, product: "the product that came back, in the person's words, only if they said", quantity: "how many came back, as a plain number, only if they said" }, slots: { ...SLOTS, product: { kind: "text", param: "product", max: 120, optional: true }, quantity: { kind: "quantity", optional: true } },
    write: { build: async (v, c) => {
      const open = await theJob(v, c), done = "askInstead" in open ? await finishedJob(v, c) : null; if ("askInstead" in open && done === null) return open; const job = done ?? (open as { one: { id: number; partyName: string } }).one;
      const out = new Map<number, { name: string; milli: number }>(); const whole = await jobOrThrow(c.env, job.id), assumed = !whole.completed && hasStarted(whole, c.today) ? await Promise.all((await assumedFor(c.env, job.id)).map(async (l) => ({ ...l, name: (await itemProfile(c.env, l.itemId))!.name }))) : []; for (const i of [...(await stockForJob(c.env, job.id, null)).issued, ...assumed]) out.set(i.itemId, { name: i.name, milli: (out.get(i.itemId)?.milli ?? 0) + i.quantityMilli });
      if (!out.size) return no(`No stock is out on ${job.partyName}'s job, so nothing can come back.`);
      const said = c.whole.toLowerCase(), none = /\bnothing\b|\bnone\b|\ball (?:of it )?(?:was )?used\b|\bused (?:it )?all\b/i.test(said); if (none) return { jobId: job.id, on: c.today, lines: [] };
      if (typeof v.quantity !== "number") return ask("How much came back, and of what?");
      const words = String(v.product ?? "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(?:box|boxes|roll|rolls|tub|tubs|the|came|back)$/i.test(w)), list = await Promise.all([...out].map(async ([id, o]) => ({ id, ...o, pack: packOf((await itemProfile(c.env, id))!), unit: (await itemProfile(c.env, id))!.unit })));
      const unit = /\b(box|roll|tub|length|pack|tile|plank|tin|bag|sheet)(?:s|es)?\b/i.exec(said)?.[1]?.toLowerCase() ?? null, named = words.length ? list.filter((o) => words.some((w) => near(w, [{ id: o.id, name: o.name }]).sure.length > 0)) : list, fit = unit ? named.filter((o) => o.pack?.name.toLowerCase().startsWith(unit) || o.unit.toLowerCase().startsWith(unit)) : named, one = fit.length === 1 ? fit[0] : named.length === 1 ? named[0] : null;
      if (!one) return ask(`Which came back from ${job.partyName}: ${(fit.length ? fit : list).slice(0, 5).map((o) => o.name).join(", ")}?`);
      const per = unit && !one.unit.toLowerCase().startsWith(unit) ? (one.pack?.name.toLowerCase().startsWith(unit) ? one.pack.factorMicro : null) : 1_000_000; if (per === null) return ask(`How much is that in ${one.unit === "m2" ? "m²" : one.unit}?`);
      return { jobId: job.id, on: c.today, lines: [{ itemId: one.id, quantityMilli: Math.round((v.quantity * per) / 1_000_000) }] };
    } } },
  { id: "job.sourced", describes: "Material a job still lacked was GOT LOCALLY, from a shop or hardware store, with no price said (\"I got the glue for Ward's job\", \"we picked up everything for Dube at Builders\") (it is only proposed; a person approves it). With a price it is an expense (expense.record).", notWhen: [ASKS, NOT, TOLD_NOT, /\bR\s?\d|\brand\b|\b(?:will|going to|must|need to)\b/i],
    mustSay: /\b(?:got|bought|picked up|fetched|collected|sourced|have)\b/i, arguments: { ...WHO, product: "the product, in the person's words, only if they said" }, slots: { ...SLOTS, product: { kind: "text", param: "product", max: 120, optional: true } },
    write: { build: async (v, c) => {
      const j = await theJob(v, c); if ("askInstead" in j) return j; const lines = (await shortJobs(c.env, c.today)).find((x) => x.jobId === j.one.id)?.lines ?? []; if (!lines.length) return no(`Nothing is missing for ${j.one.partyName}'s ${j.one.description}, so nothing was noted.`);
      const words = String(v.product ?? "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(?:the|all|everything|rest|material|stuff)$/i.test(w)), fit = words.length ? lines.filter((l) => words.some((w) => near(w, [{ id: l.itemId, name: l.name }]).sure.length > 0)) : lines;
      if (!fit.length || (!words.length && lines.length > 1 && !/\b(?:everything|all|rest)\b/i.test(c.whole))) return ask(`Which of it did you get: ${[...new Set(lines.map((l) => l.name))].slice(0, 5).join(", ")}?`);
      const by = new Map<number, number>(); for (const l of fit) by.set(l.itemId, (by.get(l.itemId) ?? 0) + l.quantityMilli);
      return withNote({ jobId: j.one.id, on: c.today, lines: [...by].map(([itemId, quantityMilli]) => ({ itemId, quantityMilli })) }, " Photograph the slip on the job, so that its cost counts.");
    } } },
  { id: "stock.order", describes: "ORDER EVERYTHING that is needed, for the accepted quotes and the shelf together (\"order everything we need\", \"order what is low\") (it is only proposed; a person approves it). Not one customer's material (quotation.order) and not one product.", notWhen: [ASKS, NOT],
    mustSay: /\border\b.*\b(?:everything|all|what(?:ever)?|low|short|need|needed)\b/i, arguments: {}, slots: {},
    write: { build: async (_v, c) => {
      const o = (await stockLine(c.env, c.today)).toOrder, who = [...o.quotes.flatMap((q) => q.rows.filter((r) => r.asks === "who").map((r) => r.name)), ...o.shelf.filter((s) => s.asks === "who").map((s) => s.name)], price = o.shelf.filter((s) => s.asks !== "price"), left = o.shelf.length - price.length;
      if (!o.quotes.length && !price.length) return no(left ? "No supplier has a price for what is low, so nothing can be ordered from here." : "There is nothing to order just now.");
      if (who.length) return ask(`More than one supplier has ${who[0]}. Open Stock and choose who it comes from.`);
      return withNote({ orderedOn: c.today, quotes: o.quotes.map((q) => ({ quotationId: q.quotationId, ...(q.rows.some((r) => r.asks === "price") ? { choose: q.rows.filter((r) => r.asks === "price").map((r) => ({ itemId: r.itemId, off: true })) } : {}) })), shelf: price.map((s) => ({ itemId: s.itemId, stockMilli: s.quantityMilli })) }, left ? ` Left out, because no supplier has a price: ${o.shelf.filter((s) => s.asks === "price").map((s) => s.name).join(", ")}.` : "");
    } } },
];
/** Leftovers come back when the work is done, and a done job is not among the open ones: the last one of that customer, or the one whose page is open. */
async function finishedJob(v: Record<string, string | number | boolean>, c: Parameters<typeof theJob>[1]): Promise<{ id: number; partyName: string } | null> {
  const all = (await allJobs(c.env, { status: "any" }, c.today)).filter((j) => j.status !== "cancelled" && (typeof v.customer === "number" ? j.partyId === v.customer : c.scope?.kind === "job" && j.id === c.scope.id)), out = [];
  for (const j of all) if ((await stockForJob(c.env, j.id, null)).issued.length) out.push(j);
  return out.length === 1 ? { id: out[0].id, partyName: out[0].partyName } : null;
}
