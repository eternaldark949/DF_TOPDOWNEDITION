// THE COZY CAFE'S SIGN: writes src/game/data/libraries/cozy-cup.json, the coffee cup tucked up in bed on the cafe's roof.
// A solid worked out from ETERNAL's drawing: where the cup, the pillow and the blanket lie, the way they turn and the CC are
// the sketch's (in its pixels); their round is built here. The cup is a true tapered cylinder, widest at its lid, its head
// raised on the pillow; the blanket is a sheet that falls over it. Every face is a layer lying in its own tilted plane
// (`slope`), so the height view projects it as it stands, and is shaded by the way it faces. Run: node tools/cozy-cup.mjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { poly } from './carving.mjs';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/cozy-cup.json');
const K = .36, AT = [1046, 990], ROOF = 349;   // world units a sketch pixel, the pixel over the middle of the house, the roof's height
const COLOR = { lid: '#7d4529', crown: '#6a3820', well: '#54291a', cup: '#efdcb4', hem: '#f0cf8e', blanket: '#e08a1c', pillow: '#d9b48a', ink: '#3a1810' }, SHADOW = '#562f12', LIGHT = '#fff3d6';
const EMITS = { strength: 0, reach: 30, color: '#ffb52a', burn: .62 };   // a sign: lit from within the night, dimly enough to keep its shading

// ----- Vectors, and a colour in the light -----
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), sub = (a, b) => add(a, b, -1), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), SUN = unit([-.72, -.42, .74]), HALF = unit(add(SUN, [0, 0, 1]));
/** How bright a face turned to `n` is (0..1), `shut` the share of the sky kept from it. */
const bright = (n, shut = 0) => clamp((.1 + .95 * clamp(dot(n, SUN) * .5 + .5) ** 2.3) * (1 - shut));
const lit = (color, b, shine = 0) => mix(mix(SHADOW, color, clamp(.12 + b * 1.02)), LIGHT, clamp(shine));

// ----- The cup: a tapered cylinder along the drawing's axis, its lid end up on the pillow -----
const LID = [872, 452], U = unit([.435, .9]), V = [U[1], -U[0]], TILT = 15 * Math.PI / 180, LENGTH = 620, MATTRESS = 16;
const RIM = 250, CROWN = 222, MOUTH = 226, FOOT = 152, AXIS = [U[0] * Math.cos(TILT), U[1] * Math.cos(TILT), -Math.sin(TILT)], OVER = [U[0] * Math.sin(TILT), U[1] * Math.sin(TILT), Math.cos(TILT)];
const HEAD = [...LID, MATTRESS + FOOT + LENGTH * Math.sin(TILT)];
const middle = a => add(HEAD, AXIS, a), radius = a => MOUTH + (FOOT - MOUTH) * a / LENGTH, facing = f => add([...V, 0].map(v => v * Math.sin(f)), OVER, Math.cos(f));
const round = (a, r, f) => add(middle(a), facing(f), r);

const faces = [];   // {points: [[x, y, z], ...] in the sketch's pixels, color, light: [each point's], shine: [...], group, decals}
const REACH = 108 * Math.PI / 180;
/** A ring of the cup from `a0` (radius r0) to `a1` (r1): `n` staves round it, each one tone, so its light runs clean along it. */
function ring(a0, r0, a1, r1, color, group, { gloss = 0, shut = 0, n = 20 } = {}) {
    const flare = (r0 - r1) / (a1 - a0), turn = i => -REACH + 2 * REACH * i / n;
    for (let i = 0; i < n; i++) {
        const [f, g] = [turn(i), turn(i + 1)], normal = unit(add(facing(turn(i + .5)), AXIS, flare)), points = [round(a0, r0, f), round(a0, r0, g), round(a1, r1, g), round(a1, r1, f)];
        faces.push({ group, color, points, light: points.map(() => bright(normal, shut)), shine: points.map(() => gloss * clamp(dot(normal, HALF)) ** 40) });
    }
}
/** A flat round face square to the cup, at `a` along it. */
function disc(a, r, color, group, { from = 0, to = Math.PI * 2, at = [0, 0], squash = 1, light = null } = {}) {
    const n = 40, points = Array.from({ length: n }, (_, i) => { const f = from + (to - from) * i / n; return add(add(add(middle(a), [...V, 0], at[0] + Math.sin(f) * r), OVER, at[1] + Math.cos(f) * r * squash), AXIS, 0); });
    const face = bright(AXIS.map(v => -v)); faces.push({ group, color, points, light: points.map((p, i) => light ?? face), shine: points.map(() => 0) });
}

// ----- The blanket: a sheet over the cup, held to it on top and falling away down its sides -----
const FLOOR = 14, HOLD = .72, EDGE = 120, FOOT_U = LENGTH * Math.cos(TILT);
const along = ([x, y]) => [(x - LID[0]) * U[0] + (y - LID[1]) * U[1], (x - LID[0]) * V[0] + (y - LID[1]) * V[1]];
function drape(p) {
    const [u, s] = along(p), a = clamp(u / Math.cos(TILT), 0, LENGTH), r = radius(a) + 9, crest = middle(a)[2] + r, e = Math.max(0, u - FOOT_U + EDGE) / (EDGE + 45), q = Math.hypot(s / r, e);
    const h = Math.sqrt(1 - HOLD * HOLD), fall = q < HOLD ? Math.sqrt(1 - q * q) : h * Math.exp(-HOLD / (h * h) * (q - HOLD) * 1.05);
    const turn = Math.atan2(s / r, e + .25), fold = 15 * Math.sin(turn * 7 + s * .006) * clamp((q - .95) / .7) * clamp((3.6 - q) / 1.6);   // folds run out from the cup's foot
    return FLOOR + (crest - FLOOR) * fall + Math.max(-FLOOR + 4, fold);
}
const SHEET = [[540, 905], [1440, 668], [1606, 1010], [905, 1400]];   // the drawing's corners: the turned-down end, then the foot
function sheet(a, b) {
    const [p, q, r, s] = SHEET, x = i => (p[i] * (1 - a) + q[i] * a) * (1 - b) + (s[i] * (1 - a) + r[i] * a) * b, rim = Math.sin(a * 9.5 + 1) * 13 * b * b, side = Math.sin(b * 7) * 12 * (Math.abs(a - .5) * 2) ** 4;
    const bow = 58 * (1 - (2 * a - 1) ** 2) * (1 - b);   // the turned-down end bows up over the cup, as drawn
    return [x(0) + U[0] * (rim - bow) + V[0] * side, x(1) + U[1] * (rim - bow) + V[1] * side];
}
const steep = (h, p, d = 4) => unit([(h([p[0] - d, p[1]]) - h([p[0] + d, p[1]])) / (2 * d), (h([p[0], p[1] - d]) - h([p[0], p[1] + d])) / (2 * d), 1]);
/** A cloth as faces: `grid(a, b)` where its points lie, `height(p)` how high; two triangles a square, or one face where it is flat. */
function cloth(as, bs, grid, height, color, group, { shut = () => 0, decals = null } = {}) {
    const points = bs.map(b => as.map(a => { const p = grid(a, b); return { p: [...p, height(p)], light: bright(steep(height, p), shut(p, a, b)) }; }));
    for (let j = 0; j + 1 < bs.length; j++) for (let i = 0; i + 1 < as.length; i++) {
        const [a, b, c, d] = [points[j][i], points[j][i + 1], points[j + 1][i + 1], points[j + 1][i]], n = unit(cross(sub(b.p, a.p), sub(d.p, a.p))), off = Math.abs(dot(n, sub(c.p, a.p)));
        const cut = off < 3 && Math.abs(a.light + c.light - b.light - d.light) < .05 ? [[a, b, c, d]] : Math.abs(a.p[2] - c.p[2]) < Math.abs(b.p[2] - d.p[2]) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
        for (const f of cut) faces.push({ group, color, points: f.map(v => v.p), light: f.map(v => v.light), shine: f.map(() => 0), decals });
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
const letter = (list, dx = 0) => smooth(list.map(([x, y]) => [1172 + (x + dx - 620) / 3.1, 905 + (y - 420) / 3.1]));
function smooth(list, times = 2) { let out = list; for (let t = 0; t < times; t++) out = out.flatMap((p, i) => { const q = out[(i + 1) % out.length]; return [[p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]]; }); return out; }
const CC = [
    letter([[370, 180], [440, 138], [545, 130], [612, 205], [650, 285], [600, 345], [540, 372], [440, 378], [350, 432], [352, 510], [430, 545], [530, 520], [605, 490], [645, 540], [630, 615], [560, 665], [440, 715], [320, 705], [210, 640], [135, 560], [112, 470], [150, 385], [260, 300], [430, 255], [425, 210]], -45),
    letter([[700, 200], [760, 160], [835, 125], [905, 170], [940, 245], [970, 290], [900, 350], [835, 415], [815, 475], [850, 520], [920, 505], [975, 450], [1035, 420], [1100, 490], [1105, 600], [1040, 650], [930, 690], [800, 722], [690, 690], [625, 600], [610, 480], [635, 345], [700, 275]], 45)
];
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
cloth(steps(7), steps(5), puff, stuffed, COLOR.pillow, 'pillow', { shut: p => { const [u, s] = along(p); return .55 * clamp(1.25 - Math.hypot(Math.max(0, Math.abs(s) - 190) / 90, Math.max(0, -u - 20) / 70)); } });
ring(44, radius(44), 68, radius(68), COLOR.cup, 'cup', { shut: .3 }); ring(68, radius(68), 330, radius(330), COLOR.cup, 'cup', { gloss: .25, n: 34 });   // (in the lid's shadow, then out of it)
ring(0, RIM, 46, RIM + 3, COLOR.lid, 'rim', { gloss: .5 });
disc(0, RIM, mix(COLOR.lid, LIGHT, .1), 'face'); ring(-34, CROWN - 10, 0, CROWN, COLOR.crown, 'crown', { gloss: .45 });
disc(-34, CROWN - 10, COLOR.lid, 'top'); disc(-34, CROWN - 34, COLOR.well, 'top'); disc(-34, 26, SHADOW, 'top', { at: [0, 128], squash: .5, light: .1 });
const HEM = .19, across = steps(13, x => x + Math.sin(x * 2 * Math.PI) * .045);
cloth(across, steps(7).map(x => HEM - .03 + x * (1 - HEM + .03)), sheet, drape, COLOR.blanket, 'blanket', { shut: (p, a, b) => b < HEM + .02 ? .45 : 0, decals: CC });
cloth(across, [0, HEM * .5, HEM], (a, b) => sheet(a, b), p => drape(p) + 13, COLOR.hem, 'hem', { shut: (p, a, b) => b === 0 ? .12 : 0 });

// ----- From the sketch to the roof: each face a layer in its own plane, lowest first within its group -----
const put = ([x, y]) => [(x - AT[0]) * K, (y - AT[1]) * K], tidy = v => typeof v === 'number' ? Math.round(v * 100) / 100 : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v;
const BAND = .06, GROUPS = ['pillow', 'cup', 'rim', 'face', 'crown', 'top', 'blanket', 'ink', 'hem'];
/** An outline moved out by `by` on every side (a corner no farther than twice that). */
function spread(list, by) {
    const turn = Math.sign(list.reduce((s, p, i) => { const q = list[(i + 1) % list.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) || 1, out = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l * turn, (p[0] - q[0]) / l * turn]; };
    return list.map((p, i) => { const a = out(list.at(i - 1), p), b = out(p, list[(i + 1) % list.length]), k = by / Math.max(.5, (1 + a[0] * b[0] + a[1] * b[1])); return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k]; });
}
const mean3 = list => [0, 1, 2].map(k => mean(list.map(p => p[k]))), mean = list => list.reduce((s, v) => s + v, 0) / list.length, order = f => GROUPS.indexOf(f.group) * 1e5 + mean(f.points.map(p => p[2]));
/**
 * A face's light as flat bands across it, `[[points, colour], ...]`, following the straight run of light that best fits its
 * points. (Bands, not a gradient fill: flat shapes are drawn in one batch, and 400 gradients cost five times as much.)
 */
function bands(face, points, { light, shine, color }) {
    const v = light.map((l, i) => l + shine[i]), c = [0, 1].map(k => mean(points.map(p => p[k]))), m = mean(v), whole = [[face, lit(color, mean(light), mean(shine))]]; let xx = 0, xy = 0, yy = 0, xv = 0, yv = 0;
    points.forEach(([x, y], i) => { const dx = x - c[0], dy = y - c[1], d = v[i] - m; xx += dx * dx; xy += dx * dy; yy += dy * dy; xv += dx * d; yv += dy * d; });
    const det = xx * yy - xy * xy, g = [(xv * yy - yv * xy) / det, (yv * xx - xv * xy) / det], size = Math.hypot(...g); if (!(Math.abs(det) > 1e-3) || !(size > 1e-6)) return whole;
    const dir = g.map(k => k / size), run = points.map(p => (p[0] - c[0]) * dir[0] + (p[1] - c[1]) * dir[1]), lo = Math.min(...run), hi = Math.max(...run), n = Math.min(7, Math.ceil((hi - lo) * size / BAND)); if (n < 2) return whole;
    const glint = mean(shine) / (m || 1), far = 1e3, side = [-dir[1], dir[0]], spot = (t, s) => [dir[0] * t + side[0] * s, dir[1] * t + side[1] * s];
    return Array.from({ length: n }, (_, i) => { const a = i ? lo + (hi - lo) * i / n - .4 : -far, b = i < n - 1 ? lo + (hi - lo) * (i + 1) / n : far, tone = m + size * (lo + (hi - lo) * (i + .5) / n); return [within(face, [spot(a, -far), spot(b, -far), spot(b, far), spot(a, far)]), lit(color, tone * (1 - glint), tone * glint)]; }).filter(([shape]) => shape.length > 2);
}
for (const f of faces.filter(f => f.decals)) faces.push({ ...f, group: 'ink' });   // (the letters go on when the whole blanket is laid, so no seam cuts them)
const buried = f => f.group === 'pillow' && f.points.every(p => { const [u, s] = along(p); return u > 20 && Math.abs(s) < 170; });   // (pillow the cup lies on: never seen)
for (let i = faces.length; i--;) if (buried(faces[i])) faces.splice(i, 1);
faces.sort((a, b) => order(a) - order(b));
const parts = faces.map((f, i) => {
    const world = f.points.map(p => [...put(p), p[2] * K]), c = [0, 1, 2].map(k => mean(world.map(p => p[k])));
    let n = [0, 0, 0]; world.forEach((p, k) => { n = add(n, cross(sub(p, c), sub(world[(k + 1) % world.length], c))); }); n = unit(n);
    if (Math.abs(n[2]) < .025) return null;   // edge on from above: nothing to see (and the engine tilts a layer no steeper than 10)
    const rise = [-n[0] / n[2], -n[1] / n[2]], slope = rise.map(v => v * Math.min(1, 9.9 / Math.hypot(...rise))), grown = spread(world.map(p => [p[0] - c[0], p[1] - c[1]]), .8);   // (each a hair over its neighbours, so no roof shows between)
    const paint = (points, fill) => poly(points, fill, { emits: EMITS }), base = i * .012, top = Math.max(c[2], base + .02), light = mean(f.light);
    const marks = (f.group === 'ink' ? f.decals : []).map(d => within(d, f.points.map(p => add(p, sub(p, mean3(f.points)), .05)))).filter(d => d.length > 2).map(d => paint(d.map(p => { const [x, y] = put(p); return [x - c[0], y - c[1]]; }), lit(COLOR.ink, light)));
    return { name: `${f.group}_${i}`, at: [c[0], c[1]], layers: [{ layer: i, height: ROOF + base, thickness: top - base, slope, solid: false, cover: false, steps: f.group === 'ink' ? marks : bands(grown, world, f).map(([shape, fill]) => paint(shape, fill)) }] };
}).filter(p => p?.layers[0].steps.length);
const cast = (list, k) => poly(list.map(([x, y]) => put([x + 30 * k, y + 34 * k])), 'rgba(20,6,2,0.4)');
const edge = [...steps(12).map(a => sheet(a, 0)), ...steps(8).map(b => sheet(1, b)), ...steps(12).map(a => sheet(1 - a, 1)), ...steps(8).map(b => sheet(0, 1 - b))], cased = [...steps(6).map(a => puff(a, 0)), ...steps(4).map(b => puff(1, b)), ...steps(6).map(a => puff(1 - a, 1)), ...steps(4).map(b => puff(0, 1 - b))];
const components = [{ name: 'shade', at: [0, 0], layers: [{ layer: 0, height: ROOF - .4, thickness: .3, solid: false, cover: false, steps: [cast(cased, 1), cast(edge, .8)] }] }, ...parts];
const library = { library_id: 'cozy_cup', description: "The Cozy Cafe's roof sign: a coffee cup tucked up in bed, a solid from ETERNAL's drawing. Written by tools/cozy-cup.mjs: change it there, never here.", resources: {},
    templates: { sign: { kind: 'decoration', look: { layer: 1, lean: 1.5 }, components } } };
writeFileSync(FILE, JSON.stringify(tidy(library)) + '\n');
console.log(`cozy-cup.json: ${parts.length} faces, ${Math.round(JSON.stringify(tidy(library)).length / 1024)} KB`);
