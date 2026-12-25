// The pictures under links, drawn once and kept (docs/decisions/business-card.md, section 9). A chat app gives a picture a moment and then sends the words without it: found 2026-12-25, when an invoice arrived with no picture. So a picture is drawn when the link is made, before the chat is even open, and only handed over when it is asked for.
// It is kept under a name made from everything that is on it, so a change to any of that asks for a new one and an old one is never shown for it.
import type { Env } from "./types";

/** Raise this when the drawing itself changes, so that nothing drawn the old way is used again. */
const DRAWING = 1;
/** [draw] says whether the picture is whole: one made while the logo could not be read is shown, and never kept. */
export async function keptPicture(env: Env, facts: unknown, draw: () => Promise<{ bytes: Uint8Array; type: string; whole: boolean } | null>): Promise<{ bytes: Uint8Array; type: string } | null> {
  const mark = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([DRAWING, facts])))), name = [...mark].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
  const key = `previews/${(env.BUSINESS_ID ?? "business").toLowerCase()}/${name}`;
  try { const on = await env.OFFICE_VAULT.get(key); if (on) { const bytes = new Uint8Array(await on.arrayBuffer()); return { bytes, type: bytes[0] === 0xff ? "image/jpeg" : "image/png" }; } } catch { /* drawn again */ }
  const made = await draw().catch(() => null);
  if (made?.whole) try { await env.OFFICE_VAULT.put(key, made.bytes, { httpMetadata: { contentType: made.type } }); } catch { /* shown all the same */ }
  return made;
}
