// A LOGO MADE FIT TO PRINT (worker/src/logo-prep.ts). Pinned: a file is known by its first bytes, not by what it claims; PNG and JPEG sizes are read from the file; the box of a PNG that has something in it is found (a see-through margin and a plain
// background are left out; a picture that fills its frame is not cropped; an empty one is refused); the verdict on how sharp it prints follows the size of the part that matters; formats that cannot be used are refused in words the owner can act on;
// with the Images binding anything is converted to PNG and an oversized picture is brought down, and when the binding fails a PNG or JPEG is used as sent.
const kit = require('./engine-kit.js');
const zlib = require('zlib');

function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
// colorType 6 = RGBA, 2 = RGB; filter 0 on every row (the decoder must also cope with the other filters: see filtered())
function makePng(w, h, colorType, pixel, { filter = 0, interlace = 0 } = {}) {
  const ch = colorType === 6 ? 4 : 3, rows = [];
  let prev = Buffer.alloc(w * ch);
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(w * ch);
    for (let x = 0; x < w; x++) { const p = pixel(x, y); for (let c = 0; c < ch; c++) row[x * ch + c] = p[c]; }
    const out = Buffer.alloc(1 + row.length); out[0] = filter;
    for (let i = 0; i < row.length; i++) {
      const left = i >= ch ? row[i - ch] : 0, up = prev[i], ul = i >= ch ? prev[i - ch] : 0;
      const pr = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : (() => { const p = left + up - ul, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - ul); return pa <= pb && pa <= pc ? left : pb <= pc ? up : ul; })();
      out[1 + i] = (row[i] - pr) & 255;
    }
    rows.push(out); prev = row;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = colorType; ihdr[12] = interlace;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]));
}
function makeJpegHeader(w, h) { return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xc0, 0x00, 0x0b, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]); }

module.exports = kit.guard('logo preparation', async ({ check }) => {
  const prep = kit.bundle('logo-prep.ts', 'logoprep');
  const red = [200, 30, 30, 255], clear = [0, 0, 0, 0], white = [255, 255, 255, 255];
  const inRect = (x, y, r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

  // ---- what a file is
  check(prep.sniff(makePng(4, 4, 6, () => red)) === 'png' && prep.sniff(makeJpegHeader(10, 10)) === 'jpeg' && prep.sniff(new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="x"></svg>')) === 'svg' && prep.sniff(new TextEncoder().encode('GIF89a....')) === 'gif' && prep.sniff(new Uint8Array(12).fill(7)) === 'unknown', 'a file is known by its first bytes');
  check(JSON.stringify(prep.pngSize(makePng(30, 20, 6, () => red))) === '{"width":30,"height":20}' && (() => { const j = prep.jpegSize(makeJpegHeader(640, 480)); return j.width === 640 && j.height === 480; })(), 'PNG and JPEG sizes are read from the file');

  // ---- a see-through margin is not part of the logo
  const R1 = { x: 100, y: 50, w: 600, h: 300 };
  const a = await prep.prepareLogo(makePng(800, 400, 6, (x, y) => (inRect(x, y, R1) ? red : clear)));
  check(a.ok && JSON.stringify(a.crop) === '{"x":100,"y":50,"width":600,"height":300}' && a.quality === 'sharp' && a.format === 'png' && a.width === 800, 'the box that has something in it is found in a see-through picture, and 600 pixels across prints sharp');
  // ---- a plain background is not part of the logo
  const R2 = { x: 100, y: 80, w: 300, h: 140 };
  const b = await prep.prepareLogo(makePng(500, 300, 2, (x, y) => (inRect(x, y, R2) ? [20, 20, 20] : [255, 255, 255])));
  check(b.ok && JSON.stringify(b.crop) === '{"x":100,"y":80,"width":300,"height":140}' && b.quality === 'ok', 'a plain background is left out, and 300 pixels across prints acceptably');
  // ---- every row filter is read correctly
  for (const f of [1, 2, 3, 4]) { const r = await prep.prepareLogo(makePng(120, 90, 6, (x, y) => (inRect(x, y, { x: 20, y: 10, w: 80, h: 60 }) ? [x * 2, y * 2, 90, 255] : clear), { filter: f })); check(r.ok && JSON.stringify(r.crop) === '{"x":20,"y":10,"width":80,"height":60}', `PNG rows filtered with type ${f} are read correctly`); }
  // ---- a picture that fills its frame is not cropped; an empty one is refused; a tiny logo prints soft
  const full = await prep.prepareLogo(makePng(700, 400, 2, (x, y) => [(x * 7) & 255, (y * 5) & 255, (x + y) & 255]));
  check(full.ok && full.crop === null && full.quality === 'sharp', 'a picture that fills its frame is not cropped');
  const blank = await prep.prepareLogo(makePng(300, 200, 2, () => [255, 255, 255]));
  check(!blank.ok && /empty/.test(blank.reason), 'a blank picture is refused: "looks empty"');
  const soft = await prep.prepareLogo(makePng(400, 300, 6, (x, y) => (inRect(x, y, { x: 10, y: 10, w: 150, h: 90 }) ? red : clear)));
  check(soft.ok && soft.quality === 'soft' && soft.notes.some((n) => /print soft/.test(n)), 'a logo only 150 pixels across is called soft, and the owner is told');
  const wide = await prep.prepareLogo(makePng(1200, 100, 6, (x, y) => (inRect(x, y, { x: 0, y: 40, w: 1100, h: 20 }) ? red : clear)));
  check(wide.ok && wide.notes.some((n) => /very wide or very tall/.test(n)), 'a logo that is a thin strip is flagged');
  const interlaced = await prep.prepareLogo(makePng(100, 100, 6, () => red, { interlace: 1 }));
  check(interlaced.ok && interlaced.crop === null && interlaced.notes.some((n) => /could not be checked/.test(n)), 'an interlaced PNG is used whole, and says its margins could not be checked');

  // ---- what cannot be used
  const refused = async (bytes) => (await prep.prepareLogo(bytes)).reason || '';
  check(/SVG/.test(await refused(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))) && /GIF/.test(await refused(new TextEncoder().encode('GIF89a......'))) && /does not look like a picture/.test(await refused(new Uint8Array(40).fill(9))) && /empty/.test(await refused(new Uint8Array(0))), 'an SVG, a GIF, nonsense and an empty file are each refused in words the owner can act on');
  check(/too small/.test(await refused(makePng(30, 20, 6, () => red))) && /larger than 20 MB/.test(await refused(new Uint8Array(20 * 1024 * 1024 + 1))), 'a picture under 48 pixels, and one over 20 MB, are refused');
  const jpeg = await prep.prepareLogo(makeJpegHeader(640, 480));
  check(jpeg.ok && jpeg.format === 'jpeg' && jpeg.crop === null && jpeg.quality === 'sharp' && jpeg.notes.some((n) => /JPEG/.test(n)), 'a JPEG is kept as sent, measured, and says it cannot be trimmed');

  // ---- with the Images binding
  const calls = [];
  const out2000 = makePng(2000, 1000, 6, (x, y) => (inRect(x, y, { x: 200, y: 100, w: 1600, h: 800 }) ? red : clear));
  const images = (infoOf, produce, fail) => ({
    info: async () => { if (fail) throw new Error('binding down'); return infoOf; },
    input: () => ({ transform: (o) => { calls.push(o); return { transform: () => null, output: async () => ({ response: () => new Response(produce) }) }; }, output: async () => ({ response: () => new Response(produce) }) }),
  });
  const big = await prep.prepareLogo(makePng(300, 150, 6, () => red), images({ format: 'image/png', width: 3000, height: 1500 }, out2000));
  check(big.ok && big.tidied && big.width === 2000 && big.notes.some((n) => /Brought down from 3000/.test(n)) && calls.at(-1).width === 2000, 'an oversized picture is brought down to a sharp print size through the Images binding');
  const webp = new Uint8Array([...new TextEncoder().encode('RIFF'), 0, 0, 0, 0, ...new TextEncoder().encode('WEBP'), 1, 2, 3, 4]);
  const conv = await prep.prepareLogo(webp, images({ format: 'image/webp', width: 900, height: 450 }, out2000));
  check(conv.ok && conv.tidied && conv.format === 'png' && conv.notes.some((n) => /Converted from WEBP to PNG/.test(n)), 'with the binding, a WebP is converted to PNG');
  const svgIn = await prep.prepareLogo(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'), images({ format: 'image/svg+xml' }, out2000));
  check(svgIn.ok && calls.at(-1).width === 1600, 'an SVG is drawn as a 1600 pixel PNG');
  const down = await prep.prepareLogo(makePng(500, 300, 6, (x, y) => (inRect(x, y, { x: 50, y: 40, w: 400, h: 220 }) ? red : clear)), images({}, out2000, true));
  check(down.ok && !down.tidied && down.format === 'png' && down.crop !== null, 'when the binding fails, a PNG is used as sent (and still measured and trimmed)');
  const downWebp = await prep.prepareLogo(webp, images({}, out2000, true));
  check(!downWebp.ok && /WebP/.test(downWebp.reason), 'when the binding fails, a WebP is refused with what to send instead');
});

module.exports.makePng = makePng;
if (require.main === module) kit.standalone(module.exports);
