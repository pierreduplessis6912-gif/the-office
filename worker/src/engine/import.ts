// IMPORTING CUSTOMERS, SUPPLIERS AND PRODUCTS (docs/decisions/engine-onboarding.md, O3b). A list pasted in or picked from a phone becomes ONE held proposal the owner approves, never records. Nothing here writes: `previewImport` reads the list,
// shows which of the owner's columns it took for what (the header matching), which rows it will add and which it will not, and WHY, so what the owner approves is exactly what is shown. Words are the owner's own; nothing is invented or guessed
// beyond the column names below (a name is never made up) and one plain guess, shown in the preview: a name ending in Pty/Ltd/CC and the like is an organisation, any other is a person.
import type { Env } from "../types";
import { checkContact, checkName } from "./parties";
import { checkItemInput } from "./stock";

export const MAX_IMPORT_ROWS = 200, MAX_IMPORT_CHARS = 200_000;
export type ImportEntity = "parties" | "items";
export type PartyRole = "customer" | "supplier";
export interface PartyRow { kind: "person" | "organisation"; name: string; contact?: Record<string, string> }
export interface ItemRow { sku: string; name: string; unit: string }

/** Comma, semicolon or tab separated; quotes may hold the separator, a doubled quote is a quote; a blank line is skipped. */
export function parseCsv(text: string): string[][] {
  const head = text.slice(0, 2000).split(/\r?\n/)[0] ?? "";
  const sep = [",", ";", "\t"].map((c) => ({ c, n: head.split(c).length })).sort((a, b) => b.n - a.n)[0].c;
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quoted) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((c) => c.trim())) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const norm = (h: string): string => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const FIELDS: Record<ImportEntity, Record<string, string[]>> = {
  parties: { name: ["name", "customer", "customer name", "supplier", "supplier name", "client", "client name", "company", "company name", "business name", "account name"], phone: ["phone", "mobile", "cell", "cellphone", "cell phone", "telephone", "tel", "phone number", "mobile number", "contact number"], email: ["email", "e mail", "email address", "mail"], address: ["address", "physical address", "street address", "postal address"], vatNumber: ["vat", "vat number", "vat no", "vat reg", "vat registration"] },
  items: { name: ["name", "item", "item name", "product", "product name", "description", "material", "stock item"], sku: ["sku", "code", "item code", "product code", "part no", "part number", "stock code"], unit: ["unit", "uom", "unit of measure", "measure", "sold by"] },
};
export interface HeaderMatch { header: string; field: string | null }
/** Which of the owner's columns is taken for what. The same field is never taken twice (the first column wins); a column that matches nothing is listed as not used. */
export function matchHeaders(entity: ImportEntity, headers: string[]): HeaderMatch[] {
  const taken = new Set<string>();
  return headers.map((header) => {
    const n = norm(header);
    const field = Object.entries(FIELDS[entity]).find(([f, names]) => !taken.has(f) && names.includes(n))?.[0] ?? null;
    if (field) taken.add(field);
    return { header: header.trim(), field };
  });
}

const ORG = /\b(?:pty|ltd|limited|cc|inc|co|company|trading|trust|holdings|group|projects|enterprises|services|supplies|hardware|interiors|construction|industries)\b/i;
export const guessKind = (name: string): "person" | "organisation" => (ORG.test(name) ? "organisation" : "person");
const sku = (name: string): string => name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "ITEM";

export interface RowResult<R> { line: number; ok: boolean; row?: R; reason?: string }
export interface ImportPreview<R> { entity: ImportEntity; role?: PartyRole; headers: HeaderMatch[]; unused: string[]; rows: RowResult<R>[]; accepted: number; refused: number; truncated: boolean; problem?: string; measure: string }

const dedupe = <T>(rows: RowResult<T>[], keyOf: (r: T) => string, existing: Set<string>, what: string): void => {
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.ok || !r.row) continue;
    const k = keyOf(r.row);
    if (existing.has(k)) { r.ok = false; r.reason = `${what} is already on record`; delete r.row; }
    else if (seen.has(k)) { r.ok = false; r.reason = `${what} is in this list twice (the first is kept)`; delete r.row; }
    else seen.add(k);
  }
};
const lower = (s: string): string => s.trim().replace(/\s+/g, " ").toLowerCase();

export async function previewImport(env: Env, entity: ImportEntity, role: PartyRole | undefined, csv: string): Promise<ImportPreview<PartyRow | ItemRow>> {
  const base = { entity, ...(role ? { role } : {}), measure: "import_preview" };
  const empty = (problem: string): ImportPreview<PartyRow | ItemRow> => ({ ...base, headers: [], unused: [], rows: [], accepted: 0, refused: 0, truncated: false, problem });
  if (typeof csv !== "string" || !csv.trim()) return empty("There is nothing in the list.");
  if (csv.length > MAX_IMPORT_CHARS) return empty("That list is too big to read in one go. Send it in parts.");
  const table = parseCsv(csv);
  if (table.length < 2) return empty("I need a first line naming the columns, and at least one line under it.");
  const headers = matchHeaders(entity, table[0]);
  if (!headers.some((h) => h.field === "name")) return { ...empty(`I could not find a column for the ${entity === "parties" ? "name" : "product name"}. Name the column "Name".`), headers, unused: headers.map((h) => h.header) };
  const col = (f: string): number => headers.findIndex((h) => h.field === f);
  const body = table.slice(1), truncated = body.length > MAX_IMPORT_ROWS;
  const rows: RowResult<PartyRow | ItemRow>[] = [];
  body.slice(0, MAX_IMPORT_ROWS).forEach((cells, i) => {
    const line = i + 2, get = (f: string): string => (col(f) >= 0 ? (cells[col(f)] ?? "").trim() : "");
    if (entity === "parties") {
      const n = checkName(get("name")); if (!n.ok) { rows.push({ line, ok: false, reason: "no name" }); return; }
      const contact: Record<string, unknown> = {}; for (const f of ["phone", "email", "address", "vatNumber"]) if (get(f)) contact[f] = get(f);
      const c = checkContact(contact, false); if (!c.ok) { rows.push({ line, ok: false, reason: c.reason }); return; }
      rows.push({ line, ok: true, row: { kind: guessKind(n.value), name: n.value, ...(Object.keys(c.value).length ? { contact: c.value as Record<string, string> } : {}) } });
    } else {
      const name = get("name"); const item = checkItemInput({ sku: get("sku") || sku(name), name, unit: get("unit") || "each" });
      if (!item.ok) { rows.push({ line, ok: false, reason: item.reason.startsWith("name") || !name ? "no name" : item.reason }); return; }
      rows.push({ line, ok: true, row: { sku: item.value.sku, name: item.value.name, unit: item.value.unit } });
    }
  });
  const q = async <T>(sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);
  if (entity === "parties") {
    const have = new Set((await q<{ name: string }>("SELECT p.name FROM eng_party p JOIN eng_party_role r ON r.party_id = p.id WHERE r.role = ?", role ?? "customer")).map((r) => lower(r.name)));
    dedupe(rows as RowResult<PartyRow>[], (r) => lower(r.name), have, "that name");
  } else {
    const have = new Set((await q<{ sku: string }>("SELECT sku FROM eng_item")).map((r) => r.sku.toLowerCase()));
    dedupe(rows as RowResult<ItemRow>[], (r) => r.sku.toLowerCase(), have, "that product code");
    // two products with the same name but different codes are allowed (they are different products); the same code is not
  }
  const accepted = rows.filter((r) => r.ok).length;
  return { ...base, headers, unused: headers.filter((h) => !h.field).map((h) => h.header), rows, accepted, refused: rows.length - accepted, truncated };
}
