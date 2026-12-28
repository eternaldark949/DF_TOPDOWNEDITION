// THE HOUSE OF DEATH'S FURNITURE: classic's own pieces (reference/classic/entities/props-decor.js, `hod_*`: black marble,
// oxblood wood, gold, violet glass, cyan holograms), built up in layers at real heights in its colours and sizes. Writes
// src/game/data/libraries/house.json, a piece a line: node tools/house-of-death.mjs.
// Where they stand, on classic's own places, is in src/game/data/maps/house_of_death.json.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arc, body, circle, flat, line, oval, poly, prop, random, rect, shade, tidy } from './carving.mjs';

const pi = Math.PI, half = 1.5708;
const INK = '#0e0b12', MARBLE = '#1d1824', MARBLE_LT = '#2e2738', GOLD = '#c9a46a', GOLD_LT = '#ecd09a', GOLD_DK = '#8a6a3c', WINE = '#4a1624', CRIMSON = '#8a1f35', CRIMSON_LT = '#a83248';
const VIOLET = '#7a4dd8', VIOLET_LT = '#b48cff', BONE = '#e6ddd0', BONE_DK = '#a89c8c', STEEL = '#3a3d48', STEEL_LT = '#6a7080', WOOD = '#3a2226', WOOD_LT = '#5a3438', WOOD_DK = '#241418', HOLO = '#7fe0ff';
const STONE = '#8a8894', STONE_DK = '#5a5862', STONE_LT = '#b4b2bc', SPINES = ['#5a1a2a', '#2c2248', '#1f3a33', '#4a3a28', '#6a4a8a', '#3a1a1a'];
const LIT = { strength: 0, reach: 1 };   // (shines through the dark; the map's own lamps light what is round it)
const INERT = { collision_group: 0, collision_mask: 0, query_mask: 0 };
const round = (radius, more = {}) => ({ collision_shape: { shape_type: 'circle', radius }, bounds: undefined, ...more });
const sits = (face, ...spots) => ({ data: { behaviour: 'sit', label: 'Sit', sit_spots: spots.map(at => ({ at, face })) } });
const edge = (x, y, w, h, color, more = {}) => rect(x, y, w, h, null, { stroke: color, line_width: 1, ...more });
/** Art on a piece's sides, `w` by `h`, drawn from its middle across and its top down. The body under it has square corners:
 *  a rounded one's straight side is shorter than `w`, and the art would not fit on it. */
const face = (w, h, faces, steps) => ({ storeys: { height: h, count: 1 }, bays: { width: w }, panels: [{ width: w, height: h, faces, detail: 4, steps }] });

// Candles: their wax standing, their flames in one layer that breathes. Halos are gradients that do not shine (`emits`): the
// map's soft lights do that, and each shape that shines through the dark is cut out of it again every frame.
const wax = (z, tall, at, r = 2.2) => ({ ...body(z, tall, at.map(([x, y]) => circle(x, y, r, BONE)), BONE_DK), solid: false });
const flames = (z, at, period = .57) => flat(z, at.flatMap(([x, y]) => [
    circle(x, y, 7, { type: 'radial', from: [x, y], inner_radius: 0, to: [x, y], outer_radius: 7, stops: [[0, 'rgba(255,190,110,0.6)'], [.45, 'rgba(255,180,100,0.22)'], [1, 'rgba(255,180,100,0)']] }),
    circle(x, y, 1.7, '#ffe2a8', { emits: LIT })]), { pulse: { period, low: .72 } });

const arms = [[0, 0], [-8, 0], [8, 0], [0, -8], [0, 8]];
const candelabra = prop('candelabra', [shade(-8, -6, 22, 22, 11),
    body(0, 3, [circle(0, 0, 8, GOLD_DK)], '#5a4426'),
    body(3, 49, [circle(0, 0, 1.6, GOLD)], GOLD_DK),
    flat(52, [circle(0, 0, 9.5, null, { stroke: GOLD, line_width: 1.5 }), line([[-8, 0], [8, 0]], GOLD, 1.4), line([[0, -8], [0, 8]], GOLD, 1.4), ...arms.map(([x, y]) => circle(x, y, 3.1, GOLD_DK, { stroke: GOLD_LT, line_width: .6 }))]),
    wax(52, 9, arms), flames(61.5, arms)], round(9));

/** A long table of oxblood and gold, w by h, on four turned legs, laid with what `on` gives. */
const table = (w, h, on) => prop('table', [shade(-w / 2 + 3, -h / 2 + 4, w, h, 6),
    body(0, 33, [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => rect(a * (w / 2 - 9) - 3, b * (h / 2 - 9) - 3, 6, 6, WOOD_DK)), WOOD_DK),
    body(33, 4, [rect(-w / 2, -h / 2, w, h, WOOD, { radius: 5 })], WOOD_LT),
    flat(37, [rect(-w / 2, -h / 2, w, h, WOOD, { radius: 5, stroke: WOOD_LT, line_width: 1.2 }), edge(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 'rgba(201,164,106,0.55)', { radius: 3 }), ...on.top]), ...on.more]);
const book = (x, y, cover) => [rect(x - 1, y - 1, 28, 20, cover, { radius: 1 }), rect(x, y, 13, 18, BONE), rect(x + 13, y, 13, 18, '#d6cbbb'), ...[4, 7, 10, 13].flatMap(v => [line([[x + 2, y + v], [x + 11, y + v]], 'rgba(60,40,40,0.4)', .6), line([[x + 15, y + v], [x + 24, y + v]], 'rgba(60,40,40,0.4)', .6)])];
const study = { top: [], more: [body(37, 2, [rect(-57, -21, 28, 20, CRIMSON), rect(-25, -4, 28, 20, '#2c2248')], BONE_DK), flat(39, [...book(-56, -20, CRIMSON), ...book(-24, -3, '#2c2248')]),
    flat(39.5, [circle(47, 0, 10, null, { stroke: GOLD, line_width: 1.4 }), poly(oval(47, 0, 10, 4, .7, 16), null, { stroke: GOLD_LT, line_width: 1 }), poly(oval(47, 0, 10, 4, -.7, 16), null, { stroke: GOLD, line_width: 1 }), circle(47, 0, 3, GOLD_LT)])].map(l => ({ ...l, solid: false })) };
const places = [0, 1, 2, 3].map(i => -93 + 60 * i), settings = places.flatMap(x => [[x, -23], [x, 23]]).concat([[-116, 0], [116, 0]]);   // (one before each of its ten chairs)
const feast = { top: [rect(-104, -8, 208, 16, CRIMSON, { radius: 2 }), rect(-104, -8, 208, 1, 'rgba(236,208,154,0.6)'), rect(-104, 7, 208, 1, 'rgba(236,208,154,0.6)'),
    ...settings.flatMap(([x, y]) => [circle(x, y, 6.4, GOLD_DK), circle(x, y, 5.6, BONE), circle(x, y, 3.6, '#d2c7b8')]),
    circle(0, 0, 8, '#2a1440'), ...Array.from({ length: 7 }, (_, i) => circle(Math.cos(i * .898) * 5, Math.sin(i * .898) * 5, 3.2, VIOLET)), circle(0, 0, 3.4, VIOLET_LT)],
    more: [body(37, 5, settings.map(([x, y]) => circle(x + (Math.abs(x) > 110 ? 0 : 9.5), y + (Math.abs(x) > 110 ? 9.5 : 0), 1.9, GOLD_LT)), GOLD), wax(37, 9, [[-65, 0], [65, 0]], 2.6), flames(46.5, [[-65, 0], [65, 0]], .63)].map(l => ({ ...l, solid: false })) };

// A high back with a pointed crest, behind whoever sits
const back = [[-12, -12], [-12, -8], [12, -8], [12, -12], [2, -12], [0, -14.5], [-2, -12]];
const chair = prop('chair', [shade(-10, -8, 24, 24, 4),
    body(0, 20, [[-9, -7], [9, -7], [-9, 8], [9, 8]].map(([x, y]) => rect(x - 1.5, y - 1.5, 3, 3, WOOD_DK)), WOOD_DK),
    body(20, 5, [rect(-12, -10, 24, 21, WOOD, { radius: 3 })], WOOD),
    flat(25, [rect(-12, -10, 24, 21, WOOD, { radius: 3 }), rect(-10, -8, 20, 17.5, CRIMSON, { radius: 3, stroke: WINE, line_width: 1 }), rect(-7, -5, 14, 5, 'rgba(255,220,220,0.10)', { radius: 2 }), circle(0, 1.5, 1.1, GOLD)]),
    body(25, 33, [poly(back, WOOD)], WOOD_LT),
    flat(58, [poly(back, WOOD, { stroke: GOLD_DK, line_width: .8 }), rect(-1.5, -13, 3, 3, GOLD), circle(-10.5, -10, 1.3, GOLD), circle(10.5, -10, 1.3, GOLD)])], sits(half, [0, 1]));

/** A pew `w` long: it faces north, to the altar, its back along the south. */
const pew = (w, n) => prop('pew', [shade(-w / 2 + 3, -7, w, 22, 4),
    body(0, 20, [rect(-w / 2 + 2, -9, w - 4, 18, WOOD_DK)], WOOD_DK),
    body(20, 3, [rect(-w / 2, -11, w, 20, WOOD, { radius: 2 })], WOOD_LT),
    flat(23, [rect(-w / 2, -11, w, 20, WOOD, { radius: 2 }), rect(-w / 2 + 5, -9, w - 10, 13, CRIMSON, { radius: 3, stroke: WINE, line_width: .8 }), ...Array.from({ length: n - 1 }, (_, i) => line([[-w / 2 + (i + 1) * w / n, -9], [-w / 2 + (i + 1) * w / n, 4]], WINE, 1))]),
    body(20, 24, [rect(-w / 2, 6, w, 5, WOOD_LT, { radius: 1 })], WOOD),
    flat(44, [rect(-w / 2, 6, w, 5, WOOD_LT, { radius: 1 }), line([[-w / 2 + 3, 7.2], [w / 2 - 3, 7.2]], 'rgba(255,220,200,0.25)', .9)]),
    body(0, 48, [-1, 1].map(s => rect(s * (w / 2 - 1) - 2, -11, 4, 22, GOLD, { radius: 1 })), WOOD_DK),
    flat(48, [-1, 1].flatMap(s => [rect(s * (w / 2 - 1) - 2, -11, 4, 22, GOLD, { radius: 1 }), circle(s * (w / 2 - 1), 0, 1.3, GOLD_LT)]))], sits(-half, ...Array.from({ length: n }, (_, i) => [-w / 2 + (i + .5) * w / n, -2])));

// The organ: a black console and its keys, fifteen gold pipes behind, each at its own height (classic's skyline of them)
const PIPES = Array.from({ length: 15 }, (_, i) => [-74 + i * 148 / 14, 16 + 28 * Math.abs(Math.sin(i * .55 + .4))]);
const organ = prop('organ', [shade(-77, -14, 160, 40, 4),
    { ...body(0, 30, [rect(-80, -20, 160, 40, INK)], INK), facade: face(160, 30, ['south'], [rect(-80, 0, 160, 30, '#15101a'), ...[-60, -20, 20, 60].map(x => edge(x - 17, 5, 34, 20, GOLD_DK)), rect(-80, 0, 160, 1.4, GOLD)]) },
    flat(30, [rect(-80, -20, 160, 40, INK, { radius: 3, stroke: GOLD, line_width: 1 }), rect(-60, 6, 120, 10, BONE, { radius: 1 }), ...Array.from({ length: 23 }, (_, i) => line([[-55 + i * 5, 6], [-55 + i * 5, 16]], 'rgba(60,50,50,0.35)', .5)), ...Array.from({ length: 23 }, (_, i) => i).filter(i => ![2, 6].includes(i % 7)).map(i => rect(-56 + i * 5, 6, 2.2, 6, INK)), ...[-70, 70].flatMap(x => [0, 5, 10].map(y => circle(x, y + 3, 1.5, BONE)))]),
    ...PIPES.map(([x, tall]) => body(30, tall, [circle(x, -8, 4.6, GOLD_LT), circle(x, -8, 3.1, '#2a1c10')], GOLD))]);

const corners = [[-50, -10], [50, -10], [-50, 10], [50, 10]];
const altar = prop('altar', [shade(-57, -16, 120, 40, 4),
    { ...body(0, 40, [rect(-56, -17, 112, 34, MARBLE)], MARBLE), facade: face(112, 40, ['south'], [rect(-56, 0, 112, 40, MARBLE), rect(-24, 0, 48, 32, '#3b1f6a'), rect(-24, 29, 48, 1.6, GOLD), poly([[0, 7], [6, 15], [0, 23], [-6, 15]], null, { stroke: GOLD, line_width: 1.2 }), ...[-40, 40].map(x => edge(x - 10, 6, 20, 28, 'rgba(201,164,106,0.5)'))]) },
    body(40, 4, [rect(-60, -20, 120, 40, MARBLE, { radius: 3 })], MARBLE_LT),
    flat(44, [rect(-60, -20, 120, 40, MARBLE, { radius: 3, stroke: MARBLE_LT, line_width: 1.5 }), line([[-48, 2], [-36, -6], [-30, 4]], 'rgba(255,255,255,0.10)', .8), line([[34, 8], [42, 0], [47, 3]], 'rgba(255,255,255,0.10)', .8), rect(-24, -20, 48, 40, '#3b1f6a'), rect(-24, 18, 48, 1.6, GOLD), rect(-24, -19.6, 48, 1.6, GOLD), circle(0, 0, 10, INK, { stroke: GOLD, line_width: 1 })]),
    wax(44, 8, corners), flames(52.5, corners, .61),
    flat(44.4, [circle(0, 0, 17, { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: 17, stops: [[0, 'rgba(180,120,255,0.7)'], [1, 'rgba(180,120,255,0)']] })])]);
// What turns over a piece is an entity of its own: the altar's Dark Element crystal, the holograms
const turning = (name, spin, layers) => ({ kind: 'decoration', physics_type: 'kinematic', ...INERT, angular_velocity: spin, look: { layer: 1, depth: 2, values: {} }, components: [{ name, layers: layers.map((l, layer) => ({ layer, cover: false, ...l })) }] });
const gem = (r, k) => [[0, -r], [r * .62, 0], [0, r], [-r * .62, 0]].map(([x, y]) => [x * k, y * k]);
const crystal = turning('crystal', .4, [
    { ...body(50, 9, [poly(gem(9, 1), '#4a2a90')], '#5a34a8'), solid: false },
    flat(59, [poly(gem(9, 1), '#6a3cc8', { emits: LIT }), poly([[0, -9], [5.6, 0], [0, 0]], VIOLET_LT, { emits: LIT }), poly([[0, 9], [-5.6, 0], [0, 0]], '#8a5ce0', { emits: LIT })])]);

/** A bookcase `w` long, open-topped so its books are seen from above, three shelves of spines on its front. */
const shelves = (w, seed) => {
    const r = random(seed), row = (y, tall) => { const out = []; for (let x = -w / 2 + 4; x < w / 2 - 6;) { const t = 3 + r() * 4 | 0, h = tall - 2 - (r() * 5 | 0); out.push(rect(x, y + tall - h, Math.min(t, w / 2 - 4 - x), h, SPINES[r() * 6 | 0])); if (t > 4) out.push(rect(x, y + tall - h + 3, Math.min(t, w / 2 - 4 - x), 1, 'rgba(236,208,154,0.6)')); x += t + .4; } return out; };
    const tops = []; for (let x = -w / 2 + 3; x < w / 2 - 6;) { const t = 4 + r() * 5 | 0, d = r() * 4 | 0; tops.push(rect(x, -7 + d, Math.min(t, w / 2 - 3 - x), 16 - d, SPINES[r() * 6 | 0]), rect(x + .9, -6 + d, Math.max(.6, Math.min(t, w / 2 - 3 - x) - 1.8), 13 - d, 'rgba(230,221,208,0.35)')); x += t + .6; }
    return prop('bookcase', [shade(-w / 2 + 3, -8, w, 24, 3),
        { ...body(0, 72, [rect(-w / 2, -12, w, 24, INK)], INK), facade: face(w, 72, ['south'], [rect(-w / 2, 0, w, 72, '#17101a'), ...[3, 26, 49].flatMap(y => [rect(-w / 2 + 3, y, w - 6, 20, '#08060a'), ...row(y, 20), rect(-w / 2 + 2, y + 20, w - 4, 2, GOLD_DK)])]) },
        flat(72, [rect(-w / 2, -12, w, 24, INK, { radius: 2 }), ...tops, edge(-w / 2 + .5, -11.5, w - 1, 23, GOLD, { radius: 2 })])]);
};

const plinth = (w, h) => prop('plinth', [shade(-w / 2 + 3, -h / 2 + 4, w, h, 6),
    { ...body(0, 34, [rect(-w / 2, -h / 2, w, h, STEEL, { radius: 5 })], '#2a2c36') },
    flat(34, [rect(-w / 2, -h / 2, w, h, STEEL, { radius: 5, stroke: STEEL_LT, line_width: 1 }), edge(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 'rgba(127,224,255,0.45)', { radius: 3 }), circle(0, 0, 9, '#12202a', { stroke: HOLO, line_width: 1 })]),
    flat(34.4, [circle(0, 0, h / 2 - 5, { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: h / 2 - 5, stops: [[0, 'rgba(127,224,255,0.55)'], [1, 'rgba(127,224,255,0)']] })])]);
const orbit = (r, k, rot, color) => poly(oval(0, 0, r, r * k, rot, 24), null, { stroke: color, line_width: 1.1, emits: LIT });
const hologram = turning('hologram', .9, [flat(48, [circle(0, 0, 11, 'rgba(127,224,255,0.16)', { stroke: HOLO, line_width: 1, emits: LIT }), orbit(11, .35, 0, 'rgba(180,140,255,0.9)')]), flat(53, [orbit(11, .5, 1.2, 'rgba(127,224,255,0.8)'), circle(0, 0, 2.2, '#dff8ff', { emits: LIT }), circle(11, 0, 1.6, '#dff8ff', { emits: LIT })])]);

// The grand: keys to the west, the lid's prop open over gold strings
const cubic = (a, b, c, d, n) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, u = 1 - t; return [0, 1].map(k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]); });
const CASE = [[-60, -40], [6, -40], ...cubic([6, -40], [60, -40], [60, -8], [36, 40], 16), [-60, 40]], inner = CASE.map(([x, y]) => [x * .92 + 2, y * .9]);
const piano = prop('piano', [shade(-55, -34, 104, 80, 14),
    body(0, 24, [[-50, -32], [-50, 32], [28, 22]].map(([x, y]) => circle(x, y, 3.4, INK)), INK),
    body(24, 18, [poly(CASE, '#0b0a0e')], '#16121c'),
    flat(42, [poly(CASE, '#0b0a0e', { stroke: GOLD, line_width: 1 }), poly(inner.filter(([x]) => x > -46).concat([[-42, 36], [-42, -36]]), '#2a1a14'), ...Array.from({ length: 13 }, (_, i) => { const y = -31 + i * 5.1; return line([[-40, y], [46 - Math.max(0, y + 6) * .42 - Math.max(0, -y - 22) * 2.1, y]], 'rgba(236,208,154,0.6)', .7); }), line([[-30, -36], [-22, 36]], GOLD_DK, 2),
        rect(-58, -34, 12, 68, BONE, { radius: 1 }), ...Array.from({ length: 27 }, (_, i) => line([[-58, -31.5 + i * 2.5], [-46, -31.5 + i * 2.5]], 'rgba(60,50,50,0.35)', .4)), ...Array.from({ length: 24 }, (_, i) => i).filter(i => ![2, 6].includes(i % 7)).map(i => rect(-53, -32.3 + i * 2.75, 7, 1.5, INK))]),
    body(42, 26, [rect(-43, -39, 48, 2.4, '#0b0a0e')], '#16121c')]);

const column = prop('column', [shade(-14, -11, 36, 36, 18),
    body(0, 8, [rect(-17, -17, 34, 34, MARBLE_LT, { radius: 2 })], MARBLE),
    body(8, 104, [circle(0, 0, 13, MARBLE)], '#241e2e'),
    body(112, 8, [circle(0, 0, 16, GOLD)], GOLD_DK),
    flat(120, [circle(0, 0, 16, GOLD_DK, { stroke: GOLD_LT, line_width: 1 }), circle(0, 0, 13, MARBLE), circle(0, 0, 10, MARBLE_LT), line([[-7, -3], [-1, 1], [5, -2], [8, 4]], 'rgba(255,255,255,0.12)', .9)])], round(17));

const ring = (r, k) => flat(18.2, [circle(0, 0, r, null, { stroke: 'rgba(170,200,255,0.75)', line_width: 1.3 })], { pulse: { period: 2, low: 0, on: [k / 4, (k + 1) / 4] } });
const fountain = prop('fountain', [shade(-54, -51, 114, 114, 57),
    body(0, 18, [circle(0, 0, 60, '#3a3a44')], '#2c2c36'),
    flat(18, [circle(0, 0, 53, { type: 'radial', from: [0, 0], inner_radius: 8, to: [0, 0], outer_radius: 53, stops: [[0, '#3a2a66'], [.45, '#1c3048'], [1, '#132236']] })]),
    flat(18.4, [circle(0, 0, 56.5, null, { stroke: '#3a3a44', line_width: 7 }), circle(0, 0, 59.4, null, { stroke: GOLD, line_width: 1.2 }), circle(0, 0, 53, null, { stroke: 'rgba(201,164,106,0.5)', line_width: 1 }), ...Array.from({ length: 16 }, (_, i) => { const a = i * pi / 8; return line([[Math.cos(a) * 54, Math.sin(a) * 54], [Math.cos(a) * 59, Math.sin(a) * 59]], 'rgba(0,0,0,0.35)', .9); })]),
    ring(18, 0), ring(28, 1), ring(38, 2), ring(47, 3),
    body(18, 34, [poly(arc(0, 0, 11, 11, 0, pi * 2, 6).slice(0, -1), INK)], '#1c1626'),
    body(52, 26, [poly(arc(0, 0, 6, 6, 0, pi * 2, 6).slice(0, -1), INK)], '#2a2038'),
    flat(78, [poly(arc(0, 0, 6, 6, 0, pi * 2, 6).slice(0, -1), INK, { stroke: VIOLET_LT, line_width: 1 }), circle(0, 0, 3, VIOLET, { emits: LIT })])], round(60));

// A weeping angel: her head bowed into her hands, her wings half spread behind her
const wing = s => [[0, -3], [6, -10], [15, -11], [21, -5], [22, 3], [18, 0], [16, 5], [12, 1], [9, 5], [5, 1]].map(([x, y]) => [x * s, y]);
const statue = prop('statue', [shade(-14, -12, 34, 34, 4),
    { ...body(0, 22, [rect(-17, -17, 34, 34, '#4a4a52')], '#3a3a42'), facade: face(34, 22, ['south', 'north', 'east', 'west'], [rect(-17, 0, 34, 22, '#42424a'), edge(-13, 5, 26, 12, 'rgba(180,178,188,0.35)')]) },
    flat(22, [rect(-17, -17, 34, 34, '#4a4a52', { radius: 2, stroke: '#6a6a72', line_width: 1 }), rect(-14, -14, 6, 3, 'rgba(60,90,60,0.5)'), rect(8, 11, 7, 4, 'rgba(60,90,60,0.5)')]),
    body(22, 30, [poly(oval(0, 1, 9, 8, 0, 14), STONE)], STONE_DK),
    { ...body(40, 14, [poly(wing(1), STONE_DK), poly(wing(-1), STONE_DK)], '#6a6874'), solid: false },
    flat(54, [1, -1].flatMap(s => [poly(wing(s), STONE, { stroke: STONE_DK, line_width: .8 }), line([[4 * s, -5], [18 * s, -5]], STONE_LT, .9), line([[5 * s, -2], [17 * s, -1]], STONE_DK, .8), line([[5 * s, 0], [13 * s, 1]], STONE_DK, .8)])),
    body(52, 9, [poly(oval(0, 1, 7.5, 5, 0, 14), STONE)], STONE_DK),
    flat(61, [poly(oval(0, 1, 7.5, 5, 0, 14), STONE_LT), circle(-2.4, 6, 2, STONE_LT), circle(2.4, 6, 2, STONE_LT)]),
    body(61, 9, [circle(0, 2, 4.3, STONE)], STONE_DK),
    flat(70, [circle(0, 2, 4.3, '#c4c2cc'), line(arc(0, 2, 3, 3, pi * 1.1, pi * 1.9, 6), STONE, 1), line([[0, -1.6], [0, 3]], STONE, .7)])]);

const bust = prop('bust', [shade(-12, -11, 30, 30, 4),
    { ...body(0, 40, [rect(-15, -15, 30, 30, INK)], INK), facade: face(30, 40, ['south', 'north', 'east', 'west'], [rect(-15, 0, 30, 40, '#17121e'), edge(-11, 6, 22, 28, 'rgba(201,164,106,0.6)')]) },
    flat(40, [rect(-15, -15, 30, 30, INK, { radius: 3, stroke: GOLD, line_width: 1 })]),
    body(40, 10, [poly(oval(0, 1, 9.5, 6, 0, 14), '#cfc8c0')], BONE_DK),
    flat(50, [poly(oval(0, 1, 9.5, 6, 0, 14), '#cfc8c0'), line([[-5, 4], [0, 6], [5, 4]], BONE_DK, .9)]),
    body(50, 13, [circle(0, 1, 5.2, BONE)], BONE_DK),
    flat(63, [circle(0, 1, 5.2, BONE), poly([...arc(0, 1, 5.2, 5.2, pi, pi * 2, 8), [3, 0], [0, -1], [-3, 0]], '#cfc6b8'), line(arc(0, 1, 3.6, 3.6, pi * 1.15, pi * 1.85, 6), GOLD, 1)])]);

const HEX = [[0, .5], [.18, 0], [.8, .1], [1, .5], [.8, .9], [.18, 1]], hex = k => HEX.map(([u, v]) => [(u - .5) * 110 * k, (v - .5) * 50 * k]);
const coffin = prop('coffin', [shade(-52, -20, 110, 50, 12),
    body(0, 16, [rect(-38, -15, 76, 30, MARBLE, { radius: 2 })], MARBLE_LT),
    body(16, 20, [poly(hex(1), '#1c1020')], '#2a1830'),
    flat(36, [poly(hex(1), '#1c1020', { stroke: GOLD, line_width: 1.5 }), poly(hex(.84), CRIMSON), poly(hex(.8), WINE), poly(oval(-28, 0, 6, 10, 0, 14), '#c9b8b0'),   // her pillow, and who lies in it, seen dimly
        poly(oval(4, 0, 32, 9, 0, 18), 'rgba(18,8,20,0.75)'), circle(-27, 0, 5, 'rgba(230,221,208,0.75)'), circle(4, 0, 2.6, CRIMSON_LT)]),
    flat(44, [poly(hex(.88), 'rgba(122,77,216,0.30)', { stroke: VIOLET_LT, line_width: 1 }), poly([[-34, -16], [-24, -16], [-34, 14], [-41, 8]], 'rgba(255,255,255,0.13)'), poly([[16, -15], [21, -14.5], [9, 16], [4, 16.5]], 'rgba(255,255,255,0.09)')]),
    flat(44.2, [poly(oval(2, 0, 33, 14, 0, 20), { type: 'radial', from: [2, 0], inner_radius: 0, to: [2, 0], outer_radius: 33, stops: [[0, 'rgba(150,90,255,0.65)'], [1, 'rgba(150,90,255,0)']] })], { pulse: { period: 3.7, low: .3 } }),
    flat(44.5, [rect(-17, -20.5, 2.4, 41, GOLD), rect(-36, -1.1, 74, 2.2, GOLD), circle(-15.8, 0, 3, GOLD_LT)])]);

const reliquary = prop('reliquary', [shade(-15, -14, 36, 36, 4),
    { ...body(0, 34, [rect(-18, -18, 36, 36, INK)], INK), facade: face(36, 34, ['south', 'north', 'east', 'west'], [rect(-18, 0, 36, 34, '#17121e'), edge(-14, 5, 28, 24, 'rgba(201,164,106,0.55)'), poly([[0, 11], [4, 17], [0, 23], [-4, 17]], GOLD_DK)]) },
    flat(34, [rect(-18, -18, 36, 36, INK, { radius: 3, stroke: GOLD, line_width: 1.2 }), rect(-13, -13, 26, 26, '#2a1440')]),
    flat(44, [circle(0, 0, 10, { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: 10, stops: [[0, '$relic'], [1, 'rgba(120,60,200,0)']] }, { alpha: .6 }), poly(gem(5.6, 1), '$relic', { emits: LIT }), poly([[0, -5.6], [3.4, 0], [0, 0]], '#ffffff', { alpha: .5 })], { pulse: { period: 3.14, low: .6 } }),
    flat(60, [rect(-14, -14, 28, 28, 'rgba(180,150,255,0.13)', { radius: 2, stroke: 'rgba(220,200,255,0.65)', line_width: 1 }), poly([[-11, -11], [-3, -11], [-11, 3]], 'rgba(255,255,255,0.14)'), ...[[-14, -14], [14, -14], [-14, 14], [14, 14]].map(([x, y]) => circle(x, y, 1.4, GOLD))])], { look: { layer: 1, values: { relic: VIOLET_LT } } });

const bowlCandles = [[-13, -4], [12, -6], [2, 10]];
const offering = prop('offering_bowl', [shade(-11, -7, 26, 20, 9), wax(0, 7, bowlCandles, 2), flames(7.4, bowlCandles, .59),
    body(0, 8, [poly(oval(0, 0, 10, 7.5, 0, 16), '#16101a')], '#241828'),
    { ...flat(8, [poly(oval(0, 0, 10, 7.5, 0, 16), '#16101a', { stroke: '#4a2a4a', line_width: 1 }), poly(oval(0, 0, 7.5, 5.2, 0, 14), '#2a1626'), ...Array.from({ length: 8 }, (_, i) => circle(Math.cos(i * 2.4) * (i % 3 + 1) * 1.9, Math.sin(i * 2.4) * (i % 3 + .6) * 1.4, 1.6, i % 2 ? GOLD : GOLD_LT, { stroke: GOLD_DK, line_width: .3 }))]), shown_when: '!searched' },
    { ...flat(8, [poly(oval(0, 0, 10, 7.5, 0, 16), '#16101a', { stroke: '#4a2a4a', line_width: 1 }), poly(oval(0, 0, 7.5, 5.2, 0, 14), '#120a12'), circle(0, 0, 2, 'rgba(176,112,255,0.6)', { emits: LIT })]), shown_when: 'searched' }],
    { tags: ['lost_property'], data: { loot: { label: 'Offering bowl', minimum: 60, maximum: 150, messages: ["THE DEAD DON'T SPEND IT", 'TITHES FOR THE HOUSE', 'SOMETHING STIRS…'] } } });

// ----- What classic borrowed from the apartment and 180 has no piece for yet, in the house's own stone and wood -----
const coffee_table = prop('table', [shade(-27, -10, 60, 28, 13), body(0, 18, [rect(-18, -8, 36, 16, INK, { radius: 6 })], INK), body(18, 3, [rect(-30, -14, 60, 28, MARBLE, { radius: 13 })], GOLD_DK),
    flat(21, [rect(-30, -14, 60, 28, MARBLE, { radius: 13, stroke: GOLD, line_width: 1.1 }), line([[-22, 4], [-10, -3], [-2, 5], [9, 1]], 'rgba(255,255,255,0.12)', .8), circle(14, -2, 4.4, INK, { stroke: GOLD, line_width: .8 }), circle(14, -2, 2.8, CRIMSON), rect(-19, -8, 15, 11, '#2c2248', { radius: 1 }), edge(-17.5, -6.5, 12, 8, GOLD)])]);
const planter = prop('planter', [shade(-27, -7, 60, 24, 4), body(0, 24, [rect(-30, -11, 60, 22, '#2a1a22', { radius: 3 })], '#20141a'),
    flat(24, [rect(-30, -11, 60, 22, '#2a1a22', { radius: 3, stroke: GOLD_DK, line_width: 1 }), rect(-27, -8, 54, 16, '#120c0e', { radius: 2 })]),
    ...[['#1c3228', 30, 6.5], ['#2f4f40', 36, 4.4]].map(([c, z, r], k) => flat(z, Array.from({ length: 9 }, (_, i) => { const x = -24 + i * 6, y = (i % 2 ? 3 : -3) * (k ? -1 : 1); return poly(oval(x, y, r, r * .55, i * 1.3 + k, 8), c); }))),
    flat(40, [-19, -7, 6, 18].flatMap((x, i) => [...[0, 1, 2, 3, 4].map(k => circle(x + Math.cos(k * 1.257) * 2.3, (i % 2 ? 2 : -2) + Math.sin(k * 1.257) * 2.3, 1.9, CRIMSON)), circle(x, i % 2 ? 2 : -2, 1.6, '#c03a54')]))]);
const dressing_table = prop('dressing_table', [shade(-29, -9, 64, 30, 4),
    { ...body(0, 34, [rect(-32, -14, 64, 28, WOOD_DK)], WOOD_DK), facade: face(64, 34, ['south'], [rect(-32, 0, 64, 34, WOOD_DK), ...[-21, 21].flatMap(x => [3, 14].flatMap(y => [rect(x - 9, y, 18, 9, WOOD), circle(x, y + 4.5, 1.1, GOLD)])), rect(-10, 5, 20, 29, '#0e080a')]) },
    body(34, 3, [rect(-32, -15, 64, 30, WOOD, { radius: 3 })], GOLD_DK),
    flat(37, [rect(-32, -15, 64, 30, WOOD, { radius: 3, stroke: GOLD_DK, line_width: 1 }), circle(-22, 3, 3, '#e8a0b4', { stroke: GOLD, line_width: .7 }), circle(-15, 0, 2.2, VIOLET_LT), rect(14, -1, 11, 7, WINE, { radius: 1, stroke: GOLD, line_width: .6 }), rect(-5, 4, 10, 2, BONE, { radius: 1 })]),
    body(37, 40, [rect(-17, -14, 34, 3, GOLD, { radius: 1 })], GOLD_DK), flat(77, [rect(-17, -14, 34, 3, GOLD_LT, { radius: 1 }), circle(0, -12.5, 2.2, GOLD)])]);
const glass = (x, y, w, h) => rect(x, y, w, h, 'rgba(200,220,255,0.35)');
const shower = prop('shower', [
    body(0, 4, [rect(-45, -50, 90, 100, '#c9c3cc', { radius: 2 })], BONE_DK),
    flat(4, [rect(-45, -50, 90, 100, '#c9c3cc', { radius: 2, stroke: GOLD_DK, line_width: 1 }), ...[-30, -10, 10, 30].map(y => line([[-44, y], [44, y]], 'rgba(90,80,100,0.25)', .8)), ...[-22, 0, 22].map(x => line([[x, -49], [x, 49]], 'rgba(90,80,100,0.25)', .8)), circle(8, 0, 4, '#8a8490', { stroke: GOLD, line_width: .8 }), circle(8, 0, 1.6, INK)]),
    flat(86, [glass(-45, -50, 2.4, 60), glass(-45, -50, 90, 2.4), glass(-45, 47.6, 90, 2.4), line([[-45, 10], [-45, 50]], 'rgba(201,164,106,0.35)', .9), line([[-44, -49], [-44, 10]], GOLD, .9), line([[-44, -49], [44, -49]], GOLD, .9), line([[-44, 49], [44, 49]], GOLD, .9)]),
    flat(92, [line([[45, 0], [16, 0]], GOLD_DK, 2.2), circle(10, 0, 9, GOLD, { stroke: GOLD_LT, line_width: .8 }), ...Array.from({ length: 8 }, (_, i) => circle(10 + Math.cos(i * pi / 4) * 5.4, Math.sin(i * pi / 4) * 5.4, .9, GOLD_DK))])]);

const templates = {
    candelabra, study_table: table(140, 60, study), feast_table: table(260, 70, feast), chair, pew: pew(170, 4), pew_short: pew(120, 3), organ, altar, crystal,
    bookcase: shelves(220, 5), bookcase_short: shelves(150, 11), plinth: plinth(38, 38), plinth_long: plinth(60, 40), hologram, piano, column, fountain, statue, bust, coffin,
    reliquary, reliquary_ember: { extends: 'house:reliquary', look: { values: { relic: '#ff8a6a' } } }, offering_bowl: offering,
    coffee_table, planter, dressing_table, shower
};

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/house.json');
const text = `{\n  "library_id": "house",\n  "description": "The House of Death's furniture: classic's black marble, oxblood, gold and violet glass at real heights. Written by tools/house-of-death.mjs.",\n  "templates": {\n${Object.entries(templates).map(([id, t]) => `    "${id}": ${JSON.stringify(tidy(t))}`).join(',\n')}\n  }\n}\n`;
JSON.parse(text); writeFileSync(FILE, text);
console.log(`house.json: ${Object.keys(templates).length} pieces, ${Math.round(text.length / 1024)} KB`);
