// THE PRICE LIST DOOR (docs/decisions/price-list-load.md): POST /engine/price-lists/read takes a supplier's list as a file and answers with the lines and price columns found in it. The file is read once and not kept; nothing is recorded.
import { refuse } from "./engine-capture";
import { permissionsFor } from "./engine/permissions";
import type { Member } from "./engine/operations";
import { readPriceList } from "./engine/price-list";
import { readListFile } from "./list-file";

export const MAX_LIST_BYTES = 10 * 1024 * 1024;
export async function enginePriceListFile(request: Request, member: Member): Promise<Response> {
  if (!permissionsFor(member.caps).has("stock.manage")) return refuse(403, "not_permitted", "Loading a price list needs permission you do not have, so nothing was done.");
  let form: FormData; try { form = await request.formData(); } catch { return refuse(422, "invalid_payload", "The list must be sent as a file."); }
  const f = form.get("list") as unknown as { size: number; arrayBuffer(): Promise<ArrayBuffer> } | string | null;
  if (f === null || typeof f === "string" || f.size === 0) return refuse(422, "invalid_payload", "There was no list in what was sent.");
  if (f.size > MAX_LIST_BYTES) return refuse(413, "too_large", "That file is too large to read. Ask the supplier for the Excel file, or send it in parts.");
  const file = await readListFile(await f.arrayBuffer()); if (!file.ok) return refuse(422, "unreadable", file.reason);
  return Response.json({ status: "ok", result: { measure: "price_list_read", ...readPriceList(file.tables) } });
}
