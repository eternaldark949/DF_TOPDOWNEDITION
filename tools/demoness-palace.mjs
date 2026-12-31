// THE DEMONESS PALACE'S FURNITURE: classic's own pieces (reference/classic/engine/palace-art.js, `dp_*`: obsidian and gold,
// crimson silk, ember light), built up in layers at real heights in its colours and sizes, and the lamps classic painted flat
// on the floor (its sconces, the carpet's ember lamps, the garden's lanterns, the crystal chamber's corner stones) stood up.
// Writes src/game/data/libraries/palace.json, a piece a line: node tools/demoness-palace.mjs.
// Where they stand, on classic's own places, is in src/game/data/maps/demoness_palace.json.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arc, body, circle, face, flat, line, oval, poly, prop, quad, random, rect, shade, tidy, turning } from './carving.mjs';

const pi = Math.PI, half = 1.5708;
const GOLD = '#d9a441', GOLD_LT = '#ffd36a', GOLD_DK = '#8a5e22', OBSIDIAN = '#332333', OBSIDIAN_LT = '#4c384c', OBSIDIAN_DK = '#1a0f1a';
const CRIMSON = '#b1092d', CRIMSON_LT = '#df143e', CRIMSON_DK = '#6a061c', RUBY = '#dc0e40', RUBY_LT = '#ff526c', RUBY_DK = '#8a0828', EMBER = '#ff6a2a', FLAME = '#ffe6a8';
const LIT = { strength: 0, reach: 1 };   // (shines through the dark; the map's own lamps light what is round it)
const round = (radius, more = {}) => ({ collision_shape: { shape_type: 'circle', radius }, bounds: undefined, ...more });
const box = (w, h, more = {}) => ({ collision_shape: { shape_type: 'box', dimensions: [w, h] }, bounds: undefined, ...more });
const edge = (x, y, w, h, color, more = {}) => rect(x, y, w, h, null, { stroke: color, line_width: 1, ...more });
const glow = (x, y, r, rgb, a) => circle(x, y, r, { type: 'radial', from: [x, y], inner_radius: 0, to: [x, y], outer_radius: r, stops: [[0, `rgba(${rgb},${a})`], [.45, `rgba(${rgb},${a * .4})`], [1, `rgba(${rgb},0)`]] });
const ALL = ['south', 'north', 'east', 'west'];
const mirrored = points => [...points, ...points.map(([x, y]) => [-x, y]).reverse()];

// A cut stone: a diamond in three flat tones, lit from the left as classic cut its own
const facets = (w, h, k = 1, x = 0, y = 0, lit = { emits: LIT }) => [poly([[x, y - h * k], [x + w * k, y], [x, y + h * k], [x - w * k, y]], RUBY, lit), poly([[x, y - h * k], [x, y + h * k], [x - w * k, y]], RUBY_LT, lit), poly([[x, y], [x + w * k, y], [x, y + h * k]], RUBY_DK)];
const gem = (z, tall, w, h, x = 0, y = 0, n = 6) => Array.from({ length: n }, (_, i) => { const t = (i + .5) / n, k = t < .4 ? .3 + .7 * t / .4 : 1 - .82 * (t - .4) / .6; return { ...body(z + tall * i / n, tall / n, facets(w, h, k, x, y, i >= n - 2 || n > 6 ? { emits: LIT } : {}), t < .4 ? RUBY_DK : RUBY), solid: false }; });

// Fire over a bowl: a halo and its red tongues, and a gold heart that breathes apart from them. Two layers, no more: what glows is
// drawn anew each frame, and the palace burns sixteen of these.
const tongue = (r, k, i) => poly(Array.from({ length: 18 }, (_, j) => { const a = j * pi / 9, q = r * k * (.86 + .14 * Math.sin(a * 3 + i * 1.9) + .1 * Math.sin(a * 5 + i)); return [Math.cos(a) * q, Math.sin(a) * q]; }), [EMBER, '#ffa04a', FLAME][i], { emits: LIT });
const fire = (z, r, period = .47) => [flat(z, [glow(0, 0, r * 2.1, '255,110,45', .55), tongue(r, 1, 0)], { pulse: { period: period * 1.7, low: .78 } }), flat(z + 6, [tongue(r, .66, 1), tongue(r, .34, 2)], { pulse: { period, low: .72 } })];

// ----- The Throne Hall -----
// Her throne: an upholstered seat between two arms, a tall crimson back, obsidian ribs sweeping up round a ruby
const rib = s => [[s * 7, -18], ...quad([s * 7, -18], [s * 33, -20], [s * 34, -31], 5), ...quad([s * 34, -31], [s * 24, -25], [s * 5, -24], 5)];
const BACK = mirrored([[0, -26], [25, -26], [27, -20]]);
const throne = prop('throne', [shade(-33, -22, 74, 54, 10),
    body(0, 9, [rect(-38, -28, 76, 58, OBSIDIAN)], OBSIDIAN_DK), flat(9, [rect(-38, -28, 76, 58, OBSIDIAN), edge(-36.5, -26.5, 73, 55, GOLD, { line_width: 1.4 })]),
    { ...body(9, 14, [rect(-28, -20, 56, 44, CRIMSON_DK)], CRIMSON_DK), facade: face(56, 14, ['south'], [rect(-28, 0, 56, 14, OBSIDIAN_DK), rect(-28, 0, 56, 1.6, GOLD), ...[-18, -6, 6, 18].map(x => poly([[x, 3.5], [x + 3, 7.5], [x, 11.5], [x - 3, 7.5]], CRIMSON_LT))]) },
    flat(23, [rect(-28, -20, 56, 44, CRIMSON, { radius: 5, stroke: GOLD, line_width: 1 }), rect(-22, -14, 44, 32, CRIMSON_LT, { radius: 6 }), rect(-18, -11, 36, 11, 'rgba(255,190,190,0.16)', { radius: 5 }), ...[[-11, 7], [0, 10], [11, 7]].map(([x, y]) => circle(x, y, 1.2, CRIMSON_DK))]),
    body(9, 29, [-1, 1].map(s => rect(s * 30 - 5, -16, 10, 38, OBSIDIAN_LT)), OBSIDIAN),
    flat(38, [-1, 1].flatMap(s => [rect(s * 30 - 5, -16, 10, 38, OBSIDIAN_LT, { stroke: GOLD, line_width: 1 }), circle(s * 30, 17, 3.2, GOLD), circle(s * 30, 17, 1.8, RUBY_LT, { emits: LIT })])),
    { ...body(23, 52, [rect(-27, -27, 54, 7, OBSIDIAN)], OBSIDIAN), facade: face(54, 52, ['south'], [rect(-27, 0, 54, 52, OBSIDIAN), rect(-22, 5, 44, 47, CRIMSON), rect(-17, 9, 34, 43, CRIMSON_LT), ...[[-9, 20], [9, 20], [0, 30], [-9, 40], [9, 40]].map(([x, y]) => circle(x, y, 1.4, GOLD)), edge(-22, 5, 44, 47, GOLD)]) },
    flat(75, [poly(BACK, OBSIDIAN, { stroke: GOLD, line_width: 1 })]),
    ...[[70, 1], [80, .94], [90, .86]].map(([z, k], i) => ({ ...body(z, 10, [-1, 1].map(s => poly(rib(s).map(([x, y]) => [x * k, y]), i === 2 ? OBSIDIAN_LT : OBSIDIAN)), i ? OBSIDIAN_LT : OBSIDIAN), solid: false })),
    flat(100, [-1, 1].map(s => poly(rib(s).map(([x, y]) => [x * .86, y]), OBSIDIAN_LT, { stroke: GOLD_LT, line_width: 1.1 }))),
    ...gem(80, 30, 8, 9, 0, -23), flat(96, [glow(0, -23, 20, '255,60,100', .4)], { pulse: { period: 7, low: .7 } })], box(76, 58));

// The blood pool: a gold-lipped basin, its water dark at the sides, rings running out across it
const basin = (w, h, r, z, steps) => [body(0, z, [rect(-w / 2 - 7, -h / 2 - 7, w + 14, h + 14, '#2a1018', { radius: r + 7 })], '#1c0a12'), flat(z, [rect(-w / 2 - 7, -h / 2 - 7, w + 14, h + 14, '#3a1822', { radius: r + 7, stroke: GOLD, line_width: 2 }), ...steps, edge(-w / 2 - 2.5, -h / 2 - 2.5, w + 5, h + 5, 'rgba(255,220,150,0.55)', { radius: r + 3 })])];
const ring = (z, rx, ry, k, n, color, period) => flat(z, [poly(oval(0, 0, rx, ry, 0, 28), null, { stroke: color, line_width: 1.2 })], { pulse: { period, low: 0, on: [k / n, (k + 1) / n] } });
const pool = prop('pool', [shade(-83, -58, 174, 124, 33), ...basin(160, 110, 26, 14, [
        rect(-80, -55, 160, 110, { type: 'radial', from: [-18, -12], inner_radius: 6, to: [0, 0], outer_radius: 99, stops: [[0, '#9a0a2e'], [.45, '#56041a'], [1, '#14020a']] }, { radius: 26 }), edge(-77.5, -52.5, 155, 105, 'rgba(0,0,0,0.5)', { radius: 24, line_width: 5 }),
        poly(oval(-26, -20, 26, 7, -.25, 18), 'rgba(255,150,150,0.13)'), poly(oval(34, 22, 17, 4, -.2, 14), 'rgba(255,150,150,0.08)')]),
    ...[[14, 9], [28, 18], [42, 27], [56, 36]].map(([a, b], k) => ring(14.3, a, b, k, 4, `rgba(255,150,150,${.42 - k * .08})`, 3.4))], box(174, 124));
const scatter = random(31), petals = turning('petals', .05, [flat(14.6, Array.from({ length: 11 }, (_, i) => { const a = i * 2.4, q = 10 + scatter() * 37; return poly(oval(Math.cos(a) * q, Math.sin(a) * q, 3.2, 1.7, scatter() * 6, 8), i % 3 ? '#e0143e' : '#ff5070'); }))]);

const pillar = prop('pillar', [shade(-16, -13, 42, 42, 21),
    body(0, 9, [rect(-20, -20, 40, 40, OBSIDIAN)], OBSIDIAN_DK), flat(9, [edge(-19, -19, 38, 38, GOLD_DK)]),
    body(9, 5, [circle(0, 0, 18, GOLD)], GOLD_DK),
    ...[[14, 40], [57, 45]].map(([z, t]) => body(z, t, [poly(arc(0, 0, 14.5, 14.5, 0, pi * 2, 12).slice(0, -1), '#2a0c16')], '#3a1220')),
    body(54, 3, [circle(0, 0, 15.6, CRIMSON)], CRIMSON), body(102, 6, [circle(0, 0, 16, GOLD)], GOLD_DK), body(108, 10, [circle(0, 0, 19, OBSIDIAN)], OBSIDIAN),
    flat(118, [circle(0, 0, 19, OBSIDIAN, { stroke: GOLD, line_width: 1.6 }), circle(0, 0, 12, '#5a2232', { stroke: 'rgba(255,200,100,0.5)', line_width: 1 }), ...Array.from({ length: 8 }, (_, i) => circle(Math.cos(i * pi / 4) * 15.5, Math.sin(i * pi / 4) * 15.5, 1.3, GOLD_LT))])], round(20));
const pillar_band = turning('band', .2, [flat(118.4, [line(arc(0, 0, 15.5, 15.5, 0, 4, 20), CRIMSON_LT, 1.7, { emits: LIT })])]);

// A bowl of embers on three splayed gold legs
const legs = k => [0, 1, 2].map(i => { const a = i * 2.094 + .5; return circle(Math.cos(a) * k, Math.sin(a) * k, 1.9, GOLD); });
const brazier = prop('brazier', [shade(-13, -11, 32, 32, 16), ...[[0, 15], [8, 12.5], [16, 10]].map(([z, k]) => ({ ...body(z, 8, legs(k), GOLD_DK), solid: false })),
    body(12, 2, [poly([0, 1, 2].map(i => { const a = i * 2.094 + .5; return [Math.cos(a) * 12, Math.sin(a) * 12]; }), GOLD_DK)], GOLD_DK),
    ...[[22, 7], [26, 10], [30, 13]].map(([z, r]) => body(z, 4, [circle(0, 0, r, '#5a2412')], r === 13 ? GOLD_DK : '#4a1c10')),
    flat(34, [circle(0, 0, 13, '#2a0a06', { stroke: GOLD, line_width: 2 }), circle(0, 0, 10, '#8a1a08'), ...Array.from({ length: 7 }, (_, i) => circle(Math.cos(i * .9) * (5 + i % 2 * 3), Math.sin(i * .9) * (5 + i % 2 * 3), 2.1, i % 2 ? '#d2480f' : '#3a0e06'))]),
    ...fire(35, 8)], round(15, { data: { kindles: true } }));   // (`kindles`: her torch refills by it, torch.mjs)

/** The tribute chest: black lacquer bound in gold, a crimson gem in its lock; open and bare once she has been through it. */
const LID = [rect(-15, -11, 30, 22, '#1e0a12', { stroke: GOLD, line_width: 1 }), rect(-9, -11, 2, 22, GOLD_DK), rect(7, -11, 2, 22, GOLD_DK)];
const tribute = prop('chest', [shade(-13, -8, 32, 24, 3), { ...body(0, 13, [rect(-15, -11, 30, 22, '#1e0a12')], '#1e0a12'), facade: face(30, 13, ALL, [rect(-15, 0, 30, 13, '#1e0a12'), rect(-9, 0, 2, 13, GOLD_DK), rect(7, 0, 2, 13, GOLD_DK), rect(-15, 0, 30, 1.2, GOLD), rect(-15, 11.8, 30, 1.2, GOLD_DK)]) },
    { ...body(13, 6, [rect(-15, -11, 30, 22, '#2a0e18')], '#2a0e18'), shown_when: '!searched' },
    { ...flat(19, [...LID, rect(-13, -9, 26, 1.4, 'rgba(255,220,150,0.3)'), circle(0, 0, 3.4, GOLD), circle(0, 0, 2.4, CRIMSON_LT, { emits: LIT }), ...[-10, -4, 2, 8].map(x => circle(x, 10.4, 1.7, GOLD_LT, { stroke: GOLD_DK, line_width: .4 }))]), shown_when: '!searched' },
    { ...flat(13, [rect(-15, -11, 30, 22, '#1e0a12', { stroke: GOLD, line_width: 1 }), rect(-12, -8, 24, 16, '#3a0614'), circle(0, 0, 1.4, 'rgba(255,90,110,0.6)')]), shown_when: 'searched' },
    { ...body(13, 14, [rect(-15, -13, 30, 2.6, '#2a0e18')], '#3a1220'), solid: false, shown_when: 'searched' }],
    { tags: ['lost_property'], data: { loot: { label: 'Tribute chest', minimum: 60, maximum: 150, messages: ["LILITU WON'T MISS IT. SHE WILL NOTICE", 'GOLD FOR THE QUEEN, NOW YOURS', 'THE HINGES SCREAM…'] } } });

// ----- The Blood Garden -----
const fountain = prop('fountain', [shade(-39, -36, 90, 90, 45), body(0, 20, [circle(0, 0, 45, '#68505d')], '#4a3642'),
    flat(20, [circle(0, 0, 45, '#68505d', { stroke: '#efc366', line_width: 2 }), circle(0, 0, 37, '#3a0a1c'), circle(0, 0, 37, { type: 'radial', from: [0, 0], inner_radius: 6, to: [0, 0], outer_radius: 37, stops: [[0, '#a01236'], [.55, '#5a0a24'], [1, '#22060f']] }), ...Array.from({ length: 12 }, (_, i) => circle(Math.cos(i * pi / 6) * 41, Math.sin(i * pi / 6) * 41, 1.5, '#efc366'))]),
    ...[16, 24, 32].map((r, k) => ring(20.3, r, r, k, 3, 'rgba(255,140,160,0.5)', 2)),
    body(20, 28, [poly(arc(0, 0, 7, 7, 0, pi * 2, 8).slice(0, -1), OBSIDIAN_LT)], OBSIDIAN), body(48, 5, [circle(0, 0, 15, '#7a5e6c')], '#5a4350'),
    flat(53, [circle(0, 0, 15, '#7a5e6c', { stroke: GOLD, line_width: 1.4 }), circle(0, 0, 11.5, '#a01236')]), body(53, 16, [circle(0, 0, 4, OBSIDIAN_LT)], OBSIDIAN), ...gem(69, 15, 5.5, 5.5),
    flat(54, [glow(0, 0, 30, '255,60,100', .3)], { pulse: { period: 3.1, low: .75 } })], round(45));
// Its six jets, turning: each arc falls from the spout to the basin in short lengths, so it leans as water in the air would
const jet = (a, from, to) => { const p = r => [Math.cos(a + r * .014) * r, Math.sin(a + r * .014) * r]; return line([p(from), p((from + to) / 2), p(to)], 'rgba(255,120,142,0.85)', 1.7, { line_cap: 'round' }); };
const jets = turning('jets', .4, [[58, 5, 11], [54, 10.4, 17], [48, 16.4, 22], [40, 21.4, 27], [31, 26.4, 31], [22, 30.4, 34]].map(([z, a, b]) => flat(z, Array.from({ length: 6 }, (_, i) => jet(i * pi / 3, a, b)))));

/** A raised bed of her roses, w by h: loam in a gold-lipped stone box, leaves, then blooms at three heights. Every fourth is a
 *  blood rose and shines, all on the top layer (a layer with light in it is drawn anew each frame); a few are gold. */
const roses = (w, h, seed) => {
    const r = random(seed), n = Math.max(6, Math.floor(w * h / 330)), cols = Math.max(2, Math.round(Math.sqrt(n * w / h))), rows = Math.ceil(n / cols), beds = [[], [], []], leaves = [[], []];
    for (let i = 0; i < n; i++) {
        const x = -w / 2 + 9 + (i % cols + .2 + r() * .6) * (w - 18) / cols, y = -h / 2 + 9 + ((i / cols | 0) + .2 + r() * .6) * (h - 18) / rows, size = 4.4 + r() * 2.2, a = r() * 6.28, blood = i % 4 === 0, gold = !blood && i % 5 === 2;
        const [out, mid, heart] = gold ? ['#ff9a1a', '#ffd25a', '#8a2a08'] : blood ? ['#e80c44', '#ff4468', '#ffd09a'] : ['#8e0826', '#d31440', '#680b25'], lobes = (q, turn) => Array.from({ length: 12 }, (_, j) => { const b = turn + j * pi / 6, k = q * (j % 2 ? .74 : 1); return [x + Math.cos(b) * k, y + Math.sin(b) * k]; });
        leaves[i % 2].push(poly(oval(x - 3, y + 2.5, size * 1.5, size * .65, a, 8), i % 3 ? '#2a7040' : '#2f6a4c'), poly(oval(x + 3, y + 3, size * 1.2, size * .55, a + 1.4, 8), '#1c4a2c'));
        beds[blood ? 2 : i % 2].push(...(blood ? [glow(x, y, 12, '255,30,75', .5)] : []), poly(lobes(size, a), out, blood ? { emits: LIT } : {}), poly(lobes(size * .62, a + .5), mid, blood ? { emits: LIT } : {}), circle(x, y, size * .24, heart));
    }
    return prop('roses', [shade(-w / 2 + 5, -h / 2 + 6, w, h, 12), body(0, 16, [rect(-w / 2, -h / 2, w, h, '#5a3a44', { radius: 8 })], '#3a2430'),
        flat(16, [rect(-w / 2, -h / 2, w, h, '#5a3a44', { radius: 8, stroke: GOLD, line_width: 1.4 }), rect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, '#170c10', { radius: 5 })]),
        ...leaves.map((steps, i) => flat(21 + i * 4, steps)), ...beds.map((steps, i) => flat(28 + i * 4, steps))], box(w, h, { data: { lights: [{ shape: 'point', position: [0, 0], radius: 105, color: '#efb1b6', intensity: .26, glow: 0, height: 40, shadows: 'none' }] } }));
};
const bench = w => prop('bench', [shade(-w / 2 + 3, -8, w, 24, 5), body(0, 17, [-1, 1].map(s => rect(s * (w / 2 - 9) - 5, -9, 10, 18, '#ad8c69')), '#7a6048'),
    body(17, 5, [rect(-w / 2, -12, w, 24, '#5a4751', { radius: 4 })], '#3f313a'), flat(22, [rect(-w / 2, -12, w, 24, '#5a4751', { radius: 4, stroke: '#ebba55', line_width: 1.3 })]),
    { ...body(22, 3, [rect(-w / 2 + 7, -8.5, w - 14, 17, '#a30a30', { radius: 3 })], CRIMSON_DK), solid: false }, flat(25, [rect(-w / 2 + 7, -8.5, w - 14, 17, '#a30a30', { radius: 3, stroke: '#db3856', line_width: 1 }), ...[-1, 0, 1].map(k => circle(k * w * .24, 0, 1.2, GOLD))])],
    box(w, 24, { data: { behaviour: 'sit', label: 'Sit', sit_spots: [-1, 1].map(s => ({ at: [s * w * .22, 0], face: half })) } }));
const lantern = prop('lantern', [shade(-5, -4, 14, 14, 4), body(0, 4, [rect(-7, -7, 14, 14, '#2a1014')], OBSIDIAN_DK), body(4, 14, [rect(-2, -2, 4, 4, GOLD_DK)], GOLD_DK), body(18, 2, [rect(-6.5, -6.5, 13, 13, '#2a1014')], GOLD_DK),
    { ...body(20, 11, [rect(-4.5, -4.5, 9, 9, '#ffb35a', { emits: LIT })], '#ffb35a'), cover: false }, body(31, 3, [rect(-6.5, -6.5, 13, 13, '#2a1014')], GOLD),
    flat(34, [rect(-6.5, -6.5, 13, 13, '#3a1a1e', { radius: 2, stroke: '#ffc957', line_width: 1.2 }), circle(0, 0, 2.6, '#ffb35a', { emits: LIT })]), flat(34.4, [glow(0, 0, 22, '255,150,70', .4)], { pulse: { period: 1.3, low: .82 } })], round(7));

// ----- The Crystal Chamber -----
const altar = prop('altar', [shade(-46, -27, 102, 67, 12), body(0, 8, [rect(-50, -32, 100, 65, OBSIDIAN)], OBSIDIAN_DK), flat(8, [edge(-48.5, -30.5, 97, 62, GOLD_DK, { line_width: 1.4 })]),
    { ...body(8, 24, [rect(-43, -26, 86, 52, '#543349')], '#543349'), facade: face(86, 24, ['south', 'north'], [rect(-43, 0, 86, 24, '#432839'), rect(-43, 0, 86, 1.6, '#c2a080'), ...[-28, 0, 28].flatMap(x => [edge(x - 11, 5, 22, 15, 'rgba(225,179,147,0.5)'), poly([[x, 7], [x + 4, 12.5], [x, 18], [x - 4, 12.5]], CRIMSON_LT)])]) },
    body(32, 4, [rect(-47, -29, 94, 58, '#6a4660', { radius: 5 })], '#c2a080'),
    flat(36, [rect(-47, -29, 94, 58, '#6a4660', { radius: 5, stroke: '#c2a080', line_width: 1.4 }), edge(-40, -23, 80, 46, 'rgba(225,179,147,0.45)', { radius: 6 }), circle(0, 0, 17, '#2a1424', { stroke: GOLD, line_width: 1.2 }), circle(0, 0, 11, 'rgba(255,60,100,0.25)')]),
    body(36, 9, [-1, 1].map(s => circle(s * 32, 5, 7, '#3d293d')), '#d3b28b'), flat(45, [-1, 1].flatMap(s => [circle(s * 32, 5, 7, '#3d293d', { stroke: '#d3b28b', line_width: 1 }), circle(s * 32, 5, 3.6, EMBER, { emits: LIT }), glow(s * 32, 5, 18, '255,180,110', .5)]), { pulse: { period: .7, low: .8 } }),
    flat(52, [-1, 1].map(s => line([[s * 30, 2], ...quad([s * 30, 2], [s * 19, -13], [s * 15, 0], 5), ...quad([s * 15, 0], [s * 8, 8], [0, 0], 5)], 'rgba(232,30,77,0.75)', 1.1)))], box(100, 65));
const crystal = turning('crystal', .35, [flat(48, [glow(0, 0, 40, '255,40,80', .4)], { pulse: { period: 5.7, low: .75 } }), ...gem(52, 46, 13, 15, 0, 0, 12)]);

/** Three shards of dusk crystal on a round plinth, the tallest in the middle. */
const shard = (x, y, k, tall, [lt, mid, dk]) => [1, .82, .5, .2].map((q, i) => ({ ...body(16 + tall * i / 4, tall / 4, [[[0, -11], [6, 0], [0, 9]], [[0, -11], [-5, 0], [0, 9]]].map((p, s) => poly(p.map(([u, v]) => [x + u * k * q, y + v * k * q]), s ? lt : dk)), mid), solid: i < 2 }));
const statue = prop('statue', [shade(-12, -11, 30, 30, 15), body(0, 12, [circle(0, 0, 15, '#493540')], '#35252e'), body(12, 4, [circle(0, 0, 13.5, '#5a4350')], '#b39172'), flat(16, [circle(0, 0, 13.5, '#5a4350', { stroke: '#b39172', line_width: 1.2 })]),
    ...shard(-5.5, 3, .65, 34, ['#8d7689', '#5a4558', '#4a3648']), ...shard(5.5, 5, .55, 26, ['#765a7a', '#442c47', '#33203a']), ...shard(0, -3, 1, 62, ['#c0a2b8', '#7d6478', '#665064'])], round(15));
const corner_stone = prop('corner_stone', [shade(-6, -5, 18, 18, 4), { ...body(0, 24, [rect(-8, -8, 16, 16, '#71545f')], '#71545f'), facade: face(16, 24, ALL, [rect(-8, 0, 16, 24, '#5c434d'), edge(-5, 4, 10, 16, 'rgba(255,205,106,0.5)')]) },
    flat(24, [rect(-8, -8, 16, 16, '#71545f', { radius: 2, stroke: '#ffcd6a', line_width: 1 }), poly([[0, -4], [4, 0], [0, 4], [-4, 0]], CRIMSON_LT)])], box(16, 16));

// ----- The Bath of Embers -----
const coal = random(17), coals = Array.from({ length: 54 }, () => [-110 + coal() * 220, -65 + coal() * 130, 1.6 + coal() * 2.4]);
const embers = prop('ember_bed', [shade(-120, -72, 248, 158, 24), ...basin(240, 150, 20, 14, [
        rect(-120, -75, 240, 150, { type: 'radial', from: [0, 0], inner_radius: 10, to: [0, 0], outer_radius: 128, stops: [[0, '#e0661e'], [.45, '#96300c'], [1, '#2e0804']] }, { radius: 20, emits: LIT }),
        ...Array.from({ length: 44 }, () => { const x = -106 + coal() * 212, y = -62 + coal() * 124, s = 5 + coal() * 6, a = coal() * 3; return poly(Array.from({ length: 6 }, (_, j) => { const q = s * (.7 + coal() * .4); return [x + Math.cos(a + j * 1.047) * q, y + Math.sin(a + j * 1.047) * q * .8]; }), coal() > .4 ? 'rgba(52,12,6,0.85)' : 'rgba(110,28,10,0.8)'); })]),
    ...[2.1, 1.5, 1.1].map((period, k) => flat(14.4 + k * .2, coals.filter((_, i) => i % 3 === k).map(([x, y, r]) => circle(x, y, r, ['#ff8a3a', '#ffb45a', FLAME][k], { emits: LIT })), { pulse: { period, low: .3 } }))], box(254, 164));

// ----- The Dressing Room -----
const mirror = prop('mirror', [shade(-37, -4, 80, 16, 3), body(0, 4, [-1, 1].map(s => rect(s * 32 - 5, -8, 10, 16, GOLD_DK)), GOLD_DK),
    { ...body(4, 92, [rect(-40, -3, 80, 6, GOLD)], GOLD), facade: face(80, 92, ['south'], [rect(-40, 0, 80, 92, '#e3a64a'), rect(-35, 5, 70, 82, '#8c86a4'), poly([[-35, 5], [12, 5], [-35, 62]], '#b2accb'), poly([[20, 5], [29, 5], [-35, 82], [-35, 72]], 'rgba(255,255,255,0.35)'), edge(-35, 5, 70, 82, GOLD_DK)]) },
    flat(96, [rect(-40, -3, 80, 6, '#e3a64a', { radius: 1 }), circle(0, 0, 3.6, GOLD_LT), circle(0, 0, 2, CRIMSON_LT), circle(-37, 0, 2.2, GOLD_LT), circle(37, 0, 2.2, GOLD_LT)])], box(80, 16));
const vanity = prop('vanity', [shade(-42, -16, 90, 40, 5), { ...body(0, 35, [rect(-44, -19, 88, 38, '#2a0c16')], '#2a0c16'), facade: face(88, 35, ['south'], [rect(-44, 0, 88, 35, '#2a0c16'), rect(-14, 6, 28, 29, '#0e0408'), ...[-29, 29].flatMap(x => [3, 13.5, 24].flatMap(y => [rect(x - 12, y, 24, 9, '#4a1828'), circle(x, y + 4.5, 1.3, GOLD)]))]) },
    body(35, 3, [rect(-45, -20, 90, 40, '#4a1828', { radius: 4 })], GOLD_DK), flat(38, [rect(-45, -20, 90, 40, '#4a1828', { radius: 4, stroke: GOLD, line_width: 1.2 }), rect(-16, -2, 32, 15, '#7a1a34', { radius: 2 })]),
    ...[[-26, 2, 5, 11, '#ff8aa8'], [-15, -6, 4, 8, '#e3a64a'], [19, -4, 3, 13, '#d02048'], [28, 5, 4, 6, '#c9b0c8']].flatMap(([x, y, r, t, c]) => [{ ...body(38, t, [circle(x, y, r, c)], c), solid: false }, flat(38 + t, [circle(x, y, r, c), circle(x, y, r * .5, GOLD_LT)])])], box(90, 40));
const wardrobe = prop('wardrobe', [shade(-56, -11, 120, 30, 4), { ...body(0, 104, [rect(-60, -15, 120, 30, '#1a0710')], '#1a0710'), facade: face(120, 104, ['south'], [rect(-60, 0, 120, 104, '#240c17'), ...[-1, 1].flatMap(s => [rect(s * 29 - 26, 7, 52, 88, '#34121f'), edge(s * 29 - 21, 13, 42, 48, GOLD_DK), edge(s * 29 - 21, 67, 42, 22, GOLD_DK), poly([[s * 29, 25], [s * 29 + 8, 37], [s * 29, 49], [s * 29 - 8, 37]], CRIMSON), circle(s * 5.5, 58, 1.9, GOLD_LT)]), rect(-1, 5, 2, 92, GOLD_DK), rect(-60, 0, 120, 3, GOLD)]) },
    flat(104, [rect(-60, -15, 120, 30, '#1a0710', { radius: 2, stroke: GOLD, line_width: 1.2 }), rect(-1, -12, 2, 24, GOLD_DK), edge(-55, -10.5, 110, 21, 'rgba(255,190,58,0.35)')])], box(120, 30));

// ----- The Kennels -----
const RUST = '#6a3a1a', RUST_LT = '#a05a34', nine = Array.from({ length: 9 }, (_, i) => -38 + i * 9.5), sides = [-28, -14, 0, 14, 28];
const cage = prop('cage', [shade(-37, -26, 80, 60, 4), body(0, 4, [rect(-40, -30, 80, 60, '#1c0c0a')], '#140806'), flat(4, [rect(-40, -30, 80, 60, '#1c0c0a'), ...[[-20, -8, 12], [6, 9, -9], [22, -12, 10]].map(([x, y, s]) => line([[x, y], [x + s, y + 3], [x + s * 1.7, y - 1]], 'rgba(190,157,109,0.4)', 1.1)), circle(24, 14, 5.5, '#3a2018', { stroke: RUST, line_width: 1.2 })]),
    { ...body(4, 56, [...nine.flatMap(x => [rect(x - 1, -29, 2, 2, RUST), rect(x - 1, 27, 2, 2, RUST)]), ...sides.slice(1, -1).flatMap(y => [rect(-39, y - 1, 2, 2, RUST), rect(37, y - 1, 2, 2, RUST)])], RUST), cover: false },
    { ...body(60, 3, [rect(-40, -30, 80, 3, RUST_LT), rect(-40, 27, 80, 3, RUST_LT), rect(-40, -27, 3, 54, RUST_LT), rect(37, -27, 3, 54, RUST_LT)], '#8a4a2a'), cover: false },
    flat(63, [edge(-39, -29, 78, 58, RUST_LT, { line_width: 2 }), ...nine.slice(1, -1).map(x => line([[x, -28], [x, 28]], '#8a4a2a', 1.6)), line([[-38, 0], [38, 0]], RUST_LT, 2)])], box(80, 60, { data: { lights: [{ shape: 'point', position: [0, 0], radius: 80, color: '#ff6a38', intensity: .4, glow: 0, height: 80, shadows: 'none' }] } }));

// ----- What classic painted on the floor -----
// A gold bracket on the wall holding a bowl of embers: the wall runs along y at x = -8 with the room towards +x
const sconce = { kind: 'decoration', look: { layer: 10, values: {} }, components: [{ name: 'sconce', layers: [
    { ...body(62, 20, [rect(-8, -5, 2, 10, GOLD)], GOLD_DK) }, { ...body(68, 3, [rect(-7, -1.5, 8, 3, GOLD)], GOLD_DK) }, { ...body(71, 3, [circle(0, 0, 4.5, '#3a1a10')], '#3a1a10') }, { ...body(74, 5, [circle(0, 0, 7, '#5a2412')], GOLD_DK) },
    flat(79, [circle(0, 0, 7, '#2a0a06', { stroke: '#ffc957', line_width: 1.5 }), circle(0, 0, 5, '#b0300a')]), ...fire(79.5, 4.4, .53)].map((l, layer) => ({ layer, cover: false, ...l, solid: false })) }] };
const ember_lamp = { kind: 'decoration', look: { layer: 1, values: {} }, components: [{ name: 'lamp', layers: [body(0, 3, [circle(0, 0, 5.5, '#2a0a08')], GOLD_DK), flat(3, [circle(0, 0, 5.5, '#2a0a08', { stroke: '#ffcd5c', line_width: 1.2 }), glow(0, 0, 15, '255,120,60', .35), circle(0, 0, 3, '#ff7a3a', { emits: LIT }), circle(-.8, -.8, 1.1, FLAME)])].map((l, layer) => ({ layer, cover: false, ...l, solid: false })) }] };

const templates = { throne, pool, petals, pillar, pillar_band, brazier, tribute, fountain, jets,
    roses: roses(240, 65, 7), roses_west: roses(80, 40, 19), roses_east: roses(54, 65, 23), roses_long: roses(104, 64, 41), roses_short: roses(64, 40, 53), bench: bench(90), bench_short: bench(80), lantern,
    altar, crystal, statue, corner_stone, embers, mirror, vanity, wardrobe, cage, sconce, ember_lamp };
const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/palace.json');
const text = `{\n  "library_id": "palace",\n  "description": "The Demoness Palace's furniture: classic's obsidian, gold, crimson and embers at real heights. Written by tools/demoness-palace.mjs.",\n  "templates": {\n${Object.entries(templates).map(([id, t]) => `    "${id}": ${JSON.stringify(tidy(t))}`).join(',\n')}\n  }\n}\n`;
JSON.parse(text); writeFileSync(FILE, text);
console.log(`palace.json: ${Object.keys(templates).length} pieces, ${Math.round(text.length / 1024)} KB`);
