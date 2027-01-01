// NEWS TO A CLOSED APP (docs/decisions/notifications.md): one short line to the phones of the people who may do something about it, through Google's message service (Firebase Cloud Messaging), the only way an Android
// phone wakes an app that is closed. Dormant until the two keys exist (FIREBASE_SERVICE_ACCOUNT, a secret; FIREBASE_APP_CONFIG, the app's google-services.json): without them every door here says so and nothing is sent.
// What leaves for Google is the line itself and the number of the record: never an amount, never a phone number or an address.
import { getRoleCapabilities, getSessionToken, readSessionPayload } from "./auth";
import { forgetPush, pushDevices, recordDevice, savePush } from "./devices";
import { permissionsFor, type EnginePermission } from "./engine/permissions";
import { saidYes } from "./engine/quote-door";
import { askNews, type PostAsk } from "./engine/post-ask";
import { workNews, type Said } from "./engine/sign-off";
import { paidNews } from "./engine/pay-claims";
import type { Env } from "./types";

interface Account { client_email: string; private_key: string; project_id: string }
export interface AppConfig { apiKey: string; appId: string; senderId: string; projectId: string }
export interface News { title: string; body: string; open: string; id: number }

/** The names tools/build/android_scaffold.sh gives them (codemagic.yaml, staging.yml). */
export const REAL_APP = "za.co.websitehub.the_office_live", REHEARSAL_APP = "za.co.websitehub.the_office_live_staging";

const json = (text: string | undefined): Record<string, unknown> | null => { try { const v = JSON.parse(text ?? ""); return typeof v === "object" && v !== null ? v : null; } catch { return null; } };
const words = (v: unknown): string => (typeof v === "string" ? v : "");

function account(env: Env): Account | null {
  const a = json(env.FIREBASE_SERVICE_ACCOUNT), out = { client_email: words(a?.client_email), private_key: words(a?.private_key), project_id: words(a?.project_id) };
  return out.client_email && out.private_key && out.project_id ? out : null;
}

/** What the app needs to ask Google for its own address. Not a secret (it stands in every published app), yet given only to a signed-in person. */
export function appConfig(env: Env): AppConfig | null {
  const a = account(env), g = json(env.FIREBASE_APP_CONFIG) as { project_info?: Record<string, unknown>; client?: Array<{ client_info?: Record<string, unknown>; api_key?: Array<Record<string, unknown>> }> } | null;
  // One file of Google's can name several apps: the rehearsal app and the real one stand in the same project, and a phone's address belongs to the one it was asked for. Each deployment takes its own by name.
  const all = Array.isArray(g?.client) ? g!.client : [], named = (x: (typeof all)[number]): string => words((x.client_info?.android_client_info as Record<string, unknown> | undefined)?.package_name);
  const c = all.find((x) => named(x) === (env.ENVIRONMENT === "staging" ? REHEARSAL_APP : REAL_APP)) ?? (all.some((x) => named(x)) ? undefined : all[0]);
  const out = { apiKey: words(c?.api_key?.[0]?.current_key), appId: words(c?.client_info?.mobilesdk_app_id), senderId: words(g?.project_info?.project_number), projectId: words(g?.project_info?.project_id) };
  return a && out.apiKey && out.appId && out.senderId && out.projectId === a.project_id ? out : null;   // two halves of different projects would never reach a phone
}

const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const part = (o: unknown): string => b64(new TextEncoder().encode(JSON.stringify(o)));
let pass: { for: string; token: string; until: number } | null = null;

async function accessToken(a: Account): Promise<string | null> {
  const now = Date.now();
  if (pass && pass.for === a.client_email && pass.until > now) return pass.token;
  const der = Uint8Array.from(atob(a.private_key.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const iat = Math.floor(now / 1000), head = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: a.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 })}`;
  const sig = b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head))));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${sig}` }).toString() });
  const got = r.ok ? (await r.json()) as { access_token?: string; expires_in?: number } : null;
  if (!got?.access_token) { console.error(`push: no pass from Google (${r.status})`); return null; }
  pass = { for: a.client_email, token: got.access_token, until: now + Math.max(60, (got.expires_in ?? 3600) - 300) * 1000 };
  return pass.token;
}

/** One phone. "gone": the app was removed there, or its address belongs to another project, so that address is forgotten. */
async function toPhone(a: Account, address: string, n: News): Promise<"sent" | "gone" | "failed"> {
  const body = JSON.stringify({ message: { token: address, notification: { title: n.title, body: n.body }, data: { open: n.open, id: String(n.id) }, android: { priority: "HIGH", ttl: "259200s", notification: { channel_id: "customers", tag: `${n.open}-${n.id}` } } } });
  for (let tried = 0; tried < 2; tried++) {
    const token = await accessToken(a); if (!token) return "failed";
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body });
    if (r.ok) return "sent";
    const why = await r.text().catch(() => "");
    if (/UNREGISTERED|SENDER_ID_MISMATCH/.test(why)) return "gone";
    if (r.status === 401) pass = null;
    else if (r.status !== 429 && r.status < 500) { console.error(`push: refused (${r.status})`); return "failed"; }
    if (tried === 0) await new Promise((next) => setTimeout(next, 1000));
  }
  console.error("push: Google did not take it");
  return "failed";
}

async function toAll(env: Env, a: Account, to: Array<{ sid: string; address: string }>, n: News): Promise<number> {
  const done = await Promise.all(to.map(async (d) => { const r = await toPhone(a, d.address, n).catch(() => "failed" as const); if (r === "gone") await forgetPush(env, d.sid); return r; }));
  return done.filter((r) => r === "sent").length;
}

/** To every phone of every active member who may do [needs]. Answers how many it reached. */
export async function tell(env: Env, needs: EnginePermission, n: News): Promise<number> {
  const a = account(env); if (!a) return 0;
  const { results } = await env.OFFICE_DB.prepare("SELECT google_email AS email, role FROM memberships WHERE status = 'active'").all<{ email: string; role: string }>();
  const to: Array<{ sid: string; address: string }> = [];
  for (const m of results) if (permissionsFor(await getRoleCapabilities(env, m.role)).has(needs)) to.push(...(await pushDevices(env, m.email)));
  return toAll(env, a, to, n);
}

/** A customer pressed yes on their page. Never in the customer's way: whatever goes wrong here, their page has already answered. */
export async function tellSaidYes(env: Env, documentId: number): Promise<number> {
  if (!account(env)) return 0;
  const y = await saidYes(env, documentId); if (!y) return 0;
  return tell(env, "quotation.manage", { title: `${y.customer} said yes${y.taken ? ` to ${y.taken}` : ""}`, body: `Quotation #${y.number}. Tap to approve it.`, open: "quote", id: documentId });
}

/** A customer said on their page that an invoice is paid. */
export async function tellSaidPaid(env: Env, documentId: number): Promise<number> {
  if (!account(env)) return 0;
  const n = await paidNews(env, documentId); if (!n) return 0;
  return tell(env, "payment.record", { title: `${n.customer} says they paid`, body: `Invoice #${n.number}. Look in your bank before you approve it.`, open: n.open, id: n.id });
}
/** What a customer said of finished work (engine/sign-off.ts). */
export async function tellOfWork(env: Env, documentId: number, said: Said): Promise<number> {
  if (!account(env)) return 0;
  const n = await workNews(env, documentId, said); return n ? tell(env, "job.manage", { title: n.title, body: n.body, open: said.say === "fix" ? "approve" : "job", id: n.jobId }) : 0;
}
/** Somebody asked for a quote on the page behind a post (engine/post-ask.ts). */
export const tellOfAsk = (env: Env, a: PostAsk, jobId: number): Promise<number> => { if (!account(env)) return Promise.resolve(0); const n = askNews(a, ""); return tell(env, "quotation.manage", { ...n, open: "approve", id: jobId }); };
/** Whether an approved action changed them. */
export const changesBank = (action: { type: string; payload: unknown }): boolean => action.type === "engine.business.brand.set" && /"bank(Accounts|Details)"/.test(String(action.payload));
/** The bank details customers pay into were changed: every owner hears of it, on every phone, so a change nobody meant is not found out by a customer. */
export const tellBankChanged = (env: Env): Promise<number> => (account(env) ? tell(env, "business.manage", { title: "Your bank details were changed", body: "Customers now see the new ones. If this was not you, look under Settings now.", open: "bank_accounts", id: 0 }) : Promise.resolve(0));

/** The rehearsal app is built already signed in, with a sign-in that carries no number of its own (staging.yml, mode live-apk), so one is worked out from it. On staging only: anywhere else such a sign-in gets no news. */
async function rehearsalPhone(env: Env, request: Request): Promise<string | undefined> {
  if (env.ENVIRONMENT !== "staging") return undefined;
  return `rehearsal-${b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(getSessionToken(request) ?? "")))).slice(0, 20)}`;
}

export const isPushDoor = (path: string): boolean => path === "/auth/push" || path === "/auth/push/off" || path === "/auth/push/test";

/** A member's own phone: what the app needs (GET), its address (POST), no more news here (off), and a test that comes ten seconds later, so that the app can be closed first. Only ever the caller's own session. */
export async function handlePush(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, path: string): Promise<Response> {
  const me = await readSessionPayload(env, getSessionToken(request));
  if (!me) return Response.json({ error: "sign in required" }, { status: 401 });
  const config = appConfig(env), sid = me.sid ?? (await rehearsalPhone(env, request)), mine = async () => (sid ? (await pushDevices(env, me.email)).filter((d) => d.sid === sid) : []);
  if (request.method === "GET" && path === "/auth/push") return Response.json({ available: config !== null && !!sid, config, on: (await mine()).length > 0 }, { headers: { "Cache-Control": "no-store" } });
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405 });
  if (path === "/auth/push/off") { if (sid) await forgetPush(env, sid); return Response.json({ status: "off" }); }
  if (!config || !sid) return Response.json({ error: "not_set_up", message: "Notifications are not set up yet." }, { status: 409 });
  if (path === "/auth/push/test") {
    const to = await mine(); if (!to.length) return Response.json({ error: "not_on", message: "This phone does not get notifications yet." }, { status: 409 });
    ctx.waitUntil(new Promise((next) => setTimeout(next, 10_000)).then(() => toAll(env, account(env)!, to, { title: "This is a test", body: "You will see a customer's yes like this, also when the app is closed.", open: "test", id: 0 })).catch(() => 0));
    return Response.json({ status: "coming", seconds: 10 });
  }
  const { token } = (await request.json().catch(() => ({}))) as { token?: unknown };
  if (typeof token !== "string" || !/^[\w:.-]{20,4096}$/.test(token)) return Response.json({ error: "token is required" }, { status: 400 });
  await recordDevice(env, { sid, email: me.email, label: me.dev, iat: me.iat });   // already there after an ordinary sign-in; nothing happens then
  return (await savePush(env, me.email, sid, token)) ? Response.json({ status: "on" }) : Response.json({ error: "no such device" }, { status: 404 });
}
