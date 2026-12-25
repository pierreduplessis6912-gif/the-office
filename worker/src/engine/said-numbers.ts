// The numbers a sentence really holds, as digits or as words ("40", "forty", "R12 500", "15k", "two and a half"). The engine reads the sentence too: a quantity or a price that is not in it is never taken from a model. Pure: no database.
const ONES: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** Digits: a space or a comma before exactly three digits is thousands; any other comma or point is the decimal. "10,000" is ten thousand and "385,50" is three hundred and eighty five and a half. */
function digits(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\d{1,3}(?:[ ,\u00a0]\d{3})+(?!\d)(?:[.,]\d{1,2}(?!\d))?|\d+(?:[.,]\d+)?/g)) {
    const raw = m[0], thousands = /^\d{1,3}(?:[ ,\u00a0]\d{3})+/.exec(raw);
    const n = Number(thousands ? thousands[0].replace(/[ ,\u00a0]/g, "") + raw.slice(thousands[0].length).replace(",", ".") : raw.replace(",", "."));
    out.push(n);
    if (/^k\b/i.test(text.slice(m.index + raw.length))) out.push(n * 1000);
    if (/^\s*(?:thousand|grand)\b/i.test(text.slice(m.index + raw.length))) out.push(n * 1000);
    if (thousands && raw.includes(" ")) for (const part of raw.split(" ")) out.push(Number(part.replace(",", ".")));   // "2 400" may also be two of something at 400
  }
  return out;
}
/** Runs of number words, "and" allowed inside a run. */
function words(text: string): number[] {
  const out: number[] = [], list = text.toLowerCase().replace(/-/g, " ").match(/[a-z]+|[^a-z\s]+/g) ?? [];
  let total = 0, part = 0, open = false;
  const end = () => { if (open) out.push(total + part); total = 0; part = 0; open = false; };
  for (let i = 0; i < list.length; i++) {
    const w = list[i], next = list[i + 1] ?? "";
    if (w in ONES) { if (open && part % 10 !== 0) end(); part += ONES[w]; open = true; }
    else if (w in TENS) { if (open && part % 100 !== 0) end(); part += TENS[w]; open = true; }
    else if (w === "hundred" && open) part *= 100;
    else if (w === "hundred" && list[i - 1] === "a") { part = 100; open = true; }
    else if (w === "thousand" && open) { total += part * 1000; part = 0; }
    else if (w === "and" && open && next === "a" && list[i + 2] === "half") { out.push(total + part + 0.5); i += 2; }
    else if (w === "and" && open && (next in ONES || next in TENS)) continue;
    else if (w === "point" && open && next in ONES) { out.push(total + part + ONES[next] / 10); i += 1; }
    else end();
  }
  end();
  return out;
}
export const numbersIn = (text: string): number[] => [...digits(text), ...words(text)];
export const says = (text: string, n: number): boolean => numbersIn(text).some((x) => Math.abs(x - n) < 1e-9);
