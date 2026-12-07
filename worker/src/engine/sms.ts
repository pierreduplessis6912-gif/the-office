// THE SMS DOOR (docs/decisions/sms-adapter.md, block 3 of docs/BLOCKS.md): an SMS provider that speaks Twilio's webhook (Twilio itself, and aggregators that copy it) calls this address with every text sent to the business's number.
// Nothing here decides anything about the business: it checks the call really came from the provider (Twilio's signature over the public address and the sorted fields, made with the auth token), checks it is for THIS
// business's number, and hands the text to the inbox (facts.ts addMessage), which keeps it as a fact and matches it ONLY on what is certain (the sender's own number). A text sent twice is kept once (its MessageSid).
import type { Env } from "../types";
import { addMessage } from "./facts";
import { EngineError } from "./errors";
import { isEngineMode } from "./boundary";

const MAX_BODY = 100_000;   // bytes: an SMS is at most 1600 characters; this is generous and small enough to read whole

const b64 = (s: string): Uint8Array | null => { try { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); } catch { return null; } };

/** Twilio's rule: the signature is base64(HMAC-SHA1(authToken, publicAddress + every field's name and value, fields sorted by name)). Checked with the platform's own verify, which does not leak where a wrong one differs. */
export async function signatureOk(token: string, url: string, fields: URLSearchParams, header: string | null): Promise<boolean> {
  if (!token || !header) return false;
  const sig = b64(header.trim());
  if (!sig || sig.length !== 20) return false;
  const names = [...new Set([...fields.keys()])].sort();
  let signed = url;
  for (const n of names) for (const v of fields.getAll(n)) signed += n + v;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(token), { name: "HMAC", hash: "SHA-1" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, new TextEncoder().encode(signed));
}

const str = (v: string | null, max: number): string | null => (v !== null && v.trim() ? v.trim().slice(0, max) : null);
const sameNumber = (a: string, b: string): boolean => a.replace(/\D/g, "") === b.replace(/\D/g, "") && a.replace(/\D/g, "").length >= 7;

/** The address the provider calls: a POST of form fields, one text per call. Nothing is accepted unless the three settings are set and the signature is right. */
export async function handleSms(request: Request, env: Env): Promise<Response> {
  const token = env.SMS_AUTH_TOKEN, number = env.SMS_NUMBER, publicUrl = env.SMS_WEBHOOK_URL;
  if (!token || !number || !publicUrl) return Response.json({ error: "not_set_up", message: "SMS is not connected to this business." }, { status: 503 });
  if (request.method !== "POST") return Response.json({ error: "method not allowed" }, { status: 405 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return Response.json({ error: "too large" }, { status: 413 });
  const fields = new URLSearchParams(raw);
  if (!(await signatureOk(token, publicUrl, fields, request.headers.get("X-Twilio-Signature")))) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!(await isEngineMode(env))) return Response.json({ error: "not_engine_mode", message: "This business does not use the engine, so nothing was kept." }, { status: 409 });
  const to = str(fields.get("To"), 40), from = str(fields.get("From"), 40), sid = str(fields.get("MessageSid") ?? fields.get("SmsSid"), 100);
  const text = str(fields.get("Body"), 1600);
  if (!to || !sameNumber(to, number)) return Response.json({ status: "ok", kept: 0, repeats: 0, ignored: "for another number" });   // answered, so the provider does not send it again
  if (!from || !sid || !/^\+\d{7,15}$/.test(from.replace(/[\s-]/g, ""))) return Response.json({ error: "invalid_input" }, { status: 400 });
  const pictures = Number(fields.get("NumMedia") ?? 0);
  const body = pictures > 0 ? `${text ? text + " " : ""}[${pictures === 1 ? "a picture" : pictures + " pictures"} came with this text, not kept yet]` : text;
  if (!body) return Response.json({ status: "ok", kept: 0, repeats: 0 });
  const ctx = { actorEmail: "sms@channel", contract: "sms.webhook", contractVersion: 1 };
  try {
    const r = await addMessage(env, { channel: "sms", direction: "in", fromName: null, fromAddress: "+" + from.replace(/\D/g, ""), body, externalId: sid }, ctx);
    return Response.json({ status: "ok", kept: r.duplicate ? 0 : 1, repeats: r.duplicate ? 1 : 0 });
  } catch (e) {
    if (e instanceof EngineError) return Response.json({ status: "ok", kept: 0, repeats: 0 });   // a text the inbox refuses is not worth the provider sending again and again
    throw e;                                                                                         // anything else is ours: a failed answer makes the provider send it again
  }
}
