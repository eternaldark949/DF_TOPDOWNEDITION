// ===== LV0 BASEMENT =====
// DRIVEWAYS: ways off a street into a lot, as data. A map's `driveways` each name a road, the side of it and a spot
// along it; there the kerb is opened, the road's surface runs on over the pavement (and `depth` into the lot), kerbs
// turn in along both sides, and what stood in the way (a tree, a lamp, a parked car in the mouth) is left out. The
// street's own data is never edited: take the driveway away and the kerb and the tree are back.
// One with a `through` is a way in that traffic uses: cars turn in there, stop in the lot and come out by another.

/** A driveway's fields and their defaults (lengths in world units, 50 to a metre). */
export const DRIVEWAY = Object.freeze({
    road: null,            // the id of the road it leaves (a straight one, along x or along y)
    side: 'north',         // the side of the road it is on: 'north' or 'south' of one along x, 'east' or 'west' of one along y
    at: null,              // its middle, along the road (an x or a y)
    width: 200,            // across it, between its kerbs
    depth: 0,              // how far it runs on into the lot, past the pavement
    flare: 60,             // the radius its corners open out by at the road
    margin: 30,            // clear ground kept either side of it, over the pavement
    mouth: 150,            // how far out into the road its mouth is kept clear (of parked cars)
    turn: 110,             // and how far either side of it there: the room a car needs to turn in
    surface: null,         // the drawing paint of its ground, {material} or {fill, ...}
    kerb: null,            // the paint of its kerbs ({fill, stroke, thickness, sides, ...}); null: as the kerb it opens
    through: null          // the way traffic takes through the lot, in here and out by another driveway (THROUGH); null: none does
});
/** A driveway's `through`: the fields and their defaults. Cars take it from the lane beside it, so it runs the way that lane does. */
export const THROUGH = Object.freeze({
    to: null,              // the `at` of the driveway it comes out by, on the same side of the same road
    by: null,              // the points it goes by in the lot, in order: [[x, y], ...]
    stop: null,            // where a car stops on it: [x, y]
    stay: Object.freeze([6, 14]),   // for how many seconds: [least, most]
    most: 1,               // how many cars are on it, or on their way to it, at once
    chance: .3,            // how likely a car whose way goes past is to call in
    every: 60,             // once nobody has called in for this many seconds, a car sets out for it (0: only those going past)
    turn: 240,             // the radius its corners are driven at, where there is room
    speed: 110             // the most a car does on it (units a second)
});
const SIDES = Object.freeze({ north: ['x', -1], south: ['x', 1], west: ['y', -1], east: ['y', 1] });
const CAR_WAY = 60;   // half the strip of pavement a car coming in or out drives over
const SURFACE = Object.freeze({ fill: '#1c1a20' }), KERB = Object.freeze({ fill: '#3b3542', thickness: 5, sides: '#2a2531' });
const KERB_REACH = 30, KERB_WIDTH = 10, ARC = 8;   // (a floor step this near the road's edge and no deeper is its kerb)
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);

const point = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
function readThrough(through, where) {
    if (!plain(through)) throw new TypeError(`${where} is {${Object.keys(THROUGH).join(', ')}}`);
    for (const key of Object.keys(through)) if (!Object.hasOwn(THROUGH, key)) throw new TypeError(`Unknown ${where} field: ${key} (one of ${Object.keys(THROUGH).join(', ')})`);
    const out = { ...THROUGH, ...through };
    if (!Number.isFinite(out.to)) throw new TypeError(`${where}.to is the \`at\` of the driveway it comes out by`);
    if (!Array.isArray(out.by) || !out.by.length || !out.by.every(point)) throw new TypeError(`${where}.by is a list of points [x, y] in the lot`);
    if (!point(out.stop)) throw new TypeError(`${where}.stop is a point [x, y]`);
    if (!(Array.isArray(out.stay) && out.stay.length === 2 && out.stay.every(v => Number.isFinite(v) && v >= 0) && out.stay[0] <= out.stay[1])) throw new TypeError(`${where}.stay is [least, most] seconds`);
    if (!(Number.isInteger(out.most) && out.most >= 0)) throw new TypeError(`${where}.most is a whole number of cars`);
    if (!(Number.isFinite(out.chance) && out.chance >= 0 && out.chance <= 1)) throw new TypeError(`${where}.chance is from 0 to 1`);
    if (!(Number.isFinite(out.every) && out.every >= 0)) throw new TypeError(`${where}.every is seconds, 0 or more`);
    for (const key of ['turn', 'speed']) if (!(Number.isFinite(out[key]) && out[key] > 0)) throw new TypeError(`${where}.${key} is above 0`);
    return out;
}
/** A driveway checked and filled in from the defaults. Unknown fields are refused. */
export function readDriveway(driveway, where = 'driveway') {
    if (!plain(driveway)) throw new TypeError(`${where} is {${Object.keys(DRIVEWAY).join(', ')}}`);
    for (const key of Object.keys(driveway)) if (!Object.hasOwn(DRIVEWAY, key)) throw new TypeError(`Unknown ${where} field: ${key} (one of ${Object.keys(DRIVEWAY).join(', ')})`);
    const out = { ...DRIVEWAY, ...driveway };
    if (typeof out.road !== 'string' || !out.road) throw new TypeError(`${where}.road is the id of the road it leaves`);
    if (!Object.hasOwn(SIDES, out.side)) throw new TypeError(`${where}.side is one of ${Object.keys(SIDES).join(', ')}`);
    if (!Number.isFinite(out.at)) throw new TypeError(`${where}.at is its middle, along the road`);
    if (!(Number.isFinite(out.width) && out.width > 0)) throw new TypeError(`${where}.width is a length above 0`);
    for (const key of ['depth', 'flare', 'margin', 'mouth', 'turn']) if (!(Number.isFinite(out[key]) && out[key] >= 0)) throw new TypeError(`${where}.${key} is a length of 0 or more`);
    if (out.through !== null) out.through = readThrough(out.through, `${where}.through`);
    for (const key of ['surface', 'kerb']) if (out[key] !== null && !plain(out[key])) throw new TypeError(`${where}.${key} is drawing paint, {material} or {fill, ...}`);
    return out;
}

const corners = step => step.shape === 'rectangle' ? [[step.x, step.y], [step.x + step.width, step.y + step.height]] : step.shape === 'polygon' && step.points.length === 4 ? step.points : null;
const span = (points, k) => { const v = points.map(p => p[k]); return [Math.min(...v), Math.max(...v)]; };

// One driveway laid against its road: its frame (u along the road, v away from it, into the lot) and how deep the pavement is there.
function lay(definition, raw, i) {
    const d = readDriveway(raw, `driveways[${i}]`), road = (definition.streets?.roads ?? []).find(r => String(r.id) === d.road), [axis, way] = SIDES[d.side];
    if (!road) throw new TypeError(`driveways[${i}] leaves road ${d.road}, which the map's streets do not have`);
    const along = axis === 'x', n = along ? 1 : 0, half = (road.thickness ?? 0) / 2, line = (road.stops ?? []).map(s => s[n]);
    if (!line.length || !(half > 0) || line.some(v => Math.abs(v - line[0]) > 1)) throw new TypeError(`driveways[${i}]: road ${d.road} does not run straight along ${axis}, so it has no ${d.side} side`);
    const edge = line[0] + way * half, world = (u, v) => along ? [u, edge + way * v] : [edge + way * v, u], from = d.at - d.width / 2, to = d.at + d.width / 2;
    let pavement = 0;
    for (const p of definition.pavements ?? []) {
        const [u0, u1] = along ? [p.x, p.x + p.w] : [p.y, p.y + p.h], a = way * ((along ? p.y : p.x) - edge), b = way * ((along ? p.y + p.h : p.x + p.w) - edge);
        if (u0 < to && u1 > from && Math.min(a, b) < KERB_REACH && Math.max(a, b) > 0) pavement = Math.max(pavement, Math.max(a, b));
    }
    return { ...d, i, along, way, edge, world, from, to, pavement, end: pavement + d.depth };
}
const boxOf = (l, u0, u1, v0, v1) => { const a = l.world(u0, v0), b = l.world(u1, v1); return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) }; };

/** The ground each of a map's driveways takes, from the road's edge to its end in the lot: `[{x, y, w, h}]`. No row lays a building on it. */
export function drivewayGround(definition) { return (definition.driveways ?? []).map((d, i) => { const l = lay(definition, d, i); return boxOf(l, l.from, l.to, 0, l.end); }); }

/**
 * The ways through a map's lots its traffic takes (each driveway with a `through`), for the street network:
 * `[{id, road, along, way, edge, enter, leave, through}]`. `edge` is the road's edge on that side (across the road), `enter`
 * and `leave` the two driveways as `{at, depth, area: [left, top, right, bottom]}`: the middle, how deep the pavement is
 * there and the strip of it a car drives over.
 */
export function drivewayWays(definition) {
    const laid = (definition.driveways ?? []).map((d, i) => lay(definition, d, i));
    return laid.filter(l => l.through).map(l => {
        const out = laid.find(o => o !== l && o.road === l.road && o.side === l.side && o.at === l.through.to);
        if (!out) throw new TypeError(`driveways[${l.i}].through.to: no other driveway at ${l.through.to} on the ${l.side} side of ${l.road}`);
        const mouth = o => { const half = Math.min(o.width / 2, CAR_WAY), b = boxOf(o, o.at - half, o.at + half, 0, o.pavement); return { at: o.at, depth: o.pavement, area: [b.x, b.y, b.x + b.w, b.y + b.h] }; };
        return { id: `drive${l.i}`, road: l.road, along: l.along, way: l.way, edge: l.edge, enter: mouth(l), leave: mouth(out), through: l.through };
    });
}

/**
 * What a map's driveways change: `{cut: Map(floor index -> [pieces]), floors: [step], clears(at)}`. `cut` gives the
 * pieces left of each kerb step they open (none, where it is opened whole), `floors` the ground and kerbs they lay over
 * the map's own, and `clears([x, y])` says whether a thing placed there stands in one's way. Null with no driveways.
 */
export function drivewayPlan(definition) {
    if (definition.driveways !== undefined && !Array.isArray(definition.driveways)) throw new TypeError('A map\'s driveways are a list');
    const laid = (definition.driveways ?? []).map((d, i) => lay(definition, d, i));
    if (!laid.length) return null;
    const cut = new Map(), floors = [], keep = [];
    for (const l of laid) {
        const k = l.along ? 0 : 1, gap = [l.from - l.flare, l.to + l.flare]; let style = null;
        // the kerb: every thin straight step along this edge of the road, opened between the driveway's corners
        (definition.floors ?? []).forEach((step, i) => {
            const whole = corners(step); if (!whole) return;
            const [v0, v1] = span(whole, 1 - k).map(v => l.way * (v - l.edge)).sort((a, b) => a - b); if (v0 < -1 || v1 > KERB_REACH) return;
            const pieces = [];
            for (const piece of cut.get(i) ?? [step]) {
                const [u0, u1] = span(corners(piece), k); if (u1 <= gap[0] || u0 >= gap[1]) { pieces.push(piece); continue; }
                const { shape, points, x, y, width, height, ...paint } = step; style ??= paint;
                for (const [a, b] of [[u0, gap[0]], [gap[1], u1]]) if (b - a > 1e-6) pieces.push({ shape: 'polygon', points: [l.world(a, v0), l.world(b, v0), l.world(b, v1), l.world(a, v1)], ...paint });
            }
            cut.set(i, pieces);
        });
        // its ground, its corners opening out to the road on a quarter circle, then a kerb along each side, over the pavement
        const f = Math.min(l.flare, l.pavement), side = (s, r) => [...Array.from({ length: ARC + 1 }, (_, j) => { const t = j / ARC * Math.PI / 2; return [s * (l.width / 2 + f - r * Math.sin(t)), f - r * Math.cos(t)]; }), [s * (l.width / 2 + f - r), Math.max(f, l.pavement)]];
        const place = ([u, v]) => l.world(l.at + u, v), left = side(-1, f), rightward = side(1, f), end = Math.max(l.end, f);
        floors.push({ shape: 'polygon', points: [[-l.width / 2 - f, -1], ...left, [-l.width / 2, end], [l.width / 2, end], ...[...rightward].reverse(), [l.width / 2 + f, -1]].map(place), ...(l.surface ?? SURFACE) });
        if (l.pavement > 0) for (const s of [-1, 1]) floors.push({ shape: 'polygon', points: [...side(s, f), ...side(s, Math.max(0, f - KERB_WIDTH)).map(([u, v]) => f > KERB_WIDTH ? [u, v] : [u + s * KERB_WIDTH, v]).reverse()].map(place), ...(l.kerb ?? style ?? KERB) });
        keep.push(boxOf(l, l.from - l.margin, l.to + l.margin, 0, l.end), boxOf(l, l.from - l.turn, l.to + l.turn, -l.mouth, 0));
    }
    return { cut, floors, clears: ([x, y]) => keep.some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) };
}
