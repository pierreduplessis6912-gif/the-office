// THE DOOR FOR A BUSINESS'S LOGO. The engine records how documents look (engine/brand.ts) but touches no file store and imports no package, so the picture itself is handled here, outside it:
//   POST /engine/brand/logo   a picture (multipart, field "logo"): checked, tidied and measured (logo-prep.ts), the original and the tidy picture both kept, and the new logo PROPOSED (held for approval like every other change);
//   GET  /engine/brand/logo   the tidy picture on file, for the setup screen's preview and for the printed page.
// The answer to an upload says how it went in plain words (how sharp it will print, what was done to it) so the owner knows before approving. The original is never altered or thrown away.
import { logoBytes } from "./engine-print-logo";
import { prepareLogo, sniff, type ImagesLike } from "./logo-prep";
import { invokeRead, proposeCapabilityAs, type Member } from "./engine/operations";
import type { Env } from "./types";

export const isBrandLogoDoor = (path: string): boolean => path === "/engine/brand/logo";
const json = (body: unknown, status = 200): Response => Response.json(body, { status });
const MAY = "can_manage_settings";

export async function handleBrandLogo(request: Request, env: Env, member: Member): Promise<Response> {
  if (!member.caps.includes(MAY)) return json({ error: "not_permitted", message: "Setting the logo needs permission this member does not have." }, 403);
  if (request.method === "GET") {
    const o = await invokeRead(env, member, "business.brand", {});
    if (o.status !== "ok") return json({ error: "not_permitted", message: "Reading the brand needs permission this member does not have." }, 403);
    const logo = (o.result as { brand?: { logo?: { key: string; format: string } } }).brand?.logo;
    const stored = logo ? await logoBytes(env, logo.key) : null;
    if (!logo || !stored) return json({ error: "not_found", message: "There is no logo on file." }, 404);
    return new Response(stored, { headers: { "Content-Type": logo.format === "jpeg" ? "image/jpeg" : "image/png", "Cache-Control": "private, no-store" } });
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed", message: "Use POST to send a logo, GET to read it." }, 405);
  const form = await request.formData().catch(() => null);
  const entry = form ? form.get("logo") : null;
  if (!form || entry === null || typeof entry === "string") return json({ error: "invalid_payload", message: "Send the picture as the form field logo." }, 422);
  const file = entry as File;
  const original = new Uint8Array(await file.arrayBuffer());
  const prepared = await prepareLogo(original, (env as unknown as { IMAGES?: ImagesLike }).IMAGES);
  if (!prepared.ok) return json({ error: "invalid_picture", message: prepared.reason }, 422);

  const base = `logos/${env.BUSINESS_ID ?? "business"}/${Date.now()}`;
  const ext = prepared.format === "jpeg" ? "jpg" : "png";
  const kind = sniff(original);
  const originalKey = `${base}-original.${kind === "unknown" ? "bin" : kind === "jpeg" ? "jpg" : kind}`;
  const key = `${base}.${ext}`;
  await env.OFFICE_VAULT.put(originalKey, original, { httpMetadata: { contentType: file.type || "application/octet-stream" } });
  await env.OFFICE_VAULT.put(key, prepared.bytes, { httpMetadata: { contentType: prepared.format === "jpeg" ? "image/jpeg" : "image/png" } });

  const logo = { key, originalKey, format: prepared.format, width: prepared.width, height: prepared.height, bytes: prepared.bytes.length, crop: prepared.crop, quality: prepared.quality, ...(prepared.pale ? { pale: true } : {}) };
  const r = await proposeCapabilityAs(env, member, { capability: "business.brand.set", payload: { logo }, transcript: "A new logo was uploaded from the setup screen", source: "app" });
  if (r.status !== "held") return json({ error: r.code, message: r.message }, r.code === "not_permitted" ? 403 : 409);
  return json({ status: "held", actionId: r.actionId, message: r.message, logo: { quality: prepared.quality, width: prepared.width, height: prepared.height, croppedTo: prepared.crop, notes: prepared.notes } });
}
