// VOICE CAPTURE INTO AN ENGINE BUSINESS (docs/decisions/engine-capture.md, approved by Pierre 2026-11-14): POST /engine/capture/audio, multipart {audio, idempotency_key?}.
// RECEPTACLE FIRST: the file goes to R2 and a capture row points at it BEFORE anything is understood, so nothing said is lost when hearing or reading fails. THEN the transcript goes through the SAME interpreter as typed text
// (engine/interpret.ts): a read is answered, a write is HELD for a person, nothing is approved and nothing is recorded as money here. This file lives outside the engine folder on purpose: the engine imports no legacy module
// (tools/engine-ownership.test.js R3), and hearing (ai.ts), the retry guard (auth.ts) and capture rows (memory.ts) are legacy modules.
import type { Env } from "./types";
import { bytesToBase64, describeImage, transcribe } from "./ai";
import { checkIdempotencyKey, completeIdempotencyKey } from "./auth";
import { logCapture } from "./memory";
import { interpretSentence } from "./engine/interpret";
import { interpretAnswer } from "./engine/routes";
import { addMessage, matchMessage } from "./engine/facts";
import { invokeRead, type Member } from "./engine/operations";
import { EngineError } from "./engine/errors";
import { permissionsFor } from "./engine/permissions";
import { isJobPhoto } from "./engine/job-photos";
import { mayOpenPaper } from "./engine/papers";
import { SHOW_PREFIX } from "./engine/quote-photos";

export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const PENDING = "[voice note — not yet heard]";
const UNHEARD = "[voice note — could not be heard]";

export const refuse = (status: number, error: string, message: string): Response => Response.json({ error, message }, { status });

/** The retry guard (auth.ts, legacy) replays a stored answer as HTTP 200. A refused answer is stored here WITH its status and replayed with it: a client that reads only the status must not take a retried refusal for a success (capture proof run 43707565563, S5). Rows stored without a status replay as before. */
const STATUS_KEY = "__status";
export async function replayAs(replay: Response): Promise<Response> {
  const text = await replay.text();
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    if (o && typeof o === "object" && typeof o[STATUS_KEY] === "number") {
      const { [STATUS_KEY]: st, ...rest } = o;
      return new Response(JSON.stringify(rest), { status: st as number, headers: replay.headers });
    }
  } catch { /* not JSON: replay as stored */ }
  return new Response(text, { status: replay.status, headers: replay.headers });
}
/** Answers, and keeps the answer under the retry guard's key: a refusal with its status, a failure that may pass not at all. */
export const keptAnswers = (env: Env, key: string | null) => async (status: number, body: Record<string, unknown>): Promise<Response> => {
  if (status < 500) await completeIdempotencyKey(env, key, JSON.stringify(status === 200 ? body : { ...body, [STATUS_KEY]: status })); else if (key) await env.OFFICE_DB.prepare("DELETE FROM idempotency_keys WHERE key = ?").bind(key).run();
  return Response.json(body, { status });
};
// FILED TO THE INBOX (docs/decisions/capture-to-inbox.md): when the PERSON says a voice note or a photo is something that came in (a customer's voice message, a picture of the site), it is filed as an inbox message linked to its capture. What it says or shows is data and is NEVER given to the
// interpreter, so nothing in it can make a held action. If the person also says which customer (and job) it is about, that is a match BY A PERSON; otherwise it waits in the inbox for one.
/** The customer and job the person named with the file: whole numbers or nothing. A job without a customer, or anything else, is refused before anything is stored. */
function inboxTarget(form: FormData): { partyId: number | null; jobId: number | null } | null {
  const num = (v: unknown): number | null | "bad" => (v === null || v === "" ? null : typeof v === "string" && /^\d{1,9}$/.test(v) && Number(v) > 0 ? Number(v) : "bad");
  const p = num(form.get("partyId")), j = num(form.get("jobId"));
  if (p === "bad" || j === "bad" || (j !== null && p === null)) return null;
  return { partyId: p, jobId: j };
}
async function fileToInbox(env: Env, member: { email: string | null }, captureId: number, channel: "voice" | "photo", body: string, target: { partyId: number | null; jobId: number | null }): Promise<Record<string, unknown>> {
  const ctx = { actorEmail: member.email, captureId, contract: "capture.inbox", contractVersion: 1 };
  const filed = await addMessage(env, { channel, direction: "in", fromName: null, fromAddress: null, body: body.slice(0, 8000) }, ctx);
  if (target.partyId === null) return { messageId: filed.messageId, matched: null };
  try {
    await matchMessage(env, { messageId: filed.messageId, partyId: target.partyId, jobId: target.jobId }, ctx);
    return { messageId: filed.messageId, matched: { partyId: target.partyId, jobId: target.jobId } };
  } catch (e) {
    if (e instanceof EngineError) return { messageId: filed.messageId, matched: null, matchRefused: e.message };   // kept, unmatched, and said so
    throw e;
  }
}

export async function engineCaptureAudio(request: Request, env: Env, member: { email: string | null; caps: readonly string[] }): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse(422, "invalid_payload", "The upload must be a form with an audio file.");
  }
  const audio = form.get("audio") as unknown as { size: number; type: string; arrayBuffer(): Promise<ArrayBuffer> } | string | null;   // a File; typed by shape because the build environment's FormData typing lacks File
  if (!audio || typeof audio === "string") return refuse(422, "invalid_payload", "No audio file was sent, so nothing was done.");
  if (audio.size === 0) return refuse(422, "invalid_payload", "The audio file is empty, so nothing was done.");
  if (audio.size > MAX_AUDIO_BYTES) return refuse(413, "too_large", "The voice note is too long (over 10 MB), so nothing was done.");
  if (!/^audio\//.test(audio.type)) return refuse(415, "unsupported_type", "That is not an audio file, so nothing was done.");
  const rawKey = form.get("idempotency_key");
  const idempotencyKey = typeof rawKey === "string" && rawKey.length > 0 && rawKey.length <= 100 ? rawKey : null;
  const rawIntent = form.get("intent");
  const intent = typeof rawIntent === "string" ? rawIntent.trim() : "";
  if (intent && intent !== "inbox") return refuse(422, "invalid_payload", "That is not something a voice note can be filed as here, so nothing was done.");
  const target = inboxTarget(form);
  if (!target) return refuse(422, "invalid_payload", "The customer and job must be whole numbers, and a job needs its customer, so nothing was done.");
  const replay = await checkIdempotencyKey(env, idempotencyKey);   // a dropped network cannot capture the same note twice
  if (replay) return await replayAs(replay);
  const finish = keptAnswers(env, idempotencyKey);

  const bytes = await audio.arrayBuffer();
  const key = `engine-captures/voice/${Date.now()}-${crypto.randomUUID()}.m4a`;
  await env.OFFICE_VAULT.put(key, bytes);
  const captureId = await logCapture(env, PENDING, "voice", key);
  if (captureId === null) return await finish(500, { error: "capture_failed", message: "The voice note could not be kept, so nothing was done. Please try again." });

  const { transcript } = await transcribe(env, bytes);
  const text = typeof transcript === "string" ? transcript.trim() : "";
  if (!text) {
    await env.OFFICE_DB.prepare("UPDATE captures SET raw_text = ? WHERE id = ?").bind(UNHEARD, captureId).run();
    if (intent === "inbox") return await finish(200, { status: "filed", captureId, transcript: null, ...(await fileToInbox(env, member, captureId, "voice", UNHEARD, target)), message: "Your voice note was filed in the inbox, but it could not be heard." });
    return await finish(200, { status: "captured", captureId, transcript: null, message: "Your voice note was saved, but it could not be heard, so nothing was done." });
  }
  await env.OFFICE_DB.prepare("UPDATE captures SET raw_text = ? WHERE id = ?").bind(text, captureId).run();   // the capture row now holds what was said
  if (intent === "inbox") return await finish(200, { status: "filed", captureId, transcript: text, ...(await fileToInbox(env, member, captureId, "voice", text, target)), message: "Your voice note was filed in the inbox. Nothing in it was acted on." });
  const r = await interpretSentence(env, { ...member, captureId }, text, new Date().toISOString().slice(0, 10), { explain: true });
  const answer = interpretAnswer(r, (env as unknown as { ENGINE_REHEARSAL?: string }).ENGINE_REHEARSAL === "1");
  return await finish(answer.status, { ...answer.body, transcript: text, captureId });
}

// PHOTOS AND DOCUMENTS (docs/decisions/engine-capture-image.md, slice 1). Same receptacle-first shape as a voice note, with one more rule: WHAT A PICTURE SHOWS IS A READING, NEVER A COMMAND.
// The reading is kept on the capture row and shown back; it is never given to the interpreter, so words inside a photograph cannot make a held action. Only a caption actually TYPED with the file goes through the interpreter,
// exactly as typed text (the legacy caption rule: a subject comes only from something said, never guessed from the file). A PDF is kept and said to be not yet read (reading one is a later step).
const NOT_READ = /^\[(image description failed|could not describe image)/;

export async function engineCaptureImage(request: Request, env: Env, member: { email: string | null; caps: readonly string[] }, kind: "photo" | "document"): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse(422, "invalid_payload", `The upload must be a form with a ${kind} file.`);
  }
  const file = form.get(kind) as unknown as { size: number; type: string; arrayBuffer(): Promise<ArrayBuffer> } | string | null;
  if (!file || typeof file === "string") return refuse(422, "invalid_payload", `No ${kind} file was sent, so nothing was done.`);
  if (file.size === 0) return refuse(422, "invalid_payload", `The ${kind} file is empty, so nothing was done.`);
  if (file.size > MAX_IMAGE_BYTES) return refuse(413, "too_large", `The ${kind} is too large (over 10 MB), so nothing was done.`);
  const isImage = /^image\//.test(file.type), isPdf = file.type === "application/pdf";
  if (!(isImage || (kind === "document" && isPdf))) return refuse(415, "unsupported_type", kind === "photo" ? "That is not an image, so nothing was done." : "That is not an image or a PDF, so nothing was done.");
  const rawKey = form.get("idempotency_key");
  const idempotencyKey = typeof rawKey === "string" && rawKey.length > 0 && rawKey.length <= 100 ? rawKey : null;
  const rawIntent = form.get("intent");
  const intent = typeof rawIntent === "string" ? rawIntent.trim() : "";
  if (intent && intent !== "expense" && intent !== "supplier_bill" && !((intent === "inbox" || intent === "evidence" || intent === "show") && kind === "photo")) return refuse(422, "invalid_payload", "That is not something a picture can be recorded as here, so nothing was done.");   // the person's own words, checked before anything is stored
  const target = inboxTarget(form);
  if (!target) return refuse(422, "invalid_payload", "The customer and job must be whole numbers, and a job needs its customer, so nothing was done.");
  const rawCaption = form.get("caption");
  const caption = typeof rawCaption === "string" ? rawCaption.trim().slice(0, 2000) : "";
  const replay = await checkIdempotencyKey(env, idempotencyKey);
  if (replay) return await replayAs(replay);
  const finish = keptAnswers(env, idempotencyKey);

  const bytes = await file.arrayBuffer();
  const ext = isPdf ? "pdf" : file.type.includes("png") ? "png" : "jpg";
  const key = `engine-captures/${intent === "evidence" || intent === "show" ? intent : kind}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  await env.OFFICE_VAULT.put(key, bytes);
  const captureId = await logCapture(env, `[${kind} — not yet read]`, kind, key);
  if (captureId === null) return await finish(500, { error: "capture_failed", message: `The ${kind} could not be kept, so nothing was done. Please try again.` });

  // Evidence for a delivery (docs/decisions/deliveries.md): kept as it is and looked at by people. No model reads it, and nothing is done with it until a person puts it on a card.
  // A photo to show with a quote (engine/quote-photos.ts) is kept the same way: nothing reads it, and it is on no quote until a person puts it there.
  if (intent === "evidence" || intent === "show") return await finish(200, { status: "kept", captureId, message: "Your photo was kept." });

  let description: string | null = null;
  if (isImage) {
    const d = await describeImage(env, bytesToBase64(bytes), file.type).catch(() => "");
    description = d && !NOT_READ.test(d) ? d : null;
  }
  const label = description ? `[${kind} shows: ${description}]` : `[${kind} — not yet read]`;
  await env.OFFICE_DB.prepare("UPDATE captures SET raw_text = ? WHERE id = ?").bind(caption ? `${caption}\n${label}` : label, captureId).run();
  if (intent === "inbox") return await finish(200, { status: "filed", captureId, description, ...(await fileToInbox(env, member, captureId, "photo", caption ? `${caption}\n${label}` : label, target)), message: description ? "Your photo was filed in the inbox. Nothing in it was acted on." : "Your photo was filed in the inbox, but it was not read." });
  if (intent === "expense" || intent === "supplier_bill") {
    // The person SAID what this is (a button, not the picture). What it shows is data: only that ONE capability is offered to the interpreter, so words inside a photograph cannot make anything else.
    if (!description) return await finish(200, { status: "captured", captureId, description, message: `Your ${kind} was saved, but it was not read, so nothing was done.` });
    const text = `Read from a photograph of ${intent === "expense" ? "a receipt" : "a supplier bill"}:\n${description.slice(0, 3000)}${caption ? `\nThe person added: ${caption}` : ""}`;
    const r = await interpretSentence(env, { ...member, captureId }, text, new Date().toISOString().slice(0, 10), { only: [intent === "expense" ? "expense.record" : "supplier_invoice.record"], fromReading: true });
    const answer = interpretAnswer(r, (env as unknown as { ENGINE_REHEARSAL?: string }).ENGINE_REHEARSAL === "1");
    return await finish(answer.status, { ...answer.body, description, captureId });
  }
  if (!caption) return await finish(200, { status: "captured", captureId, description, message: description ? `Your ${kind} was saved and read. Nothing was done with it: say what it is for and it can be acted on.` : `Your ${kind} was saved, but it was not read, so nothing was done.` });
  const today = new Date().toISOString().slice(0, 10), rehearsal = (env as unknown as { ENGINE_REHEARSAL?: string }).ENGINE_REHEARSAL === "1";
  const r = await interpretSentence(env, { ...member, captureId }, caption, today);
  const answer = interpretAnswer(r, rehearsal);
  return await finish(answer.status, { ...answer.body, description, captureId });
}

/** GET /engine/evidence?photoId=N: a photo kept for a delivery, for a member who may see orders, or with a job, for one who may see jobs, or a photographed paper, for a member who may see the record it belongs to. Any other number answers as one that does not exist. */
export async function engineEvidencePhoto(env: Env, member: Member, url: URL): Promise<Response> {
  const none = refuse(404, "not_found", "There is no such photo."), id = Number(url.searchParams.get("photoId"));
  if (!Number.isInteger(id) || id < 1) return none;
  const perms = permissionsFor(member.caps);
  const row = await env.OFFICE_DB.prepare("SELECT r2_key FROM captures WHERE id = ?").bind(id).first<{ r2_key: string | null }>();
  const may = row?.r2_key?.startsWith("engine-captures/proof/") ? perms.has("payment.record") : row?.r2_key?.startsWith("engine-captures/evidence/") ? perms.has("purchase.read") || (perms.has("job.read") && await isJobPhoto(env, id)) || await mayOpenPaper(env, id, (p) => perms.has(p)) : row?.r2_key?.startsWith("engine-captures/paper/") ? await mayOpenPaper(env, id, (p) => perms.has(p)) : row?.r2_key?.startsWith(SHOW_PREFIX) ? perms.has("quotation.read") : false;
  const stored = may && row?.r2_key ? await env.OFFICE_VAULT.get(row.r2_key) : null;
  if (!stored) return none;
  return new Response(await stored.arrayBuffer(), { headers: { "Content-Type": ({ png: "image/png", webp: "image/webp", pdf: "application/pdf" } as Record<string, string>)[row!.r2_key!.split(".").pop()!] ?? "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

/** GET /engine/inbox/file?messageId=N: the voice note or photo kept with a message, for a member who may see that message (the engine decides: `inbox.file`). A hidden message and a missing one answer the same. Nothing is changed. */
export async function engineMessageFile(env: Env, member: Member, url: URL): Promise<Response> {
  const id = Number(url.searchParams.get("messageId"));
  if (!Number.isInteger(id) || id < 1) return refuse(422, "invalid_payload", "messageId must be a record number.");
  const fileParam = url.searchParams.get("file");
  const fileNo = fileParam === null ? undefined : Number(fileParam);
  if (fileNo !== undefined && (!Number.isInteger(fileNo) || fileNo < 0)) return refuse(422, "invalid_payload", "file must be the number of an attachment, counting from 0.");
  const o = await invokeRead(env, member, "inbox.file", { messageId: id, ...(fileNo !== undefined ? { file: fileNo } : {}) });
  if (o.status !== "ok") return refuse(o.status === "refused" && (o as { code?: string }).code === "not_permitted" ? 403 : 404, "not_found", "There is no file for that message.");
  if (fileNo !== undefined) {   // an attachment kept with an email: served as the type it came as, never run by the browser
    const kept = o.result as { key: string; name: string; mime: string };
    const got = await env.OFFICE_VAULT.get(kept.key);
    if (!got) return refuse(404, "not_found", "There is no file for that message.");
    return new Response(got.body, { headers: { "Content-Type": kept.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(kept.name)}`, "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }
  const captureId = (o.result as { captureId: number }).captureId;
  const row = await env.OFFICE_DB.prepare("SELECT r2_key FROM captures WHERE id = ?").bind(captureId).first<{ r2_key: string | null }>();
  const stored = row?.r2_key ? await env.OFFICE_VAULT.get(row.r2_key) : null;
  if (!row?.r2_key || !stored) return refuse(404, "not_found", "There is no file for that message.");
  const ext = row.r2_key.split(".").pop() ?? "";
  const type = ext === "m4a" ? "audio/mp4" : ext === "png" ? "image/png" : ext === "pdf" ? "application/pdf" : "image/jpeg";
  return new Response(stored.body, { headers: { "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
