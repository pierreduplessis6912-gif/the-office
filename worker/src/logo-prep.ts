// A LOGO, MADE FIT TO PRINT. What a person uploads can be anything: a phone photo of a sign, a WebP from a website, an SVG from a designer, a huge JPEG, a PNG with a wide transparent margin. This file turns it into something the page
// can use well, and says plainly how well:
//  - it reads what the file REALLY is (by its first bytes, never by what it claims to be) and refuses what it cannot use, in words the owner can act on;
//  - when the Images binding is there it converts anything (WebP, SVG, GIF, HEIC, JPEG) to PNG and brings an oversized picture down to a size that is still sharp on paper; without it a PNG or JPEG is kept exactly as sent;
//  - it finds the part of the picture that has something in it (an invisible margin or a plain background is NOT part of the logo) and records that box, so the page can be laid out to the logo itself, not to its empty border;
//  - it gives a verdict on how sharp the logo will print (sharp, ok, soft) from the size of the part that matters.
// It decides nothing about a template: the page fits the logo to whatever box a template has (print-render.ts). The original upload is kept untouched by the caller.

export interface ImagesLike {
  info(stream: ReadableStream): Promise<{ format?: string; fileSize?: number; width?: number; height?: number }>;
  input(stream: ReadableStream): { transform(options: Record<string, unknown>): ImagesChain; output(options: { format: string }): Promise<{ response(): Response }> | { response(): Response } };
}
interface ImagesChain { transform(options: Record<string, unknown>): ImagesChain; output(options: { format: string }): Promise<{ response(): Response }> | { response(): Response } }

export interface PreparedLogo {
  ok: true; bytes: Uint8Array; format: "png" | "jpeg"; width: number; height: number;
  crop: { x: number; y: number; width: number; height: number } | null; quality: "sharp" | "ok" | "soft"; pale: boolean; notes: string[]; tidied: boolean;
}
export type PrepareResult = PreparedLogo | { ok: false; reason: string };

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_SIDE = 2000;           // enough for the biggest logo box at 300 dpi; more only makes the file heavy
export const MIN_SIDE = 48;             // below this there is no logo to print
export const SHARP_AT = 600;            // the longest side of the part that matters, in pixels
export const OK_AT = 300;

type Sniffed = "png" | "jpeg" | "gif" | "webp" | "svg" | "heic" | "pdf" | "unknown";
export function sniff(b: Uint8Array): Sniffed {
  const at = (i: number, s: string) => s.split("").every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b.length >= 8 && b[0] === 0x89 && at(1, "PNG") && b[4] === 0x0d) return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 6 && at(0, "GIF8")) return "gif";
  if (b.length >= 12 && at(0, "RIFF") && at(8, "WEBP")) return "webp";
  if (b.length >= 12 && at(4, "ftyp") && ["heic", "heix", "mif1", "heis"].some((t) => at(8, t))) return "heic";
  if (b.length >= 5 && at(0, "%PDF")) return "pdf";
  const head = new TextDecoder().decode(b.slice(0, 600)).toLowerCase();
  if (head.includes("<svg")) return "svg";
  return "unknown";
}

// ---- dimensions, from the file itself
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
export function pngSize(b: Uint8Array): { width: number; height: number } | null { return b.length >= 24 && sniff(b) === "png" ? { width: u32(b, 16), height: u32(b, 20) } : null; }
export function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01 || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
    i += 2 + len;
  }
  return null;
}

// ---- reading a PNG's pixels (enough to find where the picture has something in it)
const stream = (b: Uint8Array): ReadableStream => new Blob([b]).stream();
async function inflate(b: Uint8Array): Promise<Uint8Array> { return new Uint8Array(await new Response(stream(b).pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()); }

export interface Decoded { width: number; height: number; px: (x: number, y: number) => [number, number, number, number] }
export async function decodePng(b: Uint8Array): Promise<Decoded | null> {
  if (sniff(b) !== "png") return null;
  let i = 8, w = 0, h = 0, depth = 0, ctype = 0, interlace = 0;
  let palette: Uint8Array | null = null, trns: Uint8Array | null = null;
  const parts: Uint8Array[] = [];
  while (i + 8 <= b.length) {
    const len = u32(b, i), type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]), data = b.subarray(i + 8, i + 8 + len);
    if (type === "IHDR") { w = u32(data, 0); h = u32(data, 4); depth = data[8]; ctype = data[9]; interlace = data[12]; }
    else if (type === "PLTE") palette = data;
    else if (type === "tRNS") trns = data;
    else if (type === "IDAT") parts.push(data);
    else if (type === "IEND") break;
    i += 12 + len;
  }
  if (!w || !h || interlace !== 0 || parts.length === 0 || w * h > 16_000_000) return null;
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[ctype];
  if (!channels || ![1, 2, 4, 8, 16].includes(depth)) return null;
  const bits = channels * depth, stride = Math.ceil((w * bits) / 8), bpp = Math.max(1, bits >> 3);
  let total = 0; for (const p of parts) total += p.length;
  const joined = new Uint8Array(total); let o = 0; for (const p of parts) { joined.set(p, o); o += p.length; }
  let raw: Uint8Array;
  try { raw = await inflate(joined); } catch { return null; }
  if (raw.length < (stride + 1) * h) return null;
  const out = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const cur = raw[src + x], left = x >= bpp ? out[dst + x - bpp] : 0, up = y > 0 ? out[dst - stride + x] : 0, ul = y > 0 && x >= bpp ? out[dst - stride + x - bpp] : 0;
      let v: number;
      if (f === 0) v = cur; else if (f === 1) v = cur + left; else if (f === 2) v = cur + up; else if (f === 3) v = cur + ((left + up) >> 1);
      else if (f === 4) { const p = left + up - ul, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - ul); v = cur + (pa <= pb && pa <= pc ? left : pb <= pc ? up : ul); }
      else return null;
      out[dst + x] = v & 255;
    }
  }
  const sample = (row: number, idx: number): number => {   // the idx-th sample of a row, scaled to 0..255
    if (depth === 8) return out[row + idx];
    if (depth === 16) return out[row + idx * 2];
    const per = 8 / depth, byte = out[row + Math.floor(idx / per)], shift = 8 - depth * ((idx % per) + 1);
    return (byte >> shift) & ((1 << depth) - 1);
  };
  const px = (x: number, y: number): [number, number, number, number] => {
    const row = y * stride;
    if (ctype === 6) return [sample(row, x * 4), sample(row, x * 4 + 1), sample(row, x * 4 + 2), sample(row, x * 4 + 3)];
    if (ctype === 2) return [sample(row, x * 3), sample(row, x * 3 + 1), sample(row, x * 3 + 2), 255];
    if (ctype === 4) { const g = sample(row, x * 2); return [g, g, g, sample(row, x * 2 + 1)]; }
    if (ctype === 3) { const k = sample(row, x); return [palette ? palette[k * 3] : 0, palette ? palette[k * 3 + 1] : 0, palette ? palette[k * 3 + 2] : 0, trns && k < trns.length ? trns[k] : 255]; }
    const g = sample(row, x), scaled = depth < 8 ? Math.round((g * 255) / ((1 << depth) - 1)) : g;
    return [scaled, scaled, scaled, 255];
  };
  return { width: w, height: h, px };
}

/** The box that has something in it. A see-through margin is not part of a logo; neither is a plain background of the colour found in all four corners. null = nothing to trim (or it cannot be told). */
export function contentBox(d: Decoded): { x: number; y: number; width: number; height: number } | "empty" | null {
  const { width: w, height: h, px } = d;
  const corners = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)];
  const anyAlpha = corners.some((c) => c[3] < 250);
  const near = (a: [number, number, number, number], b: [number, number, number, number]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= 48;
  const flatBackground = !anyAlpha && corners.every((c) => near(c, corners[0]));
  const bg = corners[0];
  const hit = (x: number, y: number): boolean => { const p = px(x, y); return anyAlpha || p[3] < 250 ? p[3] > 24 : flatBackground ? !near(p, bg) : true; };
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hit(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return "empty";
  const box = { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  return box.width >= w * 0.98 && box.height >= h * 0.98 ? null : box;
}

/** Near-white artwork on a see-through background: invisible on white paper. Only a picture with a transparent background can be this (a picture with its own background carries it). */
export function isPale(d: Decoded, box: { x: number; y: number; width: number; height: number } | null): boolean {
  const { width: w, height: h, px } = d;
  if (![px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)].some((c) => c[3] < 250)) return false;
  const b = box ?? { x: 0, y: 0, width: w, height: h };
  const step = Math.max(1, Math.floor(Math.sqrt((b.width * b.height) / 40000)));
  let sum = 0, n = 0;
  for (let y = b.y; y < b.y + b.height; y += step) for (let x = b.x; x < b.x + b.width; x += step) { const p = px(x, y); if (p[3] > 128) { sum += (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255; n++; } }
  return n > 0 && sum / n >= 0.85;
}

const verdict = (longest: number): PreparedLogo["quality"] => (longest >= SHARP_AT ? "sharp" : longest >= OK_AT ? "ok" : "soft");

const REFUSE: Record<Sniffed, string> = {
  png: "", jpeg: "",
  gif: "That is a GIF. Send the logo as a PNG or JPEG.",
  webp: "That is a WebP picture. Send the logo as a PNG or JPEG.",
  svg: "That is an SVG. Send the logo as a PNG or JPEG.",
  heic: "That is a HEIC photo. Send the logo as a PNG or JPEG.",
  pdf: "That is a PDF. Send the logo as a PNG or JPEG.",
  unknown: "That does not look like a picture. Send the logo as a PNG or JPEG.",
};

export async function prepareLogo(input: Uint8Array, images?: ImagesLike): Promise<PrepareResult> {
  if (input.length === 0) return { ok: false, reason: "That file is empty." };
  if (input.length > MAX_UPLOAD_BYTES) return { ok: false, reason: "That picture is larger than 20 MB. Send a smaller one." };
  const kind = sniff(input);
  const notes: string[] = [];
  let bytes = input, format: "png" | "jpeg" = kind === "jpeg" ? "jpeg" : "png", tidied = false;
  let size = kind === "png" ? pngSize(input) : kind === "jpeg" ? jpegSize(input) : null;

  if (images) {
    try {
      const info = await images.info(stream(input));
      const side = Math.max(info.width ?? 0, info.height ?? 0);
      const needsWork = kind !== "png" || side > MAX_SIDE;
      if (needsWork) {
        const chain = images.input(stream(input)).transform(kind === "svg" ? { width: 1600 } : side > MAX_SIDE ? ((info.width ?? 0) >= (info.height ?? 0) ? { width: MAX_SIDE } : { height: MAX_SIDE }) : {});
        const out = await chain.output({ format: "image/png" });
        const buf = new Uint8Array(await out.response().arrayBuffer());
        if (sniff(buf) === "png") {
          if (kind !== "png") notes.push(`Converted from ${kind.toUpperCase()} to PNG.`);
          if (side > MAX_SIDE) notes.push(`Brought down from ${side} pixels to a sharp size for print.`);
          bytes = buf; format = "png"; tidied = true; size = pngSize(buf);
        }
      }
    } catch { /* the binding could not do it: a PNG or JPEG is used as sent, anything else is refused below */ }
  }
  if (!tidied && kind !== "png" && kind !== "jpeg") return { ok: false, reason: REFUSE[kind] };
  if (!size) return { ok: false, reason: "That picture could not be read. Send it again as a PNG or JPEG." };
  if (size.width < MIN_SIDE && size.height < MIN_SIDE) return { ok: false, reason: `That picture is only ${size.width} by ${size.height} pixels, too small to print as a logo. Send a bigger one.` };

  let crop: PreparedLogo["crop"] = null, pale = false;
  if (format === "png") {
    const d = await decodePng(bytes);
    if (d) {
      const box = contentBox(d);
      if (box === "empty") return { ok: false, reason: "That picture looks empty. Send the logo itself." };
      if (box) { crop = box; notes.push("Blank margins are left out when the page is drawn."); }
      pale = isPale(d, crop);
      if (pale) notes.push("This logo is white or very light, so it will be printed on a coloured panel to stay visible.");
    } else notes.push("The margins of this picture could not be checked, so all of it is used.");
  } else notes.push("A JPEG cannot show blank margins, so all of it is used.");

  const longest = Math.max(crop ? crop.width : size.width, crop ? crop.height : size.height);
  const quality = verdict(longest);
  if (quality === "soft") notes.push(`The logo itself is only ${longest} pixels across, so it will print soft. A picture at least ${OK_AT} pixels across prints acceptably, and ${SHARP_AT} or more prints sharp.`);
  const ratio = (crop ? crop.width : size.width) / (crop ? crop.height : size.height);
  if (ratio > 8 || ratio < 1 / 8) notes.push("This logo is very wide or very tall, so it will print small. A shape closer to a rectangle fits better.");
  return { ok: true, bytes, format, width: size.width, height: size.height, crop, quality, pale, notes, tidied };
}
