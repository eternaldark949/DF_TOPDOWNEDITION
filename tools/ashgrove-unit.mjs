// THE ASHGROVE'S UNIT: the prewar flat behind the carved bay, ours. `flat` is what is built into it (templates of library
// `ashgrove`), `writeUnit` writes src/game/data/maps/ashgrove_unit.json. Both are run by tools/ashgrove.mjs.
// Turned about, as 949 is: the bay is at the top of the screen, over Foundry Rd, and the way in at the foot.
// Hearth, bookcases, window seats, wardrobe, kitchen and bath are the flat's; the floor between is left for her own.
import { circle, line, poly, random, rect } from './carving.mjs';
import { sky, at, block, hung, lamp, parquet, prop, shade, writeMap } from './ashgrove-lobby.mjs';

const pi = Math.PI, half = pi / 2, W = 1360, H = 980, FRONT = 240, MID = 600;   // (FRONT: the front wall's inner face; MID: the bay's middle)
const CREAM = '#ddd3bb', CREAM_HI = '#f2ead6', CREAM_LO = '#aaa088', SAGE = '#8fa386', BRASS = '#c9a457', BRASS_HI = '#f0d48a', BRASS_LO = '#836632', OAK = '#6a4c2e', OAK_HI = '#86643f', OAK_LO = '#48321c', GREEN = '#1f4a3a', GREEN_LO = '#153328', GREEN_HI = '#3a7d60', ENAMEL = '#e9e6dc', ENAMEL_LO = '#b4b0a4', INK = '#17120e';
// The bay's corners, left to right, its glass between them
const BAY = [[MID - 195, 186], [MID - 145, 106], [MID - 62, 62], [MID + 62, 62], [MID + 145, 106], [MID + 195, 186]];
const SIDES = BAY.slice(1).map((b, i) => { const a = BAY[i]; return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], length: Math.hypot(b[0] - a[0], b[1] - a[1]), turn: Math.atan2(b[1] - a[1], b[0] - a[0]) }; });
const inward = ({ mid, turn }, d) => [mid[0] - Math.sin(turn) * d, mid[1] + Math.cos(turn) * d];

// ----- What is built in: each drawn with its front to the south (+y) -----
function pane(L) {
    const n = Math.max(2, Math.round(L / 42)), bars = Array.from({ length: n - 1 }, (_, i) => -L / 2 + (i + 1) * L / n), l = -L / 2;
    return prop('pane', [
        block(0, 0, 27, [rect(l, -6, L, 12, CREAM)], CREAM_LO),
        block(1, 27, 3, [rect(l, -8, L, 17, CREAM_LO), rect(l, -7, L, 14.5, CREAM_HI)], CREAM_HI),
        block(2, 30, 68, [rect(l, -1, L, 2, 'rgba(190,225,235,0.55)')], 'rgba(130,180,200,0.17)', { cover: false }),
        block(3, 30, 68, bars.map(x => rect(x - 1.3, -2, 2.6, 4, OAK_LO)), OAK_LO, { cover: false }),
        block(4, 76, 2.6, [rect(l, -2, L, 4, OAK_LO)], OAK_LO, { cover: false }),
        block(5, 98, 22, [rect(l, -6, L, 12, '#3a3128'), rect(l, 3.6, L, 2.4, CREAM_LO)], CREAM, { cover: false })]);
}
const cushions = (L, colour, light) => { const n = L > 100 ? 3 : 2, w = (L - 8) / n; return Array.from({ length: n }, (_, i) => [rect(-L / 2 + 4 + i * w + 1, -15, w - 2, 31, colour, { radius: 4 }), rect(-L / 2 + 4 + i * w + 4, -12, w - 8, 25, light, { radius: 3 }), circle(-L / 2 + 4 + i * w + w / 2, 1, 1.5, BRASS)]).flat(); };
const seat = L => prop('window_seat', [shade(-L / 2 - 2, -14, L + 6, 38),
    block(0, 0, 19, [rect(-L / 2, -17, L, 34, CREAM_LO)], CREAM, { facade: { bays: { width: L / 2 }, piers: [{ width: 3, from: 2, to: 17, fill: CREAM_LO }], bands: [{ from: 0, to: 3, fill: CREAM_LO }] } }),
    block(1, 19, 6, [rect(-L / 2, -17, L, 34, GREEN_LO, { radius: 3 }), ...cushions(L, GREEN, GREEN_HI)], GREEN_LO)], { data: { behaviour: 'sit', label: 'Sit', sit_spots: (L > 100 ? [-36, 0, 36] : [-21, 21]).map(x => ({ at: [x, 2], face: 1.5708 })) } });
function books(w, z0, z1, seed) {
    const r = random(seed), out = [rect(-w / 2, 0, w, z1 - z0, '#21160c')], tones = ['#6e2c26', '#1f4a3a', '#2c4260', '#8a6a34', '#4c2c44', '#7a6a50', '#3a2a1e', '#a48a5a'];
    for (let x = -w / 2 + 3; x < w / 2 - 6;) { if (r() < .06) { x += 7; continue; } const t = 3 + r() * 4, h = (z1 - z0) * (.62 + r() * .3), c = tones[Math.floor(r() * tones.length)]; out.push(rect(x, 0, t, h, c), rect(x, h * .72, t, 1.6, 'rgba(240,212,138,0.55)')); x += t + .5; }
    return out;
}
function bookcase() {
    const w = 120, shelves = [[6, 28], [31, 53], [56, 76], [79, 97]], r = random(77);
    return prop('bookcase', [shade(-w / 2 - 2, -10, w + 6, 32),
        block(0, 0, 102, [rect(-w / 2, -14, w, 28, OAK)], OAK, { facade: { bays: { width: w }, piers: [{ width: 5, from: 0, to: 102, fill: OAK_HI }], bands: [{ from: 0, to: 6, fill: OAK_LO }, ...shelves.map(([, b]) => ({ from: b, to: b + 3, fill: OAK_HI }))], panels: shelves.map(([a, b], i) => ({ width: w - 12, height: b - a, at: a, faces: ['south'], fill: '#4a2f22', detail: 5, steps: books(w - 12, a, b, 11 + i * 5) })) } }),
        block(1, 102, 5, [rect(-w / 2 - 4, -16, w + 8, 34, OAK_LO, { radius: 2 }), rect(-w / 2 - 2.5, -14.5, w + 5, 31, OAK_HI, { radius: 1.5 }), rect(-w / 2 + 4, -9, w - 8, 20, OAK)], OAK_HI),
        block(2, 107, 7, [...Array.from({ length: 5 }, (_, i) => rect(-46 + i * 1.6, -7 + r() * 2, 26, 15, ['#6e2c26', '#8a6a34', '#2c4260', '#1f4a3a', '#a48a5a'][i], { radius: 1 })), circle(34, 1, 8, BRASS_LO), circle(34, 1, 6, BRASS), circle(34, 1, 3, BRASS_HI)], '#4a2f22')]);
}
const wardrobe = () => prop('wardrobe', [shade(-78, -18, 162, 46),
    block(0, 0, 108, [rect(-76, -21, 152, 42, OAK)], OAK, { facade: { bays: { width: 38 }, piers: [{ width: 2, from: 8, to: 104, fill: OAK_LO }], bands: [{ from: 0, to: 8, fill: OAK_LO }, { from: 56, to: 58, fill: OAK_LO }, { from: 102, to: 108, fill: OAK_HI }], panels: [{ width: 5, height: 14, at: 46, fill: BRASS }] } }),
    block(1, 108, 5, [rect(-80, -23, 160, 48, OAK_LO, { radius: 2 }), rect(-78, -21, 156, 44, OAK_HI, { radius: 1.5 }), rect(-70, -14, 140, 30, OAK)], OAK_HI),
    block(2, 113, 16, [rect(-58, -10, 48, 26, '#5e3320', { radius: 4 }), rect(-50, -10, 4, 26, BRASS_LO), rect(-22, -10, 4, 26, BRASS_LO), rect(14, -8, 40, 22, '#2c4260', { radius: 11 })], '#3a2114')]);
const radiator = () => prop('radiator', [shade(-42, -7, 88, 22), block(0, 5, 34, Array.from({ length: 11 }, (_, i) => rect(-40 + i * 7.4, -8, 5.4, 16, CREAM_HI, { radius: 2 })), CREAM_LO), block(1, 0, 5, [-36, 32].map(x => rect(x, -6, 4, 12, CREAM_LO)), CREAM_LO), block(2, 39, 1, [rect(-41, -2, 82, 4, CREAM), circle(44, 0, 3.6, BRASS)], CREAM_LO)]);
const tub = () => prop('tub', [shade(-80, -34, 168, 80, 34),
    block(0, 0, 8, [[-56, -24], [56, -24], [-56, 24], [56, 24]].map(([x, y]) => circle(x, y, 7, BRASS)), BRASS_LO),
    block(1, 8, 27, [rect(-76, -35, 152, 70, ENAMEL, { radius: 34 })], ENAMEL_LO),
    block(2, 35, 4, [rect(-80, -39, 160, 78, ENAMEL_LO, { radius: 38 }), rect(-79, -38, 158, 76, '#f6f4ec', { radius: 37 }), rect(-70, -29, 140, 58, '#a9b4b2', { radius: 28 }), rect(-67, -24, 136, 52, '#c6d0cd', { radius: 25 }), rect(-60, -18, 124, 42, '#dbe2df', { radius: 20 }), circle(48, 2, 4, BRASS_LO), circle(48, 2, 2.4, INK)], '#d6d3c8'),
    block(3, 39, 13, [rect(70, -3, 16, 6, BRASS, { radius: 3 }), circle(80, -14, 5, BRASS), circle(80, 14, 5, BRASS), circle(80, -14, 2, '#f6f4ec'), circle(80, 14, 2, '#f6f4ec')], BRASS_LO)]);
const basin = () => prop('basin', [shade(-30, -16, 66, 48, 14), block(0, 0, 36, [rect(-11, -10, 22, 22, ENAMEL, { radius: 6 })], ENAMEL_LO, { cover: false }),
    block(1, 36, 8, [rect(-34, -22, 68, 46, ENAMEL_LO, { radius: 10 }), rect(-33, -21, 66, 44, '#f6f4ec', { radius: 9 }), rect(-24, -10, 48, 28, '#a9b4b2', { radius: 13 }), rect(-22, -7, 44, 24, '#d3dbd8', { radius: 11 }), circle(0, 5, 2.6, BRASS_LO), rect(-31, 6, 5, 9, '#d9a08c', { radius: 2 })], ENAMEL_LO),
    block(2, 44, 11, [rect(-2.5, -17, 5, 14, BRASS, { radius: 2 }), circle(-13, -15, 4, BRASS), circle(13, -15, 4, BRASS)], BRASS_LO)]);
const toilet = () => prop('toilet', [shade(-22, -20, 50, 66, 14), block(0, 0, 21, [rect(-13, -6, 26, 38, ENAMEL, { radius: 12 })], ENAMEL_LO),
    block(1, 21, 4, [rect(-19, -8, 38, 50, OAK_LO, { radius: 18 }), rect(-18, -7, 36, 48, OAK, { radius: 17 }), rect(-14, -2, 28, 38, OAK_HI, { radius: 13 })], OAK_LO),
    block(2, 21, 30, [rect(-24, -28, 48, 19, ENAMEL, { radius: 4 })], ENAMEL_LO), block(3, 51, 3, [rect(-26, -30, 52, 23, ENAMEL_LO, { radius: 5 }), rect(-25, -29, 50, 21, '#f6f4ec', { radius: 4 }), circle(0, -18, 4, BRASS)], ENAMEL_LO)]);
const mat = () => ({ kind: 'decoration', look: { layer: -50 }, components: [{ name: 'mat', layers: [{ layer: 0, height: 0, thickness: '1 cm', solid: false, steps: [rect(-48, -26, 100, 58, 'rgba(6,3,0,0.28)', { radius: 5, blur: 3 }), rect(-50, -29, 100, 58, GREEN, { radius: 4 }), rect(-44, -23, 88, 46, null, { stroke: '#e2d9c2', line_width: 2.4 }), rect(-37, -16, 74, 32, GREEN_HI, { radius: 2 })] }] }] });
const post = () => prop('bay_post', [block(0, 0, 98, [circle(0, 0, 6.5, CREAM)], CREAM), block(1, 98, 22, [circle(0, 0, 8, '#3a3128')], CREAM)], { bounds: 'circle' });

const sizes = [...new Set(SIDES.map(s => Math.round(s.length)))], short = L => L - 26;
export const flat = { ...Object.fromEntries(sizes.flatMap(L => [[`bay_pane_${L}`, pane(L)], [`window_seat_${L}`, seat(short(L))]])), bay_post: post(), bookcase: bookcase(), wardrobe: wardrobe(), radiator: radiator(), tub: tub(), basin: basin(), toilet: toilet(), bath_mat: mat() };
// (built in, so they throw no lamp's shadow: over themselves it would be)
for (const t of Object.values(flat)) if (t.kind === 'prop') t.blocks_light = false;

// ----- Floors -----
const texture = (size, base, steps) => ({ kind: 'texture', size, base, values: {}, steps });
const checker = texture([80, 80], '#b3ab96', [rect(0, 0, 80, 80, '#b3ab96'), rect(0, 0, 40, 40, '#2c5242'), rect(40, 40, 40, 40, '#2c5242'), ...[0, 40].flatMap(v => [line([[v, 0], [v, 80]], 'rgba(20,16,10,0.45)', 1.2), line([[0, v], [80, v]], 'rgba(20,16,10,0.45)', 1.2)]), line([[44, 12], [60, 6], [76, 15]], 'rgba(120,110,90,0.35)', 1), line([[4, 60], [18, 70], [36, 64]], 'rgba(120,110,90,0.35)', 1)]);
const mosaic = texture([28, 28], '#d9d6ca', [rect(0, 0, 28, 28, '#a7a497'), poly([[8, .7], [20, .7], [27.3, 8], [27.3, 20], [20, 27.3], [8, 27.3], [.7, 20], [.7, 8]], '#b9b8ae'), ...[[0, 0], [28, 0], [0, 28], [28, 28]].map(([x, y]) => poly([[x - 6, y], [x, y - 6], [x + 6, y], [x, y + 6]], '#2a332f'))]);
const pattern = (id, x, y) => ({ type: 'pattern', texture: `ashgrove_unit:${id}`, offset: [x, y] });
const inlay = (x, y, w, h, d) => [rect(x + d, y + d, w - d * 2, h - d * 2, null, { stroke: '#3c2814', line_width: 7 }), rect(x + d, y + d, w - d * 2, h - d * 2, null, { stroke: BRASS_LO, line_width: 1.4 })];
function star(x, y, R) { const out = [circle(x, y, R + 8, '#3c2814'), circle(x, y, R + 5, null, { stroke: BRASS_LO, line_width: 1.6 }), circle(x, y, R, '#6e5a3e')]; for (const [turn, r, a, b] of [[pi / 4, .74, '#4a3018', '#6e4e2c'], [0, .96, '#2c1c0e', '#a08c66']]) for (let k = 0; k < 4; k++) { const t = turn + k * half, p = (r, t) => [x + Math.cos(t) * r * R, y + Math.sin(t) * r * R]; out.push(poly([[x, y], p(r, t), p(.24, t + pi / 4)], a), poly([[x, y], p(r, t), p(.24, t - pi / 4)], b)); } return [...out, circle(x, y, R * .09, BRASS)]; }
const dusk = (x, y, w, h, from, to) => rect(x, y, w, h, { type: 'linear', from, to, stops: [[0, 'rgba(10,6,2,0.4)'], [1, 'rgba(10,6,2,0)']] });
const group = steps => ({ shape: 'group', x: 0, y: 0, steps });
const [LX, LR, BX, BR, KITCHEN_Y, BATH_Y, HALL_X] = [10, 900, 910, 1350, 640, 600, 480];
const floors = [rect(0, FRONT - 10, W, H - FRONT + 10, INK),
    poly([[BAY[0][0] + 5, FRONT], ...BAY, [BAY.at(-1)[0] - 5, FRONT]], pattern('oak', LX, FRONT)), rect(LX, FRONT, LR - LX, H - FRONT - 10, pattern('oak', LX, FRONT)), rect(BX, FRONT, BR - BX, BATH_Y - FRONT, pattern('oak', BX, FRONT)),
    rect(LX, KITCHEN_Y + 10, 460, H - KITCHEN_Y - 20, pattern('checker', LX, KITCHEN_Y + 10)), rect(BX, BATH_Y + 10, BR - BX, H - BATH_Y - 20, pattern('mosaic', BX, BATH_Y + 10)),
    rect(LR, 440, 10, 70, OAK_LO), rect(LR, 700, 10, 70, OAK_LO), rect(1230, BATH_Y, 70, 10, OAK_LO), rect(150, KITCHEN_Y, 180, 10, OAK_LO), rect(610, H - 10, 160, 10, OAK_LO),
    group([...inlay(LX, FRONT, LR - LX, KITCHEN_Y - FRONT, 34), ...inlay(BX, FRONT, BR - BX, BATH_Y - FRONT, 30), rect(BX + 16, BATH_Y + 26, BR - BX - 32, H - BATH_Y - 52, null, { stroke: '#2a332f', line_width: 5 })]), group(star(690, 806, 62)),
    dusk(LX, FRONT, MID - 190 - LX, 14, [0, FRONT], [0, FRONT + 14]), dusk(MID + 190, FRONT, LR - MID - 190, 14, [0, FRONT], [0, FRONT + 14]), dusk(BX, FRONT, BR - BX, 14, [0, FRONT], [0, FRONT + 14]), dusk(BX, BATH_Y + 10, BR - BX, 14, [0, BATH_Y + 10], [0, BATH_Y + 24]), dusk(LX, KITCHEN_Y + 10, 460, 14, [0, KITCHEN_Y + 10], [0, KITCHEN_Y + 24]), dusk(LX, FRONT, 12, H - FRONT, [LX, 0], [LX + 12, 0])];

// ----- Walls -----
const mirror = (w, h) => [rect(-w / 2, 0, w, h, BRASS_LO), rect(-w / 2 + 1.5, 1.5, w - 3, h - 3, BRASS), rect(-w / 2 + 5, 5, w - 10, h - 10, '#6f8488'), poly([[-w / 2 + 5, 5], [-w / 2 + 5 + w * .3, 5], [w * .1, h - 5], [-w * .2, h - 5]], 'rgba(235,245,245,0.28)')];
const wall_look = { ...sky, material: 'surfaces:plaster', sides: 'surfaces:plaster_face', height: 120, layer: 10, facade: { bays: { width: 74 }, piers: [{ width: 3, from: 12, to: 40, fill: CREAM_LO }],
    bands: [{ from: 0, to: 9, fill: CREAM_LO }, { from: 9, to: 44, fill: CREAM }, { from: 12, to: 13.2, fill: CREAM_LO }, { from: 39, to: 40.2, fill: CREAM_LO }, { from: 44, to: 48, fill: CREAM_HI }, { from: 48, to: 101, fill: SAGE }, { from: 101, to: 103, fill: BRASS_LO }, { from: 103, to: 120, fill: CREAM }, { from: 112, to: 114, fill: CREAM_LO }] },
    panels: { window: { use: 'ashgrove:hall_window' }, overmantel: hung(128, 48, 66, BRASS, mirror(128, 48)), glass: hung(50, 56, 50, BRASS, mirror(50, 56)) } };
const box = (x, y, w, h) => ({ x, y, w, h });
const walls = [box(0, FRONT - 10, MID - 195, 10), box(MID + 195, FRONT - 10, W - MID - 195, 10), box(MID - 200, 186, 10, FRONT - 186 - 10), box(MID + 190, 186, 10, FRONT - 186 - 10), box(0, FRONT, 10, H - FRONT), box(BR, FRONT, 10, H - FRONT), box(10, H - 10, 600, 10), box(770, H - 10, BR - 770, 10),
    box(LR, FRONT, 10, H - FRONT - 10), box(BX, BATH_Y, BR - BX, 10), box(LX, KITCHEN_Y, 140, 10), box(330, KITCHEN_Y, 150, 10), box(HALL_X - 10, KITCHEN_Y + 10, 10, H - KITCHEN_Y - 20)];
const door = (x, y, w, h, orientation, rooms) => ({ x, y, w, h, type: 'hinged', color: '#4a3320', orientation, rooms, hingeSide: 'left' });

// The Ashgrove's kitchen: 949's fittings in its own green and marble
const green = { look: { values: { walnut: '#2c5a48', walnut_hi: '#3d7560', quartz: '#e4e2da', quartz_lo: '#aeaa9e', vein: 'rgba(90,96,92,0.38)' } } }, cook = { look: { values: { enamel: '#2c5a48' } } };
const placements = [
    ...SIDES.map(s => at(`ashgrove:bay_pane_${Math.round(s.length)}`, ...s.mid, s.turn)), ...BAY.map(([x, y]) => at('ashgrove:bay_post', x, y)), ...SIDES.map(s => at(`ashgrove:window_seat_${Math.round(s.length)}`, ...inward(s, 27), s.turn)),
    at('ashgrove:hearth', 210, FRONT + 28), at('ashgrove:bookcase', 25, 350, -half), at('ashgrove:bookcase', 25, 560, -half), at('ashgrove:radiator', 846, FRONT + 12),
    at('ashgrove:wardrobe', BX + 23, 330, -half), at('ashgrove:radiator', 1125, FRONT + 12),
    at('kitchen:kitchen_fridge', 48, H - 43), at('kitchen:kitchen_sink', 125, H - 36, 0, green), at('kitchen:kitchen_counter_20', 190, H - 36, 0, green), at('kitchen:kitchen_gas_range', 242, H - 37, 0, cook), at('kitchen:kitchen_counter_112', 340, H - 36, 0, green), at('kitchen:kitchen_counter_60', 426, H - 36, 0, green),
    at('ashgrove:basin', 1000, BATH_Y + 34), at('ashgrove:toilet', 1120, BATH_Y + 42), at('ashgrove:tub', 1180, H - 62), at('ashgrove:bath_mat', 1160, 842), at('ashgrove:radiator', 1336, 760, half),
    ...[[345, FRONT], [382, FRONT], [955, FRONT], [1318, FRONT], [1064, BATH_Y + 10], [60, KITCHEN_Y + 10], [420, KITCHEN_Y + 10]].filter(([x]) => x !== 382).map(([x, y]) => at('lamps:twin_sconce', x, y, half)),
    ...[[LR, 300], [LR, 590], [LR, 880], [BR, 460], [BR, 880]].map(([x, y]) => at('lamps:twin_sconce', x, y, pi)), at('lamps:twin_sconce', HALL_X, 740), at('lamps:twin_sconce', LX, 720), at('lamps:twin_sconce', BX, 880)];
const lights = [lamp(0, 300, 370, 460, '#ffe2c0', .8), lamp(1, 640, 430, 460, '#ffe2c0', .75), lamp(2, 600, 190, 230, '#ffe6c8', .45), lamp(3, 840, 540, 320, '#ffe2c0', .55), lamp(4, 690, 800, 340, '#ffe6c8', .75), lamp(5, 240, 800, 400, '#fff0dc', .7), lamp(6, 1110, 400, 420, '#ffe0bc', .8), lamp(7, 1130, 780, 400, '#fff4e4', .6)];
const map = { kind: 'map', home: 'The Ashgrove', audio: { reverb: 'sounds:reverb_room', footsteps: 'sounds:footsteps', doors: { hinged: { open: 'sounds:swing_wood_open', shut: 'sounds:swing_wood_shut' } }, rooms: { bathroom: { reverb: 'sounds:reverb_bathroom', floor: 'marble' }, kitchen: { floor: 'marble' } }, floor: 'wood' },
    height_view: { eye: 600, lean: 1 }, label: 'The Ashgrove | Home', setting: 'interior', switches: { lighting: true }, night: { tint: 'rgba(24,14,22,0.88)', wall_light: .6, top_light: { count: 3, height: 75 } }, lights, size: [W, H], spawn: [690, 890], floors, wall_look, wall_style: { fill: '#4a3a2c', stroke: 'rgba(201,164,87,0.55)' }, walls,
    wall_panels: [{ x: 146, y: FRONT - 2, w: 128, h: 6, panels: ['overmantel'] }, { x: 975, y: BATH_Y + 8, w: 50, h: 6, panels: ['glass'] }, ...[1020, 1230].map(x => ({ x: x - 46, y: FRONT - 2, w: 92, h: 6, panels: ['window'] })), ...[455, 800].map(y => ({ x: 6, y: y - 46, w: 6, h: 92, panels: ['window'] })), { x: BR - 2, y: 304, w: 6, h: 92, panels: ['window'] }],
    door_look: { height: 100, jamb_height: 120, layer: 10 }, doors: [door(LR, 440, 10, 70, 'V', ['main_room', 'bedroom']), door(LR, 700, 10, 70, 'V', ['hall', 'bathroom']), door(1230, BATH_Y, 70, 10, 'H', ['bedroom', 'bathroom'])],
    rooms: { main_room: { rects: [box(LX, FRONT, LR - LX, KITCHEN_Y - FRONT), box(MID - 145, 106, 290, FRONT - 106), box(MID - 185, 186, 370, FRONT - 186)], type: 'indoor', label: 'Living Room', fill: .5 }, hall: { x: HALL_X, y: KITCHEN_Y, w: LR - HALL_X, h: H - KITCHEN_Y - 10, type: 'indoor', label: 'Hall', fill: .5 }, kitchen: { x: LX, y: KITCHEN_Y + 10, w: 460, h: H - KITCHEN_Y - 20, type: 'indoor', label: 'Kitchen', fill: .56 }, bedroom: { x: BX, y: FRONT, w: BR - BX, h: BATH_Y - FRONT, type: 'indoor', label: 'Bedroom', fill: .56 }, bathroom: { x: BX, y: BATH_Y + 10, w: BR - BX, h: H - BATH_Y - 20, type: 'indoor', label: 'Bathroom', fill: .62 } },
    room_links: [{ rooms: ['main_room', 'hall'], openness: 1 }, { rooms: ['main_room', 'kitchen'], openness: .7 }], markers: { transition: { label: true, label_side: 'below' } },
    triggers: [{ x: 610, y: H - 40, w: 160, h: 40, role: 'transition', authored_id: 'exit_0', data: { target: 'ashgrove_lobby', label: 'Down to Lobby', also: { target: 'sdc', label: 'Exit to City', arrive: [21700, 24448, half] } } }],
    landmarks: { door: [690, 940], bay: [MID, 170], hearth: [210, 330], kitchen: [240, 860] }, camera_bounds: { top: -360, bottom: H + 50 }, nav_props: 'all',
    views: [{ map: 'sdc', from: [18800, 24360, 5800, 1800], eye: [21700, 24440], at: [MID, 40], scale: .3, turn: 180, window: [0, -360, W, FRONT - 10 + 360], covered: [[MID - 225, 140, 450, 100], [MID - 185, 100, 370, 40], [MID - 115, 55, 230, 45]], parallax: .35 }], placements };
const resources = { oak: parquet(['#6f6147', '#675941', '#786a4f', '#5f523b'], '#695b43'), checker, mosaic };
export const writeUnit = () => writeMap('ashgrove_unit', 'The flat in the Ashgrove, ours, written by tools/ashgrove-unit.mjs (run tools/ashgrove.mjs): a prewar home behind the carved bay, over Foundry Rd. What is built in is here; the rest she brings.', resources, map);
