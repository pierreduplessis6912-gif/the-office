// The one answer a person gives to what The Office brought up by itself (findings.ts). A file of its own, so that the reads do not wait for the writes.
import type { Env } from "../types";
import { businessToday } from "./capabilities";
import { recordKnown } from "./facts";
import { findingNow } from "./findings";

/** POST /engine/insight/known {key}: "Thanks, I know". The member's own answer: recorded at once, it changes no figure, and the finding comes back when it is half as much again or after a quarter of a year. */
export async function sayKnown(env: Env, actorEmail: string | null, seesCost: boolean, body: unknown): Promise<{ eventId: number }> {
  const f = await findingNow(env, businessToday(), seesCost, typeof body === "object" && body !== null ? (body as { key?: unknown }).key : undefined);
  return recordKnown(env, { key: f.key, worthMinor: f.worthMinor }, { actorEmail, contract: "insight.known", contractVersion: 1 });
}
