// SOMEBODY ASKS FOR A QUOTE FROM A POST (docs/decisions/marketing-page.md). It waits as an ordinary new lead for a person to approve, like everything else that comes from outside; that it was asked, and through which post, is recorded at once, without their name or number.
import type { Env } from "../types";
import { proposeCapability } from "../capability-contract";
import { heldAction } from "../still-waiting";
import { noteOnJob } from "./facts";
import { checkLeadInput } from "./leads";
import { many } from "./sign-off";

export interface PostAsk { name: string; phone: string; need: string }
/** So that nobody can fill the list of approvals: this many in a day, over all posts. */
const MOST_IN_A_DAY = 30;
const tidy = (v: unknown, most: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "");
/** What they typed. [robot] filled in the field that a person cannot see. */
export function readAsk(f: { get(k: string): unknown }): { ask: PostAsk | null; robot: boolean; trouble: string; went: PostAsk } {
  const went = { name: tidy(f.get("name"), 80), phone: tidy(f.get("phone"), 20), need: tidy(f.get("need"), 250) }, digits = went.phone.replace(/\D/g, ""), robot = tidy(f.get("site"), 200) !== "";
  const trouble = went.name.length < 2 || !/\p{L}/u.test(went.name) || !checkLeadInput({ name: went.name }).ok ? "Please say your name." : digits.length < 9 || digits.length > 15 || !/^[+\d\s()-]+$/.test(went.phone) ? "Please check your phone number." : "";
  return { ask: trouble ? null : went, robot, trouble, went };
}
const PLACE: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", whatsapp: "WhatsApp" };
/** "again": the same number asked through this post in the last day, and is told the same. */
export async function askFromPost(env: Env, jobId: number, where: string, what: string, a: PostAsk): Promise<"asked" | "again" | "full"> {
  const today = await many<{ job: number; id: number }>(env, "SELECT json_extract(payload_json, '$.jobId') AS job, json_extract(payload_json, '$.actionId') AS id FROM eng_event WHERE type = 'job.post_asked' AND datetime(occurred_at) > datetime('now', '-1 day')"), digits = a.phone.replace(/\D/g, "");
  for (const t of today) if (t.job === jobId && String((await heldAction(env, t.id))?.payload.phone ?? "").replace(/\D/g, "") === digits) return "again"; if (today.length >= MOST_IN_A_DAY) return "full";
  const source = `Post on ${PLACE[where] ?? where}${what ? `: ${what}` : ""}`.slice(0, 60).trim();
  const held = await proposeCapability(env, { capability: "lead.create", payload: { name: a.name, phone: a.phone, source, ...(a.need ? { description: a.need } : {}) }, transcript: `[from a post] ${a.name}${a.need ? `: ${a.need}` : ""}`, source: "customer", interpreter: "post-page" });
  if (held.status !== "held") return "full"; await noteOnJob(env, "job.post_asked", { jobId, where, actionId: held.actionId }, { actorEmail: null, contract: "document.share", contractVersion: 1 }); return "asked";
}
/** For the owner's phone (push.ts). */
export const askNews = (a: PostAsk, what: string): { title: string; body: string } => ({ title: `${a.name} asks for a quote`, body: `${a.need || "From your post"}${a.need && what ? `. From your post: ${what}` : ""}`.slice(0, 180) });
