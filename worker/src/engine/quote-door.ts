// WHAT A CUSTOMER SEES AND MAY SAY BEHIND THE LINK TO A QUOTATION (docs/decisions/quote-page.md). The link, its share and its end are print-door.ts's; this makes the page's content (../quote-page.ts draws it) and takes the one thing a customer can do there: say which option they would like.
// THEIR CHOICE CHANGES NOTHING. It is recorded as their word (quotation.chosen, no actor), and an ordinary held quotation.accept waits for somebody in the business to approve it. One choice a quotation. Nothing here ever holds a cost, a margin, a product number or who made the link.
import type { Env } from "../types";
import { proposeCapability } from "../capability-contract";
import { currentBrand } from "./brand";
import { currentCard } from "./card";
import { businessToday } from "./capabilities";
import { noteChosen } from "./facts";
import { depositOf } from "./deposit";
import { documentTotals, lineNetMinor } from "./money";
import type { PrintModel } from "./print";
import { rand } from "./print";
import { quotationLines, quotationSummary } from "./quotations";
import { chosenOn, offerOf, optionName } from "./quote-other";
import { shownPhotos, showFile, type QuotePhoto } from "./quote-photos";
import { madeOf } from "./quote-reopen";
import { lineWords } from "./spoken-quote";
import { wonWaiting } from "./won";

export interface OfferPhoto { n: number; kind: QuotePhoto["kind"]; caption: string }
export interface OfferOption { name: string; lines: Array<{ what: string; much: string; amount: string }>; net: string; tax: string | null; total: string; deposit: { percent: number; now: string; rest: string } | null; photos: OfferPhoto[] }
export interface OfferPage { title: string; from: string; to: string; contact: string; phone: string | null; terms: string | null; accent: string; meta: Array<[string, string]>; options: OfferOption[]; state: "open" | "chosen" | "accepted" | "replaced" | "over"; chosen: number | null }

export async function offerPage(env: Env, documentId: number, m: PrintModel): Promise<OfferPage | null> {
  const q = await quotationSummary(env, documentId); if (!q) return null;
  const lines = await quotationLines(env, documentId), offer = await offerOf(env, documentId), chosen = await chosenOn(env, documentId), all = [...offer.photos, ...(offer.other?.photos ?? [])], may = new Set((await shownPhotos(env, all)).map((p) => p.photoId));
  const both = [{ lines, made: await madeOf(env, documentId, lines.length), photos: offer.photos, from: 0 }, ...(offer.other ? [{ ...offer.other, photos: offer.other.photos ?? [], from: offer.photos.length }] : [])];
  // the one that was taken may be a version of its own (quote-other.ts): this page then says so
  const next = q.supersededBy === null ? null : await quotationSummary(env, q.supersededBy), taken = q.status === "accepted" || next?.status === "accepted";
  const state = taken ? "accepted" : q.status === "superseded" ? "replaced" : chosen ? "chosen" : q.validUntil !== null && q.validUntil < businessToday() ? "over" : "open";
  return {
    title: m.subtitle ? `${m.title} ${m.subtitle}` : m.title, from: m.business.name, to: m.to?.lines[0] ?? "", contact: m.brand.contact, phone: await tellOn(env), terms: m.brand.terms, accent: m.brand.accent, meta: m.meta.filter(([k]) => k === "Issued" || k === "Valid until" || k === "Reference"),
    options: both.map((o) => {
      const t = documentTotals(o.lines), d = depositOf(o.lines, q.depositPercent);
      return { name: optionName(o, both.length > 1 ? both[both.indexOf(o) === 0 ? 1 : 0] : null), lines: o.lines.map((l) => ({ what: l.description, much: lineWords({ description: l.description, quantityMilli: l.quantityMilli, unit: l.unit, unitPriceMinor: l.unitPriceMinor }, rand(l.unitPriceMinor)), amount: rand(lineNetMinor(l.quantityMilli, l.unitPriceMinor)) })), net: rand(t.netMinor), tax: t.taxMinor > 0 ? rand(t.taxMinor) : null, total: rand(t.grossMinor), deposit: d ? { percent: d.percent, now: rand(d.grossMinor), rest: rand(d.restMinor) } : null, photos: o.photos.map((p, i) => ({ n: o.from + i, kind: p.kind, caption: p.caption, id: p.photoId })).filter((p) => may.has(p.id)).map(({ id: _id, ...p }) => p) };
    }),
    state, chosen: chosen?.option ?? (taken && q.status === "accepted" ? 1 : null),
  };
}

/** The number a customer can tell on WhatsApp: the one on the business card, or else the one on its papers. */
async function tellOn(env: Env): Promise<string | null> { return (await currentCard(env)).whatsapp ?? (await currentBrand(env)).phone ?? null; }

/** The file of the [n]th photo on the quotation, while it may still be shown. */
export async function offerPhoto(env: Env, documentId: number, n: number): Promise<string | null> {
  const o = await offerOf(env, documentId), p = [...o.photos, ...(o.other?.photos ?? [])][n];
  return p && (await shownPhotos(env, [p])).length ? showFile(env, p.photoId) : null;
}

/** Who said yes, and to what, while it still waits for approval: the words for the owner's phone (push.ts). */
export async function saidYes(env: Env, documentId: number): Promise<{ customer: string; taken: string | null; number: number } | null> {
  const y = (await wonWaiting(env, businessToday())).find((w) => w.what === "said_yes" && w.id === documentId);
  return y ? { customer: y.customer, taken: y.taken, number: y.number } : null;
}

/** The customer says which one they would like. Said twice, or on a quotation that no longer stands, nothing more happens. */
export async function chooseOption(env: Env, documentId: number, shareId: string, option: number): Promise<boolean> {
  const q = await quotationSummary(env, documentId), { other } = await offerOf(env, documentId);
  if (!q || q.status !== "open" || (option !== 1 && !(option === 2 && other)) || (q.validUntil !== null && q.validUntil < businessToday()) || (await chosenOn(env, documentId))) return false;
  const said = `[from the customer's page] They would like ${other ? `option ${option}` : "to go ahead"} on quotation #${q.number ?? q.id}`;
  const held = await proposeCapability(env, { capability: "quotation.accept", payload: { quotationId: documentId, ...(other ? { option } : {}) }, transcript: said, source: "customer", interpreter: "customer-page" });   // no member: nobody here asked for it, and somebody who may accept quotations approves it
  await noteChosen(env, { documentId, shareId, option: option as 1 | 2, actionId: held.status === "held" ? held.actionId : null }, { actorEmail: null, contract: "document.share", contractVersion: 1 });
  return true;
}
