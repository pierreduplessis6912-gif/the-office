// ASKING THE OFFICE FROM OUTSIDE, IN PLAIN WORDS (Pierre, 2026-12-24; docs/decisions/engine-mcp.md, "Asking in plain words"): the orb's own way of understanding (ask.ts), for an outside assistant such as Claude talking by voice. One sentence in, one
// sentence out with the figures behind it. "ask" can only look: nothing it is told can hold, record or open anything (interpret.ts, OUTSIDE). "tell" is for a key that may propose: a change is HELD, and a person approves it in The Office.
import type { Env } from "../types";
import { ask, type AskOutcome } from "./ask";
import { businessToday } from "./capabilities";
import { fitted, readable } from "./explain";
import type { Member } from "./operations";

const MAX_FIGURES = 4000, MAX_WORDS = 2000;
const WAITS = "It waits in The Office for a person to approve; nothing is recorded until then.";

export type Said = { ok: true; data: Record<string, unknown> } | { ok: false; message: string; outcome: "invalid" | "error" };

/** Amounts as money, never cents, and never more than an assistant can use in a spoken answer. */
const figures = (v: unknown): unknown => { const t = fitted(readable(v), MAX_FIGURES); try { return JSON.parse(t); } catch { return t; } };
const waiting = (held: Array<{ actionId: number; message: string }>) => ({ waitingForApproval: held.map((h) => ({ actionId: h.actionId, what: h.message })), next: WAITS });

function shaped(o: AskOutcome, looksOnly: boolean): Said {
  const lost = looksOnly ? "The Office did not understand that as a question it can answer. Nothing was done. This tool only looks things up." : "The Office did not understand that, so nothing was done.";
  if (o.layer === "conversation") {
    const t = o.talk;
    if (t.kind === "not_understood") return { ok: true, data: { status: "not_understood", answer: lost } };
    if (t.kind === "model_unavailable") return { ok: false, message: t.message, outcome: "error" };
    return { ok: true, data: { status: t.held.length ? "waiting" : "answered", answer: t.text, ...(t.reads.length ? { figures: figures(t.reads.map((r) => ({ from: r.capability, result: r.result }))) } : {}), ...(t.held.length ? waiting(t.held) : {}) } };
  }
  const q = o.quick;
  if (q.kind === "model_unavailable") return { ok: false, message: q.message, outcome: "error" };
  if (q.kind === "not_understood") return { ok: true, data: { status: "not_understood", answer: lost } };
  if (q.kind === "refused") return { ok: true, data: { status: "not_done", answer: q.message } };
  if (q.kind === "quote") return { ok: true, data: { status: "not_done", answer: lost } };   // only a screen of ours is handed a quote to work on, and none is asking here
  if (q.kind === "held") return { ok: true, data: { status: "waiting", answer: q.message, ...waiting([q]) } };
  const r = q.outcome;
  if (r.status === "ambiguous") return { ok: true, data: { status: "which_one", answer: `Which one do you mean: ${r.candidates.slice(0, 5).map((c) => c.name).join(" or ")}?` } };
  if (r.status === "refused") return { ok: true, data: { status: "not_done", answer: r.message } };
  return { ok: true, data: { status: "answered", answer: (q as { told?: { text: string } }).told?.text ?? null, from: q.understood.capability, figures: figures(r.result) } };
}

export async function askFromOutside(env: Env, member: Member, words: unknown, may: "look" | "propose"): Promise<Said> {
  if (typeof words !== "string" || !words.trim() || words.length > MAX_WORDS) return { ok: false, message: `Say it in words, up to ${MAX_WORDS} characters.`, outcome: "invalid" };
  return shaped(await ask(env, { ...member, outside: may }, words, businessToday(), { history: [] }), may === "look");
}
