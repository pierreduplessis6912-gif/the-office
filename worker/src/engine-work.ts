// THE DOOR TO THE PAGE OF FINISHED WORK, behind the link of the job's invoice or quotation (engine-print.ts opens the link; engine/sign-off.ts has the rules; work-page.ts draws it). It is one more part of the same link, so stopping the link stops it too.
import type { PrintModel } from "./engine/print";
import { sayWork } from "./engine/sign-off-door";
import { readSaid, workPage, workPhoto, type Said } from "./engine/sign-off";
import { officeSite } from "./made-with";
import type { Env } from "./types";
import { workHtml } from "./work-page";

export interface WorkVisit { method?: string; short?: string | null; form?: () => Promise<FormData>; work?: (documentId: number, said: Said) => void }
const gone = (): Response => Response.json({ error: "not_found", message: "This page is not available." }, { status: 404 });
const TYPE: Record<string, string> = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg" };

export async function finishedWork(env: Env, url: URL, model: PrintModel, documentId: number, shareId: string, visit: WorkVisit): Promise<Response> {
  const long = `${url.pathname}?sig=${encodeURIComponent(url.searchParams.get("sig") ?? "")}`, own = visit.short && /^\/d\/[a-z0-9-]{10,80}$/.test(visit.short) ? visit.short : null;
  const at = (part: string): string => { if (own) return `${own}/${part}`; const [k, n] = part.split("/"); return `${long}&${k}=1${n === undefined ? "" : `&shot=${n}`}`; }, shot = url.searchParams.get("shot");
  if (shot !== null) {
    const key = /^\d{1,2}$/.test(shot) ? await workPhoto(env, documentId, Number(shot)) : null, got = key ? await env.OFFICE_VAULT.get(key) : null, type = TYPE[key?.split(".").pop() ?? ""];
    return got && type ? new Response(await got.arrayBuffer(), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" } }) : gone();
  }
  let trouble: string | null = null;
  if (visit.method === "POST") {
    let said: Said | null = null; try { said = readSaid(await visit.form!()); } catch { /* nothing readable was sent */ }
    if (said) { if (await sayWork(env, documentId, shareId, said)) visit.work?.(documentId, said); return new Response(null, { status: 303, headers: { Location: at("work") } }); }   // the page again; going back cannot say it twice
    trouble = "Please say in a few words what is not right.";
  }
  const p = await workPage(env, documentId, model.business.name), nonce = crypto.randomUUID().replace(/-/g, ""); if (!p) return gone();
  const paper = { href: own ?? long, words: model.kind === "quotation" ? "Your quotation" : "Your invoice" };
  return new Response(workHtml(p, at, paper, model.brand.accent, model.brand.contact, nonce, officeSite(env), trouble), { status: trouble ? 422 : 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Content-Security-Policy": `default-src 'none'; img-src 'self'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` } });
}
