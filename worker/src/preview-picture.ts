// THE PICTURE ON THE CARD A CHAT APP DRAWS UNDER A CUSTOMER'S LINK (docs/decisions/platform-and-operations.md, "A link a customer will trust"). Pierre, 2026-12-24: "is there a way that we can have a business logo or card link". The business's own logo, in the middle of a plain card of the
// shape chat apps draw large (800 x 420). A see-through logo would otherwise lie on whatever colour the chat has. Pale logos go on the business's own colour. Nothing about the document or the customer is ever in the picture.
import { contentBox, decodePng } from "./logo-prep";

export const CARD = { width: 800, height: 420, marginX: 90, marginY: 60 } as const;

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Uint8Array): number => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8); v.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
  return out;
}
async function png(width: number, height: number, rgb: Uint8Array): Promise<Uint8Array> {
  const raw = new Uint8Array((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, width); v.setUint32(4, height); head[8] = 8; head[9] = 2;
  const parts = [Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), chunk("IHDR", head), chunk("IDAT", packed), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const colour = (hex: string | null | undefined): [number, number, number] => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? ""); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [42, 37, 35]; };

/** The logo on its card, or null when it cannot be drawn (the card is then only words). A JPEG has no see-through parts and is used as it is. */
export async function previewPicture(logo: Uint8Array, format: string, pale: boolean, accent?: string | null): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (format === "jpeg") return { bytes: logo, type: "image/jpeg" };
  const d = await decodePng(logo); if (!d) return null;
  const found = contentBox(d); if (found === "empty") return null;
  const box = found ?? { x: 0, y: 0, width: d.width, height: d.height }, back = pale ? colour(accent) : [255, 255, 255];
  const scale = Math.min((CARD.width - 2 * CARD.marginX) / box.width, (CARD.height - 2 * CARD.marginY) / box.height, 3), w = Math.max(1, Math.round(box.width * scale)), h = Math.max(1, Math.round(box.height * scale));
  const rgb = new Uint8Array(CARD.width * CARD.height * 3); for (let i = 0; i < rgb.length; i += 3) { rgb[i] = back[0]; rgb[i + 1] = back[1]; rgb[i + 2] = back[2]; }
  const left = (CARD.width - w) >> 1, top = (CARD.height - h) >> 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // the average of the part of the logo that falls on this dot, at most 4 x 4 looks at it
    const x0 = box.x + x / scale, y0 = box.y + y / scale, n = Math.min(4, Math.max(1, Math.ceil(1 / scale))); let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const p = d.px(Math.min(d.width - 1, Math.floor(x0 + (i + 0.5) / (n * scale))), Math.min(d.height - 1, Math.floor(y0 + (j + 0.5) / (n * scale))));
      r += p[0] * p[3]; g += p[1] * p[3]; b += p[2] * p[3]; a += p[3];
    }
    if (a === 0) continue;
    const seen = a / (n * n * 255), at = ((top + y) * CARD.width + left + x) * 3;
    rgb[at] = Math.round((r / a) * seen + back[0] * (1 - seen)); rgb[at + 1] = Math.round((g / a) * seen + back[1] * (1 - seen)); rgb[at + 2] = Math.round((b / a) * seen + back[2] * (1 - seen));
  }
  return { bytes: await png(CARD.width, CARD.height, rgb), type: "image/png" };
}
