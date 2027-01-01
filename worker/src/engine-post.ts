// THE DOORS OF A POST (docs/decisions/marketing-page.md):
//   GET /engine/marketing                                for a signed-in member: every finished job (engine/marketing.ts), with how often its posts were opened;
//   GET /engine/marketing/link?jobId=7&where=facebook     for a signed-in member: the address that goes with the post;
//   GET and POST /engine/post/<job>/<place>/pdf?sig=...    for anybody with that address (post-link.ts): the page, its photos, and a request for a quote. (A path ending in /pdf is the signed door of the Worker's gate, which has checked the signature by then.)
import { logoBytes } from "./engine-print-logo";
import { cardStatus } from "./engine/card";
import { jobOrThrow } from "./engine/jobs";
import { EngineError } from "./engine/errors";
import { mayPost } from "./engine/marketing";
import { invokeRead, type Member } from "./engine/operations";
import { permissionsFor } from "./engine/permissions";
import { partyProfile } from "./engine/parties";
import { askFromPost, readAsk, type PostAsk } from "./engine/post-ask";
import { looksLikePreview } from "./engine/shares";
import { keptPhotoFile } from "./engine/deliveries";
import { seenPhotos, signOffOf, whatToShow } from "./engine/sign-off";
import { officeSite } from "./made-with";
import { PLACES, postLooked, postLooks, postPath, type Place } from "./post-link";
import { postHtml, type PostPage } from "./post-page";
import type { Env } from "./types";

const PART = /^\/engine\/post\/(\d{1,12})\/(facebook|instagram|whatsapp)\/pdf$/, TYPE: Record<string, string> = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg" };
export const isPublicPost = (path: string): boolean => PART.test(path);
const no = (status: number, error: string, message: string): Response => Response.json({ error, message }, { status });
const workWords = async (env: Env, jobId: number): Promise<string> => { const j = await jobOrThrow(env, jobId); return whatToShow(j.description, (await partyProfile(env, j.partyId))?.name ?? ""); };

type Row = { jobId: number; brought: Record<string, unknown> };
export async function handleMarketing(env: Env, member: Member): Promise<Response> {
  const o = await invokeRead(env, member, "marketing.list", {}); if (o.status !== "ok") return no(o.status === "refused" ? 403 : 422, o.status === "refused" ? o.code : "invalid_payload", "message" in o ? o.message : "That could not be read.");
  const r = o.result as { total: Record<string, unknown>; ready: Row[]; waiting: Row[]; shown: Row[] }, looks = new Map((await postLooks(env)).map((x) => [x.jobId, x.looked])), add = (rows: Row[]): Row[] => rows.map((x) => ({ ...x, brought: { looked: looks.get(x.jobId) ?? 0, ...x.brought } }));
  return Response.json({ status: "ok", result: { ...r, total: { looked: [...looks.values()].reduce((t, n) => t + n, 0), ...r.total }, ready: add(r.ready), waiting: add(r.waiting), shown: add(r.shown) } }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function handlePostLink(env: Env, url: URL, member: Member): Promise<Response> {
  const jobId = Number(url.searchParams.get("jobId")), where = url.searchParams.get("where") as Place; if (!Number.isSafeInteger(jobId) || jobId < 1 || !PLACES.includes(where)) return no(422, "invalid_payload", "Say which job, and where it is posted.");
  if (!permissionsFor(member.caps).has("job.manage")) return no(403, "not_permitted", "Posting finished work needs permission you do not have.");
  try { await mayPost(env, jobId); } catch (e) { if (!(e instanceof EngineError)) throw e; return no(409, e.code, e.message); }
  const path = await postPath(env, jobId, where, await workWords(env, jobId)); return Response.json({ status: "ok", result: { url: path ? `${url.origin}${path}` : null } }, { headers: { "Cache-Control": "private, no-store" } });
}

const SAFE = { "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const gone = (): Response => new Response("This page is not available.", { status: 404, headers: { ...SAFE, "Content-Type": "text/plain; charset=utf-8" } });
/** [asks] hears of a request that now waits for approval. */
export async function handlePublicPost(request: Request, env: Env, url: URL, asks: (a: PostAsk, jobId: number) => void): Promise<Response> {
  const m = url.pathname.match(PART), at = url.searchParams.get("at") ?? "", part = url.searchParams.get("part"); if (!m || !/^\/p\/[a-z0-9-]{10,60}$/.test(at)) return gone();
  const jobId = Number(m[1]), place = m[2] as Place, j = await jobOrThrow(env, jobId).catch(() => null); if (!j) return gone();
  // asked anew on every visit: when the customer changes their mind, the photos are gone from here at once
  const shown = !j.cancelled && (await signOffOf(env, jobId)).show === true, photos = shown ? await seenPhotos(env, jobId) : { before: null, after: [] }, { live, card } = await cardStatus(env);
  if (part === "0" || part === "1") {
    const id = part === "0" ? photos.before : photos.after[0] ?? null, key = id === null ? null : await keptPhotoFile(env, id), got = key ? await env.OFFICE_VAULT.get(key) : null, type = TYPE[key?.split(".").pop() ?? ""];
    return got && type ? new Response(await got.arrayBuffer(), { headers: { ...SAFE, "Content-Type": type, "Cache-Control": "public, max-age=300" } }) : gone();
  }
  if (part === "logo") { const b = card.logo ? await logoBytes(env, card.logo.key).catch(() => null) : null; return card.logo && b ? new Response(b as BodyInit, { headers: { ...SAFE, "Content-Type": card.logo.format === "jpeg" ? "image/jpeg" : "image/png", "Cache-Control": "public, max-age=300" } }) : gone(); }
  let trouble: string | null = null, went = { name: "", phone: "", need: "" };
  if (request.method === "POST") {
    const read = readAsk(await request.formData().catch(() => new FormData())); went = read.went;
    if (read.robot) return new Response(null, { status: 303, headers: { Location: `${at}/asked` } });   // it is told the same, and nothing is kept
    if (read.ask) { const said = await askFromPost(env, jobId, place, await workWords(env, jobId), read.ask); if (said === "asked") asks(read.ask, jobId); if (said !== "full") return new Response(null, { status: 303, headers: { Location: `${at}/asked` } }); trouble = live && card.phone ? "We could not take that just now. Please phone us." : "We could not take that just now. Please try again tomorrow."; } else trouble = read.trouble;
  } else if (part === null && !looksLikePreview(request.headers.get("User-Agent"))) await postLooked(env, jobId, place);
  const nonce = crypto.randomUUID().replace(/-/g, ""), page: PostPage = { from: card.name, what: shown ? await workWords(env, jobId) : "", area: card.area ?? null, before: photos.before !== null, after: photos.after.length > 0, phone: live ? card.phone : null, whatsapp: live ? card.whatsapp : null };
  return new Response(postHtml(page, part === "asked", at, { accent: card.accent, logo: card.logo ? { pale: !!card.logo.pale } : null, contact: "", site: officeSite(env) }, nonce, url.origin, trouble, went), { status: trouble ? 422 : 200, headers: { ...SAFE, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": `default-src 'none'; img-src 'self'; font-src data:; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` } });
}
