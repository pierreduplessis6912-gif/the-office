// What the doors to a printed page share, and all of it pure (the engine imports no package): reading what was asked for, making the page's model, and making and reading the path of a ten-minute link. The doors themselves (signing, drawing the PDF) are outside the engine: ../engine-print.ts. The link's path carries WHAT to print and WHO it was made for
// (the member's name and permissions), and the whole path is signed, so it cannot be altered to print anything else or with more permission; after ten minutes it opens nothing.
import type { Env } from "../types";
import type { Member } from "./operations";
import { checkBrandChange } from "./brand";
import { PRINTABLE_REPORTS, printRecord, printReport, type BrandPreview, type PrintOutcome } from "./print";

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
