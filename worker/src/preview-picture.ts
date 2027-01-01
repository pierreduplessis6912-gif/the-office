// THE PICTURE A CHAT APP SHOWS UNDER A LINK (docs/decisions/platform-and-operations.md, "A link a customer will trust"). Pierre, 2026-12-25, of the logo alone on a white card: "it looks a little bare"; and of the business card sent as a photo: "can we look at embedding the link on to card so tapping the actual card
// opens the options". A photo in a chat cannot carry a link, but the picture under a link does: tapping it opens the link. So a document gets a proper card of its own, and the business card IS the picture under its link. Drawn here, from what is on record at that moment, in the shape chat apps show large.
// A document's picture says what it is, from whom, and its dates: never an amount, and never who it is for, since chat apps' machines fetch it too.
import type { BusinessCard } from "./engine/card";
import type { PrintModel } from "./engine/print";
import { contentBox, type Decoded, decodePng, type ImagesLike } from "./logo-prep";
import { MADE_WITH } from "./made-with";
import { type Block, type Face, Picture, type Rgb } from "./picture";

export const CARD = { width: 1200, height: 628 } as const;
const EDGE = 56, SPLIT = 648, WHITE: Rgb = [255, 255, 255], INK: Rgb = [28, 25, 23], SOFT: Rgb = [92, 86, 80];
const colour = (hex: string | null | undefined): Rgb => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? ""); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [31, 58, 95]; };
const light = (c: Rgb): number => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const inkOn = (c: Rgb): Rgb => (1.05 / (light(c) + 0.05) >= 4.5 ? WHITE : INK);
const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t)) as Rgb;

export interface Mark { bytes: Uint8Array; format: string; pale: boolean }
interface Seen { d: Decoded; box: { x: number; y: number; width: number; height: number } }
/** The logo as dots. A JPEG is first made a PNG by the platform's own picture service; where that is not there, the first letters stand in its place. */
async function seen(m: Mark | null, images?: ImagesLike): Promise<Seen | null> {
  if (!m) return null;
  try {
    let bytes = m.bytes;
    if (m.format !== "png") { if (!images) return null; const o = await images.input(new Blob([bytes]).stream()).transform({ width: 900 }).output({ format: "image/png" }); bytes = new Uint8Array(await o.response().arrayBuffer()); }
    const d = await decodePng(bytes), box = d ? contentBox(d) : null;
    return !d || box === "empty" ? null : { d, box: box ?? { x: 0, y: 0, width: d.width, height: d.height } };
  } catch { return null; }
}
const letters = (name: string): string => name.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean).slice(0, 2).map((w) => [...w][0].toUpperCase()).join("");

/** The logo on its tile, or the first letters in a circle, at the top left; answers with where it ends. */
async function mark(p: Picture, logo: Seen | null, pale: boolean, name: string, on: { solid: boolean; accent: Rgb; ink: Rgb }): Promise<number> {
  if (!logo) {
    const r = 74, said = Picture.fit(letters(name), "title", 58, 2 * r, 1), w = Picture.measure(said.lines[0] ?? "", "title", said.size);
    p.round(EDGE, EDGE, 2 * r, 2 * r, r, on.solid ? on.ink : on.accent); await p.write(said, EDGE + r - w / 2, EDGE + r - said.step / 2, on.solid ? on.accent : on.ink); return EDGE + 2 * r;
  }
  const tile = on.solid !== pale, pad = tile ? 18 : 0, k = Math.min((tile ? 340 : 400) / logo.box.width, 150 / logo.box.height, 3), w = Math.max(1, Math.round(logo.box.width * k)), h = Math.max(1, Math.round(logo.box.height * k));
  if (tile) p.round(EDGE, EDGE, w + 2 * pad, h + 2 * pad, 18, pale ? on.accent : WHITE);
  p.image(logo.d, logo.box, EDGE + pad, EDGE + pad, w, h); return EDGE + h + 2 * pad;
}
type Row = { text: string; face: Face; size: number; most: number; colour: Rgb; gap: number };
/** Rows one under the other, made smaller together until they fit; from the top, or standing on [bottom]. */
async function column(p: Picture, rows: Row[], x: number, width: number, top: number, bottom: number, stand: boolean): Promise<void> {
  let k = 1, all: Array<[Block, Row]> = [], tall = 0;
  for (; ; k -= 0.05) { all = rows.map((r) => [Picture.fit(r.text, r.face, r.size * k, width, r.most, r.face === "title" ? 1.14 : 1.3), r]); tall = all.reduce((n, [b, r], i) => n + b.height + (i < all.length - 1 ? r.gap * k : 0), 0); if (tall <= bottom - top || k <= 0.5) break; }
  let y = stand ? bottom - tall : top; for (const [b, r] of all) { await p.write(b, x, y, r.colour); y += b.height + r.gap * k; }
}
async function pill(p: Picture, words: string, back: Rgb, ink: Rgb): Promise<void> {
  const w = Math.round(Picture.measure(words, "strong", 28)) + 56, h = 62, x = CARD.width - 44 - w, y = CARD.height - EDGE - h;
  p.round(x, y, w, h, h / 2, back); await p.write(Picture.fit(words, "strong", 28, w, 1, 1), x + 28, y + (h - 28) / 2, ink);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DATED = ["Issued", "Due", "Valid until", "Expected"];
/** The card of one document. Null when the business's name cannot be written here. */
export async function documentPicture(m: Pick<PrintModel, "title" | "subtitle" | "business" | "brand" | "meta">, logo: Mark | null, images?: ImagesLike): Promise<Uint8Array | null> {
  const name = m.business.name.trim(); if (!Picture.can(`${name}${m.title}${m.subtitle ?? ""}`)) return null;
  const accent = colour(m.brand.accent), ink = inkOn(accent), p = new Picture(CARD.width, CARD.height, WHITE);
  p.box(0, 0, SPLIT - 60, CARD.height, accent);
  const under = await mark(p, await seen(logo, images), !!logo?.pale, name, { solid: true, accent, ink });
  if (name) await column(p, [{ text: name, face: "title", size: 62, most: 3, colour: ink, gap: 0 }], EDGE, SPLIT - 60 - 2 * EDGE, under + 24, CARD.height - EDGE, true);
  const x = SPLIT - 60 + 56, dates = m.meta.filter(([k, v]) => DATED.includes(k) && /^\d{4}-\d{2}-\d{2}/.test(v)).slice(0, 2).map(([k, v]) => `${k} ${Number(v.slice(8, 10))} ${MONTHS[Number(v.slice(5, 7)) - 1]} ${v.slice(0, 4)}`);
  await column(p, [{ text: m.title, face: "title", size: 72, most: 2, colour: INK, gap: 4 }, ...(m.subtitle ? [{ text: m.subtitle, face: "body" as Face, size: 40, most: 1, colour: SOFT, gap: 34 }] : []), ...dates.map((d): Row => ({ text: d, face: "body", size: 30, most: 1, colour: INK, gap: 8 }))], x, CARD.width - x - 44, EDGE + 4, CARD.height - EDGE - 90, false);
  await p.write(Picture.fit(MADE_WITH, "body", 24, 300, 1, 1), x, CARD.height - EDGE - 31 - 12, SOFT);
  await pill(p, "Tap to open", accent, ink);
  return p.png();
}

/** Their finished work as the picture under its link: the photo takes the right of it. Given out as a JPEG, because a photo as a PNG is too heavy for a chat app to show. */
export async function workPicture(b: { name: string; accent: string }, logo: Mark | null, photo: Uint8Array, images: ImagesLike): Promise<Uint8Array | null> {
  const name = b.name.trim(); if (!Picture.can(name)) return null;
  const SIDE = 470, wide = CARD.width - SIDE, accent = colour(b.accent), ink = inkOn(accent), p = new Picture(CARD.width, CARD.height, accent);
  const cut = await images.input(new Blob([photo]).stream()).transform({ width: wide, height: CARD.height, fit: "cover" }).output({ format: "image/png" }), d = await decodePng(new Uint8Array(await cut.response().arrayBuffer())); if (!d) return null;
  p.image(d, { x: 0, y: 0, width: d.width, height: d.height }, SIDE, 0, wide, CARD.height);
  const under = await mark(p, await seen(logo, images), !!logo?.pale, name, { solid: true, accent, ink });
  await column(p, [{ text: "Your finished work", face: "title", size: 62, most: 3, colour: ink, gap: 16 }, ...(name ? [{ text: name, face: "body" as Face, size: 30, most: 2, colour: ink, gap: 0 }] : [])], EDGE, SIDE - EDGE - 36, under + 24, CARD.height - EDGE, true);
  await pill(p, "See it", WHITE, INK);
  const o = await images.input(new Blob([await p.png()]).stream()).transform({ width: CARD.width }).output({ format: "image/jpeg" }); return new Uint8Array(await o.response().arrayBuffer());
}

/** The business card itself, in the look the business chose: the same card the app draws (app/lib/features/card/card_picture.dart), with what a tap does in place of the code to scan. */
export async function cardPicture(c: BusinessCard, logo: Mark | null, images?: ImagesLike): Promise<Uint8Array | null> {
  if (!Picture.can([c.name, c.headline, c.person, c.role, c.area, c.address].filter(Boolean).join(" "))) return null;
  const accent = colour(c.accent), ink = inkOn(accent), dark = c.design === "dark", bold = c.design === "bold", solid = dark || bold, p = new Picture(CARD.width, CARD.height, dark ? accent : WHITE);
  if (bold) p.box(0, 0, SPLIT, CARD.height, accent); if (!solid) p.box(0, CARD.height - 20, CARD.width, 20, accent);
  const left = solid ? ink : ink === WHITE ? accent : INK, right = dark ? ink : INK, quiet = mix(right, dark ? accent : WHITE, 0.25);
  const under = await mark(p, await seen(logo, images), !!logo?.pale, c.name, { solid, accent, ink });
  await column(p, [{ text: c.name, face: "title", size: 68, most: 3, colour: left, gap: 14 }, ...(c.headline ? [{ text: c.headline, face: "body" as Face, size: 33, most: 3, colour: solid ? ink : INK, gap: 0 }] : [])], EDGE, SPLIT - 2 * EDGE + 16, under + 24, CARD.height - EDGE, true);
  const site = c.website?.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, ""), body = (text: string, most = 1): Row => ({ text, face: "body", size: 33, most, colour: right, gap: 6 }), x = SPLIT + 44;
  await column(p, [...(c.person ? [{ text: c.person, face: "strong" as Face, size: 42, most: 2, colour: right, gap: c.role ? 0 : 18 }] : []), ...(c.role ? [{ text: c.role, face: "body" as Face, size: 31, most: 1, colour: quiet, gap: 18 }] : []),
    ...(c.phone ? [body(c.phone)] : []), ...(c.whatsapp && c.whatsapp !== c.phone ? [body(`WhatsApp ${c.whatsapp}`)] : []), ...(c.email ? [body(c.email)] : []), ...(site ? [body(site)] : []), ...(c.area ?? c.address ? [body((c.area ?? c.address)!, 2)] : [])], x, CARD.width - x - 40, EDGE, CARD.height - EDGE - 84, false);
  await pill(p, "Tap to call or save", dark ? ink : accent, dark ? accent : ink);
  return p.png();
}

/** A photograph of their own printed card, whole, in the shape chat apps show; as it is where the platform's picture service is not there. */
export async function ownPicture(jpeg: Uint8Array, images?: ImagesLike): Promise<Uint8Array> {
  if (!images) return jpeg;
  try { const o = await images.input(new Blob([jpeg]).stream()).transform({ width: CARD.width, height: CARD.height, fit: "pad", background: "#ffffff" }).output({ format: "image/jpeg" }), b = new Uint8Array(await o.response().arrayBuffer()); return b.length > 1000 ? b : jpeg; } catch { return jpeg; }
}
