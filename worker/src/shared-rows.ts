// WHAT A BUSINESS HAS OUTSIDE ITS OWN DATABASE (docs/decisions/reliability.md, "A backup that holds for years"). The register all businesses share keeps, for each: that it exists, who may sign in to it, its invitations, its plan
// payments, and the short addresses customers hold (documents, its card, its posts). Without these a restored business would be complete and nobody could open it, and every link it ever sent would be dead. So its own rows go into its
// snapshot. Going back, a row is only ADDED where it is missing: nothing in the shared register is ever changed or removed by one business's restore, and a row that names another business is refused.
import { peekBusinessFromToken } from "./auth";
import type { Env } from "./types";

export interface SharedRow { table: string; row: Record<string, unknown> }
/** The tables that name the business in a column, and that column. */
const OWN: Readonly<Record<string, string>> = { businesses: "id", directory_members: "business_id", invitations: "business_id", billing_orders: "business_id", billing_payments: "business_id", card_links: "business_id", post_links: "business_id", fault_reports: "business_id" };
const LINKS = "short_links";
/** Numbered by the register itself: the number may have gone to another business since, so it is not carried back. */
const NUMBERED = new Set(["invitations", "billing_payments", "fault_reports"]);
const ofLink = (target: unknown): string | null => { const sig = /[?&]sig=([^&#\s]+)/.exec(String(target))?.[1]; return sig ? peekBusinessFromToken(decodeURIComponent(sig)) : null; };
const belongs = (r: SharedRow, business: string): boolean => (r.table === LINKS ? ofLink(r.row.target) === business : OWN[r.table] !== undefined && r.row[OWN[r.table]] === business);
const missing = (e: unknown): boolean => /no such table/i.test(String((e as { message?: string } | null)?.message ?? e));

export async function sharedRows(env: Env, business: string, now = Date.now()): Promise<SharedRow[]> {
  const db = env.SHARED_DB, out: SharedRow[] = []; if (!db) return out;
  for (const [table, column] of Object.entries(OWN)) try { for (const row of (await db.prepare(`SELECT * FROM ${table} WHERE ${column} = ?`).bind(business).all<Record<string, unknown>>()).results ?? []) out.push({ table, row }); } catch (e) { if (!missing(e)) throw e; }
  try {
    for (let after = 0; ;) {
      const page = (await db.prepare(`SELECT rowid AS "__at", * FROM ${LINKS} WHERE rowid > ? AND expires_at > ? ORDER BY rowid LIMIT 1000`).bind(after, now).all<Record<string, unknown>>()).results ?? [];
      for (const { __at, ...row } of page) { after = Number(__at); if (ofLink(row.target) === business) out.push({ table: LINKS, row }); }
      if (page.length < 1000) break;
    }
  } catch (e) { if (!missing(e)) throw e; }
  return out;
}

/** Puts back what is missing. Answers how many rows that was. */
export async function returnSharedRows(env: Env, business: string, rows: readonly SharedRow[]): Promise<number> {
  const db = env.SHARED_DB; let back = 0; if (!db) return 0;
  for (const r of rows) {
    if (!belongs(r, business)) continue;
    const cols = Object.keys(r.row).filter((c) => /^[a-z_]+$/.test(c) && !(c === "id" && NUMBERED.has(r.table))); if (!cols.length) continue;
    try {
      if (r.table === "fault_reports" && (await db.prepare("SELECT 1 AS y FROM fault_reports WHERE business_id = ? AND at = ? AND words = ?").bind(business, r.row.at, r.row.words).first())) continue;   // it has nothing else that says it is the same one
      const done = await db.prepare(`INSERT OR IGNORE INTO ${r.table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).bind(...cols.map((c) => r.row[c] ?? null)).run(); back += Number(done.meta?.changes ?? 0);
    } catch (e) { if (!missing(e)) throw e; }
  }
  return back;
}
