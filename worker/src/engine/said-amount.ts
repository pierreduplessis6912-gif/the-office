// HOW MUCH, FROM THE SENTENCE ITSELF (docs/decisions/path-by-voice.md): a percentage or an amount as somebody says it. Never from the model.
import { numberSaid } from "./spoken-days";

/** "80%", "eighty percent", "half": a whole percentage, or null when none was said. */
export function percentSaid(t: string): number | null {
  const m = /\b(\d{1,3})\s*(?:%|per\s?cent\b)/i.exec(t); if (m) return Number(m[1]);
  const w = /\b([a-z]+(?:[ -][a-z]+)?)\s+per\s?cent\b/i.exec(t); if (w) { const n = numberSaid(w[1]) ?? numberSaid(w[1].split(/[ -]/).pop()!); if (n !== null) return n; }
  return /\bhalf\b/i.test(t) ? 50 : null;
}
/** "R5 000", "R5,000.50", "5000 rand", "five thousand rand" is not read: it is asked. In cents. */
export function amountSaid(t: string): number | null {
  const m = /\br\s?(\d{1,3}(?:[ ,]\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|thousand)?\b/i.exec(t) ?? /\b(\d{1,3}(?:[ ,]\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|thousand)?\s*rands?\b/i.exec(t); if (!m) return null;
  const whole = Number(m[1].replace(/[ ,]/g, "")) * (m[3] ? 1000 : 1), cents = m[2] ? Number(m[2].padEnd(2, "0")) : 0; return m[3] && m[2] ? null : whole * 100 + cents;
}
