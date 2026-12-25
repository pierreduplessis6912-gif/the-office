// A small picture drawn by the Worker itself: flat colour, circles, rounded boxes, a logo and words in the app's own two typefaces (picture-letters.ts). No browser, no package. Used for the pictures chat apps show under a link (preview-picture.ts).
import type { Decoded } from "./logo-prep";
import { BODY, type Letters, STRONG, TITLE } from "./picture-letters";

export type Rgb = [number, number, number];
export type Face = "title" | "body" | "strong";
const FACES: Record<Face, Letters> = { title: TITLE, body: BODY, strong: STRONG };
const dots = new Map<Face, Promise<Uint8Array>>();
/** The letters' dots, two to a byte, unpacked once. */
function dotsOf(face: Face): Promise<Uint8Array> {
  let p = dots.get(face);
  if (!p) { const b = Uint8Array.from(atob(FACES[face].packed), (c) => c.charCodeAt(0)); p = new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer().then((x) => new Uint8Array(x)); dots.set(face, p); }
  return p;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Uint8Array): number => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8); v.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
  return out;
}

export interface Line { text: string; width: number }
export interface Block { face: Face; size: number; lines: string[]; height: number; step: number }

export class Picture {
  readonly rgb: Uint8Array;
  constructor(readonly width: number, readonly height: number, back: Rgb) { this.rgb = new Uint8Array(width * height * 3); this.box(0, 0, width, height, back); }

  private blend(x: number, y: number, c: Rgb, a: number): void {
    if (a <= 0 || x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const at = (y * this.width + x) * 3; for (let i = 0; i < 3; i++) this.rgb[at + i] = Math.round(c[i] * a + this.rgb[at + i] * (1 - a));
  }
  box(x: number, y: number, w: number, h: number, c: Rgb): void {
    for (let j = Math.max(0, y); j < Math.min(this.height, y + h); j++) for (let i = Math.max(0, x), at = (j * this.width + i) * 3; i < Math.min(this.width, x + w); i++, at += 3) { this.rgb[at] = c[0]; this.rgb[at + 1] = c[1]; this.rgb[at + 2] = c[2]; }
  }
  /** A box with round corners; a circle when [r] is half its side. */
  round(x: number, y: number, w: number, h: number, r: number, c: Rgb): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const dx = Math.max(r - (i + 0.5), i + 0.5 - (w - r), 0), dy = Math.max(r - (j + 0.5), j + 0.5 - (h - r), 0);
      this.blend(x + i, y + j, c, dx === 0 || dy === 0 ? 1 : Math.min(1, Math.max(0, r - Math.hypot(dx, dy) + 0.5)));
    }
  }
  /** Part of a picture, made to fit; see-through parts let what is under them show. */
  image(d: Decoded, from: { x: number; y: number; width: number; height: number }, x: number, y: number, w: number, h: number): void {
    const sx = from.width / w, sy = from.height / h, n = Math.min(4, Math.max(1, Math.ceil(Math.max(sx, sy))));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) { const p = d.px(Math.min(d.width - 1, Math.floor(from.x + (i + (u + 0.5) / n) * sx)), Math.min(d.height - 1, Math.floor(from.y + (j + (v + 0.5) / n) * sy))); r += p[0] * p[3]; g += p[1] * p[3]; b += p[2] * p[3]; a += p[3]; }
      if (a > 0) this.blend(x + i, y + j, [r / a, g / a, b / a], a / (n * n * 255));
    }
  }

  /** The words broken into lines, as large as asked and smaller only until they fit in [most] lines; the last line is cut with … when even that does not do. */
  static fit(text: string, face: Face, size: number, width: number, most: number, step = 1.22): Block {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const at = (s: number): string[] => { const out: string[] = []; for (const w of words) { const last = out[out.length - 1]; if (last !== undefined && Picture.measure(`${last} ${w}`, face, s) <= width) out[out.length - 1] = `${last} ${w}`; else out.push(w); } return out; };
    let s = size, lines = at(s); const wide = (): boolean => lines.length > most || lines.some((l) => Picture.measure(l, face, s) > width);
    while (s > size * 0.55 && wide()) { s -= 1; lines = at(s); }
    if (lines.length > most) lines = [...lines.slice(0, most - 1), `${lines.slice(most - 1).join(" ")}`];
    lines = lines.map((l) => { if (Picture.measure(l, face, s) <= width) return l; let cut = l; while (cut && Picture.measure(`${cut}…`, face, s) > width) cut = cut.slice(0, -1).trimEnd(); return `${cut}…`; });
    return { face, size: s, lines, step: s * step, height: Math.round(lines.length * s * step) };
  }
  static measure(text: string, face: Face, size: number): number {
    const f = FACES[face], k = size / f.size; let x = 0, before = "";
    for (const c of text) { x += (f.kern[before]?.[c] ?? 0) + (f.glyphs[c] ?? f.glyphs["?"])[0]; before = c; }
    return x * k;
  }
  /** Whether every letter of it can be drawn; a name in another alphabet is left to the chat app's own words. */
  static can(text: string): boolean { return [...text].every((c) => c in TITLE.glyphs || /\s/.test(c)); }

  /** [y] is the top of the first line. */
  async write(b: Block, x: number, y: number, c: Rgb): Promise<void> { for (const [i, l] of b.lines.entries()) await this.line(l, b.face, b.size, x, y + i * b.step + (b.step - b.size) / 2, c); }
  private async line(text: string, face: Face, size: number, left: number, top: number, c: Rgb): Promise<void> {
    const f = FACES[face], k = size / f.size, data = await dotsOf(face), base = top + f.up * k * 0.9; let pen = left, before = "";
    for (const ch of text) {
      const g = f.glyphs[ch] ?? f.glyphs["?"], [adv, gx, gy, w, h, off] = g; pen += (f.kern[before]?.[ch] ?? 0) * k; before = ch;
      if (w && h) {
        const x0 = pen + gx * k, y0 = base + gy * k, n = 3;
        for (let y = Math.floor(y0); y < y0 + h * k; y++) for (let x = Math.floor(x0); x < x0 + w * k; x++) {
          let sum = 0;
          for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
            const px = Math.floor((x + (u + 0.5) / n - x0) / k), py = Math.floor((y + (v + 0.5) / n - y0) / k); if (px < 0 || py < 0 || px >= w || py >= h) continue;
            const i = py * w + px, two = data[off + (i >> 1)]; sum += i & 1 ? two & 15 : two >> 4;
          }
          this.blend(x, y, c, sum / (n * n * 15));
        }
      }
      pen += adv * k;
    }
  }

  async png(): Promise<Uint8Array> {
    const { width, height, rgb } = this, raw = new Uint8Array((width * 3 + 1) * height);
    for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
    const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, width); v.setUint32(4, height); head[8] = 8; head[9] = 2;
    const parts = [Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), chunk("IHDR", head), chunk("IDAT", packed), chunk("IEND", new Uint8Array(0))];
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
}
