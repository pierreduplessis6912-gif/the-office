// ONE paper over several pages (docs/decisions/papers.md, section 5): what separate readings of its pages say together, and a page photographed after its card was made. What a person already corrected on the card always stands: a new page only
// adds its lines, fills what is still empty, and brings the printed total, which stands on the last page.
import type { Env } from "../types";
import { joinWho } from "./contact-card";
import { EngineError } from "./errors";
import { orderProgress } from "./purchasing";
import { matchLine, MAX_LINES, MAX_PAGES, type PaperInput, type PaperLine, type PaperStart } from "./papers";

const WHOLE = "As on the paper";
/** A paper that shows a total but no lines still has that one amount. */
export function asPaper(r: PaperStart): PaperStart {
  const total = r.printedTotalMinor ?? 0;
  return (r.lines ?? []).length === 0 && total > 0 && (r.what === "slip" || r.what === "bill") ? { ...r, lines: [{ description: WHOLE, quantityMilli: 1000, unit: "", unitPriceMinor: total, amountMinor: total }] } : r;
}
const together = (a: PaperLine[], b: PaperLine[]): PaperLine[] => (b.length ? [...a.filter((l) => l.description !== WHOLE), ...b] : a);
/** Every value of [a] that is empty takes [b]'s. */
function fill<T extends object>(a: T, b: PaperStart): T {
  const out = { ...a } as Record<string, unknown>;
  for (const [k, v] of Object.entries(b)) if (!["who", "lines", "printedTotalMinor", "what", "taxInvoice"].includes(k) && (out[k] === undefined || out[k] === "") && v !== "") out[k] = v;
  if (b.taxInvoice === "yes") out.taxInvoice = "yes";
  if (b.printedTotalMinor) out.printedTotalMinor = b.printedTotalMinor;
  if (b.who) out.who = joinWho(out.who as PaperStart["who"], b.who);
  if (out.what === "other" && b.what) out.what = b.what;
  return out as T;
}
export const joinReads = (a: PaperStart, b: PaperStart): PaperStart => ({ ...fill(a, b), lines: together(a.lines ?? [], b.lines ?? []).slice(0, MAX_LINES) });

export interface MorePages { ids: number[]; read: PaperStart | null; notRead: number }
/** Puts more pages on a waiting paper (in place). */
export async function addPages(env: Env, p: PaperInput, more: MorePages): Promise<void> {
  if (1 + p.pages.length + more.ids.length > MAX_PAGES) throw new EngineError("invalid_state", `A paper may have at most ${MAX_PAGES} pages.`);
  p.pages = [...p.pages, ...more.ids]; p.notRead += more.notRead;
  if (more.read === null) return;
  const { orderNumber: _order, ...read } = more.read, lines = read.lines ?? [];
  if (together(p.lines, lines).length > MAX_LINES) throw new EngineError("invalid_state", `A paper may have at most ${MAX_LINES} lines.`);
  const before = p.lines, now = fill(p, read);
  Object.assign(p, now, { lines: together(before, lines) });
  if (p.delivery) {   // what this page lists has arrived too; what was typed about the other lines stays
    const order = await orderProgress(env, p.delivery.orderId);
    for (const l of lines) { const no = matchLine(l.description, order), at = p.delivery.lines.find((x) => x.lineNo === no), left = order.find((x) => x.lineNo === no)?.remainingMilli ?? 0; if (at) at.arrivedMilli = Math.min(at.arrivedMilli + l.quantityMilli, left); }
  }
}
