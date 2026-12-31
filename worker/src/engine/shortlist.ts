// THE SHORT LIST (docs/decisions/briefing.md): which of the things The Office can do go with a sentence to the model. All of them, nearly ninety, were about 8,200 tokens with every sentence. Plain code picks the ones whose own words are in what was said; when the model finds that none of them fits, the sentence goes on with the full list, so nothing gets out of reach.
import type { Entry } from "./interpret";
import { speechFor } from "./speech";

export const MOST_ACTIONS = 15;
const DULL = new Set("the a an and or of to for from in on at by with is are be it its this that these those person said say only one what who when which how as if not no than then their they them his her he she you your we our me my i proposed approves approve name named exactly words word give given leave out never always example any all more most per each into over about".split(" "));
const stem = (w: string): string => w.replace(/(?:ing|ers|er|ies|es|ed|s)$/, "");
const stems = (s: string): string[] => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !DULL.has(w)).map(stem);
/** Ways people talk about a thing that its description does not use. The left side is looked for in the sentence; the right side is the start of the actions it speaks for. */
const TALK: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/\b(?:jobs?|mov(?:e|ed|ing)|shift|push|postpone|delay|reschedul|book|schedul|calendar|weekends?|days?|weeks?|done|finish(?:ed)?|complet|start(?:s|ing)?|install|fit(?:ted|ting)?)/i, ["job.", "jobs.", "capacity."]],
  [/\b(?:snags?|loose|scratch\w*|crack\w*|chip\w*|gap|lifting|squeak\w*|crooked)\b/i, ["job.snag"]],
  [/\b(?:weather|rain\w*|dry|wet|storms?|sunny|forecast|outside|degrees|hot|cold)\b/i, ["weather."]],
  [/\b(?:owe[sd]?|owing|outstanding|debtors?|overdue|late|chase)\b/i, ["receivables.", "reports.aged", "party.statement", "payment.reminder", "attention."]],
  [/\b(?:paid|pay|pays|payment|eft|cash|deposit)\b/i, ["payment.", "supplier_payment.", "expense.", "receivables.", "payment.reminder"]],
  [/\b(?:spen[dt]|bought|buy|slip|receipt|fuel|diesel|petrol)\b/i, ["expense.", "expenses.", "reports.spend", "supplier_"]],
  [/\b(?:quot(?:e|es|ed|ation)s?|price|margin|per\s*cent|\d\s*%)/i, ["quotation", "quotes.", "prices.", "reports.margin", "reports.price"]],
  [/\b(?:invoices?|bill(?:ed)?)\b/i, ["invoice.", "supplier_invoice", "receivables.", "party.statement"]],
  [/\b(?:stock|van|store|warehouse|shed|bakkie|rolls?|boxes|sheets?|tins?|count|left)\b/i, ["stock.", "prices.", "goods."]],
  [/\b(?:orders?|deliver(?:y|ed|ies)|arriv)/i, ["purchase_orders.", "goods.", "supplier_"]],
  [/\b(?:remind|to.?do|don'?t forget|list|need to|must)\b/i, ["reminder", "memory.", "payment.reminder"]],
  [/\b(?:remember|note|know about)\b/i, ["memory."]], [/\b(?:leads?|enquir|won|lost)\b/i, ["lead"]], [/\b(?:problem|complain|broken|sticks|warranty|case|fixed)\b/i, ["case"]],
  [/\b(?:van|truck|bakkie|machine|tool|serviced?|hilux)\b/i, ["asset"]], [/\b(?:off|leave|holiday|sick|away|free|available)\b/i, ["timeoff.", "capacity."]],
  [/\b(?:vat|profit|loss|cash ?flow|bank|balance|year|month|sales|best|top|compared?)\b/i, ["vat.", "ledger.", "reports."]], [/\b(?:open|show|take me|go to|page)\b/i, ["page.", "records."]],
  [/\b(?:used?|took|taken)\b/i, ["stock.issue", "stock.transfer"]], [/\b(?:received?|came|got)\b/i, ["goods.", "payment.record", "lead."]], [/\b(?:charge|cost|need)\b/i, ["prices.", "stock.", "reminders."]], [/\bwho\b/i, ["parties.", "part", "capacity."]], [/\b(?:call|phone|ring|at \d|am|pm)\b/i, ["reminder."]],
  [/\b(?:attention|look at|urgent|forgotten|worried)\b/i, ["attention."]], [/\b(?:customer|client|supplier|phone|email|address|number)\b/i, ["part", "business.profile"]],
];
/** The actions that go with [said], best first. [always] are kept whatever the words. */
export function shortlist(entries: readonly Entry[], said: string, always: readonly string[] = [], most = MOST_ACTIONS): Entry[] {
  const words = new Set(stems(said)), scored = entries.map((e, i) => {
    let n = always.includes(e.id) ? 100 : 0;
    for (const [re, ids] of TALK) if (ids.some((x) => e.id.startsWith(x)) && re.test(said)) n += 3;
    const own = new Set([...stems(e.id.replace(/[._]/g, " ")), ...stems(speechFor(e.id)?.tryIt?.say ?? "")]), told = new Set(stems(e.describes));
    for (const w of words) n += own.has(w) ? 2 : told.has(w) ? 1 : 0;
    return { e, n, i };
  });
  return scored.filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, most).map((x) => x.e);
}
