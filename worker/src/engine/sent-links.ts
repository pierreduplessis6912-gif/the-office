// EVERY LINK THAT WAS SENT, IN ONE PLACE (docs/decisions/platform-and-operations.md, "Links you sent"). The shares themselves are shares.ts's; this says for each one which paper it opens, who that is for and whether the paper was replaced since, and only for papers this member may see. A quotation's list holds the
// links of the versions it replaced as well: the customer still has those. READ ONLY; stopping is print-door.ts's.
import type { Env } from "../types";
import { partyProfile } from "./parties";
import { quotationSummary } from "./quotations";
import { recordView, type ViewerContext } from "./records";
import { sharesOf, type ShareInfo } from "./shares";

const SHOWN = 200;
const KIND: Record<string, string> = { invoice: "Invoice", quotation: "Quotation", credit_note: "Credit note", debit_note: "Debit note", purchase_order: "Purchase order" };
export interface SentLink extends ShareInfo { title: string; kind: string; to: string | null; /** The paper was replaced by a newer version since. */ replaced: boolean }

/** A document and, for a quotation, every version it replaced. */
export async function versionsOf(env: Env, documentId: number): Promise<number[]> {
  const out = [documentId];
  for (let q = await quotationSummary(env, documentId); q?.supersedes != null && out.length < 100 && !out.includes(q.supersedes); q = await quotationSummary(env, q.supersedes)) out.push(q.supersedes);
  return out;
}
export async function sentLinks(env: Env, viewer: ViewerContext, documentId: number | null): Promise<{ shares: SentLink[]; more: boolean }> {
  const own = documentId === null ? null : new Set(await versionsOf(env, documentId)), all = (await sharesOf(env, null)).filter((s) => own === null || own.has(s.documentId));
  const papers = new Map<number, Pick<SentLink, "title" | "kind" | "to" | "replaced"> | null>(), shares: SentLink[] = [];
  // the ones that still work first: those are the ones somebody may want to stop, so they are never the ones left off
  const inOrder = [...all.filter((s) => s.status === "active"), ...all.filter((s) => s.status !== "active")];
  let more = false;
  for (const s of inOrder) {
    if (shares.length >= SHOWN) { more = true; break; }
    if (!papers.has(s.documentId)) {
      const d = (await recordView(env, viewer, { kind: "document", id: s.documentId })) ? await env.OFFICE_DB.prepare("SELECT d.kind, d.party_id, n.number AS number FROM eng_document d LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE d.id = ?").bind(s.documentId).first<{ kind: string; number: number | null; party_id: number }>() : null;
      papers.set(s.documentId, d && { title: `${KIND[d.kind] ?? "Document"}${d.number === null ? "" : ` #${d.number}`}`, kind: d.kind, to: (await partyProfile(env, d.party_id))?.name ?? null, replaced: d.kind === "quotation" && (await quotationSummary(env, s.documentId))?.supersededBy != null });
    }
    const paper = papers.get(s.documentId); if (paper) shares.push({ ...s, ...paper });
  }
  return { shares, more };
}
