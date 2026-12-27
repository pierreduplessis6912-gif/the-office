// THE DOORS TO A PRINTED PAGE. The engine makes a neutral page (engine/print.ts) from the same read the screen uses; this file, outside the engine, signs the link and draws the PDF (the engine imports no package and no auth). Three doors, one path:
//   GET /engine/export?format=pdf&...        the bytes, for a client that sends its own sign-in;
//   GET /engine/export/link?format=pdf&...   a link good for ten minutes that opens the same page with no sign-in (the app hands it to the phone's viewer, as it does for the older documents);
//   GET /engine/print/<what and who>/pdf     that link itself: the Worker's gate has checked its signature against this exact path, and the path carries who it was made for, so it cannot be changed to print more.
// (A path ending in /pdf is the signed-link door in the Worker's router, so the first two do not end that way; the link's own path does.)
import { CUSTOMER_LINK_TTL_MS, signDocumentPath } from "./auth";
import { lookAtShare, makeShare, openPrintLink, openShareLink, parsePrintAsk, printAsked, printLinkPath, PRINT_LINK_TTL_MS, revokeShares } from "./engine/print-door";
import type { PrintModel } from "./engine/print";
import { renderPdf } from "./print-render";
import { logoBytes } from "./engine-print-logo";
import type { Env } from "./types";
import type { Member } from "./engine/operations";
import { looksLikePreview } from "./engine/shares";
import { shorten } from "./short-links";
import { keptPicture } from "./kept-picture";
import type { ImagesLike } from "./logo-prep";
import { CARD, documentPicture } from "./preview-picture";
import { chooseOption, offerPage, offerPhoto } from "./engine/quote-door";
import { MADE_WITH, officeSite } from "./made-with";
import { quoteHtml } from "./quote-page";

export async function pdfResponse(model: PrintModel, env?: Env): Promise<Response> {
  const logo = env && model.brand.logo ? await logoBytes(env, model.brand.logo.key).catch(() => null) : null;
  return new Response(await renderPdf(model, logo, officeSite(env)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${model.fileName}.pdf"`, "Cache-Control": "private, no-store" } });
}
const statusFor = (code: string): number => (code === "not_permitted" ? 403 : code === "not_found" || code === "unknown_capability" ? 404 : code === "invalid_payload" || code === "invalid_input" ? 422 : 409);
const refusal = (o: { status: string; code?: string; message?: string; candidates?: unknown }): Response =>
  o.status === "ambiguous" ? Response.json({ status: "ambiguous", candidates: o.candidates }) : Response.json({ error: o.code, message: o.message }, { status: statusFor(o.code ?? "") });

/** The picture under a document's link: kept, or drawn now. */
function pictureOf(env: Env, m: PrintModel): Promise<{ bytes: Uint8Array; type: string } | null> {
  const mark = m.brand.logo;
  return keptPicture(env, ["document", MADE_WITH, m.title, m.subtitle, m.business.name, m.brand.accent, m.meta, mark?.key, mark?.pale], async () => {
    const bytes = mark ? await logoBytes(env, mark.key).catch(() => null) : null, drawn = await documentPicture(m, mark && bytes ? { bytes, format: mark.format, pale: !!mark.pale } : null, (env as unknown as { IMAGES?: ImagesLike }).IMAGES);
    return drawn && { bytes: drawn, type: "image/png", whole: !mark || !!bytes };
  });
}

export const isPrintDoor = (path: string): boolean => path === "/engine/export" || path === "/engine/export/link" || path === "/engine/export/share";

export async function handlePrintDoor(env: Env, url: URL, member: Member): Promise<Response> {
  if (url.pathname === "/engine/export/share") {
    if (url.searchParams.get("look") === "1") {   // the send screen, before anything is sent: no link is made, and the picture for it is drawn meanwhile
      const seen = await lookAtShare(env, member, url.searchParams.get("record"));
      if (seen.status !== "ok") return refusal(seen);
      try { const o = await printAsked(env, member, { record: `document/${seen.id}` }); if (o.status === "ok") await pictureOf(env, o.model); } catch { /* drawn when the link is made, then */ }
      return Response.json({ status: "ok", result: { to: seen.to.name, phone: seen.to.phone, title: seen.title, businessName: seen.businessName, expiresInSeconds: CUSTOMER_LINK_TTL_MS / 1000 } });
    }
    const made = await makeShare(env, member, url.searchParams.get("record"), CUSTOMER_LINK_TTL_MS);
    if (made.status !== "ok") return refusal(made);
    try { const o = await openShareLink(env, made.path); if (o.status === "ok") await pictureOf(env, o.model); } catch { /* the link is worth sending without a picture */ }   // ready before the chat is open
    const sig = await signDocumentPath(env, made.path, CUSTOMER_LINK_TTL_MS);
    const long = `${made.path}?sig=${sig}`, short = await shorten(env, long, made.title, CUSTOMER_LINK_TTL_MS);
    return Response.json({ status: "ok", result: { url: `${url.origin}${short ?? long}`, to: made.to.name, phone: made.to.phone, message: made.to.message, shareId: made.shareId, expiresInSeconds: CUSTOMER_LINK_TTL_MS / 1000, title: made.title, businessName: made.businessName, fileName: made.fileName } });
  }
  const asked = parsePrintAsk(url);
  if ("error" in asked) return Response.json({ error: "invalid_payload", message: asked.error }, { status: 422 });
  const made = await printAsked(env, member, asked);
  if (made.status !== "ok") return refusal(made);
  if (url.pathname === "/engine/export/link") {
    const signedPath = printLinkPath(asked, member);
    const sig = await signDocumentPath(env, signedPath, PRINT_LINK_TTL_MS);
    return Response.json({ status: "ok", result: { url: `${url.origin}${signedPath}?sig=${sig}`, expiresInSeconds: PRINT_LINK_TTL_MS / 1000, fileName: `${made.model.fileName}.pdf` } });
  }
  return pdfResponse(made.model, env);
}

export async function handleSignedPrint(env: Env, url: URL): Promise<Response> {
  const o = await openPrintLink(env, url.pathname);
  return o.status === "ok" ? pdfResponse(o.model, env) : refusal(o);
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function previewCard(model: PrintModel, picture: string): Response {
  const title = model.subtitle ? `${model.title} ${model.subtitle}` : model.title, from = model.business.name.trim();
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(from ? `From ${from}. Tap to open it.` : "Tap to open it.")}"><meta property="og:type" content="website">${from ? `<meta property="og:site_name" content="${esc(from)}">` : ""}<meta property="og:image" content="${esc(picture)}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="${CARD.width}"><meta property="og:image:height" content="${CARD.height}"><meta property="og:image:alt" content="${esc(from ? `${title}, ${from}` : title)}"><meta name="twitter:card" content="summary_large_image"></head><body></body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
}

/** A QUOTATION behind its link is a page they can answer (quote-page.ts): the options and photos, their choice, and the PDF to keep. [short] is the short address it was opened by, so that every part of the page keeps it. */
async function quotePage(env: Env, url: URL, model: PrintModel, documentId: number, shareId: string, method: string, short: string | null, said?: (documentId: number) => void): Promise<Response | null> {
  const long = `${url.pathname}?sig=${encodeURIComponent(url.searchParams.get("sig") ?? "")}`, own = short && /^\/d\/[a-z0-9-]{10,80}$/.test(short) ? short : null;
  const at = (part: string): string => { if (own) return `${own}/${part}`; const [k, v] = part.split("/"); return `${long}&${k}=${v ?? "1"}`; };
  if (method === "POST") {
    if (await chooseOption(env, documentId, shareId, Number(url.searchParams.get("choose")))) said?.(documentId);   // the owner's phone is told after the customer's page has answered (push.ts)
    return new Response(null, { status: 303, headers: { Location: own ?? long } });   // the page again, which now says what they chose; going back cannot send it twice
  }
  const photo = url.searchParams.get("photo");
  if (photo !== null) {
    const key = /^\d{1,2}$/.test(photo) ? await offerPhoto(env, documentId, Number(photo)) : null, got = key ? await env.OFFICE_VAULT.get(key) : null;
    return got ? new Response(await got.arrayBuffer(), { headers: { "Content-Type": key!.endsWith(".png") ? "image/png" : "image/jpeg", "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" } }) : Response.json({ error: "not_found", message: "This page is not available." }, { status: 404 });
  }
  if (url.searchParams.get("pdf") === "1") return null;
  const p = await offerPage(env, documentId, model);
  return p && new Response(quoteHtml(p, at, officeSite(env)), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } });
}

/** The customer's page: opened by the long-lived signed link (the Worker's gate has checked the signature against this exact path). No sign-in; it shows one document and says nothing about who made the link. */
export async function handleSharedPage(env: Env, url: URL, userAgent: string | null = null, visit: { method?: string; short?: string | null; said?: (documentId: number) => void } = {}): Promise<Response> {
  const wantsPicture = url.searchParams.get("picture") === "1";
  const part = wantsPicture || visit.method === "POST" || url.searchParams.has("photo") || url.searchParams.has("pdf");
  const o = await openShareLink(env, url.pathname, { userAgent: part ? null : userAgent });   // fetching the picture is not the customer opening the document
  if (o.status !== "ok") return Response.json({ error: "not_found", message: "This page is not available." }, { status: 404 });
  if (wantsPicture) {
    const drawn = await pictureOf(env, o.model);
    return drawn ? new Response(drawn.bytes, { headers: { "Content-Type": drawn.type, "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex, nofollow" } }) : Response.json({ error: "not_found", message: "This page is not available." }, { status: 404 });
  }
  // the picture WhatsApp shows under a link: what it is and who it is from, never an amount or a name
  const r = looksLikePreview(userAgent) ? previewCard(o.model, `${url.origin}${url.pathname}?sig=${encodeURIComponent(url.searchParams.get("sig") ?? "")}&picture=1`) : (o.model.kind === "quotation" ? await quotePage(env, url, o.model, o.documentId, o.shareId, visit.method ?? "GET", visit.short ?? null, visit.said) : null) ?? await pdfResponse(o.model, env);
  r.headers.set("X-Robots-Tag", "noindex, nofollow");
  r.headers.set("Referrer-Policy", "no-referrer");
  return r;
}

export const isShareRevokeDoor = (path: string): boolean => path === "/engine/shares/revoke";

/** POST /engine/shares/revoke {documentId, shareId?, reason?}: stops one link, or every active link of the document. */
export async function handleShareRevoke(request: Request, env: Env, member: Member): Promise<Response> {
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed", message: "Use POST." }, { status: 405 });
  let body: Record<string, unknown>;
  try { const j = await request.json(); body = typeof j === "object" && j !== null ? j as Record<string, unknown> : {}; } catch { return Response.json({ error: "invalid_payload", message: "Send the request as JSON." }, { status: 422 }); }
  const o = await revokeShares(env, member, body);
  return o.status === "ok" ? Response.json({ status: "ok", result: { revoked: o.revoked } }) : refusal(o);
}
