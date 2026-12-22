// The capability behind "A delivery arrived" (deliveries.ts has the rules; facts.ts writes). A person who may only say what came (field staff) still uses goods.receive, which a manager approves; this one also puts stock away, so it needs both.
import type { CapabilityContract } from "../capability-contract";
import { checkArrival, planArrival, type ArrivalInput } from "./deliveries";
import { EngineError } from "./errors";
import * as facts from "./facts";
import { versionOf } from "./records";

export const deliveryArrive: CapabilityContract<ArrivalInput> = {
  id: "delivery.arrive", heldType: "engine.delivery.arrive", label: "Recording a delivery", requires: [], permissions: ["goods.receive", "stock.manage"], version: 1, recordsExecution: true,
  validate: (payload) => checkArrival(payload),
  async stamp(env, value) { return { ...value, ...(await planArrival(env, value)), basedOn: { orderVersion: await versionOf(env, { kind: "document", id: value.orderId }) } }; },
  async check(env, value) {
    if (value.basedOn && (await versionOf(env, { kind: "document", id: value.orderId })) !== value.basedOn.orderVersion) throw new EngineError("stale", "That order changed after this was started, so start the delivery again.");
    const now = await planArrival(env, value);
    if (value.plan && JSON.stringify(value.plan) !== JSON.stringify(now.plan)) throw new EngineError("stale", "What this delivery would do has changed since it was started, so start it again.");
  },
  async execute(env, v, c) {
    const r = await facts.recordArrival(env, v, { actorEmail: c.actorEmail, approvedBy: c.actorEmail, captureId: c.captureId ?? null, proposalId: c.actionId, contract: "delivery.arrive", contractVersion: 1 });
    return { documentId: r.receiptId, moveIds: r.moveIds, eventId: r.eventId };
  },
};
