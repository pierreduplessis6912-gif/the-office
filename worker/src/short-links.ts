// SHORT LINKS TO A CUSTOMER'S DOCUMENT (docs/decisions/platform-and-operations.md, "A link a customer will trust"). Pierre, 2026-12-24: "it sends a massive suspicious looking link". The long signed link stays exactly what it was; this only gives it a name a person can read:
//   https://office.websitehub.co.za/d/invoice-56-k7mq2xp9wd
// The code is ten random letters and digits (about 50 bits), kept in the SHARED database with the long link it stands for, because the front door has to find it before it knows which business it belongs to. Opening one is the same as opening the long one: the request is
// handed on with the long address, so the signature, the business, the recorded share, stopping it and its end date are all checked where they always were. Nothing about the document or the customer is kept here.
import { madeWithHtml, officeSite } from "./made-with";
import type { Env } from "./types";

const TABLE = "CREATE TABLE IF NOT EXISTS short_links (code TEXT PRIMARY KEY, target TEXT NOT NULL, expires_at INTEGER NOT NULL)";
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";   // no i, l, o, 0 or 1: it may be read out or typed
const CODE = 10;
const shared = (env: Env): D1Database => (env.SHARED_DB ?? env.OFFICE_DB) as D1Database;

export function newCode(): string {
  let out = "";
  while (out.length < CODE) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && out.length < CODE) out += LETTERS[b % 31];   // 248 = 8 x 31, so every letter is as likely as the next
  return out;
}
/** "Invoice #56" as the readable part of the address. */
export const slug = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "document";

/** The short path for a long one, or null when it could not be kept (the long link is then sent: a customer is never left without one). */
export async function shorten(env: Env, target: string, title: string, ttlMs: number, now = Date.now()): Promise<string | null> {
  if (!/^\/engine\/share\/[A-Za-z0-9_-]+\/pdf\?sig=[^\s#]+$/.test(target)) return null;   // only a customer's document link is ever given a short name
  try {
    const db = shared(env), code = newCode();
    await db.prepare(TABLE).run();
    await db.prepare("INSERT INTO short_links (code, target, expires_at) VALUES (?, ?, ?)").bind(code, target, now + ttlMs).run();
    return `/d/${slug(title)}-${code}`;
  } catch (e) { console.error(JSON.stringify({ level: "error", message: "a short link could not be kept", error: String((e as Error)?.message ?? e).slice(0, 200) })); return null; }
}

export const isShortPath = (path: string): boolean => path.startsWith("/d/");

/** The request a short link stands for, with the long address in place of the short one; null when there is no such link or it has ended. */
export async function expand(request: Request, env: Env, now = Date.now()): Promise<Request | null> {
  const url = new URL(request.url), m = url.pathname.match(/^(\/d\/(?:[a-z0-9]+-)*([a-hjkmnp-z2-9]{10}))(?:\/(picture|pdf|choose|paid|work(?:\/(\d{1,2}|sign|fix|rate|show|end|care|warranty|logo))?|photo\/(\d{1,2})))?$/);
  if (!m || (m[3] === "choose" || m[3] === "paid" ? request.method !== "POST" : request.method !== "GET" && request.method !== "HEAD" && !(m[3] === "work" && request.method === "POST"))) return null;
  let part = m[3] === "picture" ? "&picture=1" : m[3] === "pdf" ? "&pdf=1" : m[3]?.startsWith("work") ? `&work=1${m[4] !== undefined ? `&shot=${m[4]}` : ""}` : m[5] !== undefined ? `&photo=${m[5]}` : m[3] === "paid" ? "&paid=1" : "";
  if (m[3] === "choose") { let said = ""; try { said = String((await request.formData()).get("option") ?? ""); } catch { /* nothing readable was sent */ } if (!/^[12]$/.test(said)) return null; part = `&choose=${said}`; }
  try {
    const row = await shared(env).prepare("SELECT target FROM short_links WHERE code = ? AND expires_at > ?").bind(m[2], now).first<{ target: string }>();
    // the front door has no session to offer here, and must not pass one on: the document opens for anybody with the link, as itself
    return row ? new Request(`${url.origin}${row.target}${part}`, { method: m[3] === "choose" || request.method === "POST" ? "POST" : "GET", headers: { "User-Agent": request.headers.get("User-Agent") ?? "", "X-Short-Link": m[1], ...(m[3] === "paid" || request.method === "POST" && m[3] === "work" ? { "Content-Type": request.headers.get("Content-Type") ?? "" } : {}) }, ...(m[3] === "paid" || request.method === "POST" && m[3] === "work" ? { body: request.body, duplex: "half" } : {}) } as RequestInit) : null;
  } catch { return null; }   // no table yet: no link was ever made
}

const plainPage = (env: Env | undefined, status: number, title: string, words: string): Response => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><body style="font-family:system-ui,sans-serif;background:#F6F1E9;color:#2B2622;margin:0;padding:18vh 24px;text-align:center"><h1 style="font-size:22px">${title}</h1><p>${words}</p>${madeWithHtml(officeSite(env))}</body></html>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
/** What a person sees when a link no longer opens: plain words, and nothing about why or whose it was. */
export const linkEnded = (env?: Env): Response => plainPage(env, 404, "This link no longer works", "Please ask the business that sent it to you for a new one.");

/** What goes back to the customer: the page itself, the way back to it after an answer, or what is wrong with what they sent (a proof too big). Our own trouble is never called a dead link: they would ask for a new one that fails the same way. */
export async function answerShort(request: Request, env: Env, opened: Response | null): Promise<Response> {
  if (opened?.ok || opened?.status === 303 || (opened?.status === 422 && /^text\/html/.test(opened.headers.get("Content-Type") ?? ""))) return opened;
  const again = new URL(request.url).pathname.match(/^(\/d\/[a-z0-9-]{10,80})\/(?:choose|paid)$/);
  if (request.method === "GET" && again) return new Response(null, { status: 303, headers: { Location: again[1], "Cache-Control": "no-store" } });   // the address an answer was sent to, opened again (a reload, a tab brought back): the page, and nothing is said twice
  if (opened && opened.status >= 500) return plainPage(env, 503, "That did not go through", "Nothing is wrong with your link. Please open it again in a minute.");
  return linkEnded(env);
}
