// HAZARDS: what bosses leave on the floor and throw, after classic's boss-hazards.js. Each one is a `hazard` record
// in the game's data and every one telegraphs: a sigil rings the floor and bursts into fire after `arm` seconds, a
// censer is thrown and lands as fire and smoke, fire burns whoever stands in it, smoke hides them from sight, a hymn
// rings out through walls and reveals whoever it catches, a rite burns everything outside a shrinking circle, a hook
// flies out past cover (not walls) and drags whoever it catches back to its owner, a wall of fire is drawn round a
// circle but for one way out, a chain is swept across the floor round its owner. Hits
// and burns go through the engine's damage system from the hazard's owner (so a boss's hazards spare its side);
// whoever has `dodging` set (a flit) is out of reach. Who is inside is the spatial grid's answer.
import { BODY_GROUP, readComponents } from '../../engine/basement/physics/index.mjs';
import { HAZARD_SOUNDS } from './hazard-sounds.mjs';

const SHAPES = ['circle', 'ring', 'outside', 'hook', 'wall', 'sweep'], TAU = Math.PI * 2;
const REEL = .35;   // s a swept chain takes to be hauled in
const REDRAW = 1 / 15;   // s between redraws of a hazard's look
const positive = (v, where) => { if (!(Number.isFinite(v) && v > 0)) throw new TypeError(`${where} is a number above 0`); return v; };

/**
 * Checks a `hazard` record and returns it: `{radius, shape = 'circle', seconds?, arm?, thrown?, hit?, burn?: {dps,
 * seconds}, then?: [{hazard, radius?}], blocks_sight?, reveal?, band?, radius_to?, warn?, sounds?, color}` (`sounds`: hazard-sounds.mjs; a hazard with
 * `arm` lasts that long and bursts at its end; one without lasts `seconds`). A `hook` also has `speed`, `range`, `pull`
 * (px/s), `hold` (s) and `stop` (its `radius` is how near it catches). A `ring` with
 * `back` turns at its `radius` for `turn` s and comes home in `back` s, hitting again on the way (in `color_back`). A `wall` is a circle of fire `band` either side of
 * its line: outlined for `warn` s, then drawn round in `sweep` s from one side of its `gap` (radians left open) to the other.
 * A `sweep` is a chain `radius` long swung round its owner through `arc` radians in `seconds`, `band` either side of its links.
 */
export function readHazard(record, where = 'hazard') {
    if (!record || record.kind !== 'hazard') throw new TypeError(`${where} is not a hazard record`);
    positive(record.radius, `${where}.radius`);
    const shape = record.shape ?? 'circle';
    if (!SHAPES.includes(shape)) throw new TypeError(`${where}.shape is one of ${SHAPES.join(', ')}`);
    if (record.arm === undefined) positive(record.seconds, `${where}.seconds`); else positive(record.arm, `${where}.arm`);
    if (record.hit !== undefined) positive(record.hit, `${where}.hit`);
    if (record.burn !== undefined) { positive(record.burn.dps, `${where}.burn.dps`); positive(record.burn.seconds, `${where}.burn.seconds`); }
    if (shape === 'ring') positive(record.band, `${where}.band`);
    if (record.back !== undefined) { if (shape !== 'ring') throw new TypeError(`${where}.back is a ring's`); positive(record.back, `${where}.back`); positive(record.turn, `${where}.turn`); }
    if (shape === 'wall') { for (const name of ['band', 'warn', 'sweep', 'gap']) positive(record[name], `${where}.${name}`); if (!(record.gap < TAU)) throw new TypeError(`${where}.gap is less than a whole turn`); }
    if (shape === 'sweep') for (const name of ['band', 'arc']) positive(record[name], `${where}.${name}`);
    if (shape === 'hook') for (const name of ['speed', 'range', 'pull', 'hold', 'stop']) positive(record[name], `${where}.${name}`);
    if (record.then !== undefined && !(Array.isArray(record.then) && record.then.every(t => typeof t?.hazard === 'string'))) throw new TypeError(`${where}.then is a list of {hazard}`);
    for (const [event, sound] of Object.entries(record.sounds ?? {})) if (!HAZARD_SOUNDS.includes(event) || typeof sound !== 'string') throw new TypeError(`${where}.sounds is {${HAZARD_SOUNDS.join(', ')}}, each a sound's id`);
    if (!/^\d+, \d+, \d+$/.test(record.color ?? '')) throw new TypeError(`${where}.color is "r, g, b"`);
    return record;
}

const rgba = (rgb, a) => `rgba(${rgb}, ${+Math.max(0, Math.min(1, a)).toFixed(3)})`;
const hex = rgb => '#' + rgb.split(', ').map(n => (+n).toString(16).padStart(2, '0')).join('');
const disc = (r, fill, extra = {}) => ({ shape: 'ellipse', x: 0, y: 0, radius_x: r, radius_y: r, fill, ...extra });
const circle = (r, stroke, line_width) => ({ shape: 'ellipse', x: 0, y: 0, radius_x: r, radius_y: r, stroke, line_width });
/** The squared distance from `p` to the segment a–b. */
function segmentDistanceSq(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    const x = a[0] + dx * t - p[0], y = a[1] + dy * t - p[1]; return x * x + y * y;
}

/** Compline's chain along `points`: links turned on edge by turns, and the hook on its end, glowing in `color`. */
export function chainSteps(points, color) {
    const steps = [{ shape: 'line', points, stroke: 'rgba(8, 4, 14, .7)', line_width: 9, line_cap: 'round', line_join: 'round' }, { shape: 'line', points, stroke: rgba(color, .55), line_width: 5, line_cap: 'round', line_join: 'round', blend: 'add', emits: { strength: .5, reach: 16, color: hex(color) } }];
    let left = 6, turned = false;
    for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]), way = Math.atan2(b[1] - a[1], b[0] - a[0]);
        for (; left < d; left += 10, turned = !turned) steps.push({ shape: 'group', x: a[0] + (b[0] - a[0]) * left / d, y: a[1] + (b[1] - a[1]) * left / d, rotation: way, steps: [turned ? { shape: 'line', points: [[-5, 0], [5, 0]], stroke: '#f2ebdf', line_width: 2, line_cap: 'round' } : { shape: 'ellipse', x: 0, y: 0, radius_x: 5.6, radius_y: 3, stroke: '#d8cfe2', line_width: 1.7 }] });
        left -= d;
    }
    const end = points.at(-1), last = points.at(-2) ?? [end[0] - 1, end[1]], way = Math.atan2(end[1] - last[1], end[0] - last[0]);
    steps.push({ shape: 'group', x: end[0], y: end[1], rotation: way, steps: [{ ...disc(16, rgba(color, .35)), blend: 'add' }, { shape: 'line', points: [[0, 0], [9, 0], [17, -4], [20, -12], [15, -19], [7, -19]], stroke: '#e6ddd0', line_width: 4, line_cap: 'round', line_join: 'round' }, { shape: 'line', points: [[0, 0], [9, 0], [17, -4], [20, -12], [15, -19], [7, -19]], stroke: rgba(color, .9), line_width: 1.4, line_cap: 'round', line_join: 'round' }] });
    return steps;
}

/**
 * The hazards on `engine`. Registers the system `hazards` (they work after each step and are cleared when the level
 * is left). Returns its calls: `lay(id, at, {owner, from, radius, angle, side, power})` (`power` multiplies its hit and its burn,
 * by default its owner's `damage_scale`, and passes to what it leaves behind; a thrown one flies `from` → `at`, a hook
 * flies out from `at` along `angle`, a wall's way out is at `angle`, a sweep is
 * centred on `angle` and goes round to `side`, 1 or -1),
 * `blocksSight(a, b)` (smoke between two points), `list()`, `clear(owner?)`, `on('laid' | 'burst' | 'hit' | 'caught' | 'turned', fn)`.
 */
export function hazardField({ engine, random = Math.random }) {
    const physics = engine.basement.physics, registry = engine.directory.assets, damage = engine.damage;
    const live = new Set(), revealed = new Map(), listeners = new Map();
    const emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const recordOf = id => readHazard(registry.getResource(id), id);

    function lay(id, at, { owner = null, from = null, radius = null, angle = 0, side = 1, power = owner?.get('damage_scale') ?? 1 } = {}) {
        const record = recordOf(id), r = radius ?? record.radius;
        const look = physics.createEntity({ kind: 'decoration', physics_type: 'static', collision_group: 0, collision_mask: 0, query_mask: 0, position: [...at], look: { layer: -30 } });
        const h = { id, record, at: [...at], from: from ? [...from] : null, owner, power, radius: r, age: 0, life: record.arm ?? record.seconds, look, redraw: 0, hit: new Set(), done: false, ...(record.shape === 'wall' ? { angle } : {}), ...(record.shape === 'sweep' ? { angle, side, base: [...at] } : {}), ...(record.shape === 'hook' ? { angle, tip: [...at], state: 'out', caught: null } : {}) };
        live.add(h); draw(h); emit('laid', { hazard: h });
        return h;
    }

    // who it can reach: everyone with health but its owner's side and whoever is flitting
    function reachable(h, entity) {
        if (!entity || entity === h.owner || !damage.alive(entity) || entity.get('dodging')) return false;
        const team = h.owner && !h.owner.destroyed ? h.owner.get('team') : undefined;
        return team === undefined || entity.get('team') !== team;
    }
    function near(h, range) {
        const seen = new Set(), out = [];
        for (const hit of physics.peruseNearbyEntities(h.at, { near_range: range })) {
            const e = hit.entity; if (!e || seen.has(e)) continue; seen.add(e);
            if (reachable(h, e)) out.push({ entity: e, distance: hit.distance });
        }
        return out;
    }
    const from = h => h.owner && !h.owner.destroyed ? h.owner : null;
    function hurt(h, entity, amount) { const landed = damage.damage(entity, { amount: amount * h.power, kind: 'blast', from: from(h), at: h.at, grace: false }); if (landed) emit('hit', { hazard: h, target: entity, ...landed }); }
    function burn(h, entity) { const b = h.record.burn; damage.afflict(entity, { kind: 'burn', dps: b.dps * h.power, seconds: b.seconds, from: from(h) }); }

    // how far round its circle a wall of fire has been drawn, in radians from the near side of its way out
    const drawn = h => (TAU - h.record.gap) * Math.min(1, Math.max(0, (h.age - h.record.warn) / h.record.sweep));

    // a sweep's chain as it lies now, points from its owner out: it starts slowly, its far end trails, and a wall stops it short
    function chainAt(h, age = h.age) {
        const k = h.record, t = Math.min(1, age / k.seconds), round = t * .45 + .55 * t * t * (3 - 2 * t), a = h.angle + h.side * k.arc * (round - .5), lag = h.side * .5 * Math.sin(Math.PI * t), points = [];
        for (let i = 0; i <= 14; i++) { const q = i / 14, r = 26 + (h.long - 26) * q, b = a - lag * (r / h.radius) ** 2; points.push([h.base[0] + Math.cos(b) * r, h.base[1] + Math.sin(b) * r]); }
        return points;
    }
    function clip(h) {
        h.long = h.radius; const points = chainAt(h);
        for (let i = 1; i < points.length; i++) { const wall = physics.raycast({ from: points[i - 1], to: points[i], include_groups: BODY_GROUP.STATIC, include_ghosts: false }); if (wall) { h.long = Math.max(40, 26 + (h.radius - 26) * (i - 1) / 14); return; } }
    }

    // the radius it reaches now: a ring grows out, a rite's circle shrinks after its warning
    function reach(h) {
        const k = h.record;
        if (k.shape === 'ring') { const home = h.age - k.seconds - (k.turn ?? 0); return k.radius * (k.back && home > 0 ? Math.max(0, 1 - home / k.back) : Math.min(1, h.age / k.seconds)); }
        if (k.shape === 'outside' && k.radius_to) { const w = k.warn ?? 0; return h.radius + (k.radius_to - h.radius) * Math.min(1, Math.max(0, (h.age - w) / (k.seconds - w))); }
        return h.radius;
    }

    function work(h, seconds) {
        const k = h.record;
        h.age += seconds;
        const r = reach(h), shape = k.shape ?? 'circle';
        if (k.arm !== undefined) {
            if (h.age < k.arm) return;
            // it bursts (or lands): a hit on whoever is inside, its burn on them, and what it leaves behind
            for (const { entity } of near(h, r)) { if (k.hit) hurt(h, entity, k.hit); if (k.burn) burn(h, entity); }
            for (const next of k.then ?? []) lay(next.hazard, h.at, { owner: h.owner, radius: next.radius ?? null, power: h.power });
            emit('burst', { hazard: h }); h.done = true; return;
        }
        if (shape === 'hook') { hook(h, seconds); return; }
        if (shape === 'sweep') {
            const owner = from(h);
            if (h.age >= k.seconds + REEL || !owner || !damage.alive(owner)) { h.done = true; return; }   // (it falls slack with whoever swings it)
            h.base = [...owner.position]; clip(h);
            if (h.age >= k.seconds) { h.long = 26 + (h.long - 26) * (1 - ((h.age - k.seconds) / REEL) ** 2); return; }   // (hauled in: it touches no one)
            const points = chainAt(h);
            for (const { entity } of near({ ...h, at: h.base }, h.long + k.band)) {
                if (h.hit.has(entity) || !points.some((p, i) => i && segmentDistanceSq(entity.position, points[i - 1], p) < (k.band + 8) ** 2)) continue;
                h.hit.add(entity); hurt(h, entity, k.hit);
            }
            return;
        }
        if (h.age >= k.seconds + (k.back ? k.turn + k.back : shape === 'ring' ? .25 : 0)) { h.done = true; return; }
        if (shape === 'circle') { if (k.burn) for (const { entity } of near(h, r)) burn(h, entity); }
        else if (shape === 'ring') {
            // (one that comes back: while it turns it touches no one, then whoever it caught going out it may catch again)
            if (k.back && h.age > k.seconds) { if (h.age < k.seconds + k.turn) return; if (!h.turned) { h.turned = true; h.hit.clear(); emit('turned', { hazard: h }); } }
            for (const { entity, distance } of near(h, r + k.band)) {
                if (h.hit.has(entity) || Math.abs(distance - r) >= k.band) continue;
                h.hit.add(entity);
                if (k.hit) hurt(h, entity, k.hit);
                if (k.reveal) { entity.set('revealed', true); revealed.set(entity, Math.max(revealed.get(entity) ?? 0, k.reveal)); }
            }
        } else if (shape === 'wall') {
            const round = drawn(h);
            if (round > 0) for (const { entity, distance } of near(h, r + k.band)) {
                if (Math.abs(distance - r) >= k.band) continue;
                const a = Math.atan2(entity.position[1] - h.at[1], entity.position[0] - h.at[0]) - h.angle - k.gap / 2;
                if (((a % TAU) + TAU) % TAU > round) continue;   // (the way out, or not drawn yet)
                if (k.hit && !h.hit.has(entity)) { h.hit.add(entity); hurt(h, entity, k.hit); }
                if (k.burn) burn(h, entity);
            }
        } else if (shape === 'outside' && h.age > (k.warn ?? 0) && k.burn) {
            for (const { entity, distance } of near(h, h.radius * 2)) if (distance > r) burn(h, entity);
        }
    }

    // Compline's hook: out along its line until it catches someone, strikes a wall or runs out of chain; caught, they are
    // dragged to its owner for `hold` s (until within `stop`, or a flit breaks it); then the chain comes back
    function hook(h, seconds) {
        const k = h.record, owner = from(h), home = owner ? owner.position : h.at;
        if (h.age > k.seconds) { letGo(h); h.done = true; return; }   // (its chain never hangs on past `seconds`)
        if (h.state === 'out') {
            const next = [h.tip[0] + Math.cos(h.angle) * k.speed * seconds, h.tip[1] + Math.sin(h.angle) * k.speed * seconds];
            const wall = physics.raycast({ from: h.tip, to: next, include_groups: BODY_GROUP.STATIC, include_ghosts: false });
            h.tip = next;
            const caught = near({ ...h, at: next }, k.radius)[0];
            if (caught) {
                h.state = 'caught'; h.caught = caught.entity; h.held = 0;
                if (k.hit) hurt(h, caught.entity, k.hit);
                emit('caught', { hazard: h, target: caught.entity });
            } else if (wall || Math.hypot(next[0] - h.at[0], next[1] - h.at[1]) > k.range) h.state = 'back';
        } else if (h.state === 'caught') {
            const e = h.caught, d = e && !e.destroyed ? Math.hypot(home[0] - e.position[0], home[1] - e.position[1]) : 0;
            if (!owner || !e || e.destroyed || e.get('dodging') || !damage.alive(e) || (h.held += seconds) > k.hold || d < k.stop) { letGo(h); h.state = 'back'; return; }
            h.tip = [...e.position];
            e.motor?.suspendMovement(seconds * 1.5);
            e.body.setLinearVelocity([(home[0] - e.position[0]) / d * k.pull, (home[1] - e.position[1]) / d * k.pull]);
        } else {
            const d = Math.hypot(home[0] - h.tip[0], home[1] - h.tip[1]), step = k.speed * 1.3 * seconds;
            if (d < 24 || d <= step || !owner) { h.done = true; return; }
            h.tip = [h.tip[0] + (home[0] - h.tip[0]) / d * step, h.tip[1] + (home[1] - h.tip[1]) / d * step];
        }
    }
    function letGo(h) { const e = h.caught; h.caught = null; if (e && !e.destroyed) { e.body.setLinearVelocity([0, 0]); e.motor?.suspendMovement(0); } }

    function draw(h) {
        const k = h.record, shape = k.shape ?? 'circle', r = reach(h), c = k.color, steps = [];
        let position = h.at;
        if (k.arm !== undefined) {
            // the warning: a ring on the floor that fills as it arms (a thrown one, its landing ring, and the thing in flight)
            const share = Math.min(1, h.age / k.arm);
            steps.push(disc(r * share, rgba(c, .12 + .18 * share)), circle(r, rgba(c, .55 + .3 * share), 1.6));
            if (k.thrown && h.from) {
                const p = [h.from[0] + (h.at[0] - h.from[0]) * share - h.at[0], h.from[1] + (h.at[1] - h.from[1]) * share - h.at[1]];
                steps.push({ ...disc(5, rgba(c, .95)), x: p[0], y: p[1] });
            }
        } else if (k.blocks_sight) {
            const fade = Math.min(1, h.age / .5) * Math.min(1, (k.seconds - h.age) / 1.2);
            for (let i = 0; i < 7; i++) { const a = i * 2.39996 + h.age * .2, d = r * (.15 + .4 * ((i * .37) % 1)); steps.push({ ...disc(r * (.45 + .1 * Math.sin(h.age + i)), rgba(c, .32 * fade)), x: Math.cos(a) * d, y: Math.sin(a) * d }); }
        } else if (shape === 'circle') {
            const flicker = .8 + .2 * random(), fade = Math.min(1, (k.seconds - h.age) / .4);
            steps.push(disc(r, { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: r, stops: [[0, rgba(c, .75 * flicker * fade)], [.6, rgba(c, .35 * flicker * fade)], [1, rgba(c, 0)]] }, { blend: 'add' }));
        } else if (shape === 'ring') {
            if (!k.back) steps.push(circle(r, rgba(c, .8 * (1 - h.age / (k.seconds + .25))), k.band * .6));
            else {
                // the call goes out in gold, its beads leading; where it turns it thins and trembles; the answer comes home paler, its points turned in
                const turning = h.age > k.seconds && h.age < k.seconds + k.turn, back = h.age >= k.seconds + k.turn, tone = back ? k.color_back ?? c : c;
                const share = turning ? (h.age - k.seconds) / k.turn : 0, d = r + (turning ? Math.sin(h.age * 40) * 3 * (1 - share) : 0), end = back ? Math.min(1, r / 60) : 1;
                steps.push({ ...circle(d, rgba(tone, .2 * end), k.band * 2.2), blend: 'add' }, { ...circle(d, rgba(tone, (turning ? .35 + .45 * share : .85) * end), turning ? 2.5 + 4 * share : k.band * .5), emits: { strength: .5, reach: 18, color: hex(tone) } });
                if (d > 30) for (let i = 0; i < 24; i++) {
                    const a = i * TAU / 24 + h.age * (back ? -.5 : .5), way = back || turning && share > .5 ? -1 : 1, at = (p, q) => [Math.cos(a + q) * p, Math.sin(a + q) * p], wide = Math.min(.05, 7 / d);
                    steps.push({ shape: 'polygon', points: [at(d + way * 4, -wide), at(d + way * 19, 0), at(d + way * 4, wide)], fill: rgba(tone, .8 * end) });
                }
                // (before it turns, its edge is marked, so she can see where it will come back from)
                if (!back && !turning) steps.push(circle(k.radius, rgba(c, .22), 1.4));
            }
        } else if (shape === 'wall') {
            // its circle, outlined but for the way out; then the fire after the censer that draws it, tongues of it leaning in the heat
            const round = drawn(h), from = h.angle + k.gap / 2, whole = TAU - k.gap, fade = Math.min(1, (k.seconds - h.age) / .5), warn = Math.min(1, h.age / k.warn);
            const arc = (length, wobble = 0) => { const n = Math.max(2, Math.ceil(length / .08)); return Array.from({ length: n + 1 }, (_, i) => { const a = from + length * i / n, d = r + (wobble ? Math.sin(a * 13 + h.age * 9) * wobble : 0); return [+(Math.cos(a) * d).toFixed(1), +(Math.sin(a) * d).toFixed(1)]; }); };
            const line = (points, stroke, line_width, extra = {}) => ({ shape: 'line', points, stroke, line_width, line_cap: 'round', line_join: 'round', ...extra });
            if (round < whole) steps.push(line(arc(whole), rgba(c, .25 + .45 * warn), 1.6));
            if (round > .05) {
                // one ragged sheet of flame, licking out either side of the line, and a smaller hotter one within it; low where it was last lit
                const flame = (size, seed, points = []) => {
                    const n = Math.max(4, Math.ceil(round / .05)), at = (a, d) => points.push([+(Math.cos(a) * d).toFixed(1), +(Math.sin(a) * d).toFixed(1)]);
                    for (const side of [1, -1]) for (let j = 0; j <= n; j++) {
                        const i = side > 0 ? j : n - j, a = round * i / n, end = Math.min(1, a * 5, (round - a) * 5 + .25), t = h.age * 8 + i * seed;
                        const lick = i % 2 ? .75 + .35 * Math.sin(t) + .3 * Math.sin(t * 1.7 + 2) : .3 + .08 * Math.sin(t * 1.3);
                        at(from + a + (i % 2 ? .03 * Math.sin(t * .6) : 0), r + side * k.band * size * end * lick * (side > 0 ? 1.25 : .85));
                    }
                    return points;
                };
                steps.push(line(arc(round), rgba('12, 4, 4', .6 * fade), k.band * 1.5),
                    { shape: 'polygon', points: flame(1.15, 2.4), fill: rgba(c, .5 * fade), blend: 'add' },
                    { shape: 'polygon', points: flame(.62, 3.1), fill: rgba('255, 170, 60', .7 * fade), blend: 'add' },
                    line(arc(round, 1.5), rgba('255, 232, 180', .8 * fade), k.band * .16, { blend: 'add', emits: { strength: +(.7 * fade).toFixed(2), reach: 34, color: hex(c) } }));
            }
            if (round > 0 && round < whole) { const t = from + round, x = Math.cos(t) * r, y = Math.sin(t) * r; steps.push({ ...disc(20, rgba(c, .4), { blend: 'add' }), x, y }, { ...disc(8, '#e8c27a'), x, y }, { ...disc(4.5, rgba('255, 240, 200', 1)), x, y }); }
        } else if (shape === 'sweep') {
            // the scrape it leaves, fading behind it, then the chain itself with the hook at its end, striking sparks off the floor
            position = h.base; if (h.long === undefined) clip(h);
            const local = points => points.map(([x, y]) => [+(x - h.base[0]).toFixed(1), +(y - h.base[1]).toFixed(1)]), now = local(chainAt(h)), tail = Math.min(1, h.age / .25);
            for (let i = 1; i <= 5; i++) { const age = h.age - i * .05; if (age <= 0) break; const then = local(chainAt(h, age)), last = i === 1 ? now : local(chainAt(h, age + .05)); steps.push({ shape: 'polygon', points: [...last.slice(3), ...then.slice(3).reverse()], fill: rgba(c, .3 * (1 - i / 6) * tail), blend: 'add' }); }
            steps.push(...chainSteps(now, c));
            const end = now.at(-1), before = now.at(-2), way = Math.atan2(end[1] - before[1], end[0] - before[0]) - h.side * Math.PI / 2;
            for (let i = 0; i < 9; i++) { const p = now[14 - (i % 5) * 2], a = way + (random() - .5) * 1.3, d = 8 + random() * 24; steps.push({ shape: 'line', points: [[p[0] + Math.cos(a) * 5, p[1] + Math.sin(a) * 5], [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d]], stroke: rgba(i % 3 ? '255, 226, 170' : c, .55 + .4 * random()), line_width: 1.3, blend: 'add' }); }
        } else if (shape === 'hook') {
            // the chain from its owner to the hook's tip
            const owner = from(h), base = owner ? owner.position : h.at; position = base;
            const tip = [h.tip[0] - base[0], h.tip[1] - base[1]], n = Math.max(2, Math.round(Math.hypot(...tip) / 12));
            steps.push({ shape: 'line', points: [[0, 0], tip], stroke: rgba(c, .5), line_width: 3 });
            for (let i = 1; i <= n; i++) steps.push({ ...circle(2.2, rgba('230, 221, 208', .85), 1.2), x: tip[0] * i / n, y: tip[1] * i / n });
            steps.push({ ...disc(6, rgba(c, .95), { blend: 'add' }), x: tip[0], y: tip[1] });
        } else {
            const warn = h.age < (k.warn ?? 0);
            steps.push(circle(r, rgba(c, warn ? .5 : .85), 2), circle(r + 24, rgba(c, warn ? .12 : .35), 44));
        }
        physics.updateBody(h.look, { position });
        h.look.set('components', readComponents([{ name: 'hazard', layers: [{ layer: 0, height: 0, thickness: 1, solid: false, steps }] }]));
    }

    function end(h) { if (h.caught) letGo(h); if (!h.look.destroyed) h.look.destroy(); live.delete(h); }
    function clear(owner = null) { for (const h of [...live]) if (!owner || h.owner === owner) end(h); if (!owner) { for (const e of revealed.keys()) if (!e.destroyed) e.set('revealed', false); revealed.clear(); } }

    engine.registerSystem('hazards', {
        afterPhysics(context, seconds) {
            for (const h of [...live]) {
                if (h.look.destroyed) { live.delete(h); continue; }
                work(h, seconds);
                if (h.done) { end(h); continue; }
                // (a hook's chain, a sweep's, a wall's censer and a ring that comes back move fast: they are redrawn every step)
                if ((h.redraw -= seconds) <= 0 || h.record.shape === 'hook' || h.record.back || h.record.shape === 'sweep' || h.record.shape === 'wall' && h.age < h.record.warn + h.record.sweep) { h.redraw = REDRAW; draw(h); }
            }
            for (const [e, left] of revealed) { const next = left - seconds; if (next > 0 && !e.destroyed) revealed.set(e, next); else { revealed.delete(e); if (!e.destroyed) e.set('revealed', false); } }
        },
        levelLeaving() { clear(); }
    });

    return {
        lay, clear,
        list: () => [...live],
        /** Whether smoke stands between `a` and `b` (its thick middle, as it is now). */
        blocksSight(a, b) {
            for (const h of live) {
                if (!h.record.blocks_sight) continue;
                const k = Math.min(1, h.age / .5) * Math.min(1, (h.record.seconds - h.age) / 1.2), r = h.radius * k * .7;
                if (r > 14 && segmentDistanceSq(h.at, a, b) < r * r) return true;
            }
            return false;
        },
        on(event, fn) { let set = listeners.get(event); if (!set) listeners.set(event, set = new Set()); set.add(fn); return () => set.delete(fn); }
    };
}
