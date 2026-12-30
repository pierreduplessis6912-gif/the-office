// ONE DOOR FOR WHAT A PERSON SAYS TO THE ORB (docs/decisions/orb-ask.md). A sentence is either plain (one thing looked up or one thing done) or open (why, compare, should we, two questions in one, or a turn that leans on the last one). A plain one goes to
// the quick reader (interpret.ts); an open one goes straight to the conversation (converse.ts), which can look at several things and remembers what was just said. A plain one that the quick reader cannot place, or whose lookup finds nobody, goes on to the
// conversation too. Neither layer gains anything here: the same capabilities, the same permissions, the same held changes.
import type { Env } from "../types";
import { converse, type ConverseOutcome, type Turn } from "./converse";
import { interpretSentence, type Answering, type InterpretResult, type PageScope } from "./interpret";
import { invokeRead, type Member } from "./operations";
import { pickedBy, type Picked, type Picking } from "./which-one";
import { VENTS } from "./moments";
import { speechFor, type Meant } from "./speech";
import { aboutJobs, aboutPath, understand } from "./understand";

/** A sentence that tells The Office to do something: read by the quick reader first, whatever else is in it ("remind me to compare the quotes"). */
const TELLS = /^\s*(?:please\s+|(?:can|could) (?:you|we|i)\s+(?:please\s+)?|let'?s\s+)?(?:quote\s+(?!\d|#|number|no\b)|(?:make|do|give|write|prepare)\s+(?:me\s+)?(?:an?|the)\s+(?:new\s+|quick\s+)?quot(?:e|ation)\b(?!\s*#?\d)|open|go to|take me to|bring up|pull up|remind|remember|note|record|add|book|issue|spent|paid|received|move|count|reserve|register|log)\b/i;
const OPEN = /\b(?:why|how come|compare[ds]?|comparison|versus|vs|what happened|what went wrong|should (?:we|i)|what do you think|what would you|advice|advise|suggest(?:ion)?s?|recommend|explain|reason|worth (?:it|keeping)|better off|chase first|what if|tell me more)\b/i;
/** Two questions in one: a joining word followed by another asking word, or two question marks. */
const TWO = /\?.+\?|\b(?:and|then|also)\b[^?]*\b(?:who|what|which|how|where|when|list|show|rank)\b/i;
/** More than a sentence or two: there is likely more than one thing in it, and the quick reader takes only one. */
const STORY = 500;

/** Leans on what was just said. Only asked when something WAS just said. */
const LEANS = /^\s*(?:and|but|so|or|then|also|what about|how about|yes|yeah|yep|no|nope|ok|okay|sure|the (?:first|second|last|other) one|same)\b|\b(?:him|her|he|she|they|them|their|his|it|its|that|those|these|this one|that one|there|again|instead)\b/i;

/** A quote is being repriced: its own words, wherever the talk was before. */
const REPRICE = /\d\s*%|\breprice\b/i;

export type Way = "quick" | "conversation";
/** Which layer a sentence goes to first. Plain code, so the same words always go the same way. */
export function wayFor(text: string, history: readonly Turn[], page?: PageScope): Way {
  const last = history.length > 0 ? history[history.length - 1] : null;
  if (last?.role === "office" && last.text.trim().endsWith("?")) return "conversation";   // The Office asked something: this is the answer to it
  if (text.length > STORY) return "conversation";
  if (TELLS.test(text)) return "quick";
  if (OPEN.test(text) || TWO.test(text) || VENTS.test(text)) return "conversation";
  // on a page the question may be about anything on it, which only the conversation can see; a quote has its own quick words (reprice it, make it 35%), and what they do not know goes on to the conversation
  if (page && page.kind !== "quotation") return "conversation";
  if (page && REPRICE.test(text)) return "quick";
  return history.length > 0 && LEANS.test(text) ? "conversation" : "quick";
}

/** [sent]: about how many tokens went to the model that has the briefing. */
export type AskOutcome = ({ layer: "quick"; quick: InterpretResult } | { layer: "conversation"; talk: ConverseOutcome }) & { sent?: number; /** why it went on with the full list */ passed?: string };
export async function ask(env: Env, member: Member, text: unknown, today: string, opts: { history: Turn[]; scope?: PageScope; previous?: string; model?: string; picking?: Picking; /** a rehearsal only: as it was before the briefing, to compare */ without?: boolean }): Promise<AskOutcome> {
  // the answer to "which one do you mean?": it finishes the sentence that asked for it, as that was read
  if (opts.picking) {
    const p = opts.picking, w = p.which, list = async (): Promise<Array<{ id: number; name: string }>> => { const r = await invokeRead(env, member, "parties.find", { name: w.name }), i = r.status === "ok" ? (r.result as { parties?: Array<{ id: number; name: string }> }).parties ?? [] : []; if (i.length) return i; const s = await invokeRead(env, member, "items.find", { name: w.name }); return s.status === "ok" ? (s.result as { items?: Array<{ id: number; name: string }> }).items ?? [] : []; };
    const picked: Picked | null = p.id !== undefined ? { name: w.name, id: p.id } : p.isNew ? (w.canBeNew ? { name: w.name, isNew: true, ...(p.newName ? { newName: p.newName } : {}) } : null) : typeof text === "string" ? pickedBy(text, w, await list()) : null;
    if (picked) return { layer: "quick", quick: await interpretSentence(env, member, w.text, today, { explain: true, ...(opts.scope ? { scope: opts.scope } : {}), given: { capability: w.capability, arguments: w.arguments, via: "picked", ...(w.answering ? { answering: w.answering as Answering } : {}), ...(w.meant ? { meant: w.meant as Meant } : {}), picked } }) };
  }
  const talk = (): Promise<ConverseOutcome> => converse(env, member, text, today, { history: opts.history, ...(opts.scope ? { scope: opts.scope } : {}), ...(opts.model ? { model: opts.model } : {}) });
  let sent: { sent?: number; passed?: string } = {};
  // something is to be done to a job: read by the model that has the briefing first (understand.ts). It asks, or what it took is checked and held; what it cannot place goes on as before
  if (!opts.without && typeof text === "string" && (aboutJobs(text, opts.history, opts.scope) || aboutPath(text, opts.history, opts.scope))) {
    const u = await understand(env, member, text.trim(), today, { history: opts.history, ...(opts.scope ? { scope: opts.scope } : {}), ...(opts.model ? { model: opts.model } : {}) });
    if ("ask" in u) return { layer: "conversation", talk: { kind: "conversed", text: u.ask, via: u.via, reads: [], held: [], steps: 1, asked: true }, sent: u.sent };
    if ("do" in u) {
      const q = await interpretSentence(env, member, text, today, { explain: true, ...(opts.scope ? { scope: opts.scope } : {}), given: u.do });
      // the engine's own question is a turn in the talk, like the model's
      if (q.kind === "refused" && q.message.endsWith("?")) return { layer: "conversation", talk: { kind: "conversed", text: q.message, via: "engine", reads: [], held: [], steps: 1, asked: true }, sent: u.sent };
      if (q.kind !== "not_understood" && !stuck(q)) return { layer: "quick", quick: q, sent: u.sent };
    }
    sent = { sent: u.sent, passed: "none" in u ? u.why : "do" in u ? `${u.do.capability} was not understood` : "" };
  }
  const open = typeof text === "string" && wayFor(text, opts.history, opts.scope) === "conversation";
  if (open) {
    const t = await talk();
    // the conversation could not be had: the quick reader may still know the one thing that was asked
    if (t.kind === "conversed") return { layer: "conversation", talk: t, ...sent };
  }
  const quick = await interpretSentence(env, member, text, today, { explain: true, ...(opts.scope ? { scope: opts.scope } : {}), ...(opts.previous ? { previous: opts.previous } : {}), ...(opts.model ? { model: opts.model } : {}) });
  if (open || !stuck(quick)) return { layer: "quick", quick, ...sent };
  const t = await talk();
  return t.kind === "conversed" && (t.text !== null || t.reads.length > 0 || t.held.length > 0) ? { layer: "conversation", talk: t, ...sent } : { layer: "quick", quick, ...sent };
}

/** The quick reader did not place it, or it was a question whose one lookup came to nothing (a name it does not have, a page it is not on). A change that was refused is never tried again another way: its reason is the answer. */
function stuck(q: InterpretResult): boolean {
  if (q.kind === "not_understood") return true;
  const cap = "understood" in q && q.understood ? speechFor(q.understood.capability) : undefined;
  if (!cap || cap.write || cap.direct && cap.mustSay) return false;
  if (q.kind === "refused") return ["not_found", "needs_page", "invalid_input"].includes(q.code);
  // it looked in one place and there was nothing: the conversation can look in the others before anybody is told so
  if (q.kind === "read" && q.outcome.status === "ok" && ["memories", "records"].some((k) => { const l = (q.outcome as { result?: Record<string, unknown> }).result?.[k]; return Array.isArray(l) && l.length === 0; })) return true;
  return q.kind === "read" && q.outcome.status === "refused" && ["not_found", "needs_page"].includes((q.outcome as { code: string }).code);
}
