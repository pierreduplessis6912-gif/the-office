// THE PAPER DOOR (docs/decisions/papers.md): POST /engine/capture/paper (one paper: its pages photographed, or a PDF, in order) and POST /engine/inbox/paper (a file that came with a message, filed as a paper because a PERSON said so). The files
// are kept first; then they are read once, as data, into ONE card where a person says or corrects what it is and where it belongs. Nothing in a paper can make anything but that card, and nothing is recorded before it is approved.
// Who may not record costs (field staff) can still photograph a paper: it goes to the office to approve, and the sender is told so and is given no card.
import type { Env } from "./types";
import { checkIdempotencyKey } from "./auth";
import { contractForHeldType, memberMayUse, proposeCapability } from "./capability-contract";
import { bytesToBase64 } from "./ai";
import { keptAnswers, refuse, replayAs } from "./engine-capture";
import { businessToday } from "./engine/capabilities";
import { withEngineAvailability } from "./engine/availability";
import { editHeld } from "./engine/held-edit";
import { invokeRead, type Member } from "./engine/operations";
import { readPaper, type PaperPage } from "./engine/paper-read";
import { EngineError } from "./engine/errors";
import { addPaperPages } from "./engine/facts";
import { firstPaper, MAX_PAGES, planPages } from "./engine/papers";
import { permissionsFor } from "./engine/permissions";
import { CHANGED_SINCE, seenMark } from "./engine/seen";
import { logCapture } from "./memory";
import { pdfPages } from "./paper-pdf";

export const MAX_PAGE_BYTES = 10 * 1024 * 1024, MAX_PAPER_BYTES = 25 * 1024 * 1024;
interface Page { bytes: ArrayBuffer; type: string }
type Place = { kind: "order" | "job"; id: number } | null;
const okType = (t: string): boolean => /^image\/(jpeg|png|webp)$/.test(t) || t === "application/pdf";
const has = (member: Member) => (p: Parameters<ReturnType<typeof permissionsFor>["has"]>[0]): boolean => permissionsFor(member.caps).has(p);
const mayRecord = (member: Member): boolean => memberMayUse(contractForHeldType("engine.paper.record")!, member);
/** Who may hand a paper to the office: anyone who works with orders, goods or jobs. */
const mayHandIn = (member: Member): boolean => { const p = has(member); return p("purchase.read") || p("goods.receive") || p("job.read"); };

const keep = async (env: Env, page: Page, name: string = crypto.randomUUID()): Promise<number | null> => {
  const pdf = page.type === "application/pdf", key = `engine-captures/paper/${name}.${pdf ? "pdf" : page.type === "image/png" ? "png" : page.type === "image/webp" ? "webp" : "jpg"}`;
  await env.OFFICE_VAULT.put(key, page.bytes);
  return logCapture(env, "[paper — not yet read]", pdf ? "document" : "photo", key);
};
const readable = async (pages: readonly Page[]): Promise<PaperPage[]> => (await Promise.all(pages.map(async (p): Promise<PaperPage[]> => (p.type === "application/pdf" ? pdfPages(p.bytes) : [{ base64: bytesToBase64(p.bytes), mime: p.type }])))).flat();
async function read(env: Env, member: Member, ids: readonly number[], pages: readonly Page[]) {
  const r = await readPaper(env, await readable(pages), businessToday()), shown = r.read ? [r.read.what, r.read.supplierName, r.read.number, ...(r.read.lines ?? []).map((l) => l.description)].filter(Boolean).join(", ") : null;
  const by = mayRecord(member) || !member.email ? "" : `[sent by: ${member.email.replace(/[\]\n]/g, "")}]\n`;   // first, so nothing printed on a paper can pass for it (deliveries.ts sentBy)
  for (const [i, id] of ids.entries()) await env.OFFICE_DB.prepare("UPDATE captures SET raw_text = ? WHERE id = ?").bind(`${by}${i > 0 ? `[page ${i + 1} of a paper, see capture ${ids[0]}]` : shown ? `[paper shows: ${shown.slice(0, 3000)}]` : "[paper — could not be read]"}`, id).run();
  return r;
}

/** Holds the one card for a paper that is already kept. */
async function makeCard(env: Env, member: Member, ids: number[], pages: readonly Page[], from: Place, note: string, said: string, as = ""): Promise<Record<string, unknown>> {
  const captureId = ids[0], got = await read(env, member, ids, pages), who = { ...member, captureId }, asks = !mayRecord(member);
  const hold = async (r: typeof got.read, at: Place) => proposeCapability(env, { capability: "paper.record", payload: { ...(await firstPaper(env, captureId, r, at, as)), pages: ids.slice(1), notRead: got.notRead, note }, transcript: said, source: "photo", interpreter: "model", member: who, asks });
  let held = await hold(got.read, from);
  if (held.status === "refused" && ["invalid_payload", "not_found", "invalid_state", "not_permitted"].includes(held.code)) held = await hold(null, null);   // nothing the reading or the place got wrong may cost the person their card
  if (held.status === "refused") return { status: "captured", captureId, message: `Your paper was kept. ${held.message}` };
  if (asks) return { status: "sent", captureId, message: "Sent to the office. They will check it and approve it." };
  return { status: "held", actionId: held.actionId, captureId, read: got.read !== null, message: got.read ? "Check what it is and where it belongs, then approve." : "The paper could not be read. Say what it is on the card, or take a clearer photo." };
}

export async function engineCapturePaper(request: Request, env: Env, member: Member): Promise<Response> {
  let form: FormData; try { form = await request.formData(); } catch { return refuse(422, "invalid_payload", "The upload must be a form with the pages of a paper."); }
  if (!mayRecord(member) && !mayHandIn(member)) return refuse(403, "not_permitted", "Sending a paper needs permission you do not have, so nothing was done.");
  const files: Array<{ size: number; type: string; arrayBuffer(): Promise<ArrayBuffer> }> = [];   // page1, page2, … in order; typed by shape, as in engine-capture.ts
  for (let i = 1; form.has(`page${i}`); i++) { const f = form.get(`page${i}`) as unknown as (typeof files)[number] | string; if (typeof f === "string") return refuse(422, "invalid_payload", "A page must be a photo or a PDF, so nothing was done."); files.push(f); }
  if (files.length === 0) return refuse(422, "invalid_payload", "No page was sent, so nothing was done.");
  if (files.length > MAX_PAGES) return refuse(422, "invalid_payload", `A paper may have at most ${MAX_PAGES} pages, so nothing was done.`);
  if (files.some((f) => f.size === 0)) return refuse(422, "invalid_payload", "One of the pages is empty, so nothing was done.");
  if (files.some((f) => f.size > MAX_PAGE_BYTES) || files.reduce((n, f) => n + f.size, 0) > MAX_PAPER_BYTES) return refuse(413, "too_large", "The pages are too large to send together, so nothing was done.");
  if (files.some((f) => !okType(f.type))) return refuse(415, "unsupported_type", "A page must be a photo or a PDF, so nothing was done.");
  const place = /^(?:(order|job):([1-9]\d{0,8})|people:(customer|supplier|any))?$/.exec(String(form.get("place") ?? ""));   // the order or job the person was looking at
  if (!place) return refuse(422, "invalid_payload", "The place must be an order, a job or a list of people, so nothing was done.");
  const note = String(form.get("note") ?? "").trim().slice(0, 300), addTo = String(form.get("addTo") ?? ""), seen = String(form.get("seen") ?? "");
  const recorded = String(form.get("paper") ?? "");
  let action: { id: number; type: string; payload: string } | null = null;
  if (addTo !== "") {   // pages of a paper whose card already waits: checked before anything is kept
    if (!/^[1-9]\d{0,9}$/.test(addTo)) return refuse(422, "invalid_payload", "addTo must be a waiting paper, so nothing was done.");
    if (!mayRecord(member)) return refuse(403, "not_permitted", "Changing a card needs permission you do not have, so nothing was done.");
  }
  if (recorded !== "") {   // pages of a paper that was already approved
    if (!/^[1-9]\d{0,9}$/.test(recorded) || addTo !== "") return refuse(422, "invalid_payload", "paper must be a recorded paper, so nothing was done.");
    if (!mayRecord(member)) return refuse(403, "not_permitted", "Adding to a paper needs permission you do not have, so nothing was done.");
  }
  const rawKey = form.get("idempotency_key"), key = typeof rawKey === "string" && rawKey.length > 0 && rawKey.length <= 100 ? rawKey : null;
  const replay = await checkIdempotencyKey(env, key); if (replay) return replayAs(replay);
  const finish = keptAnswers(env, key);
  if (addTo !== "") {
    action = await env.OFFICE_DB.prepare("SELECT id, type, payload FROM pending_actions WHERE id = ? AND status = 'pending' AND type = 'engine.paper.record'").bind(Number(addTo)).first();
    if (!action) return finish(404, { error: "not_found", message: "That paper is not waiting any more, so nothing was added." });
    if (seen !== await seenMark(action.payload)) return finish(409, { error: "stale", message: CHANGED_SINCE });
    if (1 + ((JSON.parse(action.payload) as { pages?: unknown[] }).pages ?? []).length + files.length > MAX_PAGES) return finish(422, { error: "invalid_payload", message: `A paper may have at most ${MAX_PAGES} pages, so nothing was added.` });
  }
  if (recorded !== "") try { await planPages(env, Number(recorded), files.length); } catch (e) { if (e instanceof EngineError) return finish(e.code === "not_found" ? 404 : 422, { error: e.code, message: e.message }); throw e; }
  const pages: Page[] = [], ids: number[] = [];
  for (const f of files) { const page = { bytes: await f.arrayBuffer(), type: f.type }, id = await keep(env, page); if (id === null) return finish(500, { error: "capture_failed", message: "The paper could not be kept, so nothing was done. Please try again." }); pages.push(page); ids.push(id); }
  if (recorded !== "") {
    await addPaperPages(env, { paperId: Number(recorded), captureIds: ids }, { actorEmail: member.email, captureId: ids[0], contract: "paper.pages", contractVersion: 1 });
    return finish(200, { status: "kept", captureIds: ids, message: `${ids.length === 1 ? "The page is" : "The pages are"} kept with the paper. The recorded amounts did not change.` });
  }
  if (action) {
    const got = await read(env, member, ids, pages), out = await editHeld(env, action, member, { seen, changes: [] }, { ids, read: got.read, notRead: got.notRead });
    return finish(out.status, out.body);
  }
  return finish(200, await makeCard(env, member, ids, pages, place[1] ? { kind: place[1] as "order" | "job", id: Number(place[2]) } : null, note, `A paper of ${ids.length} ${ids.length === 1 ? "page" : "pages"}`, place[3] ?? ""));
}

/** A file that came with a message (an emailed bill, a photo) is filed as a paper. Whether this member may see the message is decided where every message file is (inbox.file); the same file never makes a second card. */
export async function engineMessagePaper(request: Request, env: Env, member: Member): Promise<Response> {
  const b = (await request.json().catch(() => null)) as { messageId?: unknown; file?: unknown } | null;
  if (!mayRecord(member)) return refuse(403, "not_permitted", "Filing a paper needs permission you do not have, so nothing was done.");
  if (!b || !Number.isInteger(b.messageId) || (b.messageId as number) < 1 || (b.file !== undefined && (!Number.isInteger(b.file) || (b.file as number) < 0))) return refuse(422, "invalid_payload", "Say which message and which of its files.");
  const file = b.file as number | undefined, none = refuse(404, "not_found", "There is no file for that message."), o = await invokeRead(env, member, "inbox.file", { messageId: b.messageId, ...(file !== undefined ? { file } : {}) });
  if (o.status !== "ok") return none;
  const at = o.result as { key?: string; mime?: string; captureId?: number };
  const key = at.key ?? (await env.OFFICE_DB.prepare("SELECT r2_key FROM captures WHERE id = ?").bind(at.captureId ?? 0).first<{ r2_key: string | null }>())?.r2_key, stored = key ? await env.OFFICE_VAULT.get(key) : null;
  if (!key || !stored) return none;
  const bytes = await stored.arrayBuffer(), head = new Uint8Array(bytes.slice(0, 12)), ascii = String.fromCharCode(...head);   // what it is, by its own first bytes: an email may call a file anything
  const type = ascii.startsWith("%PDF") ? "application/pdf" : head[0] === 0xff && head[1] === 0xd8 ? "image/jpeg" : ascii.slice(1, 4) === "PNG" ? "image/png" : ascii.startsWith("RIFF") && ascii.slice(8) === "WEBP" ? "image/webp" : "";
  if (!type) return refuse(415, "unsupported_type", "That file is not a photo or a PDF, so it cannot be filed as a paper.");
  const name = `message-${b.messageId}-${file ?? "file"}`, before = await env.OFFICE_DB.prepare("SELECT id FROM captures WHERE r2_key LIKE ? ORDER BY id DESC LIMIT 1").bind(`engine-captures/paper/${name}.%`).first<{ id: number }>();
  if (before) {
    const waiting = await env.OFFICE_DB.prepare("SELECT id FROM pending_actions WHERE type = 'engine.paper.record' AND status = 'pending' AND json_extract(payload, '$.captureId') = ?").bind(before.id).first<{ id: number }>();
    if (waiting) return Response.json({ status: "held", actionId: waiting.id, captureId: before.id, read: true, message: "This file is already waiting for you." });
  }
  const id = before?.id ?? (await keep(env, { bytes, type }, name)); if (id === null) return refuse(500, "capture_failed", "The paper could not be kept, so nothing was done. Please try again.");
  return Response.json(await makeCard(await withEngineAvailability(env), member, [id], [{ bytes, type }], null, "", "A file from a message, filed as a paper"));
}
