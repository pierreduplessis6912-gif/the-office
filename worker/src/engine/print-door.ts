// What the doors to a printed page share, and all of it pure (the engine imports no package): reading what was asked for, making the page's model, and making and reading the path of a ten-minute link. The doors themselves (signing, drawing the PDF) are outside the engine: ../engine-print.ts. The link's path carries WHAT to print and WHO it was made for
// (the member's name and permissions), and the whole path is signed, so it cannot be altered to print anything else or with more permission; after ten minutes it opens nothing.
import type { Env } from "../types";
import { invokeRead, type Member } from "./operations";
import { checkBrandChange } from "./brand";
import { createShare, noteShareOpened, revokeShare } from "./facts";
import { businessToday } from "./capabilities";
import { versionsOf } from "./sent-links";
import { shareMessage, type ShareTo } from "./share-message";
import { newShareId, SHAREABLE_KINDS, shareFor, sharesOf } from "./shares";
import { PRINTABLE_REPORTS, printRecord, printReport, type BrandPreview, type PrintModel, type PrintOutcome } from "./print";

export const PRINT_LINK_TTL_MS = 10 * 60 * 1000;
export type PrintAsk = ({ record: string; params?: undefined } | { report: string; params: Record<string, string> }) & { preview?: BrandPreview };
const MAY_PREVIEW = "can_manage_settings";   // seeing unsaved stationery is part of setting it up

export function parsePrintAsk(url: URL): PrintAsk | { error: string } {
  if (url.searchParams.get("format") !== "pdf") return { error: "format must be pdf (the only format so far)." };
  const record = url.searchParams.get("record"), report = url.searchParams.get("report");
  if ((record === null) === (report === null)) return { error: `Say what to print: record=<kind>/<id> or report=<${PRINTABLE_REPORTS.join(" | ")}>.` };
  let preview: BrandPreview | undefined;
  const rawPreview = url.searchParams.get("preview");
  if (rawPreview !== null) {
    try { const c = checkBrandChange(JSON.parse(rawPreview)); if (!c.ok) return { error: `preview: ${c.reason}` }; preview = c.value as BrandPreview; } catch { return { error: "preview must be the choices as JSON." }; }
  }
  const more = preview ? { preview } : {};
  if (record !== null) return /^[a-z]+\/\d+$/.test(record) ? { record, ...more } : { error: "record must look like document/12." };
  const params: Record<string, string> = {};
  for (const [k, v] of url.searchParams.entries()) if (!["format", "record", "report", "preview"].includes(k)) params[k] = v;
  return { report: report as string, params, ...more };
}

export async function printAsked(env: Env, member: Member, ask: PrintAsk): Promise<PrintOutcome> {
  if (ask.preview && !member.caps.includes(MAY_PREVIEW)) return { status: "refused", code: "not_permitted", message: "Previewing the stationery needs permission this member does not have." };
  if ("record" in ask) { const [kind, id] = ask.record.split("/"); return printRecord(env, member, kind, Number(id), ask.preview); }
  return printReport(env, member, ask.report, ask.params, ask.preview);
}

const b64 = (s: string): string => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string): string => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

export function printLinkPath(ask: PrintAsk, member: Member): string {
  return `/engine/print/${b64(JSON.stringify({ ask, email: member.email, caps: member.caps }))}/pdf`;
}

export async function openPrintLink(env: Env, path: string): Promise<PrintOutcome> {
  const m = path.match(/^\/engine\/print\/([A-Za-z0-9_-]+)\/pdf$/);
  if (!m) return { status: "refused", code: "not_found", message: "There is no such page." };
  let made: { ask: PrintAsk; email: string | null; caps: string[] };
  try { made = JSON.parse(unb64(m[1])); } catch { return { status: "refused", code: "invalid_payload", message: "That link is not valid." }; }
  if (!made || !made.ask || !Array.isArray(made.caps)) return { status: "refused", code: "invalid_payload", message: "That link is not valid." };
  return printAsked(env, { email: made.email ?? null, caps: made.caps }, made.ask);
}

// ---- THE CUSTOMER'S LINK. A document the business sends to the person it is for (an invoice to the customer, a quotation, a purchase order to the supplier). Unlike the member's ten-minute link it opens for a long time (CUSTOMER_LINK_TTL_MS, one value for every customer link), so it is made much narrower:
//  - it names ONE document and ONE SHARE (a recorded fact, shares.ts) and nothing else; it carries no member, no permission and no choices, and cannot print a report or a preview;
//  - it is read as a fixed, minimal viewer (SHARE_VIEWER), never as the member who made it, so the link says nothing about staff;
//  - only kinds meant for outsiders can be shared (an invoice from a supplier, an expense or a goods receipt is the business's own paperwork and never opens this way);
//  - the member who makes it must be able to see that document themselves;
//  - it opens only while its share is active: the business can stop it at any time (revokeShares), and every open by a person is recorded on the document's history (robots that preview a link are not counted).
// The link is signed by the Worker for this exact path and expires on its own; the emergency lever that kills every customer link at once is the session secret (auth.ts).
export { SHAREABLE_KINDS };
const SHARE_VIEWER: Member = { email: null, caps: ["can_know_debtors", "can_make_quotes", "can_know_materials"] };

export const shareLinkPath = (documentId: number, shareId: string): string => `/engine/share/${b64(JSON.stringify({ d: documentId, s: shareId }))}/pdf`;

/** What a member may share: the page must be one they can see, and of a kind meant for outsiders. */
export async function shareAsked(env: Env, member: Member, record: string | null): Promise<{ status: "ok"; id: number; title: string; businessName: string; fileName: string } | Exclude<PrintOutcome, { status: "ok" }>> {
  const m = record === null ? null : record.match(/^document\/(\d+)$/);
  if (!m) return { status: "refused", code: "invalid_payload", message: "Only an invoice, quotation or similar document can be shared: record=document/<number>." };
  const made = await printRecord(env, member, "document", Number(m[1]));
  if (made.status !== "ok") return made;
  if (!made.model.kind || !SHAREABLE_KINDS.includes(made.model.kind)) return { status: "refused", code: "not_permitted", message: "That kind of document is the business's own paperwork and is not sent to customers." };
  return { status: "ok", id: Number(m[1]), title: made.model.subtitle ? `${made.model.title} ${made.model.subtitle}` : made.model.title, businessName: made.model.business.name, fileName: `${made.model.fileName}.pdf` };
}

/** What would be sent and to whom, before any link is made: looking at the send screen makes none. */
export async function lookAtShare(env: Env, member: Member, record: string | null): Promise<{ status: "ok"; id: number; title: string; businessName: string; fileName: string; to: ShareTo } | Exclude<PrintOutcome, { status: "ok" }>> {
  const asked = await shareAsked(env, member, record);
  return asked.status !== "ok" ? asked : { ...asked, to: await shareMessage(env, member, asked.id, asked.title, asked.businessName, businessToday()) };
}

/** Makes the link: the checks above, then the share is RECORDED (who made it, when it stops), and its path is returned for the Worker to sign. */
export async function makeShare(env: Env, member: Member, record: string | null, ttlMs: number): Promise<{ status: "ok"; path: string; title: string; businessName: string; fileName: string; shareId: string; to: ShareTo } | Exclude<PrintOutcome, { status: "ok" }>> {
  const asked = await shareAsked(env, member, record);
  if (asked.status !== "ok") return asked;
  const shareId = newShareId();
  try { await createShare(env, { documentId: asked.id, shareId, expiresAt: new Date(Date.now() + ttlMs).toISOString() }, { actorEmail: member.email, contract: "document.share", contractVersion: 1 }); }
  catch (e) { return { status: "refused", code: (e as { code?: string }).code ?? "invalid_state", message: e instanceof Error ? e.message : "That could not be shared." }; }
  return { status: "ok", path: shareLinkPath(asked.id, shareId), title: asked.title, businessName: asked.businessName, fileName: asked.fileName, shareId, to: await shareMessage(env, member, asked.id, asked.title, asked.businessName, businessToday()) };
}

const NOT_THERE: Exclude<PrintOutcome, { status: "ok" }> = { status: "refused", code: "not_found", message: "There is no such page." };   // however it fails, a stranger learns nothing more

export async function openShareLink(env: Env, path: string, visit: { userAgent?: string | null; now?: number } = {}): Promise<{ status: "ok"; model: PrintModel; documentId: number; shareId: string } | Exclude<PrintOutcome, { status: "ok" }>> {
  const m = path.match(/^\/engine\/share\/([A-Za-z0-9_-]+)\/pdf$/);
  if (!m) return NOT_THERE;
  let d: unknown, sid: unknown;
  try { const j = JSON.parse(unb64(m[1])) as { d?: unknown; s?: unknown }; d = j.d; sid = j.s; } catch { return NOT_THERE; }
  if (typeof d !== "number" || !Number.isInteger(d) || d < 1 || typeof sid !== "string" || !/^[0-9a-f]{16}$/.test(sid)) return NOT_THERE;
  const share = await shareFor(env, sid, d, visit.now);
  if (!share || share.status !== "active") return NOT_THERE;
  const made = await printRecord(env, SHARE_VIEWER, "document", d);
  if (made.status !== "ok" || !made.model.kind || !SHAREABLE_KINDS.includes(made.model.kind)) return NOT_THERE;
  try { await noteShareOpened(env, { documentId: d, shareId: sid, userAgent: visit.userAgent ?? null }, { actorEmail: null, contract: "document.share", contractVersion: 1 }); } catch { /* a page is never refused because the note of it could not be kept */ }
  return { status: "ok", model: made.model, documentId: d, shareId: sid };
}

/** Stops one link (shareId) or every active link of a document (documentId only). The member must be able to see the document. */
export async function revokeShares(env: Env, member: Member, ask: { documentId?: unknown; shareId?: unknown; reason?: unknown }): Promise<{ status: "ok"; revoked: number } | Exclude<PrintOutcome, { status: "ok" }>> {
  if (typeof ask.documentId !== "number" || !Number.isInteger(ask.documentId) || ask.documentId < 1) return { status: "refused", code: "invalid_payload", message: "Say which document: documentId." };
  const seen = await invokeRead(env, member, "records.get", { kind: "document", id: ask.documentId });
  if (seen.status !== "ok") return seen as Exclude<PrintOutcome, { status: "ok" }>;
  // all of a quotation's links means the versions it replaced too: the customer still has those
  const of = ask.shareId === undefined ? await versionsOf(env, ask.documentId) : [ask.documentId];
  const mine = (await sharesOf(env, null)).filter((s) => of.includes(s.documentId) && s.status !== "revoked" && (ask.shareId === undefined || s.shareId === ask.shareId));
  if (ask.shareId !== undefined && mine.length === 0) return { status: "refused", code: "not_found", message: "There is no such link, or it is already stopped." };
  let revoked = 0;
  for (const s of mine) { await revokeShare(env, { documentId: s.documentId, shareId: s.shareId, reason: typeof ask.reason === "string" ? ask.reason : null }, { actorEmail: member.email, contract: "document.share", contractVersion: 1 }); revoked += 1; }
  return { status: "ok", revoked };
}
