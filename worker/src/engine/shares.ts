// THE LINKS SENT TO CUSTOMERS, AS FACTS. A customer link (print-door.ts) names one document and a SHARE; the share is a recorded fact, so the business can see what it sent, whether it was opened, and stop it:
//   document.shared          a link was made for a document (who made it, when it stops working)
//   document.share_opened    the person opened it (not counted when the visitor is a link-preview robot such as WhatsApp's, and at most once in OPEN_EVERY_MS per share, so refreshing does not fill the history)
//   document.share_revoked   the business stopped it (who, optionally why)
// The state of a share is DERIVED from those events (never an edited row): a link opens only while its share exists for that document, is not revoked, and has not passed its end date. All of it shows in the document's own history.
// This file reads and decides; facts.ts is the one place the events are written.
import type { Env } from "../types";

export const SHAREABLE_KINDS: readonly string[] = ["invoice", "quotation", "credit_note", "debit_note", "purchase_order"];
export const OPEN_EVERY_MS = 30 * 60 * 1000;     // one recorded open per share in this time
export const MAX_OPENS_RECORDED = 40;            // and no more than this many in all, so a leaked link cannot fill the books
export const SHARE_EVENT_TYPES = ["document.shared", "document.share_opened", "document.share_revoked"] as const;

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {}; } catch { return {}; } };

export interface ShareInfo {
  shareId: string; documentId: number; createdAt: string; createdBy: string | null; expiresAt: string;
  status: "active" | "revoked" | "expired";
  revokedAt: string | null; revokedBy: string | null; reason: string | null;
  opens: number; firstOpenedAt: string | null; lastOpenedAt: string | null;
}

/** A visitor that is a program fetching the link to make a preview or to index it, not the person it was sent to. An empty or unknown agent is not counted either: only a recognisable browser is. */
export function looksLikeRobot(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  if (!ua) return true;
  if (/bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|discord|skype|curl|wget|python|node-fetch|axios|go-http|java\//i.test(ua)) return true;
  return !/mozilla|safari|chrome|firefox|edg|opera|okhttp|cfnetwork|dart/i.test(ua);
}

/** The program a chat app sends ahead to draw the little card under a link. */
export const looksLikePreview = (userAgent: string | null | undefined): boolean => /^whatsapp|facebookexternalhit|telegrambot|slackbot|discordbot|skypeuripreview|twitterbot|linkedinbot/i.test((userAgent ?? "").trim());

const when = (iso: string): number => Date.parse(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z");

/** Every share made for a document (or all documents), folded from the events, newest first. */
export async function sharesOf(env: Env, documentId: number | null, now: number = Date.now()): Promise<ShareInfo[]> {
  const rows = await many<{ id: number; type: string; occurred_at: string; actor_email: string | null; reason: string | null; payload_json: string }>(env,
    "SELECT id, type, occurred_at, actor_email, reason, payload_json FROM eng_event WHERE type IN ('document.shared', 'document.share_opened', 'document.share_revoked') ORDER BY id");
  const byId = new Map<string, ShareInfo>();
  for (const e of rows) {
    const p = parse(e.payload_json);
    const sid = typeof p.shareId === "string" ? p.shareId : null;
    if (!sid) continue;
    if (e.type === "document.shared") {
      if (typeof p.documentId !== "number" || typeof p.expiresAt !== "string") continue;
      byId.set(sid, { shareId: sid, documentId: p.documentId, createdAt: e.occurred_at, createdBy: e.actor_email, expiresAt: p.expiresAt, status: "active", revokedAt: null, revokedBy: null, reason: null, opens: 0, firstOpenedAt: null, lastOpenedAt: null });
      continue;
    }
    const s = byId.get(sid);
    if (!s) continue;
    if (e.type === "document.share_revoked" && s.status !== "revoked") { s.status = "revoked"; s.revokedAt = e.occurred_at; s.revokedBy = e.actor_email; s.reason = e.reason; }
    if (e.type === "document.share_opened") { s.opens += 1; s.firstOpenedAt ??= e.occurred_at; s.lastOpenedAt = e.occurred_at; }
  }
  const out = [...byId.values()].filter((s) => documentId === null || s.documentId === documentId);
  for (const s of out) if (s.status === "active" && when(s.expiresAt) <= now) s.status = "expired";
  return out.reverse();
}

/** The one share a link names, only if it was made for THIS document. */
export async function shareFor(env: Env, shareId: string, documentId: number, now: number = Date.now()): Promise<ShareInfo | null> {
  return (await sharesOf(env, documentId, now)).find((s) => s.shareId === shareId) ?? null;
}

/** Whether an open should be recorded now: not a robot, not too soon after the last recorded one, and not past the cap. */
export function shouldRecordOpen(s: ShareInfo, userAgent: string | null | undefined, now: number = Date.now()): boolean {
  if (s.status !== "active" || looksLikeRobot(userAgent)) return false;
  if (s.opens >= MAX_OPENS_RECORDED) return false;
  return !s.lastOpenedAt || now - when(s.lastOpenedAt) >= OPEN_EVERY_MS;
}

/** The events of a document's shares, for its history. */
export async function shareEventIds(env: Env, documentId: number): Promise<number[]> {
  const rows = await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type IN ('document.shared', 'document.share_opened', 'document.share_revoked') ORDER BY id");
  return rows.filter((e) => Number(parse(e.payload_json).documentId) === documentId).map((e) => e.id);
}

/** A share's name: 16 random hexadecimal characters, unguessable and meaningless. */
export function newShareId(): string {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
