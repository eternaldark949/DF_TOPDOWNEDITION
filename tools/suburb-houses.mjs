// THE SUBURB'S HOUSES: writes src/game/data/libraries/suburb.json, the houses of Darklands' gated suburb, after classic's
// SuburbHouse (reference/classic/buildings/suburb-house.js) rebuilt at real size against people (50 units a metre, a
// storey 2.8 m, a front door 2.1 m): one engine:building of components, its walls dressed by facades, its roofs sloped
// layers. Run: node tools/suburb-houses.mjs
//
// The draw order of what is over the eaves comes from each layer's height at its own origin, so a sloped part's origin
// is set at its low edge: attic walls (290), the main roof (304), the front gable's walls (305), its roof (307), chimney.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/suburb.json');
const round = v => Math.round(v * 100) / 100;
const tidy = v => typeof v === 'number' ? round(v) : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v;
const rect = (x, y, width, height, fill, more = {}) => ({ shape: 'rectangle', x, y, width, height, fill, ...more });
const poly = (points, fill, more = {}) => ({ shape: 'polygon', points, fill, ...more });
const line = (points, stroke, line_width, more = {}) => ({ shape: 'line', points, stroke, line_width, ...more });
const oval = (x, y, radius_x, radius_y, fill, more = {}) => ({ shape: 'ellipse', x, y, radius_x, radius_y, fill, ...more });
function random(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ----- The plan, in world units: the origin is the middle of the house, its front to the south (+y) -----
const W = 600, D = 420, FOOT = 24, STOREY = 140, WALL = 290;
const PITCH = .75, RIDGE = 461, SKIN = 6, OVER = 14;              // the main roof: 37 degrees, its ridge 9.2 m up
const GABLE = { half: 110, pitch: 1.1, ridge: 425, front: 216 };  // the steep gable over the front door
const PORCH = { half: 170, depth: 125, height: 138 };
const GARAGE = { width: 300, depth: 330, y: 25, wall: 160, pitch: .5, over: 14 };
const LOT = { left: -400, right: 700, back: -560, front: 620 };
const hx = W / 2, hy = D / 2;

// A record several parts of a house share, kept once as a `part`: returns what stands for it, with its own fields over it.
const PARTS = {};
const part = (id, record, over) => { PARTS[id] = { kind: 'part', ...record }; return { use: id, ...over }; };

// ----- Walls -----
const siding = (top, from = FOOT) => { const out = []; for (let z = from + 14; z < top - 6; z += 14) out.push({ from: z, to: z + 1.8, fill: '$groove' }); return out; };
const brick = height => [{ from: 0, to: height, fill: '$brick' }, ...[6, 12, 18].filter(z => z < height).map(z => ({ from: z, to: z + 1, fill: '$mortar' })), { from: height, to: height + 3, fill: '$trim' }];
const corners = top => [{ width: 18, from: FOOT + 3, to: top, fill: '$trim' }];

// A sash window between shutters (100 wide with them, its drawing's y down from its top): dark, boarded or lit
const PANE = { w: 46, h: 76 };
function sash(kind) {
    const { w, h } = PANE, l = -w / 2, out = [];
    for (const x of [l - 27, w / 2 + 7]) {
        out.push(rect(x, -2, 20, h + 4, '$shutter'));
        for (let y = 6; y < h - 2; y += 8) out.push(rect(x + 3, y, 14, 1.6, 'rgba(255,255,255,0.09)'));
    }
    out.push(rect(l - 6, -9, w + 12, 9, '$trim'), poly([[l - 6, -9], [0, -19], [w / 2 + 6, -9]], '$trim'));   // the head, a low peak
    out.push(rect(l - 5, 0, w + 10, h, '$trim'), rect(l - 9, h, w + 18, 7, '$trim'), rect(l - 9, h + 7, w + 18, 3, 'rgba(0,0,0,0.3)'));
    if (kind === 'boarded') {
        out.push(rect(l, 0, w, h, '#0d0f11'));
        for (const [y, a] of [[8, 3], [27, -4], [45, 2], [62, -2]]) out.push(poly([[l - 7, y + a], [w / 2 + 7, y - a], [w / 2 + 7, y - a + 11], [l - 7, y + a + 11]], y === 27 ? '#7a664e' : '#6a5742', { stroke: 'rgba(0,0,0,0.5)', line_width: 1 }));
        return out;
    }
    if (kind === 'dark') out.push(rect(l, 0, w, h, '$glass'), poly([[l, 0], [w / 2 - 8, 0], [l, h * .7]], 'rgba(150,175,195,0.13)'), rect(l, 0, 9, h, 'rgba(200,196,182,0.10)'), rect(w / 2 - 9, 0, 9, h, 'rgba(200,196,182,0.10)'));   // glass, and curtains hanging still
    else {
        const [hi, lo] = kind === 'tv' ? ['$tv_hi', '$tv_lo'] : ['$lit_hi', '$lit_lo'];
        out.push(rect(l, 0, w, h, lo), rect(l, h * .3, w, h * .5, hi), rect(l, 0, 10, h, 'rgba(60,30,10,0.35)'), rect(w / 2 - 10, 0, 10, h, 'rgba(60,30,10,0.35)'));
    }
    out.push(rect(l, h / 2 - 2, w, 4, '$trim'), rect(-1.3, 0, 2.6, h, '$trim'));
    return out;
}
const DARK = sash('dark'), darkWindow = over => part('dark_window', { width: 100, height: PANE.h, detail: 7, fill: '$glass', steps: DARK }, over);
const windows = (storey, at = 40) => {
    const base = { width: 100, height: PANE.h, at, storeys: [storey] }, k = storey ? 'up' : 'low';
    return [
        darkWindow({ at, storeys: [storey], spots: storey ? UP : LOW }),
        { ...base, steps: sash('boarded'), detail: 7, fill: '#6a5742', spots: `$boarded_${k}` },
        darkWindow({ at, storeys: [storey], lit_steps: sash('lit'), lit_fill: '$lit_hi', lit: 1, spots: `$lit_${k}`, emits: { strength: .05, reach: 70, color: '#ffb866' } }),
        ...(storey ? [darkWindow({ at, storeys: [storey], lit_steps: sash('tv'), lit_fill: '$tv_hi', lit: 1, spots: '$tv_up', emits: { strength: .05, reach: 70, color: '#8fb4ff' } })] : [])
    ];
};
// Where the windows hang (the garage's side has none below): four across the front and back, two on each end
const UP = [[-225, hy], [-75, hy], [75, hy], [225, hy], [-225, -hy], [-75, -hy], [75, -hy], [225, -hy], [-hx, -115], [-hx, 115], [hx, -115], [hx, 115]];
const LOW = '$windows_low';
const lowWindows = side => [[-225, hy], [-105, hy], [105, hy], [225, hy], [-225, -hy], [-75, -hy], [75, -hy], [225, -hy], [-side * hx, -115], [-side * hx, 115]];

// A pointed arch's outline: a box `w` wide, straight up to `spring` above its foot, meeting at `h`; y down from its top
function arch(w, h, spring, inset = 0) {
    const a = w / 2 - inset, foot = h, s = h - spring, tip = inset * 1.3, out = [[-a, foot], [-a, s]];
    for (let i = 1; i < 6; i++) { const t = i / 6; out.push([-a * Math.cos(t * Math.PI / 2) ** .8, s + (tip - s) * Math.sin(t * Math.PI / 2) ** 1.1]); }
    out.push([0, tip]); return [...out, ...out.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
}
function door(lit) {
    const h = 128, glass = lit ? '$lit_lo' : '$glass';
    return [
        poly(arch(82, h + 14, 96), '$trim'), poly(arch(82, h + 14, 96, 6), 'rgba(0,0,0,0.18)'),
        poly(arch(66, h + 6, 96), glass),                                                           // the fanlight, pointed
        line([[-14, 34], [0, 9], [14, 34]], '$trim', 2.4), line([[0, 7], [0, 34]], '$trim', 2),
        rect(-34, 33, 68, 6, '$trim'), rect(-34, 39, 9, h - 25, '$trim'), rect(25, 39, 9, h - 25, '$trim'),
        rect(-25, 39, 50, h - 25, '$door'),
        ...[[-19, 46, 30], [3, 46, 30], [-19, 86, 40], [3, 86, 40]].flatMap(([x, y, t]) => [rect(x, y, 16, t, 'rgba(0,0,0,0.28)'), rect(x + 1.5, y + 1.5, 13, t - 3, '$door')]),
        { shape: 'circle', x: 0, y: 66, radius: 4, stroke: '#a8894a', line_width: 1.6 }, { shape: 'circle', x: 19, y: 92, radius: 2.4, fill: '#c9a85a' }
    ];
}
const body = side => ({
    name: 'house', at: [0, 0], layers: [
        { layer: 0, height: 0, thickness: WALL, steps: [rect(-hx, -hy, W, D, '$roof_lo')], sides: '$siding', facade: {
            storeys: { from: FOOT, height: STOREY - 5, count: 2 }, bays: { width: 480 }, bands: [...brick(FOOT), ...siding(WALL), { from: 150, to: 160, fill: '$trim' }, { from: 160, to: 162, fill: 'rgba(0,0,0,0.25)' }], piers: corners(WALL),
            panels: [...windows(0), ...windows(1), { width: 82, height: 142, at: -18, storeys: [0], faces: ['south'], spots: [[0, hy]], steps: door(false), lit_steps: door(true), lit: '$fanlight', detail: 5, fill: '$door' }] } }
    ]
});

// Half of a gable's wall: a triangle whose tall side is on the left or the right, boarded, its rake trimmed
function halfGable(run, rise, foot, tall, art = []) {
    const s = tall === 'right' ? 1 : -1, X = u => s * (u - run / 2), top = foot + rise;             // u: from the low end to the tall one
    const out = [];
    for (let z = 8; z < top - 4; z += 14) { const u = Math.max(0, (z - foot) / rise * run); if (run - u > 6) out.push(poly([[X(u), top - z], [X(run), top - z], [X(run), top - z - 1.8], [X(u), top - z - 1.8]], '$groove')); }
    out.push(poly([[X(0), rise], [X(run), 0], [X(run), 13], [X(0), rise + 13]], '$trim'));
    return [...out, ...art.map(([points, fill]) => poly(points.map(([x, y]) => [X(run) + (tall === 'right' ? -x : x), y]), fill))];
}
const halfArch = (w, h, spring, y, inset = 0) => { const pts = arch(w, h, spring, inset); return pts.slice(pts.length / 2 | 0).map(([x, yy]) => [Math.abs(x), y + yy]).concat([[0, y + h]]); };
function attic() {
    const rise = RIDGE - WALL - 13.5, vent = [[halfArch(40, 62, 34, 42), '$trim'], [halfArch(40, 62, 34, 42, 6), '#121417']];
    const layer = (n, front) => ({ layer: n, height: WALL, thickness: 13.5, slope: [0, front ? -PITCH : PITCH], steps: [rect(-hx, front ? -hy : 0, W, hy, '$roof_lo')], sides: '$siding',
        facade: { bays: { width: hy }, bands: [{ from: 0, to: 13.5, fill: '$trim', faces: [front ? 'south' : 'north'] }], panels: ['east', 'west'].map(face => { const tall = (face === 'east') === front ? 'right' : 'left'; return part(`gable_boards_${tall}`, { width: hy, height: rise + 13.5, at: 0, steps: halfGable(hy, rise, 13.5, tall, vent) }, { faces: [face], spots: [[face === 'east' ? hx : -hx, front ? -hy / 2 : hy / 2]] }); }) } });
    return [{ name: 'attic_front', at: [0, hy], layers: [layer(0, true)] }, { name: 'attic_back', at: [0, -hy], layers: [layer(0, false)] }];
}

// ----- Roofs: one tilted plane each, its shingles' courses along the eaves -----
const shingles = across => ({ type: 'pattern', texture: 'suburb:shingles', values: { slate: '$roof', dark: '$roof_lo', light: '$roof_hi' }, ...(across ? { rotation: 1.5708 } : {}) });
function plane(name, at, height, slope, points, { across = false, shade = 0, trims = [], marks = [] } = {}) {
    return { name, at, layers: [{ layer: 0, height, thickness: 0, solid: false, cover: true, slope, steps: [poly(points, shingles(across)), ...(shade ? [poly(points, shade > 0 ? `rgba(0,0,0,${shade})` : `rgba(210,220,235,${-shade})`)] : []), ...marks, ...trims.map(([a, b, w = 7, fill = '$trim']) => line([a, b], fill, w))] }] };
}
const stains = (seed, n, x, y, w, h) => { const r = random(seed); return Array.from({ length: n }, () => oval(x + r() * w, y + r() * h, 18 + r() * 38, 7 + r() * 13, r() < .55 ? `rgba(74,84,46,${round(.16 + r() * .14)})` : `rgba(14,14,16,${round(.14 + r() * .12)})`)); };
function roofs() {
    const Y = hy + OVER, X = hx + OVER + 2, top = RIDGE + SKIN, at = 216.5, h = top - PITCH * at;
    const half = GABLE.half, G = GABLE.half + 18, gt = GABLE.ridge + SKIN, back = z => (top - z) / PITCH, gh = gt - GABLE.pitch * 113;
    const side = s => plane(s < 0 ? 'gable_roof_west' : 'gable_roof_east', [s * 113, 0], gh, [-s * GABLE.pitch, 0],
        [[-s * 113, back(gt)], [-s * 113, GABLE.front + 9], [s * (G - 113), GABLE.front + 9], [s * (G - 113), back(gt - GABLE.pitch * G)]], { across: true, shade: s < 0 ? -.05 : .16,
            trims: [[[-s * 113, GABLE.front + 6], [s * (G - 113), GABLE.front + 6], 8], [[-s * 113, back(gt)], [-s * 113, GABLE.front + 9], 5, '$ridge']] });
    const wall = s => ({ name: s < 0 ? 'gable_west' : 'gable_east', at: [s * half, 0], layers: [{ layer: 0, height: 305, thickness: 1, slope: [-s * GABLE.pitch, 0], steps: [rect(s < 0 ? 0 : -half, 170, half, GABLE.front - 170, '$roof_lo')], sides: '$siding',
        facade: { bays: { width: half }, panels: [{ width: half, height: half * GABLE.pitch, at: 0, faces: ['south'], spots: [[-s * half / 2, GABLE.front]], ...gableWindow(s) }] } }] });
    return [
        plane('roof_back', [0, -at], h, [0, PITCH], [[-X, at], [X, at], [X, at - Y], [-X, at - Y]], { shade: -.05, trims: [[[-X + 3, at], [-X + 3, at - Y]], [[X - 3, at], [X - 3, at - Y]], [[-X, at - Y + 2], [X, at - Y + 2], 5]], marks: stains(11, 6, -hx + 30, at - Y + 20, W - 60, 180) }),
        plane('roof_front', [0, at], h, [0, -PITCH], [[-X, -at], [X, -at], [X, Y - at], [-X, Y - at]], { shade: .1, trims: [[[-X + 3, -at], [-X + 3, Y - at]], [[X - 3, -at], [X - 3, Y - at]], [[-X, Y - at - 2], [X, Y - at - 2], 5], [[-X, -at + 2], [X, -at + 2], 7, '$ridge']], marks: stains(7, 7, -hx + 30, -at + 30, W - 60, 170) }),
        wall(-1), wall(1), side(-1), side(1)
    ];
}
// The attic window in the front gable, a pointed arch with a mullion, half on each half of the gable
function gableWindow(s) {
    const rise = GABLE.half * GABLE.pitch, art = lit => [[halfArch(46, 66, 36, 38), '$trim'], [halfArch(46, 66, 36, 38, 6), lit ? '$lit_lo' : '$glass'], [[[0, 40], [1.6, 40], [1.6, 104], [0, 104]], '$trim'], [[[0, 72], [17, 72], [17, 75], [0, 75]], '$trim']];
    return { steps: halfGable(GABLE.half, rise, 0, s < 0 ? 'right' : 'left', art(false)), lit_steps: halfGable(GABLE.half, rise, 0, s < 0 ? 'right' : 'left', art(true)), lit: '$attic_lit' };
}

// ----- The chimney, the finials, the porch, the garage -----
const chimney = side => ({ name: 'chimney', at: [-side * 215, 0], layers: [
    { layer: 0, height: 425, thickness: 100, solid: false, steps: [rect(-26, -34, 52, 68, '$brick')], sides: '$brick', facade: { bays: { width: 17 }, bands: Array.from({ length: 15 }, (_, i) => ({ from: 6 + i * 6, to: 7 + i * 6, fill: '$mortar' })) } },
    { layer: 1, height: 525, thickness: 9, solid: false, steps: [rect(-31, -39, 62, 78, '#6f6960'), rect(-25, -33, 50, 66, '#57524b')], sides: '#5d574f' },
    { layer: 2, height: 534, thickness: 16, solid: false, steps: [-15, 15].flatMap(y => [{ shape: 'circle', x: 0, y, radius: 12, fill: '#5a3a2c' }, { shape: 'circle', x: 0, y, radius: 8, fill: '#0c0908' }]), sides: '#4c3025' }] });
const finial = (name, x, y, z) => ({ name, at: [x, y], layers: [
    { layer: 0, height: z, thickness: 34, solid: false, cover: false, steps: [{ shape: 'circle', x: 0, y: 0, radius: 2.6, fill: '$iron' }], sides: '$iron' },
    { layer: 1, height: z + 14, thickness: 6, solid: false, cover: false, steps: [{ shape: 'circle', x: 0, y: 0, radius: 5.5, fill: '$iron' }], sides: '$iron' }] });
function porch() {
    const { half, depth, height } = PORCH, y1 = hy + depth, slope = .2, out = [];
    for (const [i, x] of [-160, -62, 62, 160].entries()) out.push(part('porch_post', { layers: [
        { layer: 0, height: 0, thickness: 12, steps: [rect(-9, -9, 18, 18, '$trim')], sides: '$trim' }, { layer: 1, height: 12, thickness: 108, steps: [rect(-6, -6, 12, 12, '$trim')], sides: '$trim', cover: false }] }, { name: `post_${i}`, at: [x, y1 - 10] }));
    out.push({ name: 'porch_beam', at: [0, 0], layers: [{ layer: 0, height: 120, thickness: 13, solid: false, steps: [rect(-half, hy + 1, half * 2, depth - 3, '$roof_lo')], sides: '$trim', facade: { bays: { width: 20 }, bands: [{ from: 0, to: 2, fill: 'rgba(0,0,0,0.35)' }] } }] });
    out.push(plane('porch_roof', [0, y1], height, [0, -slope], [[-half - 10, -depth], [half + 10, -depth], [half + 10, 10], [-half - 10, 10]], { shade: .05, trims: [[[-half - 10, 8], [half + 10, 8], 5], [[-half - 8, -depth], [-half - 8, 10], 5], [[half + 8, -depth], [half + 8, 10], 5]] }));
    out.push({ name: 'porch_lantern', at: [58, hy + 6], layers: [{ layer: 0, height: 88, thickness: 18, solid: false, cover: false, steps: [rect(-5, -4, 10, 10, '$porch_glass', { emits: { strength: '$porch_light', color: '#ffc477' } })], sides: '$porch_glass' }, { layer: 1, height: 106, thickness: 4, solid: false, cover: false, steps: [rect(-7, -6, 14, 14, '$iron')], sides: '$iron' }] });
    return out;
}
function garage(side) {
    const { width, depth, y, wall, pitch, over } = GARAGE, gx = side * (hx + width / 2), w2 = width / 2, d2 = depth / 2, r = d2 - w2, top = wall + pitch * w2 + SKIN, e = w2 + over, eave = top - pitch * w2;
    const DW = 236, DH = 112, panels = [rect(-DW / 2 - 8, -8, DW + 16, DH + 8, '$trim'), rect(-DW / 2, 0, DW, DH, '#cfcbc0')];
    for (let row = 0; row < 4; row++) for (let i = 0; i < 8; i++) panels.push(rect(-DW / 2 + 4 + i * DW / 8, 4 + row * DH / 4, DW / 8 - 8, DH / 4 - 8, row === 0 ? '#23282c' : 'rgba(0,0,0,0.09)'));
    for (let row = 1; row < 4; row++) panels.push(rect(-DW / 2, row * DH / 4 - .8, DW, 1.6, 'rgba(0,0,0,0.3)'));
    panels.push(rect(-DW / 2, DH - 12, DW, 12, 'rgba(60,38,20,0.35)'), poly([[-70, DH], [-58, DH - 34], [-48, DH]], 'rgba(60,38,20,0.25)'));   // rust and dirt at its foot
    const inner = -side * w2, outer = side * e, hip = [y + r, y - r];
    return [
        { name: 'garage', at: [gx, y], layers: [{ layer: 0, height: 0, thickness: wall, steps: [rect(-w2, -d2, width, depth, '$roof_lo')], sides: '$siding', facade: { storeys: { from: 8, height: wall - 8, count: 1 }, bays: { width: 320 }, piers: corners(wall),
            bands: [{ from: 0, to: 12, fill: '$brick' }, { from: 12, to: 15, fill: '$trim' }, ...siding(wall, 12), { from: wall - 9, to: wall, fill: '$trim' }],
            panels: [{ width: DW + 16, height: DH, at: 0, faces: ['south'], spots: [[0, d2]], steps: panels, detail: 5, fill: '#cfcbc0' }, darkWindow({ at: 48, faces: ['east', 'west'], spots: [[-w2, 0], [w2, 0]] })] } }] },
        plane('garage_roof_back', [gx, y - r - w2], eave, [0, pitch], [[0, w2], [outer, -over], [inner, -over], [inner, 0]], { shade: -.05 }),
        plane('garage_roof_outer', [gx + side * w2, y], eave + .1, [-side * pitch, 0], [[-side * w2, -r], [-side * w2, r], [side * over, r + e], [side * over, -r - e]], { across: true, shade: side > 0 ? .06 : -.03 }),
        plane('garage_roof_inner', [gx - side * w2, y], eave + .1, [side * pitch, 0], [[side * w2, -r], [side * w2, r], [0, r + w2], [0, -r - w2]], { across: true, shade: side > 0 ? -.03 : .06 }),
        plane('garage_roof_front', [gx, y + r + w2], eave + .2, [0, -pitch], [[0, -w2], [outer, over], [inner, over], [inner, 0]], { shade: .1, trims: [[[inner, over - 2], [outer, over - 2], 5]], marks: stains(5, 2, -80, -60, 160, 50) })
    ];
}
// A dead shrub: bare twigs with a few leaves still on
function shrub(name, x, y, seed, size) {
    const r = random(seed), twigs = [], leaves = [];
    for (let i = 0; i < 13; i++) { const a = i / 13 * Math.PI * 2 + r() * .4, l = size * (.6 + r() * .5), bend = a + (r() - .5) * .7; twigs.push(line([[0, 0], [Math.cos(a) * l * .55, Math.sin(a) * l * .55], [Math.cos(bend) * l, Math.sin(bend) * l]], i % 3 ? '#4a3b2a' : '#5e4b35', 2)); }
    for (let i = 0; i < 16; i++) { const a = r() * Math.PI * 2, l = size * Math.sqrt(r()); leaves.push({ shape: 'circle', x: Math.cos(a) * l, y: Math.sin(a) * l, radius: 1.8 + r() * 2, fill: r() < .5 ? '#5b5030' : '#6d4a2a' }); }
    return { name, at: [x, y], layers: [{ layer: 0, height: 0, thickness: 0, solid: false, steps: [oval(4, 5, size * .9, size * .7, 'rgba(0,0,0,0.35)')] }, { layer: 1, height: 20, thickness: 0, solid: false, steps: twigs }, { layer: 2, height: 30, thickness: 0, solid: false, steps: leaves }] };
}
const mailbox = side => ({ name: 'mailbox', at: [-side * 62, LOT.front - 24], layers: [
    { layer: 0, height: 0, thickness: 52, cover: false, steps: [rect(-3, -3, 6, 6, '#4b3d2e')], sides: '#4b3d2e' },
    { layer: 1, height: 52, thickness: 13, cover: false, steps: [rect(-8, -14, 16, 28, '#2b2e32', { radius: 3 }), rect(-2, -14, 4, 28, 'rgba(255,255,255,0.10)')], sides: '#202327' },
    { layer: 2, height: 56, thickness: 4, solid: false, cover: false, steps: [rect(8, -6, 3, 12, '#7a1e1e')], sides: '#7a1e1e' }] });

const house = side => ({
    extends: 'engine:building', blocks_light: true, data: { label: 'House' },
    lights: [{ shape: 'point', position: [58, hy + 26], radius: 330, color: '#ffc477', intensity: '$porch_light', glow: '$porch_glow', height: 96 }],
    components: [body(side), ...attic(), ...roofs(), chimney(side), ...[['finial_west', -hx - 12], ['finial_east', hx + 12]].map(([name, x]) => part('house_ridge_finial', { layers: finial('', 0, 0, RIDGE + SKIN).layers }, { name, at: [x, 0] })), finial('finial_front', 0, GABLE.front + 5, GABLE.ridge + SKIN), ...porch(), ...garage(side),
        shrub('shrub_0', -262, hy + 36, 3, 24), shrub('shrub_1', -204, hy + 40, 8, 20), shrub('shrub_2', 204, hy + 40, 5, 21), shrub('shrub_3', side < 0 ? 262 : 258, hy + 36, 9, 24), mailbox(side)],
    look: { layer: 1, lean: 1.6, solid_body: true, values: { ...SCHEMES.ash, ...COMMON, windows_low: lowWindows(side) } }
});

// ----- The ground it stands on -----
function lot(side) {
    const r = random(41), { left, right, back, front } = LOT, L = side > 0 ? left : -right, wide = right - left, gx = side * (hx + GARAGE.width / 2), gy = GARAGE.y + GARAGE.depth / 2, steps = [], y1 = hy + PORCH.depth;
    steps.push({ shape: 'rectangle', x: L, y: back, width: wide, height: front - back, material: 'suburb:dead_lawn' });
    for (let i = 0; i < 9; i++) steps.push(oval(L + 60 + r() * (wide - 120), back + 60 + r() * (front - back - 120), 34 + r() * 60, 18 + r() * 34, 'rgba(96,84,48,0.22)'));   // where it has died off
    for (let i = 0; i < 150; i++) {                                                                                   // tufts gone long
        const x = L + 8 + r() * (wide - 16), y = back + 14 + r() * (front - back - 20), h = 7 + r() * 9;
        if (Math.abs(x) < 44 && y > hy || Math.abs(x - gx) < 135 && y > gy - 10) continue;
        steps.push(line([[x - 4, y - h * .7], [x, y], [x + 1, y - h], [x + 1, y], [x + 6, y - h * .6]], r() < .5 ? '#46522f' : '#58592f', 1.2));
    }
    // the drive, cracked, out to the street; the walk to the porch
    steps.push({ shape: 'rectangle', x: gx - 130, y: gy - 4, width: 260, height: front - gy + 4, material: 'suburb:concrete' });
    for (let y = gy + 110; y < front; y += 110) steps.push(line([[gx - 130, y], [gx + 130, y]], 'rgba(0,0,0,0.4)', 2));
    steps.push(line([[gx, gy], [gx, front]], 'rgba(0,0,0,0.3)', 1.6), line([[gx - 60, gy + 40], [gx - 34, gy + 96], [gx - 46, gy + 150], [gx - 12, gy + 214], [gx - 20, gy + 262]], 'rgba(0,0,0,0.5)', 1.8), line([[gx - 46, gy + 150], [gx - 90, gy + 186]], 'rgba(0,0,0,0.45)', 1.4));
    steps.push(oval(gx + 30, gy + 190, 38, 26, 'rgba(22,18,14,0.35)'), oval(gx + 46, gy + 204, 16, 10, 'rgba(12,10,8,0.4)'));
    steps.push({ shape: 'rectangle', x: -30, y: y1 + 26, width: 60, height: front - y1 - 26, material: 'suburb:concrete' });
    for (let y = y1 + 66; y < front; y += 52) steps.push(line([[-30, y], [30, y]], 'rgba(0,0,0,0.4)', 1.8));
    // the beds under the front windows, the porch's boards and its steps
    for (const x of [-295, PORCH.half + 8]) steps.push(rect(x, hy, 295 - PORCH.half - 8, 72, '#1d1712', { radius: 10, stroke: '#3a332a', line_width: 3 }));
    steps.push(rect(-PORCH.half, hy, PORCH.half * 2, PORCH.depth, '#5f574c'));
    for (let x = -PORCH.half + 14; x < PORCH.half; x += 14) steps.push(line([[x, hy], [x, y1]], 'rgba(0,0,0,0.32)', 1.4));
    steps.push(rect(-PORCH.half, y1 - 5, PORCH.half * 2, 5, '#7a7164'), rect(-48, y1, 96, 13, '#746b5f'), rect(-48, y1 + 11, 96, 2, 'rgba(0,0,0,0.45)'), rect(-48, y1 + 13, 96, 13, '#665e53'), rect(-48, y1 + 24, 96, 2, 'rgba(0,0,0,0.45)'));
    steps.push(rect(-30, hy + 12, 60, 30, '#3b2a22', { radius: 2 }), rect(-26, hy + 16, 52, 22, null, { stroke: '#5a4536', line_width: 1.4 }));
    return { kind: 'decoration', data: { label: 'House lot' }, look: { layer: -60 }, components: [{ name: 'ground', at: [0, 0], layers: [{ layer: 0, height: 0, thickness: 0, solid: false, cover: false, steps }] }] };
}

// ----- Its paint jobs (classic's SUBURB_SCHEMES), and what every house shares -----
const COMMON = { glass: '#14181c', groove: 'rgba(0,0,0,0.2)', brick: '#4e2e25', mortar: 'rgba(20,12,10,0.45)', iron: '#121315', lit_hi: '#ffc477', lit_lo: '#c98a45', tv_hi: '#a9c4f2', tv_lo: '#5a78b4', porch_glass: '#ffd9a0', porch_light: 1, porch_glow: .5, fanlight: 0, attic_lit: 0, lit_low: [], lit_up: [], tv_up: [], boarded_low: [], boarded_up: [] };
const SCHEMES = {
    ash: { siding: '#8f9498', trim: '#e7e4dc', shutter: '#1d2024', door: '#3b1f22', roof: '#3a3d42', roof_lo: '#2c2e33', roof_hi: '#4a4e54', ridge: '#1d1f23' },
    sage: { siding: '#7f8d7a', trim: '#e9e6da', shutter: '#20261d', door: '#5a1e1e', roof: '#463c36', roof_lo: '#342c27', roof_hi: '#574b43', ridge: '#221b17' },
    blue: { siding: '#7488a0', trim: '#ecebe4', shutter: '#161b24', door: '#2a2f45', roof: '#3b3a40', roof_lo: '#2b2a30', roof_hi: '#4b4a52', ridge: '#1b1a1f' },
    cream: { siding: '#c9bc9c', trim: '#f2efe6', shutter: '#2b2621', door: '#1f3324', roof: '#4a3b32', roof_lo: '#372b24', roof_hi: '#5c4a3f', ridge: '#241b16' }
};
const dead = { porch_light: 0, porch_glow: 0, porch_glass: '#3a352c' };
const LOOKS = [
    { ...SCHEMES.ash, lit_low: [[-225, hy]], fanlight: 1 },
    { ...SCHEMES.sage, ...dead, boarded_low: [[-225, hy], [105, hy], [225, hy]], boarded_up: [[-75, hy], [-225, -hy]] },
    { ...SCHEMES.blue, tv_up: [[225, hy]] },
    { ...SCHEMES.cream, attic_lit: 1 },
    { ...SCHEMES.ash, ...dead, boarded_low: [[-105, hy]], boarded_up: [[225, hy]], lit_up: [[-225, hy]] },
    { ...SCHEMES.sage, lit_low: [[225, hy]], lit_up: [[75, hy]] },
    { ...SCHEMES.blue, ...dead, boarded_low: [[-225, hy], [-105, hy], [105, hy], [225, hy]], boarded_up: [[-225, hy], [-75, hy], [75, hy], [225, hy]] },
    { ...SCHEMES.cream, lit_up: [[-75, hy]], boarded_up: [[75, hy]] }
];
// Three-tab shingles: four courses a tile, staggered, a few off colour, each course's foot in shadow
function shingleTile() {
    const r = random(23), w = 112, h = 56, steps = [rect(0, 0, w, h, '$slate')];
    for (let row = 0; row < 4; row++) for (let i = -1; i < 7; i++) {
        const x = i * 16 + (row % 2 ? 8 : 0), y = row * 14, v = random(row * 7 + (i + 7) % 7 + 1)();
        if (v < .3) steps.push(rect(x, y, 16, 14, '$dark', { alpha: .7 })); else if (v > .74) steps.push(rect(x, y, 16, 14, '$light', { alpha: .6 }));
        steps.push(rect(x, y, 1.3, 14, 'rgba(0,0,0,0.42)'));
    }
    for (let row = 0; row < 4; row++) steps.push(rect(0, row * 14 + 11.8, w, 2.2, 'rgba(0,0,0,0.42)'), rect(0, row * 14, w, 1, 'rgba(255,255,255,0.07)'));
    for (let i = 0; i < 26; i++) steps.push(rect(r() * w, r() * h, 1.4, 1.2, 'rgba(255,255,255,0.06)'));
    return { kind: 'texture', size: [w, h], base: '#3a3d42', values: { slate: '#3a3d42', dark: '#2c2e33', light: '#4a4e54' }, steps };
}
// Grass no one has cut: short blades, dry ones among them
function lawnTile() {
    const r = random(5), steps = [rect(0, 0, 256, 256, '$grass')];
    for (let i = 0; i < 420; i++) { const x = r() * 250 + 2, y = r() * 246 + 8, h = 3 + r() * 5; steps.push(line([[x, y], [x + (r() - .5) * 3, y - h]], r() < .45 ? '$blade' : r() < .5 ? '$dry' : 'rgba(8,12,6,0.55)', 1.1)); }
    return { kind: 'texture', size: [256, 256], base: '#262e1f', values: { grass: '#262e1f', blade: '#3b4829', dry: '#4d4a2c' }, steps };
}
function concreteTile() {
    const r = random(77), steps = [rect(0, 0, 128, 128, '$slab')];
    for (let i = 0; i < 90; i++) steps.push(rect(r() * 126, r() * 126, 1.2 + r() * 1.4, 1.2, r() < .6 ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.08)'));
    return { kind: 'texture', size: [128, 128], base: '#55544f', values: { slab: '#55544f' }, steps };
}

// What the two houses share is written once: each component alike on both is a `part` they use, placed by its own `at`
// where they differ in that alone.
function share(east, west) {
    const parts = {}, key = v => JSON.stringify(tidy(v));
    for (const [i, a] of east.components.entries()) {
        const b = west.components[i], { at: at_a, ...rest_a } = a, { at: at_b, ...rest_b } = b;
        if (a.use || key(rest_a) !== key(rest_b)) continue;
        const same = key(at_a) === key(at_b), id = `house_${a.name}`.replace('house_house', 'house_body');
        parts[id] = { kind: 'part', ...(same ? a : rest_a) };
        east.components[i] = { use: id, ...(same ? {} : { at: at_a }) }; west.components[i] = { use: id, ...(same ? {} : { at: at_b }) };
    }
    return { parts, east, west: { extends: 'house', components: west.components, look: { values: { windows_low: west.look.values.windows_low } } } };
}
const houses = share(house(1), house(-1));

const library = {
    library_id: 'suburb',
    description: 'Darklands\' gated suburb: its houses at real size, written by tools/suburb-houses.mjs from classic\'s SuburbHouse. house has its garage on the east, house_west on the west; each stands on its lot (house_lot, house_lot_west), placed at the same spot. house_looks are the paint jobs, with which windows are lit, boarded or have a television on.',
    resources: {
        shingles: shingleTile(), lawn_grain: lawnTile(), concrete_grain: concreteTile(),
        concrete: { kind: 'material', fill: { type: 'pattern', texture: 'suburb:concrete_grain' }, surface: { footstep: 'stone' }, covers: ['weather:snow_paving', 'weather:puddles'] },
        dead_lawn: { kind: 'material', fill: { type: 'pattern', texture: 'suburb:lawn_grain' }, surface: { footstep: 'grass' }, covers: ['weather:snow_ground'] },
        house_looks: { kind: 'part', looks: LOOKS.map(values => ({ values })) },
        ...PARTS, ...houses.parts
    },
    templates: { house: houses.east, house_west: houses.west, house_lot: lot(1), house_lot_west: lot(-1) }
};
// one record a line, as the other libraries
const block = o => Object.entries(tidy(o)).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
writeFileSync(FILE, `{\n  "library_id": "suburb",\n  "description": ${JSON.stringify(library.description)},\n  "resources": {\n${block(library.resources)}\n  },\n  "templates": {\n${block(library.templates)}\n  }\n}\n`);
