// THE COZY CAFE'S FURNITURE: classic's own pieces (its cafe artists: bentwood chairs, round tables, booths, window benches,
// the hearth and its armchair and table, the counter and the bar behind it, the kitchen, the books, the records, the plants and the storeroom; `git show 65a6c966^:src/game/presentation/props/cafe.mjs`), built up in layers at real
// heights in its colours and sizes. Writes src/game/data/libraries/cafe.json, a piece a line: node tools/cozy-cafe.mjs.
// Where they stand, on classic's own places, is in src/game/data/maps/cozy_cafe_interior.json.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INERT, arc, body, circle, face, flat, line, oval, poly, prop, random, rect, shade, tidy, turning } from './carving.mjs';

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

// ----- The counter: panelled wood under a slab with a honey edge, 48 high -----
const TOP = 48, STEEL = '#8d9098', STEEL_DK = '#4a4d55', STEEL_LO = '#2a2c32', STEEL_HI = '#c4c8d2', IRON = '#1c1d22', COPPER = '#b8683a';
const panels = (W, wide, high, dark, mid) => ({ bays: { width: W / Math.round(W / wide) }, piers: [{ width: wide - 8, from: 7, to: high - 6, fill: dark }, { width: wide - 13, from: 9.5, to: high - 8.5, fill: mid }], bands: [{ from: 0, to: 4, fill: dark }] });
const slab = (W, D, edge) => [shade(-W / 2 + 2, -D / 2 + 4, W, D, 4),
    { ...body(0, TOP - 4, [rect(-W / 2 + 1, -D / 2 + 1, W - 2, D - 4, WOOD_DK)], WOOD), facade: panels(W, 30, TOP - 4, WOOD_LO, WOOD_DK) },
    body(TOP - 4, 4, [rect(-W / 2, -D / 2, W, D, WOOD_DK, { radius: 3 })], edge)];
const slabTop = (W, D, edge) => [rect(-W / 2, -D / 2, W, D, WOOD_DK, { radius: 3, stroke: WOOD_LO, line_width: 1 }), rect(-W / 2 + 2.5, -D / 2 + 2.5, W - 5, D - 7, WOOD, { radius: 2 }), rect(-W / 2 + 2, D / 2 - 3, W - 4, 1.8, edge),
    ...[-.28, .1].map(k => line([[-W / 2 + 4, k * D], [W / 2 - 4, k * D]], 'rgba(46,27,16,0.32)', .8))];
const PASTRIES = ['#c98d52', '#d8a878', '#7a4028', '#c98a9c', '#d6b67e', '#a8633a'];   // (classic's, a shade deeper: they lie right under a lamp)
/** The pastry case's two rows: buns, and every third a croissant. */
const pastries = (x0, y0) => Array.from({ length: 14 }, (_, k) => { const i = k % 7, j = k > 6 ? 1 : 0, x = x0 + 9 + i * 13, y = y0 + 6 + j * 11, c = PASTRIES[(i * 3 + j * 5) % 6];
    return (i + j) % 3 === 2 ? [poly([...arc(x, y + 2, 5.4, 5.6, pi, pi * 2, 8), ...arc(x, y + 3, 2.4, 2, pi * 2, pi, 5)], c, { stroke: 'rgba(80,40,16,0.45)', line_width: .6 })] : [circle(x, y, 4.1, c, { stroke: 'rgba(80,40,16,0.4)', line_width: .6 }), circle(x - 1.1, y - 1.1, 1.4, 'rgba(255,255,255,0.4)')]; }).flat();
const glass = (z, h, steps) => ({ ...body(z, h, steps, 'rgba(206,222,240,0.16)'), solid: false });
const steam = (z, places) => [0, 1].map(k => flat(z + k * 9, places.map(([x, y]) => circle(x + (k ? 1.6 : -1.2), y, 4 + k * 2, { type: 'radial', from: [x, y], inner_radius: 0, to: [x, y], outer_radius: 6 + k * 2, stops: [[0, 'rgba(240,236,230,0.34)'], [1, 'rgba(240,236,230,0)']] })), { pulse: { period: 2.6 + k * .7, low: .15 } }));
const MUGS = ['#e9dcc6', '#c98c4a', '#6d8a64', '#8e4632', '#f1e4cc', '#5d6f8a', '#d9b45a', '#b5643e'];

// ----- The fire: two sets of flames that rise and fall by turns, over a bed of coals -----
const flame = (x, y, w, h, fill, more) => poly([[x - w / 2, y], [x - w * .42, y - h * .34], [x - w * .1, y - h * .62], [x + w * .06, y - h], [x + w * .2, y - h * .58], [x + w * .46, y - h * .3], [x + w / 2, y]], fill, more);
const flames = (z, places, period, more) => flat(z, places.flatMap(([x, y, k]) => [flame(x, y, 17 * k, 21 * k, 'rgba(255,112,30,0.85)', more), flame(x + .6, y, 10.5 * k, 14 * k, '#ffb04a'), flame(x, y, 5 * k, 8 * k, '#ffeaa8')]), { pulse: { period, low: .45 } });
const COURSES = Array.from({ length: 7 }, (_, i) => ({ from: 7.4 + i * 8, to: 8.4 + i * 8, fill: '#4a1c12' }));
const BRICK = '#8a3b28', BRICK_DK = '#5a2418', MANTEL = '#4a2c1a';
const bricks = (x, y, w, h) => [rect(x, y, w, h, BRICK, { stroke: BRICK_DK, line_width: 1 }), ...Array.from({ length: Math.max(0, Math.floor(w / 12)) }, (_, i) => line([[x + 6 + i * 12, y + 1], [x + 6 + i * 12, y + h - 1]], 'rgba(40,12,8,0.5)', .9))];

// ----- The books, a shelf of them on its front and the tops of the ones laid along it -----
const SPINES = ['#7a3b2e', '#3e5a6e', '#c0903a', '#5f7a5a', '#d9c8a6', '#4a3a5e', '#9a5a3a', '#2e4a3a'];   // classic's
const bookshelf = (w, seed) => {
    const r = random(seed), spine = () => SPINES[r() * 8 | 0];
    const row = (y, tall) => { const out = []; for (let x = -w / 2 + 4; x < w / 2 - 6;) { const t = Math.min(3 + (r() * 4 | 0), w / 2 - 4 - x), h = tall - 2 - (r() * 5 | 0); out.push(rect(x, y + tall - h, t, h, spine())); x += t + .5; } return out; };
    const tops = []; for (let x = -w / 2 + 4; x < w / 2 - 6;) { const t = Math.min(4 + (r() * 4 | 0), w / 2 - 4 - x), d = r() * 4 | 0; tops.push(rect(x, -7 + d, t, 16 - d, spine()), rect(x + .9, -6 + d, Math.max(.6, t - 1.8), 13 - d, 'rgba(240,228,204,0.4)')); x += t + .6; }
    return prop('bookshelf', [shade(-w / 2 + 3, -9, w, 26, 3),
        { ...body(0, 74, [rect(-w / 2, -13, w, 26, WOOD_LO)], WOOD_LO), facade: face(w, 74, ['south'], [rect(-w / 2, 0, w, 74, WOOD_DK), ...[3, 27, 51].flatMap(y => [rect(-w / 2 + 3, y, w - 6, 20, '#160c06'), ...row(y, 20), rect(-w / 2 + 2, y + 20, w - 4, 2, WOOD)])]) },
        flat(74, [rect(-w / 2, -13, w, 26, WOOD_DK, { radius: 2, stroke: WOOD_LO, line_width: 1 }), ...tops, line([[-w / 2 + 2, 11.6], [w / 2 - 2, 11.6]], WOOD_HI, 1)])]);
};

// ----- A plant in a terracotta pot: classic's narrow leaves in two tiers, the upper ones smaller and lighter -----
const leaves = (r, n, reach, wide, from, colours) => Array.from({ length: n }, (_, k) => { const a = from + k * pi * 2 / n + (r() - .5) * .3, l = reach * (.8 + r() * .3), c = Math.cos(a), s = Math.sin(a);
    return [poly(oval(c * l * .55, s * l * .55, l * .5, wide, a, 10), colours[k % 2]), line([[c * l * .1, s * l * .1], [c * l * .98, s * l * .98]], 'rgba(200,226,160,0.3)', .8)]; }).flat();
const plant = (pot, reach, n, wide, seed) => { const r = random(seed); return prop('plant', [shade(-reach * .7 + 3, -reach * .7 + 5, reach * 1.4, reach * 1.4, reach * .7),
    body(0, 20, [circle(0, 0, pot, '#b5643e')], '#8a4a2c'), body(20, 3, [circle(0, 0, pot + 1.4, '#b5643e')], '#7a3e22'), flat(23, [circle(0, 0, pot + 1.4, '#c47550', { stroke: '#7a3e22', line_width: 1 }), circle(0, 0, pot - 1.2, '#3a2416')]),
    flat(29, leaves(r, n, reach, wide, 0, ['#4f7a3a', '#5d8a44'])), flat(38, leaves(r, n - 3, reach * .66, wide * .85, .3, ['#79a656', '#6a9a4a']))], round(pot + 1)); };

// ----- String lights, `w` long, hung in swags on hooks over a wall's foot: two sets of warm bulbs that breathe by turns -----
const string_lights = w => { const swags = Math.round(w / 62), dip = x => 3.4 * Math.abs(Math.sin((x / w + .5) * swags * pi)), n = Math.round(w / 21), at = Array.from({ length: n }, (_, i) => { const x = -w / 2 + (i + .5) * w / n; return [x, dip(x) + 2]; });
    const bulbs = (odd, period) => flat(99, at.flatMap(([x, y], i) => i % 2 === odd ? [circle(x, y, 8, { type: 'radial', from: [x, y], inner_radius: 0, to: [x, y], outer_radius: 8, stops: [[0, i % 3 ? 'rgba(255,206,130,0.55)' : 'rgba(255,170,180,0.55)'], [1, 'rgba(255,190,120,0)']] }), circle(x, y, 1.9, i % 3 ? '#ffe6b4' : '#ffd0d4', { emits: { strength: 0, reach: 1 } })] : []), { pulse: { period, low: .6 } });
    return { kind: 'decoration', physics_type: 'static', ...INERT, look: { layer: 11, values: {} }, components: [{ name: 'string_lights', layers: [flat(102, [line(Array.from({ length: swags * 8 + 1 }, (_, i) => { const x = -w / 2 + i * w / swags / 8; return [x, dip(x)]; }), '#1c120c', 1.1), ...Array.from({ length: swags + 1 }, (_, i) => circle(-w / 2 + i * w / swags, 0, 1.3, BRASS))]), bulbs(0, 4.8), bulbs(1, 3.7)].map((l, layer) => ({ layer, cover: false, ...l })) }] }; };

const serif = (text, x, y, size, fill) => ({ shape: 'text', text, x, y, size, align: 'center', baseline: 'middle', family: 'Georgia, serif', weight: 700, fill });

const templates = {
    bookshelf: bookshelf(170, 7),
    // the record player on its cabinet, sleeves beside it; the record is an entity of its own, and turns
    record_player: prop('record_player', [shade(-27, -10, 58, 28, 3),
        { ...body(0, 40, [rect(-29, -14, 58, 28, WOOD_DK)], WOOD_DK), facade: face(58, 40, ['south'], [rect(-29, 0, 58, 40, WOOD_DK), ...[-26, 1].flatMap(x => [rect(x, 6, 25, 29, WOOD_LO), rect(x + 2, 8, 21, 25, '#5a3520')]), circle(-4, 20, 1.2, BRASS), circle(4, 20, 1.2, BRASS)]) },
        flat(40, [rect(-29, -14, 58, 28, WOOD, { radius: 2, stroke: WOOD_LO, line_width: 1 }), rect(-27, -12, 25, 24, '#2a2026', { radius: 2, stroke: BRASS, line_width: .7 }), circle(-15, 0, 10.4, '#1a1418')]),
        // (the sleeves stand in a well: nothing on the cabinet is higher than the record, so the record is drawn over it)
        flat(40.5, [rect(1, -12, 25, 24, WOOD_LO, { radius: 1 }), ...[0, 1, 2, 3].map(i => rect(4 + i * 5.4, -10, 2.6, 20, ['#c98c4a', '#6d8a64', '#8e4632', '#3e5a6e'][i], { stroke: 'rgba(255,240,214,0.35)', line_width: .5 }))])]),
    record: turning('record', 3.5, [flat(41.5, [circle(0, 0, 9.6, '#0e0c10', { stroke: '#3a343e', line_width: .7 }), circle(0, 0, 7.4, null, { stroke: 'rgba(255,255,255,0.10)', line_width: .6 }), circle(0, 0, 5.4, null, { stroke: 'rgba(255,255,255,0.10)', line_width: .6 }),
        ...[0, pi].map(a => poly([[0, 0], ...arc(0, 0, 9.2, 9.2, a, a + .5, 4)], 'rgba(255,255,255,0.13)')), circle(0, 0, 3.2, HONEY), rect(-2, -1.6, 4, .9, '#5a3418'), circle(0, 0, .7, '#f4e6c8')])]),
    // the tone arm, over the record
    tone_arm: { kind: 'decoration', physics_type: 'static', ...INERT, look: { layer: 1, values: {} }, components: [{ name: 'tone_arm', layers: [{ layer: 0, cover: false, ...flat(43.5, [line([[10, -9.6], [9, 0], [4.4, 4]], BRASS, 1.3, { line_cap: 'round' }), circle(10, -9.6, 1.9, BRASS), rect(2.8, 3, 2.8, 2.2, '#f0dca8')]) }] }] },
    plant: plant(9.5, 18, 9, 3.9, 5),
    fern: plant(11, 25, 13, 3, 11),
    // the chalkboard by the door, tipped back on its easel
    easel: prop('easel', [shade(-17, -7, 38, 24, 3), body(0, 30, [[-15, -9], [12, -9], [-15, 7], [12, 7]].map(([x, y]) => rect(x, y, 3, 3, WOOD_DK)), WOOD_LO),
        body(30, 4, [rect(-20, -13, 40, 26, WOOD)], WOOD_DK),
        flat(34, [rect(-20, -13, 40, 26, WOOD, { radius: 2, stroke: WOOD_LO, line_width: 1 }), rect(-17.4, -10.4, 34.8, 20.8, '#1f2a24', { radius: 1 }), poly([[-17, -10], [-3, -10], [-15, 10], [-17, 10]], 'rgba(240,235,220,0.05)'), serif('honey', 0, -4, 7, '#f0ebdc'), serif('latte \u2665', 0, 4, 7, '#f0ebdc'), rect(-6, 10.8, 5, 1.4, '#f0ebdc')])]),
    string_lights_250: string_lights(250), string_lights_360: string_lights(360), string_lights_170: string_lights(170),
    // the storeroom: stencilled crates and sacks of flour, one of them open
    crate: prop('crate', [shade(-25, -16, 56, 40, 3), { ...body(0, 34, [rect(-28, -20, 56, 40, '#8a5a32')], '#6e4526'), facade: { bays: { width: 56 }, bands: [{ from: 0, to: 2, fill: '#4a2c14' }, { from: 10.5, to: 12, fill: '#3a2010' }, { from: 21.5, to: 23, fill: '#3a2010' }, { from: 32, to: 34, fill: '#4a2c14' }] } },
        flat(34, [rect(-28, -20, 56, 40, '#8a5a32', { radius: 2, stroke: '#4a2c14', line_width: 1.2 }), ...[-8, 8].map(y => line([[-27, y], [27, y]], 'rgba(40,20,8,0.5)', 1)), ...[-24, 24].flatMap(x => [rect(x - 3, -19, 6, 38, '#7a4c28', { stroke: 'rgba(40,20,8,0.5)', line_width: .7 }), circle(x, -14, .9, '#2a1608'), circle(x, 14, .9, '#2a1608')]), serif('$label', 0, 0, 9, 'rgba(30,14,6,0.75)')])], { look: { layer: 1, values: { label: 'BEANS' } } }),
    crate_cocoa: { extends: 'cafe:crate', look: { values: { label: 'COCOA' } } },
    flour_sacks: prop('sacks', [shade(-36, -20, 78, 48, 16),
        body(0, 24, [[-25, -5], [0, 5], [25, -5]].map(([x, y]) => poly(oval(x, y, 13, 17, 0, 14), '#e4d6b8')), '#a89470'),
        flat(24, [[-25, -5], [0, 5], [25, -5]].flatMap(([x, y], i) => [poly(oval(x, y, 13, 17, 0, 14), '#d8c8a6', { stroke: '#a89470', line_width: 1 }), poly(oval(x - 1, y - 1.5, 9.5, 13, 0, 12), '#e4d6b8'), rect(x - 9, y + 3, 18, 3, '#b8574a'),
            ...(i === 1 ? [poly(oval(x, y - 6, 8, 6, 0, 12), '#a89470'), poly(oval(x, y - 5.6, 6.8, 4.9, 0, 12), '#fbf6ea'), rect(x + 1, y - 13, 2.6, 9, '#b9c0ca', { radius: 1 })] : [line([[x - 6, y - 10], [x, y - 7], [x + 6, y - 10]], '#a89470', 1.1), circle(x, y - 8, 2, '#c9b890', { stroke: '#a89470', line_width: .7 })])]))]),

    // the hearth: brick jambs and a chimney breast on the wall, a mantel with two candles, an open fire on its stone
    fireplace: prop('fireplace', [shade(-66, -14, 140, 52, 5),
        body(0, 4, [rect(-73, 12, 146, 21, '#6a625a', { radius: 3 })], '#3c3630'),
        flat(4, [rect(-73, 12, 146, 21, '#6a625a', { radius: 3, stroke: '#3c3630', line_width: 1 }), ...[-36, 0, 36].map(x => line([[x, 13], [x, 32]], 'rgba(30,26,22,0.5)', .9)), rect(-70, 13.5, 140, 1.4, 'rgba(255,214,170,0.16)')]),
        flat(.5, [rect(-44, -12, 88, 26, '#140806')]),
        { ...body(0, 62, [rect(-65, -23, 130, 12, BRICK), rect(-65, -11, 21, 25, BRICK), rect(44, -11, 21, 25, BRICK)], BRICK), facade: { bays: { width: 12 }, bands: COURSES, piers: [{ width: 1, from: 0, to: 62, fill: 'rgba(40,12,8,0.4)' }] } },
        flat(62, [...bricks(-65, -11, 21, 25), ...bricks(44, -11, 21, 25)]),
        { ...body(4, 8, [poly([[-32, 6], [-29, 11], [30, 0], [28, -5]], '#4a2c18'), poly([[-30, -4], [-27, -9], [32, 6], [29, 11]], '#5c3a20')], '#2a180e'), solid: false },
        flat(12.5, [poly(oval(0, 3, 33, 9, 0, 14), 'rgba(255,96,24,0.7)', { emits: { strength: .55, reach: 150, color: '#ff8a3a' } }), ...[-24, -13, -3, 8, 19, 27].map((x, i) => circle(x, 3 + (i % 2) * 4 - 1, 3, i % 2 ? '#ffb45a' : '#ff7a2a'))]),
        flames(14, [[-20, 8, 1], [1, 9, 1.25], [22, 8, .95]], 1.3, { emits: { strength: 0, reach: 1 } }), flames(17, [[-10, 9, 1.05], [11, 9, 1.1]], .9, { emits: { strength: 0, reach: 1 } }),
        { ...body(62, 56, [rect(-50, -23, 100, 9, BRICK)], BRICK), solid: false, facade: { bays: { width: 12 }, bands: COURSES.slice(0, 6), piers: [{ width: 1, from: 0, to: 56, fill: 'rgba(40,12,8,0.4)' }] } },
        body(62, 5, [rect(-70, -23, 140, 19, MANTEL, { radius: 2 })], WOOD_LO),
        flat(67, [rect(-70, -14, 140, 10, MANTEL, { radius: 2 }), line([[-68, -5.4], [68, -5.4]], WOOD_HI, 1.2)]),
        { ...body(67, 9, [-51, 51].map(x => circle(x, -9, 2.2, BRASS)), BRASS), solid: false },
        flat(76, [-51, 51].flatMap(x => [circle(x, -9, 3.4, BRASS), circle(x, -9, 2, '#fff0c8', { emits: { strength: .3, reach: 40, color: '#ffc27a' } })]))]),
    // the front counter: the till, the tip jar, two cups waiting, and the pastry case
    counter: prop('counter', [...slab(300, 30, '#c98c4a'),
        ...laid(TOP, slabTop(300, 30, '#c98c4a'), cup(-20, -2), cup(0, 0, '#d8b48c'), { under: [], walls: [circle(-52, -1, 5.4, '#b9c6d6')], top: [circle(-52, -1, 5.4, 'rgba(220,235,255,0.35)', { stroke: 'rgba(255,255,255,0.65)', line_width: .8 }), rect(-55, -2.5, 6, 3, '#7fb06a'), circle(-50.6, 1, 1.5, BRASS)] }),
        body(TOP, 13, [rect(-100, -10, 30, 17, STEEL_LO, { radius: 3 })], '#14151a'),
        flat(TOP + 13, [rect(-100, -10, 30, 17, STEEL_LO, { radius: 3, stroke: BRASS, line_width: 1 }), rect(-96, -7, 14, 6, 'rgba(170,255,200,0.75)', { radius: 1, emits: { strength: 0, reach: 1 } }), ...[0, 1, 2, 3, 4, 5].map(i => rect(-79 + i % 3 * 2.6, -7 + (i / 3 | 0) * 3, 1.8, 2, BRASS)), rect(-96, 1.5, 22, 3, '#14151a', { radius: 1 })]),
        flat(TOP + 3, [rect(46, -13, 98, 24, '#6b4a30', { radius: 2 }), line([[48, -1.4], [142, -1.4]], '#8a6444', 1), ...pastries(46, -13)]),
        glass(TOP, 20, [rect(46, -13, 98, 24, 'rgba(255,236,210,0.04)', { radius: 3 })]),
        flat(TOP + 20, [rect(46, -13, 98, 24, 'rgba(255,240,220,0.03)', { radius: 3, stroke: 'rgba(255,240,220,0.7)', line_width: 1.1 }), line([[50, -10], [50, 8]], 'rgba(255,255,255,0.4)', 2), line([[96, -13], [96, 11]], 'rgba(255,240,220,0.4)', .9)])]),
    // the side run: a cake under a dome, a jar of biscotti, two cups
    counter_side: prop('counter', [...slab(153, 30, '#c98c4a'),
        ...laid(TOP, slabTop(153, 30, '#c98c4a'), cup(18, 0), cup(44, 1, '#e9d2b4'), { under: [circle(-44, 0, 11.5, CREAM, { stroke: CREAM_DK, line_width: .8 })], walls: [circle(-44, 0, 7.6, '#c98d55')], top: [circle(-44, 0, 7.6, '#d9a36a'), circle(-44, 0, 5.6, '#f4dcc0'), circle(-45, -1, 1.8, '#c0392b')] }),
        glass(TOP + 1, 15, [circle(-44, 0, 10.4, 'rgba(230,240,255,0.10)')]), flat(TOP + 16, [circle(-44, 0, 10.4, 'rgba(230,240,255,0.08)', { stroke: 'rgba(255,255,255,0.6)', line_width: .9 }), circle(-44, 0, 1.6, BRASS), line(arc(-44, 0, 7.8, 7.8, pi * 1.1, pi * 1.5, 6), 'rgba(255,255,255,0.5)', 1.3)]),
        { ...body(TOP, 14, [circle(-12, 0, 6, '#b98a56')], '#a87844'), solid: false }, flat(TOP + 14, [circle(-12, 0, 6, '#c8935a', { stroke: 'rgba(255,255,255,0.6)', line_width: .9 }), circle(-12, 0, 3.4, WOOD), circle(-12, 0, 1.2, BRASS)])]),
    // behind the counter: the espresso machine, steaming, the grinder, and a shelf of mugs on the wall
    back_bar: prop('back_bar', [...slab(260, 34, BRASS), flat(TOP, slabTop(260, 34, BRASS)),
        { ...body(TOP, 30, [rect(-120, -15, 66, 28, STEEL, { radius: 5 })], STEEL_DK), facade: { bays: { width: 66 }, bands: [{ from: 0, to: 4, fill: STEEL_LO }, { from: 25, to: 27, fill: BRASS }] } },
        { ...body(TOP + 12, 5, [-102, -72].map(x => rect(x - 2, 12, 4, 9, STEEL_LO, { radius: 1 })), STEEL_LO), solid: false },
        flat(TOP + 30, [rect(-120, -15, 66, 28, STEEL, { radius: 5, stroke: STEEL_LO, line_width: 1 }), rect(-117, -12, 60, 22, STEEL_HI, { radius: 4 }), rect(-117, 7, 60, 2.4, BRASS), circle(-66, -2, 5, '#f4efe6', { stroke: BRASS, line_width: 1.2 }), line([[-66, -2], [-63.6, -4.4]], '#a3241a', 1.2), ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => circle(-111 + i % 4 * 9, -7 + (i / 4 | 0) * 9, 3.6, CREAM, { stroke: CREAM_DK, line_width: .9 }))]),
        body(TOP, 22, [rect(-45, -11, 24, 22, STEEL_LO, { radius: 3 })], '#14100f'),
        { ...body(TOP + 22, 11, [circle(-33, 0, 8.6, '#7a5232')], '#5c3c24'), solid: false }, flat(TOP + 33, [circle(-33, 0, 8.6, '#7a5232', { stroke: 'rgba(255,240,220,0.5)', line_width: 1 }), ...[0, 1, 2, 3, 4, 5, 6].map(i => circle(-33 + Math.cos(i * 2.4) * (i * .9), Math.sin(i * 2.4) * (i * .9), 1.5, '#3a2214'))]),
        { ...body(TOP, 9, [circle(2, 2, 5, STEEL_HI), circle(16, 3, 4.2, STEEL_HI)], STEEL), solid: false }, flat(TOP + 9, [[2, 2, 5], [16, 3, 4.2]].flatMap(([x, y, r]) => [circle(x, y, r, STEEL, { stroke: STEEL_HI, line_width: 1 }), circle(x, y, r - 1.6, '#f6f0e4')])),
        { ...body(84, 2, [rect(-6, -17, 128, 11, WOOD)], WOOD_DK), solid: false }, flat(86, [rect(-6, -17, 128, 11, WOOD, { stroke: WOOD_LO, line_width: .8 })]),
        { ...body(86, 8, Array.from({ length: 9 }, (_, i) => circle(2 + i * 13.5, -11.5, 4.3, MUGS[i % 8])), '#9a8260'), solid: false },
        flat(94, Array.from({ length: 9 }, (_, i) => [rect(5 + i * 13.5, -12.5, 3.6, 2, MUGS[i % 8], { radius: 1 }), circle(2 + i * 13.5, -11.5, 4.3, MUGS[i % 8], { stroke: 'rgba(0,0,0,0.3)', line_width: .7 }), circle(2 + i * 13.5, -11.5, 2.9, 'rgba(20,10,4,0.5)')]).flat()),
        ...steam(TOP + 34, [[-102, 10], [-72, 10]])]),

    // ----- The kitchen, in steel -----
    stove: prop('stove', [shade(-62, -18, 130, 46, 4),
        { ...body(0, 44, [rect(-65, -23, 130, 45, STEEL_DK)], STEEL_DK), facade: { bays: { width: 65 }, piers: [{ width: 54, from: 6, to: 32, fill: STEEL_LO }, { width: 34, from: 12, to: 25, fill: '#5c2a12' }, { width: 44, from: 28, to: 30, fill: STEEL_HI }], bands: [{ from: 0, to: 3, fill: IRON }] } },
        { ...body(37, 3.5, Array.from({ length: 8 }, (_, i) => rect(-53.5 + i * 14.6, 21, 4, 3.6, '#c9c9c9', { radius: 1 })), STEEL), solid: false },
        flat(44, [rect(-65, -23, 130, 45, STEEL_DK, { radius: 2, stroke: STEEL_LO, line_width: 1 }), rect(-62, -20, 124, 37, IRON, { radius: 2 }), ...[-47, -15, 17, 49].flatMap(x => [circle(x, -2, 10.5, '#101115', { stroke: '#55585f', line_width: 1.2 }), line([[x - 13, -2], [x + 13, -2]], '#3a3c42', 1.8), line([[x, -15], [x, 11]], '#3a3c42', 1.8)]), circle(17, -2, 6.5, null, { stroke: '#5aa0ff', line_width: 1.6, emits: { strength: .12, reach: 26, color: '#6aa8ff' } })]),
        body(45, 15, [circle(-15, -2, 11.5, STEEL)], STEEL_DK), flat(60, [circle(-15, -2, 11.5, STEEL, { stroke: STEEL_HI, line_width: 1.2 }), circle(-15, -2, 9.4, '#c27b4a'), circle(-18, -4, 2, '#e0a070'), circle(-12, 1, 1.6, '#6d8a4c'), rect(-28.5, -3.4, 3, 3, STEEL_LO), rect(-4.5, -3.4, 3, 3, STEEL_LO)]),
        { ...body(45, 5, [circle(49, -2, 10, COPPER)], '#6e3a1a'), solid: false }, flat(50, [rect(56, 3, 5, 18, STEEL_LO, { radius: 2 }), circle(49, -2, 10, COPPER, { stroke: '#e0996a', line_width: 1 }), circle(49, -2, 7.8, '#7a4022'), circle(47, -3, 3.2, '#f6ecd0'), circle(47, -3, 1.4, '#f2b52f')]),
        ...steam(66, [[-15, -4]])]),
    sink: prop('sink', [shade(-42, -13, 90, 34, 4),
        { ...body(0, 44, [rect(-45, -17, 90, 34, STEEL)], STEEL_DK), facade: { bays: { width: 45 }, piers: [{ width: 38, from: 6, to: 36, fill: '#3a3d45' }, { width: 12, from: 32, to: 33.5, fill: STEEL_HI }], bands: [{ from: 0, to: 3, fill: STEEL_LO }] } },
        flat(44, [rect(-45, -17, 90, 34, STEEL, { radius: 3, stroke: STEEL_HI, line_width: 1 }), ...[-41, 3].flatMap(x => [rect(x, -9, 38, 22, '#3f434b', { radius: 4, stroke: STEEL_DK, line_width: 1 }), rect(x + 2.5, -5, 33, 16, '#5a5e66', { radius: 3 }), circle(x + 19, 3, 2.2, '#26282d')]), ...[0, 1, 2].map(i => circle(14 + i * 7, 3, 5.6, CREAM, { stroke: CREAM_DK, line_width: .9 }))]),
        { ...body(44, 15, [rect(-2, -15, 4, 4, STEEL_HI)], STEEL_HI), solid: false }, flat(59, [rect(-1.6, -15, 3.2, 16, '#d0d2d8', { radius: 1.6 }), circle(0, -13, 3, STEEL_HI)])]),
    prep_table: prop('prep_table', [shade(-72, -17, 150, 44, 4),
        body(0, 38, [[-68, -17], [64, -17], [-68, 13], [64, 13]].map(([x, y]) => rect(x, y, 5, 5, '#6e4628')), '#5a3820'), body(12, 2, [rect(-70, -18, 140, 36, '#7a4e2c')], '#5a3820'),
        body(38, 7, [rect(-75, -22, 150, 44, '#b07a44', { radius: 3 })], '#6e4628'),
        flat(45, [rect(-75, -22, 150, 44, '#b07a44', { radius: 3, stroke: '#6e4628', line_width: 1.2 }), ...Array.from({ length: 14 }, (_, i) => line([[-65 + i * 10, -20], [-65 + i * 10, 20]], 'rgba(80,50,25,0.3)', 1)), poly(oval(14, 8, 15, 7, .2, 12), 'rgba(250,244,230,0.5)'), rect(-11, -12, 30, 22, '#e3c38e', { radius: 3, stroke: '#a8803e', line_width: .8 }), rect(-6, -4, 17, 2.4, '#cfd2d8'), rect(11, -4.4, 7, 3.2, WOOD_LO, { radius: 1 })]),
        { ...body(45, 8, [poly(oval(-45, 0, 18, 9, 0, 14), '#c8894a'), circle(47, 0, 12, '#d8d0be')], '#9a6a3a'), solid: false },
        flat(53, [poly(oval(-45, 0, 18, 9, 0, 14), '#c8894a', { stroke: '#8a5428', line_width: 1 }), ...[-10, -4, 2, 8].map(k => line([[-45 + k - 2, -6], [-45 + k + 2, 6]], '#f0cf9a', 1.4)), circle(47, 0, 12, '#e8e2d4', { stroke: '#b0a890', line_width: 1 }), circle(47, 0, 9.6, '#b8ae98'), ...[[-4, -3], [4, -3], [-4, 4], [4, 4]].map(([x, y]) => circle(47 + x, y, 3.7, '#f2cf45', { stroke: '#c09a20', line_width: .6 }))])]),
    jar_shelf: prop('jar_shelf', [shade(-49, -16, 104, 40, 3),
        body(0, 78, [[-52, -20], [48.5, -20], [-52, 10], [48.5, 10]].map(([x, y]) => rect(x, y, 3.5, 3.5, WOOD_LO)), WOOD_LO),
        ...[14, 43].map(z => body(z, 2, [rect(-52, -20, 104, 34, WOOD_DK)], WOOD_LO)), body(74, 3, [rect(-52, -20, 104, 34, WOOD_DK)], WOOD_LO),
        ...[45].map(z => ({ ...body(z, 14, Array.from({ length: 8 }, (_, i) => circle(-44 + i * 12.5, 7, 4.6, '#c79a62')), '#b98a56'), solid: false })),
        ...laid(77, [rect(-52, -20, 104, 34, WOOD_DK, { stroke: WOOD_LO, line_width: 1 }), rect(-50, -18, 100, 30, WOOD)], ...Array.from({ length: 16 }, (_, k) => { const x = -44 + k % 8 * 12.5, y = k < 8 ? -11 : 4, c = ['#d9a36a', '#f4dcae', '#8a4b2e', '#6d8a64', '#c0903a', '#e8dcc4'][(k * 5 + (k >> 3)) % 6]; return { under: [], walls: [circle(x, y, 4.8, c)], top: [circle(x, y, 4.8, c, { stroke: 'rgba(255,255,255,0.45)', line_width: .8 }), circle(x, y, 2.9, 'rgba(60,34,16,0.35)')] }; }))]),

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
