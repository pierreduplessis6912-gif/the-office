// THE DOORS TO THE BUSINESS CARD (docs/decisions/business-card.md):
//   GET /engine/card                      for a signed-in member: what the card says, what can be chosen, and its address when it is on;
//   POST /engine/card/photo               a photograph of the business's own printed card (a JPEG, already straightened): kept, and read once for what it says. It changes nothing: the screen shows it, and saving the card is the held change;
//   GET /engine/card/photo                that photograph, for the screen;
//   GET /engine/card/<part>/pdf?sig=...   for anybody with the card's address (card-link.ts): the page, the contact, the logo, or the picture a chat app draws. (A path ending in /pdf is the signed door of the Worker's gate, which has checked the signature by the time it comes here.)
import { cardContact, cardHtml } from "./card-page";
import { officeSite } from "./made-with";
import { cardOff, cardPath } from "./card-link";
import { type BusinessCard, type CardPhoto, currentCard, publicCard } from "./engine/card";
import { readOwnCard } from "./engine/card-read";
import { invokeRead, type Member } from "./engine/operations";
import { permissionsFor } from "./engine/permissions";
import { bytesToBase64 } from "./ai";
import { logoBytes } from "./engine-print-logo";
import { keptPicture } from "./kept-picture";
import { type ImagesLike, jpegSize } from "./logo-prep";
import { cardPicture, ownPicture } from "./preview-picture";
import type { Env } from "./types";

export const isCardDoor = (path: string): boolean => path === "/engine/card";
/** The picture under the card's link, which in a chat IS the card: tapping it opens the page. Kept, or drawn now. */
function pictureOf(env: Env, card: BusinessCard): Promise<{ bytes: Uint8Array; type: string } | null> {
  return keptPicture(env, ["card", card], async () => {
    const images = (env as unknown as { IMAGES?: ImagesLike }).IMAGES, own = card.picture ? await logoBytes(env, card.picture.key).catch(() => null) : null;
    if (own) return { bytes: await ownPicture(own, images), type: "image/jpeg", whole: true };
    const bytes = card.logo ? await logoBytes(env, card.logo.key).catch(() => null) : null, drawn = await cardPicture(card, card.logo && bytes ? { bytes, format: card.logo.format, pale: !!card.logo.pale } : null, images);
    return drawn && { bytes: drawn, type: "image/png", whole: !card.picture && (!card.logo || !!bytes) };
  });
}

export async function handleCardDoor(env: Env, url: URL, member: Member): Promise<Response> {
  const o = await invokeRead(env, member, "business.card", {});
  if (o.status !== "ok") return Response.json({ error: o.status === "refused" ? o.code : "not_found", message: o.status === "refused" ? o.message : "There is no card." }, { status: 409 });
  const r = o.result as { live: boolean; card: { name: string } }, path = r.live ? await cardPath(env, r.card.name) : null;
  if (path) try { const now = await publicCard(env); if (now) await pictureOf(env, now); } catch { /* the card opens without it */ }   // ready before it is sent
  return Response.json({ status: "ok", result: { ...r, url: path ? `${url.origin}${path}` : null } }, { headers: { "Cache-Control": "private, no-store" } });
}

export const isCardPhotoDoor = (path: string): boolean => path === "/engine/card/photo";
const MOST_BYTES = 4 * 1024 * 1024;
export async function handleCardPhoto(request: Request, env: Env, member: Member): Promise<Response> {
  const no = (status: number, error: string, message: string): Response => Response.json({ error, message }, { status });
  if (request.method === "GET") {   // what is on file: anybody in the business may send the card
    const on = (await currentCard(env)).picture, bytes = on ? await logoBytes(env, on.key).catch(() => null) : null;
    return bytes ? new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } }) : no(404, "not_found", "There is no photo of a printed card.");
  }
  if (request.method !== "POST") return no(405, "method_not_allowed", "Use POST to send the photo of a card.");
  if (!permissionsFor(member.caps).has("business.manage")) return no(403, "not_permitted", "Changing the business card needs permission you do not have, so nothing was done.");
  const file = (await request.formData().catch(() => null))?.get("photo") as unknown as { size: number; arrayBuffer(): Promise<ArrayBuffer> } | string | null | undefined;
  if (!file || typeof file === "string" || file.size === 0) return no(422, "invalid_payload", "No photo was sent, so nothing was done.");
  if (file.size > MOST_BYTES) return no(413, "too_large", "That photo is too large, so nothing was done.");
  const bytes = await file.arrayBuffer(), size = jpegSize(new Uint8Array(bytes));
  if (!size || size.width < 200 || size.height < 200 || size.width > 4000 || size.height > 4000) return no(422, "invalid_picture", "That is not a photo I can use, so nothing was done.");
  const picture: CardPhoto = { key: `cards/${(env.BUSINESS_ID ?? "business").toLowerCase()}/${Date.now()}.jpg`, ...size };
  await env.OFFICE_VAULT.put(picture.key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
  return Response.json({ status: "ok", result: { picture, read: await readOwnCard(env, bytesToBase64(bytes)).catch(() => null) } });
}

const PART = /^\/engine\/card\/(page|contact|logo|picture|photo)\/pdf$/;
export const isPublicCard = (path: string): boolean => PART.test(path);
export async function handlePublicCard(env: Env, url: URL): Promise<Response> {
  const part = url.pathname.match(PART)?.[1], at = url.searchParams.get("at") ?? "", card = /^\/c\/[a-z0-9-]{10,60}$/.test(at) ? await publicCard(env) : null;
  if (!part || !card) return cardOff(env);
  const out = (body: BodyInit, type: string, more: Record<string, string> = {}) => new Response(body, { headers: { "Content-Type": type, "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", ...more } });
  if (part === "page") return out(cardHtml(card, at, url.origin, officeSite(env)), "text/html; charset=utf-8", { "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
  if (part === "contact") return out(cardContact(card, `${url.origin}${at}`), "text/vcard; charset=utf-8", { "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="${card.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "contact"}.vcf"` });
  if (part === "photo") { const own = card.picture ? await logoBytes(env, card.picture.key).catch(() => null) : null; return own ? out(own, "image/jpeg", { "Cache-Control": "public, max-age=300" }) : cardOff(env); }
  if (part === "logo") { const bytes = card.logo ? await logoBytes(env, card.logo.key).catch(() => null) : null; return card.logo && bytes ? out(bytes, card.logo.format === "jpeg" ? "image/jpeg" : "image/png", { "Cache-Control": "public, max-age=300" }) : cardOff(env); }
  const drawn = await pictureOf(env, card);
  return drawn ? out(drawn.bytes, drawn.type, { "Cache-Control": "public, max-age=300" }) : cardOff(env);
}
