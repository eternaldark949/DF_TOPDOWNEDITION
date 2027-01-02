// APARTMENT 949'S FURNITURE: what classic's suite in the Silver Queen had and 180 had no piece for yet (its artist is
// `drawApartmentDecorProp`, reference/classic/entities/props-decor.js), built up in layers at real heights in its wine,
// blush, cream, walnut and brass. Writes src/game/data/libraries/apartment.json, a piece a line: node tools/silver-queen-flat.mjs.
// Where they stand is in src/game/data/maps/apt_949.json. Each is drawn with its front to the south (+y), as every piece is.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arc, body, circle, face, flat, line, oval, poly, prop, random, rect, shade, tidy } from './carving.mjs';

const pi = Math.PI, half = pi / 2;
const WOOD = '#5a3a26', WOOD_DK = '#412819', WOOD_LO = '#2a1a10', WOOD_HI = '#7c5636', BRASS = '#c9a46a', BRASS_HI = '#f0d79a', BRASS_LO = '#8a6a3a';
const WINE = '#7a2e3c', WINE_DK = '#5a2230', WINE_LO = '#3f1722', BLUSH = '#d6a0a5', BLUSH_HI = '#e8c0c1', BLUSH_DK = '#a87078', CREAM = '#efe6dc', CREAM_DK = '#c9baa8';
const LEAF = '#2f5a3e', LEAF_HI = '#4a8a5e', STONE = '#e9e6e3', STONE_DK = '#b9b2ae', INK = '#1b1718', PLUM = '#3a2a6e', PLUM_DK = '#2d1d59', PLUM_HI = '#5442a0', SILVER = '#cfc8e2';
const ROSE = '#ecbcc6', PETAL = '#f6e4ea', SEAM = 'rgba(0,0,0,0.22)', SHEEN = 'rgba(255,240,226,0.16)';
const still = { emits: { strength: 0, reach: 1 } };   // (it glows at night and lights nothing: the map's own light there does)

/** Where it can be sat on, each facing the way it is drawn (`face`), or any way (null). */
const sits = (spots, facing = half) => ({ data: { behaviour: 'sit', label: 'Sit', sit_spots: spots.map(([x, y, a = facing]) => ({ at: [x, y], ...(a === null ? {} : { face: a }) })) } });
const round = (radius, more = {}) => ({ collision_shape: { shape_type: 'circle', radius }, bounds: undefined, ...more });
/** What she can move has a square foot, round or not: her hands take a piece by a side. */
const square = (size, more = {}) => ({ collision_shape: { shape_type: 'box', dimensions: [size, size] }, bounds: undefined, ...more });
/** Light from the upper left over a top: a rectangle's shading. */
const lit = (x, y, w, h, radius) => rect(x, y, w, h, { type: 'linear', from: [x, y], to: [x + w, y + h], stops: [[0, 'rgba(255,244,230,0.18)'], [.5, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.26)']] }, { radius });
/** A walnut top: its boards' grain and a brass line round it. */
const walnut = (x, y, w, h, radius = 2, trim = BRASS) => [rect(x, y, w, h, WOOD, { radius }), ...Array.from({ length: Math.max(1, Math.round(h / 6) - 1) }, (_, i, a) => { const v = y + (i + 1) * h / Math.max(2, Math.round(h / 6)); return line([[x + 3, v], [x + w * .45, v + .7], [x + w - 3, v - .3]], 'rgba(20,10,4,0.28)', .6); }), lit(x, y, w, h, radius), rect(x, y, w, h, null, { radius, stroke: trim, line_width: .9 })];
const legs = (x, y, z, fill = BRASS_LO, r = 1.6) => body(0, z, [[-x, -y], [x, -y], [-x, y], [x, y]].map(([u, v]) => rect(u - r, v - r, r * 2, r * 2, fill)), fill);
const pad = (x, y, w, h, c, dk, radius = 5) => [rect(x, y, w, h, c, { radius, stroke: dk, line_width: .9 }), lit(x + 1, y + 1, w - 2, h - 2, radius - 1), line([[x + radius, y + 2.4], [x + w - radius, y + 2.4]], SHEEN, 1.3)];
const pull = (x, y) => rect(x - 3, y, 6, 1.6, BRASS_HI);
const posy = (x, y, r = 2.2) => [circle(x, y, r * 1.5, LEAF), ...[0, 1, 2, 3, 4].map(i => circle(x + Math.cos(i * 1.257) * r * 1.2, y + Math.sin(i * 1.257) * r * 1.2, r, i % 2 ? ROSE : PETAL)), circle(x, y, r * .5, BRASS)];
const glass = (x, y) => [circle(x, y, 2.6, 'rgba(236,226,240,0.35)', { stroke: 'rgba(255,255,255,0.7)', line_width: .6 }), circle(x, y, 1.5, WINE)];
/** A small pleated lamp on a top at `z`: its base, and the shade lit from inside. */
const lamp = (x, y, z) => [{ ...body(z, 10, [circle(x, y, 1.6, BRASS)], BRASS_LO), solid: false }, { ...body(z + 10, 11, [circle(x, y, 8, '#f3e3d4')], '#e6cdb0'), solid: false },
    flat(z + 21, [circle(x, y, 8, '#f3e3d4', { stroke: BRASS, line_width: .8, ...still }), circle(x, y, 5.4, '#fff0d8', still), circle(x, y, 1.6, BRASS)])];
const flame = (x, y, w, h, fill, more) => poly([[x - w / 2, y], [x - w * .42, y - h * .34], [x - w * .1, y - h * .62], [x + w * .06, y - h], [x + w * .2, y - h * .58], [x + w * .46, y - h * .3], [x + w / 2, y]], fill, more);
const wax = (x, y, z) => [{ ...body(z, 7, [circle(x, y, 1.6, CREAM)], CREAM_DK), solid: false }, flat(z + 7, [circle(x, y, 1.6, CREAM), circle(x, y, 1, '#ffe2a0', still)])];

// ----- The lounge -----
const armchair = prop('armchair', [shade(-18, -15, 41, 40, 11), legs(15, 14, 7),
    body(7, 9, [rect(-20, -20, 40, 39, BLUSH_DK, { radius: 9 })], BLUSH_DK),
    { ...body(16, 5, [rect(-13, -11, 26, 30, BLUSH_HI, { radius: 6 })], BLUSH) }, flat(21, pad(-13, -11, 26, 30, BLUSH_HI, BLUSH_DK, 6)),
    body(16, 14, [-1, 1].map(s => rect(s * 16.5 - 3.5, -14, 7, 32, BLUSH, { radius: 3.5 })), BLUSH_DK), flat(30, [-1, 1].flatMap(s => [rect(s * 16.5 - 3.5, -14, 7, 32, BLUSH, { radius: 3.5 }), line([[s * 16.5 - 1.4, -10], [s * 16.5 - 1.4, 14]], SHEEN, 1.4)])),
    body(16, 27, [rect(-20, -20, 40, 10, BLUSH, { radius: 5 })], BLUSH_DK), flat(43, [...pad(-20, -20, 40, 10, BLUSH, BLUSH_DK, 5), ...[-9, 0, 9].map(x => circle(x, -14.6, .9, BLUSH_DK))])], sits([[0, 3]]));

const coffee_table = prop('coffee_table', [shade(-29, -10, 64, 30, 15), body(0, 17, [rect(-20, -7, 40, 14, WOOD_DK, { radius: 7 })], WOOD_LO), body(17, 3, [rect(-32, -15, 64, 30, WOOD, { radius: 15 })], WOOD_HI),
    flat(20, [...walnut(-32, -15, 64, 30, 15), rect(-23, -8, 16, 12, WINE, { radius: 1 }), rect(-21, -6.5, 16, 12, CREAM, { radius: 1, stroke: CREAM_DK, line_width: .6 }), line([[-18, -3], [-9, -3]], BLUSH_DK, 1), line([[-18, 0], [-12, 0]], CREAM_DK, .8), ...glass(3, 6)]),
    { ...body(20, 6, [circle(17, -1, 3, SILVER)], '#8f88a8'), solid: false }, flat(26, posy(17, -1, 2.8))]);

const side_table = prop('side_table', [shade(-12, -11, 30, 30, 4), legs(11.5, 11.5, 24, WOOD_LO, 1.8), { ...body(7, 2, [rect(-12, -12, 24, 24, WOOD_DK)], WOOD_LO), solid: false },
    body(21, 4, [rect(-15, -15, 30, 30, WOOD, { radius: 3 })], WOOD_DK), flat(25, [...walnut(-15, -15, 30, 30, 3), rect(3, 5, 9, 6, WINE, { radius: 1 }), rect(3.8, 5.8, 7.4, 1, BRASS)]), ...lamp(-3, -3, 25)]);

const SPINES = [WINE, CREAM, BLUSH_DK, LEAF, BRASS, '#8c6d5e', '#9a3a4a', PLUM];
const bookshelf = (() => {
    const w = 180, r = random(949), spine = () => SPINES[r() * 8 | 0], H = 92, row = (y, tall) => { const out = []; for (let x = -w / 2 + 4; x < w / 2 - 6;) { if (r() < .07) { out.push(poly(oval(x + 6, y + tall - 5, 4, 5, 0, 10), r() < .5 ? BRASS : LEAF_HI)); x += 13; continue; } const t = Math.min(3 + (r() * 4 | 0), w / 2 - 4 - x), h = tall - 2 - (r() * 6 | 0); out.push(rect(x, y + tall - h, t, h, spine())); if (t > 4) out.push(rect(x, y + tall - h + 3, t, 1, 'rgba(240,215,154,0.6)')); x += t + .5; } return out; };
    const tops = []; for (let x = -w / 2 + 4; x < w / 2 - 34;) { if (r() < .08) { x += 9; continue; } const t = 4 + (r() * 4 | 0), d = r() * 3 | 0; tops.push(rect(x, -7 + d, t, 14 - d, spine()), rect(x + .9, -6 + d, t - 1.8, 11 - d, 'rgba(240,228,214,0.35)')); x += t + .6; }
    return prop('bookshelf', [shade(-w / 2 + 3, -7, w, 24, 3),
        { ...body(0, H, [rect(-w / 2, -11, w, 22, WOOD_LO)], WOOD_LO), facade: face(w, H, ['south'], [rect(-w / 2, 0, w, H, WOOD), ...[4, 26, 48, 70].flatMap(y => [rect(-w / 2 + 3, y, w - 6, 18, '#170d08'), ...row(y, 18), rect(-w / 2 + 2, y + 18, w - 4, 1.4, WOOD_HI)])]) },
        flat(H, [rect(-w / 2, -11, w, 22, WOOD_DK, { radius: 2, stroke: BRASS, line_width: .9 }), ...tops]),
        { ...body(H, 7, [circle(76, 0, 5.4, CREAM)], CREAM_DK), solid: false }, flat(H + 9, Array.from({ length: 7 }, (_, i) => { const a = i * .9; return poly(oval(76 + Math.cos(a) * 5.4, Math.sin(a) * 5.4, 5.6, 2.6, a, 8), i % 2 ? LEAF : LEAF_HI); }))]);
})();

// The hi-fi: a speaker at each end, the turntable in the middle, and what she plays standing in the bays
const media_console = prop('media_console', [shade(-67, -8, 140, 28, 3), legs(64, 8, 5),
    { ...body(5, 26, [rect(-70, -12, 140, 24, WOOD_DK)], WOOD_DK), facade: face(140, 26, ['south'], [rect(-70, 0, 140, 26, WOOD), ...[-1, 1].map(s => rect(s * 52 - 14, 3, 28, 20, WOOD_LO)), rect(-34, 3, 68, 20, '#170d08'), ...Array.from({ length: 21 }, (_, i) => rect(-32 + i * 3.1, 5 + (i * 7 % 3), 2.4, 18 - (i * 7 % 3), SPINES[(i * 5) % 8])), ...[-1, 1].flatMap(s => Array.from({ length: 5 }, (_, i) => line([[s * 52 - 12, 5.5 + i * 3.8], [s * 52 + 12, 5.5 + i * 3.8]], WOOD_HI, .8)))]) },
    flat(31, walnut(-70, -12, 140, 24)),
    ...[-54, 54].flatMap(x => [body(31, 26, [rect(x - 13, -10, 26, 19, '#241a1c')], '#241a1c')].map(l => ({ ...l, facade: face(26, 26, ['south'], [rect(-13, 0, 26, 26, '#1c1416'), circle(0, 16, 7.4, '#0c090a', { stroke: BRASS, line_width: .9 }), circle(0, 16, 2.6, '#3a2c30'), circle(0, 5, 2.8, '#0c090a', { stroke: BRASS, line_width: .7 })]) }))),
    flat(57, [-54, 54].map(x => rect(x - 13, -10, 26, 19, '#2e2226', { radius: 1.5, stroke: '#4a383c', line_width: .8 }))),
    { ...body(31, 4, [rect(-17, -10, 34, 20, INK, { radius: 2 })], '#0e0b0c'), solid: false },
    flat(35, [rect(-17, -10, 34, 20, '#2a2224', { radius: 2, stroke: BRASS, line_width: .8 }), circle(-4, 0, 8.8, '#0c0a0c'), circle(-4, 0, 6.6, null, { stroke: 'rgba(255,255,255,0.12)', line_width: .6 }), circle(-4, 0, 4.8, null, { stroke: 'rgba(255,255,255,0.12)', line_width: .6 }), poly([[-4, 0], ...arc(-4, 0, 8.4, 8.4, 3.6, 4.2, 4)], 'rgba(255,255,255,0.16)'), circle(-4, 0, 2.8, WINE), circle(-4, 0, .7, CREAM), line([[11, -7], [10, 1], [3.4, 4]], BRASS_HI, 1.2), circle(11, -7, 1.7, BRASS), circle(12, 7, 1.1, '#ff9a6a', still)])]);

// The linear glass fireplace: open to both sides, a row of low flames between two panes in a dark stone slab
const JETS = [-24, -14.4, -4.8, 4.8, 14.4, 24], row = (odd, period) => flat(18, JETS.filter((_, i) => i % 2 === odd).flatMap(x => [flame(x, 4, 10, 13, 'rgba(255,118,36,0.8)', still), flame(x + .5, 4, 5.6, 8.6, '#ffc060', still)]), { pulse: { period, low: .5 } });
const glass_fireplace = prop('glass_fireplace', [shade(-33, -12, 74, 36, 4),
    body(0, 12, [rect(-36, -16, 72, 32, '#3a2f32', { radius: 3 })], '#2b2224'),
    flat(12, [rect(-36, -16, 72, 32, '#3a2f32', { radius: 3, stroke: 'rgba(239,230,220,0.45)', line_width: 1 }), lit(-36, -16, 72, 32, 3), line([[-30, 12], [-14, 9], [-2, 13]], 'rgba(239,230,220,0.16)', .8), line([[12, -13], [24, -10], [33, -13]], 'rgba(239,230,220,0.16)', .8), rect(-31, -8, 62, 16, '#120a0a', { radius: 2, stroke: BRASS, line_width: 1 }),
        ...Array.from({ length: 15 }, (_, i) => circle(-28 + i * 4, (i * 5 % 7) - 3, 2.1, i % 3 ? '#4a2a22' : '#ff8a3a', i % 3 ? {} : still))]),
    row(0, 1.1), row(1, .83),
    { ...body(12, 16, [rect(-32, -9, 64, 1.2, 'rgba(210,235,245,0.5)'), rect(-32, 7.8, 64, 1.2, 'rgba(210,235,245,0.5)')], 'rgba(200,225,240,0.14)'), solid: false }, flat(28, [rect(-32, -9, 64, 1.2, 'rgba(230,245,250,0.75)'), rect(-32, 7.8, 64, 1.2, 'rgba(230,245,250,0.75)')])], { blocks_light: false });

const leaves = (r, n, reach, wide, from, colours) => Array.from({ length: n }, (_, k) => { const a = from + k * pi * 2 / n + (r() - .5) * .3, l = reach * (.82 + r() * .28), c = Math.cos(a), s = Math.sin(a);
    return [poly(oval(c * l * .55, s * l * .55, l * .5, wide, a, 10), colours[k % 2]), line([[c * l * .1, s * l * .1], [c * l * .96, s * l * .96]], 'rgba(200,232,190,0.28)', .8)]; }).flat();
const plant = (pot, reach, tall, seed) => { const r = random(seed); return prop('plant', [shade(-reach * .7 + 3, -reach * .7 + 5, reach * 1.4, reach * 1.4, reach * .7),
    body(0, tall, [circle(0, 0, pot, CREAM)], CREAM_DK), flat(tall, [circle(0, 0, pot, CREAM, { stroke: BRASS, line_width: 1.1 }), circle(0, 0, pot - 2.2, '#2e1f18')]),
    { ...body(tall, 9, [circle(0, 0, pot * .55, LEAF)], '#23442f'), solid: false }, flat(tall + 5, leaves(r, 9, reach, reach * .2, 0, [LEAF, '#386a48'])), flat(tall + 11, leaves(r, 6, reach * .68, reach * .17, .3, [LEAF_HI, '#3f7a52']))], square(pot * 2, { blocks_light: false })); };

// The round table laid for six: blush chairs tucked in, a posy on the marble, two candles
const places = Array.from({ length: 6 }, (_, i) => i * pi / 3 + pi / 6), turn = (points, a, d) => points.map(([x, y]) => [Math.cos(a) * d + x * Math.cos(a) - y * Math.sin(a), Math.sin(a) * d + x * Math.sin(a) + y * Math.cos(a)]);
const seat = [[-8, -8.5], [6, -9], [8, -7], [8, 7], [6, 9], [-8, 8.5]], back = [[5, -9], [9, -7.6], [10, 0], [9, 7.6], [5, 9], [6.4, 0]], OUT = 43;
const dining_set = prop('dining_set', [shade(-46, -44, 100, 100, 50),
    body(0, 19, places.flatMap(a => [[-6, -6], [-6, 6], [6, -6], [6, 6]].map(p => { const [q] = turn([p], a, OUT); return circle(...q, 1.4, BRASS_LO); })), BRASS_LO),
    body(19, 4, places.map(a => poly(turn(seat, a, OUT), BLUSH)), BLUSH_DK), flat(23, places.flatMap(a => [poly(turn(seat, a, OUT), BLUSH_HI, { stroke: BLUSH_DK, line_width: 1 })])),
    body(23, 20, places.map(a => poly(turn(back, a, OUT), WINE)), WINE_DK), flat(43, places.map(a => poly(turn(back, a, OUT), WINE, { stroke: WINE_LO, line_width: .7 }))),
    body(0, 34, [circle(0, 0, 9, WOOD_DK)], WOOD_LO), body(34, 3, [circle(0, 0, 34, WOOD)], WOOD_DK),
    flat(37, [circle(0, 0, 34, WOOD, { stroke: BRASS, line_width: 1.4 }), circle(0, 0, 28.5, WOOD_HI, { alpha: .55 }), ...[9, 15, 21, 27].map(r => circle(0, 0, r, null, { stroke: 'rgba(20,10,4,0.22)', line_width: .6 })), circle(0, 0, 34, { type: 'linear', from: [-24, -24], to: [24, 24], stops: [[0, 'rgba(255,244,230,0.16)'], [.5, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.24)']] }),
        ...places.flatMap(a => { const [[x, y]] = turn([[0, 0]], a, 25); return [circle(x, y, 5, '#f4f0ea', { stroke: BRASS, line_width: .6 }), circle(x, y, 3, '#ffffff', { alpha: .7 })]; }), circle(0, 0, 9, STONE, { stroke: BRASS, line_width: 1 })]),
    ...wax(14, -7, 37), ...wax(-14, 7, 37), { ...body(37, 5, [circle(0, 0, 3.2, SILVER)], '#8f88a8'), solid: false }, flat(42, posy(0, 0, 2.9))],
    square(96, sits(places.map(a => { const [[x, y]] = turn([[1, 0]], a, OUT); return [x, y, Math.atan2(-y, -x)]; }))));

const tufts = (n, x0, dx, y, c) => Array.from({ length: n }, (_, i) => circle(x0 + i * dx, y, 1, c));
const bench = (w, d, z, c, hi, dk, n, more = [], facing = half) => prop('bench', [shade(-w / 2 + 3, -d / 2 + 4, w, d, 5), legs(w / 2 - 4, d / 2 - 3, z - 7), body(z - 7, 7, [rect(-w / 2, -d / 2, w, d, c, { radius: 5 })], dk), flat(z, [...pad(-w / 2, -d / 2, w, d, hi, dk), ...tufts(n - 1, -w / 2 + w / n, w / n, 0, dk), ...more])], sits(w > 60 ? [[-22, 1], [22, 1]] : [[0, 1]], facing));

// ----- The bar -----
const bar_stool = prop('bar_stool', [shade(-7, -5, 18, 18, 9), body(0, 1.5, [circle(0, 0, 7.5, BRASS)], BRASS_LO), body(1.5, 29, [circle(0, 0, 1.8, BRASS)], BRASS_LO), { ...flat(11, [circle(0, 0, 6, null, { stroke: BRASS, line_width: 1.3 })]) },
    body(30, 5, [circle(0, 0, 9, WINE)], WINE_DK), flat(35, [circle(0, 0, 9, WINE, { stroke: BRASS, line_width: 1.6 }), circle(0, 0, 9, { type: 'radial', from: [-3, -3], inner_radius: 0, to: [-3, -3], outer_radius: 11, stops: [[0, 'rgba(255,225,215,0.3)'], [1, 'rgba(0,0,0,0.25)']] }), circle(0, 0, 1, WINE_LO)])], square(17, { ...sits([[0, 0]], null), blocks_light: false }));

// ----- The bedroom -----
const chaise = prop('chaise', [shade(-17, -45, 40, 98, 9), legs(16, 45, 8, SILVER),
    body(8, 8, [rect(-20, -49, 40, 98, PLUM_DK, { radius: 9 })], PLUM_DK), body(16, 5, [rect(-18.5, -47, 37, 94.5, PLUM, { radius: 8 })], PLUM_DK),
    flat(21, [rect(-18.5, -47, 37, 94.5, PLUM, { radius: 8, stroke: PLUM_HI, line_width: 1 }), lit(-18.5, -47, 37, 94.5, 8), ...[-8, 6, 20, 34].flatMap(y => [line([[-15, y], [15, y]], 'rgba(207,200,226,0.22)', 1), ...tufts(3, -9, 9, y, PLUM_DK)]), rect(-12, 24, 26, 17, '#e9dcc8', { radius: 3 }), ...[0, 1, 2].map(i => line([[-10, 28 + i * 4], [12, 28 + i * 4]], 'rgba(150,120,100,0.4)', .8)), rect(-7, 2, 14, 9, '#f4f0ea', { radius: .8 }), rect(-.5, 2, 1, 9, WINE), ...[-5, 2].flatMap(x => [4, 6, 8].map(y => line([[x, y], [x + 3.4, y]], 'rgba(60,40,50,0.45)', .5)))]),
    { ...body(21, 6, [rect(-14, -29, 28, 9, SILVER, { radius: 4.5 })], '#9f98b8'), solid: false }, flat(27, pad(-14, -29, 28, 9, SILVER, '#9f98b8', 4.5)),
    body(16, 24, [rect(-20, -49, 40, 14, PLUM, { radius: 7 })], PLUM_DK), flat(40, [...pad(-20, -49, 40, 14, PLUM, PLUM_HI, 7), ...tufts(3, -10, 10, -42, PLUM_DK)])], sits([[0, 6]]));

const wardrobe = prop('wardrobe', [shade(-52, -14, 110, 38, 3),
    { ...body(0, 106, [rect(-55, -18, 110, 36, WOOD_DK)], WOOD_DK), facade: face(110, 106, ['south'], [rect(-55, 0, 110, 106, WOOD), rect(-55, 100, 110, 6, WOOD_LO), ...[-41.2, -13.8, 13.8, 41.2].flatMap((x, i) => [rect(x - 12.6, 5, 25.2, 92, WOOD_DK), rect(x - 9.6, 9, 19.2, 50, WOOD_HI, { alpha: .5 }), rect(x - 9.6, 64, 19.2, 29, WOOD_HI, { alpha: .5 }), rect(x + (i % 2 ? -10.4 : 9), 46, 1.5, 15, BRASS_HI)]), rect(-55, 0, 110, 1.6, BRASS)]) },
    body(106, 4, [rect(-57, -19, 114, 39, WOOD, { radius: 2 })], WOOD_LO), flat(110, walnut(-57, -19, 114, 39)),
    { ...body(110, 11, [rect(-40, -9, 34, 20, WINE_DK, { radius: 3 })], WINE_LO), solid: false }, { ...body(110, 9, [circle(24, 1, 10, BLUSH)], BLUSH_DK), solid: false },
    flat(121, [rect(-40, -9, 34, 20, WINE_DK, { radius: 3, stroke: WINE_LO, line_width: .8 }), rect(-34, -9, 2.4, 20, BRASS), rect(-14, -9, 2.4, 20, BRASS)]), flat(119, [circle(24, 1, 10, BLUSH, { stroke: BLUSH_DK, line_width: .8 }), rect(22.8, -9, 2.4, 20, PETAL), rect(14, -.2, 20, 2.4, PETAL), circle(24, 1, 2.8, PETAL)])], { blocks_light: false });

const vanity = prop('vanity', [shade(-29, -10, 64, 28, 3), legs(29, 11, 28, WOOD_LO, 1.8),
    { ...body(24, 12, [rect(-32, -14, 64, 28, WOOD_DK)], WOOD_DK), facade: face(64, 12, ['south'], [rect(-32, 0, 64, 12, WOOD), ...[-21, 0, 21].flatMap(x => [rect(x - 9.4, 1.8, 18.8, 8.6, WOOD_HI, { alpha: .5 }), pull(x, 5.4)])]) },
    flat(36, [...walnut(-32, -14, 64, 28, 3), circle(-23, 5, 3, ROSE, { stroke: BRASS, line_width: .7 }), circle(-16, 8, 2.1, BRASS_HI), circle(-20, -3, 2.3, PLUM_HI, { stroke: SILVER, line_width: .6 }), rect(12, 2, 14, 8, PETAL, { radius: 2, stroke: BRASS, line_width: .6 }), line([[15, 6], [23, 6]], BLUSH_DK, 1), rect(-6, 7, 12, 2, WINE, { radius: 1 })]),
    // (the round mirror stands up: brass round the glass, on its face; from above, its rim)
    { ...body(36, 36, [rect(-17, -13, 34, 2.6, BRASS)], 'rgba(0,0,0,0)'), solid: false, facade: face(34, 36, ['south'], [circle(0, 18, 17, BRASS), circle(0, 18, 15, '#cfcbdc'), poly([...arc(0, 18, 13, 13, 2.2, 4.2, 8), ...arc(3, 18, 11, 11, 4, 2.4, 8)], 'rgba(255,255,255,0.6)')]) },
    flat(72, [rect(-9, -13, 18, 2.6, BRASS_HI, { radius: 1.3 })])]);
const vanity_stool = prop('vanity_stool', [shade(-8, -6, 20, 20, 10), body(0, 16, [[-6, -6], [6, -6], [-6, 6], [6, 6]].map(([x, y]) => circle(x, y, 1.3, BRASS)), BRASS_LO), body(16, 6, [circle(0, 0, 10, BLUSH)], BLUSH_DK), flat(22, [circle(0, 0, 10, BLUSH_HI, { stroke: BLUSH_DK, line_width: 1 }), circle(-2.4, -2.4, 5, SHEEN), circle(0, 0, 1, BLUSH_DK)])], square(18, { ...sits([[0, 0]], null), blocks_light: false }));

// ----- The bathroom -----
const petals = Array.from({ length: 11 }, (_, i) => poly(oval(-30 + ((i * 37) % 60), -11 + ((i * 23) % 23), 2.7, 1.7, i, 8), i % 3 ? BLUSH_HI : BLUSH));
const ripple = (k, period) => flat(24.2, [poly(oval(0, 0, 44 - k * 9, 18 - k * 4, 0, 28), null, { stroke: 'rgba(255,255,255,0.5)', line_width: .9 })], { pulse: { period, low: .15 } });
const bathtub = prop('bathtub', [shade(-60, -27, 130, 66, 33), body(0, 6, [poly(oval(0, 0, 50, 22, 0, 26), BRASS)], BRASS_LO), body(6, 22, [poly(oval(0, 0, 62, 30, 0, 32), '#f3efe9')], '#d3ccc8'),
    flat(24, [poly(oval(0, 0, 64, 32, 0, 36), '#c6d8de'), poly(oval(3, 3, 52, 21, 0, 30), '#dcebef'), ...petals]), ripple(0, 3.4), ripple(1, 2.7),
    flat(29, [poly(oval(0, 0, 60.5, 28.5, 0, 40), null, { stroke: '#f7f4f0', line_width: 7 }), poly(oval(0, 0, 64, 32, 0, 40), null, { stroke: '#cfc8c4', line_width: .9 }), poly(oval(0, 0, 57, 25, 0, 40), null, { stroke: 'rgba(90,100,110,0.35)', line_width: 1 }), line(arc(0, 0, 60, 28, pi * 1.05, pi * 1.5, 14), '#ffffff', 1.6)]),
    { ...body(29, 9, [rect(50, -2, 13, 4, BRASS, { radius: 2 }), circle(60, -9, 2.6, BRASS), circle(60, 9, 2.6, BRASS)], BRASS_LO), solid: false }, flat(38, [rect(50, -2, 13, 4, BRASS_HI, { radius: 2 }), circle(60, -9, 2.6, BRASS_HI), circle(60, 9, 2.6, BRASS_HI)])], { blocks_light: false });

const bath_vanity = prop('bath_vanity', [shade(-72, -13, 150, 34, 3),
    { ...body(0, 38, [rect(-74, -16, 148, 31, WOOD_DK)], WOOD_DK), facade: face(148, 38, ['south'], [rect(-74, 0, 148, 38, WOOD), ...[-55.5, -18.5, 18.5, 55.5].flatMap(x => [rect(x - 16.6, 3, 33.2, 14, WOOD_HI, { alpha: .45 }), rect(x - 16.6, 19.5, 33.2, 14, WOOD_HI, { alpha: .45 }), pull(x, 9), pull(x, 25.5)])]) },
    body(38, 4, [rect(-75, -17, 150, 34, STONE, { radius: 2 })], STONE_DK),
    flat(42, [rect(-75, -17, 150, 34, STONE, { radius: 2, stroke: BRASS, line_width: .9 }), line([[-70, 8], [-52, 12], [-40, 7]], 'rgba(120,110,130,0.3)', .8), line([[-14, -12], [2, -6], [13, -11]], 'rgba(120,110,130,0.3)', .8), line([[44, 13], [58, 8], [70, 12]], 'rgba(120,110,130,0.3)', .8),
        ...[-33, 33].flatMap(x => [poly(oval(x, 1, 20, 10.5, 0, 26), '#aeb0b8'), poly(oval(x + 1, 2, 18, 9, 0, 24), '#dfe2e6'), circle(x, 2, 1.8, BRASS_LO)]), circle(-3, 3, 3.4, ROSE, { stroke: BRASS, line_width: .6 }), circle(5, 5, 2.4, BRASS_HI), rect(-68, -8, 9, 14, BLUSH_HI, { radius: 1.5, stroke: BLUSH_DK, line_width: .6 })]),
    { ...body(42, 9, [-33, 33].map(x => rect(x - 1.4, -14, 2.8, 9, BRASS)), BRASS_LO), solid: false }, flat(51, [-33, 33].map(x => rect(x - 1.6, -14.4, 3.2, 10, BRASS_HI, { radius: 1.5 }))),
    { ...body(52, 40, [rect(-70, -17, 140, 2, BRASS)], '#b9b6c8'), solid: false, facade: face(140, 40, ['south'], [rect(-70, 0, 140, 40, BRASS), rect(-68.6, 1.4, 137.2, 37.2, '#c9c6d8'), poly([[-50, 2], [-34, 2], [-54, 38], [-68, 38]], 'rgba(255,255,255,0.35)'), poly([[20, 2], [28, 2], [10, 38], [2, 38]], 'rgba(255,255,255,0.25)')]) },
    flat(92, [rect(-70, -17, 140, 2, BRASS_HI)])], { blocks_light: false });

const towel_rail = prop('towel_rail', [shade(-42, -2, 90, 12, 2), body(0, 62, [-1, 1].map(s => rect(s * 43.5 - 1.5, -6, 3, 10, WOOD)), WOOD_LO), { ...body(26, 34, [rect(-37, -1, 27, 5, BLUSH_HI), rect(3, -1, 27, 5, CREAM)], BLUSH_DK), solid: false, sides: CREAM_DK },
    flat(60, [rect(-45, .2, 90, 2.2, BRASS), ...[[-37, BLUSH_HI, BLUSH_DK], [3, CREAM, CREAM_DK]].flatMap(([x, c, dk]) => [rect(x, -2.4, 27, 7.4, c, { radius: 2, stroke: dk, line_width: .7 }), line([[x + 3, 2.4], [x + 24, 2.4]], dk, 1)]), ...[-1, 1].map(s => rect(s * 43.5 - 1.8, -6, 3.6, 10, WOOD_HI, { radius: 1 }))])], { blocks_light: false });

// ----- The veranda -----
const lounger = prop('lounger', [shade(-10, -28, 26, 64, 4), legs(10.5, 29, 10, WOOD_LO), body(10, 3, [rect(-13, -32, 26, 64, WOOD, { radius: 3 })], WOOD_DK), body(13, 4, [rect(-11.5, -30, 23, 60.5, CREAM, { radius: 4 })], CREAM_DK),
    flat(17, [...pad(-11.5, -30, 23, 60.5, CREAM, CREAM_DK, 4), ...[-10, 6].map(y => line([[-10, y], [10, y]], CREAM_DK, 1)), rect(-12, 12, 24, 13, BLUSH, { radius: 3 }), line([[-11, 15], [11, 15]], BLUSH_HI, 1.2), line([[-11, 22], [11, 22]], BLUSH_DK, .9)]),
    { ...body(17, 5, [rect(-9.5, -28, 19, 11, '#fbf6f0', { radius: 4 })], CREAM_DK), solid: false }, flat(22, pad(-9.5, -28, 19, 11, '#fbf6f0', CREAM_DK, 4))], sits([[0, 0]]));

const bistro_set = prop('bistro_set', [shade(-31, -10, 68, 30, 12),
    body(0, 21, [-1, 1].flatMap(s => [[-5, -5], [5, -5], [-5, 5], [5, 5]].map(([x, y]) => circle(s * 25 + x, y, 1.2, INK))), INK), body(21, 2, [-1, 1].map(s => circle(s * 25, 0, 9, INK)), INK),
    flat(23, [-1, 1].flatMap(s => [circle(s * 25, 0, 9, '#2c2426', { stroke: BRASS, line_width: 1.2 }), circle(s * 25, 0, 6.4, BLUSH), circle(s * 25 - 1.6, -1.6, 3, SHEEN)])), { ...body(23, 19, [-1, 1].map(s => poly([...arc(s * 25, 0, 9.4, 9.4, s > 0 ? -1 : pi - 1, s > 0 ? 1 : pi + 1, 8), ...arc(s * 25, 0, 7.8, 7.8, s > 0 ? 1 : pi + 1, s > 0 ? -1 : pi - 1, 8)], BRASS)), BRASS_LO) },
    body(0, 34, [circle(0, 0, 2.4, INK)], INK), body(34, 2.5, [circle(0, 0, 14, STONE)], BRASS), flat(36.5, [circle(0, 0, 14, STONE, { stroke: BRASS, line_width: 1.4 }), line([[-9, 4], [-2, 7], [6, 3]], 'rgba(120,110,130,0.35)', .8), ...glass(-6, -2), ...glass(7, 4)]), { ...body(36.5, 4, [circle(2, -5, 2, SILVER)], '#8f88a8'), solid: false }, flat(40.5, posy(2, -5, 2))],
    sits([[-25, 0, 0], [25, 0, pi]]));

const telescope = prop('telescope', [shade(-8, -8, 22, 26, 10), body(0, 38, [[0, 10], [-9, -6], [9, -6]].map(([x, y]) => poly([[x - 1.3, y - 1.3], [x + 1.3, y - 1.3], [x * .3 + 1.2, y * .3 + 1.2], [x * .3 - 1.2, y * .3 + 1.2]], WOOD_HI)), WOOD_DK),
    body(38, 4, [circle(0, 0, 3.4, BRASS)], BRASS_LO), { ...body(42, 6, [rect(-3.4, -21, 6.8, 31, BRASS, { radius: 2 })], BRASS_LO), solid: false },
    flat(48, [rect(-3.4, -21, 6.8, 31, BRASS, { radius: 2, stroke: BRASS_LO, line_width: .7 }), rect(-4.6, -24, 9.2, 7, BRASS_HI, { radius: 1.5, stroke: BRASS_LO, line_width: .7 }), rect(-2.2, 9, 4.4, 5, INK, { radius: 1 }), line([[-1.4, -15], [-1.4, 7]], 'rgba(255,250,230,0.6)', 1.1), rect(-3.8, -4, 7.6, 1.8, WINE)])], square(18, { blocks_light: false }));

const planter = prop('planter', [shade(-27, -7, 60, 24, 4), { ...body(0, 20, [rect(-30, -11, 60, 22, '#a3958a', { radius: 3 })], '#84776d'), facade: { bays: { width: 60 }, bands: [{ from: 0, to: 3, fill: '#6a5e56' }, { from: 17, to: 18.4, fill: BRASS }] } },
    flat(20, [rect(-30, -11, 60, 22, '#b0a298', { radius: 3, stroke: '#7d7067', line_width: 1 }), rect(-27, -8, 54, 16, '#2e1f18', { radius: 2 })]),
    ...[['#2f5a3e', 26, 7.4], ['#4a8a5e', 32, 5]].map(([c, z, r], k) => flat(z, Array.from({ length: 9 }, (_, i) => poly(oval(-24 + i * 6, (i % 2 ? 4 : -3) * (k ? -1 : 1), r, r * .52, i * 1.3 + k, 9), c)))),
    flat(36, [-18, -5, 8, 20].flatMap((x, i) => posy(x, i % 2 ? 3 : -3, 1.8)))], { blocks_light: false });

// The festoon along the railing: eight swags of nine bulbs between brass stems that rise from the rail, each bulb shimmering
const festoon = (() => {
    const swag = 170, swags = 8, w = swag * swags, z = 66, sag = u => 15 * Math.sin(u * pi), at = Array.from({ length: swags * 8 + 1 }, (_, i) => [-w / 2 + i * swag / 8, sag(i % 8 / 8)]);
    const wire = Array.from({ length: swags * 10 + 1 }, (_, i) => [-w / 2 + i * swag / 10, sag(i % 10 / 10)]), stems = Array.from({ length: swags + 1 }, (_, i) => -w / 2 + i * swag);
    const bulbs = (k, period) => flat(z - 2, at.filter((_, i) => i % 2 === k).flatMap(([x, y]) => [circle(x, y, 9, 'rgba(255,196,130,0.16)', still), circle(x, y, 5, 'rgba(255,214,160,0.34)', still), circle(x, y, 2.7, '#fff0d7', still)]), { pulse: { period, low: .65 } });
    return { kind: 'decoration', physics_type: 'static', collision_group: 0, collision_mask: 0, query_mask: 0, look: { layer: 11, values: {} }, components: [{ name: 'festoon', layers: [
        body(55, z - 55, stems.map(x => rect(x - .9, -.9, 1.8, 1.8, BRASS)), BRASS_LO), flat(z, [line(wire, '#1c120c', 1.3), ...stems.map(x => circle(x, 0, 1.7, BRASS_HI))]), bulbs(0, 4.8), bulbs(1, 3.9)].map((l, layer) => ({ layer, cover: false, ...l, solid: false })) }] };
})();

const coals = Array.from({ length: 13 }, (_, i) => { const d = 13 * Math.sqrt((i + .5) / 13), a = i * 2.4; return circle(Math.cos(a) * d, Math.sin(a) * d, 2.5, i % 2 ? '#ff7a2a' : '#5a2a16', i % 2 ? still : {}); });
const licks = (places, period) => flat(24, places.flatMap(([x, y, k]) => [flame(x, y, 10 * k, 15 * k, 'rgba(255,112,30,0.82)', still), flame(x + .5, y, 5.6 * k, 9.5 * k, '#ffb84e', still)]), { pulse: { period, low: .45 } });
const fire_bowl = prop('fire_bowl', [shade(-20, -18, 50, 50, 25), body(0, 20, [circle(0, 0, 24, '#cdbfae')], '#a3937f'),
    flat(20, [circle(0, 0, 24, '#cdbfae', { stroke: '#a99a88', line_width: 1.2 }), ...Array.from({ length: 10 }, (_, i) => { const a = i * pi / 5; return line([[Math.cos(a) * 18.6, Math.sin(a) * 18.6], [Math.cos(a) * 23.4, Math.sin(a) * 23.4]], 'rgba(80,60,44,0.35)', .8); }), circle(0, 0, 18, '#1a0f0a', { stroke: BRASS, line_width: 1.6 }), ...coals]),
    licks([[-7, 4, 1], [6, 7, .9], [1, -3, .8]], 1.2), licks([[0, 6, 1.15], [-4, -3, .75], [8, -1, .85]], .87)], round(24, { blocks_light: false }));

const templates = { armchair, coffee_table, side_table, bookshelf, media_console, glass_fireplace,
    plant: plant(9, 19, 17, 5), plant_tall: plant(11, 23, 20, 12), plant_small: plant(7.5, 15, 13, 8), dining_set,
    piano_bench: bench(40, 18, 24, WINE, WINE, WINE_LO, 4, [], null)   /* (she comes to it from behind, and goes on facing the keys) */, bed_bench: bench(86, 18, 23, BLUSH, BLUSH_HI, BLUSH_DK, 6, [rect(13, -8, 22, 16, '#e9dcc8', { radius: 3 }), ...[-4, 0, 4].map(y => line([[15, y], [33, y]], 'rgba(150,120,100,0.4)', .8))]),
    bar_stool, chaise, wardrobe, vanity, vanity_stool, bathtub, bath_vanity, towel_rail, lounger, bistro_set, telescope, planter, festoon, fire_bowl };

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/apartment.json');
const text = `{\n  "library_id": "apartment",\n  "description": "Apartment 949's furniture: classic's wine, blush, cream, walnut and brass at real heights. Written by tools/silver-queen-flat.mjs.",\n  "templates": {\n${Object.entries(templates).map(([id, t]) => `    "${id}": ${JSON.stringify(tidy(t))}`).join(',\n')}\n  }\n}\n`;
JSON.parse(text); writeFileSync(FILE, text);
console.log(`apartment.json: ${Object.keys(templates).length} pieces, ${Math.round(text.length / 1024)} KB`);
