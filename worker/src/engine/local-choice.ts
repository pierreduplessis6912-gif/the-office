// GET IT LOCALLY (docs/decisions/stock-line.md, "Chosen by a person"). Pierre, 2026-12-30: "I dont see the source locally button". The Office works out by itself what cannot come in time (job-ready.ts), but a person may choose it for anything an accepted quotation still needs, whenever they like: then it is on no order and on the shopping list until it is got.
// It is a plan, not a business fact: it moves no stock and no money, so the tap is recorded at once with who and when, and tapping again takes it back.
import type { Env } from "../types";
import { EngineError } from "./errors";
import { eventsAbout } from "./once";

export interface LocalInput { quotationId: number; itemId: number; local: boolean }
export function checkLocal(v: unknown): { ok: true; value: LocalInput } | { ok: false; reason: string } {
  const o = v as Record<string, unknown> | null, whole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1;
  return typeof o === "object" && o !== null && !Array.isArray(o) && Object.keys(o).every((k) => ["quotationId", "itemId", "local"].includes(k)) && whole(o.quotationId) && whole(o.itemId) && typeof o.local === "boolean" ? { ok: true, value: { quotationId: o.quotationId, itemId: o.itemId, local: o.local } } : { ok: false, reason: "Say which product of which quotation is to be got locally." };
}
/** What somebody chose to get locally for a quotation. */
export async function chosenLocal(env: Env, quotationId: number): Promise<Set<number>> {
  const out = new Set<number>(); for (const e of await eventsAbout(env, "material.local", "quotationId", quotationId)) { const p = JSON.parse(e.payload_json) as LocalInput; if (p.local) out.add(p.itemId); else out.delete(p.itemId); } return out;
}
/** The same for what a snag needs: the choice is a plan too, and changed as often as they like until it is ordered (Pierre, 2027-01-01: "if you change your mind you cant"). */
export interface SnagLocal { snagId: number; itemId: number; local: boolean }
export function checkSnagLocal(v: unknown): { ok: true; value: SnagLocal } | { ok: false; reason: string } {
  const o = v as Record<string, unknown> | null, whole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1;
  return typeof o === "object" && o !== null && !Array.isArray(o) && Object.keys(o).every((k) => ["snagId", "itemId", "local"].includes(k)) && whole(o.snagId) && whole(o.itemId) && typeof o.local === "boolean" ? { ok: true, value: { snagId: o.snagId, itemId: o.itemId, local: o.local } } : { ok: false, reason: "Say which product of which snag is to be got locally." };
}
export function requireNeeded(rows: ReadonlyArray<{ itemId: number }>, itemId: number): void { if (!rows.some((r) => r.itemId === itemId)) throw new EngineError("invalid_input", "That product is not on that quotation."); }
