// SAID IN THE MOMENT (docs/decisions/orb-moments.md): a person lets off steam about a customer or supplier ("can you believe Builders didn't order that item, it's the second time"). That is often the real reason behind a later decision, and it used to be
// lost. The Office hears it, OFFERS to keep it, and only on a yes keeps the person's own words, word for word, against that customer or supplier. Only the person who said it ever sees it. When it matters again (a new order, "why did we stop") their words
// come back with the date and with what has happened since. Nothing here says how anybody felt: no label, no score, only what was said and what the records show.
import type { Env } from "../types";
import { openProblems } from "./deliveries";
import { grounded } from "./explain";
import { addMemory } from "./facts";
import { memoriesAbout, MOMENT_CHANNEL } from "./memory";
import { invokeRead, type Member } from "./operations";
import type { EnginePermission } from "./permissions";
import type { ViewerContext } from "./records";

/** Sounds like letting off steam rather than asking or telling. It only decides which layer hears it; it is never stored. */
export const VENTS = /\b(?:can you believe|sick of|fed up|had (?:it|enough)|never again|(?:second|third|fourth|umpteenth) time|always late|let (?:me|us) down|cost(?:ing|s)? (?:me|us) (?:money|time|a)|wast(?:e|ed|ing) (?:my|our) time|(?:won'?t|will not|not going to) (?:let|use|buy|order|deal|work)|done with|useless|pathetic|what a joke|messed (?:me|us|it) (?:around|about|up)|driving me)\b/i;

export const OFFER_TOOL = {
  "words.offer": { describes: "The owner is LETTING OFF STEAM about a customer or supplier who let them down: not a question, not an instruction. Call this straight away, before any other tool. The Office then says your one sentence and offers to keep the owner's own words against that customer or supplier.",
    arguments: { who: "the customer's or supplier's name as the owner said it", side: "supplier or customer: which they are in this story", reply: "ONE short, human sentence that shows you heard what happened. No question, no advice, no figure, do not take sides against them and never say how the owner feels" } },
} as const;

const OFFER = /Shall I keep that against (.{1,120}), in your own words\?$/;
export const offerText = (reply: string, name: string): string => `${reply} Only you would see it. Shall I keep that against ${name}, in your own words?`;
const YES = /^\s*(?:yes|yeah|yep|yup|ja|sure|ok|okay|please|do it|keep it|go ahead|definitely|for sure)\b/i;
const NO = /^\s*(?:no|nope|nah|nee|leave it|don'?t|not now|never ?mind|forget it|skip it)\b/i;
interface Turn { role: "person" | "office"; text: string }
const same = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

async function find(env: Env, member: Member, name: string, role?: string): Promise<Array<{ id: number; name: string }>> {
  const r = await invokeRead(env, member, "parties.find", { name, ...(role ? { role } : {}) });
  const list = r.status === "ok" ? (r.result as { parties: Array<{ id: number; name: string }> }).parties : [], exact = list.filter((p) => same(p.name, name));
  return exact.length > 0 ? exact : list;
}

/** What the model asked to offer, as the engine will say it; or what the model is told instead. The name has to be one the person said, and has to be somebody on file. */
export async function offer(env: Env, member: Member, args: Record<string, unknown>, question: string, history: readonly Turn[]): Promise<{ say: string } | { told: string }> {
  const who = typeof args.who === "string" ? args.who.trim().slice(0, 80) : "", heard = `${question} ${history.map((t) => t.text).join(" ")}`.toLowerCase();
  if (!who || !who.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length >= 3 && heard.includes(w))) return { told: "Tool result: the owner did not name them. Answer in one or two sentences without offering to keep anything." };
  const side = args.side === "customer" || args.side === "supplier" ? args.side : undefined;
  let fits = await find(env, member, who, side); if (fits.length === 0 && side) fits = await find(env, member, who);
  if (fits.length === 0) return { told: `Tool result: nobody called ${who} is on file, so there is nobody to keep it against. Say so kindly in one or two sentences.` };
  if (fits.length > 1) return { say: `Which one is that: ${fits.slice(0, 4).map((p) => p.name).join(" or ")}?` };
  const reply = typeof args.reply === "string" ? args.reply.replace(/\s+/g, " ").trim() : "";
  const fine = reply.length > 0 && reply.length <= 160 && !/[?{}[\]]/.test(reply) && grounded(reply, { question }) && !/\b(?:angry|upset|frustrat|annoyed|emotion|feel)/i.test(reply);
  return { say: offerText(fine ? (/[.!]$/.test(reply) ? reply : `${reply}.`) : "I hear you.", fits[0].name) };
}

/** The person's answer to that offer, taken by the engine and not by a model: yes keeps THEIR words exactly as they said them, no keeps nothing. Null when this is not an answer to an offer. */
export async function answerOffer(env: Env, member: Member, answer: string, history: readonly Turn[]): Promise<{ say: string; memoryId?: number } | null> {
  const last = history[history.length - 1], m = last?.role === "office" ? OFFER.exec(last.text.trim()) : null;
  if (!m) return null;
  if (NO.test(answer)) return { say: "Fine, nothing was kept." };
  if (!YES.test(answer) || answer.length > 60) return null;
  // what they said just before the offer; when The Office first had to ask which one was meant, what they said before that
  const n = history.length, asked = n >= 4 && history[n - 3].role === "office" && /^Which one is that:/.test(history[n - 3].text), words = history[asked ? n - 4 : n - 2];
  const who = (await find(env, member, m[1])).filter((p) => same(p.name, m[1]));
  if (!words || words.role !== "person" || who.length !== 1) return { say: "I could not keep that just now. Nothing was kept." };
  const made = await addMemory(env, { text: words.text, kind: "note", subject: { kind: "party", id: who[0].id }, channel: MOMENT_CHANNEL }, { actorEmail: member.email, contract: "converse.moment", contractVersion: 1 });
  return { say: `Kept against ${who[0].name}, for your eyes only. I will bring it up when you deal with them again.`, memoryId: made.memoryId };
}

/** The day it was said on the business's own clock (SAST): said just after midnight is said today, not yesterday. */
export const dayOf = (at: string): string => { const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : `${at.replace(" ", "T")}Z`); return Number.isNaN(t) ? at.slice(0, 10) : new Date(t + 2 * 3_600_000).toISOString().slice(0, 10); };

/** What the records show since that day: the facts beside the words. */
export async function sinceThen(env: Env, partyId: number, on: string): Promise<{ boughtFromThemTimes: number; soldToThemTimes: number; badDeliveriesStillOpen: number }> {
  const rows = (await env.OFFICE_DB.prepare("SELECT d.kind, COUNT(*) AS n FROM eng_document d WHERE d.party_id = ? AND d.issued_on > ? AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.document_id = d.id) GROUP BY d.kind").bind(partyId, on).all<{ kind: string; n: number }>()).results ?? [];
  const of = (...k: string[]) => rows.filter((r) => k.includes(r.kind)).reduce((t, r) => t + Number(r.n), 0), name = (await env.OFFICE_DB.prepare("SELECT 1 AS ok FROM eng_document WHERE party_id = ? AND kind = 'purchase_order' LIMIT 1").bind(partyId).first<{ ok: number }>()) !== null;
  let bad = 0; if (name) for (const p of await openProblems(env)) { const d = await env.OFFICE_DB.prepare("SELECT party_id FROM eng_document WHERE id = ?").bind(p.orderId).first<{ party_id: number }>(); if (d?.party_id === partyId && p.receivedOn > on) bad += 1; }
  return { boughtFromThemTimes: of("supplier_invoice", "expense"), soldToThemTimes: of("invoice"), badDeliveriesStillOpen: bad };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayWords = (iso: string): string => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const times = (n: number, one: string, many: string): string => (n === 0 ? `no ${many}` : n === 1 ? `one ${one}` : `${n} ${many}`);
/** The cards on which a person's own words come back: a new order to a supplier, a new quotation to a customer. */
const WHERE: Record<string, { party: string; supplier: boolean }> = { "engine.purchase_order.create": { party: "supplierId", supplier: true }, "engine.quotation.create": { party: "partyId", supplier: false } };
export async function saidBefore(env: Env, type: string, payload: Record<string, unknown>, perms: ReadonlySet<EnginePermission>, email: string | null | undefined): Promise<string[]> {
  const at = WHERE[type], id = at ? payload[at.party] : undefined;
  if (!at || !email || typeof id !== "number") return [];
  const viewer: ViewerContext = { perms, available: new Set(), email };
  const newest = (await memoriesAbout(env, viewer, email, { kind: "party", id })).find((m) => m.channel === MOMENT_CHANNEL && m.author === email);
  if (!newest) return [];
  const on = dayOf(newest.at), s = await sinceThen(env, id, on), text = newest.text.length > 220 ? `${newest.text.slice(0, 219)}…` : newest.text;
  return [`On ${dayWords(on)} you said: “${text}”`, at.supplier ? `Since then: ${times(s.boughtFromThemTimes, "purchase from them", "purchases from them")}, ${times(s.badDeliveriesStillOpen, "bad delivery still open", "bad deliveries still open")}.` : `Since then: ${times(s.soldToThemTimes, "invoice to them", "invoices to them")}.`];
}
