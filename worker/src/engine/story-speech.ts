// The words for the reads behind open questions (story-capability.ts) and for searching everything recorded: declared as data like every other entry (speech.ts), run by the same runner.
import { nearParties } from "./names";
import { invokeRead } from "./operations";
import { OPENS, PAPERS } from "./page-keys";
import { askInstead, type Speech } from "./speech";
import { PERIOD_WORDS, SALES_SORTS } from "./story";

/** Only a sentence that asks for a page to be opened opens one. */
const OPEN_WORDS = /\b(?:open|go to|go back to|take me|bring up|pull up|show me|let me see|see the|jump to)\b/i;
const PERIOD_SAYS = `one of ${PERIOD_WORDS.join(", ")}, only if the person said or clearly meant one`;
interface Hit { ref: { kind: string; id: number }; title: string; who: string; where?: string }
/** A looser hit has to START a word of what is shown ("merwe" never means Builders Warehouse through "der"); a document may hold the word on one of its lines, which is not shown. */
const starts = (x: Hit, w: string): boolean => x.ref.kind === "document" || `${x.title} ${x.who} ${x.where ?? ""}`.toLowerCase().split(/[^a-z0-9]+/).some((p) => p.startsWith(w));
/** The kind of record a sentence asks for, in the words of finder.ts. */
const KINDS_SAID: ReadonlyArray<readonly [RegExp, string]> = [[/\binvoices?\b/i, "invoices"], [/\b(?:quotes?|quotations?)\b/i, "quotes"], [/\bpayments?\b/i, "payments"], [/\bcredit notes?\b/i, "credits"], [/\borders?\b/i, "orders"], [/\bbills?\b/i, "bills"], [/\bjobs?\b/i, "jobs"], [/\bdeliver(?:y|ies)\b/i, "deliveries"], [/\bexpenses?\b/i, "expenses"]];
export const STORY_SPEECH: readonly Speech[] = [
  { id: "reports.spend", tryIt: { say: "How much did we spend at Builders this month?", after: "supplier" }, describes: "How much the business SPENT, by supplier, for a period: bills and paid expenses together (\"how much did we spend at Builders this month?\", \"where does our money go?\"). This month when no period is said.",
    arguments: { supplier: "the supplier's or shop's name, only if the person gave one", period: PERIOD_SAYS }, slots: { supplier: { kind: "supplier", optional: true }, period: { kind: "period", optional: true } } },
  { id: "party.statement", tryIt: { say: "Make a statement for Naidoo Interiors", after: "invoice" }, describes: "A customer's STATEMENT of account: every invoice, credit and payment with the balance, ready to open as a PDF (\"generate a statement for Bon Hotel\"). The last three months when no period is said.",
    arguments: { customer: "the customer's name as the person said it", period: PERIOD_SAYS }, slots: { customer: { kind: "customer", param: "partyId" }, period: { kind: "period", optional: true } } },
  { id: "page.open", anyOf: ["party.read", "job.read"], tryIt: { say: "Open the debtors page" }, describes: "OPEN a page of the app for the person, only when they ask to open it, go to it or be taken to it (\"open the debtors page\", \"take me to the bank\", \"open Dube\", \"open invoice 8\"). Not for a question that wants an answer.",
    arguments: { page: `a list or room, one of: ${Object.entries(OPENS).map(([k, w]) => `${k} (${w})`).join(", ")}; debtors is everybody who owes the business`, who: "the customer's or supplier's name, only to open that one's own page", paper: `one of ${Object.keys(PAPERS).join(", ")}, only with its number`, number: "the paper's number, only if the person said it" },
    slots: { page: { kind: "enum", param: "page", values: Object.keys(OPENS), optional: true }, who: { kind: "party", param: "partyId", optional: true }, paper: { kind: "enum", param: "paper", values: Object.keys(PAPERS), optional: true }, number: { kind: "whole", min: 1, max: 9_999_999, optional: true } },
    mustSay: OPEN_WORDS, outcome: "opened",
    direct: async (v, { env, member, text }) => {
      // "take me to Mrs Adams" is said on the way to the car: where she is, when that is known (docs/decisions/on-the-map.md); her page when it is not, or when a page was said
      if (typeof v.who === "number" && v.paper === undefined && /\b(?:take|drive|navigate|get|bring|direct) (?:me|us) to\b/i.test(text) && !/\b(?:page|record|details|account|file|profile)\b/i.test(text)) { const at = await invokeRead(env, member, "place.find", { partyId: v.who }); if (at.status === "ok" && ((at.result as { places?: unknown[] }).places ?? []).length > 0) return at; }
      const ask = v.paper !== undefined && v.number !== undefined ? { paper: v.paper, number: v.number } : v.who !== undefined ? { partyId: v.who } : v.page !== undefined ? { page: v.page } : null;
      return ask === null ? askInstead("invalid_input", "Say which page to open, for example the debtors, the bank, a customer, or invoice 8.") : invokeRead(env, member, "page.open", ask as Record<string, unknown>);
    } },
  { id: "payment.reminder", tryIt: { say: "Send Naidoo Interiors a payment reminder", after: "invoice" }, describes: "Write a message to a CUSTOMER asking them to PAY what they owe, ready for the person to check and send (\"send him a reminder\", \"remind Dube to pay\", \"chase them for the money\"). It goes to the customer: it is NOT a to-do for the person themselves (reminder.add is).",
    arguments: { customer: "the customer's name, only if the person said one; leave it out for him, her or them on the page they are on" }, slots: { customer: { kind: "customer", param: "partyId", optional: true } },
    notWhen: [/\b(?:remind|send) (?:me|us|myself)\b/i], outcome: "ready",
    direct: async (v, { env, member, scope }) => {
      const on = scope?.kind === "invoice" || scope?.kind === "document" ? { documentId: scope.id } : scope?.kind === "customer" ? { partyId: scope.id } : null;
      const ask = v.customer === undefined ? on : { partyId: v.customer as number };
      return ask === null ? askInstead("needs_page", "Say which customer, or open their invoice and ask again from there.") : invokeRead(env, member, "payment.reminder", ask);
    } },
  { id: "reports.product_sales", describes: "What SOLD, by product, and the margin on each, for a period, and against the same days a year before (\"compare this year's vinyl sales to last year\", \"our top sellers by margin\"). This year so far when no period is said.",
    arguments: { product: "a word or two for the products wanted (vinyl, skirting), only if the person said", period: PERIOD_SAYS, compare: "year_before, only if the person wants it held against last year or the year before", sort: `what to rank by: one of ${SALES_SORTS.join(", ")}; margin when they say margin or profit` },
    slots: { product: { kind: "text", param: "words", max: 80, optional: true }, period: { kind: "period", optional: true }, compare: { kind: "enum", param: "compare", values: ["year_before"], optional: true }, sort: { kind: "enum", param: "sort", values: SALES_SORTS, optional: true } } },
  { id: "party.story", describes: "The STORY with one customer or supplier: when we last bought from them or sold to them, whether it has gone quiet, notes and messages about them, their price moves, bad deliveries and who supplies the same things now. Use it for why we stopped using a supplier, what happened with somebody, what the person's problem or gripe with them is, or when we last dealt with them.",
    arguments: { who: "the customer's or supplier's name as the person said it" }, slots: { who: { kind: "party", param: "partyId" } } },
  { id: "records.find", anyOf: ["party.read", "job.read"], describes: "SEARCH everything recorded for a person, a place or a thing half remembered: a customer by where they live or what was done for them, a document by its number, amount or a word on it (\"the customer in the golf estate\", \"that invoice for R345\"). Give only the telling words, not the whole sentence.",
    arguments: { words: "one to four telling words to look for, such as a place, a name, a product, a number or an amount (golf estate)" }, slots: { words: { kind: "text", param: "text", max: 80 } },
    // every word first; when nothing holds them all, whatever holds one of them, and the answer says it is only that
    direct: async (v, { env, member, text: sentence }) => {
      const text = String(v.words), whole = await invokeRead(env, member, "records.find", { text, limit: 10 });
      if (whole.status !== "ok") return whole;
      const none = (whole.result as { records: unknown[] }).records.length === 0, kind = KINDS_SAID.find(([re]) => re.test(sentence))?.[1];
      // the words are somebody's name ("a plumbing store" is Pierre's Plumbing): everything of theirs, of the kind that was asked for, not only what happens to hold every word
      const words1 = kind ? text.replace(KINDS_SAID.find(([, k]) => k === kind)![0], " ") : text;
      if ((kind || none) && words1.trim() && (await invokeRead(env, member, "parties.find", { name: words1.trim() })).status === "ok") {
        const who = (await nearParties(env, words1)).sure;
        if (who.length === 1) { const theirs = await invokeRead(env, member, "records.find", { party: who[0].id, ...(kind ? { kind } : {}), limit: 20 }); if (theirs.status === "ok" && (theirs.result as { records: unknown[] }).records.length > 0) return { status: "ok", result: { ...(theirs.result as object), everythingOf: who[0].name, ...(kind ? { only: kind } : {}) } }; }
      }
      if (!none) return { status: "ok", result: { ...(whole.result as object), holdingEveryWord: text, note: "Only the records that hold every one of these words. There may be others: never say these are the only ones." } };
      const words = [...new Set(text.toLowerCase().split(/\s+/).filter((w) => w.length >= 4).map((w) => w.replace(/s$/, "")))]; if (words.length === 0) return whole;
      const seen = new Map<string, unknown>();
      for (const w of words.slice(0, 4)) { const r = await invokeRead(env, member, "records.find", { text: w, limit: 5 }); if (r.status === "ok") for (const x of (r.result as { records: Hit[] }).records) if (starts(x, w)) seen.set(`${x.ref.kind}${x.ref.id}`, x); }
      return { status: "ok", result: { ...(whole.result as object), records: [...seen.values()].slice(0, 10), onlySomeWords: seen.size > 0 } };
    } },
];
