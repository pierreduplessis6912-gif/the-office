// The capabilities behind the business card (card.ts has the rules, facts.ts writes): what it says is changed by whoever manages the business and held like every other change; anybody in the business may see it and send it, since it is made to be handed out.
import type { CapabilityContract } from "../capability-contract";
import type { ReadCapability } from "./capabilities";
import { cardStatus, checkCardInput, DESIGNS, DESIGN_WORDS, MAX_SERVICE, MAX_SERVICES, planCard, STARTERS } from "./card";
import { EngineError } from "./errors";
import * as facts from "./facts";

export const businessCardSet: CapabilityContract<Record<string, unknown>> = {
  id: "business.card.set", heldType: "engine.business.card.set", label: "Changing the business card", requires: [], permissions: ["business.manage"], version: 1, recordsExecution: true,
  validate: (payload) => checkCardInput(payload),
  async check(env, value) { const p = await planCard(env, value); if (!p.ok) throw new EngineError("invalid_state", p.reason); },
  async execute(env, v, c) { return facts.setCard(env, v, { actorEmail: c.actorEmail, approvedBy: c.actorEmail, captureId: c.captureId ?? null, proposalId: c.actionId, contract: "business.card.set", contractVersion: 1 }); },
};

export const businessCardRead: ReadCapability<Record<string, never>> = {
  id: "business.card", label: "The business card", permissions: [],
  validate: (p) => (typeof p === "object" && p !== null && Object.keys(p).length === 0 ? { ok: true, value: {} } : { ok: false, reason: "this read takes no fields" }),
  async run(env, viewer) {
    return { measure: "business_card", ...(await cardStatus(env)), mayChange: viewer.perms.has("business.manage"), designs: DESIGNS.map((key) => ({ key, words: DESIGN_WORDS[key] })), starters: STARTERS, limits: { services: MAX_SERVICES, service: MAX_SERVICE }, derivedBy: "card.cardStatus" };
  },
};
