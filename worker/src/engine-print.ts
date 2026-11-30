// THE DOORS TO A PRINTED PAGE. The engine makes a neutral page (engine/print.ts) from the same read the screen uses; this file, outside the engine, signs the link and draws the PDF (the engine imports no package and no auth). Three doors, one path:
//   GET /engine/export?format=pdf&...        the bytes, for a client that sends its own sign-in;
//   GET /engine/export/link?format=pdf&...   a link good for ten minutes that opens the same page with no sign-in (the app hands it to the phone's viewer, as it does for the older documents);
//   GET /engine/print/<what and who>/pdf     that link itself: the Worker's gate has checked its signature against this exact path, and the path carries who it was made for, so it cannot be changed to print more.
// (A path ending in /pdf is the signed-link door in the Worker's router, so the first two do not end that way; the link's own path does.)
import { CUSTOMER_LINK_TTL_MS, signDocumentPath } from "./auth";
import { openPrintLink, openShareLink, parsePrintAsk, printAsked, printLinkPath, PRINT_LINK_TTL_MS, shareAsked, shareLinkPath } from "./engine/print-door";
import type { PrintModel } from "./engine/print";
import { renderPdf } from "./print-render";
import { logoBytes } from "./engine-print-logo";
import type { Env } from "./types";
import type { Member } from "./engine/operations";

export async function pdfResponse(model: PrintModel, env?: Env): Promise<Response> {
  const logo = env && model.brand.logo ? await logoBytes(env, model.brand.logo.key).catch(() => null) : null;
  return new Response(await renderPdf(model, logo), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${model.fileName}.pdf"`, "Cache-Control": "private, no-store" } });
}
const statusFor = (code: string): number => (code === "not_permitted" ? 403 : code === "not_found" || code === "unknown_capability" ? 404 : code === "invalid_payload" || code === "invalid_input" ? 422 : 409);
const refusal = (o: { status: string; code?: string; message?: string; candidates?: unknown }): Response =>
  o.status === "ambiguous" ? Response.json({ status: "ambiguous", candidates: o.candidates }) : Response.json({ error: o.code, message: o.message }, { status: statusFor(o.code ?? "") });

export const isPrintDoor = (path: string): boolean => path === "/engine/export" || path === "/engine/export/link" || path === "/engine/export/share";

export async function handlePrintDoor(env: Env, url: URL, member: Member): Promise<Response> {
  if (url.pathname === "/engine/export/share") {
    const made = await shareAsked(env, member, url.searchParams.get("record"));
    if (made.status !== "ok") return refusal(made);
    const path = shareLinkPath(made.id);
    const sig = await signDocumentPath(env, path, CUSTOMER_LINK_TTL_MS);
    return Response.json({ status: "ok", result: { url: `${url.origin}${path}?sig=${sig}`, expiresInSeconds: CUSTOMER_LINK_TTL_MS / 1000, title: made.title, businessName: made.businessName, fileName: made.fileName } });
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

/** The customer's page: opened by the long-lived signed link (the Worker's gate has checked the signature against this exact path). No sign-in; it shows one document and says nothing about who made the link. */
export async function handleSharedPage(env: Env, url: URL): Promise<Response> {
  const o = await openShareLink(env, url.pathname);
  if (o.status !== "ok") return Response.json({ error: "not_found", message: "This page is not available." }, { status: 404 });
  const r = await pdfResponse(o.model, env);
  r.headers.set("X-Robots-Tag", "noindex, nofollow");
  r.headers.set("Referrer-Policy", "no-referrer");
  return r;
}
