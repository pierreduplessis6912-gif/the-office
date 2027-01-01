// THE DOOR TO THE PAGE OF FINISHED WORK, behind the link of the job's invoice or quotation (engine-print.ts opens the link; engine/sign-off.ts has the rules; work-page.ts draws it). It is one more part of the same link, so stopping the link stops it too.
import { logoBytes } from "./engine-print-logo";
import type { PrintModel } from "./engine/print";
import { sayWork } from "./engine/sign-off-door";
import { owedWords, readSaid, seenPhotos, signOffOf, workBehind, workPage, workPhoto, type Said } from "./engine/sign-off";
import { officeSite } from "./made-with";
import { logCapture } from "./memory";
import { MOST_BYTES, proofKind } from "./pay-page";
import type { Env } from "./types";
import { named, stepOf, workHtml } from "./work-page";
import { keptPicture } from "./kept-picture";
import type { ImagesLike } from "./logo-prep";
import { MADE_WITH } from "./made-with";
import { workPicture } from "./preview-picture";

export interface WorkVisit { method?: string; short?: string | null; form?: () => Promise<FormData>; work?: (documentId: number, said: Said) => void }
const gone = (): Response => Response.json({ error: "not_found", message: "This page is not available." }, { status: 404 });
const TYPE: Record<string, string> = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg" };
const picture = (b: ArrayBuffer | Uint8Array, type: string): Response => new Response(b as BodyInit, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" } });

/** The photo they added to what is not right: kept as evidence, or why it cannot be. */
async function keepPhoto(env: Env, f: FormData): Promise<{ id: number | null; trouble: string | null }> {
  const file = f.get("photo") as unknown as { size: number; arrayBuffer(): Promise<ArrayBuffer> } | string | null; if (!file || typeof file === "string" || file.size === 0) return { id: null, trouble: null };
  if (file.size > MOST_BYTES) return { id: null, trouble: "That photo is too big. Send one of at most 10 MB, or leave it out." };
  const bytes = new Uint8Array(await file.arrayBuffer()), kind = proofKind(bytes); if (!kind || kind === "pdf") return { id: null, trouble: "That is not a photo. Choose another, or leave it out." };
  const key = `engine-captures/evidence/${Date.now()}-${crypto.randomUUID()}.${kind}`; await env.OFFICE_VAULT.put(key, bytes);
  const id = await logCapture(env, "[what is not right, from the customer's page]", "photo", key); return { id, trouble: id === null ? "That could not be kept just now. Please try again." : null };
}

/** What goes with the link once the work is done (Pierre, 2027-01-01: "The sign off seems to drown in there"): one link, to their finished work, with the invoice one tap away on that page and what is to be paid said before it. Once they signed it off, or where there is nothing to see, null: the paper's own message goes, with its own link. */
export async function workMessage(env: Env, documentId: number, to: { name: string | null; paper: string }, from: string): Promise<{ message: string; subject: string } | null> {
  const w = await workBehind(env, documentId); if (!w || (await signOffOf(env, w.id)).signedBy !== null) return null;
  const what = named({ what: w.what, to: to.name ?? "" }) ?? "work";
  return { subject: `Your ${what} is done${from ? `, from ${from}` : ""}`, message: `Hi${to.name ? ` ${to.name}` : ""}\n\nYour ${what} is done. Thank you for choosing ${from || "us"}.\n\n${to.paper ? `${to.paper}\n\n` : ""}${(await seenPhotos(env, w.id)).after.length ? "See your photos, and tell us" : "Please tell us"} if you are happy with it:` };
}
/** The picture under that link in a chat: their own finished work, and who did it. Null when there is no photo of it, or it cannot be read here: the ordinary card stands there then. */
export async function workPreview(env: Env, model: PrintModel, documentId: number): Promise<{ bytes: Uint8Array; type: string } | null> {
  const images = (env as unknown as { IMAGES?: ImagesLike }).IMAGES, key = images ? await workPhoto(env, documentId, 1) : null, mark = model.brand.logo; if (!images || !key) return null;
  return keptPicture(env, ["work", MADE_WITH, model.business.name, model.brand.accent, mark?.key, mark?.pale, key], async () => {
    const photo = await env.OFFICE_VAULT.get(key), logo = mark ? await logoBytes(env, mark.key).catch(() => null) : null; if (!photo) return null;
    const drawn = await workPicture({ name: model.business.name, accent: model.brand.accent }, mark && logo ? { bytes: logo, format: mark.format, pale: !!mark.pale } : null, new Uint8Array(await photo.arrayBuffer()), images);
    return drawn && { bytes: drawn, type: "image/jpeg", whole: !mark || !!logo };
  }).catch(() => null);
}

export async function finishedWork(env: Env, url: URL, model: PrintModel, documentId: number, shareId: string, visit: WorkVisit): Promise<Response> {
  const long = `${url.pathname}?sig=${encodeURIComponent(url.searchParams.get("sig") ?? "")}`, own = visit.short && /^\/d\/[a-z0-9-]{10,80}$/.test(visit.short) ? visit.short : null;
  const at = (part: string): string => { if (own) return `${own}/${part}`; const [k, n] = part.split("/"); return `${long}&${k}=1${n === undefined ? "" : `&shot=${n}`}`; }, shot = url.searchParams.get("shot"), logo = model.brand.logo;
  if (shot !== null && /^\d{1,2}$/.test(shot)) {
    const key = await workPhoto(env, documentId, Number(shot)), got = key ? await env.OFFICE_VAULT.get(key) : null, type = TYPE[key?.split(".").pop() ?? ""];
    return got && type ? picture(await got.arrayBuffer(), type) : gone();
  }
  let p = await workPage(env, documentId, model.business.name); if (!p) return gone();
  if (shot === "logo") { const b = logo ? await logoBytes(env, logo.key).catch(() => null) : null; return b ? picture(b, logo!.format === "jpeg" ? "image/jpeg" : "image/png") : gone(); }
  let trouble: string | null = null;
  if (visit.method === "POST") {
    let said: Said | null = null, form: FormData | null = null; try { form = await visit.form!(); said = readSaid(form); } catch { /* nothing readable was sent */ }
    if (said?.say === "fix" && form && stepOf(p, "fix") === "fix") { const kept = await keepPhoto(env, form).catch(() => ({ id: null, trouble: "That photo could not be read. Please try again, or leave it out." })); trouble = kept.trouble; said = { ...said, photoId: kept.id }; }
    if (said && !trouble) {   // on to the next step; going back cannot say it twice
      if (await sayWork(env, documentId, shareId, said)) visit.work?.(documentId, said); p = (await workPage(env, documentId, model.business.name))!;
      return new Response(null, { status: 303, headers: { Location: at(`work/${stepOf(p, said.say === "show" ? "end" : "rate")}`) } });
    }
    trouble ??= "Please say in a few words what is not right.";
  }
  const nonce = crypto.randomUUID().replace(/-/g, ""), paper = { href: own ?? long, words: model.kind === "quotation" ? "Your quotation" : "Your invoice", says: model.kind === "invoice" ? await owedWords(env, documentId) : null };
  const html = workHtml(p, trouble ? "fix" : stepOf(p, shot), at, paper, { accent: model.brand.accent, logo: logo ? { pale: !!logo.pale } : null, contact: model.brand.contact, site: officeSite(env) }, nonce, trouble);
  return new Response(html, { status: trouble ? 422 : 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Content-Security-Policy": `default-src 'none'; img-src 'self'; font-src data:; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` } });
}
