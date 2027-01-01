// What the customer said on the page of finished work, recorded (sign-off.ts has the rules). Apart from them, because it asks for a held snag through the contracts, which themselves read the rules.
import type { Env } from "../types";
import { proposeCapability } from "../capability-contract";
import { noteOnJob } from "./facts";
import { eventsAbout } from "./once";
import { MOST_PROBLEMS, MOST_SHOW, seenPhotos, signOffOf, workBehind, type Said } from "./sign-off";

/** Records it once. True when something new was said. */
export async function sayWork(env: Env, documentId: number, shareId: string, s: Said): Promise<boolean> {
  const j = await workBehind(env, documentId); if (!j) return false; const now = await signOffOf(env, j.id), ctx = { actorEmail: null, contract: "document.share", contractVersion: 1 }, base = { jobId: j.id, documentId, shareId };
  if (s.say === "happy") { if (now.signedBy !== null) return false; await noteOnJob(env, "job.signed_off", { ...base, name: s.name }, ctx); return true; }
  if (s.say === "show") { if (now.show === s.allowed || (await eventsAbout(env, "job.show_said", "jobId", j.id)).length >= MOST_SHOW || !(await seenPhotos(env, j.id)).after.length) return false; await noteOnJob(env, "job.show_said", { ...base, allowed: s.allowed }, ctx); return true; }
  if (now.problems.length >= MOST_PROBLEMS || now.problems.some((p) => p.note === s.note)) return false;
  const held = await proposeCapability(env, { capability: "job.snag_raise", payload: { jobId: j.id, note: s.note }, transcript: `[from the customer's page] ${s.note}`, source: "customer", interpreter: "customer-page" });
  if (held.status !== "held") return false; await noteOnJob(env, "job.signoff_problem", { ...base, note: s.note, photoId: s.photoId ?? null, actionId: held.actionId }, ctx); return true;
}
