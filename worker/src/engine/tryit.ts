// TRY IT NOW AND THE TIPS (docs/decisions/engine-onboarding.md, O4): ONE list of things the owner can say, built from the examples declared beside each capability in speech.ts. Nothing is typed here. An example is offered when the member may use what it does
// (the capability's own permission) and, for a milestone one, when the business's records show the milestone has been reached (a customer, a supplier, a product, an invoice). Nothing is written and no model words anything.
import type { Env } from "../types";
import type { ViewerContext } from "./records";

const count = async (env: Env, sql: string): Promise<number> => ((await env.OFFICE_DB.prepare(sql).first<{ n: number }>())?.n ?? 0);
export interface TryIt { id: string; say: string; kind: "ask" | "propose"; milestone: string | null }

// speech.ts declares its entries here once they exist, and the caller passes the capabilities: this file imports neither, because they would each wait for the other to finish loading
interface Declared { id: string; tryIt?: { say: string; after?: string } }
let declared: readonly Declared[] = [];
export const declareTryIts = (entries: readonly Declared[]): void => { declared = entries; };

export async function tryIts(env: Env, viewer: ViewerContext, capabilities: ReadonlyArray<{ id: string; permissions: readonly string[] }>, writes: ReadonlySet<string>): Promise<{ measure: string; items: TryIt[]; reached: string[]; notes: string[] }> {
  const reached: string[] = [];
  if (await count(env, "SELECT COUNT(*) AS n FROM eng_party_role WHERE role = 'customer'") > 0) reached.push("customer");
  if (await count(env, "SELECT COUNT(*) AS n FROM eng_party_role WHERE role = 'supplier'") > 0) reached.push("supplier");
  if (await count(env, "SELECT COUNT(*) AS n FROM eng_item") > 0) reached.push("product");
  if (await count(env, "SELECT COUNT(*) AS n FROM eng_document WHERE kind = 'invoice'") > 0) reached.push("invoice");
  const items: TryIt[] = [];
  for (const s of declared) {
    if (!s.tryIt) continue;
    const cap = capabilities.find((c) => c.id === s.id);
    if (!cap) continue;
    const needs = cap.permissions, write = writes.has(s.id);
    if (!needs.every((p) => viewer.perms.has(p as never)) || !viewer.available.has(s.id)) continue;
    if (s.tryIt.after && !reached.includes(s.tryIt.after)) continue;
    items.push({ id: s.id, say: s.tryIt.say, kind: write ? "propose" : "ask", milestone: s.tryIt.after ?? null });
  }
  return { measure: "try_it", items, reached, notes: [] };
}
