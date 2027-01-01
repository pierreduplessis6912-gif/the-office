// THE DOOR TO THE PAGE OF FINISHED WORK, behind the link of the job's invoice or quotation (engine-print.ts opens the link; engine/sign-off.ts has the rules; work-page.ts draws it). It is one more part of the same link, so stopping the link stops it too.
import { logoBytes } from "./engine-print-logo";
import type { PrintModel } from "./engine/print";
import { sayWork } from "./engine/sign-off-door";
import { readSaid, workPage, workPhoto, type Said } from "./engine/sign-off";
import { officeSite } from "./made-with";
import { logCapture } from "./memory";
import { MOST_BYTES, proofKind } from "./pay-page";
import type { Env } from "./types";
import { stepOf, workHtml } from "./work-page";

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
  const nonce = crypto.randomUUID().replace(/-/g, ""), paper = { href: own ?? long, words: model.kind === "quotation" ? "Your quotation" : "Your invoice" };
  const html = workHtml(p, trouble ? "fix" : stepOf(p, shot), at, paper, { accent: model.brand.accent, logo: logo ? { pale: !!logo.pale } : null, contact: model.brand.contact, site: officeSite(env) }, nonce, trouble);
  return new Response(html, { status: trouble ? 422 : 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Content-Security-Policy": `default-src 'none'; img-src 'self'; font-src data:; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` } });
}
