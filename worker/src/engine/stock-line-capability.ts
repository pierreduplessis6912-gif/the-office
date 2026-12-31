// The doors of the line material moves along (stock-line.ts, stock-order.ts and job-material.ts have the rules): the read behind the Stock page, and three held requests: order all of it, load a job, and say what came back.
import type { CapabilityContract } from "../capability-contract";
import { businessToday, type ReadCapability } from "./capabilities";
import { EngineError } from "./errors";
import * as facts from "./facts";
import type { Ctx } from "./facts";
import { checkJobMaterial, planBack, planLoad, type JobMaterialInput } from "./job-material";
import { planSourced, unaccounted } from "./job-ready";
import { partyProfile } from "./parties";
import { checkHandover, planHandover, type HandoverInput } from "./sale-stock";
import { lastVat } from "./quote-order";
import { lineSays, stockLine, type Stage } from "./stock-line";
import { checkStockOrder, draftStockOrder, planStockOrder, type StockOrderInput } from "./stock-order";

const ctx = (c: { actorEmail: string | null; captureId?: number | null; actionId: number }, contract: string): Ctx => ({ actorEmail: c.actorEmail, approvedBy: c.actorEmail, captureId: c.captureId ?? null, proposalId: c.actionId, contract, contractVersion: 1 });
export const stockOrder: CapabilityContract<StockOrderInput> = {
  id: "stock.order", heldType: "engine.stock.order", label: "Ordering what is needed", requires: [], permissions: ["purchase.manage", "stock.manage"], version: 1, recordsExecution: true,
  validate: (payload) => checkStockOrder(payload),
  async stamp(env, v) { const p = await planStockOrder(env, v); return { ...v, ...(p.vat !== null ? { vat: p.vat } : {}), currency: p.currency, keep: p.keep, orders: p.orders }; },
  async check(env, v) { const p = await planStockOrder(env, v); if ((v.keep && JSON.stringify(v.keep) !== JSON.stringify(p.keep)) || (v.orders && JSON.stringify(v.orders) !== JSON.stringify(p.orders))) throw new EngineError("stale", "The stock or a price changed after this was asked for, so ask for it again."); },
  async execute(env, v, c) { const r = await facts.orderStock(env, v, ctx(c, "stock.order")); return { ...(r.orders[0] ? { documentId: r.orders[0].documentId, number: r.orders[0].number } : {}), orders: r.orders, eventId: r.eventId }; },
};
export const jobLoad: CapabilityContract<JobMaterialInput> = {
  id: "job.load", heldType: "engine.job.load", label: "Loading the material for a job", requires: [], permissions: ["stock.move"], version: 1, recordsExecution: true,
  validate: (payload) => checkJobMaterial(payload),
  async stamp(env, v) { return { ...v, lines: (await planLoad(env, v)).lines }; },
  async check(env, v) { await planLoad(env, v); },
  async execute(env, v, c) { return facts.loadJobMaterial(env, v, ctx(c, "job.load")); },
};
export const jobReturned: CapabilityContract<JobMaterialInput> = {
  id: "job.returned", heldType: "engine.job.returned", label: "Saying what came back from a job", requires: [], permissions: ["stock.move"], version: 1, recordsExecution: true,
  validate: (payload) => checkJobMaterial(payload),
  async stamp(env, v) { return { ...v, lines: (await planBack(env, v)).lines }; },
  async check(env, v) { await planBack(env, v); },
  async execute(env, v, c) { return facts.jobMaterialBack(env, v, ctx(c, "job.returned")); },
};

export const jobSourced: CapabilityContract<JobMaterialInput> = {
  id: "job.sourced", heldType: "engine.job.sourced", label: "Saying what was got locally for a job", requires: [], permissions: ["stock.move"], version: 1, recordsExecution: true,
  validate: (payload) => checkJobMaterial(payload),
  async stamp(env, v) { return { ...v, lines: await planSourced(env, v) }; },
  async check(env, v) { await planSourced(env, v); },
  async execute(env, v, c) { return facts.sourcedForJob(env, v, ctx(c, "job.sourced")); },
};

export const saleHandover: CapabilityContract<HandoverInput> = {
  id: "sale.handover", heldType: "engine.sale.handover", label: "Handing over what was invoiced", requires: [], permissions: ["stock.move"], version: 1, recordsExecution: true,
  validate: (payload) => checkHandover(payload),
  needs: (v) => ((v as HandoverInput).all ? ["stock.manage"] : []),   // it puts the count right too
  async stamp(env, v) { return { ...v, lines: (await planHandover(env, v)).lines }; },
  async check(env, v) { await planHandover(env, v); },
  async execute(env, v, c) { return facts.handoverSale(env, v, ctx(c, "sale.handover")); },
};

const STAGES: readonly string[] = ["order", "way", "here", "out", "short"];
/** What needs doing in stock and where everything is. Costs only for whoever may buy. */
export const stockLineRead: ReadCapability<{ stage?: Stage | "short"; partyId?: number; jobId?: number }> = {
  id: "stock.line", label: "What must be ordered, what is on the way, what is here and what is on a job", permissions: ["stock.read"],
  validate(p) {
    if (typeof p !== "object" || p === null || Array.isArray(p)) return { ok: false, reason: "the request must be an object" }; const v = p as Record<string, unknown>, s = Object.keys(v).find((k) => !["stage", "partyId", "jobId"].includes(k)); if (s) return { ok: false, reason: `${s} is not a field of this request` };
    if (v.stage !== undefined && !STAGES.includes(v.stage as string)) return { ok: false, reason: `stage must be one of ${STAGES.join(", ")}` };
    for (const k of ["partyId", "jobId"]) if (v[k] !== undefined && !(typeof v[k] === "number" && Number.isSafeInteger(v[k]) && (v[k] as number) >= 1)) return { ok: false, reason: `${k} must be a record number` };
    return { ok: true, value: v as { stage?: Stage | "short"; partyId?: number; jobId?: number } };
  },
  async run(env, viewer, v) {
    const buys = viewer.perms.has("purchase.manage"), all = await stockLine(env, businessToday()), who = v.partyId === undefined ? undefined : (await partyProfile(env, v.partyId))?.name;
    const l = buys ? all : { ...all, toOrder: { quotes: [], maybe: [], sales: [], snags: [], shelf: all.toOrder.shelf.map((s) => ({ ...s, netMinor: null, from: [] })) }, tasks: all.tasks.filter((t) => t.kind !== "order" && t.kind !== "send") };
    const says = lineSays(l, { ...(v.stage ? { stage: v.stage } : {}), ...(who !== undefined ? { customer: who } : {}), ...(v.jobId !== undefined ? { jobId: v.jobId } : {}) });
    const may = { order: buys && viewer.available.has("stock.order") && viewer.perms.has("stock.manage"), receive: viewer.available.has("delivery.arrive") && viewer.perms.has("goods.receive"), move: viewer.available.has("job.load") && viewer.perms.has("stock.move"), source: viewer.available.has("job.sourced") && viewer.perms.has("stock.move") };
    if (v.stage !== undefined || v.partyId !== undefined || v.jobId !== undefined) { const jobs = l.jobs.filter((j) => (v.jobId === undefined || j.jobId === v.jobId) && (who === undefined || j.customer === who)); return { measure: "stock_line_said", says, ...(v.stage === "short" ? { short: l.short.filter((j) => (v.jobId === undefined || j.jobId === v.jobId) && (who === undefined || j.customer === who)) } : {}), ...(v.jobId !== undefined ? { unsaid: await unaccounted(env, v.jobId), may } : {}), jobs: v.stage === undefined || v.partyId !== undefined || v.jobId !== undefined ? jobs.slice(0, 6) : [], derivedBy: "stock-line.stockLine" }; }
    return { measure: "stock_line", says, ...l, vat: await lastVat(env), may, derivedBy: "stock-line.stockLine" };
  },
};
/** What an order would be, for the page it is put together on. It changes nothing. */
export const stockOrderPlan: ReadCapability<StockOrderInput> = {
  id: "stock.order_plan", label: "What ordering this would come to", permissions: ["purchase.manage", "stock.read"],
  validate: (v) => checkStockOrder(v),
  async run(env, _viewer, v) { return { measure: "stock_order_plan", ...(await draftStockOrder(env, v)), derivedBy: "stock-order.draftStockOrder" }; },
};
