// THE FULL LISTS OF EIGHT MADE-UP SUPPLIERS, for the five-year business (docs/decisions/heavy-business.md). The names are invented; the SHAPE is a flooring and blinds shop's: ranges with many colours, the same colour in
// several ranges and thicknesses, the same range in two finishes, sizes of one trim, boxes, rolls and tins. Always the same output, so a result can be compared with last month's.
const COLOURS = ['Natural Oak', 'Smoked Oak', 'Grey Oak', 'White Oak', 'Honey Oak', 'Rustic Oak', 'Limed Oak', 'Coastal Oak', 'Vintage Oak', 'Silver Ash', 'White Ash', 'Winter Pine', 'Nordic Pine', 'American Walnut', 'Dark Walnut', 'Kiaat', 'Teak', 'Wenge', 'Merbau', 'Hickory'];
const PLAIN = ['Charcoal', 'Slate', 'Pebble', 'Sand', 'Stone', 'Ivory', 'Mushroom', 'Taupe', 'Navy', 'Ocean', 'Olive', 'Rust', 'Graphite', 'Pearl', 'Cocoa', 'Linen'];
const BOX = (m2) => ({ name: 'Box', factorMicro: Math.round(m2 * 1e6) }), ROLL = (m2) => ({ name: 'Roll', factorMicro: Math.round(m2 * 1e6) });

function lists() {
  let n = 0; const out = [], add = (l, name, unit, cost, more = {}) => l.push({ name, unit, code: `${l.tag}-${String(++n).padStart(4, '0')}`, costMinor: Math.round(cost * 100), retailMinor: Math.round(cost * 143), ...more });
  const list = (supplier, tag, fill) => { const l = []; l.tag = tag; fill(l); out.push({ supplier, lines: l.map((x) => x) }); };
  list('Umvoti Flooring Supplies', 'UM', (l) => {
    for (const [r, mm, ac, c] of [['Savanna', 8, 'AC4', 169], ['Savanna', 12, 'AC5', 239], ['Highveld', 8, 'AC3', 149], ['Highveld', 10, 'AC4', 199], ['Karoo', 8, 'AC4', 175], ['Karoo Water Resistant', 10, 'AC5', 265]]) COLOURS.forEach((k, i) => add(l, `${r} ${k} laminate ${mm}mm ${ac}`, 'm2', c + (i % 4) * 3, { pack: BOX(2.292) }));
    for (const [r, wear, c] of [['Midlands', '0.3mm', 219], ['Midlands Plus', '0.55mm', 289]]) for (const how of ['click', 'stick-down']) COLOURS.forEach((k, i) => add(l, `${r} ${k} vinyl ${how} ${wear}`, 'm2', c + (how === 'click' ? 40 : 0) + (i % 3) * 5, { pack: BOX(how === 'click' ? 2.2 : 3.34) }));
  });
  list('Berg River Floors', 'BR', (l) => {
    for (const [r, how, c] of [['Tides', 'click', 279], ['Tides', 'stick-down', 239], ['Harbour SPC', 'click', 319], ['Harbour SPC Herringbone', 'click', 389]]) COLOURS.forEach((k, i) => add(l, `${r} ${k} vinyl ${how}`, 'm2', c + (i % 5) * 4, { pack: BOX(2.196) }));
    for (const [r, mm, c] of [['Alder', 14, 690], ['Alder', 20, 890], ['Cedarberg Wide Plank', 15, 820]]) COLOURS.forEach((k, i) => add(l, `${r} ${k} engineered wood ${mm}mm`, 'm2', c + i * 5, { pack: BOX(1.98) }));
  });
  list('Thukela Carpets', 'TH', (l) => {
    for (const [r, kind, c] of [['Cosy Twist', 'twist pile', 189], ['Velvet Touch', 'saxony', 259], ['Berber Loop', 'loop pile', 165], ['Safari', 'sisal look', 229], ['Executive', 'cut pile', 199], ['Plush', 'cut pile', 289]]) PLAIN.forEach((k, i) => add(l, `${r} ${k} carpet ${kind}`, 'm2', c + (i % 4) * 2));
    for (const [r, c] of [['Office Tile', 210], ['Metro Tile', 245], ['Contract Tile', 275]]) PLAIN.forEach((k) => add(l, `${r} ${k} carpet tile 500x500`, 'm2', c, { pack: BOX(5) }));
  });
  list('Drakens Blinds', 'DB', (l) => {
    for (const [r, kind, c] of [['Sunscreen 5%', 'roller blind', 420], ['Sunscreen 10%', 'roller blind', 395], ['Blockout', 'roller blind', 360], ['Translucent', 'roller blind', 340], ['Day and Night', 'zebra blind', 610]]) PLAIN.forEach((k) => add(l, `${r} ${k} ${kind}`, 'm2', c));
    for (const [r, c] of [['Aluminium venetian 25mm', 290], ['Aluminium venetian 50mm', 350], ['Bass wood venetian 50mm', 690], ['Plaswood venetian 50mm', 540], ['Vertical 90mm', 270], ['Vertical 127mm', 255]]) PLAIN.forEach((k) => add(l, `${r} blind ${k}`, 'm2', c));
  });
  list('Kloof Trims and Profiles', 'KT', (l) => {
    for (const mm of [60, 80, 100, 120, 145]) for (const k of ['White', 'Primed', 'Natural Oak', 'Grey Oak', 'Dark Walnut']) add(l, `MDF skirting ${mm}mm ${k} 2.75m`, 'length', 60 + mm / 2);
    for (const what of ['Quadrant', 'Scotia', 'T-moulding', 'Reducer', 'End profile', 'Stair nosing']) COLOURS.forEach((k) => add(l, `${what} ${k} 2.4m`, 'length', what === 'Stair nosing' ? 260 : 95));
    for (const what of ['Reducer strip aluminium', 'Cover strip aluminium', 'Stair nosing aluminium']) for (const k of ['silver', 'gold', 'bronze', 'black']) for (const m of ['0.9m', '1.8m', '2.7m']) add(l, `${what} ${k} ${m}`, 'length', 80);
  });
  list('Ndlovu Adhesives', 'ND', (l) => {
    for (const [what, c] of [['Vinyl adhesive', 690], ['Carpet adhesive', 540], ['Wood adhesive', 1290], ['Contact adhesive', 780], ['Self-levelling screed', 330], ['Moisture barrier epoxy', 1650], ['Primer', 420]]) for (const s of ['5L', '20L']) add(l, `${what} ${s}`, s === '5L' ? 'tin' : 'drum', s === '5L' ? c / 3 : c);
    for (const [what, m, c] of [['Foam underlay 2mm', 20, 260], ['Foam underlay 3mm', 15, 310], ['IXPE underlay 1.5mm', 10, 390], ['Rubber underlay 8mm', 12, 890], ['Felt underlay 10mm', 15, 720], ['Damp proof membrane', 60, 540]]) add(l, what, 'm2', c, { pack: ROLL(m), pricedPer: 'Roll' });
    for (const k of ['clear', 'white', 'oak', 'walnut', 'grey', 'black']) { add(l, `Silicone sealant ${k} 280ml`, 'tube', 58); add(l, `Acrylic filler ${k} 280ml`, 'tube', 39); }
    for (const what of ['Underlay joining tape 50m', 'Double sided carpet tape 25m', 'Gripper rod 1.5m', 'Seaming tape 20m', 'Spacers pack', 'Trowel notched', 'Knife blades pack of 100']) add(l, what, 'each', 75);
  });
  list('Valley Turf', 'VT', (l) => { for (const [r, c] of [['Meadow', 129], ['Kikuyu Look', 159], ['Pet Friendly', 189], ['Sports', 239]]) for (const mm of [20, 30, 35, 40]) add(l, `${r} artificial grass ${mm}mm`, 'm2', c + mm); });
  list('Sani Pass Decking', 'SP', (l) => { for (const r of ['Composite decking solid', 'Composite decking hollow', 'Composite cladding']) for (const k of ['Teak', 'Charcoal', 'Grey', 'Walnut', 'Redwood', 'Ipe']) for (const m of ['2.4m', '2.9m', '3.6m']) add(l, `${r} ${k} ${m}`, 'length', 210); });
  return out;
}
/** What the shop has on its own books beside the lists: its labour. */
const LABOUR = [['Laminate fitting', 'm2', 8500], ['Vinyl fitting', 'm2', 9500], ['Carpet fitting', 'm2', 6500], ['Uplifting old floor', 'm2', 3500], ['Skirting fitting', 'm', 3000], ['Blind fitting', 'each', 15000], ['Screeding', 'm2', 7500], ['Call-out', 'each', 45000]];
module.exports = { lists, LABOUR, COLOURS, PLAIN };
if (require.main === module) for (const l of lists()) console.log(l.supplier, l.lines.length);
