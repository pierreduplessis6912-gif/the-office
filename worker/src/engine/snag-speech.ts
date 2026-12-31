// SNAGS, SAID (docs/decisions/snags.md): "Koos has a loose strip at the door, it needs one trim", "Koos's snag is fixed", "fix the snag at Ward on Friday". Declared as data like every other entry (speech.ts). What it needs is found on the business's own list, or kept in the person's words; which of two products is meant is asked. Everything is only proposed.
import { near } from "./names";
import { TOLD_NOT, theJob } from "./job-speech";
import { allJobs, type JobView } from "./jobs";
import { packOf, soldWhole } from "./quote-draft";
import { findOnShelf } from "./shelf";
import { snagsNow, type SnagNow } from "./snag-needs";
import { dayName, numberSaid } from "./spoken-days";
import { askInstead, withNote, type BuildContext, type Speech } from "./speech";
import { itemProfile } from "./stock";
import type { SnagNeed } from "./jobs";

type Values = Record<string, string | number | boolean>;
const ask = (m: string) => askInstead("invalid_input", m), no = (m: string) => askInstead("not_found", m), asked = (x: object): x is ReturnType<typeof askInstead> => "askInstead" in x;
const ASKS = /^\s*(?:what|which|who|when|where|how|is|are|do|does|did|has|have|can|could|should)\b|\?\s*$/i;
const WRONG = /\bsnags?\b|\b(?:loose|scratch|scratched|crack|cracked|chipped|chip|gap|damaged|lifting|lifted|squeak\w*|broken|bubble\w*|peel\w*|crooked|come off|came off|coming off)\b/i;
const FIXED = /\b(?:fixed|sorted|sorted out|put right|done|finished|closed?|repaired)\b/i;
const WHO = { customer: "whose job it is, as the person said it, only if they said", job: "which work it is, in the person's words, only if they said" }, SLOTS = { customer: { kind: "customer", param: "partyId", optional: true }, job: { kind: "text", param: "job", max: 120, optional: true } } as const;

/** The job a snag is on: an open one, or the last one that was finished for them. */
async function snagJob(v: Values, c: BuildContext): Promise<{ one: JobView } | ReturnType<typeof askInstead>> {
  if (v.customer === undefined && c.scope?.kind === "job") { const here = (await allJobs(c.env, { id: c.scope.id, status: "any" }, c.today))[0]; if (here && here.status !== "cancelled") return { one: here }; }
  const open = await theJob(v, c); if ("one" in open || typeof v.customer !== "number") return open;
  if ((await allJobs(c.env, { status: "open", partyId: v.customer }, c.today)).length) return open;   // which of their open ones was asked already
  const words = String(v.job ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2), all = (await allJobs(c.env, { status: "done", partyId: v.customer }, c.today)).reverse(), fit = words.length ? all.filter((j) => words.some((w) => near(w, [{ id: j.id, name: j.description }]).sure.length > 0)) : all;
  if (!all.length) return no(`${c.names.customer ?? "That customer"} has no job, so there is nothing to note a snag on.`); if (fit.length === 1) return { one: fit[0] };
  return ask(`Which job is it: ${(fit.length ? fit : all).slice(0, 4).map((j) => j.description).join(", ")}?`);
}
/** "one trim and two boxes of the oak": each with how many, on the list when exactly one product fits. */
async function needsSaid(said: string, c: BuildContext): Promise<{ needs: SnagNeed[]; own: string[] } | ReturnType<typeof askInstead>> {
  const needs: SnagNeed[] = [], own: string[] = [], whole = c.whole.toLowerCase();
  for (const part of said.split(/\s*(?:[,;]|\band\b|\bplus\b)\s*/i)) {
    const m = /^(?:(?:about|maybe|just|only|another|some|the|his|her)\s+)*(?:(\d+(?:[.,]\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve|half a)\s+)?(.+)$/i.exec(part.trim()); if (!m) continue;
    const words = m[2].replace(/^(?:more|extra|new|of|the)\s+/i, "").replace(/[.\s]+$/, ""); if (words.length < 3) continue;
    if (!words.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2).some((w) => whole.includes(w))) continue;   // the model may only repeat what was said
    const n = m[1] === undefined || /^an?$/i.test(m[1]) ? 1 : /^half/i.test(m[1]) ? 0.5 : numberSaid(m[1]) ?? Number(m[1].replace(",", ".")), unit = /^(box|roll|tub|length|pack|tin|bag|sheet|m2|metres?|square metres?|m²|litres?)(?:s|es)?\s+(?:of\s+)?(.+)$/i.exec(words), name = unit ? unit[2] : words;
    const f = await findOnShelf(c.env, name.toLowerCase().slice(0, 100), true), sure = f.sure && (f.ids.length === 1 || f.named === 1) ? f.ids.slice(0, 1) : [];   // a word guessed by its sound stays in the person's own words
    if (!sure.length && f.sure && f.ids.length > 1 && !/\b(?:any|just write it down|another one|none of (?:them|those))\b/i.test(c.text)) { const names = []; for (const id of f.ids.slice(0, 4)) names.push((await itemProfile(c.env, id))?.name ?? ""); return ask(`Which ${name} does it need: ${names.filter(Boolean).join(", ")}${f.ids.length > 4 ? ", or another one" : ""}?`); }
    const i = sure.length ? await itemProfile(c.env, sure[0]) : null; if (!i || i.card.tracksLots || i.card.tracksSerials || i.card.components.length) { needs.push({ words: `${words.charAt(0).toUpperCase()}${words.slice(1)}`.slice(0, 80), quantityMilli: Math.round(n * 1000) }); own.push(words); continue; }
    // "one" of what is only sold by the box is a box; metres are metres
    const pack = packOf(i), metres = unit !== null && /^(?:m2|m²|metre|square)/i.test(unit[1]), byPack = pack !== null && !metres && (unit ? pack.name.toLowerCase().startsWith(unit[1].toLowerCase()) : soldWhole(pack.name));
    needs.push({ itemId: i.id, quantityMilli: Math.max(1, Math.round(byPack ? (n * pack.factorMicro) / 1000 : n * 1000)) });
  }
  return { needs: needs.filter((x, k) => needs.findIndex((y) => y.itemId === x.itemId && y.words?.toLowerCase() === x.words?.toLowerCase()) === k), own };
}
/** The one open snag that is meant, or which one is asked. */
async function theSnag(v: Values, c: BuildContext): Promise<{ one: SnagNow } | ReturnType<typeof askInstead>> {
  const all = (await snagsNow(c.env, c.today)).filter((s) => (typeof v.customer === "number" ? s.partyId === v.customer : c.scope?.kind === "job" ? s.jobId === c.scope.id : c.scope?.kind === "party" ? s.partyId === c.scope.id : true)), who = c.names.customer;
  if (!all.length) return no(who ? `${who} has no open snag, so nothing was changed.` : "There is no open snag, so nothing was changed."); if (all.length === 1) return { one: all[0] };
  const said = c.whole.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3), fit = all.filter((s) => said.some((w) => s.note.toLowerCase().includes(w))); if (fit.length === 1) return { one: fit[0] };
  return ask(`Which snag is it: ${all.slice(0, 4).map((s) => (who ? s.note : `${s.note} at ${s.customer}`)).join(", ")}?`);
}

export const SNAG_SPEECH: readonly Speech[] = [
  { id: "job.snag_raise", describes: "Note a SNAG on a job: something small that is wrong with work that was done and still has to be put right (loose, scratched, a gap), and what it needs to fix it (it is only proposed; a person approves it).", notWhen: [ASKS, TOLD_NOT, FIXED], mustSay: WRONG,
    arguments: { ...WHO, note: "what is wrong, in a few of the person's words, without what it needs (loose strip at the door)", needs: "what it takes to fix it with how many, copied from the sentence (one trim; two boxes of the oak), only if the person said" },
    slots: { ...SLOTS, note: { kind: "text", param: "note", max: 200 }, needs: { kind: "text", param: "needs", max: 200, optional: true } },
    write: { build: async (v, c) => {
      const j = await snagJob(v, c); if (asked(j)) return j; const n = v.needs === undefined ? { needs: [], own: [] } : await needsSaid(String(v.needs), c); if (asked(n)) return n;
      const note = String(v.note).trim().replace(/^(?:a|an|the)\s+/i, "").replace(/[.\s]+$/, ""), p = { jobId: j.one.id, note: `${note.charAt(0).toUpperCase()}${note.slice(1)}`, ...(n.needs.length ? { needs: n.needs } : {}) };
      return withNote(p, n.own.length ? ` ${n.own.join(" and ")} ${n.own.length === 1 ? "is" : "are"} not on your list, so I wrote it down in your words.` : n.needs.length ? "" : " If it needs something, say what.");
    } } },
  { id: "job.snag_close", describes: "A SNAG is fixed, sorted, put right (it is only proposed; a person approves it). Never for a whole job that is done.", notWhen: [ASKS, TOLD_NOT, /\b(?:not|isn'?t|hasn'?t|nearly|almost|until|when|before|once|if|will|to be|must|need)\b/i], mustSay: /\bsnags?\b.*\b(?:fixed|sorted|put right|done|finished|closed|repaired)\b|\b(?:fixed|sorted|put right|finished|closed?|repaired)\b.*\bsnags?\b/i,
    arguments: { customer: WHO.customer }, slots: { customer: SLOTS.customer },
    write: { build: async (v, c) => { const s = await theSnag(v, c); return asked(s) ? s : { jobId: s.one.jobId, snagId: s.one.snagId }; } } },
  { id: "job.snag_change", describes: "The DAY somebody goes to fix a SNAG (it is only proposed; a person approves it). Never for moving a whole job.", notWhen: [ASKS, TOLD_NOT], mustSay: /\bsnags?\b/i,
    arguments: { customer: WHO.customer, when: "the words about the day, copied exactly from the sentence; never work out a date" }, slots: { customer: SLOTS.customer, when: { kind: "days", optional: true } },
    write: { build: async (v, c) => {
      const s = await theSnag(v, c); if (asked(s)) return s; const d = c.days; if (d?.ask) return ask(d.ask); if (d?.days.none) return { jobId: s.one.jobId, snagId: s.one.snagId, on: null }; if (d?.days.on === undefined) return ask("Which day should it be fixed?");
      const wait = s.one.needs.filter((n) => n.stands !== "here").map((n) => n.name); return withNote({ jobId: s.one.jobId, snagId: s.one.snagId, on: d.days.on }, ` ${dayName(d.days.on)}.${wait.length ? ` Not here yet: ${wait.join(", ")}.` : ""}`);
    } } },
];
