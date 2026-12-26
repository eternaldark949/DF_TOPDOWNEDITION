// THE ASHGROVE: writes src/game/data/libraries/ashgrove.json, the mansion block on Foundry Rd, after classic's
// reference/classic/buildings/ashgrove.js, at real size against people (50 units a metre, a storey 3 m). Its carving
// (the lion, rosettes, scrolls and acanthus) is classic's Ornament kit, drawn as steps. Run: node tools/ashgrove.mjs
//
// Classic's note counts 14 and 8 floors but its art draws 7 and 4 under an attic: those are the floors here, so the
// carved crown stays on a phone's screen from the pavement.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/ashgrove.json');
const round = v => Math.round(v * 10) / 10;
const tidy = (v, k) => typeof v === 'number' ? (['strength', 'intensity', 'glow', 'lit', 'alpha', 'rotation', 'zoom', 'lean'].includes(k) ? Math.round(v * 1000) / 1000 : round(v)) : Array.isArray(v) ? v.map(x => tidy(x)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x, k)])) : v;
const rect = (x, y, width, height, fill, more = {}) => ({ shape: 'rectangle', x, y, width, height, fill, ...more });
const poly = (points, fill, more = {}) => ({ shape: 'polygon', points, fill, ...more });
const line = (points, stroke, line_width, more = {}) => ({ shape: 'line', points, stroke, line_width, ...more });
const circle = (x, y, radius, fill, more = {}) => ({ shape: 'circle', x, y, radius, fill, ...more });
function random(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ----- The plan, in world units: the origin is the middle of the plot, its front to the south (+y) -----
const F = 150, LIME = 300, TOWER_Z = 1050, WING_Z = 600, GROUND_Z = 150;
const TOWER = [-425, -537, 425, 462], WINGS = [[-1025, -587, -425, 462], [425, -587, 1025, 462]], FRONT = 462;
const TEAL = { mid: '#336a5c', stone: '#40806f', lo: '#214b40', dk: '#0e2622', hi: '#9ad6bf', lt: '#5f9e89' };
const VALUES = { brick: '#b3a78f', brick_lo: '#a3977f', course: 'rgba(70,58,40,0.20)', trim: '#d9d0ba', trim_hi: '#f3ecda', trim_lo: '#a2967c', lime: '#c2b598', lime_lo: '#978a6e', joint: 'rgba(80,66,44,0.32)',
    teal: TEAL.stone, teal_mid: TEAL.mid, teal_lo: TEAL.lo, teal_dk: TEAL.dk, teal_hi: TEAL.hi, teal_lt: TEAL.lt, slate: '#3b4450', slate_lo: '#2a313a', copper: '#5f9e89',
    glass: '#22303a', frame: '#12181b', gold: '#d8b46a', green: '#17382d', lit_hi: '#ffd493', lit_lo: '#e79a52', lit: .52 };
// The parts several walls share, each kept once
const PARTS = {};
const part = (id, record, over = {}) => { PARTS[id] = { kind: 'part', ...record }; return { use: id, ...over }; };

// ----- Classic's ornament, as steps -----
const arc = (cx, cy, rx, ry, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
function oval(x, y, rx, ry, rot = 0, n = 10) { const c = Math.cos(rot), s = Math.sin(rot); return arc(0, 0, rx, ry, 0, Math.PI * 2, n).slice(0, -1).map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]); }
const quad = (a, b, c, n = 3) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]; });
// Relief: a cast shadow down-right, the face, and a lit rim along its upper-left edges
function carve(points, fill = '$teal', o = 1.8, hi = '$teal_hi', lo = '$teal_dk') {
    const n = points.length; let area = 0; for (let i = 0; i < n; i++) { const a = points[i], b = points[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const lit = i => { const a = points[i % n], b = points[(i + 1) % n], s = area > 0 ? 1 : -1; return s * (b[1] - a[1]) * -1 + s * (b[0] - a[0]) * 1.1 > 0; };   // (an edge whose outward side looks up and left)
    const rims = []; let start = 0; while (start < n && lit(start)) start++;
    for (let k = 0, run = null; k <= n; k++) { const i = start + k; if (k < n && lit(i)) (run ??= [points[i % n]]).push(points[(i + 1) % n]); else if (run) { rims.push(run); run = null; } }
    return [poly(points.map(([x, y]) => [x + o * .8, y + o]), lo), poly(points, fill), ...rims.map(r => line(r, hi, Math.max(.8, o * .7)))];
}
function leaf(x, y, len, ang, w = .32, curl = 1) {
    const c = Math.cos(ang), s = Math.sin(ang), pt = (t, k) => [x + c * len * t - s * len * w * k, y + s * len * t + c * len * w * k], out = [[x, y]], to = (b, e) => out.push(...quad(out.at(-1), b, e));
    for (let i = 0; i < 3; i++) { const t0 = i / 3, t1 = (i + 1) / 3; to(pt((t0 + t1) / 2, 1.5 * (1 - t0 * .45)), pt(t1, .35 * (1 - t1) + .12)); }
    to(pt(1.18, .5 * curl), pt(1.02, .85 * curl)); to(pt(.98, .2 * curl), pt(.94, -.1));
    for (let i = 2; i >= 0; i--) { const t0 = i / 3, t1 = (i + 1) / 3; to(pt((t0 + t1) / 2, -1.3 * (1 - t0 * .45)), pt(t0, i ? -.35 * (1 - t0) - .12 : 0)); }
    return [...carve(out, '$teal', Math.min(2, len * .05)), line([[x, y], pt(.5, .1), pt(.92, .25 * curl)], '$teal_lo', Math.max(1, len * .03))];
}
function scroll(x, y, r, dir, ang) {
    const pts = []; for (let t = 0; t <= 2.6 * Math.PI; t += .3) { const q = r * (1 - t / (3.1 * Math.PI)), a = ang + dir * t; pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
    const tube = (w, col, d = 0) => line(pts.map(([u, v]) => [u + d, v + d]), col, w), out = [tube(r * .3, '$teal_dk', 1.4), tube(r * .26, '$teal'), tube(r * .08, '$teal_hi', -1)];
    for (let i = 0; i < 4; i++) { const t = .3 + i * .42, a = ang + dir * t, q = r * (1 - t / (3.1 * Math.PI)); out.push(...leaf(x + Math.cos(a) * q, y + Math.sin(a) * q, r * .55, a + dir * 1.1, .3)); }
    return out;
}
const rosette = (x, y, r) => [...carve(oval(x, y, r, r, 0, 16), '$teal_mid'), ...carve(oval(x, y, r * .78, r * .78, 0, 16), '$teal_lo', 1.2, '$teal_lt'),
    ...Array.from({ length: 8 }, (_, k) => { const a = k * Math.PI / 4; return carve(oval(x + Math.cos(a) * r * .45, y + Math.sin(a) * r * .45, r * .3, r * .17, a, 8), '$teal', 1); }).flat(), ...carve(oval(x, y, r * .22, r * .22, 0, 8), '$teal_lt', 1)];
// The lion's mask: a flame-lobed mane, a furrowed brow, deep eyes, broad nose and muzzle, the mouth a shadow
function lion(x, y, R) {
    const P = list => list.map(([u, v]) => [x + u * R, y + v * R]), out = [poly(oval(x + R * .05, y + R * .07, R * 1.1, R * 1.04, 0, 20), 'rgba(6,16,14,0.6)')];
    for (const [n, rr, sz, off] of [[18, .84, .3, 0], [14, .62, .24, .2]]) for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + (k + off) * Math.PI * 2 / n; out.push(...carve(oval(x + Math.cos(a) * R * rr, y + Math.sin(a) * R * rr * .96, R * sz, R * sz * .5, a + Math.sin(k * 1.7) * .25, 8), k % 2 ? '$teal' : '$teal_mid', 1.4)); }
    out.push(...carve(oval(x, y + R * .06, R * .52, R * .6, 0, 16), '$teal_mid', 1.6));
    out.push(...carve(P([[-.52, -.1], [-.26, -.33], [0, -.2], [.26, -.33], [.52, -.1], [.46, -.01], [.24, -.16], [0, -.08], [-.24, -.16], [-.46, -.01]]), '$teal_lt', 1.4));
    for (const s of [-1, 1]) out.push(poly(oval(x + s * R * .23, y - R * .01, R * .13, R * .065, s * .32, 8), '$teal_dk'), circle(x + s * R * .2, y - R * .02, R * .03, '#cfeedd'));
    out.push(...carve(P([[-.08, -.16], [.08, -.16], [.2, .2], [0, .27], [-.2, .2]]), '$teal_lt', 1.2));
    for (const s of [-1, 1]) out.push(poly(oval(x + s * R * .09, y + R * .2, R * .05, R * .03, 0, 6), '$teal_dk'), ...carve(oval(x + s * R * .15, y + R * .34, R * .19, R * .14, 0, 10), '$teal', 1.2));
    out.push(poly(P([[-.2, .46], [.2, .46], [.12, .54], [-.12, .54]]), '$teal_dk'), ...carve(oval(x, y + R * .62, R * .14, R * .08, 0, 8), '$teal_mid', 1));
    return out;
}

// ----- Windows: a frame of 2 lights under a transom, a room in silhouette; its drawing's y runs down from its top -----
function room(w, h, side, fill) { const x = side * w * .27; return [rect(-w * .35, h * .7, w * .7, h * .3, fill), poly([[x - w * .1, h * .5], [x + w * .1, h * .5], [x + w * .06, h * .37], [x - w * .06, h * .37]], fill), rect(x - 1, h * .5, 2, h * .2, fill), rect(side > 0 ? -w * .4 : w * .08, h * .22, w * .32, 2.5, fill)]; }
function pane(w, h, lit, side = 1) {
    const l = -w / 2, bar = '$frame', out = lit
        ? [rect(l, 0, w, h, { type: 'linear', from: [0, 0], to: [0, h], stops: [[0, '#d98a48'], [1, '#ffd08a']] }), circle(side * w * .27, h * .43, w * .34, 'rgba(255,240,200,0.45)'), circle(side * w * .27, h * .43, w * .17, 'rgba(255,248,225,0.75)'), ...room(w, h, side, 'rgba(84,40,20,0.55)')]
        : [rect(l, 0, w, h, '$glass'), poly([[l, 0], [l + w * .55, 0], [l, h * .75]], 'rgba(190,220,230,0.14)'), ...room(w, h, side, 'rgba(8,12,14,0.4)')];
    return [...out, rect(l, 0, w, 3, bar), rect(l, h - 3, w, 3, bar), rect(l, 0, 3, h, bar), rect(w / 2 - 3, 0, 3, h, bar), rect(-1.6, h * .24, 3.2, h * .76, bar), rect(l, h * .24 - 1.8, w, 3.6, bar), rect(l, h * .62 - 1.2, w, 2.4, bar), ...[-1 / 6, 1 / 6].map(u => rect(w * u - 1, 0, 2, h * .24, bar))];
}
const sash = (w, h, lit, side) => [rect(-w / 2 - 8, -7, w + 16, h + 14, '$trim'), rect(-w / 2 - 14, -20, w + 28, 11, '$trim'), rect(-w / 2 - 14, -20, w + 28, 2.4, '$trim_hi'), rect(-w / 2 - 14, -9, w + 28, 2.5, 'rgba(50,42,28,0.42)'),
    ...pane(w, h, lit, side), rect(-w / 2 - 11, h + 4, w + 22, 6, '$trim_hi'), rect(-w / 2 - 11, h + 10, w + 22, 3.5, 'rgba(50,42,28,0.45)')];
const tealWindow = (w, h, lit, side) => [rect(-w / 2 - 6, -5, w + 12, h + 10, '$teal_dk'), rect(-w / 2 - 8, -7, w + 16, 2.5, '$teal_hi'), rect(-w / 2 - 8, -7, 2.5, h + 14, '$teal_hi'), rect(-w / 2 - 8, h + 5, w + 16, 2.5, '$teal_lo'), ...pane(w, h, lit, side)];
const GLOW = { emits: { strength: .05, reach: 90, color: '#ffb866' }, lit_fill: '$lit_hi', lit: '$lit', detail: 9 };
const lit = (id, width, height, at, art, over, more = {}) => part(id, { width, height, at, fill: '$glass', steps: art(false), lit_steps: art(true), ...GLOW, ...more }, over);
// An arch: straight up to its springing, round to the top
const arched = (w, h, inset = 0) => { const r = w / 2 - inset; return [[-r, h], ...arc(0, w / 2, r, r, Math.PI, Math.PI * 2, 12), [r, h]]; };
function archWindow(w, h, on) {
    const r = w / 2, joints = Array.from({ length: 8 }, (_, k) => { const a = Math.PI + (k + 1) * Math.PI / 9, c = Math.cos(a), s = Math.sin(a); return line([[c * r, r + s * r], [c * (r + 14), r + s * (r + 14)]], '$joint', 1.6); });
    return [poly(arched(w + 28, h + 14).map(([x, y]) => [x, y - 14]), '$trim'), ...joints, poly(arched(w, h), on ? { type: 'linear', from: [0, 0], to: [0, h], stops: [[0, '#c9783a'], [1, '#ffd592']] } : '$glass'),
        ...(on ? [circle(0, r * .95, w * .3, 'rgba(255,240,200,0.5)'), rect(-r + 8, h - 26, w - 16, 14, 'rgba(84,40,20,0.5)')] : [poly([[-r + 3, h * .75], [-r + 3, r], [-r * .4, r * .25], [0, r * .2]], 'rgba(190,220,230,0.12)')]),
        line(arched(w, h, 1.5), '$frame', 3), rect(-1.6, 0, 3.2, h, '$frame'), rect(-r, r - 1.6, w, 3.2, '$frame'), rect(-r - 6, h - 4, w + 12, 7, '$trim_hi'),
        poly([[-9, -22], [9, -22], [6, 6], [-6, 6]], '$trim_hi', { stroke: '$trim_lo', line_width: 1.4 })];
}
function dormer(on) { const w = 52, h = 74; return [poly([[-w / 2 - 16, 0], [0, -24], [w / 2 + 16, 0]], '$trim', { stroke: '$trim_lo', line_width: 1.4 }), rect(-w / 2 - 9, 0, w + 18, h + 14, '$trim'), ...pane(w, h, on, 1).map(s => s.points ? { ...s, points: s.points.map(([x, y]) => [x, y + 8]) } : { ...s, y: s.y + 8 })]; }

// ----- Walls -----
const courses = (h, from = 0, step = 25) => { const out = []; for (let z = from + step; z < h - 4; z += step) out.push({ from: z, to: z + 1.6, fill: '$course' }); return out; };
const along = (a, b, step) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n }, (_, i) => a + (i + .5) * (b - a) / n); };
// Where windows hang on a box's walls, about `step` apart; `skip(x, y)` leaves some out
const spots = ([x0, y0, x1, y1], step, skip = () => false) => [...along(x0, x1, step).flatMap(x => [[x, y1], [x, y0]]), ...along(y0, y1, step).flatMap(y => [[x0, y], [x1, y]])].filter(([x, y]) => !skip(x, y));
const box = ([x0, y0, x1, y1], out = 0, fill = '$trim', more) => rect(x0 - out, y0 - out, x1 - x0 + out * 2, y1 - y0 + out * 2, fill, more);
const quoins = h => Array.from({ length: Math.floor(h / 30) }, (_, i) => ({ width: i % 2 ? 26 : 38, from: i * 30 + 2, to: i * 30 + 28, fill: '$trim' }));
const ledge = (layer, z, height, steps, more = {}) => ({ layer, height: z, thickness: height, solid: false, steps, sides: '$trim', ...more });
const cornice = h => ({ bands: [{ from: 0, to: 3, fill: 'rgba(40,32,20,0.45)' }, { from: h - 5, to: h, fill: '$trim_hi' }] });

function lime(rectangle, h, panels, extra = []) {
    return { bays: { width: 2000 }, storeys: { from: 0, height: h, count: 1 }, panels, bands: [...Array.from({ length: Math.floor(h / 22) }, (_, i) => ({ from: 16 + i * 22, to: 18 + i * 22, fill: '$joint' })).filter(b => b.to < h - 8), { from: 0, to: 16, fill: '$lime_lo' }, ...extra] };
}
const wall = side => side < 0 ? WINGS[0] : WINGS[1];
function wing(side) {
    const r = wall(side), [x0, y0, x1] = r, cx = (x0 + x1) / 2, seen = (x, y) => Math.abs(x) <= 425 && y > y0 && y < FRONT, name = side < 0 ? 'west' : 'east';   // (its wall against the tower has no windows)
    const M = [x0 + 25, y0 + 25, x1 - 25, 62], T = [x0 + 40, 92, x1 - 40, FRONT - 34], top = roofTerrace(T, side);
    const dorm = spots(M, 140);
    return [
        { name: `wing_${name}`, at: [0, 0], layers: [
            { layer: 0, height: 0, thickness: GROUND_Z, steps: [box(r, 0, '$lime')], sides: '$lime', facade: lime(r, GROUND_Z, [lit('ash_arch', 74, 104, 14, on => archWindow(74, 104, on), { spots: spots(r, 150, seen) }, { lit: .75 })]) },
            { layer: 1, height: GROUND_Z, thickness: 12, solid: false, steps: [box(r, 7)], sides: '$trim' },
            { layer: 2, height: GROUND_Z + 12, thickness: WING_Z - GROUND_Z - 12, steps: [box(r, 0, '$brick')], sides: '$brick', facade: {
                storeys: { from: -12, height: F, count: 3 }, bays: { width: 2000 }, piers: quoins(WING_Z - GROUND_Z - 12), bands: [...courses(WING_Z - GROUND_Z - 12), { from: F - 14, to: F - 5, fill: '$trim' }, { from: F - 16, to: F - 14, fill: 'rgba(50,42,28,0.35)' }, { from: WING_Z - GROUND_Z - 40, to: WING_Z - GROUND_Z - 12, fill: '$trim' }],
                panels: [lit('ash_window', 62, 90, 30, on => sash(62, 90, on, 1), { spots: spots(r, 120, (x, y) => seen(x, y) || y === FRONT && Math.abs(x - cx) < 140) })] } },
            { layer: 3, height: WING_Z, thickness: 24, solid: false, steps: [box(r, 14), box(r, 4, '#6f6a5f'), ...top], sides: '$trim', facade: cornice(24) }
        ] },
        { name: `mansard_${name}`, at: [0, 0], layers: [
            { layer: 0, height: WING_Z + 24, thickness: 126, solid: false, steps: [box(M, 0, '$slate')], sides: '$slate_lo', facade: { bays: { width: 2000 }, storeys: { from: 0, height: 126, count: 1 }, bands: [...Array.from({ length: 9 }, (_, i) => ({ from: 8 + i * 13, to: 10 + i * 13, fill: 'rgba(130,148,166,0.22)' })), { from: 119, to: 126, fill: '$copper' }],
                panels: [lit('ash_dormer', 70, 88, 6, dormer, { spots: dorm }, { lit: .4 })] } },
            { layer: 1, height: WING_Z + 150, thickness: 6, solid: false, steps: [box(M, 4, '$copper'), box(M, -8, '$slate'), ...slates(M), rect(cx - 5, M[1] + 24, 10, M[3] - M[1] - 48, '$copper'), rect(cx + 5, M[1] + 24, 4, M[3] - M[1] - 48, 'rgba(0,0,0,0.3)')], sides: '$copper' }
        ] },
        ...[[-1, -470], [1, -90]].map(([s, y], i) => chimney(`chimney_${name}_${i}`, cx + s * 185, y, WING_Z + 156)),
        ...[-1, 1].map((s, i) => skylights(`mansard_light_${name}_${i}`, cx + s * 120, -275, WING_Z + 156, 1, 110, 170)),
        ...oriel(name, cx), ...terraceThings(name, T)
    ];
}
function slates([x0, y0, x1, y1]) { const out = []; for (let y = y0 + 26; y < y1 - 12; y += 18) out.push(line([[x0 + 10, y], [x1 - 10, y]], 'rgba(14,18,24,0.34)', 2)); return out; }
const chimney = (name, x, y, z) => ({ name, at: [x, y], layers: [
    { layer: 0, height: z, thickness: 70, solid: false, steps: [rect(-34, -22, 68, 44, '$brick_lo')], sides: '$brick_lo', facade: { bays: { width: 2000 }, bands: courses(70, 0, 11) } },
    { layer: 1, height: z + 70, thickness: 8, solid: false, steps: [rect(-39, -27, 78, 54, '$trim')], sides: '$trim' },
    { layer: 2, height: z + 78, thickness: 20, solid: false, steps: [-20, 0, 20].flatMap(px => [circle(px, 0, 9, '#8a5a40'), circle(px, 0, 5.5, '#140d0a')]), sides: '#6e4632' }] });
// Glazed roof lights in a pale frame, lit from below
const skylights = (name, x, y, z, n, w, h) => ({ name, at: [x, y], layers: [{ layer: 0, height: z, thickness: 12, solid: false, sides: '$trim_lo', steps: Array.from({ length: n }, (_, i) => { const l = (i - (n - 1) / 2) * (w + 30) - w / 2; return [rect(l, -h / 2, w, h, '$trim'), rect(l + 6, -h / 2 + 6, w - 12, h - 12, '#4b5f69'), rect(l + 6, -h / 2 + 6, w - 12, h - 12, 'rgba(255,196,120,0.40)', { emits: { strength: .06, reach: 90, color: '#ffc076' } }), poly([[l + 6, -h / 2 + 6], [l + w * .6, -h / 2 + 6], [l + 6, h * .1]], 'rgba(220,240,255,0.16)'), ...[1, 2].map(k => rect(l + 5, -h / 2 + k * h / 3 - 2, w - 10, 4, '$trim')), rect(l + w / 2 - 2, -h / 2 + 5, 4, h - 10, '$trim')]; }).flat() }] });

// ----- The wings' roof terraces: tiles and benches, planters, festoon lights on poles -----
function roofTerrace([x0, y0, x1, y1]) {
    const out = [rect(x0, y0, x1 - x0, y1 - y0, '#a89a7e')], s = 52;
    for (let i = 0, y = y0; y < y1 - 1; y += s, i++) for (let x = x0 + (i % 2) * s; x < x1 - 1; x += s * 2) out.push(rect(x, y, Math.min(s, x1 - x), Math.min(s, y1 - y), '#978a6f'));
    return [...out, rect(x0, y0, x1 - x0, y1 - y0, null, { stroke: '$trim_lo', line_width: 5 })];
}
function terraceThings(name, [x0, y0, x1, y1]) {
    const z = WING_Z + 24, r = random(name.length * 7), plants = [[x0 + 38, y1 - 38], [x1 - 38, y1 - 38], [(x0 + x1) / 2, y1 - 38], [x0 + 38, y0 + 44], [x1 - 38, y0 + 44]], rows = [.24, .5, .76].map(k => y0 + (y1 - y0) * k), sag = (x, y) => y + Math.sin((x - x0) / 34) * 7, wire = [], bulbs = [];
    for (const y of rows) { const pts = []; for (let x = x0 + 26; x <= x1 - 26; x += 26) pts.push([x, sag(x, y)]); wire.push(line(pts, '#1c1813', 1.6)); for (let x = x0 + 52; x < x1 - 40; x += 58) bulbs.push(circle(x, sag(x, y) + 3, 4.4, '#ffe3ac', { emits: { strength: .32, reach: 90, color: '#ffc87a' } })); }
    return [
        { name: `terrace_${name}`, at: [0, 0], layers: [
            { layer: 0, height: z, thickness: 30, solid: false, sides: '#4a382a', steps: plants.flatMap(([x, y]) => [rect(x - 26, y - 26, 52, 52, '#5a4636'), rect(x - 21, y - 21, 42, 42, '#20170f')]) },
            { layer: 1, height: z + 48, thickness: 0, solid: false, steps: plants.flatMap(([x, y]) => [circle(x, y, 27, '#24482a'), ...Array.from({ length: 9 }, () => { const a = r() * 6.28, d = r() * 18; return circle(x + Math.cos(a) * d, y + Math.sin(a) * d, 5 + r() * 5, r() < .5 ? '#3a6b3c' : '#2f5a34'); })]) },
            { layer: 2, height: z, thickness: 22, solid: false, sides: '#4b3626', steps: [-.5, .5].flatMap(k => { const x = (x0 + x1) / 2 + k * 230; return [rect(x - 60, y0 + 16, 120, 30, '#7a5a40'), rect(x - 60, y0 + 25, 120, 2, 'rgba(0,0,0,0.35)'), rect(x - 60, y0 + 35, 120, 2, 'rgba(0,0,0,0.35)')]; }) }] },
        { name: `festoon_${name}`, at: [0, 0], layers: [
            { layer: 0, height: z, thickness: 130, solid: false, cover: false, sides: '#1c1813', steps: rows.flatMap(y => [x0 + 26, x1 - 26].map(x => rect(x - 3, y - 3, 6, 6, '#1c1813'))) },
            { layer: 1, height: z + 130, thickness: 0, solid: false, steps: [...wire, ...bulbs] }] }
    ];
}

// ----- The bay and the oriels: teal stone, a facet at a time -----
function bayShape(half, cheek, depth, n, out = 0) { const a = half + out, pts = [[-a, FRONT], [-a, FRONT + cheek + (out ? 2 : 0)]]; for (let i = 1; i < n; i++) { const t = Math.PI - i * Math.PI / n; pts.push([a * Math.cos(t), FRONT + cheek + (depth + out) * Math.sin(t)]); } return [...pts, [a, FRONT + cheek + (out ? 2 : 0)], [a, FRONT]]; }
const middles = pts => pts.slice(1, -2).map((p, i) => { const q = pts[i + 2]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.hypot(q[0] - p[0], q[1] - p[1])]; });
function oriel(name, cx) {
    const at = out => bayShape(150, 18, 66, 4, out), m = middles(at(0)), spot = i => m[i].slice(0, 2), layers = []; let n = 0;
    layers.push({ layer: n++, height: GROUND_Z + 4, thickness: 14, solid: false, steps: [poly(at(8), '$teal_lt')], sides: '$teal_lt', facade: { bays: { width: 2000 }, bands: [{ from: 0, to: 5, fill: '$teal_lo' }] } });
    for (let s = 0; s < 3; s++) {
        const z = GROUND_Z + 18 + s * 144;
        layers.push({ layer: n++, height: z, thickness: 134, solid: false, steps: [poly(at(0), '$teal')], sides: '$teal', facade: { bays: { width: 2000 }, storeys: { from: 0, height: 134, count: 1 }, seed: s + 3, bands: [{ from: 0, to: 14, fill: '$teal_mid' }, { from: 122, to: 134, fill: '$teal_mid' }],
            panels: [lit('ash_teal_wide', 70, 98, 20, on => tealWindow(70, 98, on, 1), { spots: [spot(1), spot(2)] }, { lit: .7 }), lit('ash_teal_slim', 40, 98, 20, on => tealWindow(40, 98, on, -1), { spots: [spot(0), spot(3)] }, { lit: .7 })] } });
        layers.push({ layer: n++, height: z + 134, thickness: s === 2 ? 18 : 10, solid: false, steps: [poly(at(s === 2 ? 12 : 6), '$teal_lt'), ...(s === 2 ? [poly(at(2), '#2c4843'), ...rosette(0, FRONT + 44, 24)] : [])], sides: '$teal_lt', facade: { bays: { width: 2000 }, bands: [{ from: 0, to: 3, fill: '$teal_dk' }] } });
    }
    return [{ name: `oriel_${name}`, at: [cx, 0], layers }];
}
// The lion again, large, in the bay's flat roof: from above the carved one is a sliver, and this is what the street sees
function crest(at) {
    const x = 0, y = FRONT + 58, R = 62, ring = (r, fill) => circle(x, y, r, fill);
    const sprays = [-1, 1].flatMap(s => [0, 1, 2, 3].flatMap(i => leaf(s * (112 + i * 17), y - 14 + i * 3, 34 - i * 4, s > 0 ? -.75 + i * .1 : Math.PI + .75 - i * .1, .34, s)).concat(rosette(s * 104, y + 22, 13)));
    return [poly(at(-4), '#284a42'), poly(at(-12), null, { stroke: '$gold', line_width: 2.6 }), poly(at(-18), null, { stroke: 'rgba(216,180,106,0.4)', line_width: 1.4 }), ...sprays, ring(R + 20, '$gold'), ring(R + 17, '#16352c'), ring(R + 12, '$teal_lo'),
        ...Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2; return circle(x + Math.cos(a) * (R + 14.5), y + Math.sin(a) * (R + 14.5), 1.8, '#f0d48a'); }), ...lion(x, y, R * .86)];
}
function bay() {
    const at = out => bayShape(200, 35, 115, 5, out), m = middles(at(0)), spot = i => m[i].slice(0, 2), cheeks = [[-200, FRONT + 17], [200, FRONT + 17]], layers = []; let n = 0;
    const moulding = (z, h, out, more = []) => layers.push({ layer: n++, height: z, thickness: h, solid: false, steps: [poly(at(out), '$teal_lt'), ...more], sides: '$teal_lt', facade: { bays: { width: 2000 }, bands: [{ from: 0, to: h * .35, fill: '$teal_lo' }, { from: h - 2.5, to: h, fill: '$teal_hi' }] } });
    moulding(LIME + 2, 16, 10);
    for (let s = 0; s < 4; s++) {
        const z = LIME + 18 + s * 147;
        layers.push({ layer: n++, height: z, thickness: 134, solid: false, steps: [poly(at(0), '$teal')], sides: '$teal', facade: { bays: { width: 2000 }, storeys: { from: 0, height: 134, count: 1 }, seed: s * 5 + 1, bands: [{ from: 0, to: 16, fill: '$teal_mid' }, { from: 16, to: 18, fill: '$teal_lo' }, { from: 126, to: 134, fill: '$teal_mid' }],
            panels: [lit('ash_bay_window', 80, 98, 24, on => tealWindow(80, 98, on, 1), { spots: [spot(1), spot(2), spot(3)] }, { lit: .85 }), lit('ash_teal_wide', 70, 98, 20, on => tealWindow(70, 98, on, 1), { at: 24, spots: [spot(0), spot(4)], lit: .85 })] } });
        moulding(z + 134, 13, s === 3 ? 8 : 6);
    }
    // the carved crown: the lion over the front window, rosettes in scrolls and acanthus either side
    const z = LIME + 18 + 4 * 147, H = TOWER_Z - z + 4, w = m[2][2], w1 = m[1][2], w0 = m[0][2], field = (w, art) => [rect(-w / 2 + 4, 6, w - 8, H - 18, 'rgba(8,24,20,0.42)'), ...art];
    const beside = (w, s, R) => field(w, [...scroll(0, H * .5, R * 1.3, s, s > 0 ? 0 : Math.PI), ...leaf(s * R * 1.0, H * .5 + 14, R * 1.3, s > 0 ? -.35 : Math.PI + .35, .3), ...leaf(-s * R * .95, H * .5 - 18, R * 1.1, s > 0 ? Math.PI + .6 : -.6, .28), ...rosette(0, H * .5, R * .72)]);
    layers.push({ layer: n++, height: z, thickness: H, solid: false, steps: [poly(at(0), '$teal')], sides: '$teal', facade: { bays: { width: 2000 }, storeys: { from: 0, height: H, count: 1 }, panels: [
        { width: w, height: H, at: 0, spots: [spot(2)], steps: field(w, [...[-1, 1].flatMap(s => [...leaf(s * 30, H * .62, 34, s > 0 ? -.45 : Math.PI + .45, .32, -s), ...leaf(s * 28, H * .36, 32, s > 0 ? .35 : Math.PI - .35, .3, s)]), ...lion(0, H * .5, Math.min(w * .42, H * .44))]) },
        ...[[1, 1, w1, 36], [3, -1, w1, 36], [0, 1, w0, 28], [4, -1, w0, 28]].map(([i, s, wide, R]) => ({ width: wide, height: H, at: 0, spots: [spot(i)], steps: beside(wide, s, R) }))] } });
    moulding(z + H, 24, 6, crest(at));
    return [{ name: 'bay', at: [0, 0], layers }, cupola()];
}

// The cupola, set back over the bay so the carving stays in view from the street (classic stood it on the bay's whole
// plan): an open loggia with a lantern in each arch, under a ribbed copper dome
function cupola() {
    const R = 118, ring = (r, k = 0) => Array.from({ length: 8 }, (_, i) => { const a = (i + .5) * Math.PI / 4; return [r * Math.cos(a), r * Math.sin(a) + k]; }), z = TOWER_Z + 30, H = 128, layers = []; let n = 0;
    const archway = on => { const w = 56, h = 100; return [rect(-w / 2 - 10, -12, w + 20, h + 24, '$teal_lt'), poly(arched(w, h), on ? { type: 'linear', from: [0, 0], to: [0, h], stops: [[0, '#8a4d22'], [.45, '#ffcf86'], [1, '#7a4420']] } : '#0b1716'), ...(on ? [circle(0, w * .7, w * .32, 'rgba(255,236,190,0.6)')] : []), line(arched(w, h), '$teal_hi', 3), line([[0, 0], [0, 32]], '#3a2a1a', 2), rect(-5, 32, 10, 15, on ? '#fff3cf' : '#7a5a2a'), rect(-w / 2, h - 26, w, 5, '$teal_dk'), ...Array.from({ length: 6 }, (_, i) => rect(-w / 2 + 3 + i * 9, h - 22, 3.4, 22, '$teal_dk'))]; };
    const step = (h0, h, r, more = [], sides = '$teal_lt') => layers.push({ layer: n++, height: h0, thickness: h, solid: false, steps: [poly(ring(r), sides), ...more], sides });
    step(z, 12, R + 12);
    layers.push({ layer: n++, height: z + 12, thickness: H, solid: false, steps: [poly(ring(R), '$teal')], sides: '$teal', facade: { bays: { width: 2000 }, storeys: { from: 0, height: H, count: 1 }, panels: [
        { width: 76, height: 100, at: 12, spots: ring(R).map((p, i, all) => { const q = all[(i + 1) % 8]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; }), steps: archway(false), lit_steps: archway(true), lit: 1, fill: '#0b1716', lit_fill: '$lit_hi', detail: 9, emits: { strength: .1, reach: 130, color: '#ffc076' } }] } });
    step(z + 12 + H, 14, R + 12);
    const d0 = z + 26 + H, D = 104, N = 7, wide = i => Math.cos(i / N * Math.PI / 2 * .97) * (R + 2);
    for (let i = 0; i < N; i++) {
        const za = D * Math.sin(i / N * Math.PI / 2), zb = D * Math.sin((i + 1) / N * Math.PI / 2), k = .5 + .5 * i / N, col = `rgb(${Math.round(46 * k + 26)},${Math.round(104 * k + 26)},${Math.round(90 * k + 24)})`, next = wide(i + 1) * .94;
        layers.push({ layer: n++, height: d0 + za, thickness: zb - za, solid: false, sides: col, steps: [poly(ring(wide(i)), col), ...ring(1).map(([x, y]) => line([[x * wide(i), y * wide(i)], [x * next, y * next]], 'rgba(10,34,28,0.8)', 3.4))] });
    }
    layers.push({ layer: n++, height: d0 + D, thickness: 12, solid: false, steps: [circle(0, 0, 14, '$gold')], sides: '#8c6f38' }, { layer: n++, height: d0 + D + 12, thickness: 30, solid: false, cover: false, steps: [circle(0, 0, 4, '#f0d48a')], sides: '$gold' });
    return { name: 'cupola', at: [0, 336], layers };
}

// ----- The tower -----
function tower() {
    const r = TOWER, beside = (x, y) => Math.abs(x) === 425 && y > -587, back = (x, y) => y !== FRONT && beside(x, y);
    const front = [[-312, FRONT], [312, FRONT]], name = on => [{ shape: 'text', text: 'THE ASHGROVE', x: 0, y: 24, size: 27, weight: 700, family: 'Montserrat, "Cinzel", serif', align: 'center', baseline: 'middle', fill: on ? '#ffe2a6' : '#7d6230' }];
    const door = on => { const w = 104, h = 176; return [...archWindow(w, h, on), rect(-w / 2, w / 2, w, h - w / 2, '#2c1d16'), ...[-1, 1].flatMap(s => [rect(s < 0 ? -45 : 7, w / 2 + 10, 38, 44, on ? '#ffcf8a' : '$glass'), rect(s < 0 ? -45 : 7, w / 2 + 64, 38, 48, 'rgba(0,0,0,0.3)'), rect(s * 4 - 1.5, w / 2 + 52, 3, 16, '$gold')]), rect(-1, w / 2, 2, h - w / 2, '$gold')]; };
    const H2 = WING_Z - LIME, H3 = TOWER_Z - WING_Z, wallSpots = spots(r, 121, (x, y) => y === FRONT && Math.abs(x) < 230), top = [-425, -537, 425, 462];
    const brick = (h, floors, panelSpots, seed) => ({ storeys: { from: 0, height: F, count: floors }, seed, bays: { width: 2000 }, piers: quoins(h), bands: courses(h), panels: [lit('ash_window', 62, 90, 30, on => sash(62, 90, on, 1), { spots: panelSpots })] });
    const seams = []; for (let x = r[0] + 60; x < r[2] - 20; x += 62) seams.push(line([[x, r[1] + 20], [x, r[3] - 20]], 'rgba(24,22,18,0.24)', 2));
    return [
        { name: 'tower', at: [0, 0], layers: [
            { layer: 0, height: 0, thickness: LIME, steps: [box(r, 0, '$lime')], sides: '$lime', facade: lime(r, LIME, [
                lit('ash_tall_arch', 116, 196, 18, on => archWindow(116, 196, on), { spots: [...front, ...along(-425, 425, 170).map(x => [x, r[1]])] }, { lit: .9 }),
                { width: 230, height: 48, at: 244, spots: front, faces: ['south'], steps: name(false), lit_steps: name(true), lit: 1, emits: { strength: .06, reach: 90, color: '#ffd592' } },
                { width: 140, height: 200, at: 0, spots: [[0, FRONT]], faces: ['south'], steps: door(false), lit_steps: door(true), lit: 1, fill: '#2c1d16', detail: 6, emits: { strength: .2, reach: 150, color: '#ffc682' } }
            ], [{ from: 240, to: 300, fill: '$trim' }, { from: 238, to: 241, fill: 'rgba(50,42,28,0.4)' }]) },
            { layer: 1, height: LIME, thickness: H2, steps: [box(r, 0, '$brick')], sides: '$brick', facade: brick(H2, 2, wallSpots.filter(([x, y]) => !beside(x, y)), 4) },
            { layer: 2, height: WING_Z, thickness: H3, steps: [box(r, 0, '$brick')], sides: '$brick', facade: { ...brick(H3, 3, wallSpots, 9), bands: [...courses(H3), { from: F - 8, to: F, fill: '$trim' }, { from: F - 10, to: F - 8, fill: 'rgba(50,42,28,0.35)' }, { from: H3 - 26, to: H3, fill: '$trim' }] } },
            { layer: 3, height: TOWER_Z, thickness: 30, solid: false, steps: [box(top, 18), box(top, 6, '#7b756a'), ...seams, rect(-200, -470, 520, 14, '#8f8570'), rect(-200, -470, 14, 760, '#8f8570'), rect(-186, -456, 5, 746, 'rgba(0,0,0,0.3)'), rect(-186, -456, 506, 5, 'rgba(0,0,0,0.3)')], sides: '$trim', facade: cornice(30) }
        ] },
        { name: 'tower_parapet', at: [0, 0], layers: [{ layer: 0, height: TOWER_Z + 30, thickness: 26, solid: false, sides: '$trim', steps: [rect(-440, -552, 880, 18, '$trim'), rect(-440, 459, 880, 18, '$trim'), rect(-440, -552, 18, 1029, '$trim'), rect(422, -552, 18, 1029, '$trim')] }] },
        skylights('tower_lights', 90, 60, TOWER_Z + 30, 4, 84, 120),
        ...[[-60, -360], [130, -360], [-320, 190]].map(([x, y], i) => ({ name: `air_${i}`, at: [x, y], layers: [part('ash_air_handler', { layer: 0, height: TOWER_Z + 30, thickness: 46, solid: false, sides: '#7d817c', steps: [rect(-62, -42, 124, 84, '#8e918c'), ...[-30, 30].flatMap(x => [circle(x, 0, 24, '#2b2e2c'), ...[0, 1, 2].map(k => { const a = k * Math.PI / 3; return line([[x - Math.cos(a) * 21, -Math.sin(a) * 21], [x + Math.cos(a) * 21, Math.sin(a) * 21]], '#6b6f6a', 4); }), circle(x, 0, 24, null, { stroke: '#5d615c', line_width: 3 })])] }, {})] })),
        { name: 'roof_hatch', at: [-320, -110], layers: [{ layer: 0, height: TOWER_Z + 30, thickness: 34, solid: false, sides: '$trim_lo', steps: [rect(-34, -26, 68, 52, '#55504a'), rect(-34, -26, 68, 52, null, { stroke: '#3a3630', line_width: 4 })] }] },
        { name: 'water_tank', at: [300, -390], layers: [
            { layer: 0, height: TOWER_Z + 30, thickness: 50, solid: false, cover: false, sides: '#2a2420', steps: [[-32, -32], [32, -32], [32, 32], [-32, 32]].map(([x, y]) => rect(x - 4, y - 4, 8, 8, '#2a2420')) },
            { layer: 1, height: TOWER_Z + 80, thickness: 130, solid: false, sides: '#5e4230', steps: [poly(oval(0, 0, 52, 52, 0, 16), '#4a3a2c')], facade: { bays: { width: 11 }, piers: [{ width: 1.6, fill: 'rgba(0,0,0,0.3)' }], bands: [12, 60, 108].map(z => ({ from: z, to: z + 5, fill: '#221d19' })) } },
            ...[[56, 10], [38, 9], [20, 9]].map(([R, h], i) => ({ layer: 2 + i, height: TOWER_Z + 210 + i * 10, thickness: h, solid: false, sides: '#3c2f24', steps: [poly(oval(0, 0, R, R, 0, 16), i % 2 ? '#54422f' : '#4a3a2c')] }))] }
    ];
}

// ----- The door's canopy: green enamel edged in brass, reaching past the bay so the name reads from above -----
function canopy() {
    const half = 128, y0 = FRONT + 4, y1 = 696, r = [-half, y0, half, y1], name = [{ shape: 'text', text: 'The Ashgrove', x: 0, y: 659, size: 36, weight: 600, family: '"Playfair Display", Georgia, serif', align: 'center', baseline: 'middle', fill: '#e9cd8c', emits: { strength: .12, reach: 90, color: '#ffd592' } }];
    const bulbs = [...along(-half + 6, half - 6, 20).map(x => [x, y1 - 6]), ...along(585, y1 - 12, 20).flatMap(y => [[-half + 6, y], [half - 6, y]])].map(([x, y]) => circle(x, y, 3, '#ffe3ac', { emits: { strength: .3, reach: 90, color: '#ffcf8a' } }));
    return [
        ...[-1, 1].map((s, i) => ({ name: `canopy_post_${i}`, at: [s * (half - 14), y1 - 14], layers: [{ layer: 0, height: 0, thickness: 150, cover: false, sides: '#8c6f38', steps: [circle(0, 0, 5, '$gold')] }] })),
        { name: 'canopy', at: [0, 0], layers: [
            { layer: 0, height: 150, thickness: 24, solid: false, sides: '$green', facade: { bays: { width: 18, margin: 6 }, bands: [{ from: 0, to: 3, fill: '$gold' }, { from: 21, to: 24, fill: '$gold' }], panels: [{ width: 7, height: 7, at: 8, fill: '#8a6a34', lit_fill: '#ffe3ac', lit: 1 }] },
                steps: [box(r, 0, '$green'), box(r, -13, null, { stroke: '$gold', line_width: 2 }), ...bulbs, ...name] }] }
    ];
}

// ----- The ground before it: flagstones, clipped hedges behind iron rails, two green lamps -----
function grounds() {
    const X = 1025, y0 = FRONT, y1 = 622, steps = [rect(-X, y0, X * 2, y1 - y0, '#6d675a')], r = random(5);
    for (let row = 0, y = y0; y < y1 - 1; y += 40, row++) for (let x = -X - (row % 2) * 40; x < X; x += 80) { const a = Math.max(x, -X), b = Math.min(x + 80, X); if (b - a > 2) steps.push(rect(a + 1, y + 1, b - a - 2, 38, r() < .5 ? '#7a7466' : r() < .5 ? '#736d5f' : '#807a6b')); }
    steps.push(rect(-62, y0, 124, y1 - y0, '#17382d'), rect(-55, y0, 2.5, y1 - y0, '#d8b46a'), rect(52.5, y0, 2.5, y1 - y0, '#d8b46a'), rect(-70, y0, 140, 22, '#a2967c'), rect(-70, y0 + 20, 140, 3, 'rgba(0,0,0,0.4)'));
    const beds = [[-1000, -480], [-400, -190], [190, 400], [480, 1000]], leafy = [], rail = [];
    for (const [a, b] of beds) {
        steps.push(rect(a, 512, b - a, 78, '#1b1510'), rect(a, 512, b - a, 78, null, { stroke: '#a2967c', line_width: 5 }));
        for (let i = 0; i < (b - a) / 5; i++) leafy.push(circle(a + 12 + r() * (b - a - 24), 522 + r() * 50, 4 + r() * 5, r() < .5 ? '#2f5a34' : r() < .85 ? '#3f7341' : '#d9dfd0'));
        for (let x = a + 4; x <= b - 3; x += 16) rail.push(rect(x - 1.4, 587, 2.8, 2.8, '#14181a'));
    }
    const lamp = (s, i) => ({ name: `lamp_${i}`, at: [s * 160, 600], layers: [
        { layer: 0, height: 0, thickness: 12, sides: '#0f241d', steps: [circle(0, 0, 11, '#17382d')] },
        { layer: 1, height: 12, thickness: 122, cover: false, sides: '#17382d', steps: [circle(0, 0, 4, '#17382d')] },
        { layer: 2, height: 134, thickness: 30, solid: false, cover: false, sides: '#ffd592', steps: [poly(oval(0, 0, 13, 13, 0, 6), '#ffe3ac', { emits: { strength: .6, reach: 190, color: '#ffcf8a' } })] },
        { layer: 3, height: 164, thickness: 9, solid: false, cover: false, sides: '#0f241d', steps: [poly(oval(0, 0, 8, 8, 0, 6), '#1f4a3c'), circle(0, 0, 2.5, '#d8b46a')] }] });
    return { extends: 'engine:building', data: { label: 'The Ashgrove\'s forecourt' }, look: { layer: -60 }, components: [
        { name: 'ground', at: [0, 0], layers: [{ layer: 0, height: 0, thickness: .2, solid: false, cover: false, steps }] },
        // (a hedge a part: a part collides as one box round all it holds)
        ...beds.map(([a, b], i) => ({ name: `hedge_${i}`, at: [0, 0], layers: [{ layer: 0, height: 0, thickness: 38, cover: false, sides: '#1c3a20', steps: [rect(a + 8, 520, b - a - 16, 54, '#27502c')] }] })),
        { name: 'leaves', at: [0, 0], layers: [{ layer: 1, height: 38.5, thickness: 0, solid: false, steps: leafy }] },
        { name: 'rails', at: [0, 0], layers: [{ layer: 0, height: 0, thickness: 44, solid: false, cover: false, sides: '#14181a', steps: rail }, { layer: 1, height: 44, thickness: 3, solid: false, cover: false, sides: '#14181a', steps: beds.map(([a, b]) => rect(a, 586, b - a, 5, '#22282a')) }] },
        lamp(-1, 0), lamp(1, 1)] };
}

const light = (x, y, radius, color, intensity, glow = .3) => ({ shape: 'point', position: [x, y], radius, color, intensity, glow });
const library = {
    library_id: 'ashgrove',
    description: 'The Ashgrove, the mansion block on Foundry Rd, after classic\'s: pale brick wings and tower, a carved teal bay under a copper dome. Written by tools/ashgrove.mjs: change it there, never here.',
    resources: PARTS,
    templates: {
        building: { extends: 'engine:building', blocks_light: true, data: { label: 'The Ashgrove', map_mark: 'map_ui:mark_attractions', camera_out: { zoom: .6, reach: 1300, fade: 900 } },
            lights: [light(0, 720, 460, '#ffcf8a', 1, .4), light(-312, 540, 300, '#ffd9a0', .6), light(312, 540, 300, '#ffd9a0', .6), light(-725, 580, 330, '#ffd9a0', .55), light(725, 580, 330, '#ffd9a0', .55)],
            components: [...tower(), ...wing(-1), ...wing(1), ...bay(), ...canopy()], look: { layer: 1, lean: 2, values: VALUES } },
        grounds: grounds()
    }
};
writeFileSync(FILE, JSON.stringify(tidy(library)) + '\n');
console.log(`ashgrove.json: ${Math.round(JSON.stringify(tidy(library)).length / 1024)} KB, ${library.templates.building.components.length} parts`);
