// ===== LV0 BASEMENT =====
// ROOMS UNSEEN: what lies over the rooms of a map she is not in, after the classic's veil. A room she is not in sits in a
// soft shadow, lifted as the doors between stand open; from under the open sky the whole building has its roof on. Both
// lie at the height of the walls' tops, where the rooms open to the camera, over the night and under the weather.
import { artScene } from './art.mjs';
import { readColor, mixColors } from './colors.mjs';

const fail = (where, message) => { throw new TypeError(`${where}: ${message}`); }, plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
/**
 * A roof and its defaults.
 * - fill, seam, spacing: its covering, and the lines laid across it (their colour and how far apart; `along` 'x' or 'y').
 * - rim, edge, side, width, thick: the parapet round it: its top, the bright line on its lip, its outer face, how wide it is
 *   and how far it stands over the walls.
 * - vents: how many of its rooms have a vent on the roof over them (0 to 1). `vent`: [its box, its grille].
 * - dark: the most the night may darken it (0..1), so its shape still shows.
 * - weather: `{state: [colour, amount]}`: what the weather that lies on the world turns it toward, and how far.
 */
export const ROOF = Object.freeze({ fill: '#564c66', seam: 'rgba(16,10,28,0.42)', spacing: 46, along: 'y', rim: '#7d7090', edge: 'rgba(255,226,196,0.6)', side: '#2c243a', width: 9, thick: 12, vents: .5, vent: Object.freeze(['#74688a', '#231c30']), dark: .6,
    weather: Object.freeze({ rain: Object.freeze(['#171226', .35]), snow: Object.freeze(['#8487a6', .72]) }) });
/**
 * How a map shows the rooms she is not in, and the defaults (the classic's).
 * - veil: the shadow's colour. `away`: how much of it lies on a room she is not in (0..1), `spill` how far a door standing
 *   open lifts it, `feather` world units over which it comes in from the walls, `rate` how fast it follows (a second).
 * - roof: the roof seen from an outdoor room (ROOF's fields), or null for none; `roof_rate` how fast it comes and goes, and `peek` (0..1)
 *   how much of it stays where it would hide her (she stands by the wall and the camera looks from over the house).
 */
export const ROOM_LOOK = Object.freeze({ veil: '#100822', away: .45, spill: .85, feather: 18, rate: 5, roof: ROOF, roof_rate: 4, peek: .25 });

const share = v => Number.isFinite(v) && v >= 0 && v <= 1, only = (record, base, where) => { if (!plain(record)) fail(where, `is {${Object.keys(base).join(', ')}}`); for (const k of Object.keys(record)) if (!Object.hasOwn(base, k)) fail(where, `unknown field ${k} (one of ${Object.keys(base).join(', ')})`); };
/** A map's `room_look` checked and filled in from ROOM_LOOK; false is none of it. */
export function readRoomLook(record = {}, where = 'room_look') {
    if (record === false) return null;
    only(record, ROOM_LOOK, where); const out = { ...ROOM_LOOK, ...record };
    readColor(out.veil); if (!share(out.away) || !share(out.spill) || !share(out.peek)) fail(where, 'away, spill and peek are 0..1');
    if (!(out.feather >= 0) || !(out.rate > 0) || !(out.roof_rate > 0)) fail(where, 'feather is world units, rate and roof_rate above 0');
    if (out.roof !== null && out.roof !== ROOF) {
        only(out.roof, ROOF, `${where}.roof`); const roof = { ...ROOF, ...out.roof };
        for (const k of ['fill', 'seam', 'rim', 'edge', 'side']) readColor(roof[k]);
        if (!(roof.spacing > 4) || !['x', 'y'].includes(roof.along) || !(roof.width >= 0) || !(roof.thick >= 0) || !share(roof.vents) || !share(roof.dark) || !Array.isArray(roof.vent) || roof.vent.length !== 2) fail(`${where}.roof`, 'spacing is world units (above 4), along x or y, width and thick world units, vents and dark 0..1 and vent [box, grille]');
        roof.vent.forEach(readColor); for (const [state, w] of Object.entries(roof.weather)) { if (!Array.isArray(w) || !share(w[1])) fail(`${where}.roof.weather.${state}`, 'is [colour, 0..1]'); readColor(w[0]); }
        out.roof = Object.freeze(roof);
    }
    return Object.freeze(out);
}

// (a square's distance, so the corner of a wall goes with the wall)
const near = (r, x, y) => Math.max(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
/**
 * What a map's roof covers: `{strips, loops, rooms}`. Its indoor rooms and the walls round them, as far as `wall` units
 * out (a wall between a room and a veranda is the room's), never an outdoor room. `strips` are rectangles that fill it,
 * `loops` its outline ([x, y] points, a court inside it going round the other way). Null with no outdoor room to see it from.
 */
export function roofShape(rooms, { size, wall = 60 } = {}) {
    const inn = rooms.filter(r => r.type !== 'outdoor'), out = rooms.filter(r => r.type === 'outdoor').flatMap(r => r.rects); if (!inn.length || !out.length) return null;
    const rects = inn.flatMap(r => r.rects), cuts = (a, s, end) => [...new Set([0, end, ...[...rects, ...out].flatMap(r => [r[a], r[a] + r[s]]).filter(v => v > 0 && v < end)])].sort((p, q) => p - q);
    const xs = cuts('x', 'w', size[0]), ys = cuts('y', 'h', size[1]), W = xs.length - 1, H = ys.length - 1;
    const has = new Set(); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2, d = Math.min(...rects.map(r => near(r, x, y))), o = Math.min(...out.map(r => near(r, x, y)));
        if (d === 0 || (o > 0 && d <= Math.min(wall, o))) has.add(j * W + i);
    }
    const on = (i, j) => i >= 0 && j >= 0 && i < W && j < H && has.has(j * W + i), strips = [], next = new Map();
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (on(i, j)) { const a = i; while (on(i + 1, j)) i++; strips.push({ x: xs[a], y: ys[j], w: xs[i + 1] - xs[a], h: ys[j + 1] - ys[j] }); }
    // each side of the cells with nothing past it, going round clockwise, end to end
    const side = (a, b) => { const k = a.join(); (next.get(k) ?? next.set(k, []).get(k)).push(b); };
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (on(i, j)) {
        if (!on(i, j - 1)) side([i, j], [i + 1, j]); if (!on(i + 1, j)) side([i + 1, j], [i + 1, j + 1]);
        if (!on(i, j + 1)) side([i + 1, j + 1], [i, j + 1]); if (!on(i - 1, j)) side([i, j + 1], [i, j]);
    }
    const loops = [];
    while (next.size) {
        const start = next.keys().next().value, loop = []; let at = start.split(',').map(Number);
        do { loop.push(at); const k = at.join(), to = next.get(k), b = to.pop(); if (!to.length) next.delete(k); at = b; } while (at.join() !== start);
        const turns = loop.filter((p, n) => { const a = loop.at(n - 1), b = loop[(n + 1) % loop.length]; return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0]); });
        loops.push(turns.map(([i, j]) => [xs[i], ys[j]]));
    }
    return { strips, loops, rooms: inn };
}

/** Whether a roof (roofShape's) is drawn over a point on the ground, or within `margin` of it, by a camera (`view`) looking at it aslant. */
export function underRoof(shape, view, [x, y], { height = 0, look = ROOM_LOOK, margin = 26 } = {}) {
    const k = view.k(height + (look.roof?.thick ?? 0)), [cx, cy] = view.camera, px = cx + (x - cx) / k, py = cy + (y - cy) / k;
    return shape.strips.some(s => near(s, px, py) < margin / k);
}

/** Each room moved a step toward how it is seen: `{veil: Map(id -> 0..1), roof: 0..1}` eased in place over `seconds`. `hidden`: the roof would hide her (underRoof). */
export function easeRooms(state, rooms, { here = null, openness = () => 0, look = ROOM_LOOK, hidden = false, seconds = 1 / 60 }) {
    const outside = rooms.find(r => r.id === here)?.type === 'outdoor', k = rate => 1 - Math.exp(-rate * seconds), glide = (from, to, by) => { const v = from + (to - from) * by; return Math.abs(v - to) < .003 ? to : v; };
    for (const r of rooms) {
        const to = !here || r.id === here || r.type === 'outdoor' ? 0 : look.away * (1 - look.spill * Math.min(1, Math.max(0, openness(r.id))));
        state.veil.set(r.id, state.veil.has(r.id) ? glide(state.veil.get(r.id), to, k(look.rate)) : to);
    }
    const roof = outside && look.roof ? hidden ? look.peek : 1 : 0; state.roof = state.roof === undefined ? roof : glide(state.roof, roof, k(look.roof_rate));
    return state;
}

const FEATHERS = [0, .2, .4, .6, .8, 1];
const box = (out, view, k, x, y, w, h) => { const [a, b] = view.scaled(x, y, k), [c, d] = view.scaled(x + w, y + h, k); out.push(['move', a, b], ['line', c, b], ['line', c, d], ['line', a, d], ['close']); };
const faded = (color, by) => { const [r, g, b, a] = readColor(color); return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${Math.round(a * by * 1000) / 1000})`; };
/**
 * The packets over the rooms she is not in, for `view` (a heightView): the veils of `state` (easeRooms), then the roof
 * (`shape`, roofShape's) as much as it is on. `height` is where the walls' tops are. `night` `{tint, amount}` darkens the
 * roof as the sky is dark, `cover` `{state: 0..1}` is what the weather has left on it.
 */
export function roomCoverPackets({ view, rooms, state, shape = null, look = ROOM_LOOK, height = 0, night = null, cover = {} }) {
    const scene = new artScene(), kw = view.k(height), roof = shape && look.roof ? state.roof ?? 0 : 0;
    if (roof < 1) for (const r of rooms) {
        const veil = state.veil.get(r.id) ?? 0; if (veil < .004) continue;
        // (in steps from the walls in: together they come to the veil's own depth)
        const step = 1 - Math.pow(1 - veil, 1 / FEATHERS.length);
        for (const inset of FEATHERS) { const path = [], by = inset * look.feather; for (const q of r.rects) if (q.w > by * 2 && q.h > by * 2) box(path, view, kw, q.x + by, q.y + by, q.w - by * 2, q.h - by * 2); if (path.length) scene.fill(path, faded(look.veil, step)); }
    }
    if (roof > 0) {
        const R = look.roof, tint = night ? readColor(night.tint) : null, dark = tint ? Math.min(R.dark, tint[3]) * Math.min(1, Math.max(0, night.amount)) : 0, sky = tint ? `rgb(${tint.slice(0, 3).map(v => Math.round(v * 255)).join()})` : null;
        const shown = color => { let c = color; const alpha = readColor(color)[3]; for (const [s, [to, by]] of Object.entries(R.weather)) if (cover[s] > 0) c = mixColors(c, faded(to, alpha), by * Math.min(1, cover[s])); if (dark > 0) c = mixColors(c, faded(sky, alpha), dark); return faded(c, roof); };
        const top = view.k(height + R.thick), ring = (path, k) => { for (const loop of shape.loops) { loop.forEach(([x, y], i) => path.push([i ? 'line' : 'move', ...view.scaled(x, y, k)])); path.push(['close']); } return path; };
        // its outer face, on the sides turned to the camera
        const [cx, cy] = view.camera, sides = [];
        for (const loop of shape.loops) loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length]; if ((cx - a[0]) * (b[1] - a[1]) - (cy - a[1]) * (b[0] - a[0]) > 0) sides.push(['move', ...view.scaled(...a, kw)], ['line', ...view.scaled(...b, kw)], ['line', ...view.scaled(...b, top)], ['line', ...view.scaled(...a, top)], ['close']); });
        if (sides.length) scene.fill(sides, shown(R.side));
        scene.fill(ring([], top), shown(R.fill));
        const seams = [], S = R.spacing, x = R.along === 'x';
        for (const s of shape.strips) for (let at = Math.ceil((x ? s.y : s.x) / S) * S; at < (x ? s.y + s.h : s.x + s.w); at += S) seams.push(['move', ...view.scaled(x ? s.x : at, x ? at : s.y, top)], ['line', ...view.scaled(x ? s.x + s.w : at, x ? at : s.y + s.h, top)]);
        if (seams.length) scene.stroke(seams, shown(R.seam), 1.6);
        // a vent over some rooms: its box, and the grille in it, off the middle so they never stand in a row
        const boxes = [], grilles = [], lift = view.k(height + R.thick + 14), walls = [];
        shape.rooms.forEach((r, i) => {
            const q = r.rects[0], roll = (i * .618034 + .37) % 1; if (roll > R.vents || Math.min(q.w, q.h) < 160) return;
            const w = 46, h = 38, vx = q.x + q.w * (.3 + .4 * ((i * .414 + .2) % 1)) - w / 2, vy = q.y + q.h * (.32 + .36 * ((i * .732 + .5) % 1)) - h / 2;
            const foot = [], head = []; box(foot, view, top, vx, vy, w, h); box(head, view, lift, vx, vy, w, h); for (let n = 0; n < 4; n++) { const m = (n + 1) % 4, a = foot[n], b = foot[m], c = head[m], d = head[n]; walls.push(['move', a[1], a[2]], ['line', b[1], b[2]], ['line', c[1], c[2]], ['line', d[1], d[2]], ['close']); }
            boxes.push(...head); for (let n = 0; n < 4; n++) box(grilles, view, lift, vx + 7, vy + 6 + n * 7, w - 14, 3.5);
        });
        if (boxes.length) { scene.fill(walls, shown(R.vent[1])); scene.fill(boxes, shown(R.vent[0])); scene.fill(grilles, shown(R.vent[1])); }
        // the parapet, its line inside the edge: laid as the outline and the same moved in
        const inner = shape.loops.map(loop => loop.map((p, i) => { const a = loop.at(i - 1), b = loop[(i + 1) % loop.length], u = [Math.sign(p[0] - a[0]), Math.sign(p[1] - a[1])], v = [Math.sign(b[0] - p[0]), Math.sign(b[1] - p[1])]; return [p[0] + (-u[1] - v[1]) * R.width, p[1] + (u[0] + v[0]) * R.width]; }));
        const rim = []; shape.loops.forEach((loop, l) => loop.forEach((a, i) => { const j = (i + 1) % loop.length; rim.push(['move', ...view.scaled(...a, top)], ['line', ...view.scaled(...loop[j], top)], ['line', ...view.scaled(...inner[l][j], top)], ['line', ...view.scaled(...inner[l][i], top)], ['close']); }));
        if (R.width > 0) scene.fill(rim, shown(R.rim));
        scene.stroke(ring([], top), shown(R.edge), 1.6);
    }
    return scene.finish();
}
