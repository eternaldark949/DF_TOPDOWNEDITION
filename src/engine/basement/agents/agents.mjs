// ===== LV0 BASEMENT =====
// AGENTS: the life of a street network (streetNetwork's data), kept round a focus. Each profile is data: which lanes
// it uses (`network`: a lane profile such as car or foot), how many there are round the focus, how fast they go and
// what gap they keep. Every agent runs the same loop each step: sense (its lane ahead, the light, the crosswalk),
// decide (go, wait, turn round for a new trip) and move. A car hands its trip to the traffic controller, which
// follows the car ahead on its lanes and stops at red lights and at crosswalks in use; someone on foot walks the
// pavements and crosses where the lights let them, holding the crosswalk while they are on it. The junctions' lights
// cycle through their phases with a clear (every light red) between; those on foot cross with the greens that send no car
// straight over their crossing (and a walk, every light red, once round where a crossing has none). Agents appear out of sight round the focus and
// go once they are far behind it. It knows nothing of the game: the game makes each agent (`spawn`) and takes it
// away (`remove`).

import { fitCorners } from './corners.mjs';

/** An agent profile's fields and their defaults. */
export const AGENT_PROFILE = Object.freeze({
    network: 'car',          // the lane profile it uses: car agents drive (traffic), any other walks
    count: 10,               // how many round the focus
    speed: 150,              // units a second, or [slowest, fastest]: each one made picks its own pace between them
    crossing: 1,             // on foot, how much faster it goes on a crossing than on the pavement
    gap: 12,                 // kept to whatever is ahead in its lane
    spacing: 90,             // no two are made closer than this
    spread: 18,              // on foot, how far to the right of the way each keeps (up to)
    avoid: true,             // on foot, steers round what is in its way (people, the player, props) instead of walking into it
    look_ahead: 48,          // how far ahead it looks for what is in its way
    room: 24,                // how far either side of the way it may step to get round
    visits: true,            // a car: whether it calls in at a lot it passes (the network's `visits`)
    template: null,          // what the game makes it from (read by `spawn`, not here)
    looks: null              // the looks to pick from (read by `spawn`)
});
/** The agent system's settings and their defaults. */
export const AGENTS = Object.freeze({
    near: 750,               // agents appear at least this far from the focus (and out of view)
    far: 1500,               // and at most this far
    gone: 1900,              // and go once further than this
    trip: [700, 2400],       // how far a trip is, as the crow flies
    per_step: 2,             // at most this many appear each step
    spare: 2,                // seconds an agent left far behind is kept, out of sight, to be moved ahead as the next of its profile (made and dressed again only if none is spare)
    signals: Object.freeze({ green: 7, least: 2, clear: 2, walk: 8, hold: 6, flash: 2 }),   // seconds each way in is green at most, and at least before it ends for want of anyone waiting on it, the all-red between, the walk (every way red) once round where a crossing has no green to walk with, how much longer the all-red may hold while the junction or its crossings are still in use, and the least time a walk light flashes (nobody starts across)
    indicate: Object.freeze({ ahead: 1200, within: 900, angle: 40 }),   // a car's turn signals: on from `ahead` units before a turn to its end, a turn being where its way bends more than `angle` degrees within `within` units; it sets `turning_left` or `turning_right` on the car, which its look's layers' `shown_when` read
    looks: Object.freeze({ head: null, bar: null, strip: null }),   // what the lights look like: templates for a light's head, its stop bar and a crossing's walk strips (none drawn when null)
    seed: 1
});

/**
 * Where a way through `points` turns: each stretch over which it bends more than `angle` degrees within `within` units,
 * as `{from, to, side}` in units along it, `from` brought `ahead` units earlier (where a driver starts signalling, never
 * before 0) and `side` 'left' or 'right' (y grows to the right of the way, as on screen). Stretches on one side that
 * touch are one.
 */
export function routeTurns(points, { ahead = AGENTS.indicate.ahead, within = AGENTS.indicate.within, angle = AGENTS.indicate.angle } = {}) {
    const seg = [];
    for (let i = 1, d = 0; i < points.length; i++) { const [a, b] = [points[i - 1], points[i]], len = dist(a, b); if (len < 1e-6) continue; seg.push({ start: d, end: d + len, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }); d += len; }
    const out = [], limit = angle * Math.PI / 180;
    for (let i = 0, j = 0; i < seg.length; i++) {
        if (j < i) j = i;
        while (j + 1 < seg.length && seg[j + 1].start - seg[i].start <= within) j++;
        let bend = 0; for (let k = i; k < j; k++) { let t = seg[k + 1].heading - seg[k].heading; t -= Math.round(t / (2 * Math.PI)) * 2 * Math.PI; bend += t; }
        if (Math.abs(bend) <= limit) continue;
        const side = bend > 0 ? 'right' : 'left', from = Math.max(0, seg[i].start - ahead), to = seg[j].start, last = out.at(-1);   // (to where its last bend is: the way runs straight on after it)
        if (last && last.side === side && from <= last.to) last.to = Math.max(last.to, to); else out.push({ from, to, side });
    }
    return out;
}
/** An `agents` record (`{settings?, profiles: {name: profile}}`) checked against AGENTS and AGENT_PROFILE. Returns it. */
export function readAgents(record, where = 'agents') {
    const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
    if (!plain(record) || Object.keys(record).some(k => k !== 'settings' && k !== 'profiles') || !plain(record.profiles)) throw new TypeError(`${where} is {settings?, profiles: {name: profile}}`);
    for (const key of Object.keys(record.settings ?? {})) if (!Object.hasOwn(AGENTS, key)) throw new TypeError(`${where}.settings: unknown setting ${key} (one of ${Object.keys(AGENTS).join(', ')})`);
    for (const key of Object.keys(record.settings?.signals ?? {})) if (!Object.hasOwn(AGENTS.signals, key)) throw new TypeError(`${where}.settings.signals: unknown ${key} (one of ${Object.keys(AGENTS.signals).join(', ')})`);
    for (const [key, v] of Object.entries(record.settings?.signals ?? {})) if (!(Number.isFinite(v) && v >= 0)) throw new TypeError(`${where}.settings.signals.${key} is seconds (>= 0)`);
    for (const [key, v] of Object.entries(record.settings?.indicate ?? {})) { if (!Object.hasOwn(AGENTS.indicate, key)) throw new TypeError(`${where}.settings.indicate: unknown ${key} (one of ${Object.keys(AGENTS.indicate).join(', ')})`); if (!(Number.isFinite(v) && v >= 0)) throw new TypeError(`${where}.settings.indicate.${key} is a number (>= 0)`); }
    for (const [key, v] of Object.entries(record.settings?.looks ?? {})) { if (!Object.hasOwn(AGENTS.looks, key)) throw new TypeError(`${where}.settings.looks: unknown ${key} (one of ${Object.keys(AGENTS.looks).join(', ')})`); if (v !== null && typeof v !== 'string') throw new TypeError(`${where}.settings.looks.${key} is a template id or null`); }
    for (const [name, p] of Object.entries(record.profiles)) {
        if (!plain(p)) throw new TypeError(`${where}.profiles.${name} is a profile`);
        for (const key of Object.keys(p)) if (!Object.hasOwn(AGENT_PROFILE, key)) throw new TypeError(`${where}.profiles.${name}: unknown field ${key} (one of ${Object.keys(AGENT_PROFILE).join(', ')})`);
        if (p.avoid !== undefined && typeof p.avoid !== 'boolean') throw new TypeError(`${where}.profiles.${name}.avoid is true or false`);
        if (p.visits !== undefined && typeof p.visits !== 'boolean') throw new TypeError(`${where}.profiles.${name}.visits is true or false`);
        if (Array.isArray(p.speed) ? !(p.speed.length === 2 && p.speed.every(v => Number.isFinite(v) && v >= 0) && p.speed[0] <= p.speed[1]) : p.speed !== undefined && !(Number.isFinite(p.speed) && p.speed >= 0)) throw new TypeError(`${where}.profiles.${name}.speed is units a second (>= 0), or [slowest, fastest]`);
        if (p.crossing !== undefined && !(Number.isFinite(p.crossing) && p.crossing >= 1)) throw new TypeError(`${where}.profiles.${name}.crossing is how many times faster on a crossing (>= 1)`);
        for (const key of ['count', 'gap', 'spacing', 'spread', 'look_ahead', 'room']) if (p[key] !== undefined && !(Number.isFinite(p[key]) && p[key] >= 0)) throw new TypeError(`${where}.profiles.${name}.${key} is a number (>= 0)`);
        if (p.looks !== undefined && p.looks !== null && !(Array.isArray(p.looks) && p.looks.every(plain))) throw new TypeError(`${where}.profiles.${name}.looks is a list of look values`);
    }
    return record;
}
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const random = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const slowest = speed => Array.isArray(speed) ? speed[0] : speed;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const inside = (p, v, margin) => v && p[0] > v[0] - margin && p[0] < v[2] + margin && p[1] > v[1] - margin && p[1] < v[3] + margin;
const GRID_CARS = Object.freeze({ groups: 4, skip: 0, loose: false, instances: false });
const NOT_BY_LINE = 160;              // no car is made this near the end of a lane into a junction
const LOOKS_EVERY = 30;                // steps between looks for the lights round the focus to place or take away
const SENSE_EVERY = 3;                 // steps between a walker's looks ahead (they are staggered)
const TURNS = [.45, .9, 1.3, 1.6];   // the headings tried to a side, nearest the way first (radians off it; plus is right)
const EXIT_TURNS = [...TURNS, 2.1];    // back out of a blocked corner to clear the crossing
const GRID_LANES = Object.freeze({ instances: true });
const GRID_PEOPLE = Object.freeze({ groups: 2, skip: 0, loose: false, instances: false });
const GRID_THINGS = Object.freeze({ groups: 1 | 8, skip: 0, loose: false, instances: false });
const BIG = 160;                       // wider than this both ways: a building or wall, left to collision
const QUEUE_ROWS = 2;                  // leave the pavement behind the queue open
const CHECK_EVERY = .75;               // seconds between progress checks
const KEEP = Object.freeze({ angle: 0, pace: 1 });
const ASIDE = .5;     // the longest one standing in the way of someone coming off a crossing steps aside for (seconds), just far enough to be out of the way, and how long it then stands there once nobody more comes by
const WANTED = 400;
const CELL = 512;    // the grid (map units) the ways in to lights are kept in, to find the lights a car waits at   // how far before its light a car keeps that green on
const NEXT_TRIP = 500;                 // how far before the end of its way a car looks for its next trip, so it drives on without stopping
const TRY_AGAIN = 1;                   // seconds between a car's looks for a way on when it found none
const CALL_IN = 250;                   // a car calls in at a lot only from this far before the way in, at least, so it slows for it in time
const JOIN_REACH = 700;                // how far from a pavement someone may join the street life (the middle of the widest road)
const JOIN_TRIES = 5;                  // ways looked at for one that leads away from what they run from
const DASH_FOR = 8;                    // the longest they run straight for the pavement, before they walk as anyone
const FROZEN = 15;                     // seconds a car stands with its way open before it is taken away, out of sight only
const UNSEEN = 200;                    // how far outside the view a car must be to be taken away (more than its length)
const GIVE_WAY = 2;                    // seconds a car waits on a green for people on a crossing before nobody more starts across
const LANDING = 60;                    // how far past a crossing's far end one coming off it still walks on through those standing
const AVOID_FOR = 30;                  // seconds one who turned back from a crossing plans no trip over it
const GIVE_WAY_MOST = 60;             // the longest cars waiting keep people from starting across (more than a round of the lights)
const GIVE_WAY_REACH = 400;            // how far before its light a car still counts as waiting at it
const WAITING = 5;                     // a car slower than this is waiting
const base = id => id.endsWith(':reverse') ? id.slice(0, -8) : id;
const STRETCH_STEP = 4;                // units between the points along a car's way looked at to find the stretch of a crosswalk it covers
const STRETCH_REACH = [300, 400];      // how far before and after its stop a car's way is looked along for the crosswalk
const SPARES_APART = 600;              // spares wait off the map this far apart, so none touches the next (units)
/** How far `car` goes before it could stop for a car made standing at `p`: 0 when `p` is not ahead of it. */
function stoppingFor(car, p) {
    const v = Math.max(0, car.motor?.getSpeed?.() ?? 0), dx = p[0] - car.position[0], dy = p[1] - car.position[1];
    return dx * Math.cos(car.rotation) + dy * Math.sin(car.rotation) > 0 ? v * v / (2 * (car.motor?.config?.braking || 1)) : 0;
}
const STRETCH_ROOM = 8;                // kept either side of a car's body on the stretch of a crosswalk it crosses
/** The way along `points` between two distances along it. */
function cutWay(points, from, to) {
    const out = []; let s = 0;
    for (let i = 1; i < points.length; i++) {
        const p = points[i - 1], q = points[i], d = dist(p, q), put = x => out.push([p[0] + (q[0] - p[0]) * x / d, p[1] + (q[1] - p[1]) * x / d]);
        if (d > 0 && s + d > from && s < to) { if (!out.length) put(Math.max(0, from - s)); put(Math.min(d, to - s)); }
        s += d;
    }
    return out;
}
/** Whether the segment `p`-`q` passes through the box `[left, top, right, bottom]` (touching its edge does not count). */
function crosses(p, q, [left, top, right, bottom]) {
    let from = 0, to = 1; const dx = q[0] - p[0], dy = q[1] - p[1];
    for (const [d, room] of [[-dx, p[0] - left - 1], [dx, right - 1 - p[0]], [-dy, p[1] - top - 1], [dy, bottom - 1 - p[1]]]) {
        if (Math.abs(d) < 1e-9) { if (room <= 0) return false; continue; }
        const t = room / d; if (d < 0) from = Math.max(from, t); else to = Math.min(to, t);
        if (from >= to) return false;
    }
    return true;
}
/** The point of the segment `a`-`b` nearest `p`. */
function nearestOn(a, b, p) {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return [a[0] + dx * t, a[1] + dy * t];
}
/** Is `p` inside the polygon `poly` ([[x, y]])? */
const within = (p, poly) => { let w = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) w = !w; } return w; };
/** Half a body's width across its heading, from its collision shape (0 when it has none). */
const halfWidth = shape => {
    if (!shape) return 0;
    if (Array.isArray(shape.points) && shape.points.length) return Math.max(...shape.points.map(p => Math.abs(p[1])));
    if (Array.isArray(shape.dimensions)) return shape.dimensions[1] / 2;
    return shape.radius ?? 0;
};

/**
 * The life of a street network: `new agentSystem(physics, {network, profiles: {name: profile}, spawn(name, profile,
 * {position, rotation}) → entity | {entity, updateState?, remove?}, remove?(handle), place?(template, {position,
 * rotation, values}) → entity, ...settings})`. It lays the
 * network's lanes into `physics.navigation.roads`; `updateState(seconds, {focus: [x, y], view?: [left, top, right,
 * bottom]})` runs a step; `dispose()` takes every agent away and clears the lanes and lights.
 */
export class agentSystem {
    #physics; #net; #view = null; #focus = null; #ends = new Set(); #exits = new Map(); #spares = []; #called = new Map(); #lanes = new Map(); #crossing = new Map(); #signals = new Map(); #light = new Map(); #junctions; #junction = new Map(); #spawn; #remove; #placeLook;
    #kerbReach = 0; #carOn = new Map(); #flash = new Map(); #givesWay = new Map(); #want_cars = new Set(); #ways = new Map(); #want_on = new Set(); #want_at = new Set(); #looks_in = 0; #looking = new Set();
    #walkway = new Map(); #line = new Map(); #boxes = []; #near = []; #hits = []; #outlines = new WeakMap(); #walker = new WeakMap(); #pool = new Map(); #agents = []; #time = 0; #serial = 0; #spared = 0; #rand; #stats = { made: 0, reused: 0, gone: 0, released: 0, joined: 0, trips: 0, visits: 0, diversions: 0, no_route: 0, cleared: 0, ms: 0, refill_ms: 0 };
    constructor(physics, { network, profiles = {}, spawn, remove = null, place = null, ...settings } = {}) {
        if (!physics?.navigation?.roads || !physics.traffic) throw new TypeError('agentSystem needs a physicsSystem with navigation and traffic');
        if (!network?.lanes) throw new TypeError('agentSystem needs a street network (streetNetwork)');
        if (typeof spawn !== 'function') throw new TypeError('agentSystem needs a spawn(name, profile, pose) hook');
        for (const key of Object.keys(settings)) if (!Object.hasOwn(AGENTS, key)) throw new TypeError(`agents: unknown setting ${key}`);
        this.settings = Object.freeze({ ...AGENTS, ...settings, signals: Object.freeze({ ...AGENTS.signals, ...settings.signals }), indicate: Object.freeze({ ...AGENTS.indicate, ...settings.indicate }), looks: Object.freeze({ ...AGENTS.looks, ...settings.looks }) });
        this.profiles = Object.freeze(Object.fromEntries(Object.entries(profiles).map(([name, p]) => {
            for (const key of Object.keys(p)) if (!Object.hasOwn(AGENT_PROFILE, key)) throw new TypeError(`agents.${name}: unknown field ${key}`);
            return [name, Object.freeze({ ...AGENT_PROFILE, ...p })];
        })));
        this.#physics = physics; this.#net = network; this.#spawn = spawn; this.#remove = remove; this.#placeLook = place; this.#rand = random(this.settings.seed);
        const roads = physics.navigation.roads;
        for (const n of network.nodes) roads.addNode(n.node_id, n);
        for (const l of network.lanes) { roads.addLane(l.lane_id, l); this.#lanes.set(l.lane_id, l); }
        for (const v of network.visits ?? []) this.#lanes.set(v.lane.lane_id, v.lane);   // (not on the roads a trip is found over: only a car calling in takes one)
        const nodes = new Map(network.nodes.map(n => [n.node_id, n.position]));
        for (const c of network.crossings) {
            const lane = this.#lanes.get(c.lane_id), kerbs = [];
            if (lane && c.width) {
                const p = nodes.get(lane.from), q = nodes.get(lane.to), length = dist(p, q) || 1;
                const ux = (q[0] - p[0]) / length, uy = (q[1] - p[1]) / length;
                kerbs.push({ at: p, ux, uy }, { at: q, ux: -ux, uy: -uy });
                this.#kerbReach = Math.max(this.#kerbReach, c.width / 2);
            }
            this.#crossing.set(c.lane_id, { ...c, kerbs });
        }
        for (const c of this.#crossing.values()) if (c.kerbs.length && c.outline?.length > 2) this.#walkway.set(c.walkway_id, c);
        // Each turn's light, by the turn: a trip that starts on a turn's first stretch (the last one ended at the line) still stops for it.
        for (const l of network.lanes) for (const st of l.stops ?? []) if (st.signal_id && st.turn) this.#line.set(st.turn, st);
        // Where each kind may appear: lanes along the road (not through a junction), by their profile.
        for (const l of network.lanes) {
            if (l.kind !== 'road' && l.kind !== 'pavement') continue;
            const a = nodes.get(l.from), b = nodes.get(l.to), points = [a, ...l.points, b];
            for (const p of l.profiles) { if (!this.#pool.has(p)) this.#pool.set(p, []); this.#pool.get(p).push({ lane: l, points }); }
        }
        // The car lanes that only lead out of the network (a road off the map's edge, a dead end): a car on one drives to its end.
        const cars = network.lanes.filter(l => l.profiles.includes('car'));
        for (const l of cars) { if (!this.#exits.has(l.from)) this.#exits.set(l.from, []); this.#exits.get(l.from).push(l); }
        for (let found = true; found;) { found = false; for (const l of cars) if (!this.#ends.has(l.lane_id) && !(this.#exits.get(l.to) ?? []).some(n => !this.#ends.has(n.lane_id))) { this.#ends.add(l.lane_id); found = true; } }
        // The lights: each junction's phases in turn (a green for each way in), each followed by the all-red clear;
        // junctions start at their own point of the round. Those on foot cross with the greens their crossing walks
        // with (`walks_with`: no car goes straight over it, and those turning across it give way), and the greens that
        // let the same crossings walk come one after the other, so they walk through both and the clear between. A
        // crossing walks while there is time left to get across before a car may come over it (at the slowest walker's
        // pace), then flashes. One whose greens leave no such time crosses in the walk, every way red, once round.
        const { green, clear, walk, flash } = this.settings.signals;
        const foot = Math.min(Infinity, ...Object.values(this.profiles).filter(p => p.network !== 'car' && slowest(p.speed) > 0).map(p => slowest(p.speed) * (p.crossing ?? 1)));
        for (const c of network.crossings) {
            const l = this.#lanes.get(c.lane_id), p = l && nodes.get(l.from), q = l && nodes.get(l.to);
            this.#flash.set(c.walkway_id, Math.max(flash, p && q && foot < Infinity ? dist(p, q) / foot : 0));
        }
        this.#junctions = network.junctions.map(j => {
            const mine = network.crossings.filter(c => c.junctions?.includes(j.junction_id));
            const walks = j.phases.map(ids => mine.filter(c => ids.every(id => c.walks_with?.includes(id))).map(c => c.walkway_id).sort().join());
            const order = [...new Set(walks)].flatMap(w => [...j.phases.keys()].filter(k => walks[k] === w));
            const spans = order.map(k => ({ ids: j.phases[k], seconds: green, walk: false })), walk_in = new Map(), alone = new Set();
            for (const c of mine) {
                const set = new Set(spans.flatMap((s, k) => s.ids.length && s.ids.every(id => c.walks_with?.includes(id)) ? [k] : []));
                // its longest run of greens (one after the other, round), and the clears between them
                let run = 0;
                for (const k of set) { let r = spans[k].seconds; for (let m = 1; m < spans.length && set.has((k + m) % spans.length); m++) r += clear + spans[(k + m) % spans.length].seconds; run = Math.max(run, r); }
                if (run > this.#flash.get(c.walkway_id)) walk_in.set(c.walkway_id, set); else alone.add(c.walkway_id);
            }
            if (walk > 0 && alone.size) spans.push({ ids: [], seconds: walk, walk: true });
            let t = (hash(j.junction_id) % 1000) / 1000 * spans.reduce((s, p) => s + p.seconds + clear, 0), i = 0, clearing = false;
            for (;;) { if (t < spans[i].seconds) break; t -= spans[i].seconds; if (t < clear) { clearing = true; break; } t -= clear; i = (i + 1) % spans.length; }
            const rec = { id: j.junction_id, position: j.position, area: j.area ?? null, outline: j.outline ?? null, spans, walk_in, alone, i, t, clearing, crossings: [], signals: [], looks: null };
            this.#junction.set(rec.id, rec); return rec;
        });
        for (const c of network.crossings) for (const id of c.junctions ?? []) this.#junction.get(id)?.crossings.push(c);
        for (const s of network.signals ?? []) this.#junction.get(s.junction_id)?.signals.push(s);
        // Each light's way in, the WANTED before its bar, in every grid cell it touches (for cars that are not agents).
        for (const s of network.signals ?? []) {
            if (!s.bar) continue;
            const at = [(s.bar[0][0] + s.bar[1][0]) / 2, (s.bar[0][1] + s.bar[1][1]) / 2], u = [Math.cos(s.rotation), Math.sin(s.rotation)];
            const way = { signal_id: s.signal_id, at, u, half: Math.hypot(s.bar[1][0] - s.bar[0][0], s.bar[1][1] - s.bar[0][1]) / 2 + 24 };
            const far = [at[0] - u[0] * WANTED, at[1] - u[1] * WANTED], pad = way.half;
            for (let cx = Math.floor((Math.min(at[0], far[0]) - pad) / CELL); cx <= Math.floor((Math.max(at[0], far[0]) + pad) / CELL); cx++)
                for (let cy = Math.floor((Math.min(at[1], far[1]) - pad) / CELL); cy <= Math.floor((Math.max(at[1], far[1]) + pad) / CELL); cy++) {
                    const key = `${cx},${cy}`; (this.#ways.get(key) ?? this.#ways.set(key, []).get(key)).push(way);
                }
        }
        this.#lights(0);
    }
    get agents() { return this.#agents.map(a => ({ name: a.name, entity: a.entity, state: a.state })); }
    getStatistics() { return { ...this.#stats, agents: this.#agents.length, spares: this.#spares.length, by_profile: Object.fromEntries(Object.keys(this.profiles).map(n => [n, this.#agents.filter(a => a.name === n).length])) }; }
    /** A light's state for the traffic now: 'go' or 'stop'. */
    getSignal(signal_id) { return this.#signals.get(signal_id) ?? 'stop'; }
    /** What a light shows now: 'go', 'amber' (its green just ended: the all-red after it) or 'stop'. */
    getLight(signal_id) { return this.#light.get(signal_id) ?? 'stop'; }
    /** A crossing's walk light now: 'walk', 'flash' (the walk is ending: nobody starts across) or 'wait'. Unlit crossings always walk. */
    getWalk(walkway_id) {
        const c = this.#net.crossings.find(x => x.walkway_id === walkway_id); return c ? this.#walkLight(c) : 'wait';
    }
    #walkLight(c) {
        let out = 'walk';
        for (const id of c.junctions ?? []) { const j = this.#junction.get(id); if (!j) continue; const w = this.#junctionWalk(j, c); if (w === 'wait') return 'wait'; if (w === 'flash') out = 'flash'; }
        return out;
    }
    /**
     * A crossing's walk at one junction: through the greens it walks with and the clears between them, flashing once
     * less is left than it takes to get across; or, for one that has none, in the walk, its last `flash` seconds flashing.
     */
    #junctionWalk(j, c) {
        const s = j.spans[j.i], n = j.spans.length, set = j.walk_in.get(c.walkway_id), { clear, flash } = this.settings.signals;
        if (s.walk) return j.clearing || !j.alone.has(c.walkway_id) ? 'wait' : s.seconds - j.t <= flash ? 'flash' : 'walk';
        if (!set) return 'wait';
        let k, left;
        if (j.clearing) { if (!set.has(j.i) || !set.has(j.next)) return 'wait'; k = j.next; left = Math.max(0, clear - j.t) + j.spans[k].seconds; }
        else { if (!set.has(j.i)) return 'wait'; k = j.i; left = s.seconds - j.t; }
        for (let m = 1; m < n && set.has((k + 1) % n); m++) { k = (k + 1) % n; left += clear + j.spans[k].seconds; }
        return left <= this.#flash.get(c.walkway_id) ? 'flash' : 'walk';
    }
    /**
     * Each junction's lights move on: a green or the walk runs its seconds, then every light is red for `clear`
     * seconds, and longer while a car is still in the junction (its outline; up to `2 * hold` more, so a car held
     * there never stops the lights) or (up to `hold` more) anyone is still on a crossing the next green sends cars
     * over, so it never starts into them.
     */
    #lights(seconds, focus = null) {
        const { clear, hold, least } = this.settings.signals;
        this.#wanted(focus);
        for (const j of this.#junctions) {
            j.t += seconds;
            // The next green is the next one somebody waits on (or simply the next, while nobody waits on another).
            const next = this.#next(j), span = j.spans[j.i];
            j.next = next < 0 ? (j.i + 1) % j.spans.length : next;
            if (!j.clearing) {
                // A green stays on while nobody waits on another (its clock held back, so its walk lights keep on); else it ends at
                // its most, or after its least once nobody waits on it (no car coming up to its lights, nobody on or at a crossing
                // that walks in it and not in the next green).
                if (next < 0) j.t = Math.min(j.t, least);
                else if (j.t >= span.seconds) { j.t -= span.seconds; j.clearing = true; }
                else if (!span.walk && j.t >= least && !this.#waitedOn(j, j.i, next)) { j.t = 0; j.clearing = true; }
            }
            if (j.clearing && j.t >= clear && !(j.area && j.t < clear + 2 * hold && this.#carIn(j, 0)) && (j.t >= clear + hold || this.#crossingsClear(j))) { j.clearing = false; j.t = 0; j.i = j.next; }
            this.#show(j);
        }
    }
    /** Who waits on the lights now: the lights a car is coming up to (within WANTED), and the crossings someone is on or queued at. */
    #wanted(focus) {
        const traffic = this.#physics.traffic, cars = this.#want_cars, on = this.#want_on, at = this.#want_at; cars.clear(); on.clear(); at.clear();
        for (const a of this.#agents) {
            if (!a.car) { if (a.on) on.add(a.on); else if (a.spot && a.way?.[a.step]?.crossing) at.add(a.way[a.step].crossing.walkway_id); continue; }
            const state = traffic.getState(a.entity); if (!state || state.finished) continue;
            const next = a.stops?.find(s => s.signal_id && s.distance >= state.progress - 1);
            if (next && next.distance - state.progress < WANTED) cars.add(next.signal_id);
        }
        // Any other car (the player's) waits on the lights whose way in it is on, within WANTED of the bar.
        if (!focus) return;
        const mine = new Set(this.#agents.map(a => a.car && a.entity.body).filter(Boolean)), near = this.settings.far;
        const area = { left: focus[0] - near, top: focus[1] - near, right: focus[0] + near, bottom: focus[1] + near };
        for (const body of this.#physics.spatial_grid.queryBounds(area, this.#near, GRID_CARS)) {
            if (mine.has(body)) continue;
            const b = this.#physics.getBodyBounds(body), x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
            for (const w of this.#ways.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? []) {
                const along = (x - w.at[0]) * w.u[0] + (y - w.at[1]) * w.u[1], side = (x - w.at[0]) * w.u[1] - (y - w.at[1]) * w.u[0];
                if (along > -WANTED && along < 0 && Math.abs(side) < w.half) cars.add(w.signal_id);
            }
        }
    }
    /**
     * Does anyone wait on the junction's green `i`: a car for one of its lights, someone on a crossing that walks in it,
     * or someone at one that walks in it and not in green `then` (who may as well cross in that).
     */
    #waitedOn(j, i, then = -1) {
        const on = this.#want_on, at = this.#want_at;
        if (j.spans[i].walk) return j.crossings.some(c => j.alone.has(c.walkway_id) && (on.has(c.walkway_id) || at.has(c.walkway_id)));
        if (j.spans[i].ids.some(id => this.#want_cars.has(id))) return true;
        for (const c of j.crossings) { const set = j.walk_in.get(c.walkway_id); if (set?.has(i) && (on.has(c.walkway_id) || (!set.has(then) && at.has(c.walkway_id)))) return true; }
        return false;
    }
    /** The junction's next green: the first after this one that somebody waits on (-1 if none). */
    #next(j) {
        const n = j.spans.length;
        for (let k = 1; k < n; k++) { const i = (j.i + k) % n; if (this.#waitedOn(j, i)) return i; }
        return -1;
    }
    /** Nobody on the junction's crossings that green `next` sends cars over. */
    #crossingsClear(j) {
        const traffic = this.#physics.traffic, next = j.next;
        if (j.spans[next].walk) return true;
        for (const c of j.crossings) if (!j.walk_in.get(c.walkway_id)?.has(next) && traffic.getWalkway(c.walkway_id).length) return false;
        return true;
    }
    /**
     * Is a car's body over a junction's or crossing's `area` (shrunk by `inset`), and, where it has an `outline`, over
     * that? Asked of the spatial grid. A slanted junction's box takes in the roads up to it; its outline does not.
     */
    #carIn(place, inset) {
        const physics = this.#physics, area = place.area, a = { left: area.left + inset, top: area.top + inset, right: area.right - inset, bottom: area.bottom - inset };
        for (const body of physics.spatial_grid.queryBounds(a, this.#near, GRID_CARS)) {
            const b = physics.getBodyBounds(body); if (!(b.right > a.left && b.left < a.right && b.bottom > a.top && b.top < a.bottom)) continue;
            const shape = this.#outline(place, inset);
            if (!shape) return true;
            return physics.overlapShape({ ...shape, include_groups: GRID_CARS.groups, include_ghosts: false, max_results: 1 }, this.#hits).length > 0;
        }
        return false;
    }
    /** A place's outline as a polygon to look over (its corners `inset` in towards its middle), or null to use its box. */
    #outline(place, inset) {
        const key = `${inset}`, kept = this.#outlines.get(place) ?? this.#outlines.set(place, new Map()).get(place);
        if (kept.has(key)) return kept.get(key);
        let shape = null;
        const points = place.outline;
        if (points?.length >= 3) {
            const centre = [0, 1].map(k => points.reduce((s, p) => s + p[k], 0) / points.length);
            const local = points.map(p => { const d = [p[0] - centre[0], p[1] - centre[1]], l = Math.hypot(...d) || 1, k = Math.max(0, l - inset) / l; return [d[0] * k, d[1] * k]; });
            shape = { collision_shape: { shape_type: 'polygon', points: local }, position: centre };
            try { this.#physics.overlapShape({ ...shape, include_groups: 0, max_results: 0 }, this.#hits); } catch { shape = null; }   // not convex: its box
        }
        kept.set(key, shape); return shape;
    }
    /** May someone on foot start across `c` now: its walk light walks, no car is on it and none has waited long on a green for it (asked once a step). */
    #mayCross(c) {
        if (this.#walkLight(c) !== 'walk') return false;
        if (this.#time - (this.#givesWay.get(c.walkway_id)?.since ?? Infinity) >= GIVE_WAY) return false;
        let on = this.#carOn.get(c.walkway_id); if (on === undefined) this.#carOn.set(c.walkway_id, on = this.#carIn(c.area ? c : { area: { left: 0, top: 0, right: 0, bottom: 0 } }, 2));
        return !on;
    }
    /** Sets each of the junction's lights (for the traffic and for its looks) and its crossings' walk looks. */
    #show(j) {
        const span = j.spans[j.i];
        for (const s of j.spans) for (const id of s.ids) {
            const light = s === span ? (j.clearing ? 'amber' : 'go') : 'stop', go = light === 'go' ? 'go' : 'stop';
            if (this.#signals.get(id) !== go) { this.#signals.set(id, go); this.#physics.traffic.setSignal(id, go); }
            if (this.#light.get(id) !== light) { this.#light.set(id, light); for (const l of j.looks ?? []) if (l.signal_id === id) this.#lookShows(l); }
        }
        let walk = ''; for (const c of j.crossings) walk += this.#junctionWalk(j, c)[0];
        if (j.walk !== walk) { j.walk = walk; for (const l of j.looks ?? []) if (l.walkway_id) this.#lookShows(l); }
    }
    /** A look's properties from its light: a head's or a bar's `go`, `amber` and `red`, a walk strip's `walk`, `flash` and `wait` (one of them set). */
    #lookShows(l) {
        const set = (k, v) => { if (!!l.entity.get(k) !== v) l.entity.set(k, v); };
        if (l.signal_id) { const light = this.getLight(l.signal_id); set('go', light === 'go'); set('amber', light === 'amber'); set('red', light === 'stop'); }
        else { const w = this.#walkLight(l.crossing); set('walk', w === 'walk'); set('flash', w === 'flash'); set('wait', w === 'wait'); }
    }
    /**
     * The lights' looks round the focus (with `settings.looks` and a `place(template, {position, rotation, values})`
     * hook): each light's head and stop bar and each crossing's walk strips, placed for the junctions within `far` and
     * taken away past `gone`. A bar and a strip lie along their own x, from the value `left` to `right`.
     */
    #placeLooks(focus) {
        const L = this.settings.looks; if (!this.#placeLook || !(L.head || L.bar || L.strip)) return;
        const { far, gone } = this.settings;
        for (const j of this.#junctions) {
            const d = dist(j.position, focus);
            if (j.looks && d > gone) { for (const l of j.looks) l.entity.destroy?.(); j.looks = null; this.#looking.delete(j); continue; }
            if (j.looks || d > far) continue;
            j.looks = []; this.#looking.add(j);
            const line = ([p, q]) => ({ position: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], rotation: Math.atan2(q[1] - p[1], q[0] - p[0]), values: { left: -dist(p, q) / 2, right: dist(p, q) / 2 } });
            const put = (template, pose, rec) => { if (!template) return; const entity = this.#placeLook(template, pose); if (entity) { const l = { entity, ...rec }; j.looks.push(l); this.#lookShows(l); } };
            for (const s of j.signals) { put(L.head, { position: s.head, rotation: s.rotation, values: {} }, { signal_id: s.signal_id }); put(L.bar, line(s.bar), { signal_id: s.signal_id }); }
            for (const c of j.crossings) if (c.junctions[0] === j.id) for (const strip of c.strips ?? []) put(L.strip, line(strip), { walkway_id: c.walkway_id, crossing: c });
        }
    }
    updateState(seconds, { focus, view = null, refill = true } = {}) {
        const t0 = performance.now(); this.#view = view; if (focus) this.#focus = focus;
        this.#time += seconds; this.#carOn.clear(); this.#lights(seconds, focus);
        for (const [id, w] of this.#givesWay) if (w.seen < this.#time - seconds - 1e-9) this.#givesWay.delete(id);   // (no car waited on it last step)
        if (focus && !(this.#looks_in-- > 0)) { this.#looks_in = LOOKS_EVERY - 1; this.#placeLooks(focus); }
        if (focus) {
            // Those far behind go; the rest sense, decide and move.
            for (const a of [...this.#agents]) if (a.entity.destroyed || dist(a.entity.position, focus) > this.settings.gone) this.#take(a, !a.entity.destroyed);
            const profiler = this.#physics.profiler;
            if (profiler?.recording) {
                for (const a of this.#agents) {
                    if (a.car) profiler.measure('agents.drive', () => this.#drive(a, seconds, focus));
                    else profiler.measure('agents.walk', () => this.#walk(a, seconds));
                }
            } else {
                for (const a of this.#agents) a.car ? this.#drive(a, seconds, focus) : this.#walk(a, seconds);
            }
            if (refill) this.#refill(focus, view);
        }
        this.#dropSpares();
        for (const a of this.#agents) a.handle.updateState?.();
        this.#stats.ms = performance.now() - t0;
    }
    /**
     * New ones out of sight round the focus, `per_step` at most: what updateState does each step unless told
     * `refill: false`, for a caller that fills the streets once a frame instead (a map level, after its steps).
     */
    refill({ focus, view = null } = {}) { if (focus) this.#refill(focus, view); return this; }
    #refill(focus, view) {
        const t0 = performance.now();
        let made = this.#sendFor(focus, view) ? 1 : 0;
        for (const [name, profile] of Object.entries(this.profiles)) {
            let have = this.#agents.filter(a => a.name === name).length;
            while (have < profile.count && made < this.settings.per_step) { if (!this.#make(name, profile, focus, view)) break; have++; made++; }
        }
        this.#stats.refill_ms = performance.now() - t0;
    }
    /** Fills each profile up to its count round the focus at once, anywhere but too near (a level arriving). */
    populate({ focus, view = null } = {}) {
        for (const [name, profile] of Object.entries(this.profiles)) {
            let tries = profile.count * 4;
            while (this.#agents.filter(a => a.name === name).length < profile.count && tries-- > 0) this.#make(name, profile, focus, view, true);
        }
    }
    // A lot nobody has called in at for `every` seconds has a car set out for it, from out of sight and as far off as cars are kept.
    #sendFor(focus, view) {
        for (const visit of this.#net.visits ?? []) {
            let last = this.#called.get(visit); if (!last) this.#called.set(visit, last = { at: this.#time, look_at: 0 });
            if (this.#agents.some(a => a.visit?.visit === visit)) { last.at = this.#time; continue; }
            if (!visit.every || !visit.most || this.#time - last.at < visit.every || this.#time < last.look_at || dist(visit.lane.points[0], focus) > this.settings.gone) continue;
            last.look_at = this.#time + TRY_AGAIN;
            const able = Object.entries(this.profiles).filter(([name, p]) => p.network === 'car' && p.visits && this.#agents.filter(a => a.name === name).length < p.count); if (!able.length) continue;
            const [name, profile] = able[Math.floor(this.#rand() * able.length)];
            if (this.#make(name, profile, focus, view, false, visit)) return true;
        }
        return false;
    }
    #place(profile, focus, view, anywhere, far = this.settings.far, pool = this.#pool.get(profile.network) ?? []) {
        if (!pool.length) return null;
        const { near } = this.settings;
        for (let tries = 0; tries < 24; tries++) {
            const { lane, points } = pool[Math.floor(this.#rand() * pool.length)];
            const k = Math.floor(this.#rand() * (points.length - 1)), u = .1 + .8 * this.#rand(), a = points[k], b = points[k + 1];
            const p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], d = dist(p, focus);
            if (d > far || (!anywhere && (d < near || inside(p, view, 80)))) continue;
            if (this.#agents.some(o => dist(o.entity.position, p) < profile.spacing + (o.car && profile.network === 'car' ? stoppingFor(o.entity, p) : 0))) continue;
            // (no car is made where the lights could not stop it: past its stop line, or too near it to stop)
            if (profile.network === 'car' && lane.to_junction && dist(p, points.at(-1)) < NOT_BY_LINE) continue;
            const reverse = lane.two_way && this.#rand() < .5;
            return { lane, position: p, rotation: Math.atan2((b[1] - a[1]) * (reverse ? -1 : 1), (b[0] - a[0]) * (reverse ? -1 : 1)) };
        }
        return null;
    }
    #make(name, profile, focus, view, anywhere = false, sent = null) {
        const at = this.#place(profile, focus, view, anywhere, sent ? this.settings.gone * .9 : undefined, sent ? this.#roundLot(sent, profile) : undefined); if (!at) return false;
        // (its trip first: where none can be found, nothing is made)
        const route = sent ? this.#routeTo(sent, at.position, focus) : this.#route({ profile, car: profile.network === 'car' }, at.position, focus);
        if (!route) { this.#stats.no_route++; return false; }
        const pose = { position: at.position, rotation: at.rotation }, spare = this.#spareOf(name, pose);
        const handle = spare ?? this.#spawn(name, profile, pose); if (!handle) return false; if (spare) this.#stats.reused++;
        const a = this.#agent(name, profile, handle, focus, sent);
        if (!spare) this.#stats.made++;
        if (!this.#trip(a, focus, false, route)) { this.#take(a); return false; }
        return true;
    }
    #agent(name, profile, handle, focus, sent = null) {
        const entity = handle.entity ?? handle, a = { id: ++this.#serial, name, profile, handle, entity, car: profile.network === 'car', speed: Array.isArray(profile.speed) ? profile.speed[0] + this.#rand() * (profile.speed[1] - profile.speed[0]) : profile.speed, side: 4 + this.#rand() * profile.spread, sense_in: Math.floor(this.#rand() * SENSE_EVERY), steer: KEEP, focus, state: 'new', route_id: null, way: null, step: 0, on: null, spot: null, sent };
        this.#agents.push(a); if (!a.car && a.entity.body) this.#walker.set(a.entity.body, a);
        return a;
    }
    /** Whether `entity` is one of this system's agents (a car with someone driving it, not one parked or taken). */
    has(entity) { return this.#agents.some(a => a.entity === entity); }
    /** Has an agent's car stop where it is for `seconds` (someone at its door), one calling in at a lot too. False when it is no car of this system. */
    hold(entity, seconds) {
        const a = this.#agents.find(o => o.entity === entity); if (!a || !this.#physics.traffic.holdVehicle(entity, seconds)) return false;
        if (a.state === 'visiting') a.visit.until = Math.max(a.visit.until, this.#time + seconds);
        return true;
    }
    /** The cars standing at a lot they called in at: `[{visit_id, entity}]`. */
    get visiting() { return this.#agents.filter(a => a.state === 'visiting' && a.visit && !a.visit.leaving).map(a => ({ visit_id: a.visit.visit.visit_id, entity: a.entity })); }
    /** Makes one of `name`'s profile at `pose` for the caller to keep: its spawn handle (see `join`), or null when there is no such profile. */
    create(name, pose) { const profile = this.profiles[name]; return profile ? this.#spawn(name, profile, pose) : null; }
    /**
     * Takes someone on foot (a spawn handle, from `create`) into the street life where they stand: after `wait` seconds
     * they run at `speed` for `seconds`, first straight to the pavement round what is in the way, away from the point
     * `from` when there is such a way, and then walk on as anyone else of the profile. False (and theirs still) when no way leads on.
     */
    join(name, handle, { wait = 0, speed = null, seconds = 0, from = null } = {}) {
        const profile = this.profiles[name], entity = handle?.entity ?? handle; if (!profile || profile.network === 'car' || !entity || entity.destroyed || this.has(entity)) return false;
        for (const [key, v] of Object.entries({ wait, seconds })) if (!(Number.isFinite(v) && v >= 0)) throw new TypeError(`join: ${key} is seconds, 0 or more`);
        const here = [...entity.position], focus = this.#focus ?? here; let route = null;
        for (let k = 0; k < JOIN_TRIES; k++) {
            const found = this.#route({ profile, car: false }, here, focus, false, JOIN_REACH); if (!found) continue;
            route = found; const to = found.points[0];
            if (!from || (to[0] - here[0]) * (here[0] - from[0]) + (to[1] - here[1]) * (here[1] - from[1]) > 0) break;
        }
        if (!route) return false;
        const a = this.#agent(name, profile, handle, focus); this.#stats.joined++;
        if (!this.#walkPlan(a, route)) { this.release(entity); return false; }
        const pace = a.speed; a.wait_until = this.#time + wait;
        a.dash = { to: route.points[0], until: this.#time + wait + DASH_FOR };
        if (speed) { a.speed = speed; a.hurry = { until: this.#time + wait + seconds, pace }; }
        return true;
    }
    /**
     * Hands an agent's entity over to whoever asks (a player taking a car off the street): it leaves the traffic, its
     * route and its crosswalk, and the system stops making trips for it and never removes it. Returns its spawn handle,
     * or null when the entity is no agent of this system.
     */
    release(entity) {
        const a = this.#agents.find(o => o.entity === entity || o.handle === entity); if (!a) return null;
        const traffic = this.#physics.traffic;
        if (a.on) traffic.leaveWalkway(a.on, a.entity.body_id ?? a.entity);
        if (a.car && !a.entity.destroyed) traffic.removeVehicle(a.entity);
        if (a.route_id) traffic.releaseRoute(a.route_id);
        this.#agents.splice(this.#agents.indexOf(a), 1); this.#stats.released++;
        return a.handle;
    }
    #take(a, keep = false) {
        const traffic = this.#physics.traffic;
        if (a.on) traffic.leaveWalkway(a.on, a.entity.body_id ?? a.entity);
        if (a.car && !a.entity.destroyed) traffic.removeVehicle(a.entity);
        if (a.route_id) traffic.releaseRoute(a.route_id);
        if (!a.car && a.entity.body) this.#walker.delete(a.entity.body);
        this.#agents.splice(this.#agents.indexOf(a), 1);
        // Left far behind and whole: kept a moment, stopped, for the next of its profile to be moved ahead instead of made.
        if (keep && this.settings.spare > 0 && !a.entity.destroyed) {
            // (moved off the streets while it waits: a body left standing would still block a lane or a crosswalk)
            a.handle.park?.(); this.#still(a.entity, { position: [-1e5 - SPARES_APART * (this.#spared++ % 512), -1e5], rotation: 0 });
            this.#spares.push({ name: a.name, handle: a.handle, entity: a.entity, until: this.#time + this.settings.spare });
            return;
        }
        this.#drop(a.handle, a.entity); this.#stats.gone++;
    }
    #drop(handle, entity) { if (this.#remove) this.#remove(handle); else if (handle.remove) handle.remove(); else entity.destroy?.(); }
    #still(entity, pose = null) { try { this.#physics.updateBody(entity, { ...(pose ?? {}), linear_velocity: [0, 0], angular_velocity: 0 }); } catch { /* (a body that takes no velocity) */ } entity.motor?.setMovement?.([0, 0]); }
    // A spare of the profile, moved to `pose` (its handle's own `reuse(pose)` when it has one), or null.
    #spareOf(name, pose) {
        const i = this.#spares.findIndex(s => s.name === name && !s.entity.destroyed); if (i < 0) return null;
        const [s] = this.#spares.splice(i, 1);
        if (s.handle.reuse) s.handle.reuse(pose); else this.#still(s.entity, pose);
        return s.handle;
    }
    // Spares nobody wanted in time go for good.
    #dropSpares(all = false) {
        for (let i = this.#spares.length - 1; i >= 0; i--) { const s = this.#spares[i]; if (all || s.entity.destroyed || s.until <= this.#time) { this.#spares.splice(i, 1); if (!s.entity.destroyed) this.#drop(s.handle, s.entity); this.#stats.gone++; } }
    }
    /**
     * A new trip from where it stands to somewhere a trip away, still round the focus. With `strict`, only a trip
     * that keeps off the crossing it is avoiding (and none if there is no such trip).
     */
    #trip(a, focus, strict = false, found = undefined) {
        const route = found !== undefined ? found : this.#route(a, [...a.entity.position], focus, strict);
        if (!route) { if (found === undefined) this.#stats.no_route++; return false; }
        this.#stats.trips++;
        if (a.car) { a.visit = null; if (a.profile.visits) { const calls = this.#callIn(a, route, focus); a.sent = null; return this.#drivePlan(a, calls ?? route); } }
        return a.car ? this.#drivePlan(a, route) : this.#walkPlan(a, route);
    }
    // A route for a trip from `from` (see #trip), or null. Asked before an agent is made, too, so none is made and dressed only to be taken away for want of one.
    #route(a, from, focus, strict = false, near_range = 80) {
        const roads = this.#physics.navigation.roads, profile = a.profile, [lo, hi] = this.settings.trip;
        const pool = this.#pool.get(profile.network) ?? [];
        // One who just turned back from a crossing goes somewhere that doesn't take them back over it for a while
        // (else the next trip often leads straight back to the crowd they left).
        const avoid = !a.car && a.avoid && this.#time < a.avoid.until ? a.avoid.lane_id : null;
        let fallback = null;
        for (let tries = 0, searches = 0; tries < 60 && searches < (avoid ? 5 : 3); tries++) {
            const { lane, points } = pool[Math.floor(this.#rand() * pool.length)];
            // A walker may finish a trip part way along a block. Keep endpoints as candidates
            // too, so short pavements can still satisfy the minimum trip distance.
            let q = points[Math.floor(this.#rand() * points.length)];
            // A car's ends part way along a block too, clear of the lights, with its next way to plan before it meets them; on
            // a road that only leads out it goes all the way.
            if (a.car && this.#ends.has(lane.lane_id)) q = points.at(-1);
            else if (a.car || tries < 40) {
                const k = Math.floor(this.#rand() * (points.length - 1)), u = .1 + .8 * this.#rand();
                q = points[k].map((v, i) => v + (points[k + 1][i] - v) * u);
            }
            const d = dist(q, from); if (d < lo || d > hi || dist(q, a.focus ?? focus) > this.settings.gone) continue;
            if (!a.car && tries < 40 && this.#crowded(q, profile)) continue;
            searches++;
            const route = roads.findRoute({ from, to: q, profile: profile.network, near_range });
            if (!route || route.length < lo / 2) continue;
            if (avoid && route.lanes.some(id => base(id) === avoid)) { fallback ??= route; continue; }
            return route;
        }
        if (strict) return null;
        return fallback ?? (a.car ? this.#wayOn(from) : null);
    }
    // A car's way on when no trip was found: wherever the roads lead from here, or out to the end of a road that only leads out.
    #wayOn(from) {
        const roads = this.#physics.navigation.roads, at = roads.snapToLane(from, { profile: 'car', near_range: 80 }); if (!at) return null;
        const cruise = this.#ends.has(at.lane.lane_id) ? null : roads.cruiseRoute(at, { random: this.#rand }); if (cruise) return cruise;
        let lane = this.#lanes.get(at.lane.lane_id);
        for (let k = 0, next; k < 24 && (next = this.#exits.get(lane.to))?.length; k++) lane = next[Math.floor(this.#rand() * next.length)];
        const route = roads.findRoute({ from, to: lane.to, profile: 'car', near_range: 80 });
        return route?.length > 1 ? route : null;
    }
    // ---- calling in: a car whose trip goes past a lot with a way through (the network's `visits`) turns in, stops a while and drives on ----
    // The lanes a car sent to a lot may set out on: those with a point as near its way in as cars are kept (worked out once).
    #roundLot(visit, profile) {
        const called = this.#called.get(visit), at = visit.lane.points[0];
        return called.pool ??= (this.#pool.get(profile.network) ?? []).filter(({ points }) => points.some((p, i) => i && dist(at, nearestOn(points[i - 1], p, at)) < this.settings.gone));
    }
    /** The way from `from` to a lot's way in, or null where there is none within reach that comes up to it with room to slow. */
    #routeTo(visit, from, focus) {
        const to = visit.lane.points[0], route = this.#physics.navigation.roads.findRoute({ from, to, profile: 'car', near_range: 80 }), last = route?.spans.at(-1);
        return last?.lane_id === visit.on && last.from <= visit.from - CALL_IN && !route.points.some(p => dist(p, focus) > this.settings.gone) ? route : null;
    }
    /** Its trip as far as a lot it calls in at (one it was sent to, else now and then, while there is room for one more there), or null. */
    #callIn(a, route, focus) {
        for (const visit of this.#net.visits ?? []) {
            let start = 0;
            for (const span of route.spans) {
                if (span.lane_id === visit.on && span.from <= visit.from - CALL_IN && span.to >= visit.from - 1) {
                    if (this.#agents.filter(o => o.visit?.visit === visit).length >= visit.most || (a.sent !== visit && this.#rand() >= visit.chance)) break;
                    // (nor one whose way there leads off out of the area first: it would be gone before it came, its place kept for nothing)
                    const there = cutWay(route.points, 0, start + visit.from - span.from); if (there.some(p => dist(p, a.focus ?? focus) > this.settings.gone)) break;
                    a.visit = { visit, leaving: false, until: null }; this.#stats.visits++;
                    const i = route.spans.indexOf(span);
                    return { points: [...there, ...cutWay(visit.lane.points, 0, visit.stop)], spans: [...route.spans.slice(0, i), { ...span, to: visit.from }, { lane_id: visit.lane.lane_id, from: 0, to: visit.stop }] };
                }
                start += span.to - span.from;
            }
        }
        return null;
    }
    /** Out of the lot it called in at, and on: a trip from where its way joins the road. False while there is none. */
    #callOut(a, focus) {
        const { visit } = a.visit, out = visit.lane.points.at(-1), on = this.#route(a, out, focus); if (!on) return false;
        // (its trip starts on the lane it comes out onto, where it joins it)
        if (on.spans[0]?.lane_id !== visit.on || Math.abs(on.spans[0].from - visit.to) > 2) return false;
        this.#stats.trips++;
        if (!this.#drivePlan(a, { points: [...cutWay(visit.lane.points, visit.stop, visit.lane.length), ...on.points], spans: [{ lane_id: visit.lane.lane_id, from: visit.stop, to: visit.lane.length }, ...on.spans] })) return false;
        a.visit.leaving = true; return true;
    }
    // ---- cars: the trip is a traffic route along the lanes, its stops the lights and crosswalks it meets ----
    /** Free-flow travel at posted limits and the vehicle cap, plus expected waits at signals. */
    travelSeconds(route, { speed, signal_wait = 0 }) {
        let seconds = 0;
        for (const span of route.spans) {
            const lane = this.#lanes.get(base(span.lane_id));
            const limit = Math.min(speed, lane?.speed_limit || speed);
            seconds += (span.to - span.from) / limit;
            if (lane?.signal_id) seconds += signal_wait;
        }
        return seconds;
    }
    /** A single trip for a caller-owned vehicle. The caller releases it before taking back the controls. */
    driveRoute(entity, route, { speed = 500, gap = 45 } = {}) {
        const car = { entity, id: ++this.#serial, speed, profile: { gap } };
        if (!this.#drivePlan(car, route)) return null;
        const traffic = this.#physics.traffic;
        let finished = false;
        const stop = this.#physics.on('trafficRouteCompleted', ({ route_id }) => {
            if (route_id === car.route_id) finished = true;
        });
        return {
            state: () => finished ? { finished: true } : traffic.getState(entity),
            release() {
                if (!car.route_id) return;
                stop();
                if (!entity.destroyed) traffic.removeVehicle(entity);
                traffic.releaseRoute(car.route_id);
                car.route_id = null;
            }
        };
    }
    #drivePlan(a, route) {
        const traffic = this.#physics.traffic, plain = [], stops = [];
        for (const p of route.points) if (!plain.length || dist(plain.at(-1), p) > 1e-3) plain.push(p);
        if (plain.length < 2) return false;
        // (its right turns as this car takes them, clear of the kerb: each span as long as the way it drives over it)
        const motor = a.entity.motor?.config, { points, lengths } = fitCorners(plain, route.spans, id => this.#lanes.get(id), { half: halfWidth(a.entity.collision_shape), radius: motor ? motor.wheel_base / Math.tan(motor.max_steering) : 0 });
        let total = 0; for (let i = 1; i < points.length; i++) total += dist(points[i], points[i - 1]);
        const along = [0]; for (let i = 1; i < points.length; i++) along.push(along[i - 1] + dist(points[i], points[i - 1]));
        let start = 0;
        // A trip that starts on a turn at its line (the last one ended there) still waits for the turn's light.
        const first = route.spans[0], line = first && first.from < 1 ? this.#line.get(first.lane_id) : null;
        const yields = s => ({ takes: s.turn, ...(s.box ? { box: s.box } : {}), ...(s.gap ? { gap: s.gap } : {}) });
        if (line) stops.push({ signal_id: line.signal_id, conflict_id: `${line.turn}:${a.id}`, clearance_distance: line.clearance ?? 20, ...yields(line), distance: 0 });
        route.spans.forEach((span, i) => {
            const lane = this.#lanes.get(span.lane_id), next = route.spans[i + 1]?.lane_id;
            for (const s of lane?.stops ?? []) {
                if (s.distance < span.from - 1e-6 || s.distance > span.to + 1e-6) continue;
                if (s.signal_id && s.turn !== next) continue;   // (only the light for the way it turns)
                if (s.yields) { stops.push({ conflict_id: `${s.yields}:${a.id}`, clearance_distance: s.clearance, clear: s.clear, ...(s.joins ? { joins: s.joins } : {}), distance: Math.min(total, start + s.distance - span.from) }); continue; }
                stops.push({ ...(s.signal_id ? { signal_id: s.signal_id, conflict_id: `${s.turn}:${a.id}`, clearance_distance: s.clearance ?? 20, ...yields(s) } : { walkway_id: s.walkway_id }), distance: Math.min(total, Math.max(0, start + (s.distance - span.from) * (span.to > span.from ? lengths[i] / (span.to - span.from) : 1))) });
            }
            start += lengths[i];
        });
        for (const stop of stops) if (stop.walkway_id) { const crosses = this.#crosses(points, along, stop, a); if (crosses) stop.crosses = crosses; }
        const last = a.route_id;   // (let go once it drives the new one)
        a.route_id = traffic.registerRoute(`agents:${a.id}:${this.#stats.trips}`, { points, stops, speed_limit: a.speed, lanes: route.spans.map((span, i) => { const { speed_limit: limit, merges } = this.#lanes.get(base(span.lane_id)) ?? {}; return { ...span, length: lengths[i], ...(limit > 0 ? { speed_limit: limit } : {}), ...(merges ? { merges } : {}) }; }) });
        a.turns = routeTurns(points, this.settings.indicate); a.stops = stops;
        traffic.addVehicle(a.entity, { route_id: a.route_id, following_distance: a.profile.gap });
        if (last) traffic.releaseRoute(last);
        a.to_go = { last_from: total - lengths.at(-1), total, out: this.#ends.has(base(route.spans.at(-1).lane_id)) || (!!a.visit && !a.visit.leaving) };
        a.state = 'driving'; return true;
    }
    /**
     * The stretch of a crosswalk a car covers where its way (`points`, `along` each) runs over it, on the walk across
     * from its first kerb: where the way's middle line is inside the crosswalk's outline near the stop, widened by the
     * car's half width and `STRETCH_ROOM`. The car waits there only for those on, or coming to, that stretch. Null
     * where its way never goes in (it waits for the whole crosswalk).
     */
    #crosses(points, along, stop, a) {
        const c = this.#walkway.get(stop.walkway_id); if (!c) return null;
        const { at, ux, uy } = c.kerbs[0], first = stop.distance - STRETCH_REACH[0], last = stop.distance + STRETCH_REACH[1];
        let lo = Infinity, hi = -Infinity;
        for (let i = 1; i < points.length && along[i - 1] <= last; i++) {
            if (along[i] < first) continue;
            const p = points[i - 1], q = points[i], step = along[i] - along[i - 1]; if (!step) continue;
            for (let t = Math.max(0, first - along[i - 1]); t <= Math.min(step, last - along[i - 1]); t += STRETCH_STEP) {
                const x = [p[0] + (q[0] - p[0]) * t / step, p[1] + (q[1] - p[1]) * t / step];
                if (!within(x, c.outline)) continue;
                const k = (x[0] - at[0]) * ux + (x[1] - at[1]) * uy; lo = Math.min(lo, k); hi = Math.max(hi, k);
            }
        }
        if (lo > hi) return null;
        const room = halfWidth(a.entity.collision_shape) + STRETCH_ROOM; lo -= room; hi += room;
        return [[at[0] + ux * lo, at[1] + uy * lo], [at[0] + ux * hi, at[1] + uy * hi]];
    }
    #drive(a, seconds, focus) {
        const state = this.#physics.traffic.getState(a.entity);
        // Its turn signals: on from a little before each turn on its way to the turn's end.
        const turn = state && !state.finished ? a.turns?.find(t => state.progress >= t.from && state.progress <= t.to) : null;
        for (const side of ['left', 'right']) { const on = turn?.side === side, key = `turning_${side}`; if (!!a.entity.get?.(key) !== on) a.entity.set?.(key, on); }
        const out_of_sight = !this.#view || !inside(a.entity.position, this.#view, UNSEEN);
        if (state && !state.finished) {
            this.#waitsOn(a, state);
            if (a.visit?.leaving && state.progress > a.visit.visit.lane.length - a.visit.visit.stop) a.visit = null;   // (back on the road: there is room for another)
            // Its next trip, on the last stretch of this one (a road that only leads out has none).
            const { last_from, total, out } = a.to_go;
            if (!out && state.progress >= last_from && total - state.progress < NEXT_TRIP && this.#time >= (a.look_at ?? 0)) { a.look_at = this.#time + TRY_AGAIN; this.#trip(a, focus); return; }
            // Its way open and yet standing, for long: a knot backing off did not undo. It goes, where nobody sees it.
            const speed = Math.abs(a.entity.motor?.getSpeed?.() ?? 0);
            a.frozen = speed < WAITING && state.speed_cap > WAITING ? (a.frozen ?? 0) + seconds : speed > WAITING * 6 ? 0 : a.frozen ?? 0;
            if (a.frozen > FROZEN && out_of_sight) { this.#stats.cleared++; this.#take(a); }
            return;
        }
        // Called in at a lot: it stands there a while, then drives on.
        if (a.visit && !a.visit.leaving) {
            const [least, most] = a.visit.visit.stay; a.visit.until ??= this.#time + least + this.#rand() * (most - least); a.state = 'visiting';
            if (this.#time >= a.visit.until && this.#time >= (a.look_at ?? 0)) { a.look_at = this.#time + TRY_AGAIN; this.#callOut(a, focus); }
            return;
        }
        // At its way's end: on to another, or away. It never goes while it can be seen: it stands and looks again.
        a.state = 'waiting';
        if (this.#time >= (a.look_at ?? 0)) { a.look_at = this.#time + TRY_AGAIN; if (this.#trip(a, focus)) return; }
        if (out_of_sight) this.#take(a);
    }
    /**
     * A car waiting at its line on a green while people in its way are on a crossing it has to cross before it is out of the
     * junction (one it turns across, or one just past the junction): once it has waited `GIVE_WAY` seconds of green,
     * nobody more starts across, so it goes as soon as those on it are over. The hold lasts while cars still wait for the
     * crossing (through a red too, so the next green is theirs), and ends once none does, once the crossing is clear on
     * the car's green (something else holds it up) or after `GIVE_WAY_MOST` seconds.
     */
    #waitsOn(a, state) {
        if (Math.abs(a.entity.motor?.getSpeed?.() ?? 0) > WAITING) return;
        const stops = a.stops ?? [], traffic = this.#physics.traffic;
        let i = 0; while (i < stops.length && stops[i].distance < state.progress - 1) i++;
        let signal; for (let k = i; k < stops.length && !signal; k++) if (stops[k].signal_id) signal = stops[k];
        if (!signal || signal.distance > state.progress + GIVE_WAY_REACH) return;
        const green = this.#signals.get(signal.signal_id) === 'go';
        for (let k = i; k < stops.length && stops[k].distance <= signal.distance + signal.clearance_distance; k++) {
            const id = stops[k].walkway_id; if (!id) continue;
            const w = this.#givesWay.get(id);
            const used = traffic.walkwayBlocked(id, stops[k].crosses);
            if (w) {
                w.seen = this.#time; if (used || !green) w.clear = this.#time;
                // (clear a while on its green, so something else holds it up; or held long enough)
                if (this.#time - w.clear > GIVE_WAY || this.#time - w.since > GIVE_WAY_MOST) this.#givesWay.delete(id);
            } else if (green && used) this.#givesWay.set(id, { since: this.#time, seen: this.#time, clear: this.#time });
        }
    }
    // ---- on foot: the trip is the pavements and crossings it walks, each crossing waiting for its lights ----
    #walkPlan(a, route) {
        const way = [], points = route.points;
        // Each span's end along the route's points: walk to it, knowing which lane it is.
        let walked = 0, k = 1, start = 0;
        for (const span of route.spans) {
            const end = start + span.to - span.from;
            while (k < points.length && walked + dist(points[k], points[k - 1]) <= end + 1e-6) { walked += dist(points[k], points[k - 1]); way.push({ from: points[k - 1], to: points[k], lane: base(span.lane_id) }); k++; }
            start = end;
        }
        while (k < points.length) { way.push({ from: points[k - 1], to: points[k], lane: base(route.spans.at(-1).lane_id) }); k++; }
        if (!way.length) return false;
        const shape = a.entity.collision_shape ?? {};
        a.radius = Math.max(3, shape.radius ?? (shape.dimensions ? Math.min(...shape.dimensions) / 2 : 8));
        for (const leg of way) {
            const length = dist(leg.from, leg.to) || 1;
            leg.ux = (leg.to[0] - leg.from[0]) / length; leg.uy = (leg.to[1] - leg.from[1]) / length;
            // Short corner links must not send a walker farther sideways than along the link.
            const side = Math.min(a.side, length / 3);
            leg.target = [leg.to[0] - leg.uy * side, leg.to[1] + leg.ux * side];
            if (leg.ux || leg.uy) leg.crossing = this.#crossing.get(leg.lane);
        }
        a.spot = null; a.retry = a.held = a.pass = a.sense_in = 0;
        a.check = this.#time + CHECK_EVERY * (1 + (a.id % 8) / 8);
        a.last = null;
        a.way = way; a.step = 0; a.state = 'walking'; return true;
    }
    #crowded(at, profile) {
        return this.#physics.spatial_grid.queryRadius(at, 2 * profile.look_ahead, this.#near, GRID_PEOPLE).length >= 5;
    }
    // Turn back from a crossing with no room to wait at: off somewhere else that doesn't go over it, so they turn
    // round once and walk off, rather than step aside and come straight back to the same crowd. Failing that, leave by
    // a pavement already within reach. Never send someone through a crossing to avoid a queue, or give up a walkway
    // they have entered.
    #divert(a) {
        const ahead = a.way.slice(a.step).find(l => l.crossing)?.crossing;
        if (ahead) {
            a.avoid = { lane_id: ahead.lane_id, until: this.#time + AVOID_FOR };
            if (this.#trip(a, a.focus, true)) { this.#stats.diversions++; return true; }
        }
        const roads = this.#physics.navigation.roads, from = a.entity.position;
        const options = { profile: a.profile.network, near_range: Math.max(a.profile.spread, a.radius * 4) };
        const nearby = roads.snapToLane(from, options, []);
        for (const { lane, position } of nearby) {
            if (this.#lanes.get(base(lane.lane_id))?.kind !== 'pavement') continue;
            const end = lane.points.at(-1), length = dist(position, end);
            if (length < 12 * a.radius) continue;
            const u = .5 + .35 * this.#rand(), to = position.map((v, i) => v + u * (end[i] - v));
            if (dist(to, a.focus) > this.settings.gone || this.#crowded(to, a.profile)) continue;
            const route = roads.findRoute({ ...options, from, to });
            if (!route || route.length < 5 * a.radius || route.lanes.some(id => this.#crossing.has(base(id)))) continue;
            if (this.#walkPlan(a, route)) { this.#stats.diversions++; return true; }
        }
        return false;
    }
    #reserved(a, spot) {
        return this.#agents.some(o => o !== a && o.spot && dist(o.spot, spot) < a.radius + o.radius + a.profile.gap - 1e-6);
    }
    // Reserve a place on the outgoing half of the kerb, leaving the other half for arrivals (`look`: only see whether
    // there is one).
    #queue(a, leg, look = false) {
        const { from, to, ux, uy, crossing } = leg, r = a.radius, pitch = 2 * r + a.profile.gap;
        const edge = Math.max(0, (crossing.width ?? 2 * pitch) / 2 - r);
        const columns = Math.max(1, Math.floor((edge + pitch / 2) / pitch));
        for (let i = 0; i < columns * QUEUE_ROWS; i++) {
            const rows = Math.floor(i / columns), back = r + 6 + rows * pitch;
            const side = Math.min(edge, (i % columns + .5) * pitch);
            const spot = [from[0] - ux * back - uy * side, from[1] - uy * back + ux * side];
            if (this.#reserved(a, spot) || this.#physics.spatial_grid.queryRadius(spot, r, this.#near, GRID_THINGS).length) continue;
            if (look) return true;
            leg.rows = rows;
            a.spot = spot;
            leg.target = [to[0] + ux * (r + 10) - uy * side, to[1] + uy * (r + 10) + ux * side];
            return true;
        }
        return false;
    }
    /** Where to run for to reach `to` with no car in the way: `to`, or the corner of the cars between that is the shorter way round. */
    #roundCars(a, to) {
        const here = a.entity.position, room = a.radius + 6, reach = 700, near = [];
        for (const body of this.#physics.spatial_grid.queryBounds({ left: here[0] - reach, right: here[0] + reach, top: here[1] - reach, bottom: here[1] + reach }, this.#near, GRID_CARS)) {
            const b = this.#physics.getBodyBounds(body), grown = r => [b.left - r, b.top - r, b.right + r, b.bottom + r];
            // (pressed against one, it is kept out of that one's own body, not out of the room round it)
            near.push({ box: grown(room), body: grown(Math.min(room, Math.max(0, b.left - here[0], here[0] - b.right, b.top - here[1], here[1] - b.bottom))) });
        }
        const within = ([x, y], b) => x > b[0] + 1 && x < b[2] - 1 && y > b[1] + 1 && y < b[3] - 1;
        const clear = (p, q) => near.every(({ body }) => !crosses(p, q, body));
        if (clear(here, to)) return to;
        let best = to, least = Infinity;
        for (const { box: b } of near) for (const corner of [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]) {
            const d = dist(here, corner); if (d < 4 || near.some(o => within(corner, o.box)) || !clear(here, corner)) continue;
            // (one that still has a car between it and there costs the way round that one as well)
            const way = d + dist(corner, to) + (clear(corner, to) ? 0 : 150);
            if (way < least) { least = way; best = corner; }
        }
        return best;
    }
    #walk(a, seconds) {
        const traffic = this.#physics.traffic, motor = a.entity.motor, here = a.entity.position;
        // One who joined the street (`join`): still for a moment, then straight to the pavement, running till it has calmed down.
        if (a.wait_until > this.#time) { motor.setMovement([0, 0]); a.state = 'waiting'; return; }
        if (a.hurry && a.hurry.until <= this.#time) { a.speed = a.hurry.pace; a.hurry = null; }
        if (a.dash) {
            if (dist(here, a.dash.to) > 2 * a.radius && this.#time < a.dash.until) {
                if (!(a.sense_in-- > 0)) { a.sense_in = SENSE_EVERY - 1; a.dash.by = this.#roundCars(a, a.dash.to); }
                motor.moveTo(a.dash.by, { speed: a.speed, face_movement: true, turn_speed: 10, arrival_distance: 1 }); a.state = 'walking'; return; }
            a.dash = null; a.check = this.#time + CHECK_EVERY;
        }
        // Asked to make way for someone coming off a crossing: step aside, then go back to what it was doing.
        // It stands there while anyone is still coming by (each asks again as it comes), then goes back.
        if (!a.on && a.aside?.hold > this.#time) { motor.setMovement(a.aside.until > this.#time ? a.aside.dir : [0, 0], { speed: a.speed, face_movement: false }); a.state = 'waiting'; return; }
        let leg = a.way[a.step];
        if (!a.on && this.#time >= a.check) {
            a.check = this.#time + CHECK_EVERY;
            const stuck = a.last && dist(a.last, here) < Math.min(a.radius / 2, a.speed * CHECK_EVERY / 4);
            a.last = [...here];
            // A walker already waiting for a signal keeps their place. Turn back
            // earlier on a crowded approach, while there is still room to move.
            // A corner can have several short links. Leave a moving queue
            // alone during WALK, even if its approach is still crowded.
            let approach = false;
            if (!a.spot && dist(leg.to, here) < 5 * a.profile.look_ahead) {
                for (let i = a.step; i < a.step + 4 && i < a.way.length; i++) {
                    const crossing = a.way[i].crossing;
                    if (!crossing) continue;
                    approach = this.#walkLight(crossing) !== 'walk' && this.#crowded(leg.to, a.profile) && !this.#queue(a, a.way[i], true);
                    break;
                }
            }
            if ((approach || (stuck && (!a.spot || dist(a.spot, here) > 4))) && this.#divert(a)) leg = a.way[0];
        }
        while (leg) {
            const next = a.way[a.step + 1];
            if (leg.crossing && !a.on) {
                if (!a.spot && (this.#time < a.retry || !this.#queue(a, leg))) {
                    if (this.#time >= a.retry) {
                        a.retry = this.#time + CHECK_EVERY;
                        if (this.#divert(a)) { leg = a.way[0]; continue; }
                    }
                    motor.setMovement([0, 0]); a.state = 'waiting'; return;
                }
                if (dist(here, a.spot) > 4) break;
                // A back row moves up one place at a time. Only the front row can enter,
                // and it checks the signal and traffic again when it gets there.
                if (leg.rows) {
                    const pitch = 2 * a.radius + a.profile.gap;
                    const front = [a.spot[0] + leg.ux * pitch, a.spot[1] + leg.uy * pitch];
                    if (!this.#reserved(a, front) && !this.#physics.spatial_grid.queryRadius(front, a.radius, this.#near, GRID_THINGS).length) {
                        a.spot = front; leg.rows--; a.sense_in = 0; a.pass = 0;
                        break;
                    }
                }
                if (leg.rows || !this.#mayCross(leg.crossing)) {
                    motor.setMovement([0, 0]); a.state = 'waiting'; return;
                }
                a.on = leg.crossing.walkway_id; traffic.enterWalkway(a.on, a.entity);
                a.spot = null; a.sense_in = 0; a.pass = 0;
            }
            // Aim directly for the queue on the last approach, without first walking through it.
            const approach = !leg.crossing && next?.crossing && dist(here, next.from) < 5 * a.radius;
            if (leg.crossing) {
                // Anyone past the far kerb has cleared the walkway, even after sidestepping.
                if ((here[0] - leg.to[0]) * leg.ux + (here[1] - leg.to[1]) * leg.uy < a.radius) break;
            } else if (!approach && dist(here, leg.target) >= 2 * a.radius) break;
            if (a.on) { traffic.leaveWalkway(a.on, a.entity); a.on = null; }
            leg = a.way[++a.step]; a.sense_in = 0; a.pass = 0; a.held = 0;
        }
        if (!leg) { if (!this.#trip(a, a.focus)) this.#take(a); else this.#walk(a, seconds); return; }
        const to = a.spot ?? leg.target, dx = to[0] - here[0], dy = to[1] - here[1], d = Math.hypot(dx, dy);
        // Sense what is in the way and steer round it (or follow it, if it goes our way); else walk on.
        let ux = dx / d, uy = dy / d, pace = a.on ? a.speed * (a.profile.crossing ?? 1) : a.speed;
        // Near the exit, keep going forward instead of turning back to a missed point on the kerb.
        if (a.on && dx * leg.ux + dy * leg.uy < a.profile.look_ahead) {
            ux = leg.ux; uy = leg.uy;
        }
        if (a.profile.avoid !== false) {
            if (!(a.sense_in-- > 0)) { a.sense_in = SENSE_EVERY - 1; a.steer = this.#steer(a, leg, [ux, uy], d); }
            const { angle, pace: k } = a.steer, c = Math.cos(angle), sn = Math.sin(angle);
            [ux, uy] = [ux * c - uy * sn, ux * sn + uy * c]; pace *= k;
        }
        if (a.spot) pace = Math.min(pace, d / Math.max(seconds, .15));
        motor.setMovement(pace > 0 ? [ux, uy] : [0, 0], { speed: pace, face_movement: true, turn_speed: 6 });
        a.state = pace > 0 ? 'walking' : 'waiting';
    }
    /**
     * Sense and decide for one walker. Sense: the spatial grid gives what is near (people, the player, lamps, benches,
     * planters); each is a disc or box, grown by the walker's own size. Decide: the way ahead clear, straight on; something
     * going its way, follow it, slower; else the first clear heading of a few to one side, kept to that side till past
     * (the side it is on of what is in the way, the right when square behind it, so two people meeting both step
     * right), within `room` of the way by the time it is level; that side without room, the other. None clear, the one
     * that gets furthest, slowly, or wait; held up, it may step further aside and try both sides. Buildings and walls (anything wider than BIG both ways) are left to collision: the pavements run beside
     * them, and a building's box would cover its forecourt. Returns { angle, pace } (radians off the way, a share of speed).
     */
    /** On a crossing, or a step off its far end. */
    #landing(a, leg) {
        if (a.on) return true;
        const prev = a.way[a.step - 1];
        return !!prev?.crossing && dist(a.entity.position, prev.to) < LANDING;
    }
    /** One standing within `reach` ahead of `a`, walking `dir`, steps aside, square to that way and to the side it is already on, just far enough to let `a` by. True while it is stepping aside: `a` may walk on. */
    #makeWay(other, a, dir, reach) {
        const p = other.entity.position, from = a.entity.position, wx = p[0] - from[0], wy = p[1] - from[1], along = wx * dir[0] + wy * dir[1];
        const need = a.radius + other.radius + 6 - Math.abs(wx * -dir[1] + wy * dir[0]);   // how far it must move to be out of the way
        if (other.aside?.hold > this.#time) { other.aside.hold = this.#time + ASIDE; return true; }
        if (along < 0 || along > reach || need <= 0) return false;
        // To the side it is on, or the other if that would take it out onto a crossing or into someone; neither, it stays (and is walked round).
        const reach_aside = need + other.radius, first = wx * -dir[1] + wy * dir[0] >= 0 ? 1 : -1;
        for (const side of [first, -first]) {
            const ux = -dir[1] * side, uy = dir[0] * side, to = [p[0] + ux * reach_aside, p[1] + uy * reach_aside];
            if (this.#net.crossings.some(({ area: c }) => to[0] > c.left && to[0] < c.right && to[1] > c.top && to[1] < c.bottom)) continue;
            const grid = this.#physics.spatial_grid, mine = b => b !== other.entity.body && b !== a.entity.body;
            if (grid.queryRadius(to, other.radius, this.#near, GRID_PEOPLE).some(mine) || grid.queryRadius(to, other.radius, this.#near, GRID_THINGS).length) continue;
            const until = this.#time + Math.min(ASIDE, need / Math.max(1, other.speed));
            other.aside = { dir: [ux, uy], until, hold: until + ASIDE }; return true;
        }
        return false;
    }
    #steer(a, leg, dir, distance) {
        const physics = this.#physics, here = a.entity.position, look = Math.min(distance, a.profile.look_ahead), room = a.profile.room, self = a.entity.body;
        const r = a.radius, reach = look + 2 * r, boxes = this.#boxes; boxes.length = 0;
        const area = { left: here[0] - reach, right: here[0] + reach, top: here[1] - reach, bottom: here[1] + reach };
        // People (and the player) are their body's middle and about its own size, not the box round their swinging arms.
        // One coming off a crossing walks on, and those standing in its way at the kerb step aside for it (as in
        // classic, where they shoved through), so nobody is left out in the road, or turning about at its edge, for want
        // of room on the pavement. One with nowhere to step to is walked round.
        const landing = this.#landing(a, leg);
        for (const body of physics.spatial_grid.queryBounds(area, this.#near, GRID_PEOPLE)) {
            if (body === self) continue;
            if (landing) { const other = this.#walker.get(body); if (other?.state === 'waiting' && !other.on && this.#makeWay(other, a, dir, look + 2 * r)) continue; }
            const bb = physics.getBodyBounds(body), cx = (bb.left + bb.right) / 2, cy = (bb.top + bb.bottom) / 2;
            const radius = r + Math.min(bb.right - bb.left, bb.bottom - bb.top) / 2 + (a.on ? 0 : Math.min(3, a.profile.gap / 2));
            boxes.push({ body, radius, cx, cy });
        }
        // Lamps, benches, planters, props: their boxes. Buildings and walls are left to collision.
        for (const body of physics.spatial_grid.queryBounds(area, this.#near, GRID_THINGS)) {
            const bb = physics.getBodyBounds(body);
            if (bb.right - bb.left > BIG && bb.bottom - bb.top > BIG) continue;
            const box = [bb.left - r, bb.top - r, bb.right + r, bb.bottom + r];
            if (here[0] > box[0] && here[0] < box[2] && here[1] > box[1] && here[1] < box[3]) continue;   // already against it: collision parts them
            box.body = body; box.cx = (bb.left + bb.right) / 2; box.cy = (bb.top + bb.bottom) / 2;
            boxes.push(box);
        }
        // A detour around a queue can lead onto a neighbouring crossing. Check both kerbs
        // of nearby lanes, except on the walkway this pedestrian already holds.
        for (const { navigation_lane } of physics.spatial_grid.queryRadius(here, reach + this.#kerbReach, this.#near, GRID_LANES)) {
            const c = this.#crossing.get(navigation_lane);
            if (!c || c.walkway_id === a.on) continue;
            for (const { at: [cx, cy], ux, uy } of c.kerbs) {
                const along = (cx - here[0]) * ux + (cy - here[1]) * uy;
                if (along >= -r && along <= look + r) boxes.push({ cx, cy, ux, uy, along, width: c.width / 2 + r });
            }
        }
        if (!boxes.length) return KEEP;
        const off = p => (p[0] - leg.from[0]) * leg.uy - (p[1] - leg.from[1]) * leg.ux;   // signed distance from the way's line
        let need = look, past = look, wide = leg.crossing ? Math.max(r, leg.crossing.width / 2 - r) : room + (a.held ?? 0) * r;   // how far a heading must be clear, where it is judged past, and how far aside it may go (wider the longer it has been held up; on a crossing, no further than its edge)
        const probe = angle => {
            const c = Math.cos(angle), sn = Math.sin(angle), vx = dir[0] * c - dir[1] * sn, vy = dir[0] * sn + dir[1] * c;
            // Stepping aside may take it up to `room` from the way (and further only back towards it), by the time it is past.
            if (angle) { const end = Math.abs(off([here[0] + vx * past, here[1] + vy * past])); if (end > wide && end > Math.abs(off(here))) return { clear: -1 }; }
            let clear = look, hit = null;
            for (const box of boxes) {
                if (box.width) {
                    const speed = vx * box.ux + vy * box.uy;
                    if (speed <= 1e-6) continue;
                    const entry = Math.max(0, (box.along - (a.on ? r / 2 : r)) / speed);
                    const across = (here[0] + vx * entry - box.cx) * box.uy - (here[1] + vy * entry - box.cy) * box.ux;
                    if (entry < clear && Math.abs(across) < box.width) { clear = entry; hit = box; }
                    continue;
                }
                if (box.radius) {
                    // A disc lets neighbours pass shoulder to shoulder. Even when already close,
                    // only headings that take them apart are clear.
                    const x = box.cx - here[0], y = box.cy - here[1], along = x * vx + y * vy;
                    const across = x * vy - y * vx;
                    if (along <= 0 || Math.abs(across) >= box.radius) continue;
                    const entry = Math.max(0, along - Math.sqrt(box.radius ** 2 - across ** 2));
                    if (entry < clear) { clear = entry; hit = box; }
                    continue;
                }
                // Where the walker's path enters a grown box (the slab test).
                let t0 = 0, t1 = clear;
                for (const [p, v, lo, hi] of [[here[0], vx, box[0], box[2]], [here[1], vy, box[1], box[3]]]) {
                    if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) { t0 = Infinity; break; } continue; }
                    const ta = (lo - p) / v, tb = (hi - p) / v; t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
                }
                if (t0 <= t1 && t0 < clear) { clear = t0; hit = box; }
            }
            return { clear, hit };
        };
        const ahead = probe(0);
        if (ahead.clear >= look) { a.held = 0; a.pass = 0; return KEEP; }
        // Going our way, about as fast: follow it at a distance rather than weave round it.
        const v = ahead.hit.body?.linear_velocity;
        if (v && v[0] * dir[0] + v[1] * dir[1] > a.speed * .4) return { angle: 0, pace: ahead.clear > a.profile.gap ? .8 : .35 };
        need = Math.min(look * .9, ahead.clear + 4 * r); past = Math.min(need, ahead.clear + r);
        let best = { angle: 0, clear: ahead.clear };
        // It keeps to one side till past: the side it is already on of what is in the way (the right when square behind it).
        if (!a.pass) {
            const q = (ahead.hit.cx - here[0]) * -dir[1] + (ahead.hit.cy - here[1]) * dir[0];
            a.pass = q > r / 4 ? -1 : 1;
        }
        // Its side; the other when its side has no room, or after it has been held up a while.
        for (let sides = 0; sides < 2; sides++) {
            let roomy = false;
            for (const turn of a.on ? EXIT_TURNS : TURNS) {
                // In a queue, wait instead of reversing sideways on each probe. Leave room
                // for a full sidestep around a fixed object or to clear an occupied crossing.
                if (!a.on && (ahead.hit.width || ahead.hit.radius) && turn >= Math.PI / 2) break;
                const angle = turn * a.pass, { clear } = probe(angle);
                if (clear >= need) return { angle, pace: 1 };
                if (clear >= 0) roomy = true;
                if (clear > best.clear) best = { angle, clear };
            }
            if (sides || roomy && (best.clear >= r / 2 || !(a.held > 1))) break; a.pass = -a.pass;
        }
        if (best.clear < r / 2) { a.held = Math.min(4, (a.held ?? 0) + 1); return { angle: 0, pace: 0 }; }
        return { angle: best.angle, pace: Math.max(.25, best.clear / look) };
    }
    dispose() {
        for (const a of [...this.#agents]) this.#take(a);
        this.#dropSpares(true);
        for (const id of this.#signals.keys()) this.#physics.traffic.setSignal(id, 'stop');
        this.#signals.clear();
        for (const j of this.#looking) { for (const l of j.looks) l.entity.destroy?.(); j.looks = null; }
        this.#looking.clear();
        // Its lanes and nodes out of the roads (and the world's grid), whatever else they hold.
        const roads = this.#physics.navigation.roads, ids = [];
        for (const l of this.#lanes.values()) { ids.push(l.lane_id); if (l.two_way) ids.push(`${l.lane_id}:reverse`); }
        for (const id of ids) roads.removeLane(id);
        for (const n of this.#net.nodes) roads.removeNode(n.node_id);
    }
}
