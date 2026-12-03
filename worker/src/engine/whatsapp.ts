// THE WHATSAPP DOOR (docs/decisions/whatsapp-adapter.md, block 3 of docs/BLOCKS.md): Meta's WhatsApp Cloud API calls this address with every message sent to the business's number. Nothing here decides anything about the business:
// it checks the call really came from Meta (a signature over the exact bytes, made with the app secret), checks it is for THIS business's number, turns each message into the plain words it arrived in, and hands it to the inbox
// (facts.ts addMessage), which keeps it as a fact and matches it ONLY on what is certain (the sender's own number). A message Meta sends twice is kept once (its own message number). Anything this door cannot keep as words (a photo,
// a voice note, a document) is recorded as a line saying so, never silently dropped; the picture or sound itself is NOT kept yet.
import type { Env } from "../types";
import { addMessage } from "./facts";
import { EngineError } from "./errors";
import { isEngineMode } from "./boundary";

const MAX_BODY = 4_000_000;   // bytes: far more than Meta ever sends, small enough to read whole

export interface Incoming { externalId: string; fromAddress: string; fromName: string | null; channel: "whatsapp" | "photo" | "voice"; body: string; receivedAt: string | null }

const hex = (h: string): Uint8Array | null => (/^[0-9a-f]+$/i.test(h) && h.length % 2 === 0 ? Uint8Array.from(h.match(/../g)!.map((b) => parseInt(b, 16))) : null);
/** Does the signature header ("sha256=<hex>") match the exact bytes received, made with the app secret? The comparison is done by the platform's own verify, which does not leak where a wrong signature differs. */
export async function signatureOk(secret: string, raw: string, header: string | null): Promise<boolean> {
  if (!secret || !header || !header.startsWith("sha256=")) return false;
  const sig = hex(header.slice(7));
  if (!sig || sig.length !== 32) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, new TextEncoder().encode(raw));
}

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
/** Every message in a webhook call that is for this number, as plain words. A status update (delivered, read), a reaction and anything for another number are not messages and give nothing. */
export function readWebhook(payload: unknown, phoneNumberId: string): Incoming[] {
  const out: Incoming[] = [];
  const entries = (payload as { entry?: unknown })?.entry;
  if (!Array.isArray(entries)) return out;
  for (const e of entries) for (const ch of Array.isArray((e as { changes?: unknown })?.changes) ? (e as { changes: unknown[] }).changes : []) {
    const value = (ch as { value?: Record<string, unknown> })?.value;
    if (!value || typeof value !== "object") continue;
    if ((value.metadata as { phone_number_id?: unknown } | undefined)?.phone_number_id !== phoneNumberId) continue;
    const names = new Map<string, string>();
    for (const c of Array.isArray(value.contacts) ? value.contacts : []) { const id = str((c as { wa_id?: unknown })?.wa_id, 30), nm = str((c as { profile?: { name?: unknown } })?.profile?.name, 120); if (id && nm) names.set(id, nm); }
    for (const m of Array.isArray(value.messages) ? value.messages : []) {
      const msg = m as Record<string, unknown>;
      const id = str(msg.id, 200), from = str(msg.from, 30), type = str(msg.type, 30);
      if (!id || !from || !type || !/^\d{7,15}$/.test(from)) continue;
      const sub = (msg[type] ?? {}) as Record<string, unknown>;
      let channel: Incoming["channel"] = "whatsapp", body: string | null = null;
      if (type === "text") body = str(sub.body, 4000);
      else if (type === "image") { channel = "photo"; body = str(sub.caption, 1000) ? `[a photo came with this message, not kept yet] ${str(sub.caption, 1000)}` : "[a photo came, not kept yet]"; }
      else if (type === "audio") { channel = "voice"; body = "[a voice note came, not kept yet]"; }
      else if (type === "document") body = `[a document came, not kept yet${str(sub.filename, 120) ? ": " + str(sub.filename, 120) : ""}]${str(sub.caption, 1000) ? " " + str(sub.caption, 1000) : ""}`;
      else if (type === "video") body = "[a video came, not kept yet]";
      else if (type === "location") body = `[a location was sent${str(sub.name, 120) ? ": " + str(sub.name, 120) : ""}${str(sub.address, 200) ? ", " + str(sub.address, 200) : ""}]`;
      else if (type === "button") body = str(sub.text, 500);
      else if (type === "interactive") body = str((sub.button_reply as { title?: unknown } | undefined)?.title, 500) ?? str((sub.list_reply as { title?: unknown } | undefined)?.title, 500);
      else if (type === "reaction") continue;
      else body = `[a ${type} message came, not kept]`;
      if (!body) continue;
      const ts = Number(msg.timestamp);
      const at = Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : null;
      out.push({ externalId: id, fromAddress: "+" + from, fromName: names.get(from) ?? null, channel, body, receivedAt: at && at.getTime() <= Date.now() + 3_600_000 ? at.toISOString() : null });
    }
  }
  return out;
}

/** The address Meta calls. GET answers its one-off "is this really yours?" check with the shared word; POST is a delivery. Nothing is accepted unless the secret is set and the signature is right. */
export async function handleWhatsapp(request: Request, env: Env): Promise<Response> {
  const secret = env.WHATSAPP_APP_SECRET, verify = env.WHATSAPP_VERIFY_TOKEN, numberId = env.WHATSAPP_PHONE_NUMBER_ID;
  if (!secret || !verify || !numberId) return Response.json({ error: "not_set_up", message: "WhatsApp is not connected to this business." }, { status: 503 });
  const url = new URL(request.url);
  if (request.method === "GET") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === verify && url.searchParams.get("hub.challenge");
    return ok ? new Response(url.searchParams.get("hub.challenge")!, { status: 200, headers: { "Content-Type": "text/plain" } }) : Response.json({ error: "forbidden" }, { status: 403 });
  }
  if (request.method !== "POST") return Response.json({ error: "method not allowed" }, { status: 405 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return Response.json({ error: "too large" }, { status: 413 });
  if (!(await signatureOk(secret, raw, request.headers.get("X-Hub-Signature-256")))) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!(await isEngineMode(env))) return Response.json({ error: "not_engine_mode", message: "This business does not use the engine, so nothing was kept." }, { status: 409 });
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return Response.json({ error: "invalid_input" }, { status: 400 }); }
  const ctx = { actorEmail: "whatsapp@channel", contract: "whatsapp.webhook", contractVersion: 1 };
  let kept = 0, repeats = 0;
  for (const m of readWebhook(payload, numberId)) {
    try {
      const r = await addMessage(env, { channel: m.channel, direction: "in", fromName: m.fromName, fromAddress: m.fromAddress, body: m.body, receivedAt: m.receivedAt ?? undefined, externalId: m.externalId }, ctx);
      if (r.duplicate) repeats++; else kept++;
    } catch (e) {
      if (e instanceof EngineError) continue;   // a message the inbox refuses (too long, empty) is not worth Meta sending again and again
      throw e;                                    // anything else is ours: a failed answer makes Meta send it again
    }
  }
  return Response.json({ status: "ok", kept, repeats });
}
