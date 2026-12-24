// THE DOORS TO THE BUSINESS CARD (docs/decisions/business-card.md):
//   GET /engine/card                      for a signed-in member: what the card says, what can be chosen, and its address when it is on;
//   GET /engine/card/<part>/pdf?sig=...   for anybody with the card's address (card-link.ts): the page, the contact, the logo, or the picture a chat app draws. (A path ending in /pdf is the signed door of the Worker's gate, which has checked the signature by the time it comes here.)
import { cardContact, cardHtml } from "./card-page";
import { cardOff, cardPath } from "./card-link";
import { publicCard } from "./engine/card";
import { invokeRead, type Member } from "./engine/operations";
import { logoBytes } from "./engine-print-logo";
import { previewPicture } from "./preview-picture";
import type { Env } from "./types";

export const isCardDoor = (path: string): boolean => path === "/engine/card";
export async function handleCardDoor(env: Env, url: URL, member: Member): Promise<Response> {
  const o = await invokeRead(env, member, "business.card", {});
  if (o.status !== "ok") return Response.json({ error: o.status === "refused" ? o.code : "not_found", message: o.status === "refused" ? o.message : "There is no card." }, { status: 409 });
  const r = o.result as { live: boolean; card: { name: string } }, path = r.live ? await cardPath(env, r.card.name) : null;
  return Response.json({ status: "ok", result: { ...r, url: path ? `${url.origin}${path}` : null } }, { headers: { "Cache-Control": "private, no-store" } });
}

const PART = /^\/engine\/card\/(page|contact|logo|picture)\/pdf$/;
export const isPublicCard = (path: string): boolean => PART.test(path);
export async function handlePublicCard(env: Env, url: URL): Promise<Response> {
  const part = url.pathname.match(PART)?.[1], at = url.searchParams.get("at") ?? "", card = /^\/c\/[a-z0-9-]{10,60}$/.test(at) ? await publicCard(env) : null;
  if (!part || !card) return cardOff();
  const out = (body: BodyInit, type: string, more: Record<string, string> = {}) => new Response(body, { headers: { "Content-Type": type, "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", ...more } });
  if (part === "page") return out(cardHtml(card, at, url.origin), "text/html; charset=utf-8", { "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
  if (part === "contact") return out(cardContact(card, `${url.origin}${at}`), "text/vcard; charset=utf-8", { "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="${card.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "contact"}.vcf"` });
  const bytes = card.logo ? await logoBytes(env, card.logo.key).catch(() => null) : null;
  if (!card.logo || !bytes) return cardOff();
  if (part === "logo") return out(bytes, card.logo.format === "jpeg" ? "image/jpeg" : "image/png", { "Cache-Control": "public, max-age=300" });
  const p = await previewPicture(bytes, card.logo.format, !!card.logo.pale, card.accent).catch(() => null);
  return p ? out(p.bytes, p.type, { "Cache-Control": "public, max-age=300" }) : cardOff();
}
