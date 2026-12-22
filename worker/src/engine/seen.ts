// Which reading of a waiting action a person has in front of them (docs/decisions/approval-cards.md, section 7). Sent with the card and given back with a correction or an approval, so nobody approves something other than what they saw.
export async function seenMark(payload: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const CHANGED_SINCE = "This was changed after you opened it, so look at it again before you decide.";
