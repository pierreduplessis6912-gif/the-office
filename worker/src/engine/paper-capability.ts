// The capability behind "a photo of a paper" (papers.ts has the rules; facts.ts writes) and the list of the papers kept. Whoever files papers may record every kind, so changing what a paper is on its card never needs someone else; a paper
// tied to a job also needs job work (needs, checked at the door, at every correction and at the confirm).
import type { CapabilityContract } from "../capability-contract";
import type { ReadCapability } from "./capabilities";
import { EngineError } from "./errors";
import * as facts from "./facts";
import { allPapers, checkPaper, paperNeeds, stampPaper, type PaperInput } from "./papers";

export const paperRecord: CapabilityContract<PaperInput> = {
  id: "paper.record", heldType: "engine.paper.record", label: "Filing a paper", requires: [], permissions: ["expense.record", "bill.manage", "goods.receive", "stock.manage", "party.manage"], version: 1, recordsExecution: true,
  needs: paperNeeds,
  validate: (payload) => checkPaper(payload),
  stamp: (env, value) => stampPaper(env, value),
  // a card that still has questions on it may wait and be corrected; what it may not do is change under the approver
  async check(env, value) {
    const now = (await stampPaper(env, value)).plan!, shown = value.plan, of = (p: typeof now) => JSON.stringify([p.needs, p.problem, p.totals, p.comesTo, p.match, p.arrival, p.jobs, p.who]);
    if (shown && of(shown) !== of(now)) throw new EngineError("stale", "What this paper would do has changed since the card was made. Open any line, save it, and look at the card again.");
  },
  async execute(env, v, c) {
    const r = await facts.recordPaper(env, v, { actorEmail: c.actorEmail, approvedBy: c.actorEmail, captureId: v.captureId, proposalId: c.actionId, contract: "paper.record", contractVersion: 1 });
    return { ...r };
  },
};

export const papersFind: ReadCapability<Record<string, never>> = {
  id: "papers.find", label: "The papers that were photographed", permissions: [],
  validate: (p) => (typeof p === "object" && p !== null && Object.keys(p).length === 0 ? { ok: true, value: {} } : { ok: false, reason: "this takes no parameters" }),
  async run(env, viewer) { return { papers: await allPapers(env, (p) => viewer.perms.has(p)), derivedBy: "papers.allPapers" }; },
};
