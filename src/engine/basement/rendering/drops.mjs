// ===== LV0 BASEMENT =====
// DROPS: rain on a pane of glass, in flat shapes. A facade panel with `drops` is a window the weather wets: beads sit
// on it as long as the weather has left it wet, and while it falls some gather at the top and run down, by fits and
// starts, each leaving a wet streak and a few beads behind and wiping its lane clear. Every drop is worked out from the
// time and its own number alone, so nothing is kept or stepped, and the same moment always draws the same glass.
const fail = (where, message) => { throw new TypeError(`${where}: ${message}`); };
/**
 * A pane's drops and their defaults, in the panel's units.
 * - state: the weather that wets it (`rain`): its cover is how wet the glass is, its amount how hard it falls.
 * - density: beads on 1000 square units of glass, all wet. `size`: [least, most] radius of a bead.
 * - runners: how many run at once on 100 units' width of glass at the normal intensity. `run`: [least, most] radius of one.
 * - fall: [least, most] seconds a run takes down the pane.
 * - fill, shade, glint, trail: a drop's body, its dark lower side, its bright point, the streak left behind.
 * - panes: [[x, y, width, height], ...] the glass between the bars, in the panel's frame (x from its middle, y from its top);
 *   without it the whole panel, cut at its `bars`.
 * - arch: [x, y, radius] for a round-headed window: above y the glass ends at this circle, in the panel's frame.
 */
export const DROPS = Object.freeze({ state: 'rain', density: 9, size: Object.freeze([.7, 1.7]), runners: 3, run: Object.freeze([1.7, 2.6]), fall: Object.freeze([3.5, 8]),
    fill: 'rgba(196,220,255,0.38)', shade: 'rgba(14,12,40,0.42)', glint: 'rgba(255,255,255,0.9)', trail: 'rgba(200,222,255,0.2)', panes: null, arch: null });
/** Checks a panel's `drops` and fills in the defaults. */
export function readDrops(drops, where = 'drops') {
    if (!drops || typeof drops !== 'object' || Array.isArray(drops)) fail(where, `is {${Object.keys(DROPS).join(', ')}}`);
    for (const key of Object.keys(drops)) if (!Object.hasOwn(DROPS, key)) fail(where, `unknown field ${key} (one of ${Object.keys(DROPS).join(', ')})`);
    const d = { ...DROPS, ...drops }, pair = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[0] > 0 && v[1] >= v[0];
    if (typeof d.state !== 'string' || !d.state) fail(where, 'state names a weather');
    for (const key of ['density', 'runners']) if (!(Number.isFinite(d[key]) && d[key] >= 0)) fail(where, `${key} is a number (>= 0)`);
    for (const key of ['size', 'run', 'fall']) if (!pair(d[key])) fail(where, `${key} is [least, most], both above 0`);
    if (d.panes !== null && !(Array.isArray(d.panes) && d.panes.length && d.panes.every(p => Array.isArray(p) && p.length === 4 && p.every(Number.isFinite) && p[2] > 0 && p[3] > 0))) fail(where, 'panes is [[x, y, width, height], ...] in the panel\'s frame');
    if (d.arch !== null && !(Array.isArray(d.arch) && d.arch.length === 3 && d.arch.every(Number.isFinite) && d.arch[2] > 0)) fail(where, 'arch is [x, y, radius] in the panel\'s frame');
    return d;
}
// a number in 0..1 from a few whole ones, the same on every machine
function hash(a, b, c = 0) { let h = Math.imul((a | 0) ^ 2166136261, 16777619); h = Math.imul(h ^ (b | 0) ^ (h >>> 13), 16777619); h = Math.imul(h ^ (c | 0) ^ (h >>> 15), 1540483477); h ^= h >>> 13; h = Math.imul(h, 16777619); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const clamp = v => Math.max(0, Math.min(1, v)), mix = ([a, b], t) => a + (b - a) * t, TAU = Math.PI * 2;
const ring = (x, y, rx, ry, n) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * TAU) * rx, y + Math.sin(i / n * TAU) * ry]);
// how far down a run has come at share `u` of its time, 0 to 1: it catches, lets go, catches again, and never climbs
const slide = (u, p, q) => u + .55 * (Math.sin(TAU * 2 * u + p) - Math.sin(p)) / (TAU * 2) + .4 * (Math.sin(TAU * 5 * u + q) - Math.sin(q)) / (TAU * 5);
/**
 * The drops on a pane `w` by `h` at `time` seconds: outlines in its own frame (x and y from its top left corner), by what
 * they are painted with: `{trail, fill, shade, glint}`, each a list of point lists. `wet` (0 to 1) is how much of its beads
 * it has, `falling` how hard the weather comes down (0 none, 1 normal), `seed` a whole number of its own, `at` the pane's
 * top left corner in the panel's frame (for its `arch`), `px` how many pixels a unit of it shows as: a drop
 * seen small has fewer points, and one of a few pixels no dark side.
 */
export function dropShapes(w, h, drops, { wet = 1, falling = 1, time = 0, seed = 0, at = [0, 0], px = 30 } = {}) {
    const out = { trail: [], fill: [], shade: [], glint: [] }, runs = [], arch = drops.arch, points = r => Math.min(28, Math.round(3 + 1.1 * Math.sqrt(r * px) + .3 * r * px));   // (to an outline that size)
    const low = r => { const n = Math.max(2, Math.round(points(r) / 2)); return Array.from({ length: n + 1 }, (_, i) => .15 + i * 2.5 / n); };   // (the angles of its lower side)
    // how much room there is to the round head at a point (all of it below the head, and in a square window)
    const room = (x, y) => arch && y + at[1] < arch[1] ? arch[2] - Math.hypot(x + at[0] - arch[0], y + at[1] - arch[1]) : Infinity;
    const body = (x, y, r) => {
        r = Math.min(r, room(x, y) - .6); if (r <= .2) return;
        out.fill.push(ring(x, y, r, r * 1.08, points(r)));
        if (r > 1 && r * px > 2.4) { const turns = low(r); out.shade.push([...turns.map(a => [x + Math.cos(a) * r, y + Math.sin(a) * r * 1.08]), ...turns.map(a => [x + Math.cos(a) * r * .72 - r * .1, y + Math.sin(a) * r * .6]).reverse()]); }
        if (r > .55 && r * px > 1.2) out.glint.push(ring(x - r * .34, y - r * .38, r * .27, r * .27, points(r * .27)));
    };
    // those that run
    const base = Math.max(.7, w * drops.runners / 100), most = Math.ceil(base * 3);
    for (let m = 0; m < most; m++) {
        const strength = clamp(base * falling - m); if (strength <= 0) break;
        const period = mix(drops.fall, hash(seed, m, 1)) / .62, turn = time / period + hash(seed, m, 2), go = Math.floor(turn), u = turn - go, a = hash(seed, m * 977 + go, 3), b = hash(seed, m * 977 + go, 4), c = hash(seed, m * 977 + go, 5);
        const r0 = mix(drops.run, b) * strength, p = a * TAU, q = c * TAU, x0 = r0 * 2 + a * Math.max(0, w - r0 * 4);
        const way = y => x0 + r0 * (.75 * Math.sin(y * .085 + p) + .3 * Math.sin(y * .23 + q));
        const run = clamp(u / .62), y = h * slide(run, p, q), dry = 1 - clamp((u - .62) / .38), tail = 1.9 + 1.1 * b;
        const r = Math.min(r0 * Math.min(1, .25 + y / (r0 * 3)) * clamp((h - y) / (r0 * 1.2)), room(way(y), y - r0 * 2) * .5), reach = Math.min(y, 14 + 26 * b) * dry ** .5;
        runs.push({ way, y, r0, reach: reach + 16, dry });
        // the streak: a ribbon back along its way, narrowing to nothing
        const from = r * tail * .6;   // (from the drop's own point)
        if (reach > from + 2 && dry > .1) { const left = [], right = [], n = points(reach / 4), tip = Math.max(0, y - r * tail); for (let i = 0; i <= n; i++) { const t = i / n, yy = Math.max(0, y - from - (reach - from) * t); if (room(way(yy), yy) < r0) break; const half = r0 * .52 * (1 - t * t) * dry; left.push([way(yy) - half, yy]); right.push([way(yy) + half, yy]); } if (left.length > 1) out.trail.push([...left, ...right.reverse(), ...(r > .3 ? [[way(tip), tip]] : [])]); }   // (notched round the point)
        // what it leaves behind: small beads that dwindle as it draws away
        for (let k = 1; k * 6.5 < h; k++) { const yy = (k + hash(seed, m * 31 + k, go) * .7) * 6.5, d = y - yy; if (d < r0 * 3.4 || d > 52) continue; const s = r0 * (.24 + .24 * hash(seed, k, m + go)) * (1 - d / 52) * dry; if (s > .25) body(way(yy) + (hash(seed, k, 9) - .5) * r0 * .5, yy, s); }
        if (r < .3) continue;
        // the drop itself: round below, drawn up to a point above
        const x = way(y), long = r * tail, half = Math.max(3, Math.round(points(r) * .7)), cuts = Math.max(3, Math.round(points(r) * .5)), side = (t, d) => [way(y - long * t) + d * r * Math.pow(1 - t, 1.5) * (1 + 1.5 * t), Math.max(0, y - long * t)], pts = [];
        for (let i = 0; i <= half; i++) { const t = i / half * Math.PI; pts.push([x + Math.cos(t) * r, y + Math.sin(t) * r]); }
        for (let i = 1; i <= cuts; i++) pts.push(side(i / cuts, -1));
        for (let i = cuts - 1; i > 0; i--) pts.push(side(i / cuts, 1));
        out.fill.push(pts);
        const turns = low(r);
        out.shade.push([...turns.map(t => [x + Math.cos(t) * r, y + Math.sin(t) * r]), ...turns.map(t => [x + Math.cos(t) * r * .7 - r * .1, y + Math.sin(t) * r * .56]).reverse()]);
        out.glint.push(ring(x - r * .32, y - r * .42, r * .2, r * .36, points(r * .3)));
    }
    // those that sit: each lands, stays its while, dries, and lands again elsewhere, in a square of the glass of its own so
    // that no two lie on one another (taken in a scattered order, for a pane that dries evenly)
    const cell = Math.sqrt(1000 / Math.max(.01, drops.density)), across = Math.max(1, Math.round(w / cell)), down = Math.max(1, Math.round(h / cell)), count = drops.density > 0 ? across * down : 0;
    let step = Math.max(1, Math.round(count * .618)); for (let a = step, b = count; b;) { [a, b] = [b, a % b]; if (!b && a > 1) { a = ++step; b = count; } }   // (a step that visits every square once)
    for (let i = 0; i < count; i++) {
        const there = clamp((wet - i / count) * count * .25); if (there <= 0) break;
        const period = 14 + 26 * hash(seed, i, 11), turn = time / period + hash(seed, i, 12), go = Math.floor(turn), u = (turn - go) * period, a = hash(seed, i * 613 + go, 13), b = hash(seed, i * 613 + go, 14), c = hash(seed, i * 613 + go, 15);
        const land = clamp(u / .22), s = land * (1 + .5 * (1 - land) * Math.sin(land * Math.PI)) * clamp((period - u) / 3);
        let r = mix(drops.size, c * c) * s * there; const m = drops.size[1], n = i * step % count, x = Math.max(m, Math.min(w - m, (n % across + .5 + (a - .5) * .86) * w / across)), y = Math.max(m, Math.min(h - m, (Math.floor(n / across) + .5 + (b - .5) * .86) * h / down));
        // a lane just run is wiped clear, and fills again
        for (const o of runs) { const d = o.y - y; if (d > -o.r0 && d < o.reach && Math.abs(o.way(y) - x) < o.r0 * 1.15 + r) r *= 1 - o.dry * (1 - clamp(d / o.reach) ** 3); }
        if (r > .28) body(x, y, r);
    }
    return out;
}
