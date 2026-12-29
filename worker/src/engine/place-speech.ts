// "Take me to Mrs Naidoo", "where is Ward's job?", "Ward's job is at 12 Palm Road" (docs/decisions/on-the-map.md), declared as data like every other entry (speech.ts). Which job or customer is worked out here from the records and the page; an address is only ever the person's own words.
import { theJob, TOLD_NOT } from "./job-speech";
import { allJobs } from "./jobs";
import { invokeRead } from "./operations";
import { askInstead, type Speech } from "./speech";

const NOT_AT = /\b(?:is|was)(?:n'?t| not)\b/i;
const ask = (m: string) => askInstead("invalid_input", m), ASKS = /^\s*(?:where|what|which|who|when|how|is|are|do|does|did|can|could|take|show|open|find|get|give|directions?|navigate|drive)\b|\?\s*$/i;
const WHO = { customer: "whose job it is or which customer, as the person said it, only if they said", job: "which work it is, in the person's words, only if they said" }, SLOTS = { customer: { kind: "customer", param: "partyId", optional: true }, job: { kind: "text", param: "job", max: 120, optional: true } } as const;
export const PLACE_SPEECH: readonly Speech[] = [
  { id: "place.find", tryIt: { say: "Take me to my next job", after: "customer" }, describes: "WHERE a job or a customer IS, on the map: the address, directions, how to get there (\"where is Ward's job?\", \"take me to Mrs Naidoo\", \"directions to the job\", \"what is Dube's address?\"). Never for a page of the app (page.open is) and never for where stock is.",
    arguments: WHO, slots: SLOTS,
    direct: async (v, c) => {
      const next = /\bnext (?:job|one|place|stop)\b/i.test(c.text) && v.customer === undefined;
      if (next) { const j = (await allJobs(c.env, { status: "open", from: c.today }, c.today)).find((x) => x.scheduledOn !== null); return j ? invokeRead(c.env, c.member, "place.find", { jobId: j.id }) : ask("No job has a day from today on. Which customer do you mean?"); }
      if (typeof v.job === "string" && v.job.trim() && v.customer === undefined) { const j = await theJob(v, c); if ("askInstead" in j) return j; return invokeRead(c.env, c.member, "place.find", { jobId: j.one.id }); }
      if (typeof v.customer === "number") return invokeRead(c.env, c.member, "place.find", { partyId: v.customer });
      if (c.scope?.kind === "job") return invokeRead(c.env, c.member, "place.find", { jobId: c.scope.id }); if (c.scope?.kind === "party") return invokeRead(c.env, c.member, "place.find", { partyId: c.scope.id });
      return ask("Where to: which customer or job?");
    } },
  { id: "job.place", describes: "Say WHERE a job is: its address (\"Ward's job is at 12 Palm Road\", \"the address for the kitchen is 4 Dune Road, Ballito\") (it is only proposed; a person approves it). Not a customer's own address and not a new job.", notWhen: [TOLD_NOT, NOT_AT, ASKS],
    arguments: { ...WHO, address: "the address exactly as the person said it" }, slots: { ...SLOTS, address: { kind: "text", param: "address", max: 300 } },
    write: { build: async (v, c) => {
      const at = String(v.address).replace(/\s+/g, " ").trim(), said = c.whole.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " "), odd = at.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !` ${said} `.includes(` ${w} `));
      if (odd.length || !/\p{L}{2}/u.test(at)) return ask("What is the address?");
      const j = await theJob(v, c); if ("askInstead" in j) return j; return { jobId: j.one.id, siteAddress: at };
    } } },
];
