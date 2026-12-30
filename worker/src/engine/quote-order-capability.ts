// The two doors of ordering what an accepted quote needs (quote-order.ts has the rules): the held request that keeps the stock and makes the orders in one approval, and the read behind that step on the page.
import { boxed, boxOf } from "./job-ready";
import { itemProfile } from "./stock";
import type { CapabilityContract } from "../capability-contract";
import { businessToday, type ReadCapability } from "./capabilities";
import { EngineError } from "./errors";
import { checkDate } from "./quotations";
import { partyProfile } from "./parties";
import { checkMaterialAsk, orderAll, planMaterial, planOrderAll, type MaterialAsk, type OrderAllInput } from "./quote-order";
import { sharesOf } from "./shares";
import { standing } from "./won";

export const quotationOrder: CapabilityContract<OrderAllInput> = {
  id: "quotation.order", heldType: "engine.quotation.order", label: "Ordering the material for an accepted quotation", requires: [], permissions: ["purchase.manage", "stock.manage"], version: 1, recordsExecution: true,
  validate(payload) {
    const v = checkMaterialAsk(payload, ["orderedOn", "currency", "keep", "orders"]); if (!v.ok) return v;
    const p = payload as Record<string, unknown>, out: OrderAllInput = { ...v.value, orderedOn: businessToday() };
    if (p.orderedOn !== undefined) { const d = checkDate(p.orderedOn, "orderedOn"); if (!d.ok) return d; out.orderedOn = d.value; }
    // what was worked out when it was asked for travels with it, and is worked out again before anything is recorded
    if (p.currency !== undefined) { if (typeof p.currency !== "string" || !/^[A-Z]{3}$/.test(p.currency)) return { ok: false, reason: "currency must be a 3-letter code such as ZAR" }; out.currency = p.currency; }
    if (p.keep !== undefined) { if (!Array.isArray(p.keep)) return { ok: false, reason: "keep must be a list" }; out.keep = p.keep as OrderAllInput["keep"]; }
    if (p.orders !== undefined) { if (!Array.isArray(p.orders)) return { ok: false, reason: "orders must be a list" }; out.orders = p.orders as OrderAllInput["orders"]; }
    return { ok: true, value: out };
  },
  async stamp(env, v) { const m = await planOrderAll(env, v); return { ...v, ...(m.vat !== null ? { vat: m.vat } : {}), currency: m.currency, keep: m.keep, orders: m.orders }; },
  async check(env, v) {
    const m = await planOrderAll(env, v);
    if ((v.keep && JSON.stringify(v.keep) !== JSON.stringify(m.keep)) || (v.orders && JSON.stringify(v.orders) !== JSON.stringify(m.orders))) throw new EngineError("stale", "The stock or a price changed after this was asked for, so ask for it again.");
  },
  async execute(env, v, c) {
    const r = await orderAll(env, v, { actorEmail: c.actorEmail, approvedBy: c.actorEmail, captureId: c.captureId ?? null, proposalId: c.actionId, contract: "quotation.order", contractVersion: 1 });
    return { ...(r.orders[0] ? { documentId: r.orders[0].documentId, number: r.orders[0].number } : {}), orders: r.orders, eventId: r.eventId };
  },
};

/** Everything that step shows. It changes nothing. */
export const quotesMaterial: ReadCapability<MaterialAsk> = {
  id: "quotes.material", label: "What an accepted quote needs, from stock and from whom", permissions: ["quotation.read", "purchase.manage", "stock.read"],
  validate: (v) => checkMaterialAsk(v ?? {}),
  async run(env, viewer, v) {
    const m = await planMaterial(env, { ...v, quotationId: (await standing(env, v.quotationId)).id });
    const made = await Promise.all(m.made.filter((o) => o.status !== "cancelled").map(async (o) => { const s = await sharesOf(env, o.id); return { id: o.id, number: o.number, supplierId: o.supplierId, supplier: (await partyProfile(env, o.supplierId))?.name ?? "", status: o.status, grossMinor: o.grossMinor, sent: s.length > 0, opened: s.some((x) => x.opens > 0) }; }));
    return {
      measure: "quote_material", quotationId: m.quotation.id, rows: await Promise.all(m.rows.map(async (r) => { const n = r.neededMilli - r.usedMilli - r.keptMilli - r.keepMilli, i = n > 0 ? await itemProfile(env, r.itemId) : null, pack = i ? boxOf(i) : null; return i ? { ...r, lack: { quantityMilli: boxed(n, pack), pack } } : r; })), notStock: m.notStock, vat: m.vat, orders: m.orders.map((o) => ({ supplierId: o.supplierId, supplier: o.supplier, lines: o.lines.length, ...o.totals })), made,
      ready: m.rows.every((r) => r.keepMilli === 0 && r.toBuyMilli === 0), waits: m.rows.some((r) => r.comingMilli > 0), may: viewer.available.has("quotation.order") && viewer.perms.has("purchase.manage") && viewer.perms.has("stock.manage"), derivedBy: "quote-order.planMaterial",
    };
  },
};
