// The read behind Find and the Money room (finder.ts). Anyone may ask; what comes back holds only records that person could open.
import type { ReadCapability } from "./capabilities";
import { businessToday } from "./capabilities";
import { FIND_KINDS, find, OPEN_KINDS, type FindKind, type FindQuery } from "./finder";

export const recordsFind: ReadCapability<FindQuery> = {
  id: "records.find", label: "Finding any record", permissions: [],
  validate(p) {
    if (typeof p !== "object" || p === null || Array.isArray(p)) return { ok: false, reason: "the request must be an object" };
    const v = p as Record<string, unknown>, stray = Object.keys(v).find((k) => !["text", "kind", "party", "role", "open", "offset", "limit"].includes(k)); if (stray) return { ok: false, reason: `${stray} is not a field of this request` };
    const text = v.text ?? "", kind = v.kind, open = v.open ?? false, offset = v.offset ?? 0, limit = v.limit ?? 30;
    if (typeof text !== "string" || text.length > 120) return { ok: false, reason: "text must be at most 120 characters" };
    if (kind !== undefined && !(FIND_KINDS as readonly unknown[]).includes(kind)) return { ok: false, reason: `kind must be one of ${FIND_KINDS.join(", ")}` };
    if (v.party !== undefined && (!Number.isInteger(v.party) || (v.party as number) < 1)) return { ok: false, reason: "party must be a record number" };
    if (v.role !== undefined && (kind !== "people" || (v.role !== "customer" && v.role !== "supplier"))) return { ok: false, reason: "role goes with people, and is customer or supplier" };
    if (typeof open !== "boolean" || (open && !OPEN_KINDS.includes(kind as FindKind))) return { ok: false, reason: `open goes with one of ${OPEN_KINDS.join(", ")}` };
    if (!Number.isInteger(offset) || (offset as number) < 0 || (offset as number) > 100_000) return { ok: false, reason: "offset must be a whole number" };
    if (!Number.isInteger(limit) || (limit as number) < 1 || (limit as number) > 100) return { ok: false, reason: "limit must be 1 to 100" };
    return { ok: true, value: { text: text.trim(), ...(kind !== undefined ? { kind: kind as FindKind } : {}), ...(v.party !== undefined ? { party: v.party as number } : {}), ...(v.role !== undefined ? { role: v.role as "customer" | "supplier" } : {}), open, offset: offset as number, limit: limit as number } };
  },
  async run(env, viewer, v) { return { ...(await find(env, v, viewer, businessToday())), derivedBy: "finder.find" }; },
};
