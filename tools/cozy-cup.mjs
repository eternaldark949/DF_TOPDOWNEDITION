// THE COZY CAFE'S SIGN: writes src/game/data/libraries/cozy-cup.json, the coffee cup tucked up in bed on the cafe's roof.
// A solid worked out from ETERNAL's drawing: where the cup, the pillow and the blanket lie, the way they turn and the CC are
// the sketch's (in its pixels; the blanket is squared up to the cup); their round is built here. The cup is a true tapered cylinder, widest at its lid, its head
// raised on the pillow; the blanket is a sheet that falls over it. Every face is a layer lying in its own tilted plane
// (`slope`), so the height view projects it as it stands, and is shaded by the way it faces. Run: node tools/cozy-cup.mjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { poly } from './carving.mjs';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/cozy-cup.json');
const K = .36, AT = [1046, 990], ROOF = 349;   // world units a sketch pixel, the pixel over the middle of the house, the roof's height
// Each part in three flat tones, [in shadow, turned aside, in the light], as the game's roofs, parasols and trees are; `cuts` are where one gives way to the next.
const TONES = {
    pillow: ['#8f5a3a', '#b98358', '#d3a479'], cup: ['#a98058', '#d3b283', '#ecd6ac'], rim: ['#4a2216', '#6d3420', '#8f4a2b'], crown: ['#4a2216', '#5f2d1b', '#7d3f26'],
    face: '#5f2d1b', top: '#6d3420', blanket: ['#96420f', '#bd5f12', '#d57a1b'], hem: ['#bf8a4a', '#dcb578', '#f0d7a4']
}, CUTS = { pillow: [.42, .66], cup: [.4, .7], rim: [.34, .62], crown: [.34, .62], blanket: [.43, .67], hem: [.42, .68] };
const LINE = { dark: '#43201a', light: '#ffe9a8', letter: '#ffe27a', well: '#33160e' };
const NEON = { strength: 0, reach: 40, color: '#ffc02a', burn: 1 };   // what is lit at night: the lines and the letters, never the body (over 1 each piece grows a halo of its own, 16 ms a frame of them; the bloom does it)

// ----- Vectors, and a colour in the light -----
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), sub = (a, b) => add(a, b, -1), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), SUN = unit([-.72, -.42, .74]);
/** How bright a face turned to `n` is (0..1), `shut` the share of the sky kept from it. */
const bright = (n, shut = 0) => clamp((.1 + .95 * clamp(dot(n, SUN) * .5 + .5) ** 2.3) * (1 - shut));

// ----- The cup: a tapered cylinder along the drawing's axis, its lid end up on the pillow -----
const LID = [872, 452], U = unit([.435, .9]), V = [U[1], -U[0]], TILT = 15 * Math.PI / 180, LENGTH = 620, MATTRESS = 16;
const RIM = 250, CROWN = 222, MOUTH = 226, FOOT = 152, AXIS = [U[0] * Math.cos(TILT), U[1] * Math.cos(TILT), -Math.sin(TILT)], OVER = [U[0] * Math.sin(TILT), U[1] * Math.sin(TILT), Math.cos(TILT)];
const HEAD = [...LID, MATTRESS + FOOT + LENGTH * Math.sin(TILT)];
const middle = a => add(HEAD, AXIS, a), radius = a => MOUTH + (FOOT - MOUTH) * a / LENGTH, facing = f => add([...V, 0].map(v => v * Math.sin(f)), OVER, Math.cos(f));
const round = (a, r, f) => add(middle(a), facing(f), r);

const faces = [];   // {points: [[x, y, z], ...] in the sketch's pixels, group (its tones), light: [each point's], color (one flat tone instead), edges: [[i, width, colour, lit]] lines along its side from point i to the next, decals}
const REACH = 108 * Math.PI / 180;
/** A ring of the cup from `a0` (radius r0) to `a1` (r1): `n` staves round it, each one tone, so its light runs clean along it. */
function ring(a0, r0, a1, r1, group, { shut = 0, n = 20, edges = [] } = {}) {
    const flare = (r0 - r1) / (a1 - a0), turn = i => -REACH + 2 * REACH * i / n;
    for (let i = 0; i < n; i++) {
        const [f, g] = [turn(i), turn(i + 1)], normal = unit(add(facing(turn(i + .5)), AXIS, flare)), points = [round(a0, r0, f), round(a0, r0, g), round(a1, r1, g), round(a1, r1, f)];
        faces.push({ group, points, light: points.map(() => bright(normal, shut)), edges });
    }
}
/** A flat round face square to the cup, at `a` along it. */
function disc(a, r, color, group, { at = 0, squash = 1, edges = [] } = {}) {
    const n = 40, points = Array.from({ length: n }, (_, i) => { const f = Math.PI * 2 * i / n; return add(add(middle(a), [...V, 0], Math.sin(f) * r), OVER, at + Math.cos(f) * r * squash); });
    faces.push({ group, points, light: points.map(() => 1), color, edges: edges.flatMap(([width, fill, lit]) => points.map((_, i) => [i, width, fill, lit && Math.cos(Math.PI * 2 * i / n) > -.3])) });
}

// ----- The blanket: a sheet over the cup, held to it on top and falling away down its sides -----
const FLOOR = 14, HOLD = .72, EDGE = 120, FOOT_U = LENGTH * Math.cos(TILT);
const along = ([x, y]) => [(x - LID[0]) * U[0] + (y - LID[1]) * U[1], (x - LID[0]) * V[0] + (y - LID[1]) * V[1]];
function drape(p) {
    const [u, s] = along(p), a = clamp(u / Math.cos(TILT), 0, LENGTH), r = radius(a) + 9, crest = middle(a)[2] + r, e = Math.max(0, u - FOOT_U + EDGE) / (EDGE + 45), q = Math.hypot(s / r, e);
    const h = Math.sqrt(1 - HOLD * HOLD), fall = q < HOLD ? Math.sqrt(1 - q * q) : h * Math.exp(-HOLD / (h * h) * (q - HOLD) * 1.05);
    return FLOOR + (crest - FLOOR) * fall;
}
const SHEET = { top: 304, foot: 862, half: 432, bow: 44, round: 34 };   // the blanket: square to the cup and centred on it, its turned-down end bowing up over it, its corners at the foot rounded
function sheet(a, b) {
    const { top, foot, half, bow, round } = SHEET, x = 2 * a - 1, u0 = top - bow * (1 - x * x), corner = Math.max(0, Math.abs(x) * half - (half - round)), u = u0 + (foot - round + Math.sqrt(Math.max(0, round * round - corner * corner)) - u0) * b, s = x * half;
    return [LID[0] + U[0] * u + V[0] * s, LID[1] + U[1] * u + V[1] * s];
}
const steep = (h, p, d = 4) => unit([(h([p[0] - d, p[1]]) - h([p[0] + d, p[1]])) / (2 * d), (h([p[0], p[1] - d]) - h([p[0], p[1] + d])) / (2 * d), 1]);
/** A cloth as faces: `grid(a, b)` where its points lie, `height(p)` how high; two triangles a square, or one face where it is flat. */
function cloth(as, bs, grid, height, group, { shut = () => 0, decals = null, borders = [] } = {}) {
    const points = bs.map(b => as.map(a => { const p = grid(a, b); return { p: [...p, height(p)], light: bright(steep(height, p), shut(p, a, b)) }; }));
    for (let j = 0; j + 1 < bs.length; j++) for (let i = 0; i + 1 < as.length; i++) {
        const [a, b, c, d] = [points[j][i], points[j][i + 1], points[j + 1][i + 1], points[j + 1][i]], n = unit(cross(sub(b.p, a.p), sub(d.p, a.p))), off = Math.abs(dot(n, sub(c.p, a.p)));
        const cut = off < 3 && Math.abs(a.light + c.light - b.light - d.light) < .05 ? [[a, b, c, d]] : Math.abs(a.p[2] - c.p[2]) < Math.abs(b.p[2] - d.p[2]) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
        const rows = [[a, b, j === 0], [b, c, i + 2 === as.length], [c, d, j + 2 === bs.length], [d, a, i === 0]];   // (the square's sides, and whether each is the cloth's own edge: top, right, foot, left)
        for (const f of cut) faces.push({ group, points: f.map(v => v.p), light: f.map(v => v.light), decals, edges: f.flatMap((v, k) => { const side = rows.findIndex(([p, q, on]) => on && p === v && q === f[(k + 1) % f.length]); return side >= 0 && borders[side] ? [[k, ...borders[side]]] : []; }) });
    }
}
const steps = (n, ease = x => x) => Array.from({ length: n + 1 }, (_, i) => ease(i / n));

// ----- The pillow: puffed, pinched at its corners, pressed down where the cup lies on it -----
const CASE = [[425, 610], [1105, 256], [1262, 560], [610, 905]];
function puff(a, b) { const [p, q, r, s] = CASE, pinch = (t, o) => 26 * Math.sin(Math.PI * o) * (1 - 2 * t), at = i => (p[i] * (1 - a) + q[i] * a) * (1 - b) + (s[i] * (1 - a) + r[i] * a) * b; return [at(0) + V[0] * pinch(a, b) + U[0] * pinch(b, a), at(1) + V[1] * pinch(a, b) + U[1] * pinch(b, a)]; }
const inside = p => { const [u, s] = along(p); return [clamp((s + 385) / 770), clamp((u + 205) / 390)]; };
function stuffed(p) {
    const [a, b] = inside(p), dome = Math.sqrt((1 - (2 * a - 1) ** 4) * (1 - (2 * b - 1) ** 4)), [u, s] = along(p), under = Math.abs(s) < RIM && u > -30 ? HEAD[2] - Math.sqrt(RIM * RIM - s * s) : Infinity;
    return Math.min(6 + 118 * dome, Math.max(8, under));
}

// ----- The CC, as drawn: two fat curled letters (traced in the sketch's crop at four to a pixel, the second set a little clear of the first) -----
const letter = (list, dx = 0) => smooth(list.map(([x, y]) => [1112 + (x + dx - 620) / 3.1, 946 + (y - 420) / 3.1]));
function smooth(list, times = 2) { let out = list; for (let t = 0; t < times; t++) out = out.flatMap((p, i) => { const q = out[(i + 1) % out.length]; return [[p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]]; }); return out; }
const CC = [
    letter([[370, 180], [440, 138], [545, 130], [612, 205], [650, 285], [600, 345], [540, 372], [440, 378], [350, 432], [352, 510], [430, 545], [530, 520], [605, 490], [645, 540], [630, 615], [560, 665], [440, 715], [320, 705], [210, 640], [135, 560], [112, 470], [150, 385], [260, 300], [430, 255], [425, 210]], -45),
    letter([[700, 200], [760, 160], [835, 125], [905, 170], [940, 245], [970, 290], [900, 350], [835, 415], [815, 475], [850, 520], [920, 505], [975, 450], [1035, 420], [1100, 490], [1105, 600], [1040, 650], [930, 690], [800, 722], [690, 690], [625, 600], [610, 480], [635, 345], [700, 275]], 45)
];
// ----- The blanket's folds and seam: flat marks laid on it, each the same on both sides of the cup -----
const on = ([u, s]) => [LID[0] + U[0] * u + V[0] * s, LID[1] + U[1] * u + V[1] * s];
/** A crease from one [along, aside] to another, `wide` at its middle and running out to nothing, bent a little by `bend`. */
function crease(from, to, wide, bend) {
    const d = [to[0] - from[0], to[1] - from[1]], l = Math.hypot(...d), side = [-d[1] / l, d[0] / l], at = (t, w) => [0, 1].map(k => from[k] + d[k] * t + side[k] * (bend * 4 * t * (1 - t) + w * Math.sin(Math.PI * t) / 2)), ts = steps(8);
    return [...ts.map(t => at(t, wide)), ...ts.slice(1, -1).reverse().map(t => at(t, -wide))];
}
const mirrored = list => [list, list.map(([u, s]) => [u, -s])], INSET = 30, { foot: END, half: SIDE } = SHEET;
const FOLDS = [crease([610, 178], [806, 372], 17, 14), crease([668, 92], [812, 188], 12, 8), crease([470, 232], [560, 372], 12, 8)].flatMap(mirrored);
const SEAM = [...mirrored([[330, SIDE - INSET], [END - INSET, SIDE - INSET], [END - INSET, SIDE - INSET - 6], [330, SIDE - INSET - 6]]), [[END - INSET, -SIDE + INSET], [END - INSET, SIDE - INSET], [END - INSET - 6, SIDE - INSET], [END - INSET - 6, -SIDE + INSET]]];
const LETTERS = [...[...FOLDS, ...SEAM].map(l => ({ shape: l.map(on), fill: TONES.blanket[0] })), ...CC.map(l => ({ shape: spread(l, 9), fill: LINE.dark })), ...CC.map(l => ({ shape: l, fill: LINE.letter, glows: true }))];
/** What of an outline lies within a face (convex, seen from above). */
function within(shape, outline) {
    const area = outline.reduce((s, p, i) => { const q = outline[(i + 1) % outline.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), ring = area < 0 ? [...outline].reverse() : outline; let out = shape;
    for (let i = 0; i < ring.length && out.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], side = p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), next = [];
        out.forEach((p, j) => { const q = out[(j + 1) % out.length], s = side(p), t = side(q); if (s >= 0) next.push(p); if (s >= 0 !== t >= 0) next.push([p[0] + (q[0] - p[0]) * s / (s - t), p[1] + (q[1] - p[1]) * s / (s - t)]); });
        out = next;
    }
    return out;
}

// ----- All of it -----
const seam = [7, LINE.dark], piping = [10, LINE.light, true];
cloth(steps(8), steps(6), puff, stuffed, 'pillow', { borders: [seam, seam, seam, seam], shut: p => { const [u, s] = along(p); return .55 * clamp(1.25 - Math.hypot(Math.max(0, Math.abs(s) - 190) / 90, Math.max(0, -u - 20) / 70)); } });
ring(44, radius(44), 66, radius(66), 'cup', { shut: .6 }); ring(66, radius(66), 372, radius(372), 'cup', { n: 34 });   // (in the lid's shadow, then out of it)
ring(0, RIM, 46, RIM + 3, 'rim', { edges: [[2, 6, LINE.dark]] });
disc(0, RIM, TONES.face, 'face', { edges: [[12, LINE.light, true]] }); ring(-34, CROWN - 10, 0, CROWN, 'crown');
disc(-34, CROWN - 10, TONES.rim[2], 'top'); disc(-34, CROWN - 18, TONES.top, 'top'); disc(-34, CROWN - 40, TONES.face, 'top'); disc(-34, 30, LINE.well, 'top', { at: 118, squash: .55 });
const HEM = .19, across = [0, .035, .1, .17, .24, .3, .36, .43, .5, .57, .64, .7, .76, .83, .9, .965, 1];
cloth(across, steps(13).map(x => HEM - .03 + x * (1 - HEM + .03)), sheet, drape, 'blanket', { shut: (p, a, b) => b < HEM + .02 ? .45 : 0, decals: LETTERS, borders: [null, seam, seam, seam] });
cloth(across, [0, HEM * .5, HEM], (a, b) => sheet(a, b), p => drape(p) + 13, 'hem', { borders: [piping, null, piping, null] });

// ----- From the sketch to the roof: each face a layer in its own plane, lowest first within its group -----
const put = ([x, y]) => [(x - AT[0]) * K, (y - AT[1]) * K], tidy = v => typeof v === 'number' ? Math.round(v * 100) / 100 : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v;
const GROUPS = ['pillow', 'cup', 'rim', 'face', 'crown', 'top', 'blanket', 'ink', 'hem'];
/** An outline moved out by `by` on every side (a corner no farther than twice that). */
function spread(list, by) {
    const turn = Math.sign(list.reduce((s, p, i) => { const q = list[(i + 1) % list.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) || 1, out = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l * turn, (p[0] - q[0]) / l * turn]; };
    return list.map((p, i) => { const a = out(list.at(i - 1), p), b = out(p, list[(i + 1) % list.length]), k = by / Math.max(.5, (1 + a[0] * b[0] + a[1] * b[1])); return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k]; });
}
const mean3 = list => [0, 1, 2].map(k => mean(list.map(p => p[k]))), mean = list => list.reduce((s, v) => s + v, 0) / list.length, order = f => GROUPS.indexOf(f.group) * 1e5 + (f.line ? 5e4 : 0) + mean(f.points.map(p => p[2]));
/**
 * A face in its part's flat tones, `[[points, colour], ...]`, cut where the light across it (the straight run that best fits
 * its points) crosses CUTS. Neighbours share their points' light, so a tone's edge runs on from face to face as one line.
 */
function tones(face, points, { light, color, group }) {
    if (color) return [[face, color]];
    const [lo, hi] = CUTS[group], pick = v => TONES[group][v < lo ? 0 : v < hi ? 1 : 2], c = [0, 1].map(k => mean(points.map(p => p[k]))), m = mean(light); let xx = 0, xy = 0, yy = 0, xv = 0, yv = 0;
    points.forEach(([x, y], i) => { const dx = x - c[0], dy = y - c[1], d = light[i] - m; xx += dx * dx; xy += dx * dy; yy += dy * dy; xv += dx * d; yv += dy * d; });
    const det = xx * yy - xy * xy, g = [(xv * yy - yv * xy) / det, (yv * xx - xv * xy) / det], size = Math.hypot(...g); if (!(Math.abs(det) > 1e-3) || !(size > 1e-6)) return [[face, pick(m)]];
    const dir = g.map(k => k / size), side = [-dir[1], dir[0]], far = 1e3, spot = (t, s) => [dir[0] * t + side[0] * s, dir[1] * t + side[1] * s], at = v => clamp((v - m) / size, -far, far), ends = [-Infinity, lo, hi, Infinity];
    const run = face.map(p => m + size * (p[0] * dir[0] + p[1] * dir[1])), least = Math.min(...run), most = Math.max(...run), out = [];
    for (let k = 0; k < 3; k++) if (ends[k] < most && ends[k + 1] > least) { const a = at(ends[k]) - (k ? .5 : 0), b = at(ends[k + 1]); out.push([within(face, [spot(a, -far), spot(b, -far), spot(b, far), spot(a, far)]), TONES[group][k]]); }   // (a tone reaches a hair under the next, never the whole way: a darker one below would show as a line where faces meet)
    return out.filter(([shape]) => shape.length > 2);
}
/** The line along a face's side from point i, `width` sketch pixels wide, inside it. */
function border(face, points, [i, width, fill, glows]) {
    if (face.length > 4) { const j = (i + 1) % face.length, k = 1 - width / RIM; return paint([face[i], face[j], face[j].map(v => v * k), face[i].map(v => v * k)], fill, glows); }   // (round a disc: toward its middle)
    const n = face.length, j = (i + 1) % n, a = (i + n - 1) % n, b = (j + 1) % n, toward = (p, q) => { const k = Math.min(.9, width * K / (Math.hypot(...sub(points[q], points[p])) || 1)); return [face[p][0] + (face[q][0] - face[p][0]) * k, face[p][1] + (face[q][1] - face[p][1]) * k]; };
    return paint([face[i], face[j], toward(j, b), toward(i, a)], fill, glows);
}
const paint = (points, fill, glows) => poly(points, fill, glows ? { emits: NEON } : {});
for (const f of faces.filter(f => f.decals)) faces.push({ ...f, group: 'ink', edges: [] });   // (the letters go on when the whole blanket is laid, so no seam cuts them)
const buried = f => f.group === 'pillow' && f.points.every(p => { const [u, s] = along(p); return u > 20 && Math.abs(s) < 170; });   // (pillow the cup lies on: never seen)
for (let i = faces.length; i--;) if (buried(faces[i])) faces.splice(i, 1);
for (const f of faces.filter(f => f.edges?.length)) faces.push({ ...f, line: true });   // (and a part's lines when that part is)
faces.sort((a, b) => order(a) - order(b));
const parts = faces.map((f, i) => {
    const world = f.points.map(p => [...put(p), p[2] * K]), c = [0, 1, 2].map(k => mean(world.map(p => p[k])));
    let n = [0, 0, 0]; world.forEach((p, k) => { n = add(n, cross(sub(p, c), sub(world[(k + 1) % world.length], c))); }); n = unit(n);
    if (Math.abs(n[2]) < .025) return null;   // edge on from above: nothing to see (and the engine tilts a layer no steeper than 10)
    const rise = [-n[0] / n[2], -n[1] / n[2]], slope = rise.map(v => v * Math.min(1, 9.9 / Math.hypot(...rise))), grown = spread(world.map(p => [p[0] - c[0], p[1] - c[1]]), 1.2);   // (each a hair over its neighbours, so no roof shows between)
    const base = i * .012, top = Math.max(c[2], base + .02), own = f.points.map(p => add(p, sub(p, mean3(f.points)), .05));
    const letters = f.group === 'ink' ? f.decals.map(d => [within(d.shape, own), d]).filter(([d]) => d.length > 2).map(([d, { fill, glows }]) => paint(d.map(p => { const [x, y] = put(p); return [x - c[0], y - c[1]]; }), fill, glows)) : null;
    return { name: `${f.group}_${i}`, at: [c[0], c[1]], layers: [{ layer: i, height: ROOF + base, thickness: top - base, slope, solid: false, cover: false, stamp: false, steps: letters ?? (f.line ? f.edges.map(e => border(grown, world, e)) : tones(grown, world, f).map(([shape, fill]) => paint(shape, fill))) }] };
}).filter(p => p?.layers[0].steps.length);
const cast = (list, k) => poly(list.map(([x, y]) => put([x + 30 * k, y + 34 * k])), 'rgba(20,6,2,0.4)');
const edge = [...steps(12).map(a => sheet(a, 0)), ...steps(8).map(b => sheet(1, b)), ...steps(12).map(a => sheet(1 - a, 1)), ...steps(8).map(b => sheet(0, 1 - b))], cased = [...steps(6).map(a => puff(a, 0)), ...steps(4).map(b => puff(1, b)), ...steps(6).map(a => puff(1 - a, 1)), ...steps(4).map(b => puff(0, 1 - b))];
const components = [{ name: 'shade', at: [0, 0], layers: [{ layer: 0, height: ROOF - .4, thickness: .3, solid: false, cover: false, steps: [cast(cased, 1), cast(edge, .8)] }] },
    { name: 'bed', at: [0, 0], layers: [{ layer: 0, height: ROOF - .2, thickness: .1 + FLOOR * K, slope: [0, 0], solid: false, cover: true, steps: [poly(edge.map(put), TONES.blanket[0])] }] },   // (the blanket's whole outline: keeps the skylights under it from shining through at night)
    ...parts];
const library = { library_id: 'cozy_cup', description: "The Cozy Cafe's roof sign: a coffee cup tucked up in bed, a solid from ETERNAL's drawing. Written by tools/cozy-cup.mjs: change it there, never here.", resources: {},
    templates: { sign: { kind: 'decoration', look: { layer: 1, lean: 1.5 }, components } } };
writeFileSync(FILE, JSON.stringify(tidy(library)) + '\n');
console.log(`cozy-cup.json: ${parts.length} faces, ${Math.round(JSON.stringify(tidy(library)).length / 1024)} KB`);
