// THE COZY CAFE'S FURNITURE: classic's own pieces (its cafe artists: bentwood chairs, round tables, booths, window benches,
// the hearth's armchair and table; `git show 65a6c966^:src/game/presentation/props/cafe.mjs`), built up in layers at real
// heights in its colours and sizes. Writes src/game/data/libraries/cafe.json, a piece a line: node tools/cozy-cafe.mjs.
// Where they stand, on classic's own places, is in src/game/data/maps/cozy_cafe_interior.json.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arc, body, circle, flat, line, poly, prop, rect, shade, tidy } from './carving.mjs';

const pi = Math.PI, half = pi / 2;
const WOOD = '#6e4529', WOOD_DK = '#4a2c1a', WOOD_LO = '#2e1b10', WOOD_HI = '#93633d', BRASS = '#c9a24a';
const RUSSET = '#8e4632', RUSSET_DK = '#5e2a1e', RUSSET_HI = '#a85a42', SAGE = '#6d8a64', SAGE_DK = '#4a6244', SAGE_HI = '#84a07a', HONEY = '#c0903a', HONEY_DK = '#8a6424', CREAM = '#e8dcc4', CREAM_DK = '#b5a688';
const SEAM = 'rgba(0,0,0,0.25)', SHEEN = 'rgba(255,236,206,0.10)';
const sits = (...spots) => ({ data: { behaviour: 'sit', label: 'Sit', sit_spots: spots.map(([x, y]) => ({ at: [x, y], face: 1.5708 })) } });
const round = (radius, more = {}) => ({ collision_shape: { shape_type: 'circle', radius }, bounds: undefined, ...more });

// ----- What is laid on a table: classic's cups, candle jars, pastries and bud vases. Each is what lies `flat` on the wood, what
// stands up (`walls`), and its `top`; `laid` puts everything on one table into two layers, so a full table draws as cheaply as a bare one.
const cup = (x, y, glaze = '#f3e4c6') => ({ under: [circle(x, y, 4.6, CREAM, { stroke: CREAM_DK, line_width: .6 })], walls: [circle(x, y, 3.3, glaze)],
    top: [rect(x + 2.6, y - 1, 3, 2, glaze, { radius: 1 }), circle(x, y, 3.3, glaze), circle(x, y, 2.5, '#5a3418'), circle(x - .7, y - .7, .9, 'rgba(240,220,190,0.75)')] });
const candle = (x, y) => ({ under: [], walls: [circle(x, y, 3.8, '#d8a262')],
    top: [circle(x, y, 3.8, 'rgba(255,196,120,0.55)', { stroke: 'rgba(255,238,206,0.8)', line_width: .7, emits: { strength: .3, reach: 34, color: '#ffb25a' } }), circle(x, y, 1.7, '#fff0c8', { emits: { strength: 0, reach: 1 } })] });
const plate = (x, y) => ({ under: [circle(x, y, 6, CREAM, { stroke: CREAM_DK, line_width: .6 })], walls: [], top: [circle(x, y, 3.4, '#c27b4a'), line(arc(x, y, 2, 2, .4, 4.6, 6), '#e6b07c', 1)] });
const vase = (x, y, bloom) => ({ under: [], walls: [circle(x, y, 1.8, '#a9bdd2')],
    top: [circle(x - 2, y + .4, 1.5, '#6d8a4c'), ...[0, 1, 2, 3, 4].map(i => circle(x + Math.cos(i * 1.257) * 1.9, y + Math.sin(i * 1.257) * 1.9, 1.7, bloom)), circle(x, y, 1.1, HONEY)] });
const sugar = (x, y) => ({ under: [], walls: [rect(x, y, 9, 8, '#8d9aa8', { radius: 2 })], top: [rect(x, y, 9, 8, 'rgba(220,235,255,0.4)', { radius: 2, stroke: '#ffffff', line_width: .6 }), rect(x + 2, y + 2, 5, 4, '#f4ead6')] });
const laid = (z, wood, ...things) => [flat(z, [...wood, ...things.flatMap(t => t.under)]), { ...body(z, 5, things.flatMap(t => t.walls), '#a08a66'), solid: false }, flat(z + 5, things.flatMap(t => t.top))];

// A table top's boards, clipped to a round of radius r
const boards = r => [-.6, -.2, .2, .6].map(k => { const x = k * r, h = Math.sqrt(r * r - x * x) - 1; return line([[x, -h], [x, h]], 'rgba(46,27,16,0.35)', .8); });
/** A round table: a brass-ringed foot, a post, and a boarded top at `z`, laid with `things`. */
const pedestal = (r, z, ...things) => [shade(-r + 2, -r + 4, r * 2, r * 2, r),
    flat(.5, [circle(0, 0, r * .46, WOOD_LO, { stroke: BRASS, line_width: 1 })]),
    body(0, z - 3, [rect(-3, -3, 6, 6, WOOD_DK)], WOOD_LO),
    body(z - 3, 3, [circle(0, 0, r, WOOD_DK)], WOOD_LO),
    ...laid(z, [circle(0, 0, r, WOOD_DK, { stroke: WOOD_LO, line_width: 1.2 }), circle(0, 0, r - 3, WOOD), ...boards(r - 3), circle(0, 0, r - 3, null, { stroke: 'rgba(255,220,170,0.16)', line_width: 1 }), line(arc(0, 0, r - 1.4, r - 1.4, pi * 1.05, pi * 1.55, 10), WOOD_HI, 1)], ...things)];

// A bent back: an arc of rail from `a0` to `a1` round the seat, `d` thick
const rail = (r, d, a0, a1, fill) => poly([...arc(0, 0, r, r, a0, a1, 9), ...arc(0, 0, r - d, r - d, a1, a0, 9)], fill);
const chair = prop('chair', [shade(-12, -9, 27, 27, 13),
    body(0, 21, [[-7.5, -7.5], [7.5, -7.5], [-7.5, 7.5], [7.5, 7.5]].map(([x, y]) => rect(x - 1.4, y - 1.4, 2.8, 2.8, WOOD_DK)), WOOD_LO),
    body(21, 3, [circle(0, 0, 13, WOOD)], WOOD_DK),
    flat(24, [circle(0, 0, 13, WOOD, { stroke: WOOD_LO, line_width: 1 }), circle(0, 0, 9.6, '$seat', { stroke: '$seat_dark', line_width: 1 }), circle(-1.6, -1.6, 5.8, SHEEN), circle(0, 0, 1, '$seat_dark')]),
    body(24, 14, [1.14, 1.38, 1.62, 1.86].map(k => rect(Math.cos(k * pi) * 11.6 - 1, Math.sin(k * pi) * 11.6 - 1, 2, 2, WOOD_DK)), WOOD_LO),
    body(38, 6, [rail(13.4, 3.4, pi * 1.06, pi * 1.94, WOOD)], WOOD_DK),
    flat(44, [rail(13.4, 3.4, pi * 1.06, pi * 1.94, WOOD), line(arc(0, 0, 11.7, 11.7, pi * 1.1, pi * 1.9, 14), WOOD_HI, 1.1)])], round(13, { ...sits([0, 1]), look: { layer: 1, values: { seat: RUSSET, seat_dark: RUSSET_DK } } }));

/** Pads in a row from x0, each w wide: `[fill, dark]` for each. */
const pads = (x0, w, y, h, colours) => colours.flatMap(([c, dk], i) => { const x = x0 + i * w; return [rect(x + .8, y, w - 1.6, h, c, { radius: 5, stroke: dk, line_width: 1 }), rect(x + 4, y + 3, w - 8, h * .42, SHEEN, { radius: 4 }), circle(x + w / 2, y + h / 2, 1.1, dk)]; });

const BENCH_COLOURS = [[RUSSET, RUSSET_DK], [SAGE, SAGE_DK], [HONEY, HONEY_DK], ['#cdb893', '#9a8662']];
/** A bench under the window, `n` places long: slatted wood, cushions in turn, pillows against the glass. */
const bench = n => {
    const W = n * 60, l = -W / 2, places = Array.from({ length: n }, (_, i) => l + 30 + i * 60), pillows = places.filter((_, i) => i % 2 === 0), of = i => BENCH_COLOURS[i % 4];
    return prop('window_bench', [shade(l + 2, -14, W, 36, 5),
        body(0, 18, [rect(l, -18, W, 36, WOOD_DK, { radius: 3 })], WOOD_DK),
        body(18, 1, [rect(l, -18, W, 36, WOOD, { radius: 3 })], WOOD_LO),
        body(19, 5, [rect(l + 2, -15.5, W - 4, 32, RUSSET_DK, { radius: 5 })], RUSSET_DK),
        flat(24, pads(l + 2, (W - 4) / n, -15.5, 32, places.map((_, i) => of(i)))),
        body(24, 9, pillows.map((x, i) => rect(x + 9, -16, 18, 9, of(i * 2 + 1)[0], { radius: 4 })), SAGE_DK),
        flat(33, pillows.flatMap((x, i) => [rect(x + 9, -16, 18, 9, of(i * 2 + 1)[0], { radius: 4, stroke: of(i * 2 + 1)[1], line_width: .8 }), line([[x + 12, -13], [x + 24, -13]], SHEEN, 1.4)]))], sits(...places.map(x => [x, 2])));
};

const templates = {
    chair,
    chair_sage: { extends: 'cafe:chair', look: { values: { seat: SAGE, seat_dark: SAGE_DK } } },
    round_table: prop('table', pedestal(26, 37, candle(0, 0), cup(-14, 4), cup(14, -5, '#e2c7a2'), plate(9, 13), vase(-6, -13, '#e8b8c8')), round(26)),
    // the hearth's low table: a stack of books, two mugs and a candle
    low_table: prop('table', pedestal(27, 22, cup(12, -7), cup(8, 11, '#e2c7a2'), candle(-9, 12), { under: [rect(-17, -11, 20, 14, '#7a3b2e', { radius: 1 })], walls: [rect(-15, -12, 17, 13, '#7a3b2e')],
        top: [rect(-15, -12, 17, 13, '#3e5a6e', { radius: 1 }), rect(-13, -10, 13, 9, null, { stroke: BRASS, line_width: .7 }), line([[-10, -5.5], [-3, -5.5]], BRASS, 1)] }), round(27)),
    side_table: prop('table', [shade(-15, -11, 36, 30, 14),
        body(0, 28, [[-9, -6], [9, -6], [-9, 6], [9, 6]].map(([x, y]) => rect(x - 1.5, y - 1.5, 3, 3, WOOD_DK)), WOOD_LO),
        body(28, 3, [rect(-18, -15, 36, 30, WOOD_DK, { radius: 14 })], WOOD_LO),
        ...laid(31, [rect(-18, -15, 36, 30, WOOD_DK, { radius: 14, stroke: WOOD_LO, line_width: 1.2 }), rect(-15, -12, 30, 24, WOOD, { radius: 11 }), line([[-8, -11], [-8, 11]], 'rgba(46,27,16,0.35)', .8), line([[2, -12], [2, 12]], 'rgba(46,27,16,0.35)', .8)], cup(-5, 1), vase(8, -3, '#f4dcae'))]),
    booth_table: prop('table', [shade(-28, -23, 62, 56, 6),
        body(0, 2, [rect(-14, -12, 28, 24, WOOD_LO, { radius: 5, stroke: BRASS, line_width: 1 })], WOOD_LO), body(2, 32, [rect(-5, -4, 10, 8, WOOD_DK, { radius: 2 })], WOOD_LO),
        body(34, 3, [rect(-31, -28, 62, 56, WOOD_DK, { radius: 5 })], WOOD_LO),
        ...laid(37, [rect(-31, -28, 62, 56, WOOD_DK, { radius: 5, stroke: WOOD_LO, line_width: 1.2 }), rect(-28, -25, 56, 50, WOOD, { radius: 3 }), ...[-12.5, 0, 12.5].map(y => line([[-28, y], [28, y]], 'rgba(46,27,16,0.35)', .8)), rect(-28, -25, 56, 50, null, { radius: 3, stroke: 'rgba(255,220,170,0.16)', line_width: 1 })], candle(0, 0), cup(-17, -14), cup(17, 14, '#e2c7a2'), plate(-18, 13), sugar(13, -21))]),
    booth: prop('booth', [shade(-38, -17, 80, 42, 8),
        body(0, 17, [rect(-40, -21, 80, 40, WOOD_DK, { radius: 5 })], WOOD_LO),
        body(17, 7, [rect(-38, -8, 76, 28, SAGE, { radius: 5 })], SAGE_DK),
        flat(24, pads(-38, 38, -8, 28, [[SAGE, SAGE_DK], [SAGE, SAGE_DK]])),
        body(17, 31, [rect(-39, -19, 78, 13, SAGE, { radius: 5 })], SAGE_DK),
        body(17, 33, [rect(-40, -21, 80, 5, WOOD, { radius: 2 })], WOOD_DK),
        flat(48, [rect(-39, -17, 78, 11, SAGE, { radius: 5, stroke: SAGE_DK, line_width: 1 }), rect(-35, -15, 70, 3.4, SAGE_HI, { radius: 1.7 }), ...[-24, -8, 8, 24].map(x => circle(x, -10, 1.2, SAGE_DK))]),
        flat(50, [rect(-40, -21, 80, 5, WOOD, { radius: 2, stroke: WOOD_LO, line_width: .8 }), line([[-37, -19.4], [37, -19.4]], WOOD_HI, 1)])], sits([-17, 4], [17, 4])),
    armchair: prop('armchair', [shade(-22, -18, 50, 46, 10),
        body(0, 15, [rect(-25, -23, 50, 45, RUSSET_DK, { radius: 9 })], RUSSET_DK),
        body(15, 9, [rect(-16, -9, 32, 32, RUSSET, { radius: 6 })], RUSSET_DK),
        flat(24, [rect(-16, -9, 32, 32, RUSSET, { radius: 6, stroke: RUSSET_DK, line_width: 1 }), rect(-12.5, -6, 25, 13, SHEEN, { radius: 5 })]),
        body(15, 18, [-1, 1].map(s => rect(s * 20.5 - 4.5, -18, 9, 39, RUSSET, { radius: 4.5 })), RUSSET_DK),
        flat(33, [-1, 1].flatMap(s => [rect(s * 20.5 - 4.5, -18, 9, 39, RUSSET, { radius: 4.5, stroke: RUSSET_DK, line_width: 1 }), rect(s * 20.5 - 2, -8, 4, 25, RUSSET_HI, { radius: 2 })])),
        body(15, 34, [rect(-25, -23, 50, 15, RUSSET, { radius: 8 })], RUSSET_DK),
        flat(49, [rect(-25, -23, 50, 15, RUSSET, { radius: 8, stroke: RUSSET_DK, line_width: 1 }), rect(-20, -20.5, 40, 4, RUSSET_HI, { radius: 2 }), ...[-13, 0, 13].map(x => circle(x, -13, 1.2, RUSSET_DK))]),
        // a knitted throw over one arm
        { ...body(33, 1.4, [rect(14, -5, 12.5, 20, CREAM, { radius: 2 })], CREAM_DK), solid: false }, flat(34.5, [-2, 2, 6, 10].map(y => line([[15, y], [25.5, y]], '#c2a57c', 1)))], sits([0, 6])),
    window_bench_6: bench(6),
    window_bench_3: bench(3)
};

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/cafe.json');
const text = `{\n  "library_id": "cafe",\n  "description": "The Cozy Cafe's furniture: classic's chairs, tables, booths and benches at real heights. Written by tools/cozy-cafe.mjs.",\n  "templates": {\n${Object.entries(templates).map(([id, t]) => `    "${id}": ${JSON.stringify(tidy(t))}`).join(',\n')}\n  }\n}\n`;
JSON.parse(text); writeFileSync(FILE, text);
console.log(`cafe.json: ${Object.keys(templates).length} pieces, ${Math.round(text.length / 1024)} KB`);
