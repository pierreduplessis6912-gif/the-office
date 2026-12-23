// What the records show with one customer or supplier since a day: the facts put beside something said that day (moments.ts, story.ts). It imports nothing that reads capabilities, so either may use it.
import type { Env } from "../types";
import { openProblems } from "./deliveries";

/** The day it was said on the business's own clock (SAST): said just after midnight is said today, not yesterday. */
export const dayOf = (at: string): string => { const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : `${at.replace(" ", "T")}Z`); return Number.isNaN(t) ? at.slice(0, 10) : new Date(t + 2 * 3_600_000).toISOString().slice(0, 10); };

/** What the records show since that day: the facts beside the words. */
export async function sinceThen(env: Env, partyId: number, on: string): Promise<{ boughtFromThemTimes: number; soldToThemTimes: number; badDeliveriesStillOpen: number }> {
  const rows = (await env.OFFICE_DB.prepare("SELECT d.kind, COUNT(*) AS n FROM eng_document d WHERE d.party_id = ? AND d.issued_on > ? AND NOT EXISTS (SELECT 1 FROM eng_reversal r WHERE r.document_id = d.id) GROUP BY d.kind").bind(partyId, on).all<{ kind: string; n: number }>()).results ?? [];
  const of = (...k: string[]) => rows.filter((r) => k.includes(r.kind)).reduce((t, r) => t + Number(r.n), 0), name = (await env.OFFICE_DB.prepare("SELECT 1 AS ok FROM eng_document WHERE party_id = ? AND kind = 'purchase_order' LIMIT 1").bind(partyId).first<{ ok: number }>()) !== null;
  let bad = 0; if (name) for (const p of await openProblems(env)) { const d = await env.OFFICE_DB.prepare("SELECT party_id FROM eng_document WHERE id = ?").bind(p.orderId).first<{ party_id: number }>(); if (d?.party_id === partyId && p.receivedOn > on) bad += 1; }
  return { boughtFromThemTimes: of("supplier_invoice", "expense"), soldToThemTimes: of("invoice"), badDeliveriesStillOpen: bad };
}
