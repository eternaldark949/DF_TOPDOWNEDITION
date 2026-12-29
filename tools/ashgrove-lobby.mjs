// THE ASHGROVE'S LOBBY: the room behind its door, ours (classic had none). `hall` is what stands in it (templates of
// library `ashgrove`), `writeLobby` writes src/game/data/maps/ashgrove_lobby.json. Both are run by tools/ashgrove.mjs.
// Oak panels under brick, limestone, green enamel lamps, and the building's lion over the hearth and in the floor.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { circle, leaf, line, lion, oval, poly, random, rect, rosette, stone } from './carving.mjs';

const tidy = v => typeof v === 'number' ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, tidy(x)])) : v;
const OAK = '#4c3823', OAK_LO = '#33250f', OAK_HI = '#6e5434', OAK_DK = '#20130a', BRASS = '#c9a457', BRASS_HI = '#f0d48a', BRASS_LO = '#836632';
const LIME = '#a89c82', LIME_HI = '#c8bca0', LIME_LO = '#7a6f58', GREEN = '#1c4636', GREEN_LO = '#12301f', GREEN_HI = '#2f6b52', LEATHER = '#5e3320';
const BRONZE = { mid: '#6d5526', base: '#8a6c34', lo: '#4a3816', dk: '#1d150a', hi: '#f0d48a', lt: '#b08e4a' }, CARVED = { mid: '#968a70', base: '#aea288', lo: '#6f6450', dk: '#2c2519', hi: '#e8dec4', lt: '#c4b89c' };
const pi = Math.PI, half = pi / 2;

// ----- What stands in it: each drawn with its front to the south (+y) -----
export const shade = (x, y, width, height, radius = 5) => ({ layer: -1, height: 0, thickness: .1, solid: false, steps: [rect(x, y, width, height, 'rgba(6,3,0,0.42)', { radius, blur: 5 })] });
// (`cover: false`: under a room's lamps a tall thing's top is lit as the floor is, not left in the dark as a roof is)
export const prop = (name, layers, more = {}) => ({ kind: 'prop', physics_type: 'static', bounds: 'box', look: { layer: 1 }, ...more, components: [{ name, layers: layers.map(l => ({ cover: false, ...l })) }] });
export const block = (layer, height, thickness, steps, sides, more = {}) => ({ layer, height, thickness, steps, sides, ...(layer ? { solid: false } : {}), ...more });
const paper = (x, y, w, h, n) => [rect(x, y, w, h, '#ece2cb'), ...Array.from({ length: n }, (_, i) => rect(x + 3, y + 4 + i * 4, w - 6 - (i * 5) % 7, 1, '#8c8270'))];
const plan = (x, y) => [rect(x, y, 40, 28, '#dfe6e2'), line([[x + 4, y + 4], [x + 36, y + 4], [x + 36, y + 24], [x + 4, y + 24], [x + 4, y + 4]], '#3a5a6a', 1.4), line([[x + 18, y + 4], [x + 18, y + 14]], '#3a5a6a', 1.2), line([[x + 4, y + 16], [x + 14, y + 16]], '#3a5a6a', 1.2), line([[x + 24, y + 16], [x + 36, y + 16]], '#3a5a6a', 1.2)];

const fern = r => { const out = []; for (let k = 0; k < 11; k++) { const a = k * pi * 2 / 11 + .2, l = 25 + r() * 9, c = Math.cos(a), s = Math.sin(a); out.push(poly([[0, 0], [c * l * .5 - s * 5, s * l * .5 + c * 5], [c * l, s * l], [c * l * .5 + s * 5, s * l * .5 - c * 5]], k % 2 ? '#2f5a34' : '#3d7042'), line([[0, 0], [c * l * .9, s * l * .9]], 'rgba(170,210,140,0.35)', .9)); } return out; };
const bouquet = r => [...Array.from({ length: 12 }, (_, i) => { const a = i * pi / 6, l = 21 + r() * 6; return poly([[0, 0], [Math.cos(a - .22) * l * .6, Math.sin(a - .22) * l * .6], [Math.cos(a) * l, Math.sin(a) * l], [Math.cos(a + .22) * l * .6, Math.sin(a + .22) * l * .6]], i % 2 ? '#2f5a34' : '#457a48'); }), ...Array.from({ length: 13 }, (_, i) => { const a = i * 2.4, d = 4.4 * Math.sqrt(i), c = ['#f3ead6', '#e9cf9a', '#d99a6a'][i % 3]; return [circle(Math.cos(a) * d, Math.sin(a) * d, 5, c), circle(Math.cos(a) * d, Math.sin(a) * d, 1.8, '#8a5a2a')]; }).flat()];
const templates = {
    leasing_desk: prop('leasing_desk', [shade(-108, -28, 222, 66),
        block(0, 0, 36, [rect(-105, -30, 210, 60, OAK, { radius: 3 })], OAK_HI),
        block(1, 5, 26, [rect(-105.6, -30.6, 211.2, 61.2, OAK, { radius: 3 })], OAK),
        block(2, 36, 4, [rect(-109, -34, 218, 68, OAK_LO, { radius: 4 }), rect(-107.4, -32.4, 214.8, 64.8, OAK_HI, { radius: 3 }), ...Array.from({ length: 6 }, (_, i) => line([[-104, -26 + i * 11], [-30, -24 + i * 11], [40, -27 + i * 11], [104, -25 + i * 11]], 'rgba(30,16,6,0.28)', 1)), rect(-52, -26, 104, 46, BRASS, { radius: 2 }), rect(-50.6, -24.6, 101.2, 43.2, GREEN, { radius: 1.5 })], BRASS),
        block(3, 40, 1.4, [...plan(-46, -18), ...paper(2, -20, 20, 27, 5), ...paper(26, -17, 20, 27, 4), rect(58, 4, 34, 13, BRASS, { radius: 1 }), { shape: 'text', text: 'LEASING', x: 75, y: 11, size: 6.4, weight: 700, family: 'Montserrat, sans-serif', align: 'center', baseline: 'middle', fill: OAK_DK }], '#cfc4aa'),
        block(4, 40, 5, [circle(-90, 18, 5.4, BRASS_LO), circle(-90, 18, 4, BRASS), circle(-90, 18, 1.4, BRASS_HI)], BRASS_LO),
        block(5, 40, 17, [circle(-82, -14, 2.4, BRASS)], BRASS),
        block(6, 57, 6, [rect(-100, -20, 36, 14, '#1f7a52', { radius: 7 }), rect(-96, -17, 28, 4, '#8fe0b4', { radius: 2, alpha: .7 })], '#2f9a6a')],
    { data: { lights: [{ shape: 'point', position: [-82, 4], radius: 130, color: '#d8ffdf', intensity: .6, glow: .14, shadows: 'none' }] } }),
    hearth: prop('hearth', [shade(-108, -20, 218, 56),
        block(0, 0, 56, [rect(-100, -24, 34, 34, LIME), rect(66, -24, 34, 34, LIME), rect(-66, -24, 132, 12, '#1a120c')], LIME, { facade: { bays: { width: 400 }, bands: [{ from: 0, to: 9, fill: LIME_LO }, { from: 9, to: 11, fill: LIME_HI }, { from: 40, to: 41, fill: LIME_LO }] } }),
        block(1, 0, 5, [rect(-110, 6, 220, 30, LIME_LO, { radius: 2 }), rect(-106, 8, 212, 26, '#8d826b')], LIME_LO),
        block(2, 5, 8, [-20, -4, 12].map((y, i) => rect(-34 + i * 4, y * .5 + 2, 62 - i * 6, 8, i % 2 ? '#3a2416' : '#4c2f1c', { radius: 4 })), '#2a180e'),
        block(3, 14, 0, [poly(oval(0, 3, 38, 12, 0, 14), 'rgba(255,110,30,0.75)', { emits: { strength: .5, reach: 150, color: '#ff9a4a' } }), ...[-22, -8, 7, 21].map((x, i) => poly([[x - 9, 9], [x - 4, -5], [x, -13 + (i % 2) * 5], [x + 4, -4], [x + 9, 9]], i % 2 ? '#ffb04a' : '#ff8a2e')), ...[-14, 1, 14].map(x => poly([[x - 5, 8], [x, -4], [x + 5, 8]], '#ffe39a'))], undefined, { pulse: { period: 1.7, low: .72 } }),
        block(4, 16, 22, [rect(-62, 12, 124, 3, '#17130f'), ...Array.from({ length: 15 }, (_, i) => rect(-59 + i * 8.2, 11, 1.4, 5, BRASS_LO))], 'rgba(20,16,12,0.45)', { cover: false }),
        block(5, 56, 7, [rect(-112, -28, 224, 42, LIME_LO, { radius: 2 }), rect(-110, -26, 220, 38, LIME_HI, { radius: 2 }), rect(-104, -21, 208, 28, LIME)], LIME_HI),
        block(6, 63, 11, [rect(-13, -10, 26, 16, OAK_DK, { radius: 3 }), circle(0, -2, 6, '#efe5cc'), line([[0, -2], [0, -6]], '#20130a', 1), line([[0, -2], [3, -1]], '#20130a', 1), ...[-84, -66, 66, 84].flatMap(x => [circle(x, -2, 5, BRASS), circle(x, -2, 2.4, '#ffe3ac')])], BRASS_LO)],
    { data: { lights: [{ shape: 'point', position: [0, 40], radius: 330, color: '#ff9c50', intensity: .95, glow: .16, shadows: 'none' }] } }),
    wing_chair: prop('wing_chair', [shade(-32, -28, 68, 64, 12),
        block(0, 0, 20, [rect(-28, -26, 56, 54, GREEN_LO, { radius: 9 })], GREEN_LO),
        block(1, 20, 7, [rect(-20, -16, 40, 42, GREEN_HI, { radius: 7 }), rect(-17, -13, 34, 36, 'rgba(255,255,255,0.05)', { radius: 6 }), circle(0, 4, 1.4, BRASS)], GREEN),
        block(2, 20, 15, [rect(-30, -14, 11, 40, GREEN, { radius: 5 }), rect(19, -14, 11, 40, GREEN, { radius: 5 })], GREEN_LO),
        block(3, 20, 34, [rect(-30, -30, 60, 17, GREEN, { radius: 8 }), rect(-26, -27, 52, 5, 'rgba(255,255,255,0.10)', { radius: 2 }), ...[-15, 0, 15].map(x => circle(x, -20, 1.3, BRASS))], GREEN_LO)], { data: { behaviour: 'sit', label: 'Sit', sit_spots: [{ at: [0, 7], face: 1.5708 }] } }),
    low_table: prop('low_table', [shade(-36, -22, 76, 50, 6),
        block(0, 0, 15, [rect(-30, -16, 60, 32, OAK_LO)], OAK_LO),
        block(1, 15, 3, [rect(-35, -21, 70, 42, OAK_HI, { radius: 3 }), rect(-32, -18, 64, 36, OAK, { radius: 2 }), rect(-26, -11, 20, 15, '#7a2f2a', { radius: 1 }), rect(-23, -7, 20, 15, '#2a4a5a', { radius: 1 }), rect(-21, -5, 16, 2, BRASS)], OAK_LO),
        block(2, 18, 8, [circle(16, 1, 8, BRASS_LO), circle(16, 1, 6.4, BRASS), circle(16, 1, 4, OAK_DK)], BRASS_LO)]),
    fern: prop('fern', [shade(-19, -16, 42, 40, 18), block(0, 0, 26, [circle(0, 0, 17, BRASS_LO)], BRASS_LO), block(1, 26, 3, [circle(0, 0, 18.5, BRASS), circle(0, 0, 15, '#1a120a')], BRASS), { layer: 2, height: 33, thickness: 0, solid: false, steps: fern(random(3)) }]),
    round_table: prop('round_table', [shade(-42, -36, 88, 82, 40),
        block(0, 0, 30, [circle(0, 0, 15, OAK_LO)], OAK_LO, { cover: false }), block(1, 30, 4, [circle(0, 0, 42, OAK_LO), circle(0, 0, 40, OAK_HI), circle(0, 0, 33, null, { stroke: BRASS, line_width: 1.4 }), circle(0, 0, 31, OAK)], OAK_LO),
        block(2, 34, 15, [circle(0, 0, 10, '#d9d0ba')], '#b9b09a'), { layer: 3, height: 52, thickness: 0, solid: false, steps: bouquet(random(12)) }], { bounds: 'circle' }),
    round_rug: { kind: 'decoration', look: { layer: -50 }, components: [{ name: 'rug', layers: [{ layer: 0, height: 0, thickness: '1 cm', solid: false, steps: [circle(3, 5, 96, 'rgba(6,3,0,0.3)', { blur: 4 }), circle(0, 0, 96, GREEN_LO), circle(0, 0, 90, null, { stroke: BRASS, line_width: 1.8 }), circle(0, 0, 82, '#5a2420'), circle(0, 0, 66, GREEN), circle(0, 0, 66, null, { stroke: BRASS, line_width: 1.2 }), ...Array.from({ length: 18 }, (_, i) => { const a = i * pi / 9, x = Math.cos(a) * 74, y = Math.sin(a) * 74; return poly([[x, y - 5], [x + 5, y], [x, y + 5], [x - 5, y]], '#b08a4c'); })] }] }] },
    umbrella_stand: prop('umbrella_stand', [shade(-13, -11, 28, 26, 12), block(0, 0, 24, [circle(0, 0, 11, BRASS), circle(0, 0, 9, OAK_DK)], BRASS_LO), block(1, 24, 14, [[-4, -3, '#2a3a5a'], [4, -2, '#5a1c22'], [0, 5, '#1a1a1c']].flatMap(([x, y, c]) => [circle(x, y, 3.4, c), circle(x, y, 1.2, BRASS)]), '#2a2a30', { cover: false })]),
    hall_rug: { kind: 'decoration', look: { layer: -50 }, components: [{ name: 'rug', layers: [{ layer: 0, height: 0, thickness: '1 cm', solid: false, steps: hallRug() }] }] }
};
function hallRug() {
    const W = 380, H = 230, out = [rect(-W / 2 + 4, -H / 2 + 5, W, H, 'rgba(6,3,0,0.32)', { radius: 5, blur: 4 }), rect(-W / 2, -H / 2, W, H, GREEN_LO, { radius: 4 }), rect(-W / 2 + 6, -H / 2 + 6, W - 12, H - 12, null, { stroke: BRASS, line_width: 1.8 }), rect(-W / 2 + 14, -H / 2 + 14, W - 28, H - 28, '#5a2420'), rect(-W / 2 + 30, -H / 2 + 30, W - 60, H - 60, GREEN), rect(-W / 2 + 30, -H / 2 + 30, W - 60, H - 60, null, { stroke: BRASS, line_width: 1.2 })];
    for (let x = -W / 2 + 30; x < W / 2 - 24; x += 20) for (const y of [-H / 2 + 22, H / 2 - 22]) out.push(poly([[x + 10, y - 5], [x + 15, y], [x + 10, y + 5], [x + 5, y]], '#b08a4c'));
    for (let y = -H / 2 + 30; y < H / 2 - 40; y += 20) for (const x of [-W / 2 + 22, W / 2 - 22]) out.push(poly([[x - 5, y + 10], [x, y + 5], [x + 5, y + 10], [x, y + 15]], '#b08a4c'));
    const leafy = { mid: '#2f6b52', base: '#3a7d60', lo: '#1c4636', dk: 'rgba(8,24,16,0.5)', hi: '#6fae8c', lt: '#4c8f70' };
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) out.push(...stone([...leaf(sx * 146, sy * 72, 44, Math.atan2(-sy * .45, -sx), .34, sx * sy), ...leaf(sx * 146, sy * 72, 34, Math.atan2(-sy, -sx * .35), .34, -sx * sy)], leafy));
    return out;
}
export const hall = { templates, resources: { get hall_window() { return { kind: 'part', ...hung(92, 100, 22, LIME_HI, arched()), drops: { panes: [-37, 1.4].flatMap(x => [[x, 12, 35.6, 35.6], [x, 50.4, 35.6, 23.4], [x, 76, 35.6, 23]]), arch: [0, 49, 37] } }; }, leather: { kind: 'material', fill: LEATHER }, leather_trim: { kind: 'material', fill: '#4a2716' }, leather_dark: { kind: 'material', fill: '#2f180c' }, brass: { kind: 'material', fill: BRASS }, oak: { kind: 'material', fill: OAK } } };

// ----- The room -----
const W = 1240, H = 880, [X0, Y0, X1, Y1] = [40, 80, 1200, 840], AXIS = 720, LIFTS = [150, 350];
// Oak laid in chevrons, a tile that repeats
export function parquet(tones = ['#5c4a30', '#54432b', '#645136', '#4c3d27'], base = '#57462d') {
    const r = random(949), cols = 2, w = 48, plank = 14, n = 8, h = plank * n, steps = [rect(0, 0, w * cols, h, base)];
    for (let c = 0; c < cols; c++) { const pick = Array.from({ length: n }, () => tones[Math.floor(r() * 4)]); for (let i = -3; i < n + 3; i++) { const y = i * plank, d = c % 2 ? -24 : 24, a = c % 2 ? y + 24 : y, x = c * w; steps.push(poly([[x, a], [x + w, a + d], [x + w, a + d + plank], [x, a + plank]], pick[(i + n * 2) % n]), line([[x, a], [x + w, a + d]], 'rgba(20,10,4,0.5)', 1)); } steps.push(line([[c * w, 0], [c * w, h]], 'rgba(20,10,4,0.55)', 1.2)); }
    return { kind: 'texture', size: [w * cols, h], base, values: {}, steps };
}
// The lion in the floor: bronze set in green and limestone, facing whoever comes in
function medallion(x, y) {
    const R = 104, ring = (r, fill, more) => circle(x, y, r, fill, more), out = [ring(R + 6, 'rgba(6,3,0,0.35)', { blur: 4 }), ring(R, LIME), ring(R - 2, null, { stroke: BRASS, line_width: 2.6 }), ring(R - 22, GREEN_LO), ring(R - 23.5, null, { stroke: BRASS, line_width: 1.6 }), ring(R - 30, GREEN)];
    for (let i = 0; i < 24; i++) { const a = i * pi / 12, c = Math.cos(a), s = Math.sin(a); out.push(line([[x + c * (R - 20), y + s * (R - 20)], [x + c * (R - 4), y + s * (R - 4)]], 'rgba(50,40,24,0.45)', 1), circle(x + Math.cos(a + pi / 24) * (R - 12), y + Math.sin(a + pi / 24) * (R - 12), 2.4, GREEN)); }
    return [...out, ...stone(lion(x, y, 60), BRONZE)];
}
function runner() {
    const a = AXIS - 58, w = 116, out = [rect(a + 2, 398, w, 442, 'rgba(6,3,0,0.28)', { blur: 4 }), rect(a, 396, w, 444, GREEN_LO), rect(a + 5, 396, 1.8, 444, BRASS), rect(a + w - 6.8, 396, 1.8, 444, BRASS), rect(a + 11, 396, w - 22, 444, GREEN)];
    for (let y = 424; y < 830; y += 34) { if (y > 470 && y < 730) continue; out.push(poly([[AXIS, y - 9], [AXIS + 7, y], [AXIS, y + 9], [AXIS - 7, y]], '#b08a4c'), ...[-26, 26].map(d => circle(AXIS + d, y, 2, '#4c8f70'))); }
    return out;
}
const pattern = texture => ({ type: 'pattern', texture, offset: [X0, Y0] });
const dusk = (x, y, w, h, from, to) => rect(x, y, w, h, { type: 'linear', from, to, stops: [[0, 'rgba(6,3,0,0.45)'], [1, 'rgba(6,3,0,0)']] });
function floors() {
    const B = 46, slabs = [], r = random(8), frame = [[X0, Y0, X1 - X0, B], [X0, Y1 - B, X1 - X0, B], [X0, Y0 + B, B, Y1 - Y0 - B * 2], [X1 - B, Y0 + B, B, Y1 - Y0 - B * 2]];
    for (const [x, y, w, h] of frame) { slabs.push(rect(x, y, w, h, LIME)); const across = w > h, n = Math.round((across ? w : h) / 80); for (let i = 0; i < n; i++) { const s = (across ? w : h) / n; slabs.push(across ? rect(x + i * s + .7, y + .7, s - 1.4, h - 1.4, ['#a2967c', '#ab9f86', '#9b8f76'][Math.floor(r() * 3)]) : rect(x + .7, y + i * s + .7, w - 1.4, s - 1.4, ['#a2967c', '#ab9f86', '#9b8f76'][Math.floor(r() * 3)])); } }
    const g = B - 1, inner = [rect(X0 + g, Y0 + g, X1 - X0 - g * 2, Y1 - Y0 - g * 2, null, { stroke: GREEN_LO, line_width: 6 }), rect(X0 + g + 4, Y0 + g + 4, X1 - X0 - g * 2 - 8, Y1 - Y0 - g * 2 - 8, null, { stroke: BRASS, line_width: 1.4 })];
    return [rect(0, 0, W, H, '#140d08'), rect(X0, Y0, X1 - X0, Y1 - Y0, pattern('ashgrove_lobby:parquet')), { shape: 'group', x: 0, y: 0, steps: [...slabs, ...inner] }, rect(AXIS - 80, Y1, 160, 40, LIME_LO), { shape: 'group', x: 0, y: 0, steps: runner() }, { shape: 'group', x: 0, y: 0, steps: medallion(AXIS, 600) },
        dusk(X0, Y0, X1 - X0, 16, [0, Y0], [0, Y0 + 16]), dusk(X0, Y0, 14, Y1 - Y0, [X0, 0], [X0 + 14, 0]), dusk(X1 - 14, Y0, 14, Y1 - Y0, [X1, 0], [X1 - 14, 0])];
}
const upright = (steps, top) => steps.map(s => ({ ...s, ...(s.points ? { points: s.points.map(([x, y]) => [x, top - y]) } : {}), ...(s.y !== undefined ? { y: s.height !== undefined ? top - s.y - s.height : top - s.y } : {}) }));
// What hangs on the walls (drawn here up the wall, y from the panel's foot; a panel's own steps run down from its top)
export const hung = (width, height, at, fill, steps, lit = steps) => ({ width, height, at, fill, detail: 6, steps: upright(steps, height), lit_steps: upright(lit, height), lit: 1, lit_fill: fill });
function mailboxes() { const out = [rect(-86, 0, 172, 60, OAK_DK), rect(-84, 2, 168, 56, OAK)]; for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) { const x = -81 + c * 18.1, y = 4 + r * 13.2; out.push(rect(x, y, 16.6, 11.8, BRASS), rect(x + 1.2, y + 1.2, 14.2, 9.4, BRASS_LO), rect(x + 5, y + 6.6, 6.6, 1.8, OAK_DK), circle(x + 8.3, y + 3.4, 1, BRASS_HI)); } return out; }
function toLet() {
    const out = [rect(-88, 0, 176, 66, BRASS_LO), rect(-86, 2, 172, 62, GREEN_LO), rect(-40, 53, 80, 8, BRASS)];
    for (let i = 0; i < 4; i++) { const x = -81 + i * 41; out.push(rect(x, 24, 38, 26, '#dfe6e2'), line([[x + 4, 28], [x + 34, 28], [x + 34, 46], [x + 4, 46], [x + 4, 28]], '#3a5a6a', 1.3), line([[x + 16 + i * 3, 28], [x + 16 + i * 3, 38]], '#3a5a6a', 1.1), line([[x + 4, 38 - i], [x + 14, 38 - i]], '#3a5a6a', 1.1), rect(x + 6, 8, 26, 12, OAK), circle(x + 19, 16, 2, BRASS_HI), rect(x + 18, 9, 2, 6, BRASS)); }
    return out;
}
function crest() { const s = [rect(-52, -34, 104, 68, OAK_LO, { radius: 3 }), rect(-49, -31, 98, 62, OAK, { radius: 2 }), circle(0, 0, 30, LIME_LO), ...[-1, 1].flatMap(d => [...leaf(d * 27, 18, 24, d > 0 ? -.9 : pi + .9, .34, d), ...rosette(d * 40, -20, 6)]), ...lion(0, -1, 25)]; return upright(stone(s, CARVED), 34); }
function arched() { const w = 74, h = 88, r = w / 2, ring = (k, top) => [[-r - k, 0], ...Array.from({ length: 13 }, (_, i) => { const a = pi - i * pi / 12; return [Math.cos(a) * (r + k), top - r + Math.sin(a) * (r + k)]; }), [r + k, 0]]; return [poly(ring(7, h), LIME_HI), poly(ring(0, h), '$window_sky'), poly([[-r, 20], [-4, h - 6], [-18, h - 8], [-r, 50]], '$window_glare'), ...[[-20, 60], [9, 70], [22, 44]].map(([x, y]) => circle(x, y, 2.6, '$window_lights')), rect(-1.4, 0, 2.8, h, OAK_DK), rect(-r, h - r - 1.4, w, 2.8, OAK_DK), rect(-r, 24, w, 2.2, OAK_DK), rect(-r - 9, -5, w + 18, 6, LIME_HI)]; }
// The sky those windows see, by day and once it is dark (the walls' values: a level mixes them by the clock)
export const sky = { values: { window_sky: '#86a8bf', window_glare: 'rgba(255,255,255,0.28)', window_lights: 'rgba(255,213,146,0)' }, night_values: { window_sky: '#1c2436', window_glare: 'rgba(255,255,255,0.05)', window_lights: '#ffd592' } };
const courses = Array.from({ length: 6 }, (_, i) => ({ from: 58 + i * 8, to: 58.9 + i * 8, fill: 'rgba(40,26,14,0.5)' }));
const wall_look = { ...sky, material: 'surfaces:plaster', sides: 'surfaces:plaster_face', height: 120, layer: 10, facade: { bays: { width: 62 }, piers: [{ width: 5, from: 8, to: 46, fill: OAK_HI }],
    bands: [{ from: 0, to: 8, fill: OAK_DK }, { from: 8, to: 46, fill: OAK }, { from: 13, to: 14, fill: OAK_LO }, { from: 40, to: 41, fill: OAK_LO }, { from: 46, to: 50, fill: OAK_HI }, { from: 50, to: 104, fill: '#8d7258' }, ...courses, { from: 104, to: 112, fill: LIME }, { from: 112, to: 120, fill: LIME_LO }] },
    panels: { mailboxes: hung(172, 60, 40, OAK, mailboxes()), to_let: hung(176, 66, 38, GREEN_LO, toLet()), crest: hung(104, 68, 52, OAK, crest()), window: { use: 'ashgrove:hall_window' } } };

const box = (x, y, w, h) => ({ x, y, w, h });
const walls = [box(0, 0, 50, 80), box(550, 0, W - 550, 80), ...[50, 250, 450].flatMap(a => [box(a, 0, 100, 62), box(a, 76, 100, 4)]), box(50, 62, 50, 14), box(500, 62, 50, 14), ...LIFTS.map(x => box(x, 0, 100, 6)),
    box(0, 80, 40, H - 80), box(X1, 80, 40, H - 80), box(40, Y1, AXIS - 120, 40), box(AXIS + 80, Y1, X1 - AXIS - 80, 40)];
// The house's settees in brown leather (its colours, over furniture's velvet one)
const leather = { look: { values: { main: LEATHER, trim: '#4a2716', dark: '#2f180c', seam: '#26130a', leg: BRASS, button: BRASS, frame: OAK, main_side: 'ashgrove:leather', trim_side: 'ashgrove:leather_trim', dark_side: 'ashgrove:leather_dark', leg_side: 'ashgrove:brass', frame_side: 'ashgrove:oak' } } };
export const at = (object, x, y, rotation, more = {}) => ({ ...more, object, at: [x, y], ...(rotation ? { rotation } : {}) });
const placements = [at('ashgrove:hearth', AXIS, 108, 0, { authored_id: 'hearth' }), at('ashgrove:hall_rug', AXIS, 268), at('furniture:velvet_settee', AXIS - 122, 270, -half, { ...leather, authored_id: 'chesterfield_west' }), at('furniture:velvet_settee', AXIS + 122, 270, half, { ...leather, authored_id: 'chesterfield_east' }), at('ashgrove:low_table', AXIS, 276),
    at('ashgrove:round_rug', 340, 450), at('ashgrove:round_table', 340, 450),
    at('ashgrove:leasing_desk', 1040, 540, half, { authored_id: 'leasing_desk' }),
    at('ashgrove:wing_chair', 104, 470, -half - .25), at('ashgrove:wing_chair', 104, 640, -half + .25), at('ashgrove:low_table', 112, 556, half),
    ...[[84, 800], [1158, 800], [612, 806], [828, 806], [596, 124], [1158, 126]].map(([x, y]) => at('ashgrove:fern', x, y)), at('ashgrove:umbrella_stand', 584, 812),
    at('lamps:floor_lamp', 76, 392), at('lamps:floor_lamp', 1158, 690), at('lamps:floor_lamp', 902, 178),
    ...[618, 822, 1172, 296].map(x => at('lamps:twin_sconce', x, 80, half)), ...[210, 720].map(y => at('lamps:twin_sconce', X0, y)), ...[300, 760].map(y => at('lamps:twin_sconce', X1, y, pi)),
    ...[125, 275, 325, 475].map((x, i) => at('lifts:pocket_head', x, 69, half, { authored_id: `lift_pocket_${i}` })), ...LIFTS.map((x, i) => at('lifts:car', x + 50, 34, half, { authored_id: `lift_car_${i}`, data: { with_door: `door_${i}` } }))];
export const lamp = (i, x, y, radius, color, intensity) => ({ authored_id: `lamp_${i}`, position: [x, y], radius, inner_radius: 10, color, intensity, glow: .06, glow_stops: [[0, '#ffffff'], [.1, color], [.6, color], [1, 'rgba(0,0,0,0)']], shadows: 'static' });
const lights = [lamp(0, AXIS, 600, 520, '#ffd9a8', .85), lamp(1, 300, 160, 330, '#ffcf98', .75), lamp(2, 1020, 500, 380, '#ffd9a8', .8), lamp(3, 170, 560, 380, '#ffcf98', .7), lamp(4, 420, 480, 420, '#ffcf98', .55), lamp(5, 1040, 140, 260, '#ffcf98', .65),
    ...[[76, 392], [1158, 690], [902, 178]].map((position, i) => ({ authored_id: `soft_${i}`, position, radius: 110, cut: [[0, 1], [.45, .45], [1, 0]], color: '#ffd2a0', intensity: .7, glow: .15, shadows: 'none' }))];
const UNIT = 'ashgrove_unit', STREET = [21700, 24448, half];
const map = { kind: 'map', audio: { reverb: 'sounds:reverb_hall', footsteps: 'sounds:footsteps', doors: { elevator: { open: 'sounds:elevator_open', shut: 'sounds:elevator_shut' } }, floor: 'wood', floors: [{ x: AXIS - 58, y: 396, w: 116, h: 100, floor: 'carpet' }, { x: AXIS - 58, y: 704, w: 116, h: 136, floor: 'carpet' }, { x: AXIS - 104, y: 496, w: 208, h: 208, floor: 'marble' }, { x: AXIS - 190, y: 153, w: 380, h: 230, floor: 'carpet' }] },
    height_view: { eye: 600, lean: 1 }, label: 'The Ashgrove | Lobby', setting: 'interior', switches: { lighting: true }, night: { tint: 'rgba(34,18,16,0.60)', wall_light: .6 }, lights, size: [W, H], spawn: [AXIS, 776], floors: floors(), wall_look, wall_style: { fill: '#4a3a2c', stroke: 'rgba(201,164,87,0.55)' }, walls,
    wall_panels: [{ x: AXIS - 52, y: 78, w: 104, h: 6, panels: ['crest'] }, { x: 960, y: 78, w: 172, h: 6, panels: ['mailboxes'] }, { x: 1196, y: 452, w: 6, h: 176, panels: ['to_let'] }, ...[310, 556].map(y => ({ x: 38, y: y - 46, w: 6, h: 92, panels: ['window'] }))],
    door_look: { height: 100, jamb_height: 120, layer: 10 }, doors: LIFTS.map(x => ({ x, y: 62, w: 100, h: 14, type: 'elevator', orientation: 'H' })), rooms: { lobby: { x: 0, y: 0, w: W, h: H, type: 'indoor', label: 'Lobby' } }, markers: { transition: { label: true } },
    triggers: [{ x: AXIS - 80, y: Y1 - 10, w: 160, h: 50, role: 'transition', authored_id: 'exit_0', data: { target: 'sdc', label: 'Exit to City', arrive: STREET } }, { x: 140, y: 50, w: 320, h: 110, role: 'transition', authored_id: 'exit_1', data: { target: UNIT, label: 'Lift · Home', unit: UNIT, quiet: true, through: ['door_0', 'door_1'] } }],
    landmarks: { street_door: [AXIS, 830], desk: [980, 540], lifts: [300, 130], mailboxes: [1046, 130], hearth: [AXIS, 170] }, nav_props: 'all', placements };
const spot = (x, y, face) => ({ at: [x, y], face });
const resources = {
    spots: { kind: 'spots', spots: { door: spot(AXIS, 808, -half), lift_west: spot(200, 112, half), lift_east: spot(400, 112, half) } },
    crowd: { kind: 'crowd', size: { low: 2, medium: 3, high: 5 }, quiet: 1, prefill: .7, pace: { gap: [5, 11], thin_gap: [2, 5], thin: .5 }, gates: ['door', 'lift_west', 'lift_east'], wardrobe: { kind: 'street_wardrobe', use: 'wardrobe:street_crowd' },
        pools: { mail: [spot(1000, 122, -half), spot(1070, 122, -half)], desk: [spot(966, 510, 0), spot(966, 575, 0)], hearth: [spot(660, 186, -half), spot(780, 186, -half)] },
        acts: { mail: { pool: 'mail', wait: [4, 9] }, desk: { pool: 'desk', wait: [3, 7], emote: 'nod' }, hearth: { pool: 'hearth', wait: [7, 16], emote: ['arms_crossed', 'hands_on_hips', 'nod'] }, wait_lift: { at: [[250, 176], [350, 176]], face: -half, wait: [2, 5], emote: ['arms_crossed', 'hands_on_hips'] } },
        visits: [{ share: 2, steps: [{ chance: .6, step: 'mail' }, { chance: .5, step: 'wait_lift' }] }, { share: 1, steps: [{ chance: .8, step: 'desk' }, { chance: .4, step: 'hearth' }] }, { share: 1, steps: [{ chance: .9, step: 'hearth' }] }] },
    people: { kind: 'people', placements: [{ cast: 'ashgrove_agent', at: [1096, 540], face: pi }] }, parquet: parquet()
};
/** Writes a map's library, an entry a line. */
export function writeMap(id, description, resources, map) {
    const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', `src/game/data/maps/${id}.json`), D = v => JSON.stringify(tidy(v)), text = `{\n  "library_id": "${id}",\n  "description": "${description}",\n  "resources": {\n${Object.entries(resources).map(([k, v]) => `    "${k}": ${D(v)}`).join(',\n')},\n    "map": {\n${Object.entries(map).map(([k, v]) => `      "${k}": ${D(v)}`).join(',\n')}\n    }\n  }\n}\n`;
    JSON.parse(text); writeFileSync(FILE, text); console.log(`${id}.json: ${Math.round(text.length / 1024)} KB`);
}
export const writeLobby = () => writeMap('ashgrove_lobby', 'The Ashgrove | Lobby, ours (classic had none), written by tools/ashgrove-lobby.mjs (run tools/ashgrove.mjs): anyone may walk in; the lifts are for residents.', resources, map);
