// THE DOUBLE NIGHTS' LOBBY FURNITURE: classic's own pieces (reference/classic/entities/props-decor.js, `dn_*`: the rift
// fountain, the reception desk, the wingbacks, the cocktail tables, the floating seats, the lost luggage, the chandelier, the portals, the departures board, the lifts' dials, the motto), built up in
// layers at real heights. Writes its templates into src/game/data/libraries/hotel.json, one a line, and leaves the rest of
// that file alone: node tools/double-nights-lobby.mjs. Where they stand is in src/game/data/maps/hotel_lobby.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arc, circle, line, oval, poly, rect } from './carving.mjs';

// (a pulse's window is a share of its period: at two places the board's would be off by a quarter of a second)
const fine = ({ on, ...rest }) => ({ ...rest, ...(on ? { on: on.map(x => Math.round(x * 1e6) / 1e6) } : {}) });
const tidy = v => typeof v === 'number' ? Math.round(v * 100) / 100 : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, k === 'pulse' ? fine(x) : tidy(x)])) : v;
const INK = '#0e0c10', MARBLE = '#1b181e', MARBLE_LT = '#2e2934', GOLD = '#e8c27a', GOLD_DK = '#a8823e', GOLD_LT = '#fff1c2', SILVER = '#dfe6ff', SILVER_DK = '#8a90a8';
const VELVET = '#6a0c1c', VELVET_DK = '#4a0814', VELVET_LT = '#8a1024', CRIMSON = '#b8203a', CREAM = '#f3e6c8', VIOLET = '#be8cff', pi = Math.PI;

const prop = (name, layers, more = {}) => ({ kind: 'prop', physics_type: 'static', bounds: 'box', look: { layer: 1, values: {} }, ...more, components: [{ name, layers: layers.map((l, layer) => ({ layer: layer - 1, cover: false, ...l })) }] });
const shade = (x, y, w, h, radius) => ({ height: 0, thickness: .1, solid: false, cover: undefined, steps: [rect(x, y, w, h, 'rgba(0,0,0,0.42)', { radius, blur: 4 })] });
const body = (height, thickness, steps, sides) => ({ height, thickness, steps, sides });
const flat = (height, steps, more = {}) => ({ height, thickness: 0, solid: false, steps, ...more });   // (details lie in a layer with no walls)
const flute = (x, y) => [circle(x, y, 3, 'rgba(255,240,200,0.9)', { stroke: GOLD, line_width: .8 }), circle(x - .8, y - .8, .9, '#ffffff')];
const buttons = (xs, y) => xs.map(x => circle(x, y, 1.2, GOLD));
// The hotel's mark: two crescents, back to back and overlapping
const crescent = (x, y, r, s) => poly([...arc(x, y, r, r, pi / 2, pi * 1.5, 14), ...arc(x + r * .34, y, r * .72, r * .86, pi * 1.5, pi / 2, 14)].map(([u, v]) => [x + (u - x) * s, v]), GOLD);
const moons = (x, y, r) => [crescent(x - r * .3, y, r, 1), crescent(x + r * .3, y, r, -1), circle(x, y, r * .1, GOLD_LT)];

// The desk's plan: a bow toward the guests, `y` its near or far edge
const W = 115, bow = (y, inset = 0) => Array.from({ length: 21 }, (_, i) => { const u = i / 10 - 1; return [u * (W - inset), y + 20 * (1 - u * u)]; });
const band = (from, to, inset, fill, more) => poly([...bow(from, inset), ...bow(to, inset).reverse()], fill, more);
const veins = [-86, -44, -8, 34, 72].map(x => { const y = -18 + 20 * (1 - (x / W) ** 2); return line([[x, y], [x + 11, y + 9], [x + 7, y + 17], [x + 19, y + 24]], 'rgba(223,230,255,0.22)', .9); });
const shell = (w, h, r) => rect(-w / 2, -h / 2, w, h, '#2a0a14', { radius: r });
// What hangs in the air: its shadow far under it, and a gold breath of light on the marble between
const hover = (w, h) => [shade(-w * .42 + 3, -h * .36 + 6, w * .84, h * .84, h * .4),
    flat(.2, [1.12, 1, .88].map((k, i) => poly(oval(0, 2, w * .5 * k, h * .5 * k, 0, 20), 'rgba(232,194,122,0.17)', i === 1 ? { emits: { strength: .25, reach: 46, color: GOLD } } : {})), { pulse: { period: 3.9, low: .55 } })];

const swirl = (from, reach, color, width) => line(Array.from({ length: 21 }, (_, i) => { const a = from + i / 20 * pi * 1.4, r = 3 + i / 20 * reach; return [Math.cos(a) * r, Math.sin(a) * r]; }), color, width, { line_cap: 'round' });
const ripple = (r, period, low) => flat(22.2, [circle(0, 0, r, null, { stroke: 'rgba(180,210,255,0.55)', line_width: 1.1 })], { pulse: { period, low } });

// THE CHANDELIER (interiors.js drawLobbyGlow): classic's three rings of 16, 12 and 8 lights and its glints, there painted
// flat on the light; here it hangs, the widest ring lowest, all openwork so whoever walks under it is seen through it.
const NIGHT_LIT = { strength: 0, reach: 1 }, TIERS = [[74, 16, 0, 150], [50, 12, .2, 168], [26, 8, .4, 186]];
const around = (n, a0, R) => Array.from({ length: n }, (_, i) => { const a = a0 + i * pi * 2 / n; return [Math.cos(a) * R, Math.sin(a) * R, a]; });
const hoop = (R, color, width) => circle(0, 0, R, null, { stroke: color, line_width: width });
const tier = ([R, n, a0, z], k) => [
    // crystal drops, hanging under the ring between its lights
    flat(z - 9, around(n, a0 + pi / n, R + 7).flatMap(([x, y]) => [circle(x, y, 2.9, '#5f74b8', { stroke: '#c3d0ff', line_width: .8 }), poly([[x - .6, y - 1.7], [x + .5, y - .6], [x - .6, y + .5], [x - 1.7, y - .6]], '#e8eeff', { emits: NIGHT_LIT })])),
    flat(z - 3, [hoop(R, '#5a3f1a', 4.2)]),
    // (the innermost ring stays empty: under it stands her head)
    flat(z, [...(k < 2 ? around(6, a0, 1).map(([x, y]) => line([[x * R, y * R], [x * TIERS[k + 1][0], y * TIERS[k + 1][0]]], GOLD_DK, 1.2)) : []), hoop(R, GOLD_DK, 3.4), hoop(R + .5, GOLD_LT, 1), ...around(n, a0, R).map(([x, y]) => circle(x, y, 3.2, GOLD_DK, { stroke: GOLD, line_width: .7 }))]),
    // its lights, in two sets that swell by turns (halos are gradients: a blur redrawn every frame doubled the room's cost)
    ...[0, 1].map(set => flat(z + 3 + set * .1, around(n, a0, R).filter((_, i) => i % 2 === set).flatMap(([x, y]) => [circle(x, y, 7, { type: 'radial', from: [x, y], inner_radius: 0, to: [x, y], outer_radius: 7, stops: [[0, 'rgba(255,214,150,0.55)'], [.45, 'rgba(255,214,150,0.24)'], [1, 'rgba(255,214,150,0)']] }, { emits: NIGHT_LIT }), circle(x, y, 2, '#fff6e0', { emits: NIGHT_LIT })]), { pulse: { period: 1.57 + k * .22 + set * .41, low: .5 } }))];
const glint = i => { const a = i * 1.05, R = 20 + i * 13 % 55, x = Math.cos(a) * R, y = Math.sin(a) * R; return flat(192 + i * .1, [line([[x - 6, y], [x + 6, y]], '#ffffff', .9, { emits: NIGHT_LIT }), line([[x, y - 6], [x, y + 6]], '#ffffff', .9, { emits: NIGHT_LIT })], { pulse: { period: 4.3, low: 0, on: [i / 6, i / 6 + .04] } }); };

// THE PORTALS guests arrive through (drawLobbyGlow): classic's three rings of three arcs each, violet, gold and violet,
// turning at its speeds (.8, -1.1 and 1.4 radians a second), here laid in the floor over a dark well of light, so whoever
// comes walks up out of it. Each ring is an entity of its own that turns.
const INERT = { collision_group: 0, collision_mask: 0, query_mask: 0 };
const ringOf = (R, color, alpha, spin) => ({ kind: 'decoration', physics_type: 'kinematic', ...INERT, angular_velocity: spin, look: { layer: 0, depth: 2, values: {} }, components: [{ name: 'ring', layers: [flat(.6, [0, 1, 2].flatMap(j => {
    const arcs = (width, a) => line(arc(0, 0, R, R, j * pi * 2 / 3, j * pi * 2 / 3 + 1.3, 12), `rgba(${color},${a})`, width, { line_cap: 'round', emits: NIGHT_LIT });
    return [arcs(6, alpha * .3), arcs(2.4, alpha)];
}))].map(l => ({ layer: 0, cover: false, ...l })) }] });

// THE DEPARTURES BOARD (interiors.js LOBBY_DEPARTURES): nine places in other dimensions, three rows showing; every six
// seconds they move up one, the letters flipping as they land (classic flipped the top row only). All of it is `pulse` windows
// on the clock of play: each place's line shows for its sixth-second turn in each row, after a few flips of scrambled letters.
const DEPARTURES = [["VEL'SHARA", 'ON TIME'], ['THE UNDERSKY', 'BOARDING'], ['MOONFALL STATION', 'ON TIME'], ['AURELIAN REACH', 'DELAYED'], ['THE VIOLET MILE', 'ON TIME'],
    ['SOUTHERN DIMENSIONS', 'ARRIVED'], ['HALCYON DEEP', 'BOARDING'], ['THE NIGHT ORCHARD', 'ON TIME'], ['SILVER TIDE', 'DELAYED']];
const STATUS = { DELAYED: '#ff7a8a', BOARDING: '#bfe6ff' }, TURN = 6, FLIP = .11, FLIPS = 4, N = DEPARTURES.length;
const rowY = i => -9 + i * 14, landed = i => FLIP * (FLIPS + i) / TURN;   // (all flip together; each lands one flip after the one above it)
const type = (text, x, y, align, fill, size = 9.5) => ({ shape: 'text', text, x, y, size, weight: 700, family: '"Courier New", monospace', align, baseline: 'middle', fill, emits: NIGHT_LIT });
let seed = 7; const letter = () => String.fromCharCode(65 + (seed = seed * 16807 % 2147483647) % 26), scramble = n => Array.from({ length: n }, letter).join('');
const BOARD = 128;   // (its face: just over the check-in wall, 120 high, which would hide it otherwise)
const boardRows = [0, 1, 2].flatMap(i => [
    ...DEPARTURES.map(([place, status], r) => { const k = (r - i + N) % N; return flat(BOARD + .4, [type(place, -130, rowY(i), 'left', '#ffcf8a'), type(status, 130, rowY(i), 'right', STATUS[status] ?? '#9fe0a0')], { pulse: { period: TURN * N, low: 0, on: [(k + landed(i)) / N, (k + 1) / N] } }); }),
    ...Array.from({ length: FLIPS + i }, (_, f) => { const from = f * FLIP; return flat(BOARD + .4, [type(scramble(14 - f), -130, rowY(i), 'left', '#b8935f'), type(scramble(8 - f % 2), 130, rowY(i), 'right', '#8f8a80')], { pulse: { period: TURN, low: 0, on: [from / TURN, (from + FLIP) / TURN] } }); })]);

// THE LIFTS' DIALS (interiors.js): a half dial over each lift door, nine floors round it. Classic's needle drifted on a sine;
// here each lift goes a round of its own between floors: half a floor a tick, a stop at each floor it calls at (a `pulse` window a tick).
const TICK = .28, STOP = 3.2, DIAL = 13, needleAt = floor => pi + (floor - 1) / 8 * pi;
const needles = calls => {
    const ticks = []; calls.forEach((from, i) => { const to = calls[(i + 1) % calls.length], way = Math.sign(to - from) / 2;
        ticks.push([from, STOP]); for (let f = from + way; f !== to; f += way) ticks.push([f, TICK]); });
    const period = Math.round(ticks.reduce((sum, [, t]) => sum + t, 0) * 100) / 100; let at = 0;
    return ticks.map(([floor, t]) => { const a = needleAt(floor), on = [at / period, Math.min(1, (at + t) / period)]; at += t;
        return flat(124.6, [line([[0, 0], [Math.cos(a) * (DIAL - 3), Math.sin(a) * (DIAL - 3)]], '#ffb060', 1.5, { line_cap: 'round', emits: NIGHT_LIT })], { pulse: { period, low: 0, on } }); });
};
const hung = (name, layers, depth = 0) => ({ kind: 'decoration', physics_type: 'static', ...INERT, look: { layer: 11, depth, values: {} }, components: [{ name, layers: layers.map((l, layer) => ({ layer, cover: false, ...l })) }] });
const dial = hung('dial', [
    flat(124, [poly(arc(0, 0, DIAL + 2, DIAL + 2, pi, pi * 2, 20), '#1a1216', { stroke: GOLD, line_width: 1.5, emits: NIGHT_LIT }), ...Array.from({ length: 9 }, (_, i) => { const a = needleAt(i + 1), c = Math.cos(a), d = Math.sin(a), r = i % 4 ? DIAL - 1.4 : DIAL - 2.8; return line([[c * r, d * r], [c * DIAL, d * DIAL]], GOLD_LT, .9, { emits: NIGHT_LIT }); })]),
    flat(124.1, [circle(0, 0, 2, GOLD, { emits: NIGHT_LIT })])]);
// THE MOTTO: a warm hologram in the air before the check-in wall, shimmering at classic's rate
const motto = (y, fill, more) => ({ shape: 'text', text: 'Think excellence, think Double Nights.', x: 0, y, size: 15, weight: 'bold', style: 'italic', family: 'Georgia, serif', align: 'center', baseline: 'middle', fill, ...more });

const templates = {
    lift_dial: dial, ...Object.fromEntries([['a', [1, 9, 4]], ['b', [6, 2, 9, 1]], ['c', [9, 3, 5, 1]], ['d', [2, 8, 1, 5, 3]]].map(([k, calls]) => [`lift_needle_${k}`, hung('needle', needles(calls), 1)])),
    motto: { kind: 'decoration', physics_type: 'static', ...INERT, look: { layer: 11, values: {} }, components: [{ name: 'motto', layers: [
        flat(40, [motto(1.2, 'rgba(255,176,96,0.35)', { emits: NIGHT_LIT }), motto(0, '#ffe2a8', { emits: NIGHT_LIT })], { pulse: { period: 2.73, low: .78 } })].map(l => ({ layer: 0, cover: false, ...l })) }] },
    departures_board: { kind: 'decoration', physics_type: 'static', ...INERT, look: { layer: 11, values: {} }, components: [{ name: 'board', layers: [
        { height: BOARD - 7, thickness: 7, solid: false, steps: [rect(-142, -30, 284, 62, '#0b090e', { radius: 3 })], sides: '#3a2a14' },
        flat(BOARD, [rect(-142, -30, 284, 62, '#07060a', { radius: 3 }), rect(-140.6, -28.6, 281.2, 59.2, null, { radius: 2, stroke: GOLD, line_width: 1.6, emits: NIGHT_LIT }),
            type('DEPARTURES', 0, -21.5, 'center', GOLD, 7), ...[-1, 1].map(s => line([[s * 34, -21.5], [s * 132, -21.5]], GOLD_DK, .8, { emits: NIGHT_LIT })),
            ...[0, 1, 2].flatMap(i => [rect(-134, rowY(i) - 6, 268, 12, '#17131c', { radius: 1.2 })])]),
        ...boardRows,
        flat(BOARD + .6, [0, 1, 2].map(i => line([[-134, rowY(i)], [134, rowY(i)]], 'rgba(7,6,10,0.55)', .7)))].map((l, layer) => ({ layer, cover: false, ...l })) }] },
    // the rift turning in the fountain's glass column, half a radian a second as classic's
    rift: { kind: 'decoration', physics_type: 'kinematic', ...INERT, angular_velocity: .5, look: { layer: 1, depth: 1, values: {} }, components: [{ name: 'rift', layers: [
        flat(68.2, [{ ...swirl(0, 14, VIOLET, 2), emits: { strength: .3, reach: 60, color: VIOLET } }, { ...swirl(pi, 14, GOLD, 2), emits: NIGHT_LIT }, circle(0, 0, 2.6, '#fff6e0', { emits: NIGHT_LIT })])].map(l => ({ layer: 0, cover: false, ...l })) }] },
    portal: { kind: 'decoration', ...INERT, look: { layer: 0, depth: 1, values: {} }, components: [{ name: 'portal', layers: [
        flat(.1, [circle(0, 0, 50, '#141019', { stroke: GOLD, line_width: 2 }), circle(0, 0, 46.5, null, { stroke: GOLD_DK, line_width: .8 }), ...around(12, 0, 48.2).map(([x, y], i) => circle(x, y, 1.2, i % 3 ? SILVER : GOLD_LT)),
            circle(0, 0, 43, { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: 43, stops: [[0, '#7a4ad0'], [.35, '#3c2278'], [.75, '#1a1030'], [1, '#100a1c']] }, { emits: NIGHT_LIT })]),
        flat(.3, [circle(0, 0, 18, { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: 18, stops: [[0, 'rgba(255,236,255,0.85)'], [.4, 'rgba(210,160,255,0.45)'], [1, 'rgba(190,140,255,0)']] }, { emits: NIGHT_LIT })], { pulse: { period: 1.26, low: .45 } })].map((l, layer) => ({ layer, cover: false, ...l })) }] },
    portal_ring_inner: ringOf(22, '190,140,255', .95, .8),
    portal_ring_middle: ringOf(30, '232,194,122', .8, -1.1),
    portal_ring_outer: ringOf(38, '190,140,255', .65, 1.4),
    chandelier: { kind: 'decoration', look: { layer: 11, values: {} }, components: [{ name: 'chandelier', layers: [...TIERS.flatMap(tier), ...Array.from({ length: 6 }, (_, i) => glint(i))].map((l, layer) => ({ layer, cover: false, ...l })) }] },
    rift_fountain: prop('fountain', [shade(-54, -51, 114, 114, 57),
        body(0, 22, [circle(0, 0, 55, MARBLE)], MARBLE_LT),
        flat(22, [circle(0, 0, 55, MARBLE_LT), circle(0, 0, 54, null, { stroke: GOLD, line_width: 2 }), circle(0, 0, 47.5, null, { stroke: 'rgba(223,230,255,0.4)', line_width: 1 }), circle(0, 0, 46, { type: 'radial', from: [0, 0], inner_radius: 14, to: [0, 0], outer_radius: 46, stops: [[0, '#4a3a86'], [.5, '#1d2a52'], [1, '#0f1a2a']] }),
            ...Array.from({ length: 12 }, (_, i) => circle(Math.cos(i * pi / 6) * 50.8, Math.sin(i * pi / 6) * 50.8, 1.3, i % 2 ? SILVER : GOLD)), poly([...arc(0, 0, 42, 42, 3.5, 4.5, 8), ...arc(0, 0, 38, 38, 4.5, 3.5, 8)], 'rgba(223,230,255,0.16)')]),
        ripple(27, 3.1, .1), ripple(34, 4.3, .05), ripple(41, 5.9, .05),
        { ...body(22, 46, [circle(0, 0, 19, 'rgba(150,130,230,0.30)')], 'rgba(200,215,255,0.20)'), solid: false },
        flat(68, [circle(0, 0, 19, 'rgba(60,34,120,0.55)'), circle(0, 0, 19, null, { stroke: 'rgba(223,230,255,0.85)', line_width: 1.6 })])], { bounds: 'circle' }),
    reception_desk: prop('desk', [shade(-W + 1, -22, W * 2 + 4, 60, 14),
        body(0, 44, [band(-24, 10, 0, MARBLE)], MARBLE_LT),
        body(44, 4, [band(-25, 11, -1.6, GOLD)], GOLD_DK),
        flat(48, [band(-25, 11, -1.6, GOLD), band(-22.8, 8.8, 1, MARBLE_LT), band(-19, 5, 5, MARBLE), ...veins, band(5.4, 6.2, 5, GOLD_DK),
            rect(16, -12, 26, 17, GOLD_DK, { radius: 1 }), rect(17, -11, 24, 15, CREAM), rect(28.4, -11, 1.2, 15, VELVET_LT), ...[0, 1, 2, 3].flatMap(i => [rect(19, -8.4 + i * 3, 8, .7, '#9a8a6a'), rect(31, -8.4 + i * 3, 7 - i, .7, '#9a8a6a')]), ...moons(-42, 4, 7)]),
        { ...body(48, 5, [rect(58, -17, 32, 10, SILVER_DK, { radius: 1.5 }), circle(-82, -7, 6.2, GOLD_DK)], '#5a5f74'), solid: false },
        flat(53, [...Array.from({ length: 6 }, (_, i) => circle(62 + i * 4.8, -12, 1.5, i % 3 ? SILVER : GOLD)), circle(-82, -7, 5, GOLD), circle(-83, -8, 1.8, GOLD_LT)]),
        { ...body(48, 15, [circle(0, 1, 2.2, GOLD)], GOLD_DK), solid: false },
        { ...body(63, 7, [circle(0, 1, 11, '#c9782e')], '#ffb060'), solid: false },
        flat(70, [circle(0, 1, 11, '#ffb060', { emits: { strength: .3, reach: 60, color: '#ffb060' } }), ...Array.from({ length: 12 }, (_, i) => { const a = i * pi / 6; return poly([[0, 1], [Math.cos(a) * 11, 1 + Math.sin(a) * 11], [Math.cos(a + pi / 6) * 11, 1 + Math.sin(a + pi / 6) * 11]], i % 2 ? '#7a4a96' : '#4a2a6a', { stroke: '#2a1420', line_width: .6 }); }), circle(0, 1, 6.2, '#ffc878', { stroke: '#2a1420', line_width: .6 }), circle(0, 1, 2.2, GOLD_DK)])]),
    wingback: prop('wingback', [shade(-20, -18, 44, 43, 8),
        body(0, 14, [rect(-20, -20, 40, 40, VELVET_DK, { radius: 7 })], VELVET_DK),
        body(14, 8, [rect(-13, -12, 26, 31, CRIMSON, { radius: 5 })], VELVET),
        flat(22, [rect(-13, -12, 26, 31, CRIMSON, { radius: 5 }), rect(-10.6, -9.6, 21.2, 26, 'rgba(255,200,210,0.10)', { radius: 4 }), rect(-13, -12, 26, 31, null, { radius: 5, stroke: VELVET, line_width: .9 })]),
        body(14, 20, [rect(-21, -16, 9, 34, VELVET, { radius: 4 }), rect(12, -16, 9, 34, VELVET, { radius: 4 })], VELVET_DK),
        flat(34, [-1, 1].flatMap(s => [rect(s * 16.5 - 2.6, -13, 5.2, 28, VELVET_LT, { radius: 2.6 }), circle(s * 16.5, 15, 1.4, GOLD)])),
        body(14, 38, [rect(-21, -21, 42, 13, VELVET, { radius: 6 })], VELVET_DK),
        flat(52, [rect(-21, -21, 42, 13, VELVET, { radius: 6 }), rect(-18, -18.6, 36, 4.4, VELVET_LT, { radius: 2.2 }), ...buttons([-11, 0, 11], -12)])], { data: { behaviour: 'sit', label: 'Sit', sit_spots: [{ at: [0, 6], face: 1.5708 }] } }),
    cocktail_table: prop('table', [shade(-33, -16, 72, 40, 19),
        body(0, 19, [circle(-20, 0, 4, GOLD_DK), circle(20, 0, 4, GOLD_DK)], GOLD),
        body(19, 3, [rect(-35, -19, 70, 38, GOLD, { radius: 19 })], GOLD_DK),
        flat(22, [rect(-35, -19, 70, 38, GOLD, { radius: 19 }), rect(-33, -17, 66, 34, '#8f8894', { radius: 17 }), line([[-26, -10], [-10, 2], [6, -1], [26, 9]], 'rgba(120,110,130,0.45)', .9), line([[-6, 14], [4, 6], [18, -13]], 'rgba(120,110,130,0.28)', .7)]),
        { ...body(22, 9, [...flute(-15, -1), ...flute(-6, 4)], 'rgba(255,240,200,0.35)'), solid: false },
        { ...body(22, 13, [circle(15, 0, 6, INK)], GOLD_DK), solid: false },
        flat(35, [circle(15, 0, 6, INK, { stroke: GOLD, line_width: 1 }), ...Array.from({ length: 7 }, (_, i) => { const a = i * pi * 2 / 7; return circle(15 + Math.cos(a) * 5, Math.sin(a) * 5, 2.9, i % 2 ? '#e8b4b8' : CRIMSON); }), circle(15, 0, 2.8, '#d43a54')])]),
    float_chair: prop('float_chair', [...hover(40, 40),
        body(12, 9, [shell(40, 40, 9)], GOLD_DK),
        flat(21, [shell(40, 40, 9), rect(-19.2, -19.2, 38.4, 38.4, null, { radius: 8, stroke: GOLD, line_width: 1.4 }), rect(-13, -10, 26, 26, CRIMSON, { radius: 6 }), rect(-10.4, -7.4, 20.8, 20.8, 'rgba(255,200,210,0.10)', { radius: 5 })]),
        body(21, 20, [rect(-19, -19, 38, 9, VELVET, { radius: 4.5 })], VELVET_DK),
        flat(41, [rect(-19, -19, 38, 9, VELVET, { radius: 4.5 }), rect(-16, -17, 32, 3, VELVET_LT, { radius: 1.5 })])], { data: { behaviour: 'sit', label: 'Sit', sit_spots: [{ at: [0, 0], face: 1.5708 }] } }),
    float_chaise: prop('float_chaise', [...hover(92, 34),
        body(12, 8, [shell(92, 34, 12)], SILVER_DK),
        flat(20, [shell(92, 34, 12), rect(-45.2, -16.2, 90.4, 32.4, null, { radius: 11, stroke: SILVER, line_width: 1.4 }), rect(-16, -12, 56, 24, VELVET_LT, { radius: 7 }), ...[-2, 12, 26].map(x => line([[x, -11.4], [x, 11.4]], VELVET, 1)), rect(-13, -9.6, 50, 3, 'rgba(255,200,210,0.12)', { radius: 1.5 })]),
        body(20, 12, [rect(-42, -13, 25, 26, VELVET, { radius: 8 })], VELVET_DK),
        flat(32, [rect(-42, -13, 25, 26, CRIMSON, { radius: 8 }), rect(-39, -10, 19, 20, 'rgba(255,200,210,0.12)', { radius: 6 }), circle(-29.5, 0, 1.3, SILVER)])], { data: { behaviour: 'sit', label: 'Sit', sit_spots: [{ at: [0, 0], face: 1.5708 }, { at: [0, 0], face: -1.5708 }] } }),
    lost_luggage: prop('luggage', [shade(-13, -8, 31, 23, 4),
        body(0, 11, [rect(-14, -10, 28, 20, '#3a2a4a', { radius: 3 })], '#2a1e38'),
        flat(11, [rect(-14, -10, 28, 20, '#3a2a4a', { radius: 3 }), rect(-13.4, -9.4, 26.8, 18.8, null, { radius: 2.6, stroke: GOLD, line_width: 1 }), ...[-7, 7].map(x => rect(x - 1.2, -10, 2.4, 20, '#2a1e38')), ...[-7, 7].map(x => rect(x - 1.8, 6.4, 3.6, 2.6, GOLD)), rect(-4, 9, 8, 3, GOLD_DK, { radius: 1.4 }), poly([[10, -8], [16, -5], [13.4, .6], [7.4, -2.4]], CREAM, { stroke: GOLD_DK, line_width: .5 }), circle(10.2, -6, .7, GOLD_DK)], { shown_when: '!searched' }),
        flat(11, [rect(-14, -10, 28, 20, GOLD_DK, { radius: 3 }), rect(-12.6, -8.6, 25.2, 17.2, '#150e1e', { radius: 2 }), rect(-10, -2, 9, 7, 'rgba(243,230,200,0.16)')], { shown_when: 'searched' }),
        flat(12, [rect(-15, -23, 30, 13, '#2a1e38', { radius: 3, stroke: GOLD_DK, line_width: 1 }), rect(-12, -20.4, 24, 8, '#4a3560', { radius: 2 })], { shown_when: 'searched' })],
        { tags: ['lost_property'], data: { loot: { label: 'Lost luggage', minimum: 25, maximum: 80, messages: ["SOMEONE WON'T MISS IT", 'FINDERS KEEPERS', 'A TIP, OF SORTS', 'THINK EXCELLENCE'] } } })
};

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/hotel.json');
const lines = readFileSync(FILE, 'utf8').split('\n').filter(l => !Object.keys(templates).some(id => l.startsWith(`    "${id}":`)));
const start = lines.indexOf('  "templates": {'); let end = start; while (lines[end] !== '  }') end++;
lines[end - 1] = lines[end - 1].replace(/,?$/, ',');
lines.splice(end, 0, Object.entries(templates).map(([id, t]) => `    "${id}": ${JSON.stringify(tidy(t))}`).join(',\n'));
const text = lines.join('\n'); JSON.parse(text); writeFileSync(FILE, text);
console.log(`hotel.json: ${Object.keys(templates).length} lobby pieces`);
