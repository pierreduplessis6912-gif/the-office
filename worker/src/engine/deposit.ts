// WHAT PART OF A QUOTATION IS ASKED FOR BEFORE THE WORK (docs/decisions/after-the-yes.md). Only arithmetic, in whole cents: the quote page, the customer's page, the PDF and the deposit invoice (won.ts) all get the amount here, so the customer is invoiced exactly what the quote told them.
import { lineTaxMinor, lineTotals } from "./money";
import type { QuoteLine } from "./quotations";

/** What the business asks for when it has not asked for anything yet; after that, what it asked for last. */
export const USUAL_DEPOSIT = 80;
/** One VAT rate on a quotation: everything on it at that rate. */
export interface Group { taxBp: number; netMinor: number; taxMinor: number }
export const addLines = (m: Map<number, Group>, lines: readonly QuoteLine[], sign: 1 | -1): void => { for (const l of lines) { const t = lineTotals(l), g = m.get(l.taxBp) ?? { taxBp: l.taxBp, netMinor: 0, taxMinor: 0 }; g.netMinor += sign * t.netMinor; g.taxMinor += sign * t.taxMinor; m.set(l.taxBp, g); } };

export const gross = (net: number, bp: number): number => net + lineTaxMinor(net, bp);
/** The amount before VAT, nearest to [near], that comes to exactly [target] with VAT; null when no whole cent does (about one amount in eight at 15%). */
export function reach(target: number, bp: number, near: number): number | null {
  for (let d = 0; d <= 4; d++) for (const n of d === 0 ? [near] : [near - d, near + d]) if (n >= 1 && gross(n, bp) === target) return n;
  return null;
}
const before = (target: number, bp: number): number => Math.round((target * 10000) / (10000 + bp));
/** How much of a group to ask for now, before VAT, near [target] with VAT. An amount a person named is asked for exactly where a whole cent gives it ([exact]); a percentage moves by a few cents at most, so that the two parts carry the very VAT of the whole. */
export function splitGroup(g: Group, target: number, exact = false): number {
  const all = g.netMinor + g.taxMinor, start = Math.min(Math.max(before(target, g.taxBp), 1), Math.max(1, g.netMinor - 1));
  if (exact) for (const t of [target, target - 1, target + 1]) { const n = reach(t, g.taxBp, start); if (n !== null && n < g.netMinor) return n; }
  for (let d = 0; d <= 60; d++) for (const n of d === 0 ? [start] : [start + d, start - d]) if (n >= 1 && n < g.netMinor && gross(n, g.taxBp) + gross(g.netMinor - n, g.taxBp) === all) return n;
  return start;
}
/** All that is left of a group: its amount before VAT, and one cent of rounding where no amount with VAT comes to it exactly. */
export function restOf(g: Group): { netMinor: number; roundingMinor: 0 | 1 } {
  const all = g.netMinor + g.taxMinor, n = reach(all, g.taxBp, g.netMinor); if (n !== null) return { netMinor: n, roundingMinor: 0 };
  const m = reach(all - 1, g.taxBp, g.netMinor); return m !== null ? { netMinor: m, roundingMinor: 1 } : { netMinor: Math.max(1, g.netMinor), roundingMinor: 0 };
}

/** [target] with VAT, shared over the VAT rates by what each comes to. All of what is left is taken whole, so that nothing stays behind. */
export function partOf(open: readonly Group[], target: number, exact = false): Array<{ group: Group; netMinor: number; roundingMinor: 0 | 1 }> {
  const left = open.reduce((t, g) => t + g.netMinor + g.taxMinor, 0); let still = target;
  return open.map((group, i) => {
    const all = group.netMinor + group.taxMinor, part = i === open.length - 1 ? Math.min(still, all) : Math.min(all, Math.round((target * all) / left));
    const r = part >= all ? restOf(group) : { netMinor: splitGroup(group, part, exact), roundingMinor: 0 as const };
    still -= gross(r.netMinor, group.taxBp) + r.roundingMinor;
    return { group, ...r };
  });
}

export interface DepositOf { percent: number; grossMinor: number; restMinor: number }
/** What a deposit of [percent] on these lines comes to, and what is left for when the work is done; null when none is asked for or nothing is priced yet. */
export function depositOf(lines: readonly QuoteLine[], percent: number | null): DepositOf | null {
  if (!percent) return null;
  const m = new Map<number, Group>(); addLines(m, lines, 1);
  const open = [...m.values()].filter((g) => g.netMinor + g.taxMinor > 0), all = open.reduce((t, g) => t + g.netMinor + g.taxMinor, 0), target = Math.round((all * percent) / 100);
  if (target < 1 || target >= all) return null;
  const now = partOf(open, target).reduce((t, p) => t + gross(p.netMinor, p.group.taxBp), 0);
  return { percent, grossMinor: now, restMinor: all - now };
}
/** A deposit as it is said on a quotation: a whole percentage, or 0 for none. */
export const isDepositPercent = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= 99;
